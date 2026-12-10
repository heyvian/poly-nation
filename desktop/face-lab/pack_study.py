"""Attach the recorded performance and exact prior Studio face poses to the lab."""
import argparse
import base64
import json
from pathlib import Path
import struct
import subprocess

import numpy as np


def encode(value,dtype):
    return base64.b64encode(np.asarray(value,dtype=dtype).tobytes()).decode("ascii")


def previous(path):
    raw=subprocess.run(["zstd","-dq","--stdout","-"],input=path.read_bytes()[4:],capture_output=True,check=True).stdout
    magic,vertices,indices,width,rows,count=struct.unpack("<4s5I",raw[:24])
    if magic!=b"PNV1" or count<30:
        raise ValueError("Expected the authored Studio rider pose texture")
    uv=np.frombuffer(raw,dtype="<f4",count=vertices*2,offset=24)
    indices_start=24+vertices*16
    faces=np.frombuffer(raw,dtype="<u4",count=indices,offset=indices_start).reshape(-1,3)
    frames=np.frombuffer(raw,dtype="<f2",count=count*width*rows*4,offset=indices_start+indices*4)
    frames=frames.reshape(count,width*rows,4)[22:,:vertices,:3].astype(np.float32)
    coords=np.stack((-frames[:,:,2],-frames[:,:,0],frames[:,:,1]),axis=2)
    high=float(coords[0,:,2].max())
    faces=faces[(coords[0,faces,2]>high-.43).any(axis=1)]
    used,indices=np.unique(faces,return_inverse=True)
    coords=coords[:,used]
    quantum=max(.0001,float(np.max(np.abs(coords)))/32765)
    middle=(coords[0].max(axis=0)+coords[0].min(axis=0))*.5
    return {"vertices":len(used),"quantum":quantum,"positions":encode(np.round(coords/quantum),"<i2"),
            "indices":encode(indices,"<u4"),"uv":encode(uv.reshape(-1,2)[used],"<f4"),"atlas":"previous.png",
            "sampleCount":len(coords),"focus":[float(middle[0]),float(middle[1]),high-.16]}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    parser.add_argument("legacy",type=Path)
    options=parser.parse_args()
    study=options.output
    capture=json.loads((study/"capture-crema.json").read_text())
    (study/"previous-geometry.json").write_text(json.dumps(previous(options.legacy),separators=(",",":"))+"\n")
    (study/"study.json").write_text(json.dumps({
        "sourceVideo":"source-crema.mp4","faceMesh":"face-geometry.json","previousMesh":"previous-geometry.json",
        "capture":capture,
        "targetNote":"MPFB facial targets driven by the recorded coefficients. Independent eye rotation and tongue motion await validation.",
        "previousNote":"The earlier authored rider take, shown at matching normalized progress. It has a different performance source."
    },separators=(",",":"))+"\n")


if __name__=="__main__":
    main()
