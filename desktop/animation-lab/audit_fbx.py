"""Audit supplied FBX archives and export evaluated source-rig playback.

blender -b -t 2 -P audit_fbx.py -- SOURCE_DIRECTORY OUTPUT_DIRECTORY [--walks-only]
"""
import argparse
import base64
import hashlib
import json
import math
import re
import sys
import tempfile
import zipfile
from pathlib import Path

import bpy
import numpy as np
from io_scene_fbx import parse_fbx

ACTIVITY = re.compile(r"walk|swagger", re.I)
BONE_CHANNEL = re.compile(r'^pose\.bones\["(.*?)"\]\.(.+)$')
PROPERTIES = {
    b"Lcl Translation", b"Lcl Rotation", b"Lcl Scaling", b"PreRotation", b"PostRotation",
    b"RotationOrder", b"RotationActive", b"RotationPivot", b"RotationOffset", b"ScalingPivot",
    b"ScalingOffset", b"InheritType", b"GeometricTranslation", b"GeometricRotation", b"GeometricScaling",
}


def serial(value):
    if isinstance(value, bytes):
        return value.split(b"\x00\x01")[0].decode("utf-8", errors="replace")
    if hasattr(value, "tolist"):
        return value.tolist()
    if isinstance(value, (list, tuple)):
        return [serial(part) for part in value]
    return value


def child(node, name):
    return next((element for element in node.elems if element.id == name), None)


def properties(node, select=None):
    table = child(node, b"Properties70")
    return {serial(item.props[0]):serial(item.props[4:]) for item in table.elems
            if len(item.props) >= 5 and (select is None or item.props[0] in select)} if table else {}


def fbx_metadata(path):
    tree, version = parse_fbx.parse(str(path))
    global_settings = child(tree, b"GlobalSettings")
    objects = child(tree,b"Objects")
    models = []
    bindings = []
    bind_poses = []
    for item in objects.elems:
        if item.id == b"Model":
            models.append({"id":str(item.props[0]),"name":serial(item.props[1]),"type":serial(item.props[2]),
                           "transforms":properties(item,PROPERTIES)})
        elif item.id == b"Deformer" and item.props[2] == b"Cluster":
            bindings.append({"id":str(item.props[0]),**{
                serial(element.id):serial(element.props[0]) for element in item.elems
                if element.id in {b"Transform",b"TransformLink",b"TransformAssociateModel"}
            }})
        elif item.id == b"Pose":
            bind_poses.extend({"model":str(child(pose,b"Node").props[0]),
                               "matrix":serial(child(pose,b"Matrix").props[0])}
                              for pose in item.elems if pose.id == b"PoseNode")
    connections = child(tree,b"Connections")
    model_ids = {item["id"] for item in models}
    for edge in connections.elems if connections else ():
        if edge.props[0] != b"OO":
            continue
        source,target = map(str,edge.props[1:3])
        if source in model_ids and target in model_ids:
            next(item for item in models if item["id"] == source)["parent"] = target
        for bind in bindings:
            if target == bind["id"] and source in model_ids:
                bind["linkedModel"] = source
    return {"version":version,"globalSettings":properties(global_settings) if global_settings else {},
            "models":models,"clusterBindMatrices":bindings,"bindPoseMatrices":bind_poses}


def matrix(value):
    return [[float(n) for n in row] for row in value]


def rig_data(arm):
    bones = list(arm.data.bones)
    indexes = {bone.name:index for index,bone in enumerate(bones)}
    return {"name":arm.name,"objectMatrix":matrix(arm.matrix_world),
            "bones":[{"name":bone.name,"parent":indexes[bone.parent.name] if bone.parent else -1,
                      "head":list(bone.head_local),"tail":list(bone.tail_local),"length":bone.length,
                      "matrix":matrix(bone.matrix_local)} for bone in bones]}


def track_data(action):
    result = []
    for curve in action.fcurves:
        match = BONE_CHANNEL.match(curve.data_path)
        keys = curve.keyframe_points
        result.append({"path":curve.data_path,"bone":match.group(1) if match else None,"component":curve.array_index,
                       "keys":len(keys),"range":[keys[0].co.x,keys[-1].co.x] if len(keys) else None,
                       "interpolation":sorted({key.interpolation for key in keys})})
    return result


def world_pose(arm, bone_names):
    rotations = []
    for name in bone_names:
        transform = arm.matrix_world @ arm.pose.bones[name].matrix
        rotations.append((*transform.translation,*transform.to_quaternion()))
    return np.asarray(rotations,dtype=np.float32)


def displacement(samples, root, hips):
    trajectory = samples[:,root,:3]
    net = trajectory[-1]-trajectory[0]
    offset = samples[-1,:,:3]-samples[0,:,:3]-net
    q = np.abs(np.sum(samples[-1,:,3:]*samples[0,:,3:],axis=1))
    errors = np.degrees(2*np.arccos(np.clip(q,0,1)))
    return {"rootNetM":net.tolist(),"rootHorizontalTravelM":float(np.linalg.norm(np.diff(trajectory[:,:2],axis=0),axis=1).sum()),
            "rootHorizontalExtentM":float(np.linalg.norm(np.ptp(trajectory[:,:2],axis=0))),
            "hipsHorizontalExtentM":float(np.linalg.norm(np.ptp(samples[:,hips,:2],axis=0))),
            "rootMode":"travelling" if np.linalg.norm(np.ptp(trajectory[:,:2],axis=0))>.20 else "in-place or stationary",
            "loopPositionRmsM":float(np.sqrt(np.mean(np.sum(offset**2,axis=1)))),
            "loopRotationRmsDeg":float(np.sqrt(np.mean(errors**2))),"loopRotationMaxDeg":float(errors.max())}


