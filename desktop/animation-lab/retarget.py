"""Retarget evaluated FBX poses to the actual MPFB skin in armature space."""
import base64
import json
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

AXES = {"Forward":Vector((0,-1,0)), "Up":Vector((0,0,1)), "Right":Vector((-1,0,0))}
MID = {"pelvis":"Hips","spine_01":"Spine","spine_02":"Spine2","spine_03":"Spine3",
       "neck_01":"Neck","head":"Head"}
SIDES = {"clavicle":"Shoulder","upperarm":"Arm","lowerarm":"ForeArm","hand":"Hand",
         "thigh":"UpLeg","calf":"Leg","foot":"Foot","ball":"ToeBase"}
TARGET_CHILDREN = {"pelvis":"spine_01","spine_01":"spine_02","spine_02":"spine_03",
                   "spine_03":"neck_01","neck_01":"head"}
LIMB_CHILDREN = {"clavicle":"upperarm","upperarm":"lowerarm","lowerarm":"hand","hand":"middle_01",
                 "thigh":"calf","calf":"foot","foot":"ball"}


def semantic_map(source, target):
    """Each mapping identifies the same joint. Rest data supply the axis corrections."""
    short_names={name.rsplit(":",1)[-1]:name for name in source}
    if "Hips" in short_names:
        mapping = dict(MID)
        if "Spine3" not in short_names:
            mapping.update(spine_02="Spine1",spine_03="Spine2")
        for side,long_name in (("l","Left"),("r","Right")):
            mapping.update({f"{name}_{side}":long_name+name_in_source for name,name_in_source in SIDES.items()})
            for finger,mixamo in (("thumb","Thumb"),("index","Index"),("middle","Middle"),
                                  ("ring","Ring"),("pinky","Pinky")):
                for digit in (1,2,3):
                    mapping[f"{finger}_{digit:02d}_{side}"]=f"{long_name}Hand{mixamo}{digit}"
        mapping={name:short_names[joint] for name,joint in mapping.items() if joint in short_names}
    elif "pelvis" in source and "thigh_l" in source:
        mapping = {name:name for name in target if name in source and name != "Root"}
        for name,other in (("spine_02","spine_03"),("spine_03","spine_05"),("neck_01","neck_02")):
            if other in source:
                mapping[name]=other
    else:
        raise ValueError("Map this source skeleton by semantic joint name before retargeting")
    return {name:joint for name,joint in mapping.items() if name in target and joint in source}


def body_basis(rest, mapping):
    def point(role):
        return rest[mapping.get(role,role)].translation
    lateral = (point("thigh_r")-point("thigh_l")).normalized()
    up = (point("neck_01")-point("pelvis")).normalized()
    forward = up.cross(lateral).normalized()
    up = lateral.cross(forward).normalized()
    return Matrix((lateral,forward,up)).transposed()


def ground_basis(axes):
    # The angle of a bind-pose spine is not the slope of the capture floor.
    up=Vector((0,0,1))
    lateral=axes.col[0].copy()
    lateral.z=0.0
    lateral.normalize()
    return Matrix((lateral,up.cross(lateral),up)).transposed()


def frame(primary, preferred):
    along = primary.normalized()
    across = preferred - along*preferred.dot(along)
    if across.length < .01:
        raise ValueError("Anatomical axes are degenerate")
    across.normalize()
    return Matrix((across,along,across.cross(along))).transposed().to_quaternion()


def next_joint(name):
    if name in TARGET_CHILDREN:
        return TARGET_CHILDREN[name]
    stem,side = name.rsplit("_",1) if "_" in name else (name,"")
    if stem in LIMB_CHILDREN:
        return LIMB_CHILDREN[stem]+"_"+side
    prefix,_,digits=stem.rpartition("_")
    if prefix in {"index","middle","ring","pinky","thumb"} and digits in {"01","02"}:
        return f"{prefix}_{int(digits)+1:02d}_{side}"
    return None


def character_frame(name, rest, tails, mapping, axes):
    bone=mapping.get(name,name)
    matrix=rest[bone]
    child=mapping.get(next_joint(name),next_joint(name))
    if name in {"pelvis","head","neck_01"}:
        return axes.to_quaternion()
    if child in rest:
        primary=rest[child].translation-matrix.translation
    elif name.startswith("hand_"):
        # The Xsens take stops at the wrist. Its imported terminal bone tail
        # does not point along the palm. Use the neutral forearm's anatomical
        # direction for the palm axis, while preserving the captured wrist
        # rotation through the source rest-frame correction.
        lowerarm_name=name.replace("hand_","lowerarm_")
        lowerarm=mapping.get(lowerarm_name,lowerarm_name)
        primary=matrix.translation-rest[lowerarm].translation
    elif name.startswith("ball_"):
        foot=mapping.get(name.replace("ball","foot"),name.replace("ball","foot"))
        primary=matrix.translation-rest[foot].translation
    else:
        primary=tails[bone]-matrix.translation
    reference=axes.col[1].copy()
    if abs(primary.normalized().dot(reference))>.83:
        reference=axes.col[2].copy()
    return frame(primary,reference)


