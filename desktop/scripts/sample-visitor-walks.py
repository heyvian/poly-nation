"""Sample the walking portions of Xsens FBX takes for bake-visitors.py.

Run with blender -b -t 2 -P desktop/scripts/sample-visitor-walks.py -- FBX_FOLDER walk-profiles.json [--cmu 02_01.amc]
The output contains body motion curves and excludes scene placement and meshes.
"""
import argparse
import json
import sys
from pathlib import Path

import bpy
import numpy as np


FPS = 30
POSES = 20
JOINTS = ("Hips", "Neck", *(side + joint for side in ("Left", "Right") for joint in
          ("UpLeg", "Knee", "Foot", "ToeBase", "Shoulder", "Arm", "ForeArm", "Hand")))


def capture(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path), ignore_leaf_bones=False)
    scene = bpy.context.scene
    armature = next(obj for obj in scene.objects if obj.type == "ARMATURE")
    action = armature.animation_data.action
    start, end = action.frame_range
    poses = []
    for at in np.arange(start, end, scene.render.fps / FPS):
        frame = int(at)
        scene.frame_set(frame, subframe=at - frame)
        poses.append([tuple(armature.matrix_world @ armature.pose.bones[name.replace("Knee", "Leg")].head)
                      for name in JOINTS])
    return dict(zip(JOINTS, np.asarray(poses).transpose(1, 0, 2)))


def smooth(values, radius):
    return np.stack([np.convolve(column, np.ones(2*radius+1)/(2*radius+1), mode="same")
                     for column in values.T], axis=1)


def unit(values):
    return values / np.maximum(np.linalg.norm(values, axis=1, keepdims=True), 1e-8)


def walking_segments(joints):
    hips = joints["Hips"][:, :2]
    velocity = smooth(np.gradient(hips, axis=0), 7)
    direction = unit(velocity)
    projections = [(joints[side+"Foot"][:, :2] - hips)*direction for side in ("Left", "Right")]
    reach = [smooth(value.sum(axis=1)[:, None], 1)[:, 0] for value in projections]
    strikes = [[i for i in range(15, len(hips)-15) if arc[i] == max(arc[i-4:i+5]) and
                arc[i] - min(arc[i-8:i+9]) > .074 and np.linalg.norm(velocity[i]) > .016] for arc in reach]
    choices = []
    for start, end in zip(strikes[0], strikes[0][1:]):
        duration = end-start
        if not 20 <= duration <= 55:
            continue
        opposite = min(strikes[1], key=lambda i: abs(i-(start+end)/2), default=start)
        ratio = (opposite-start)/duration
        line = hips[end] - hips[start]
        distance = np.linalg.norm(line)
        if not .29 < ratio < .71 or distance < .53:
            continue
        speed = velocity[start:end]
        turn = np.min(unit(speed) @ (line / distance))
        level_change = abs(joints["Hips"][end,2]-joints["Hips"][start,2])
        if turn < .84 or level_change > .25:
            continue
        foot = [joints[side+"Foot"][start:end+1,2] for side in ("Left","Right")]
        peak = max(np.ptp(f) for f in foot)
        quality = (abs(ratio-.5) + level_change + 2*max(0.0,peak-.19) +
                   (1-turn)*.6 + .11*abs(distance-1.28))
        choices.append((quality,start,end,opposite))
    if not choices:
        raise ValueError("No two-step walking section with stable heading")
    return sorted(choices)


def sample_joints(joints, start, end, opposite):
    index = np.arange(start,end+1)
    clocks = np.interp(np.linspace(0,1,POSES+1),[0,.5,1],[start,opposite,end])
    return {name:np.stack([np.interp(clocks,index,column) for column in points[start:end+1].T],axis=1)
            for name, points in joints.items()}


def travel_axes(joints, start, end):
    front = joints["Hips"][end,:2] - joints["Hips"][start,:2]
    front /= np.linalg.norm(front)
    return front,np.array([front[1],-front[0]])


