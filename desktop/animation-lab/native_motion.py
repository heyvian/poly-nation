"""Read and write lossless Studio capture packs."""

import argparse
import json
import struct
import subprocess
from pathlib import Path

import numpy as np


def split_frames(meta, data):
    slots = meta["width"] * meta["rows"] * meta["frames"]
    if len(data) != slots * 10:
        raise ValueError("Studio pack texture dimensions do not match its payload")
    return data[:slots * 8], data[slots * 8:]


def decode_capture(packed):
    size = struct.unpack_from("<I", packed)[0]
    raw = subprocess.run(["zstd", "-dq", "--stdout"], input=packed[4:],
                         capture_output=True, check=True).stdout
    if len(raw) != size:
        raise ValueError("Studio pack length differs from its header")
    start = struct.unpack_from("<I", raw)[0] + 4
    meta = json.loads(raw[4:start])
    positions, normals = split_frames(meta, raw[start:])
    if meta["version"] == 1:
        return meta, positions, normals
    if meta["version"] != 2:
        raise ValueError("Unsupported Studio pack version")

    def restore(data):
        words = np.frombuffer(data, dtype="<u4").reshape(meta["frames"], -1)
        return np.cumsum(words, axis=0, dtype="<u4").tobytes()

    return meta, restore(positions), restore(normals)


def encode_capture(meta, positions, normals):
    """Store modular 32-bit differences between consecutive texture frames."""
    meta = {**meta, "version": 2}
    positions, normals = split_frames(meta, positions + normals)

    def delta(data):
        words = np.frombuffer(data, dtype="<u4").reshape(meta["frames"], -1)
        result = words.copy()
        result[1:] -= words[:-1]
        return result.tobytes()

    header = json.dumps(meta, separators=(",", ":")).encode("utf-8")
    raw = struct.pack("<I", len(header)) + header + delta(positions) + delta(normals)
    packed = subprocess.run(["zstd", "-q", "-12", "--stdout"], input=raw,
                            capture_output=True, check=True).stdout
    return struct.pack("<I", len(raw)) + packed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    meta, positions, normals = decode_capture(args.input.read_bytes())
    packed = encode_capture(meta, positions, normals)
    decoded, restored_positions, restored_normals = decode_capture(packed)
    if (decoded != {**meta, "version": 2} or positions != restored_positions or
            normals != restored_normals):
        raise ValueError("Repacking changed the motion data")
    args.output.write_bytes(packed)
