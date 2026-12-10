"""Prepare synchronized source, Blender and Studio playback with a mesh comparison."""

import argparse
import base64
import hashlib
import json
import struct
import subprocess
from pathlib import Path

import numpy as np

from pack_comparison import ground_offsets


def normalize(points, root, scale=1.0):
    """Align up and forward for display while keeping the sampled performance."""
    travel = root[-1, :2] - root[0, :2]
    length = np.linalg.norm(travel)
    if length < 1e-8:
        raise ValueError("This comparison needs a straight travelling clip")
    forward = travel / length
    lateral = np.array([forward[1], -forward[0]])
    relative = points[:, :, :2] - root[0, :2]
    positions = np.stack((relative @ forward, points[:, :, 2], relative @ lateral), axis=2)
    return positions * scale, (root[:, :2] - root[0, :2]) @ forward * scale


def inspect_pack(path):
    contents = path.read_bytes()
    raw = subprocess.run(
        ["zstd", "-dq", "--stdout", "-"], input=contents[4:], capture_output=True, check=True
    ).stdout
    if len(raw) != struct.unpack_from("<I", contents)[0]:
        raise ValueError("Studio pack length differs from its header")
    header_length = struct.unpack_from("<I", raw)[0]
    meta = json.loads(raw[4:4 + header_length])
    positions = np.frombuffer(
        raw, dtype="<f2", count=meta["frames"] * meta["width"] * meta["rows"] * 4, offset=4 + header_length
    ).reshape((meta["frames"], -1, 4))
    return meta, positions[:, :meta["vertices"], :3].astype(np.float32)


def write_normals(out, frames, triangles):
    for frame in frames:
        a, b, c = frame[triangles].transpose(1, 0, 2)
        face = np.cross(b - a, c - a)
        vertex = np.zeros_like(frame)
        for corner in triangles.T:
            np.add.at(vertex, corner, face)
        vertex /= np.maximum(1e-8, np.linalg.norm(vertex, axis=1, keepdims=True))
        out.write(vertex.astype("<f4").tobytes())


