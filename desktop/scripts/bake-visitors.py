"""Bake Studio visitor meshes and vertex animation using MPFB in Blender.

Run with blender -b -t 2 -P desktop/scripts/bake-visitors.py -- MPFB_SRC SYSTEM_ASSETS DRESSES OUT
See desktop/licenses/STUDIO-VISITORS.txt for the source archives.
"""

import math
import struct
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector

bake_args = sys.argv[sys.argv.index("--") + 1:]
MPFB, SYSTEM, DRESSES, OUT = map(Path, bake_args[:4])
requested_cast = set(bake_args[4:])
sys.path.insert(0, str(MPFB))
# A source checkout uses Blender's ordinary add-on loader.
extension_path = bpy.utils.extension_path_user
bpy.utils.extension_path_user = lambda package, *args, **kwargs: (
    bpy.utils.user_resource("CONFIG", path="mpfb", create=True) if package == "mpfb"
    else extension_path(package, *args, **kwargs)
)
bpy.ops.preferences.addon_enable(module="mpfb")

from mpfb.services.humanservice import HumanService
from mpfb.services.targetservice import TargetService

UP = Vector((0, 0, 1))
FRONT = Vector((0, -1, 0))
RIGHT = Vector((-1, 0, 0))
WIDTH = 1024
CELL = 384
ATLAS = CELL * 3
WALK = 20
PEDAL = 12
PUSH = 10
STRIDE = 1.10
CAST = (
    # Age and proportions are authored independently of the visitor's route.
    ("short", 0.85, 0.47, 0.47, "asian", "young", "male_casualsuit03", "short01"),
    ("long", 0.12, 0.37, 0.36, "caucasian", "young", "female_casualsuit01", "long01"),
    ("curly", 0.17, 0.52, 0.62, "african", "young", "female_casualsuit02", "afro01"),
    ("cropped", 0.79, 0.53, 0.56, "african", "middleage", "male_casualsuit05", "short02"),
    ("bald", 0.81, 0.87, 0.60, "caucasian", "old", "male_casualsuit06", None),
    ("tied", 0.19, 0.60, 0.51, "asian", "middleage", "male_casualsuit06", "ponytail01"),
    ("youth", 0.50, 0.20, 0.48, "african", "young", "male_casualsuit01", "short03"),
    ("braided", 0.22, 0.50, 0.58, "african", "middleage", "female_sportsuit01", "braid01"),
    ("senior-bob", 0.14, 0.84, 0.56, "asian", "old", "female_casualsuit02", "bob02"),
    ("wavy", 0.78, 0.40, 0.35, "caucasian", "young", "male_elegantsuit01", "short04"),
    ("youth-bob", 0.15, 0.20, 0.44, "asian", "young", "female_casualsuit01", "bob01"),
    ("knit", 0.06, 0.40, 0.45, "caucasian", "young", "f_dress_11", "long01"),
    ("halter", 0.05, 0.38, 0.43, "caucasian", "young", "f_dress_04", "long01"),
)


def source(category, name):
    return SYSTEM / category / name / name


def diffuse(material):
    for line in material.read_text(encoding="utf8", errors="replace").splitlines():
        if line.startswith("diffuseTexture "):
            return material.parent / line.split(maxsplit=1)[1].strip()
    raise ValueError(f"Missing diffuse texture in {material}")


