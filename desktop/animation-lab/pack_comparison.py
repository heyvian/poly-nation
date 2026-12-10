"""Package the retargeted target and the untouched Studio gait for the local lab."""
import argparse
import base64
import json
from pathlib import Path
import struct
import subprocess

import numpy as np


def encoded(array,dtype):
    return base64.b64encode(np.asarray(array,dtype=dtype).tobytes()).decode("ascii")


def payload_mesh(positions,indices,uv,atlas):
    quantum=max(.0001,float(np.max(np.abs(positions)))/32765.0)
    return {"vertices":positions.shape[1],"quantum":quantum,
            "positions":encoded(np.round(positions/quantum),"<i2"),
            "indices":encoded(indices,"<u4"),"uv":encoded(uv,"<f4"),"atlas":atlas}


def export(path,key,rig):
    path.write_text("MotionLab.register("+json.dumps(key)+","+json.dumps(rig,separators=(",",":"))+");\n")


def legacy_mesh(path):
    raw=subprocess.run(["zstd","-dq","--stdout","-"],input=path.read_bytes()[4:],capture_output=True,check=True).stdout
    magic,vertices,indices,width,rows,count=struct.unpack("<4s5I",raw[:24])
    slots=width*rows
    uv=np.frombuffer(raw,dtype="<f4",count=vertices*2,offset=24)
    index_start=24+vertices*16
    triangles=np.frombuffer(raw,dtype="<u4",count=indices,offset=index_start)
    start=index_start+indices*4
    poses=np.frombuffer(raw,dtype="<u2",count=21*slots*4,offset=start).reshape((21,slots,4))
    if magic==b"PNV2":
        poses=np.bitwise_xor.accumulate(poses,axis=0)
    xyz=poses.view("<f2")[:,:vertices,:3].astype(np.float32)
    return np.stack((-xyz[:,:,2],-xyz[:,:,0],xyz[:,:,1]),axis=2),triangles,uv


def geometric_diagnostics(models, times):
    # Measure visible shoe contact against the nominal flat ground. A moving
    # heel or toe is counted only when its world height is within 2 cm.
    selected=np.flatnonzero(models[0,:,2]<.16)
    dt=np.diff(times)
    motion=np.linalg.norm(np.diff(models[:,selected,:2],axis=0),axis=2)/dt[:,None]
    z=models[:,selected,2]
    planted=(z[:-1]<.02)&(z[1:]<.02)&(np.abs(np.diff(z,axis=0))/dt[:,None]<.16)
    usable=motion[planted]
    minima=np.min(z,axis=1)
    return [
        ["Shoe drift near ground",f"{np.median(usable):.3f} m/s median" if usable.size else "No sampled contact"],
        ["Peak sole penetration",f"{max(0,-minima.min())*1000:.1f} mm"],
        ["Peak lowest-sole clearance",f"{max(0,minima.max())*1000:.1f} mm"],
    ]


def ground_offsets(library,clip,times,models,ratio,source_floor=()):
    if len(source_floor):
        return (source_floor-source_floor.min())*ratio-models[:,:,2].min(axis=1)
    payload=json.loads((library/clip["playback"]).read_text().split(",",1)[1].split(");",1)[0])
    source=np.frombuffer(base64.b64decode(payload["poseData"]),dtype="<f4").reshape((-1,payload["boneCount"],7))
    toes=[i for i,bone in enumerate(payload["boneNames"]) if bone.rsplit(":",1)[-1].lower() in
          {"ball_l","ball_r","lefttoebase","righttoebase"}]
    if len(toes)!=2:
        return np.zeros(len(times))
    source_min=np.min(source[:,toes,2],axis=1)
    observed=np.interp(times,payload["times"],source_min)
    # Match the lowest visible shoe to the measured source toe clearance.
    # This is a flat-ground pelvis offset. Source orientation and horizontal
    # root motion stay available as the independent retarget baseline.
    return (observed-observed.min())*ratio-models[:,:,2].min(axis=1)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("library",type=Path)
    parser.add_argument("legacy",type=Path)
    parser.add_argument("--study",default="comparison")
    parser.add_argument("--baseline-cycles",type=int,default=2)
    args=parser.parse_args()
    library=args.library
    study=library/args.study
    report=json.loads((study/"retarget-report.json").read_text())
    pack=np.load(study/"target-mesh.npz")
    texture=args.study+"/tied.png"
    key=report["source"]
    path=library/"catalog.js"
    catalog=json.loads(path.read_text().split("=",1)[1].strip().rstrip(";"))
    candidate=next(item for item in catalog if item["id"]==key)
    times=pack["times"]
    offsets=ground_offsets(library,candidate,times+report["interval"][0],pack["vertices"],
                           report["rigScale"],pack.get("source_floor",()))
    data=json.loads((study/"target-skeleton.js").read_text().split(",",1)[1].split(");",1)[0])
    data["mesh"]=payload_mesh(pack["vertices"],pack["faces"],pack["uv"],texture)
    data["groundOffsets"]=offsets.tolist()
    export(study/"target.js",key+"-target",data)

    vertices,triangles,uv=legacy_mesh(args.legacy)
    normalized=times/times[-1]
    phase=np.mod(normalized*args.baseline_cycles,1.0)*20
    lower=np.floor(phase).astype(int)
    blend=(phase-lower)[:,None,None]
    previous=(1-blend)*vertices[lower]+blend*vertices[lower+1]
    travel=np.zeros((len(times),3))
    travel[:,1]=-report["targetPathLengthM"]*normalized
    previous+=travel[:,None,:]
    root=np.column_stack((travel,np.tile([1,0,0,0],(len(times),1))))
    export(study/"previous.js",key+"-previous",{"times":times.tolist(),"poseData":encoded(root,"<f4"),
           "boneNames":["Studio route anchor"],"boneCount":1,"parents":[-1],"rootIndex":0,"hipsIndex":0,
           "facing":[0,-1,0],"floor":0,"meshOnly":True,"normalized":True,
           "mesh":payload_mesh(previous,triangles,uv,texture)})
    speed=report["targetNaturalSpeedMps"]
    source=report["interval"]
    grounded=pack["vertices"].copy()
    grounded[:,:,2]+=offsets[:,None]
    candidate["comparison"]={"sourceInterval":source,"targetId":key+"-target","target":args.study+"/target.js",
                             "previousId":key+"-previous","previous":args.study+"/previous.js",
                             "trajectoryError":report["normalizedTrajectoryError"],
                             "metrics":[["Retargeted natural speed",f"{speed:.3f} m/s"],
                                ["Retargeted cycle travel",f"{report['targetPathLengthM']:.3f} m"],
                                ["Retargeted orientation residual",f"{report['orientationTransferMaxDeg']:.3f}° max"],
                                ["Retargeted loop position RMS",f"{report['loopPositionRmsM']*1000:.1f} mm"],
                                *[(f"Raw target · {name}",value) for name,value in geometric_diagnostics(pack['vertices'],times)],
                                *[(f"Ground-adjusted · {name}",value) for name,value in geometric_diagnostics(grounded,times)],
                                *[(f"Previous · {name}",value) for name,value in geometric_diagnostics(previous,times)]]}
    catalog.remove(candidate)
    catalog.insert(0,candidate)
    path.write_text("window.motionCatalog = "+json.dumps(catalog,separators=(",",":"))+";\n")


if __name__=="__main__":
    main()
