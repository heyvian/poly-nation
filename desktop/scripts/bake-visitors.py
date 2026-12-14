"""Bake Studio visitor meshes and vertex animation using MPFB in Blender.

Run with blender -b -t 2 -P desktop/scripts/bake-visitors.py -- MPFB_SRC SYSTEM_ASSETS DRESSES OUT
See desktop/licenses/STUDIO-VISITORS.txt for the source archives.
"""

import argparse
import csv
import json
import math
import struct
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("mpfb", type=Path)
parser.add_argument("system", type=Path)
parser.add_argument("dresses", type=Path)
parser.add_argument("out", type=Path)
parser.add_argument("cast", nargs="*")
parser.add_argument("--walk-profiles", type=Path)
parser.add_argument("--kiss-profiles", type=Path)
parser.add_argument("--activity-profiles", type=Path)
clips = parser.add_mutually_exclusive_group()
clips.add_argument("--update-walks-from", type=Path, help="Replace the first walking cycle in an existing asset set")
clips.add_argument("--update-swings-from", type=Path, help="Replace the seated swing cycle for knit or halter in an existing asset set")
parser.add_argument("--retarget-trial", type=Path, help="Export an isolated skeletal retarget study from a motion catalogue")
parser.add_argument("--face-trial", type=Path, help="Export an isolated facial rig and recorded performance study")
options = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
MPFB, SYSTEM, DRESSES, OUT = options.mpfb, options.system, options.dresses, options.out
requested_cast = set(options.cast)
WALK_PROFILES = json.loads(options.walk_profiles.read_text()) if options.walk_profiles else {}
KISS_PROFILES = json.loads(options.kiss_profiles.read_text()) if options.kiss_profiles else {}
ACTIVITY_PROFILES = json.loads(options.activity_profiles.read_text()) if options.activity_profiles else {}
WALK_BODY = WALK_PROFILES.get("ordinary_walk_body")
if options.update_walks_from and not WALK_BODY:
    parser.error("--update-walks-from requires the ordinary walk body capture in --walk-profiles")
if options.update_swings_from and (not requested_cast or requested_cast - {"knit", "halter"}):
    parser.error("--update-swings-from requires a swing rider in cast: knit or halter")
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
PEDAL = 6
PUSH = 6
STRIDE = 1.24
CANE_STRIDE = .86
CANE_CAST = {"short", "curly", "bald", "senior-bob"}
CROSS_LEGGED_CAST = {"braided", "cropped"}
STANCE = 0.62
HEEL_ROLL = 0.19
TOE_ROLL = -0.37
COMPANION_MUSCLE = {"knit": 0.42, "halter": 0.65}
SEATMATE_CAPTURE_FPS = 60
SEATMATE_BAKE_FPS = 10
SEATMATE_TAKE_SECONDS = 8
ELDER_PORTRAITS = {"elder-woman", "elder-man"}
ACTIVITY_CAST = {"short", "long", "curly", "cropped", "bald", "braided", "senior-bob", "wavy"} | ELDER_PORTRAITS
ACTIVITY_POSES = ("bench", "bench_kiss", "bench_lean", "neck", "hold_left", "hold_right", "picnic",
                  "catch", "frisbee", "football", "balance", "balance_step")
KISS_FRAMES = {"pole_back":13, "pole_front":13, "quick_back":9, "quick_front":9, "blow_kiss":13}
PAIR_POSES = ("pole_back", "pole_front", "quick_back", "quick_front")
CAPTURED_ACTIVITIES = {"short":"sitting_drinking", "curly":"sitting_clap", "long":"sitting_cheer",
                       "cropped":"crouch", "wavy":"soccer_stall"}