def lower_length(rest, mapping):
    def measure(side):
        joints=[rest[mapping.get(f"{name}_{side}",f"{name}_{side}")].translation for name in ("thigh","calf","foot")]
        return (joints[1]-joints[0]).length+(joints[2]-joints[1]).length
    return (measure("l")+measure("r"))*.5


def align_head_rotations(source_poses, forward, conversion, root_index, head_axes):
    # Measure the sustained heading relative to the displacement used by
    # the runtime pack. A constant rotation around world up preserves pitch,
    # roll and the captured movement around that heading across the loop.
    travel=conversion@Vector(source_poses[-1,root_index,:3]-source_poses[0,root_index,:3])
    travel.z=0.0
    if travel.length<.1:
        raise ValueError("Head alignment requires a captured interval that travels forward.")
    travel.normalize()
    up=Vector((0,0,1))
    yaw={}
    for name,(index,before,after) in head_axes.items():
        direction=Vector((0,0,0))
        for sample in source_poses:
            direction+=(conversion@Quaternion(sample[index,3:7])@before@after)@forward
        yaw[name]=math.atan2(travel.cross(direction).z,travel.dot(direction))
    return {"neck_01":Quaternion(up,.5*yaw["spine_03"]-yaw["neck_01"]),
            "head":Quaternion(up,-yaw["head"])}


def retarget_frames(arm, source_rig, source_poses, root_name, align_head=False, level_ground=False):
    source_world=Matrix(source_rig["objectMatrix"])
    source={bone["name"]:source_world@Matrix(bone["matrix"]) for bone in source_rig["bones"]}
    source_tails={bone["name"]:source_world@Vector(bone["tail"]) for bone in source_rig["bones"]}
    target={bone.name:bone.matrix_local.copy() for bone in arm.data.bones}
    tails={bone.name:bone.tail_local.copy() for bone in arm.data.bones}
    mapping=semantic_map(source,target)
    for role in ("pelvis","thigh_l","thigh_r","calf_l","calf_r","foot_l","foot_r","neck_01"):
        if role not in mapping:
            raise ValueError(f"Required mapping is missing for {role}")
    source_axes=body_basis(source,mapping)
    target_axes=body_basis(target,{})
    world_source=ground_basis(source_axes) if level_ground else source_axes
    world_target=ground_basis(target_axes) if level_ground else target_axes
    axis_conversion=(world_target@world_source.transposed()).to_quaternion()
    scale=lower_length(target,{})/lower_length(source,mapping)
    source_offset={}
    target_offset={}
    rest_local={}
    for bone in arm.pose.bones:
        name=bone.name
        bind=target[name]
        rest_local[name]=bone.parent.bone.matrix_local.inverted()@bind if bone.parent else bind
        if name not in mapping:
            continue
        mapped=mapping[name]
        source_offset[name]=source[mapped].to_quaternion().inverted()@character_frame(name,source,source_tails,mapping,source_axes)
        target_offset[name]=character_frame(name,target,tails,{},target_axes).inverted()@bind.to_quaternion()

    names={bone["name"]:i for i,bone in enumerate(source_rig["bones"])}
    root_index=names[root_name]
    root_origin=np.asarray(source_poses[0,root_index,:3])
    pelvis_rest=source[mapping["pelvis"]].translation.copy()
    if root_name!=mapping["pelvis"]:
        # Keep the bind-height reference and rebase only the capture's planar origin.
        pelvis_rest.x+=root_origin[0]-source[root_name].translation.x
        pelvis_rest.y+=root_origin[1]-source[root_name].translation.y
    head_alignment={}
    if align_head:
        # Studio derives its heading from the retargeted pelvis path, even
        # for a source with a separate root bone.
        spine_axes={name:(names[mapping[name]],source_offset[name],
                          target_offset[name]@target[name].to_quaternion().inverted())
                    for name in ("spine_03","neck_01","head")}
        head_alignment=align_head_rotations(source_poses,target_axes.col[1],axis_conversion,
                                            names[mapping["pelvis"]],spine_axes)
    for sample in source_poses:
        resolved={}
        expected={}
        for bone in arm.pose.bones:
            name=bone.name
            pose_parent=resolved[bone.parent.name] if bone.parent else Matrix.Identity(4)
            basis=pose_parent@rest_local[name]
            if name in mapping:
                source_data=sample[names[mapping[name]]]
                rotation=axis_conversion@Quaternion(source_data[3:7])@source_offset[name]@target_offset[name]
                if name in head_alignment:
                    rotation=head_alignment[name]@rotation
                expected[name]=rotation
                local=basis.to_quaternion().inverted()@rotation
                transform=local.to_matrix().to_4x4()
                if name=="pelvis":
                    delta=axis_conversion@(Vector(source_data[:3])-pelvis_rest)*scale
                    if root_name==mapping["pelvis"]:
                        planar=axis_conversion@Vector((root_origin[0]-pelvis_rest.x,root_origin[1]-pelvis_rest.y,0))*scale
                        delta-=planar
                    desired=target[name].translation+delta
                    transform.translation=basis.inverted()@desired
                bone.matrix_basis=transform
                resolved[name]=basis@transform
            else:
                bone.matrix_basis=Matrix.Identity(4)
                resolved[name]=basis
        bpy.context.view_layer.update()
        yield expected,scale,mapping,target_axes.col[1].copy()


