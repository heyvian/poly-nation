"""Sample the supplied seated, crouching and ball-control FBX motions.

Run with blender -b -t 2 -P desktop/scripts/sample-visitor-activities.py -- FBX_DIRECTORY activity-profiles.json
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np


CLIPS = {
    "sitting_drinking": ("Sitting Drinking", [286,387,460,505,555,622,650,680,713,774,850]),
    "sitting_clap": ("Sitting Clap", [45,55,63,74,82,92,101,109,122,132,145]),
    "sitting_cheer": ("Cheering While Sitting", [0,12,24,34,46,57,69,80,95,118,160]),
    "crouch": ("Female Crouch Pose", [0]),
    "soccer_stall": ("Stall Soccerball", [0,10,20,34,60,103,137,153,160,175,195]),
}


def sample(path, indices):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path), ignore_leaf_bones=False)
    scene = bpy.context.scene
    arm = next(obj for obj in scene.objects if obj.type == "ARMATURE")
    start = int(arm.animation_data.action.frame_range[0])

    def at(name):
        return np.array(arm.matrix_world @ arm.pose.bones["mixamorig:"+name].head)

    scene.frame_set(start+indices[0])
    right = (at("RightUpLeg")-at("LeftUpLeg"))[:2]
    right /= np.linalg.norm(right)
    front = np.array([right[1],-right[0]])
    if front @ (at("Neck")-at("Hips"))[:2] < 0 and path.stem == "Female Crouch Pose":
        front = -front
    elif front @ (at("RightToeBase")+at("LeftToeBase")-at("RightFoot")-at("LeftFoot"))[:2] < 0:
        front = -front
    head_bone = arm.data.bones["mixamorig:Head"]
    toe_bone = arm.data.bones["mixamorig:LeftToeBase"]
    stature = (arm.matrix_world @ head_bone.head_local).z - (arm.matrix_world @ toe_bone.head_local).z
    scale = 1.55/stature
    pelvis = at("Hips")
    left_foot = at("LeftFoot")

    def local(delta):
        return np.array([delta[:2]@front,delta[2],delta[:2]@right])*scale

    samples = []
    for index in indices:
        scene.frame_set(start+index)
        hips, neck = at("Hips"), at("Neck")
        samples.append(np.concatenate((
            local(hips-pelvis),local(neck-hips),local(at("Head")-neck),
            local(at("LeftHand")-at("LeftArm")),local(at("RightHand")-at("RightArm")),
            local(at("LeftFoot")-left_foot),
        )))
    return np.round(samples,5).tolist()


source, output = map(Path,sys.argv[sys.argv.index("--")+1:])
profiles = {kind:sample(source/(source_name+".fbx"),indices) for kind,(source_name,indices) in CLIPS.items()}
output.write_text(json.dumps(profiles,separators=(",",":"))+"\n")