HAND_POSES = ("hold_left", "hold_right")
# Centre vertices on the upper and lower lips of the MPFB base topology.
LIP_CENTRE = (466, 467, 509)
WALK_TAKES = {
    "short": ("mvn325", .86), "long": ("mvn333", .80), "curly": ("mvn334", .78),
    "cropped": ("mvn238", .53), "bald": ("mvn344", .40), "tied": ("mvn237", .52),
    "youth": ("mvn329", .47), "braided": ("mvn320", .58), "senior-bob": ("mvn357", .26),
    "wavy": ("mvn358", .27), "youth-bob": ("mvn332", .42), "knit": ("mvn325", .78),
    "halter": ("mvn356", .29), "elder-man": ("mvn344", .30), "elder-woman": ("mvn357", .24),
}
# CMU trial 02_01, left strike at frame 134 and right at frame 68 (one-based).
# Average mirrored strides and sample their pelvis lift and sway (metres), hip
# yaw, relative chest yaw, chest roll and pitch (radians), wrist travel (m),
# and elbow flexion (degrees). Limb IK still fits each Studio body and shoe.
WALK_REFERENCE = np.array([
    [-.001,  .000, -.121,  .101,  .028,  .024, -.113, 16.0],
    [-.019, -.007, -.105,  .109,  .035, -.005, -.097, 14.4],
    [-.006, -.015, -.090,  .081,  .029, -.020, -.025, 19.3],
    [ .004, -.019, -.010, -.002,  .001, -.003,  .079, 31.9],
    [ .003, -.018,  .076, -.071, -.018,  .016,  .169, 49.9],
    [ .000, -.013,  .136, -.112, -.022,  .018,  .211, 61.4],
    [-.008, -.006,  .123, -.117, -.032, -.018,  .193, 60.3],
    [ .002,  .003,  .101, -.096, -.021, -.025,  .131, 42.7],
    [ .013,  .007,  .016, -.012,  .005, -.011,  .042, 23.1],
    [ .013,  .005, -.071,  .049,  .024,  .005, -.057, 16.5],
])
CAST = (
    # Age and proportions are authored independently of the visitor's route.
    ("short", 0.85, 0.47, 0.47, "asian", "young", "male_casualsuit03", "short01"),
    ("long", 0.12, 0.37, 0.36, "caucasian", "young", "female_casualsuit01", "long01"),
    ("curly", 0.17, 0.52, 0.62, "african", "young", "female_casualsuit02", "afro01"),
    ("cropped", 0.79, 0.53, 0.56, "african", "middleage", "male_casualsuit05", "short02"),
    ("bald", 0.81, 0.87, 0.60, "caucasian", "old", "male_casualsuit06", None),
    ("elder-man", 0.87, 0.98, 0.56, "caucasian", "old", "male_casualsuit06", "short02"),
    ("tied", 0.19, 0.60, 0.51, "asian", "middleage", "male_casualsuit06", "ponytail01"),
    ("youth", 0.50, 0.20, 0.48, "african", "young", "male_casualsuit01", "short03"),
    ("braided", 0.22, 0.50, 0.58, "african", "middleage", "female_sportsuit01", "braid01"),
    ("senior-bob", 0.14, 0.84, 0.56, "asian", "old", "female_casualsuit02", "bob02"),
    ("elder-woman", 0.12, 0.97, 0.51, "asian", "old", "female_casualsuit02", "bob02"),
    ("wavy", 0.78, 0.40, 0.35, "caucasian", "young", "male_elegantsuit01", "short04"),
    ("youth-bob", 0.15, 0.20, 0.44, "asian", "young", "female_casualsuit01", "bob01"),
    ("knit", 0.06, 0.40, 0.31, "caucasian", "young", "f_dress_11", "long01"),
    ("halter", 0.05, 0.38, 0.46, "caucasian", "young", "f_dress_04", "long01"),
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
    if options.update_walks_from:
        return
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


def smooth(value):
    t = min(1.0, max(0.0, value))
    return t * t * (3.0 - 2.0 * t)


def seatmate_expression(phase, capture):
    seconds = phase * SEATMATE_TAKE_SECONDS
    look = smooth((seconds - .85) / .28) * (1.0 - smooth((seconds - 1.40) / .86))
    gaze = look * (1.0 - smooth((seconds - 1.34) / .30))
    delight = smooth((seconds - 1.19) / .15) * (1.0 - smooth((seconds - 1.39) / .25))
    turning = smooth((seconds - 1.31) / .58) * (1.0 - smooth((seconds - 2.57) / .38))
    ride_brace = smooth((seconds - 3.20) / .50) * (1.0 - smooth((seconds - 3.74) / .66))
    brace = max(turning, ride_brace)
    blink = 0.91 * smooth((seconds - 5.59) / .11) * (1.0 - smooth((seconds - 5.70) / .15))
    sample = min(seconds * SEATMATE_CAPTURE_FPS, len(capture) - 1)
    before = int(sample)
    weight = sample - before
    micro_pose = capture[before] * (1.0 - weight) + capture[min(before + 1, len(capture) - 1)] * weight
    # Keep fine head motion continuous through the turn and settle around the brace clip.
    boundaries = (0.0, 3.0, 4.6, SEATMATE_TAKE_SECONDS)
    motion = smooth(min(abs(seconds - boundary) for boundary in boundaries) / .24)
    amount = motion * (1.0 - .65 * look) * (1.0 - .7 * brace)
    yaw, pitch, roll = np.radians(micro_pose) * amount * np.array((.26, .31, .24))
    return {"look": look, "gaze": gaze, "delight": delight, "brace": brace, "blink": blink, "motion": motion,
            "yaw": yaw, "pitch": pitch, "roll": roll}


def sample_cycle(curve, phase):
    index = (phase % 1.0) * len(curve)
    i, t = math.floor(index), index % 1.0
    a, b, c, d = curve[np.arange(i - 1, i + 3) % len(curve)]
    return b + .5*t*(c-a + t*(2*a-5*b+4*c-d + t*(3*(b-c)+d-a)))

def walk_reference(phase):
    return sample_cycle(WALK_REFERENCE,phase)

def captured_walk(name):
    take, amount = WALK_TAKES[name]
    if take not in WALK_PROFILES:
        return None, 0.0
    data = np.array(WALK_PROFILES[take], dtype=float)
    if data.shape not in ((20,12),(20,14)) or not np.isfinite(data).all():
        raise ValueError(f"Invalid walking profile {take}")
    # Long changes of heading and arm elevation belong to the original action.
    # Keep the gait rhythm within the clearances of the fitted public routes.
    data[:,1:6] -= np.median(data[:,1:6],axis=0)
    return data, amount


def walk_body_sample(phase):
    if not WALK_BODY:
        return None
    return {"torso":sample_cycle(np.asarray(WALK_BODY["torso"]),phase),
            **{side:{joint:sample_cycle(np.asarray(curve),phase) for joint,curve in WALK_BODY[side].items()}
               for side in ("Left","Right")}}


def motion_direction(vector):
    front, lateral, height = vector
    return FRONT*front + RIGHT*lateral + UP*height


def retarget_walk_arm(bones, suffix, side, capture):
    collar = bones["clavicle"+suffix]
    aim(collar,(collar.tail-collar.head).normalized()+motion_direction(capture["collar"])*.8)
    upper = motion_direction(capture["upper_arm"])
    # Keep the elbow clear of the wider target bodies during the swing.
    upper += RIGHT*side*max(0.0,.045-side*upper.dot(RIGHT))
    aim(bones["upperarm"+suffix],upper)
    forearm = motion_direction(capture["forearm"])
    aim(bones["lowerarm"+suffix],forearm)
    aim(bones["hand"+suffix],forearm-FRONT*.045)
    curl_fingers(bones,suffix,-RIGHT*side,.40)


def replace_clip_frames(asset_dir, name, layout, geometry, start_frame, frame_count, positions, normals):
    source = (asset_dir / f"{name}.vat.zst").read_bytes()
    original = subprocess.run(["zstd","-dq","--stdout","-"],input=source[4:],
                              capture_output=True,check=True).stdout
    *original_layout, total_frames = struct.unpack("<4s5I", original[:24])
    samples_per_frame = layout[-2] * layout[-1]
    pose_start = 24 + len(geometry)
    normal_start = pose_start + total_frames * samples_per_frame * 8
    if (original_layout != list(layout) or original[24:pose_start] != geometry
            or len(original) != normal_start + total_frames * samples_per_frame * 2
            or total_frames < start_frame + frame_count):
        raise ValueError(f"{name} animation cycle does not match the original visitor layout")
    pose_clip = pose_start + start_frame * samples_per_frame * 8
    normal_clip = normal_start + start_frame * samples_per_frame * 2
    return b"".join((original[:pose_clip], positions, original[pose_clip + len(positions):normal_clip],
                     normals, original[normal_clip + len(normals):]))


def shoe_soles(coords):
    """Keep the actual fitted soles so roll and ground contact agree across shoes."""
    soles = {}
    for side in (-1, 1):
        shoe = coords[coords[:, 0] * side < 0]
        near_ground = shoe[:, 2] < shoe[:, 2].min() + 0.025
        soles[side] = np.unique(shoe[near_ground], axis=0)
    return soles


def walking_foot(foot, side, phase, scale, sole, walking, lift_sample=None, swing_pitch=0.0, heel_lift=0.0,
                 stride=STRIDE):
    rest = foot.bone.head_local
    support = phase <= STANCE
    reach = stride * STANCE / 2
    advance = lift = 0.0
    roll = -heel_lift
    if walking and support:
        advance = reach - stride * phase
        roll = HEEL_ROLL * (1.0 - smooth(phase / .105)) + TOE_ROLL * smooth((phase - .46) / (STANCE - .46))
    elif walking:
        t = (phase - STANCE) / (1 - STANCE)
        # The same backward velocity at liftoff and contact prevents a world-space snap.
        advance = (2 * smooth(t) - 1) * reach - stride * (1 - STANCE) * t * (1 - t) * (1 - 2 * t)
        lift = 0.070 * math.sin(math.pi * t)**1.75
        if lift_sample is not None:
            measured, weight = lift_sample
            measured = np.clip(measured, 0.0, .13) * math.sin(math.pi*t)**.60
            lift += (measured-lift)*weight
        roll = TOE_ROLL + (HEEL_ROLL - TOE_ROLL) * smooth(t)
        roll += swing_pitch * math.sin(math.pi*t)**2
    turn = Quaternion(UP, -side * 0.063) @ Quaternion(RIGHT, roll)
    relative = sole - np.asarray(rest)
    rotated = relative @ np.asarray(turn.to_matrix()).T
    # Hold the loaded point of the shoe in world space while the ankle rolls above it.
    # Fade the support change across the loaded middle of the step.
    forward = -relative[:, 1]
    contact = np.clip((forward - forward.min()) / np.ptp(forward), 0, 1)
    weight = (1 - contact)**4 if roll >= 0.0 else contact**4
    offset = Vector(np.average(relative - rotated, axis=0, weights=weight))
    stance = np.clip(abs(rest.dot(RIGHT)) * scale, 0.06, 0.101)
    across = side * (stance + (0.012 * math.sin(math.pi * (phase - STANCE) / (1 - STANCE)) if walking and not support else 0))
    ankle = FRONT * (rest.dot(FRONT) + advance / scale) + RIGHT * (across / scale)
    ankle += UP * (lift / scale - rotated[:, 2].min()) + FRONT * offset.dot(FRONT)
    return ankle, turn


def curl_fingers(bones, suffix, palm, strength):
    for digit, weight in (("index", .9), ("middle", 1.0), ("ring", 1.08), ("pinky", 1.16)):
        for joint, bend in enumerate((.41, .49, .27), 1):
            bone = bones[f"{digit}_0{joint}{suffix}"]
            direction = (bone.tail - bone.head).normalized()
            inward = palm - direction * direction.dot(palm)
            aim(bone, direction + inward.normalized() * bend * weight * strength)


def activity_wrist(kind, shoulder, side, scale, contact, kiss):
    if kind in PAIR_POSES or kind == "blow_kiss":
        near = kind.endswith("_back")
        if near:
            forward, height, across = (.24, -.15, .12) if side < 0 else (.30, -.39, .045)
        else:
            forward, height, across = (.38, -.42, .11) if side < 0 else (.28, -.14, .07)
        wrist = FRONT * (forward*contact+.045*(1.0-contact)) + UP * (height*contact-.50*(1.0-contact))
        wrist += RIGHT * (across*side)
        if kind == "blow_kiss":
            wrist = FRONT*.03-UP*.51+RIGHT*side*.03
        if kiss is not None:
            u,v,w = kiss[6:9] if side < 0 else kiss[9:12]
            weight = .91 if kind == "blow_kiss" else .63
            wrist = wrist.lerp(FRONT*np.clip(u,0,.49)+UP*np.clip(v,-.52,.28)+RIGHT*np.clip(w,-.25,.25),weight)
        return shoulder + wrist/scale
    if kind in ("bench", "bench_kiss", "bench_lean", "picnic"):
        return (FRONT * (.28 + side * .034) + UP * (.246 if kind != "picnic" else .41) + RIGHT * side * .122) / scale
    if kind in HAND_POSES:
        joining = side == (-1 if kind == "hold_left" else 1)
        return shoulder + (FRONT * .063 - UP * (.51 if joining else .55) + RIGHT * side * (.205 if joining else .055)) / scale
    if kind == "neck":
        return shoulder + (FRONT * (.32 + side * .09) - UP * (.36 + side * .12) + RIGHT * side * .064) / scale
    if kind in ("balance", "balance_step"):
        return shoulder + (FRONT * (side * .075) + UP * (.054 + side * .113) + RIGHT * side * .54) / scale
    if side < 0:
        return shoulder + (FRONT * .26 - UP * .34 + RIGHT * side * .13) / scale
    forward, height, across = {"catch": (.22,-.20,.26),"frisbee": (.47,-.10,.23),"football": (.39,.29,.15)}[kind]
    return shoulder + (FRONT * forward + UP * height + RIGHT * side * across) / scale


def cane_tip(kind, t):
    if kind == "cane_idle":
        return FRONT*.13 + RIGHT*.29 + UP*.012
    phase = t % 1.0
    transfer = max(0., (phase-.60)/.40)
    advance = .31 - CANE_STRIDE*phase + CANE_STRIDE*smooth(transfer)
    lift = .074*math.sin(math.pi*transfer)**2
    return FRONT*advance + RIGHT*.29 + UP*(.012+lift)


def pose(arm, kind, t, scale, soles, walk_curve, walk_amount, elder_portrait=False, seatmate=False, expression=None):
    bones = arm.pose.bones
    for bone in bones:
        bone.matrix_basis.identity()
        bone.rotation_mode = "QUATERNION"
    bpy.context.view_layer.update()
    root = bones["Root"]
    pelvis = bones["pelvis"].head.copy()
    cycle = math.tau * t
    with_cane = kind in ("cane", "cane_idle")
    walking = kind in ("walk", "cane")
    # A relaxed glance towards the seatmate, out across the park, then ahead.
    glance = math.cos(cycle)
    breath = math.sin(cycle)
    brace = expression["brace"] if expression is not None else 0.0
    if expression is not None:
        breath *= expression["motion"]
    pair = kind in PAIR_POSES
    backed = pair and kind.endswith("_back")
    contact = smooth((t-.10)/.21)*(1.0-smooth((t-.73)/.24)) if pair else 0.0
    profile = KISS_PROFILES.get(kind)
    kiss = np.asarray(profile[round(t*(len(profile)-1))]) if profile is not None else None
    activity = ACTIVITY_PROFILES[kind][round(t*(len(ACTIVITY_PROFILES[kind])-1))] if kind in ACTIVITY_PROFILES else None
    social = kind in ACTIVITY_POSES or kind in KISS_FRAMES or kind == "cross_legged" or activity is not None
    social_seat = kind in ("bench", "bench_kiss", "bench_lean", "picnic", "cross_legged", "sitting_drinking", "sitting_clap", "sitting_cheer")
    standing = walking or kind in ("idle", "cane_idle") or (social and not social_seat)
    capture = sample_cycle(walk_curve,t) if walking and walk_curve is not None else None
    walk_body = walk_body_sample(t) if kind == "walk" else None
    hip_turn = sway = chest_yaw = chest_roll = chest_pitch = 0.0
    rise = -0.015
    if walking:
        lead, opposite = walk_reference(t), walk_reference(t + .5)
        sway, hip_turn, chest_yaw, chest_roll = (lead - opposite)[1:5] * .5
        rise = (-.033 + (lead[0] + opposite[0]) * .5) / scale
        chest_pitch = (lead[5] + opposite[5]) * .5
        sway /= scale
        if capture is not None:
            correction = np.array([np.clip(capture[0],-.034,.045)-.024,np.clip(capture[1],-.042,.042),
                                   np.clip(capture[2],-.16,.16),np.clip(capture[3],-.20,.20),
                                   np.clip(capture[4],-.12,.12),np.clip(capture[5],-.15,.15)])
            base = (rise*scale,sway*scale,hip_turn,chest_yaw,chest_roll,chest_pitch)
            rise,sway,hip_turn,chest_yaw,chest_roll,chest_pitch = np.asarray(base)*(1-walk_amount)+correction*walk_amount
            rise /= scale
            sway /= scale
        loading = WALK_PROFILES.get("cmu_loading")
        if loading is not None:
            rise -= .031 * max(sample_cycle(np.asarray(loading),t),sample_cycle(np.asarray(loading),t+.5))/scale
        if with_cane:
            rise *= .58
            chest_roll *= .44
    forward = 0.0
    seat = social_seat or kind in ("seat", "chair", "pedal", "swing")
    if seat:
        forward, rise = {
            "seat": (0, 0.105), "chair": (-0.13, 0.745), "pedal": (-0.18, 1.045), "swing": (-0.052, 0.109),
            "bench": (-.014,.125),"bench_kiss": (.014,.125),"bench_lean": (-.022,.125),"picnic": (0,.145),"cross_legged": (0,.145),
            "sitting_drinking": (-.014,.125),"sitting_clap": (-.014,.125),"sitting_cheer": (-.014,.125)
        }[kind]
        rise = rise / scale - pelvis.z
        sway = hip_turn = 0
    elif kind == "glide":
        rise = -0.105
    elif pair:
        forward = (-.033+.014*contact) if backed else (.015+.035*contact)
        if kind == "quick_back":
            sway = -.030*contact/scale
    elif kind == "crouch":
        forward, rise = -.095, .445/scale-pelvis.z
    if activity is not None:
        rise += np.clip(activity[1],-.04,.05)/scale
        sway = np.clip(activity[2],-.08,.08)/scale

    offset = FRONT * (forward / scale) + UP * rise + RIGHT * sway
    root.location = root.bone.matrix_local.to_3x3().inverted() @ offset
    set_rotation(bones["pelvis"], UP, hip_turn)
    if walk_body is not None:
        absolute_yaw, chest_roll, chest_pitch = walk_body["torso"]
        chest_yaw = absolute_yaw-hip_turn
    set_rotation(bones["spine_01"], UP, chest_yaw)
    if walking:
        set_rotation(bones["spine_02"], RIGHT, -0.047 - chest_pitch)
        set_rotation(bones["spine_03"], FRONT, -chest_roll)
        set_rotation(bones["neck_01"], UP, -(hip_turn + chest_yaw) * .62)
        if walk_body is not None:
            set_rotation(bones["head"], FRONT, chest_roll*.48)
    if kind in ("pedal", "glide", "swing"):
        set_rotation(bones["spine_02"], RIGHT, {"pedal": -.36+.025*math.cos(2*cycle), "glide": 0.19, "swing": 0.13}[kind])
    if kind == "pedal":
        set_rotation(bones["spine_03"], FRONT, .030*breath)
        set_rotation(bones["neck_01"], RIGHT, .16)
    if kind == "swing":
        set_rotation(bones["spine_01"], FRONT, .08 + .032 * breath)
        set_rotation(bones["spine_02"], RIGHT, .17 + .035 * breath + .080 * brace)
        look = expression["look"] if expression is not None else 0.0
        set_rotation(bones["spine_03"], UP, -.032 - .19 * look if seatmate else -.072 - .055 * glance)
        set_rotation(bones["neck_01"], RIGHT, -.045 + .09 * breath - .100 * brace)
        head = bones["head"]
        local = head.bone.matrix_local.to_quaternion()
        head_yaw = -.038 - .984 * look if seatmate else -.24 - .23 * glance
        head_pitch = 0.0
        if expression is not None:
            head_yaw += expression["yaw"]
            head_pitch = expression["pitch"] + .031 * look - .107 * brace
        turn = Quaternion(UP, head_yaw) @ Quaternion(RIGHT, head_pitch)
        roll = expression["roll"] if expression is not None else 0.0
        tilt = Quaternion(FRONT, (-.021 + .032 * breath if seatmate else -.055 + .062 * breath) + roll + .022 * brace)
        head.rotation_quaternion = local.inverted() @ turn @ tilt @ local
    if pair:
        torso = (.07-.18*contact) if backed else (-.11-.14*contact)
        neck = (-.13*contact) if backed else (.11*contact)
        roll = (.16 if backed else .21)*(.30+.70*contact)
        if kiss is not None:
            torso -= np.clip(kiss[0]*1.35,-.13,.15)
            neck -= np.clip(kiss[3]*2.1,-.14,.18)
            roll += np.clip(kiss[5]*1.6,-.14,.14)
        if elder_portrait:
            torso -= .055
            neck += .032
        set_rotation(bones["spine_01"], RIGHT, .14 if backed else -.055)
        set_rotation(bones["spine_02"], RIGHT, torso)
        set_rotation(bones["spine_03"], UP, -.095*contact if backed else .12*contact)
        set_rotation(bones["neck_01"], RIGHT, neck)
        head = bones["head"]
        local = head.bone.matrix_local.to_quaternion()
        tilt = Quaternion(FRONT, roll)
        turn = Quaternion(UP, (.055 if backed else -.075)*math.sin(cycle)*(1.0-contact))
        head.rotation_quaternion = local.inverted() @ turn @ tilt @ local
    elif kind == "blow_kiss" and kiss is not None:
        set_rotation(bones["spine_02"], RIGHT, -np.clip(kiss[0]*1.5,-.12,.22))
        set_rotation(bones["neck_01"], RIGHT, -np.clip(kiss[3]*1.8,-.16,.20))
    elif activity is not None:
        set_rotation(bones["spine_02"], RIGHT, -np.clip(activity[3]*1.8,-.21,.48))
        set_rotation(bones["neck_01"], RIGHT, -np.clip(activity[6]*1.7,-.19,.23))
        if kind == "soccer_stall":
            set_rotation(bones["head"], RIGHT,-.26-.40*np.clip(activity[16],0,.48))
    elif social:
        lean = {"bench":.02,"bench_kiss":-.30,"neck":-.25,"picnic":-.12,
                "catch":-.09,"frisbee":-.13,"football":-.18,"balance":.02,"balance_step":-.04}.get(kind,0.0)
        set_rotation(bones["spine_02"], RIGHT, lean)
        if kind in ("bench_kiss", "neck"):
            set_rotation(bones["neck_01"], RIGHT, -.09 if kind=="neck" else .12)
            set_rotation(bones["head"], FRONT, .16 if kind=="neck" else -.12)
        elif kind == "bench_lean":
            set_rotation(bones["spine_01"], FRONT, .32)
            set_rotation(bones["neck_01"], FRONT, .14)
        elif kind in ("frisbee", "football", "catch"):
            set_rotation(bones["spine_01"], UP, -.36 if kind=="catch" else .27)
        elif kind in ("balance", "balance_step"):
            set_rotation(bones["spine_03"], FRONT, -.09 if kind=="balance" else .17)
    bpy.context.view_layer.update()

    foot_goals = {}
    if standing:
        lower_by = 0.0
        for side, suffix in ((-1, "_l"), (1, "_r")):
            step = (t + (0.5 if side == 1 else 0)) % 1
            lift_sample = (capture[8 if side < 0 else 11],walk_amount*.72) if capture is not None else None
            swing_pitch = 0.0
            if capture is not None and len(capture) > 12:
                swing_pitch = np.clip(capture[12 if side < 0 else 13],-.36,.36)*walk_amount*.63
            heel_lift = .20*contact if kind == "quick_back" and side > 0 else 0.0
            ankle, turn = walking_foot(bones["foot" + suffix], side, step, scale, soles[side], walking,
                                       lift_sample,swing_pitch,heel_lift,CANE_STRIDE if with_cane else STRIDE)
            if pair:
                ankle += FRONT * ((.07 if backed else .10) * side / scale)
            elif kind == "crouch":
                ankle += (FRONT * (.12+.065*side) + RIGHT * (.045*side)) / scale
            elif kind == "soccer_stall" and side < 0:
                u,v,w = activity[15:18]
                lift = np.clip(v,0,.50)
                ankle += (FRONT * (.46*lift+np.clip(u,-.065,.15)) + UP * lift + RIGHT * np.clip(w,-.065,.065)) / scale
            if kind in ("balance", "balance_step"):
                ankle = Vector((0,0,ankle.z)) + FRONT*((side*.15+(.23 if kind=="balance_step" and side>0 else 0))/scale)
                ankle += UP * (.10 / scale if kind=="balance_step" and side>0 else 0)
            foot_goals[side] = (ankle, turn)
            upper, lower = bones["thigh" + suffix], bones["calf" + suffix]
            dx, dy, dz = upper.head - ankle
            reach = upper.length + lower.length - .008 / scale
            lower_by = max(lower_by, dz - math.sqrt(max(0.0, reach * reach - dx * dx - dy * dy)))
        root.location -= root.bone.matrix_local.to_3x3().inverted() @ (UP * lower_by)
        bpy.context.view_layer.update()

    prop = None
    for side, suffix in ((-1, "_l"), (1, "_r")):
        upper = bones["thigh" + suffix]
        lower = bones["calf" + suffix]
        foot = bones["foot" + suffix]
        step = (t + (0.5 if side == 1 else 0)) % 1
        pitch = 0.0
        if standing:
            ankle, turn = foot_goals[side]
            ankle = ankle * scale
        elif kind == "pedal":
            pedal = step * math.tau
            surface = FRONT * (-.03+.153*math.cos(pedal)) + UP * (.385+.153*math.sin(pedal)) + RIGHT * (side*.15)
            pitch = .15*math.cos(pedal+.35)+.06*math.sin(pedal)
            sole = soles[side]
            ball = Vector(sole[-sole[:,1] > np.quantile(-sole[:,1],.60)].mean(axis=0))
            ankle = surface - (Quaternion(RIGHT,pitch) @ (ball-foot.bone.head_local))*scale
        elif kind == "chair":
            ankle = FRONT * 0.32 + UP * 0.265 + RIGHT * (side * 0.117)
        elif kind == "glide":
            ankle = FRONT * (side * 0.08) + UP * (foot.bone.head_local.z * scale + 0.045) + RIGHT * (side * 0.123)
        elif kind == "swing":
            ankle = FRONT * (0.36 + side * .052 + .027 * breath) - UP * (.379 - side * .034) + RIGHT * (side * .116)
            pitch = -.17 + side * .115 + .038 * breath
        elif kind == "cross_legged":
            ankle = FRONT * (.285 + .087 * side) + UP * (.083+.029*side) - RIGHT * (.152 * side)
            pitch = -.07
        elif social_seat:
            ankle = FRONT * (.43 + side*.061) + UP * (.075 if kind=="picnic" else -.414) + RIGHT * (side * .119)
            pitch = .18 if kind=="picnic" else .02
        else:
            ankle = FRONT * 0.335 - UP * 0.265 + RIGHT * (side * 0.109)
        knee = FRONT + RIGHT * (side * (.96 if kind == "cross_legged" else .11 if standing else 0))
        solve_chain(upper, lower, ankle / scale, knee)
        rest_matrix = foot.bone.matrix_local
        turn = Quaternion(UP,-.80*side) @ Quaternion(RIGHT,pitch) if kind == "cross_legged" else turn if standing else Quaternion(RIGHT,pitch)
        rotation = (turn.to_matrix() @ rest_matrix.to_3x3()).to_4x4()
        rotation.translation = foot.head
        foot.matrix = rotation

        shoulder = bones["upperarm" + suffix]
        forearm = bones["lowerarm" + suffix]
        hand = bones["hand" + suffix]
        if walk_body is not None:
            retarget_walk_arm(bones,suffix,side,walk_body["Left" if side < 0 else "Right"])
            continue
        if with_cane and side > 0:
            tip = cane_tip(kind,t)
            wrist = (tip - FRONT*.098 - RIGHT*.061 + UP*.84) / scale
        elif activity is not None:
            u,v,w = activity[9:12] if side < 0 else activity[12:15]
            wrist = shoulder.head + (FRONT*np.clip(u,-.15,.57) + UP*np.clip(v,-.55,.59) + RIGHT*np.clip(w,-.31,.31))/scale
        elif social:
            wrist = activity_wrist("picnic" if kind == "cross_legged" else kind,shoulder.head,side,scale,contact,kiss)
        elif standing:
            # The arm opposes the leg on its side, with an easy bend on the forward swing.
            travel, flex = walk_reference(step)[6:] if walking else (.044, 17.0)
            if capture is not None:
                column = 6 if side < 0 else 9
                travel += (.044+np.clip(capture[column],-.17,.19)-travel)*walk_amount
                flex += (np.clip(capture[column+1],9.0,50.0)-flex)*walk_amount
            upper, lower = shoulder.length, forearm.length
            reach = math.sqrt(upper**2 + lower**2 + 2*upper*lower*math.cos(math.radians(flex*.62)))
            fore = (.024 + .86*(travel-.044)) / scale
            drop = math.sqrt(max(0.0, reach * reach - fore * fore - (.034 / scale)**2))
            wrist = shoulder.head + FRONT * fore - UP * drop + RIGHT * (side * .034 / scale)
        elif kind == "pedal":
            wrist = (FRONT*.356 + UP*1.066 + RIGHT*(side*.220)) / scale
        elif kind == "chair":
            wrist = (FRONT * (-0.115 + 0.145 * math.sin(cycle))
                     + UP * (0.545 + 0.092 * math.cos(cycle)) + RIGHT * (side * 0.255)) / scale
        elif kind == "glide":
            wrist = shoulder.head + FRONT * (side * 0.095) - UP * 0.39 + RIGHT * (side * 0.145)
        elif kind == "swing":
            # The foam restraint is centred at x=.340, y=.211 in the seat frame.
            forward, height, across = (.286, .251, -.140) if side < 0 else (.204, .174, .118)
            if seatmate:
                # Both palms wrap the bar. Compensate for Studio's fitted
                # 1.753 m body scale so the contact is in the gondola frame.
                fit = 1.70 / 1.753
                forward, height, across = .274*fit, .249*fit, side*.149*fit
                collar = bones["clavicle" + suffix]
                aim(collar, (collar.tail-collar.head).normalized()+FRONT*(.09+.075*brace)-UP*.07)
                bpy.context.view_layer.update()
            wrist = (FRONT * forward + UP * height + RIGHT * across) / scale
        else:
            wrist = (FRONT * 0.285 + UP * 0.18 + RIGHT * (side * 0.160)) / scale
        elbow = -UP - .31 * FRONT + RIGHT * (side * .24) if social else -FRONT + RIGHT * (side * 0.46)
        if kind == "swing":
            elbow = -UP - .56 * FRONT + RIGHT * (side * .095)
            if seatmate:
                elbow = -UP - .44 * FRONT + RIGHT * (side * (.18-.075*brace))
        solve_chain(shoulder, forearm, wrist, elbow)
        hand_direction = (forearm.tail - forearm.head).normalized()
        if with_cane and side > 0:
            hand_direction = (FRONT-.18*UP).normalized()
        elif kind == "swing":
            palm_pitch = .23 if seatmate else .19 if side < 0 else .16
            palm_turn = .13 if seatmate else .26
            hand_direction = (FRONT - UP * palm_pitch - RIGHT * side * palm_turn).normalized()
        elif kind == "sitting_drinking" and side > 0:
            hand_direction = (FRONT+.30*UP-.13*RIGHT).normalized()
        elif kind == "sitting_clap":
            hand_direction = (FRONT+.38*UP-.42*side*RIGHT).normalized()
        elif kind == "pedal":
            hand_direction = (FRONT-.34*UP+RIGHT*side*.25).normalized()
        elif kind in HAND_POSES and side == (-1 if kind == "hold_left" else 1):
            hand_direction = (-UP*.80+RIGHT*side*.54+FRONT*.21).normalized()
        elif social_seat and activity is None:
            hand_direction = (FRONT-.32*UP-.19*RIGHT*side).normalized()
        elif seat:
            hand_direction = (FRONT + 0.28 * hand_direction - UP * 0.24).normalized()
        aim(hand, hand_direction)
        if with_cane and side > 0:
            curl_fingers(bones,suffix,-UP,1.70)
            prop = hand.head*scale + hand_direction*.075-UP*.016
        elif kind == "swing":
            curl = 1.62 if seatmate else 1.68 if side < 0 else .68
            curl_fingers(bones,suffix,-UP,curl + .12 * brace)
            # Bring the thumb in toward the palm so it reads as a grip and not a gesture.
            thumb = bones["thumb_01" + suffix]
            direction = (thumb.tail - thumb.head).normalized()
            aim(thumb, direction + .40 * FRONT - .26 * UP + RIGHT * side * .18)
        elif kind == "sitting_drinking" and side > 0:
            curl_fingers(bones,suffix,-RIGHT,1.30)
            prop = hand.head*scale + FRONT*.08 - RIGHT*.038 + UP*.049
        elif kind == "pedal":
            curl_fingers(bones,suffix,-UP,1.38)
        elif kind in HAND_POSES and side == (-1 if kind == "hold_left" else 1):
            curl_fingers(bones,suffix,RIGHT*side,1.12)
            prop = hand.head*scale + hand_direction*.053 + RIGHT*side*.015
        elif kind == "soccer_stall" and side < 0:
            resting = FRONT*.28 + RIGHT*(-.12) + UP*.109
            shoe = foot.head*scale + FRONT*.118 + UP*.131
            prop = resting.lerp(shoe,smooth(activity[16]/.11))
        elif standing or (social_seat and kind != "sitting_clap"):
            curl_fingers(bones,suffix,-RIGHT*side,.40)
    return prop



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


def fit_knit_face(body):
    """Fit the face and neck in rest space before binding the rig and proxies."""
    guide = json.loads(Path(__file__).with_name("knit-face-fit.json").read_text())
    field = np.asarray(guide["samples"], dtype=np.float32)
    graph = bpy.context.evaluated_depsgraph_get()
    rest = np.array([v.co for v in body.evaluated_get(graph).data.vertices])
    scale = 1.70 / rest[:, 2].max()
    head = rest * scale
    local = np.flatnonzero((head[:, 2] > 1.44) & (head[:, 1] < .06))
    plane = head[local][:, (0, 2)]
    distance = np.sum((plane[:, None, :] - field[None, :, :2])**2, axis=2)
    influence = np.exp(-distance / (2 * guide["radius"]**2))
    front = np.clip((.060 - head[local, 1]) / .094, 0, 1)
    delta = np.zeros_like(head)
    delta[local] = (influence @ field[:, 2:]) * (front*front*(3 - 2*front))[:, None]

    # Keep the eye spacing and ear attachment while drawing in the cheek and
    # lower jaw. Match the turn of the face across its depth, including the
    # area below the cheekbone that is visible from the adjacent swing seat.
    across, depth, height = head.T
    lateral = np.clip((abs(across) - .031) / .028, 0, 1)
    lateral = lateral*lateral*(3 - 2*lateral)
    cheek = np.exp(-((height - 1.553) / .036)**2 - ((depth + .034) / .053)**2)
    jaw = np.exp(-((height - 1.510) / .029)**2 - ((depth + .028) / .055)**2)
    delta[:, 0] -= np.sign(across) * lateral * (.0065*cheek + .0033*jaw)
    lower_cheek = np.exp(-((height - 1.531) / .021)**2 - ((depth + .064) / .032)**2
                         - ((abs(across) - .041) / .022)**2)
    delta[:, 1] -= .0018 * lower_cheek

    # Ease the visible neck into the shoulder line. The dress proxy inherits
    # this rest shape, then follows the posed skin in the garment fit below.
    neck = np.exp(-((height - 1.455) / .038)**2 - (abs(across) / .065)**4)
    delta[:, 0] -= across * .055 * neck
    shoulder = np.exp(-((height - 1.386) / .049)**2 - ((abs(across) - .136) / .065)**2)
    delta[:, 2] -= .004 * shoulder

    shape = body.shape_key_add(name="Swing companion face fit", from_mix=False)
    for v in np.flatnonzero(np.linalg.norm(delta, axis=1) > 1e-6):
        shape.data[v].co += Vector(delta[v] / scale)
    shape.value = 1.0
    bpy.context.view_layer.update()


def fit_knit_neckline_and_cuffs(coords, rest, surface, arm, scale):
    """Lower the front neckline and finish the sleeve just below each elbow."""
    planar = rest * scale
    chest = arm.pose.bones["spine_03"]
    pitch = chest.matrix.to_3x3() @ chest.bone.matrix_local.to_3x3().inverted()
    across = np.clip((.13 - abs(planar[:, 0])) / .095, 0, 1)
    front = np.clip((-planar[:, 1] - .04) / .047, 0, 1)
    neck = .031 * np.exp(-((planar[:, 2] - 1.335) / .105)**2) * across * front
    coords -= neck[:, None] * np.array(pitch @ UP) / scale
    for index in np.flatnonzero(neck > .008):
        point = Vector(coords[index])
        skin, normal, _, _ = surface.find_nearest(point, .035 / scale)
        if skin is not None:
            gap = (point - skin).dot(normal) * scale
            if gap < .008:
                coords[index] += np.array(normal) * (.008 - gap) / scale
    for side, sign in (("l", 1), ("r", -1)):
        cuff = arm.pose.bones[f"lowerarm_{side}"]
        stand_axis = (arm.data.bones[f"hand_{side}"].head_local - cuff.bone.head_local).normalized()
        along = ((rest - np.array(cuff.bone.head_local)) @ np.array(stand_axis)) * scale
        hem = np.clip((along - .018) / .050, 0, 1)
        sleeve = np.clip((planar[:, 0] * sign - .24) / .056, 0, 1)
        axis = (arm.pose.bones[f"hand_{side}"].head - cuff.head).normalized()
        coords -= (hem*hem*(3 - 2*hem)*sleeve)[:, None] * np.array(axis) * (.021 / scale)


def fit_knit_shoulders(coords, rest, surface, scale):
    """Follow the posed shoulder without thickening the neckline or sleeves."""
    height = rest[:, 2] * scale
    side = abs(rest[:, 0]) * scale
    rise = np.clip((height - 1.24) / .13, 0, 1)
    neck = np.clip((side - .06) / .075, 0, 1)
    weight = rise * neck
    for v in np.flatnonzero(weight > .01):
        point = Vector(coords[v])
        origin, normal, _, _ = surface.find_nearest(point, .052 / scale)
        if origin is None:
            continue
        gap = (point - origin).dot(normal) * scale
        adjusted = max(.012, min(gap, .020))
        correction = (adjusted - gap) * weight[v] / scale
        coords[v] += np.array(normal) * correction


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

    def arm_weights(self, graph):
        evaluated = self.obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        prefixes = ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")
        groups = {g.index: -1.0 if g.name.endswith("_l") else 1.0 for g in self.obj.vertex_groups
                  if g.name.startswith(prefixes)}
        weights = [sum(groups.get(g.group,0.0)*g.weight for g in mesh.vertices[i].groups) for i in self.vertices]
        evaluated.to_mesh_clear()
        return np.clip(weights,-1.0,1.0)


def bake(cast):
    name, gender, age, weight, heritage, skin_age, clothes, hair = cast
    walk_curve, walk_amount = captured_walk(name)
    print(f"Baking {name}", flush=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=True)
    macro = TargetService.get_default_macro_info_dict()
    macro.update(gender=gender, age=age, weight=weight, muscle=COMPANION_MUSCLE.get(name, 0.35))
    macro["race"] = {key: 0.82 if key == heritage else 0.09 for key in macro["race"]}
    body = HumanService.create_human(macro_detail_dict=macro)
    if name in ELDER_PORTRAITS:
        targets = MPFB / "mpfb/data/targets"
        TargetService.load_target(body, str(targets / "head/head-age-incr.target.gz"), weight=.58)
        for side in ("l", "r"):
            for shape, weight in ((f"cheek/{side}-cheek-trans-down", .30), (f"eyes/{side}-eye-bag-incr", .33)):
                TargetService.load_target(body, str(targets / f"{shape}.target.gz"), weight=weight)
    if name in COMPANION_MUSCLE:
        targets = MPFB / "mpfb/data/targets"
        if name == "knit":
            # The relaxed mouth and oval contour are shared across the front,
            # three-quarter and profile references.
            shape_weights = (("head/head-oval", .52), ("head/head-round", .22), ("head/head-invertedtriangular", .72),
                             ("head/head-scale-horiz-decr", .55), ("chin/chin-width-decr", .65),
                             ("chin/chin-prominent-decr", .33), ("chin/chin-height-decr", .30),
                             ("nose/nose-scale-horiz-decr", .25), ("nose/nose-scale-vert-incr", .29),
                             ("nose/nose-width2-decr", .15), ("nose/nose-nostrils-width-incr", .12),
                             ("nose/nose-scale-depth-incr", .12), ("nose/nose-point-down", .10),
                             ("eyebrows/eyebrows-trans-down", .20), ("mouth/mouth-scale-horiz-incr", .44),
                             ("mouth/mouth-upperlip-volume-incr", .26), ("mouth/mouth-lowerlip-volume-incr", .16),
                             # Fit the figure to the agency digitals and published proportions,
                             # scaled to the Studio companion's authored height.
                             ("torso/measure-bust-circ-decr", .76), ("torso/measure-waist-circ-decr", .82),
                             ("torso/measure-hips-circ-decr", .56))
            cheek_volume, cheek_height = .28, .24
        else:
            shape_weights = (("head/head-oval", .57), ("head/head-round", .22), ("chin/chin-width-decr", .60),
                             ("chin/chin-prominent-decr", .41), ("chin/chin-height-decr", .30), ("nose/nose-scale-horiz-decr", .19))
            cheek_volume, cheek_height = .36, .24
        for shape, weight in shape_weights:
            TargetService.load_target(body, str(targets / f"{shape}.target.gz"), weight=weight)
        for side in ("l", "r"):
            for shape, weight in ((f"cheek/{side}-cheek-volume-incr", cheek_volume),
                                  (f"cheek/{side}-cheek-trans-up", cheek_height), (f"eyes/{side}-eye-bag-decr", .23)):
                TargetService.load_target(body, str(targets / f"{shape}.target.gz"), weight=weight)
    if name == "knit":
        for side in ("l", "r"):
            for shape, weight in ((f"eyes/{side}-eye-height1-decr", .33), (f"eyes/{side}-eye-height2-decr", .19),
                                  (f"eyes/{side}-eye-height3-decr", .29), (f"cheek/{side}-cheek-bones-incr", .12)):
                TargetService.load_target(body, str(targets / f"{shape}.target.gz"), weight=weight)
        face = MPFB / "mpfb/data/targets/expression/units/caucasian"
        for gesture, weight in (("mouth-corner-puller", .19), ("mouth-open", .022),
                                ("eye-left-slit", .27), ("eye-right-slit", .25)):
            TargetService.load_target(body, str(face / f"{gesture}.target.gz"), weight=weight, name=gesture)
        fit_knit_face(body)
    smile = None
    seatmate_take = None
    eyelids = []
    if name in COMPANION_MUSCLE:
        if name == "knit":
            smile = body.data.shape_keys.key_blocks["mouth-corner-puller"]
        else:
            face = MPFB / "mpfb/data/targets/expression/units/caucasian"
            smile = TargetService.load_target(body, str(face / "mouth-corner-puller.target.gz"), weight=.07)
        resting_smile = smile.value
    if name == "knit":
        with Path(__file__).with_name("seatmate-expression.csv").open(encoding="utf-8-sig", newline="") as coefficients:
            seatmate_take = np.array([[float(row[channel]) for channel in ("HeadYaw", "HeadPitch", "HeadRoll")]
                                      for row in csv.DictReader(coefficients)])
        if len(seatmate_take) != SEATMATE_TAKE_SECONDS * SEATMATE_CAPTURE_FPS:
            raise ValueError("The seatmate performance must contain eight seconds at 60 fps.")
        for side in ("left", "right"):
            closure = TargetService.load_target(body, str(face / f"eye-{side}-closure.target.gz"),
                                                name=f"Swing blink {side}")
            slit = body.data.shape_keys.key_blocks[f"eye-{side}-slit"]
            opened = TargetService.load_target(body, str(face / f"eye-{side}-opened-up.target.gz"),
                                               weight=0.0, name=f"Swing wide eye {side}")
            brow_lift = TargetService.load_target(body, str(face / f"eyebrows-{side}-inner-up.target.gz"),
                                                  weight=0.0, name=f"Swing brow lift {side}")
            eyelids.append((closure, slit, slit.value, opened, brow_lift))
    arm = HumanService.add_builtin_rig(body, "default" if options.face_trial else "game_engine")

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
    eye_color = {"knit": "brownlight_eye.png", "halter": "blue_eye.png", "bald": "blue_eye.png", "elder-man": "blue_eye.png"}
    tiles = [diffuse(source("skins", skin).with_suffix(".mhmat")),
             diffuse(clothes_path.with_suffix(".mhmat")), diffuse(shoes_path.with_suffix(".mhmat")),
             SYSTEM / "eyes" / "materials" / eye_color.get(name, "brown_eye.png"),
             diffuse(brow.with_suffix(".mhmat"))]
    if hair:
        hair_path = source("hair", hair)
        hair_obj = garment(hair_path.with_suffix(".mhclo"), "Hair")
        if name == "knit":
            cap = hair_obj.modifiers.new("Rounded hair cards", "SUBSURF")
            cap.levels = 1
            cap.render_levels = 1
            cap.boundary_smooth = "PRESERVE_CORNERS"
        parts.append(Part(hair_obj, 5, 3 if dress else 0))
        if dress:
            alternative = "joepal_long_01_blond" if name == "halter" else "toigo_long_01_black"
            hair_mat = next((hair_path.parent / alternative).glob("*.mhmat"))
        else:
            hair_mat = hair_path.with_suffix(".mhmat")
        tiles.append(diffuse(hair_mat))
    if name == "knit":
        lashes = source("eyelashes", "eyelashes01")
        parts.append(Part(garment(lashes.with_suffix(".mhclo"), "Eyelashes"), 6))
        tiles.append(diffuse(lashes.with_suffix(".mhmat")))
    if name == "knit":
        tooth_path = source("teeth", "teeth_base")
        teeth = garment(tooth_path.with_suffix(".mhclo"), "Teeth")
        parts.append(Part(teeth, 7))
        tiles.append(diffuse(tooth_path.parent / "teeth.mhmat"))
        if options.face_trial:
            tongue_path = source("tongue", "tongue01")
            tongue = garment(tongue_path.with_suffix(".mhclo"), "Tongue")
            parts.append(Part(tongue, 8))
            tiles.append(diffuse(tongue_path.with_suffix(".mhmat")))
    for i, path in enumerate(tiles):
        load_cell(atlas, i, path)
    if name == "knit":
        lashes_alpha = atlas[2*CELL:3*CELL, :CELL, 3]
        # Keep the thin roots of the lash texture and remove long cutout strands.
        padded = np.pad(lashes_alpha, 1)
        lashes_alpha[:] = .34 * np.minimum.reduce([
            padded[y:y+CELL, x:x+CELL] for y in range(3) for x in range(3)
        ])
        eyes_rgb = atlas[CELL:2*CELL, :CELL, :3]
        hazel_rgb = eyes_rgb.copy()
        load_cell(atlas, 3, SYSTEM / "eyes" / "materials" / "green_eye.png")
        eyes_rgb[:] = .74*hazel_rgb + .26*eyes_rgb
        red = np.maximum(eyes_rgb[..., 0] - eyes_rgb[..., 1], 0.0)
        eyes_rgb -= red[..., None] * np.array((.56, -.22, -.16), dtype=np.float32)
        skin_rgb = atlas[:CELL, :CELL, :3]
        saturation = np.maximum(skin_rgb[..., 0] - skin_rgb[..., 1] - .20, 0.0)
        skin_rgb -= saturation[..., None] * np.array((.18, -.05, -.05), dtype=np.float32)
        hair_rgb = atlas[CELL:2*CELL, 2*CELL:3*CELL, :3]
        # Keep the strands visible in near-black brown with a muted red undertone.
        luminance = hair_rgb @ np.array((.2126, .7152, .0722), dtype=np.float32)
        shade = luminance / (luminance + .12)
        shadow = np.array((13, 9, 10), dtype=np.float32) / 255.0
        highlight = np.array((60, 42, 37), dtype=np.float32) / 255.0
        hair_rgb[:] = shadow + shade[..., None] * (highlight - shadow)
    elif name == "halter":
        # Dark blonde strands with the same fine alpha detail as the original brows.
        brow_rgb = atlas[CELL:2*CELL, CELL:2*CELL, :3]
        variation = .73 + .27 * brow_rgb.mean(axis=2, keepdims=True)
        brow_rgb[:] = variation * np.array((.66, .54, .36), dtype=np.float32)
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
    if options.retarget_trial:
        sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"animation-lab"))
        from retarget import bake_trial
        bake_trial(options.retarget_trial,arm,parts,graph,scale,OUT/f"{name}.png",WIDTH,indices,texcoords,attributes)
        return
    if options.face_trial:
        sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"face-lab"))
        from facial_rig import bake_face
        bake_face(options.face_trial,arm,body,parts,graph,scale,indices,texcoords,name)
        return
    if name == "knit":
        # A soft dark base on the covered scalp keeps the skin from flashing
        # between root cards. It follows the fitted head and leaves the face and ears clear.
        head_space = rest * scale
        frontal = np.clip((-head_space[:, 1] - .005) / .115, 0, 1)
        boundary = 1.53 + .160 * frontal
        cap = np.clip((head_space[:, 2] - boundary) / .024, 0, 1)
        cap *= np.clip((.094 - abs(head_space[:, 0])) / .012, 0, 1)
        attributes[:len(rest), 0] = -cap*cap*(3 - 2*cap)
    soles = shoe_soles(parts[2].sample(graph)[0])
    if dress:
        # Anchor the cap through the nape. Only the free lengths of hair
        # drape and move, regardless of the unscaled MakeHuman head height.
        hair_vertices = attributes[:, 0] == 3
        scalp_drop = (attributes[hair_vertices, 1].max() - attributes[hair_vertices, 1]) * scale
        attributes[hair_vertices, 1] = np.clip((scalp_drop - 0.23) / 0.32, 0, 1)
    activity_kind = CAPTURED_ACTIVITIES.get(name)
    activity_samples = len(ACTIVITY_PROFILES.get(activity_kind, []))
    rows = math.ceil((start + (2 if name in ACTIVITY_CAST or name in CANE_CAST else 0)) / WIDTH)
    lip_samples = [parts[0].vertices.index(vertex) for vertex in LIP_CENTRE] if name in ACTIVITY_CAST else []
    frame_list = [("walk", i / WALK) for i in range(WALK + 1)]
    if dress:
        samples = SEATMATE_TAKE_SECONDS * SEATMATE_BAKE_FPS if seatmate_take is not None else 6
        frame_list += [("idle", 0)] + [("swing", i / samples) for i in range(samples+1)]
    else:
        frame_list += ([("pedal", i / PEDAL) for i in range(PEDAL + 1)] + [("seat", 0)]
            + [("chair", i / PUSH) for i in range(PUSH + 1)] + [("glide", 0), ("idle", 0)])
    if name in ACTIVITY_CAST:
        frame_list += [(kind,0) for kind in ACTIVITY_POSES]
        frame_list += [(kind,i/(count-1)) for kind,count in KISS_FRAMES.items() for i in range(count)]
        frame_list += [(activity_kind,i/max(1,activity_samples-1)) for i in range(activity_samples)]
    if name in CANE_CAST:
        frame_list += [("cane", i/WALK) for i in range(WALK+1)] + [("cane_idle",0)]
    if name in CROSS_LEGGED_CAST:
        frame_list.append(("cross_legged",0))
    if options.update_walks_from:
        frame_list = frame_list[:WALK+1]
    elif options.update_swings_from:
        frame_list = frame_list[WALK+2:]
    positions = np.zeros((len(frame_list), rows * WIDTH, 4), dtype="<f2")
    normals = np.zeros((len(frame_list), rows * WIDTH, 2), dtype=np.uint8)
    if name in ACTIVITY_CAST:
        positions[0, :start, 3] = np.concatenate([part.arm_weights(graph) for part in parts])
    if dress:
        skirt_rest, _ = parts[1].sample(graph)
        pelvis_rest = arm.data.bones["pelvis"].head_local.copy()
    if name == "knit":
        hair_rest, _ = next(part for part in parts if part.obj == hair_obj).sample(graph)
        hair_height = hair_rest[:, 2] * scale
        hair_width = hair_rest[:, 0] * scale
        hair_depth = hair_rest[:, 1] * scale
        # Keep the centre part close to the scalp. Open the sides softly past
        # the temples and put the displaced volume into the loose shoulder waves.
        crown = np.clip((hair_height - 1.59) / .11, 0, 1)
        centre = np.exp(-(hair_width / .063)**2)
        hair_offset = np.zeros_like(hair_rest)
        temple = np.exp(-((hair_height - 1.544) / .067)**2 - ((hair_depth + .059) / .060)**2)
        temple *= np.clip((abs(hair_width) - .027) / .048, 0, 1)
        hair_offset[:, 0] = (.009*crown*centre + np.sign(hair_width)*.010*temple) / scale
        hair_offset[:, 1] = .007 * temple / scale
        hair_offset[:, 2] = crown * (-.008*centre + .006*np.exp(-((hair_width + .047) / .046)**2)) / scale
        brow_rest, _ = next(part for part in parts if part.obj == eyebrows).sample(graph)
        brow_change = np.zeros_like(brow_rest)
        for side in (-1, 1):
            mask = brow_rest[:, 0] * side > 0
            lateral = abs(brow_rest[mask, 0])
            span = np.ptp(lateral)
            along = (lateral - lateral.min()) / span
            # Leave the inner brow in place and pull the outer end back from the temple.
            fit = lateral - .14 * span * np.clip((along - .27) / .73, 0, 1)**1.5
            brow_change[mask, 0] = (fit - lateral) * side
            for axis in (1, 2):
                curve = np.polyfit(lateral, brow_rest[mask, axis], 2)
                brow_change[mask, axis] = np.polyval(curve, fit) - np.polyval(curve, lateral)
            arch = np.polyval(curve, lateral)
            thickness = np.interp(along, [0, .48, 1], [1.00, 1.16, .86])
            brow_change[mask, 2] += (thickness - 1.0) * (brow_rest[mask, 2] - arch)
    if seatmate_take is not None:
        eye_part = next(part for part in parts if part.obj == eyes)
        eye_rest, _ = eye_part.sample(graph)
        # Measure each globe once in rest space so its pivot follows the head
        # instead of shifting as the low-poly silhouette rotates.
        eye_globes = []
        for mask in (eye_rest[:, 0] > 0, eye_rest[:, 0] < 0):
            globe = eye_rest[mask]
            eye_globes.append((mask, Vector((globe.min(axis=0) + globe.max(axis=0)) * .5)))
    for i, (kind, time) in enumerate(frame_list):
        expression = None
        if smile is not None and kind == "swing":
            if seatmate_take is not None:
                expression = seatmate_expression(time, seatmate_take)
                brace = expression["brace"]
                delight = expression["delight"]
                smile.value = (resting_smile*.72 + .12*expression["look"] + .41*delight)*(1.0-.92*brace)
                body.data.shape_keys.key_blocks["mouth-open"].value = .006 + .155*brace + .032*delight*(1.0-brace)
                for closure, slit, slit_rest, opened, brow_lift in eyelids:
                    blink = expression["blink"]
                    closure.value = blink + .14*(1.0-.85*brace)*(1.0-blink)
                    slit.value = (slit_rest + .15 + .09*delight)*(1.0-.68*brace)*(1.0-blink)
                    opened.value = .40*brace*(1.0-blink)
                    brow_lift.value = .48*brace
            else:
                emphasis = (1.0-math.cos(math.tau*time))*.5
                smile.value = resting_smile+.16*emphasis
        prop = pose(arm, kind, time, scale, soles, walk_curve, walk_amount,
                    elder_portrait=name in ELDER_PORTRAITS, seatmate=name == "knit", expression=expression)
        if prop is not None:
            positions[i,start,:3] = scene_coordinates(np.array([prop]))[0]
            positions[i,start,3] = 2.0 if kind in ("cane","cane_idle") else 1.0
        if kind in ("cane","cane_idle"):
            positions[i,start+1,:3] = scene_coordinates(np.array([cane_tip(kind,time)]))[0]
        if expression is not None and (expression["gaze"] > 0.0 or expression["brace"] > 0.0):
            head = arm.pose.bones["head"]
            head_transform = head.matrix @ head.bone.matrix_local.inverted()
            head_rotation = head_transform.to_quaternion()
            # Paired eyes share one restrained direction change and keep their
            # own pivots. The eyelids are controlled independently of gaze.
            gaze = Quaternion(head_rotation @ UP, -.18 * expression["gaze"])
            gaze = gaze @ Quaternion(head_rotation @ RIGHT, .018*expression["gaze"]-.075*expression["brace"])
            gaze_rotation = np.asarray(gaze.to_matrix()).T
        skin_surface = BVHTree.FromObject(body, graph) if name == "knit" else None
        cursor = 0
        for part in parts:
            coords, normal = part.sample(graph)
            if part.obj == eyes and expression is not None and (expression["gaze"] > 0.0 or expression["brace"] > 0.0):
                for mask, pivot in eye_globes:
                    centre = np.array(head_transform @ pivot)
                    coords[mask] = (coords[mask] - centre) @ gaze_rotation + centre
                    normal[mask] = normal[mask] @ gaze_rotation
            if part.obj == body and lip_samples and kind in (*PAIR_POSES,"bench","bench_kiss","neck"):
                positions[i,start+1,:3] = scene_coordinates(coords[lip_samples]).mean(axis=0)*scale
                positions[i,start+1,3] = 1.0
            if kind == "swing" and part.obj == clothes_obj:
                coords, normal = drape_skirt(coords, normal, skirt_rest, pelvis_rest, arm.pose.bones["pelvis"].head, name == "knit")
            elif name == "knit" and part.obj == clothes_obj:
                coords[:, 2] += np.clip((pelvis_rest.z - 0.07 - skirt_rest[:, 2]) * .42, 0, .11 / scale)
            if name == "knit" and part.obj == clothes_obj:
                fit_knit_neckline_and_cuffs(coords, skirt_rest, skin_surface, arm, scale)
                fit_knit_shoulders(coords, skirt_rest, skin_surface, scale)
            if name == "halter" and part.obj == clothes_obj:
                # Give the waist enough ease for the stronger torso to twist beneath it.
                waist = np.exp(-((skirt_rest[:, 2] - pelvis_rest.z - .095) / .14)**2)
                coords += normal * (waist[:, None] * .019 / scale)
            if name == "knit" and part.obj == eyebrows:
                # Apply the fitted thickness and taper in the head's local space.
                head = arm.pose.bones["head"]
                rotation = head.matrix.to_3x3() @ head.bone.matrix_local.to_3x3().inverted()
                coords += brow_change @ np.array(rotation).T
            if part.tint == 3:
                # Set the seated hair over the shoulders. The shader animates
                # from this rest shape and keeps the centre strands ahead of the hard backrest.
                length = attributes[cursor:cursor + len(coords), 1]
                if kind == "swing":
                    coords[:, 1] -= length**1.6 * 0.115 / scale
                if name == "knit":
                    head = arm.pose.bones["head"]
                    aim = head.matrix.to_3x3() @ head.bone.matrix_local.to_3x3().inverted()
                    coords += hair_offset @ np.array(aim).T
                    lateral = np.array(aim @ RIGHT)
                    loose = np.clip((length - .12) / .52, 0, 1)
                    width = (.15 + .09 * np.sin(length * 11.0)) * loose*loose*(3 - 2*loose)
                    coords += (((coords - np.array(head.head)) @ lateral) * width)[:, None] * lateral
            end = cursor + len(coords)
            positions[i, cursor:end, :3] = scene_coordinates(coords) * scale
            normals[i, cursor:end, :] = octahedron(scene_coordinates(normal))
            cursor = end
    print(f"{name} {start} vertices {len(indices) // 3} triangles {rows} rows", flush=True)
    assert np.isfinite(positions).all()
    # Whole-body cycles have strong frame-to-frame coherence. Store the
    # differences losslessly before compressing so extra poses fit offline.
    magic = b"PNV1" if dress else b"PNV2"
    if not dress:
        bits = positions.view("<u2")
        for start_frame, end_frame in ((0,21),(21,28),(29,36)):
            bits[start_frame+1:end_frame] ^= bits[start_frame:end_frame-1].copy()
            normals[start_frame+1:end_frame] ^= normals[start_frame:end_frame-1].copy()
    geometry = b"".join((
        np.asarray(texcoords, dtype="<f4").tobytes(),
        attributes.tobytes(),
        np.asarray(indices, dtype="<i4").tobytes(),
    ))
    layout = (magic, start, len(indices), WIDTH, rows)
    if clip_source := options.update_walks_from or options.update_swings_from:
        first_frame = WALK + 2 if options.update_swings_from else 0
        raw = replace_clip_frames(clip_source, name, layout, geometry, first_frame, len(frame_list),
                                  positions.tobytes(), normals.tobytes())
    else:
        raw = b"".join((struct.pack("<4s5I", *layout, len(frame_list)),
                        geometry,positions.tobytes(),normals.tobytes()))
    level = "-16" if dress or options.update_walks_from else "-20"
    compressed = subprocess.run(["zstd","-q",level,"--ultra","--stdout","-"],input=raw,capture_output=True,check=True).stdout
    (OUT / f"{name}.vat.zst").write_bytes(struct.pack("<I", len(raw)) + compressed)


OUT.mkdir(parents=True, exist_ok=True)
if unknown := requested_cast - {character[0] for character in CAST}:
    raise SystemExit(f"Unknown visitor meshes: {', '.join(sorted(unknown))}")
for character in CAST:
    if not requested_cast or character[0] in requested_cast:
        bake(character)
