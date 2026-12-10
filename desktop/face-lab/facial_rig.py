"""Build a single-character facial study with MPFB's published ARKit targets."""
import base64
import json
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion
from mpfb.services.faceservice import ARKIT_FACEUNITS
from mpfb.services.targetservice import TargetService

# Face Geometry uses camera X right, Y up and Z toward camera. MPFB is Z up
# and the neutral face points along -Y, so no per-joint angle offset is needed.
CAMERA_TO_ARM = Matrix(((1,0,0),(0,0,-1),(0,1,0)))
EYE_CHANNELS = frozenset(name for name in ARKIT_FACEUNITS if name.startswith("eyeLook"))


def recorded_rotation(values):
    if not values:
        return None
    matrix=Matrix(np.asarray(values).reshape(4,4).T.tolist())
    return matrix.to_quaternion()


def set_head(head, recorded, neutral):
    if recorded is None or neutral is None:
        head.rotation_quaternion=Quaternion()
        return
    rest=head.bone.matrix_local.to_quaternion()
    basis=CAMERA_TO_ARM.to_quaternion()
    head.rotation_quaternion=rest.inverted()@basis@(recorded@neutral.inverted())@basis.inverted()@rest


def jaw_rotation(reference, deformed, pivot):
    # Orthogonal Procrustes at the fitted condyle. Upper teeth follow the head;
    # lower teeth follow a rigid transform derived from the authored jaw shape.
    a=reference-pivot
    b=deformed-pivot
    u,_,v=np.linalg.svd(a.T@b)
    u[:,-1]*=np.sign(np.linalg.det(u@v))
    return u@v


def prepare_dental_bone(arm, teeth):
    # Keep the authored skin targets in charge of the face. Give the oral
    # proxies their own copy of the fitted joint so those targets do not
    # receive a second jaw rotation through the armature.
    layer = bpy.context.view_layer
    active = layer.objects.active
    layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    bones = arm.data.edit_bones
    jaw = bones["jaw"]
    dental = bones.new("captureDentalJaw")
    dental.head = jaw.head
    dental.tail = jaw.tail
    dental.roll = jaw.roll
    dental.parent = jaw.parent
    bones["tongue00"].parent = dental
    bpy.ops.object.mode_set(mode="OBJECT")
    layer.objects.active = active
    weights = teeth.obj.vertex_groups["jaw"]
    weights.name = "captureDentalJaw"
    dental = arm.pose.bones[weights.name]
    dental.rotation_mode = "QUATERNION"
    return dental, sum(any(group.group == weights.index and group.weight == 1.0
                           for group in vertex.groups) for vertex in teeth.obj.data.vertices)


def as_array(value,dtype):
    return base64.b64encode(np.asarray(value,dtype=dtype).tobytes()).decode("ascii")


def skinned_points(body, graph):
    evaluated=body.evaluated_get(graph)
    mesh=evaluated.to_mesh()
    xy=np.empty(len(mesh.vertices)*3,dtype=np.float32)
    mesh.vertices.foreach_get("co",xy)
    evaluated.to_mesh_clear()
    return xy.reshape(-1,3)


def morph_reference(body, vertices):
    # The body's wardrobe mask changes evaluated vertex indices. Dental
    # landmarks are defined on the stable MakeHuman base correspondence.
    blocks=body.data.shape_keys.key_blocks
    model=np.asarray([tuple(blocks[0].data[i].co) for i in vertices])
    for key in blocks[1:]:
        if key.value==0 or key.mute:
            continue
        model+=np.asarray([tuple(key.data[i].co-key.relative_key.data[i].co) for i in vertices])*key.value
    return model


def facial_region(parts, graph, indices, uv, scale):
    neutral=np.concatenate([part.sample(graph)[0] for part in parts])*scale
    level=neutral[:,2].max()
    faces=np.asarray(indices,dtype=np.uint32).reshape(-1,3)
    retained=faces[(neutral[faces,2]>level-.43).any(axis=1)]
    used,map_index=np.unique(retained,return_inverse=True)
    return neutral,used,map_index.reshape(-1),np.asarray(uv).reshape(-1,2)[used]


