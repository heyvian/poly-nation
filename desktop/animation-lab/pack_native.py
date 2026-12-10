"""Export a local-only captured walking clip for Studio's instanced renderer."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess

import numpy as np

from pack_comparison import ground_offsets


def normals_at(points, triangles):
    # The production mesh uses the same index order and vertex layout.
    a,b,c=points[triangles].transpose(1,0,2)
    normals=np.zeros_like(points)
    face=np.cross(b-a,c-a)
    for corner in triangles.T:
        np.add.at(normals,corner,face)
    normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-8)
    normal_l1=normals/np.maximum(np.abs(normals).sum(axis=1,keepdims=True),1e-8)
    folded=(1-abs(normal_l1[:,[2,1]]))*np.sign(np.where(normal_l1[:,1:]==0,1,normal_l1[:,1:]))
    uv=np.where(normal_l1[:,:1]<0,folded,normal_l1[:,1:])
    return np.round((uv*.5+.5)*255).astype("u1")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("library",type=Path)
    parser.add_argument("study",type=Path)
    parser.add_argument("legacy",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--ground-adapt",action="store_true")
    args=parser.parse_args()
    report=json.loads((args.study/"retarget-report.json").read_text())
    # A source take that visibly snaps on repeat is an independent study.
    if report["loopPositionRmsM"]>.015:
        raise SystemExit("This captured take does not pass the 15 mm normalized loop check.")
    pack=np.load(args.study/"target-mesh.npz")
    source=next((asset,clip) for asset in json.loads((args.library/"animation-manifest.json").read_text())["assets"]
                for clip in asset.get("clips",[]) if clip["id"]==report["source"])
    asset, clip=source
    path=pack["root"]-pack["root"][0]
    heading=path[-1,:2]/np.linalg.norm(path[-1,:2])
    lateral=np.array([heading[1],-heading[0]])
    advance=path[:,:2]@heading
    if min(np.diff(advance))<-.005 or advance[-1]<.2:
        raise SystemExit("The matched walking cycle needs a forward root progression.")
    advance=np.maximum.accumulate(advance)
    positions=pack["vertices"]
    if args.ground_adapt:
        heights=ground_offsets(args.library,clip,pack["times"]+report["interval"][0],positions,
                               report["rigScale"],pack.get("source_floor",()))
        positions[:,:,2]+=heights[:,None]
    origin=pack["root"][0,:2]
    x=(positions[:,:,:2]-origin)@heading-advance[:,None]
    z=(positions[:,:,:2]-origin)@lateral
    normalized=np.stack((x,positions[:,:,2],z),axis=2)
    legacy=subprocess.run(["zstd","-dq","--stdout","-"],input=args.legacy.read_bytes()[4:],
                          capture_output=True,check=True).stdout
    _,vertices,index_count,width,rows,_=struct.unpack("<4s5I",legacy[:24])
    legacy_end=24+vertices*16+index_count*4
    saved_indices=np.frombuffer(legacy,dtype="<u4",count=index_count,offset=24+vertices*16)
    saved_uv=np.frombuffer(legacy,dtype="<f4",count=2*vertices,offset=24)
    if not np.array_equal(saved_indices,pack["faces"].ravel()) or not np.allclose(saved_uv,pack["uv"].ravel(),rtol=0,atol=1e-7):
        raise SystemExit("The retarget and Studio model vertex layouts differ.")
    frame_count=len(positions);slots=width*rows
    samples=np.zeros((frame_count,slots,4),dtype="<f2")
    samples[:,:vertices,:3]=normalized
    normals=np.zeros((frame_count,slots,2),dtype=np.uint8)
    triangles=pack["faces"].reshape(-1,3)
    for i,frame in enumerate(normalized):
        normals[i,:vertices]=normals_at(frame,triangles)
    meta={"version":1,"frames":frame_count,"width":width,"rows":rows,"vertices":vertices,
          "layoutSha256":hashlib.sha256(legacy[24:legacy_end]).hexdigest(),"naturalSpeedMps":report["targetNaturalSpeedMps"],
          "distance":advance.tolist(),"archive":asset["archive"],"member":asset["member"],"sourceSha256":asset["sha256"],
          "correctedFloor":args.ground_adapt,"sourceIntervalS":report["interval"],"loopOverlapS":report.get("loopOverlapS",0),
          "alignHeadToPath":report.get("alignHeadToPath",False),"alignGroundAxes":report.get("alignGroundAxes",False)}
    header=json.dumps(meta,separators=(",",":")).encode("utf-8")
    raw=struct.pack("<I",len(header))+header+samples.tobytes()+normals.tobytes()
    packed=subprocess.run(["zstd","-q","-10","--stdout","-"],input=raw,capture_output=True,check=True).stdout
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_bytes(struct.pack("<I",len(raw))+packed)


if __name__=="__main__":
    main()