def profile(joints, start, end, opposite):
    # The bake advances by distance. Remove travel and align the source to the
    # fitted route, keeping the measured sway and timing of both sides.
    sample = {name:points[:-1] for name,points in sample_joints(joints,start,end,opposite).items()}
    hips = sample["Hips"]
    front,lateral = travel_axes(joints,start,end)
    centre = hips[:,:2] - np.linspace(joints["Hips"][start,:2],joints["Hips"][end,:2],POSES,endpoint=False)
    hip_axis = unit(sample["RightUpLeg"] - sample["LeftUpLeg"])
    chest_axis = unit(sample["RightArm"] - sample["LeftArm"])
    lean = unit(sample["Neck"] - hips)
    yaw = lambda axis: np.arctan2(axis[:,:2]@front, np.maximum(axis[:,:2]@lateral, .1))
    columns = [hips[:,2]-np.median(hips[:,2]), centre@lateral, yaw(hip_axis),
               yaw(chest_axis)-yaw(hip_axis), chest_axis[:,2], lean[:,:2]@front]
    shoe_pitch = []
    for side in ("Left","Right"):
        shoulder, elbow, wrist = (sample[side+name] for name in ("Arm","ForeArm","Hand"))
        flex = np.degrees(np.arccos(np.clip(np.sum(unit(elbow-shoulder)*unit(wrist-elbow),axis=1),-1,1)))
        swing = (wrist[:,:2]-shoulder[:,:2])@front
        columns.extend([swing-np.median(swing), flex, sample[side+"Foot"][:,2]-np.min(sample[side+"Foot"][:,2])])
        foot = sample[side+"ToeBase"]-sample[side+"Foot"]
        pitch = np.arctan2(foot[:,2],foot[:,:2]@front)
        support = np.roll(pitch,0 if side == "Left" else POSES//2)[4:9]
        shoe_pitch.append(np.clip(pitch-np.median(support),-.54,.54))
    columns.extend(shoe_pitch)
    data = np.column_stack(columns)
    # Ease tiny closures where two measured strikes do not match exactly.
    return np.round(.16*np.roll(data,1,axis=0)+.68*data+.16*np.roll(data,-1,axis=0),5).tolist()


def ordinary_walk_body(joints, segments):
    # Choose the part of the ordinary track where the chest faces the travel
    # direction. The same file includes walking obliquely around the bends.
    def alignment(segment):
        quality,start,end,_ = segment
        front,lateral = travel_axes(joints,start,end)
        shoulders = unit((joints["RightArm"]-joints["LeftArm"])[start:end])
        yaw = np.arctan2(shoulders[:,:2]@front,shoulders[:,:2]@lateral)
        return quality + abs(np.median(yaw))*.85

    _,start,end,opposite = min(segments,key=alignment)
    sample = sample_joints(joints,start,end,opposite)
    front,lateral = travel_axes(joints,start,end)
    shoulders = unit(sample["RightArm"]-sample["LeftArm"])
    yaw = np.unwrap(np.arctan2(shoulders[:,:2]@front,shoulders[:,:2]@lateral))
    heading = np.median(yaw)
    front,lateral = (np.cos(heading)*front-np.sin(heading)*lateral,
                     np.cos(heading)*lateral+np.sin(heading)*front)

    def direction(first, second):
        vector = unit(sample[second]-sample[first])
        return np.column_stack((vector[:,:2]@front,vector[:,:2]@lateral,vector[:,2]))

    def loop(values):
        # Match the next same-foot strike without suppressing swing mid-stride.
        blend = np.linspace(-.5,.5,POSES+1)[:,None]
        return np.round((values-blend*(values[-1]-values[0]))[:-1],5).tolist()

    roll = np.arcsin(shoulders[:,2])
    lean = direction("Hips","Neck")
    pitch = np.arctan2(lean[:,0],lean[:,2])
    torso = np.column_stack((yaw-heading,roll-np.median(roll),pitch-np.median(pitch)))
    rig = {"torso":loop(torso)}
    for side in ("Left","Right"):
        collar = direction(side+"Shoulder",side+"Arm")
        rig[side] = {"collar":loop(collar-np.median(collar,axis=0)),
                     "upper_arm":loop(direction(side+"Arm",side+"ForeArm")),
                     "forearm":loop(direction(side+"ForeArm",side+"Hand"))}
    print(f"Ordinary walk upper body: {start/FPS:.2f} to {end/FPS:.2f} s",flush=True)
    return rig


def cmu_loading_response(path):
    # The same annotated heel strikes used by the original CMU pelvis curve.
    frame = 0
    knees = {"ltibia":{},"rtibia":{}}
    for row in path.read_text().splitlines():
        fields = row.split()
        if not fields:
            continue
        if fields[0].isdigit():
            frame = int(fields[0])
        elif fields[0] in knees:
            knees[fields[0]][frame] = float(fields[1])
    phase = np.arange(POSES)/POSES
    clock = phase * 132
    def cycle(side, strike):
        angles = [knees[side][i] for i in range(strike,strike+133)]
        return np.interp(clock,np.arange(133),angles)
    flexion = (cycle("ltibia",134)+cycle("rtibia",68))*.5
    # Isolate the loading response after the heel touches. The foot solve
    # supplies the hard ground constraint and the rest of the knee motion.
    weight = np.sin(np.pi*np.clip(phase/.30,0,1))**2
    cushion = np.clip(flexion-flexion[0],0,24)/24*weight
    return np.round(cushion,5).tolist()


args = argparse.ArgumentParser(description=__doc__)
args.add_argument("folder",type=Path)
args.add_argument("output",type=Path)
args.add_argument("--cmu",type=Path)
options = args.parse_args(sys.argv[sys.argv.index("--")+1:])
folder, output = options.folder, options.output
profiles = {}
for path in sorted(folder.glob("*.fbx")):
    take = path.stem.rsplit("-",1)[-1]
    if take in profiles:
        raise ValueError(f"Duplicate capture identifier {take}")
    joints = capture(path)
    try:
        segments = walking_segments(joints)
    except ValueError as error:
        print(f"{path.name}: {error}",flush=True)
        continue
    _,start,end,opposite = segments[0]
    profiles[take] = profile(joints,start,end,opposite)
    print(f"{path.name}: {start/FPS:.2f} to {end/FPS:.2f} s",flush=True)
    if take == "mvn325":
        profiles["ordinary_walk_body"] = ordinary_walk_body(joints,segments)
if not profiles:
    raise SystemExit("No usable walk profiles were found.")
if options.cmu:
    profiles["cmu_loading"] = cmu_loading_response(options.cmu)
output.write_text(json.dumps(profiles, separators=(",", ":"))+"\n")