def bake_face(job_path,arm,body,parts,graph,scale,indices,uv,name):
    job=json.loads(job_path.read_text())
    target_pack=Path(job["targets"])
    output=Path(job["output"])
    output.mkdir(parents=True,exist_ok=True)
    capture=json.loads(Path(job["capture"]).read_text())
    keys={}
    for channel in ARKIT_FACEUNITS:
        if channel in EYE_CHANNELS:
            continue
        target=target_pack/f"{channel}.target"
        if target.is_file():
            keys[channel]=TargetService.load_target(body,str(target),name=channel,weight=0)
    if not {"jawOpen","mouthSmileLeft","eyeBlinkLeft"}<=set(keys):
        raise ValueError("The MPFB ARKit pack is missing required face targets.")
    head=arm.pose.bones["head"]
    head.rotation_mode="QUATERNION"
    dental_part = next(part for part in parts if part.tile == 7)
    dental, lower_teeth = prepare_dental_bone(arm, dental_part)
    pivot = np.asarray(dental.bone.head_local)
    dental_basis = dental.bone.matrix_local.to_quaternion()
    jaw_group=body.vertex_groups.get("jaw")
    jaw_vertices=[vertex.index for vertex in body.data.vertices if jaw_group and
                  any(group.group==jaw_group.index and group.weight>.87 for group in vertex.groups)]
    if len(jaw_vertices)<20:
        raise ValueError("The fitted jaw does not have a sufficient stable vertex group.")
    bpy.context.view_layer.update()
    base_skin=skinned_points(body,graph)
    neutral_jaw=morph_reference(body,jaw_vertices)
    neutral,used,retained,texture_uv=facial_region(parts,graph,indices,uv,scale)
    neutral_pose=neutral.copy()
    def set_pose(coefficients, rotation, default_rotation):
        for channel,key in keys.items():
            key.value=float(coefficients.get(channel,0))
        set_head(head,rotation,default_rotation)
        fitted = jaw_rotation(neutral_jaw, morph_reference(body,jaw_vertices), pivot)
        dental.rotation_quaternion = dental_basis.inverted() @ Matrix(fitted.T.tolist()).to_quaternion() @ dental_basis

    def evaluate(coefficients, rotation=None, default_rotation=None):
        set_pose(coefficients, rotation, default_rotation)
        bpy.context.view_layer.update()
        return np.concatenate([part.sample(graph)[0] for part in parts]) * scale

    poses=[]
    previous_valid=None
    rotations=[]
    for item in capture["frames"]:
        if item["processed"] is None:
            poses.append(previous_valid if previous_valid is not None else neutral_pose[used])
            continue
        rotation=recorded_rotation(item.get("processedHeadMatrix"))
        if rotation:
            rotations.append(rotation)
        previous_valid=evaluate(item["processed"],rotation,rotations[0] if rotations else None)[used]
        poses.append(previous_valid)
    neutral_shape=evaluate({})[used]
    single={channel:evaluate({channel:1})[used] for channel in keys}
    combos={
        "Smile and jaw": {"mouthSmileLeft":.72,"mouthSmileRight":.72,"jawOpen":.55},
        "Smile and squint": {"mouthSmileLeft":.61,"mouthSmileRight":.61,"eyeSquintLeft":.56,"eyeSquintRight":.56},
        "Smile left": {"mouthSmileLeft":.85},
        "Blink": {"eyeBlinkLeft":1,"eyeBlinkRight":1},
        "Pucker and jaw": {"mouthPucker":.70,"jawOpen":.31},
    }
    combo_shapes=[evaluate(v)[used] for v in combos.values()]
    position=np.asarray(poses,dtype=np.float32)
    controls=np.asarray([neutral_shape,*single.values(),*combo_shapes],dtype=np.float32)
    head_position=(neutral_shape.max(axis=0)+neutral_shape.min(axis=0))*.5
    high=float(neutral[:,2].max())
    focus=[float(head_position[0]),float(head_position[1]),high-.16]
    nominal_height=float(np.ptp(base_skin[:,2])*scale)
    report={"identity":name,"topology":"MPFB MakeHuman basemesh correspondence",
            "bodyVertices":len(body.data.vertices),"bodyEdges":len(body.data.edges),"bodyFaces":len(body.data.polygons),
            "facialStudyVertices":int(len(used)),"armatureBones":len(arm.data.bones),
            "parts":[{"asset":part.obj.name,"vertices":len(part.obj.data.vertices),
                      "vertexGroups":len(part.obj.vertex_groups)} for part in parts],
            "pivotCoordinatesM":{bone:list(np.asarray(arm.data.bones[bone].head_local)*float(scale))
                                  for bone in ("jaw","eye.L","eye.R","head","tongue00")},
            "supportedShapes":list(keys),"unsupportedEyes":sorted(EYE_CHANNELS),
            "captureMissing":capture["missing"],"samples":len(poses),"heldMissingFrames":sum(f["processed"] is None for f in capture["frames"]),
            "maxCombinedDisplacementM":{label:float(np.linalg.norm(coords-neutral_shape,axis=1).max())
                                        for label,coords in zip(combos,combo_shapes)},
            "maxCaptureDisplacementM":float(np.linalg.norm(position-neutral_shape,axis=2).max()),
            "dentalRigidFitVertices":lower_teeth}
    positions=np.concatenate((position,controls),axis=0)
    quantum=max(.0001,float(np.max(np.abs(positions)))/32765)
    js={"vertices":len(used),"quantum":quantum,"positions":as_array(np.round(positions/quantum),"<i2"),
        "indices":as_array(retained,"<u4"),"uv":as_array(texture_uv,"<f4"),"atlas":name+".png",
        "sampleCount":len(position),"channels":list(keys),"combinations":list(combos),"focus":focus,
        "height":nominal_height,"report":report}
    (output/"face-geometry.json").write_text(json.dumps(js,separators=(",",":"))+"\n")
    (output/"rig-audit.json").write_text(json.dumps(report,indent=2)+"\n")
    fps=int(capture["fps"])
    bpy.context.scene.render.fps=fps
    reference=None
    for item in capture["frames"]:
        if item["processed"] is None:
            continue
        rotation=recorded_rotation(item.get("processedHeadMatrix"))
        reference=reference or rotation
        frame=1+item["time"]*fps
        set_pose(item["processed"], rotation, reference)
        for key in keys.values():
            key.keyframe_insert("value",frame=frame)
        head.keyframe_insert("rotation_quaternion",frame=frame)
        dental.keyframe_insert("rotation_quaternion",frame=frame)
    bpy.context.scene.frame_start=1
    bpy.context.scene.frame_end=1+round(capture["frames"][-1]["time"]*fps)
    bpy.context.scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(output/f"{name}-facial-study.blend"),compress=True)
    print("FACE_PROTOTYPE",json.dumps(report))