def flat_ground_contacts(positions, times, distance):
    # Repeat the sample sequence once so a planted interval crossing the
    # wrap can be measured in one continuous world-space trajectory.
    repeated = np.concatenate((positions, positions[1:] + np.array([distance, 0, 0])))
    repeated_times = np.concatenate((times, times[-1] + times[1:]))
    dt = np.diff(repeated_times)
    scores = {}
    for side, label in [(-1, "left"), (1, "right")]:
        shoe = (side * positions[0, :, 2] > .04) & (positions[0, :, 1] < .10)
        if not shoe.any():
            continue
        along = positions[0, :, 0]
        heel, toe = np.percentile(along[shoe], [30, 68])
        for zone, mask in [("heel", along < heel), ("toe", along > toe)]:
            distances = []
            for i in np.flatnonzero(shoe & mask):
                height = repeated[:, i, 1]
                steady = (height[1:] < .018) & (height[:-1] < .018) & (np.abs(np.diff(height)) / dt < .14)
                starts = np.flatnonzero(steady & ~np.r_[False, steady[:-1]])
                ends = np.flatnonzero(steady & ~np.r_[steady[1:], False]) + 1
                for start, end in zip(starts, ends):
                    if start >= len(times) - 1 or repeated_times[end] - repeated_times[start] < .10 - 1e-9:
                        continue
                    points = repeated[start:end + 1, i, :][:, [0, 2]]
                    distances.append(float(np.max(np.linalg.norm(points - points[0], axis=1))) * 1000)
            if distances:
                scores[f"{label}_{zone}"] = {
                    "vertexIntervals": len(distances),
                    "medianExcursionMm": float(np.median(distances)),
                    "maxExcursionMm": max(distances),
                }
    return {
        "method": "World-space excursion from onset for the same low shoe vertex through each qualifying interval. Heel and toe partitions are estimated from the first frame. This is a contact estimate, not authored contact labels.",
        "maxContactHeightMm": 18,
        "maxVerticalSpeedMps": .14,
        "minIntervalS": .10,
        "patches": scores,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("library", type=Path, help="Audited source output")
    parser.add_argument("study", type=Path, help="Blender retarget output")
    parser.add_argument("native", type=Path, help="The exact Studio .pnm under comparison")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    report = json.loads((args.study / "retarget-report.json").read_text())
    manifest = json.loads((args.library / "animation-manifest.json").read_text())
    asset, clip = next(
        (asset, clip)
        for asset in manifest["assets"]
        for clip in asset.get("clips", [])
        if clip["id"] == report["source"]
    )
    meta, packed_positions = inspect_pack(args.native)
    if meta["sourceSha256"] != asset["sha256"] or meta["sourceIntervalS"] != report["interval"]:
        raise SystemExit("The Studio clip does not match the audited retarget")

    payload = json.loads((args.library / clip["playback"]).read_text().split(",", 1)[1].rsplit(");", 1)[0])
    source = np.frombuffer(base64.b64decode(payload["poseData"]), dtype="<f4").reshape(-1, payload["boneCount"], 7)
    pack = np.load(args.study / "target-mesh.npz")
    target_times = pack["times"]
    source_indices = np.searchsorted(payload["times"], target_times + report["interval"][0] - 1e-8)
    if (max(source_indices) >= len(payload["times"])
            or not np.allclose(np.asarray(payload["times"])[source_indices],
                               target_times + report["interval"][0], atol=1e-8)):
        raise SystemExit("Use an audit with the exact original sample timestamps")

    source_positions = source[source_indices, :, :3]
    source_view, source_distance = normalize(source_positions, source_positions[:, payload["rootIndex"]], report["rigScale"])
    source_view[:, :, 1] -= np.min(source_view[:, :, 1])
    target_view, target_distance = normalize(pack["vertices"], pack["root"])
    native_distance = np.asarray(meta["distance"])
    if not np.allclose(native_distance, np.maximum.accumulate(target_distance), atol=1e-7):
        raise SystemExit("The Studio distance curve does not match the retarget")
    floor = ground_offsets(
        args.library, clip, target_times + report["interval"][0], pack["vertices"],
        report["rigScale"], pack.get("source_floor", ())
    ) if meta["correctedFloor"] else np.zeros(len(target_times))
    target_view[:, :, 1] += floor[:, None]
    native_view = packed_positions.copy()
    native_view[:, :, 0] += native_distance[:, None]
    error = np.linalg.norm(native_view - target_view, axis=2)
    max_error_mm = float(error.max() * 1000)
    if max_error_mm > 1.0:
        raise SystemExit(f"Packed vertices vary from the evaluated target by {max_error_mm:.3f} mm")

    out = args.output
    out.mkdir(parents=True, exist_ok=True)
    target_view.astype("<f4").tofile(out / "vertices.bin")
    pack["faces"].astype("<i4").tofile(out / "indices.bin")
    pack["uv"].astype("<f4").tofile(out / "uv.bin")
    with (out / "normals.bin").open("wb") as normals:
        write_normals(normals, target_view, pack["faces"].reshape(-1, 3))

    diagnostic = {
        "source": {
            "asset": asset["member"],
            "action": clip["name"],
            "archive": asset["archive"],
            "sha256": asset["sha256"],
            "format": asset["format"],
            "fbxVersion": asset["fbx"]["version"],
            "sourceFrameRange": clip["frames"],
            "fps": clip["fps"],
            "durationS": clip["durationS"],
            "bones": payload["boneCount"],
            "meshCount": len(asset["meshes"]),
            "adjustments": "The original Mixamo UI settings were not supplied.",
            "rootTranslation": "Original travelling action, sampled in Blender. A constant display scale and axis alignment are used for comparison.",
        },
        "target": {
            "cast": args.native.stem,
            "rigScale": report["rigScale"],
            "alignGroundAxes": report["alignGroundAxes"],
            "alignHeadToPath": report["alignHeadToPath"],
            "maxGroundOffsetMm": float(np.max(np.abs(floor)) * 1000),
            "mappedJoints": len(report["map"]),
            "loopPositionRmsMm": report["loopPositionRmsM"] * 1000,
            "estimatedToeStanceSlipMps": report["estimatedToeStanceSlipMps"],
        },
        "production": {
            "assetSha256": hashlib.sha256(args.native.read_bytes()).hexdigest(),
            "packVersion": meta["version"],
            "frames": meta["frames"],
            "vertices": meta["vertices"],
            "distanceM": float(native_distance[-1]),
            "speedMps": meta["naturalSpeedMps"],
            "rootTranslation": "In-place GPU samples plus the retargeted planar distance curve at the measured timestamps.",
            "positionSampleRmsMm": float(np.sqrt(np.mean(error ** 2)) * 1000),
            "positionSampleMaxMm": max_error_mm,
            "flatGroundSupportEstimate": flat_ground_contacts(native_view, target_times, native_distance[-1]),
        },
    }
    (out / "source-to-gpu-report.json").write_text(json.dumps(diagnostic, indent=2) + "\n")
    (out / "scene.json").write_text(json.dumps({
        "vertices": meta["vertices"],
        "cast": args.native.stem,
        "source": source_view.tolist(),
        "sourceNames": payload["boneNames"],
        "parents": payload["parents"],
        "sourceDistance": source_distance.tolist(),
        "nativeDistance": native_distance.tolist(),
        "timestamps": target_times.tolist(),
    }))
    print(f"Compared {meta['frames']} samples. Maximum packed vertex difference {max_error_mm:.3f} mm.")


if __name__ == "__main__":
    main()