def load_trial(job_path):
    job=json.loads(job_path.read_text())
    directory=Path(job["library"])
    manifest=json.loads((directory/"animation-manifest.json").read_text())
    asset, clip=next((asset,clip) for asset in manifest["assets"] for clip in asset.get("clips",[]) if clip["id"]==job["clip"])
    payload=json.loads((directory/clip["playback"]).read_text().split(",",1)[1].split(");",1)[0])
    poses=np.frombuffer(base64.b64decode(payload["poseData"]),dtype="<f4").reshape((-1,payload["boneCount"],7))
    times=np.asarray(payload["times"])
    a,b=job.get("frames",[0,len(poses)-1])
    step=job.get("sampleStep",1)
    overlap=job.get("loopOverlapFrames",0)
    if not (step>=1 and 0<=a<b<len(poses) and (b-a)%step==0):
        raise ValueError("The source interval needs evenly spaced samples including both endpoints.")
    if overlap<0 or overlap>(b-a)//4 or a<overlap or b+overlap>=len(poses):
        raise ValueError("The loop overlap needs matching captured frames on both sides.")
    sample_indices=np.arange(a,b+1,step)
    selected=poses[sample_indices]
    root=payload["rootIndex"]
    displacement=poses[b,root,:3]-poses[a,root,:3]
    displacement[2]=0.0
    closure=poses[b,:,:3]-poses[a,:,:3]-displacement
    source_seam=float(np.sqrt(np.mean(np.sum(closure**2,axis=1))))
    if overlap:
        if source_seam>.035:
            raise ValueError("Find a better matching captured phase before closing this loop.")
        # Crossfade the matching frames of the same recording across the seam.
        # Rebase the other cycle by the observed planar travel. Joint rotations
        # use shortest-path slerp, with half weight at the common endpoint.
        for i,at in enumerate(sample_indices):
            from_start=at-a
            from_end=b-at
            if min(from_start,from_end)>=overlap:
                continue
            before=from_start<from_end
            other=poses[at+(b-a if before else a-b)]
            t=min(from_start,from_end)/overlap
            weight=.5*(1-t*t*(3-2*t))
            shift=-displacement if before else displacement
            selected[i,:,:3]+=weight*(other[:,:3]+shift-selected[i,:,:3])
            for joint,q in enumerate(other[:,3:]):
                selected[i,joint,3:]=Quaternion(selected[i,joint,3:]).slerp(Quaternion(q),weight)
    return job,directory,asset["rigs"][clip["rig"]],clip,payload,selected,times[sample_indices]-times[a],float(times[a]),source_seam