def export_playback(path, identifier, playback, samples):
    payload = {**playback,"poseData":base64.b64encode(samples.astype("<f4").tobytes()).decode("ascii")}
    path.write_text(f"MotionLab.register({json.dumps(identifier)},{json.dumps(payload,separators=(',',':'))});\n")


def inspect(path, archive, member, checksum, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    metadata = fbx_metadata(path)
    bpy.ops.import_scene.fbx(filepath=str(path),ignore_leaf_bones=False,automatic_bone_orientation=False)
    scene = bpy.context.scene
    fps = scene.render.fps/scene.render.fps_base
    arms = [obj for obj in scene.objects if obj.type == "ARMATURE"]
    rigs = [rig_data(arm) for arm in arms]
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    entry = {"archive":archive,"member":member,"sha256":checksum,"format":"FBX binary","fbx":metadata,
             "meshes":[{"name":mesh.name,"vertices":len(mesh.data.vertices),
                         "skinned":any(mod.type=="ARMATURE" for mod in mesh.modifiers)} for mesh in meshes],
             "rigs":rigs,"clips":[]}
    for number,arm in enumerate(arms):
        animation = arm.animation_data
        action = animation.action if animation else None
        if not action or not action.fcurves:
            continue
        start,end = action.frame_range
        names = [bone["name"] for bone in rigs[number]["bones"]]
        root = next((n for n,name in enumerate(names) if name.lower() == "root"),0)
        hips = next((n for n,name in enumerate(names) if name.lower() in {"pelvis","hips","bip001 pelvis"}),root)
        walking = ACTIVITY.search(Path(member).stem) is not None
        times = sorted(set([float(start),*map(float,range(math.ceil(start),math.floor(end)+1)),float(end)])) if walking else np.linspace(start,end,9)
        if len(times) < 2 or end <= start:
            continue
        samples = []
        for frame in times:
            current = math.floor(frame)
            scene.frame_set(current,subframe=float(frame-current))
            samples.append(world_pose(arm,names))
        samples = np.asarray(samples,dtype=np.float32)
        if not np.isfinite(samples).all():
            raise ValueError(f"non-finite source pose in {action.name}")
        metrics = displacement(samples,root,hips)
        identifier = f"{checksum[:14]}-{number}"
        clip = {"id":identifier,"name":action.name,"fps":fps,"frames":[float(start),float(end)],
                "durationS":float((end-start)/fps),"walkCandidate":walking,"root":names[root],"hips":names[hips],
                "tracks":track_data(action),"motion":metrics,"rig":number}
        if walking:
            playback = {"boneNames":names,"parents":[item["parent"] for item in rigs[number]["bones"]],
                        "times":[(frame-start)/fps for frame in times],"rootIndex":root,"hipsIndex":hips,
                        "fps":fps,"origin":samples[0,root,:3].tolist(),"boneCount":len(names)}
            export_playback(out/"clips"/f"{identifier}.js",identifier,playback,samples)
            clip["playback"] = f"clips/{identifier}.js"
        entry["clips"].append(clip)
    return entry


def write_index(out, entries):
    clips = [{"label":Path(entry["member"]).stem,"archive":entry["archive"],"member":entry["member"],
              "meshes":entry["meshes"],**{k:v for k,v in clip.items() if k != "tracks"}}
             for entry in entries for clip in entry.get("clips",[]) if clip.get("playback")]
    (out/"catalog.js").write_text("window.motionCatalog = "+json.dumps(clips,separators=(",",":"))+";\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--walks-only",action="store_true")
    options = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    output = options.output
    (output/"clips").mkdir(parents=True,exist_ok=True)
    entries = []
    for source in sorted(options.source.glob("*.zip"),key=lambda p:p.name != "MotionLibrary_WalkCycles.zip"):
        with zipfile.ZipFile(source) as bundle, tempfile.TemporaryDirectory() as tmp:
            items = [name for name in bundle.namelist() if name.lower().endswith(".fbx")]
            for member in sorted(items,key=lambda name:not ACTIVITY.search(Path(name).stem)):
                if options.walks_only and not ACTIVITY.search(Path(member).stem):
                    continue
                path = Path(tmp)/"asset.fbx"
                bytes_ = bundle.read(member)
                path.write_bytes(bytes_)
                checksum = hashlib.sha256(bytes_).hexdigest()
                try:
                    entry = inspect(path,source.name,member,checksum,output)
                except Exception as error:
                    entry = {"archive":source.name,"member":member,"sha256":checksum,"error":str(error)}
                entries.append(entry)
                print("AUDIT",member,len(entry.get("clips",[])),entry.get("error",""),flush=True)
    manifest = {"blender":bpy.app.version_string,"sourceCoordinates":"Blender world meters, Z up",
                "sampleFields":["x","y","z","qw","qx","qy","qz"],"assets":entries}
    (output/"animation-manifest.json").write_text(json.dumps(manifest,separators=(",",":"),allow_nan=False)+"\n")
    write_index(output,entries)
    print("CATALOGUE",len(entries),sum(len(entry.get("clips",[])) for entry in entries),flush=True)


if __name__ == "__main__":
    main()
