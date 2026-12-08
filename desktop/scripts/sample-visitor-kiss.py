"""Align the supplied kiss takes and extract motion without the meshes.

Run with blender -b -t 2 -P desktop/scripts/sample-visitor-kiss.py -- FBX_DIRECTORY kiss-profiles.json
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np


PHASES = [0, .12, .30, .73, .91, 1]
KEYS = ("Hips", "Neck", "Head", "LeftUpLeg", "RightUpLeg", "LeftFoot", "RightFoot",
        "LeftToeBase", "RightToeBase", "LeftArm", "RightArm", "LeftHand", "RightHand")


def sample(path, actions, count=13):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path), ignore_leaf_bones=False)
    armature = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    scene = bpy.context.scene
    start, end = armature.animation_data.action.frame_range
    source_frames = np.asarray(actions)*(end-start)
    poses = []
    for clock in np.interp(np.linspace(0,1,count),PHASES,source_frames) + start:
        frame = int(clock)
        scene.frame_set(frame,subframe=clock-frame)
        poses.append([tuple(armature.matrix_world @ armature.pose.bones["mixamorig:"+bone].head) for bone in KEYS])
    bones = dict(zip(KEYS,np.asarray(poses).transpose(1,0,2)))
    hips = bones["Hips"]
    right = (bones["RightUpLeg"][0]-bones["LeftUpLeg"][0])[:2]
    right /= np.linalg.norm(right)
    front = np.array([right[1],-right[0]])
    toes = (bones["RightToeBase"][0]+bones["LeftToeBase"][0]-bones["RightFoot"][0]-bones["LeftFoot"][0])[:2]
    if front@toes < 0:
        front = -front
    height = bones["Head"][0,2]-min(bones["LeftToeBase"][0,2],bones["RightToeBase"][0,2])
    meters = 1.55/height

    def measure(vector):
        return np.stack([vector[:,:2]@front,vector[:,2],vector[:,:2]@right],axis=1)*meters

    body = measure(bones["Neck"]-hips)
    head = measure(bones["Head"]-bones["Neck"])
    left = measure(bones["LeftHand"]-bones["LeftArm"])
    right_wrist = measure(bones["RightHand"]-bones["RightArm"])
    return np.round(np.column_stack((body-body[0],head-head[0],left,right_wrist)),5).tolist()


source, output = map(Path,sys.argv[sys.argv.index("--")+1:])
# The shorter exchange reaches and releases sooner. Align the contact in both roles.
profiles = {
    "pole_back": sample(source/"Kiss (3).fbx", [0,.089,.42,.67,.92,1]),
    "pole_front": sample(source/"Kiss.fbx", [0,.118,.217,.74,.906,1]),
    "quick_back": sample(source/"Kiss (1).fbx", [0,.13,.45,.69,.91,1],9),
    "quick_front": sample(source/"Kiss (2).fbx", [0,.20,.38,.63,.90,1],9),
    "blow_kiss": sample(source/"Blow A Kiss.fbx", PHASES),
}
output.write_text(json.dumps(profiles,separators=(",",":"))+"\n")