def load_cell(atlas, tile, path):
    image = bpy.data.images.load(str(path), check_existing=False)
    image.colorspace_settings.name = "Non-Color"
    image.scale(CELL, CELL)
    pixels = np.empty(CELL * CELL * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    x = tile % 3 * CELL
    y = tile // 3 * CELL
    pixel_map = pixels.reshape(CELL, CELL, 4)
    atlas[y:y + CELL, x:x + CELL, :] = pixel_map
    bpy.data.images.remove(image)


def image_file(atlas, name):
    image = bpy.data.images.new(name, width=ATLAS, height=ATLAS, alpha=True)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(atlas.ravel())
    image.filepath_raw = str(OUT / f"{name}.png")
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


def aim(bone, direction):
    matrix = bone.matrix.copy()
    rotation = (matrix.to_quaternion() @ Vector((0, 1, 0))).rotation_difference(direction.normalized())
    aimed = (rotation.to_matrix() @ matrix.to_3x3()).to_4x4()
    aimed.translation = matrix.translation
    bone.matrix = aimed
    bpy.context.view_layer.update()


def set_rotation(bone, axis, angle):
    matrix = bone.bone.matrix_local.to_quaternion()
    bone.rotation_quaternion = matrix.inverted() @ Quaternion(axis, angle) @ matrix


def solve_chain(upper, lower, end, pole):
    start = upper.head.copy()
    direction = (end - start).normalized()
    a, b = upper.length, lower.length
    distance = max(abs(a - b) + 0.001, min((end - start).length, a + b - 0.001))
    end = start + direction * distance
    along = (a * a - b * b + distance * distance) / (2 * distance)
    toward = (pole - direction * direction.dot(pole)).normalized()
    knee = start + direction * along + toward * math.sqrt(max(0, a * a - along * along))
    aim(upper, knee - start)
    aim(lower, end - lower.head)


def feet(phase):
    stance = 0.63
    reach = STRIDE * stance / 2
    if phase < stance:
        # Move backward at the body's speed while the shoe is on the ground.
        # Roll the ankle over the supporting heel, then over the toe.
        heel = max(0.0, 1 - phase / 0.115)
        toe = max(0.0, (phase - 0.49) / (stance - 0.49))
        return reach - STRIDE * phase, 0.027 * heel + 0.047 * toe, 0.17 * heel - 0.27 * toe
    t = (phase - stance) / (1 - stance)
    # Match the stance velocity at both ends. Lift promptly for toe clearance.
    ease = t * t * (3 - 2 * t)
    matching_velocity = -STRIDE * (1 - stance) * t * (1 - t) * (1 - 2 * t)
    advance = (2 * ease - 1) * reach + matching_velocity
    lift = 0.047 * (1 - t) + 0.027 * t + 0.105 * math.sin(math.pi * t)**1.4
    pitch = -0.27 * (1 - t) + 0.17 * t - 0.11 * math.sin(math.tau * t)
    return advance, lift, pitch


def pose(arm, kind, t, scale):
    bones = arm.pose.bones
    for bone in bones:
        bone.matrix_basis.identity()
        bone.rotation_mode = "QUATERNION"
    bpy.context.view_layer.update()
    root = bones["Root"]
    pelvis = bones["pelvis"].head.copy()
    cycle = math.tau * t
    walking = kind == "walk"
    hip_turn = 0.050 * math.sin(cycle) if walking else 0
    sway = 0.011 * math.cos(cycle) if walking else 0
    rise = -0.034 - 0.014 * math.cos(2 * cycle) if walking else -0.015
    forward = 0.0
    seat = kind in ("seat", "chair", "pedal", "swing")
    if seat:
        forward, rise = {
            "seat": (0, 0.105), "chair": (-0.13, 0.745), "pedal": (-0.18, 1.045), "swing": (0, 0.115)
        }[kind]
        rise = rise / scale - pelvis.z
        sway = hip_turn = 0
    elif kind == "glide":
        rise = -0.105

    offset = FRONT * (forward / scale) + UP * rise + RIGHT * sway
    root.location = root.bone.matrix_local.to_3x3().inverted() @ offset
    set_rotation(bones["pelvis"], UP, hip_turn)
    set_rotation(bones["spine_01"], UP, -hip_turn * 1.55)
    if walking:
        set_rotation(bones["spine_02"], RIGHT, 0.035)
    if kind in ("pedal", "glide", "swing"):
        set_rotation(bones["spine_02"], RIGHT, {"pedal": 0.53, "glide": 0.19, "swing": -0.10}[kind])
    bpy.context.view_layer.update()

    for side, suffix in ((-1, "_l"), (1, "_r")):
        upper = bones["thigh" + suffix]
        lower = bones["calf" + suffix]
        foot = bones["foot" + suffix]
        rest_forward = foot.bone.head_local.dot(FRONT)
        rest_z = foot.bone.head_local.z
        step = (t + (0.5 if side == 1 else 0)) % 1
        pitch = 0.0
        if walking or kind == "idle":
            advance, lift, pitch = feet(step) if walking else (0.0, 0.0, 0.0)
            stance_width = max(0.065, min(0.115, abs(foot.bone.head_local.dot(RIGHT) * scale)))
            ankle = FRONT * (advance + rest_forward * scale) + UP * (rest_z * scale + lift) + RIGHT * (side * stance_width)
        elif kind == "pedal":
            pedal = step * math.tau
            ankle = FRONT * (-0.12 + 0.153 * math.cos(pedal)) + UP * (0.45 + 0.153 * math.sin(pedal)) + RIGHT * (side * 0.15)
            pitch = 0.13 * math.sin(pedal)
        elif kind == "chair":
            ankle = FRONT * 0.32 + UP * 0.265 + RIGHT * (side * 0.117)
        elif kind == "glide":
            ankle = FRONT * (side * 0.08) + UP * (rest_z * scale + 0.045) + RIGHT * (side * 0.123)
        else:
            ankle = FRONT * (0.385 if kind == "swing" else 0.335) - UP * 0.265 + RIGHT * (side * 0.109)
        solve_chain(upper, lower, ankle / scale, FRONT)
        rest_matrix = foot.bone.matrix_local
        rotation = (Quaternion(RIGHT, pitch).to_matrix() @ rest_matrix.to_3x3()).to_4x4()
        rotation.translation = foot.head
        foot.matrix = rotation

        shoulder = bones["upperarm" + suffix]
        forearm = bones["lowerarm" + suffix]
        hand = bones["hand" + suffix]
        if walking or kind == "idle":
            arm_swing = 0.116 * math.cos((step - 0.04) * math.tau) if walking else 0.0
            relaxed_reach = (shoulder.length + forearm.length) * 0.965
            wrist = shoulder.head + FRONT * (0.036 + arm_swing) - UP * relaxed_reach + RIGHT * (side * 0.027)
        elif kind == "pedal":
            wrist = (FRONT * 0.39 + UP * 1.045 + RIGHT * (side * 0.215)) / scale
        elif kind == "chair":
            wrist = (FRONT * (-0.115 + 0.145 * math.sin(cycle))
                     + UP * (0.545 + 0.092 * math.cos(cycle)) + RIGHT * (side * 0.255)) / scale
        elif kind == "glide":
            wrist = shoulder.head + FRONT * (side * 0.095) - UP * 0.39 + RIGHT * (side * 0.145)
        else:
            wrist = (FRONT * (0.305 if kind == "swing" else 0.285) + UP * (0.238 if kind == "swing" else 0.18) + RIGHT * (side * 0.160)) / scale
        solve_chain(shoulder, forearm, wrist, -FRONT + RIGHT * (side * 0.46))
        hand_direction = (forearm.tail - forearm.head).normalized()
        if seat:
            hand_direction = (FRONT + 0.28 * hand_direction - UP * 0.24).normalized()
        aim(hand, hand_direction)



def drape_skirt(coords, normals, rest, pelvis_rest, pelvis_pose, short_hem):
    """Bring the short skirt over both thighs as a single piece of fabric."""
    bend = Quaternion(RIGHT, 1.36).to_matrix()
    rest = np.asarray(rest)
    hip = np.array(pelvis_rest)
    posed_hip = np.array(pelvis_pose)
    blend = np.clip((hip[2] + 0.052 - rest[:, 2]) / 0.14, 0, 1)
    blend = (blend * blend * (3 - 2 * blend))[:, None]
    turn = np.array(bend)
    skirt = rest - hip
    if short_hem:
        # Bring the knit hem up the thigh without narrowing it across the lap.
        hem_weight = np.clip((-0.065 - skirt[:, 2]) / 0.16, 0, 1)
        skirt[:, 2] = np.where(skirt[:, 2] < -0.065, -0.065 + (skirt[:, 2] + 0.065) * 0.27, skirt[:, 2])
    lap = skirt @ turn.T + posed_hip
    lap += np.array((0, -0.022, 0.028))
    if short_hem:
        # Settle the shortened front edge into a shallow curve across the thighs.
        over_thighs = np.clip((posed_hip[1] - lap[:, 1] - 0.09) / 0.10, 0, 1)
        across_lap = np.clip(1 - abs(skirt[:, 0]) / 0.18, 0, 1)
        lap[:, 2] -= 0.024 * hem_weight * over_thighs * across_lap
    return coords * (1 - blend) + lap * blend, normals * (1 - blend) + normals @ turn.T * blend


def octahedron(normal):
    normal /= np.abs(normal).sum(axis=1)[:, None].clip(1e-8)
    yz = normal[:, 1:].copy()
    back = normal[:, 0] < 0
    yz[back] = (1 - np.abs(yz[back, ::-1])) * np.sign(yz[back] + 1e-8)
    return np.rint((yz * 0.5 + 0.5) * 255).astype(np.uint8)


def scene_coordinates(coords):
    return np.column_stack((-coords[:, 1], coords[:, 2], -coords[:, 0]))


class Part:
    def __init__(self, obj, tile, tint=0):
        self.obj = obj
        self.tile = tile
        self.tint = tint
        self.vertices = None
        self.uv = []
        self.corners = []

    def topology(self, graph, offset):
        evaluated = self.obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        self.vertices = []
        remap = {}
        uv_layer = mesh.uv_layers.active.data
        for triangle in mesh.loop_triangles:
            for loop_id in (triangle.loops[0], triangle.loops[2], triangle.loops[1]):
                index = mesh.loops[loop_id].vertex_index
                u, v = uv_layer[loop_id].uv
                key = (index, round(u, 6), round(v, 6))
                if key not in remap:
                    remap[key] = len(remap) + offset
                    self.vertices.append(index)
                    self.uv.append(((self.tile % 3 + min(0.997, max(0.003, u))) / 3,
                                    1 - (self.tile // 3 + min(0.997, max(0.003, v))) / 3))
                self.corners.append(remap[key])
        evaluated.to_mesh_clear()

    def sample(self, graph):
        evaluated = self.obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        coords = np.empty(3 * len(mesh.vertices), dtype=np.float32)
        normals = np.empty_like(coords)
        mesh.vertices.foreach_get("co", coords)
        mesh.vertices.foreach_get("normal", normals)
        evaluated.to_mesh_clear()
        return coords.reshape(-1, 3)[self.vertices], normals.reshape(-1, 3)[self.vertices]


def bake(cast):
    name, gender, age, weight, heritage, skin_age, clothes, hair = cast
    print(f"Baking {name}", flush=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=True)
    macro = TargetService.get_default_macro_info_dict()
    macro.update(gender=gender, age=age, weight=weight, muscle=0.35)
    macro["race"] = {key: 0.82 if key == heritage else 0.09 for key in macro["race"]}
    body = HumanService.create_human(macro_detail_dict=macro)
    if name == "knit":
        face = MPFB / "mpfb/data/targets/expression/units/caucasian"
        for gesture, weight in (("mouth-corner-puller",.43),("mouth-open",.065),
                                ("eye-left-slit",.118),("eye-right-slit",.118)):
            TargetService.load_target(body,str(face / f"{gesture}.target.gz"),weight=weight,name=gesture)
    arm = HumanService.add_builtin_rig(body, "game_engine")

    def garment(path, kind):
        return HumanService.add_mhclo_asset(str(path), body, asset_type=kind, subdiv_levels=0, material_type="NO_MATERIAL")

    sex = "male" if gender > 0.5 else "female"
    skin = f"{skin_age}_{heritage}_{sex}"
    dress = name in ("knit", "halter")
    clothes_path = DRESSES / clothes / clothes if dress else source("clothes", clothes)
    shoes_path = source("clothes", "shoes02" if dress else "shoes01")
    clothes_obj = garment(clothes_path.with_suffix(".mhclo"), "Clothes")
    shoe_obj = garment(shoes_path.with_suffix(".mhclo"), "Clothes")
    eyes = garment(source("eyes", "low-poly").with_suffix(".mhclo"), "Eyes")
    brow = source("eyebrows", "eyebrow001")
    eyebrows = garment(brow.with_suffix(".mhclo"), "Eyebrows")
    parts = [Part(body, 0), Part(clothes_obj, 1, 2 if name == "knit" else int(not dress)),
             Part(shoe_obj, 2), Part(eyes, 3), Part(eyebrows, 4)]
    atlas = np.ones((ATLAS, ATLAS, 4), dtype=np.float32)
    tiles = [diffuse(source("skins", skin).with_suffix(".mhmat")),
             diffuse(clothes_path.with_suffix(".mhmat")), diffuse(shoes_path.with_suffix(".mhmat")),
             SYSTEM / "eyes" / "materials" / ("blue_eye.png" if name in ("bald", "halter") else "brown_eye.png"),
             diffuse(brow.with_suffix(".mhmat"))]
    if hair:
        hair_path = source("hair", hair)
        parts.append(Part(garment(hair_path.with_suffix(".mhclo"), "Hair"), 5, 3 if dress else 0))
        if dress:
            alternative = "joepal_long_01_blond" if name == "halter" else "toigo_long_01_black"
            hair_mat = next((hair_path.parent / alternative).glob("*.mhmat"))
        else:
            hair_mat = hair_path.with_suffix(".mhmat")
        tiles.append(diffuse(hair_mat))
    for i, path in enumerate(tiles):
        load_cell(atlas, i, path)
    image_file(atlas, name)
    graph = bpy.context.evaluated_depsgraph_get()
    indices, texcoords, attributes = [], [], []
    start = 0
    for part in parts:
        part.topology(graph, start)
        start += len(part.vertices)
        indices.extend(part.corners)
        texcoords.extend(part.uv)
        xyz, _ = part.sample(graph)
        attributes.extend((part.tint, p[2]) for p in xyz)

    attributes = np.asarray(attributes, dtype="<f4")
    rest, _ = parts[0].sample(graph)
    scale = 1.70 / rest[:, 2].max()
    if dress:
        # Anchor the cap through the nape. Only the free lengths of hair
        # drape and move, regardless of the unscaled MakeHuman head height.
        hair_vertices = attributes[:, 0] == 3
        scalp_drop = (attributes[hair_vertices, 1].max() - attributes[hair_vertices, 1]) * scale
        attributes[hair_vertices, 1] = np.clip((scalp_drop - 0.23) / 0.32, 0, 1)
    rows = math.ceil(start / WIDTH)
    frame_list = [("swing", 0)] if dress else (
        [("walk", i / WALK) for i in range(WALK + 1)] + [("pedal", i / PEDAL) for i in range(PEDAL + 1)]
        + [("seat", 0)] + [("chair", i / PUSH) for i in range(PUSH + 1)] + [("glide", 0), ("idle", 0)]
    )
    positions = np.zeros((len(frame_list), rows * WIDTH, 4), dtype="<f2")
    normals = np.zeros((len(frame_list), rows * WIDTH, 2), dtype=np.uint8)
    if dress:
        skirt_rest, _ = parts[1].sample(graph)
        pelvis_rest = arm.data.bones["pelvis"].head_local.copy()
    for i, (kind, time) in enumerate(frame_list):
        pose(arm, kind, time, scale)
        cursor = 0
        for part in parts:
            coords, normal = part.sample(graph)
            if dress and part.obj == clothes_obj:
                coords, normal = drape_skirt(coords, normal, skirt_rest, pelvis_rest, arm.pose.bones["pelvis"].head, name == "knit")
            if name == "knit" and part.obj == eyebrows:
                # Preserve the arch and fill out the outer half of each brow.
                for side in (-1, 1):
                    brow_vertices = coords[:, 0] * side > 0
                    lateral = abs(coords[brow_vertices, 0])
                    height = coords[brow_vertices, 2]
                    arch = np.polyval(np.polyfit(lateral, height, 2), lateral)
                    along_brow = (lateral - lateral.min()) / np.ptp(lateral)
                    thickness = np.interp(along_brow, [0, 0.5, 1], [1.8, 2.15, 3.3])
                    coords[brow_vertices, 2] = arch + thickness * (height - arch)
            if part.tint == 3:
                # Set the seated hair over the shoulders. The shader animates
                # from this rest shape and keeps the centre strands ahead of the hard backrest.
                length = attributes[cursor:cursor + len(coords), 1]
                coords[:, 1] -= length**1.6 * 0.115 / scale
                if name == "knit":
                    coords[:, 0] *= 1.16 + .05 * np.sin(length * 9.0)
            end = cursor + len(coords)
            positions[i, cursor:end, :3] = scene_coordinates(coords) * scale
            normals[i, cursor:end, :] = octahedron(scene_coordinates(normal))
            cursor = end
    print(f"{name} {start} vertices {len(indices) // 3} triangles {rows} rows", flush=True)
    assert np.isfinite(positions).all()
    raw = b"".join((
        struct.pack("<4s5I", b"PNV1", start, len(indices), WIDTH, rows, len(frame_list)),
        np.asarray(texcoords, dtype="<f4").tobytes(),
        attributes.tobytes(),
        np.asarray(indices, dtype="<i4").tobytes(),
        positions.tobytes(), normals.tobytes(),
    ))
    compressed = subprocess.run(["zstd", "-q", "-12", "--stdout", "-"], input=raw, capture_output=True, check=True).stdout
    (OUT / f"{name}.vat.zst").write_bytes(struct.pack("<I", len(raw)) + compressed)


OUT.mkdir(parents=True, exist_ok=True)
if unknown := requested_cast - {character[0] for character in CAST}:
    raise SystemExit(f"Unknown visitor meshes: {', '.join(sorted(unknown))}")
for character in CAST:
    if not requested_cast or character[0] in requested_cast:
        bake(character)