def bake_trial(job_path, arm, parts, graph, scale, texture, width, indices, uv, attributes):
    job,library,source_rig,clip,source_playback,source,times,start,source_seam=load_trial(job_path)
    baked=[]; target=[]; angular=[]; maps=None
    names=[bone.name for bone in arm.pose.bones]
    index={name:i for i,name in enumerate(names)}
    align_head=job.get("alignHeadToPath",False)
    level_ground=job.get("alignGroundAxes",False)
    for expected,ratio,mapping,facing in retarget_frames(arm,source_rig,source,clip["root"],align_head,level_ground):
        baked.append(np.concatenate([part.sample(graph)[0] for part in parts])*scale)
        target.append([(*(bone.head*scale),*bone.matrix.to_quaternion()) for bone in arm.pose.bones])
        errors=[expected[name].rotation_difference(arm.pose.bones[name].matrix.to_quaternion()).angle for name in expected]
        angular.extend(min(error,math.tau-error) for error in errors)
        maps=mapping
    mesh=np.asarray(baked,dtype="<f4")
    poses=np.asarray(target,dtype="<f4")
    pelvis=index["pelvis"]
    # Only one constant transform changes the floor datum. There is no IK.
    toe_ids=[index["ball_l"],index["ball_r"]]
    footmask=np.min(mesh[:,:,2],axis=0)<np.percentile(np.min(mesh[:,:,2],axis=0),4)
    floor=float(np.min(mesh[:,footmask,2]))
    mesh[:,:,2]-=floor
    poses[:,:,2]-=floor
    source_names={bone["name"]:i for i,bone in enumerate(source_rig["bones"])}
    origin=poses[0,pelvis,:3].copy()
    tracks=poses[:,pelvis,:3]-origin
    span=np.linalg.norm(tracks[-1,:2])
    target_error=poses[-1,:,:3]-poses[0,:,:3]-tracks[-1]
    map_pairs=[(index[t],source_names[s]) for t,s in maps.items()]
    t_ids,s_ids=list(zip(*map_pairs))
    target_body=poses[:,t_ids,:3]-poses[:,pelvis,None,:3]
    source_body=source[:,s_ids,:3]-source[:,source_names[maps["pelvis"]],None,:3]
    source_axes=body_basis({b["name"]:Matrix(source_rig["objectMatrix"])@Matrix(b["matrix"]) for b in source_rig["bones"]},maps)
    target_axes=body_basis({b.name:b.bone.matrix_local for b in arm.pose.bones},{})
    if level_ground:
        source_axes=ground_basis(source_axes)
        target_axes=ground_basis(target_axes)
    conversion=np.asarray(target_axes@source_axes.transposed())
    body_error=target_body-(source_body@conversion.T)*(ratio*scale)
    rms=np.sqrt(np.mean(np.sum(body_error**2,axis=2),axis=1))/1.70
    slides={}
    for toe in toe_ids:
        dt=np.diff(times)
        toe_path=poses[:,toe,:3]
        speed=np.linalg.norm(np.diff(toe_path[:,:2],axis=0),axis=1)/dt
        vertical=np.abs(np.diff(toe_path[:,2],axis=0))/dt
        stance=(toe_path[:-1,2]<np.percentile(toe_path[:,2],25)+.018)&(vertical<.22)
        slides[names[toe]]=float(np.median(speed[stance])) if stance.any() else None
    duration=float(times[-1])
    payload={"boneNames":names,"parents":[index[bone.parent.name] if bone.parent else -1 for bone in arm.pose.bones],
             "times":times.tolist(),"rootIndex":pelvis,"hipsIndex":pelvis,"origin":origin.tolist(),
             "boneCount":len(names),"fps":clip["fps"],"facing":list(facing),"floor":0,
             "poseData":base64.b64encode(poses.tobytes()).decode("ascii")}
    result={"source":clip["id"],"interval":[start,start+duration],"frames":len(poses),"rigScale":float(ratio*scale),
            "sourceRoot":clip["root"],"targetPathLengthM":float(span),"targetNaturalSpeedMps":float(span)/duration,
            "sourceSeamRmsM":source_seam,"loopOverlapS":job.get("loopOverlapFrames",0)/clip["fps"],
            "alignHeadToPath":align_head,
            "alignGroundAxes":level_ground,
            "loopPositionRmsM":float(np.sqrt(np.mean(np.sum(target_error[list(t_ids)]**2,axis=1)))),
            "orientationTransferMaxDeg":math.degrees(max(angular)),"estimatedToeStanceSlipMps":slides,
            "map":maps,"normalizedTrajectoryError":rms.tolist()}
    destination=Path(job["output"])
    destination.mkdir(parents=True,exist_ok=True)
    (destination/"retarget-report.json").write_text(json.dumps(result,indent=2)+"\n")
    (destination/"target-rig.json").write_text(json.dumps({
        "bones":[{"name":bone.name,"parent":bone.parent.name if bone.parent else None,
                  "restMatrix":[list(row) for row in bone.bone.matrix_local]} for bone in arm.pose.bones],
        "skinnedParts":[{"name":part.obj.name,"vertices":len(part.vertices)} for part in parts]
    },indent=2)+"\n")
    (destination/"target-skeleton.js").write_text("MotionLab.register("+json.dumps(clip["id"]+"-target")+","+json.dumps(payload,separators=(",",":"))+");\n")
    source_toes=[source_names[maps[name]] for name in ("ball_l","ball_r") if name in maps]
    source_floor=np.min(source[:,source_toes,2],axis=1) if len(source_toes)==2 else np.empty(0)
    np.savez_compressed(destination/"target-mesh.npz",vertices=mesh,faces=np.asarray(indices,dtype="<u4"),
             uv=np.asarray(uv,dtype="<f4"),materials=attributes[:,0].astype("<f4"),times=times,origin=origin,
             root=poses[:,pelvis,:3],facing=np.asarray(facing),source_floor=source_floor)
    print("RETARGET_REPORT",json.dumps({k:v for k,v in result.items() if k not in {"map","normalizedTrajectoryError"}}))
