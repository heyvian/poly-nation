"use strict";

const el = id => document.getElementById(id);
const catalog = window.motionCatalog ?? [];
const store = new Map();
const loaded = new Map();
const blue = "#376f88", red = "#a04c4a", green = "#21634c";
let selection, original, target, previous, playing = false, elapsed = 0, nativeFrame = 0, last;
let generation = 0;
window.MotionLab = {
  register(id, data) {
    const binary = atob(data.poseData);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    data.poses = new Float32Array(bytes.buffer);
    delete data.poseData;
    if (data.mesh) {
      const mesh=data.mesh;
      mesh.positions=typedData(mesh.positions,Int16Array);
      mesh.indices=typedData(mesh.indices,Uint32Array);
      mesh.uv=typedData(mesh.uv,Float32Array);
    }
    store.set(id, data);
  }
};

function typedData(encoded,type) {
  const chars=atob(encoded);
  return new type(Uint8Array.from(chars,char=>char.charCodeAt(0)).buffer);
}

function fetchClip(key, path) {
  if (store.has(key)) return Promise.resolve(store.get(key));
  if (!loaded.has(path)) {
    loaded.set(path, new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = path;
      script.onload = resolve;
      script.onerror = () => reject(Error("The clip file could not be opened."));
      document.head.append(script);
    }));
  }
  return loaded.get(path).then(() => {
    if (!store.has(key)) throw Error("The clip did not register.");
    return store.get(key);
  });
}

function at(rig, frame, bone) {
  const i = (frame * rig.boneCount + bone) * 7;
  return rig.poses.subarray(i, i + 7);
}

function add(a,b) { return a.map((n,i) => n+b[i]); }
function sub(a,b) { return a.map((n,i) => n-b[i]); }
function mul(a,v) { return a.map(n => n*v); }
function dot(a,b) { return a.reduce((sum,n,i) => sum+n*b[i],0); }
function cross(a,b) { return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]; }
function unit(v) { return mul(v,1/(Math.hypot(...v)||1)); }
function orientation(q,v) {
  const axis = Array.from(q.slice(1)), a = cross(axis,v);
  return add(v,mul(add(mul(a,q[0]),cross(axis,a)),2));
}

function findBones(rig, expression) {
  return rig.boneNames.flatMap((name,i) => expression.test(name.toLowerCase()) ? [i] : []);
}

function prepare(rig) {
  const root = rig.rootIndex;
  const footNames = /^(left|right)(foot|toebase)$|^(foot|ball|toe)_[lr]$|(^|[: ])(l|r)[ _.-]?(foot|toe)(base)?$/;
  rig.feet = findBones(rig,footNames);
  if (!rig.feet.length) rig.feet = findBones(rig,/foot|toe|ball/).filter(i=>!/ik|target|twist|end/.test(rig.boneNames[i].toLowerCase()));
  const points = rig.feet.length ? rig.feet : rig.boneNames.map((_,i)=>i);
  const heights = rig.times.flatMap((_,frame) => points.map(bone => at(rig,frame,bone)[2])).sort((a,b)=>a-b);
  rig.floor = rig.floor ?? heights[Math.floor(heights.length*.015)];
  rig.high = Math.max(...rig.boneNames.map((_,i)=>at(rig,0,i)[2]));
  const path = rig.times.map((_,i)=>Array.from(at(rig,i,root).slice(0,3)));
  rig.path = path;
  const lastRoot = path.at(-1);
  rig.travelAxis = unit([lastRoot[0]-path[0][0],lastRoot[1]-path[0][1],0]);
  if (Math.hypot(...rig.travelAxis)<.01) rig.travelAxis=[1,0,0];
  return rig;
}

function nearest(rig, time) {
  let low = 0, high = rig.times.length-1;
  while (high-low>1) {
    const mid = (high+low)>>1;
    if (rig.times[mid]<time) low=mid;
    else high=mid;
  }
  return Math.abs(rig.times[low]-time)<Math.abs(rig.times[high]-time) ? low : high;
}

function interval() {
  if (el("compareCycle").checked && selection?.comparison) return selection.comparison.sourceInterval;
  return [0,original?.times.at(-1)??0];
}

function planeView(canvas, rig, frame, primaryTime) {
  const yaw = {"front":0,"side":Math.PI/2,"rear":Math.PI,"three-quarter":.65}[el("view").value];
  const forward = rig.facing ? unit(rig.facing) : rig.travelAxis;
  const lateral = [-forward[1],forward[0],0];
  const from = unit(add(add(mul(forward,Math.cos(yaw)),mul(lateral,Math.sin(yaw))),[0,0,.30]));
  const right = unit(cross([0,0,1],from)), up = cross(from,right);
  const movement = el("movement").value;
  const current = rig.path[frame], origin = rig.path[0];
  const centre = add(movement === "original" ? current : origin,[0,0,0]);
  centre[2] = rig.floor + .94;
  const moving = sub(current, origin);
  moving[2]=0;
  const speed = +el("travel").value;
  const delta = movement === "original" ? [0,0,0] : mul(moving,-1);
  if (el("groundAdapt").checked && rig.groundOffsets) delta[2]+=rig.groundOffsets[frame];
  if (movement === "adjusted") {
    const adjusted = mul(rig.travelAxis, (primaryTime-interval()[0])*speed);
    centre[0] += adjusted[0]; centre[1] += adjusted[1];
    for (let i=0;i<2;i++) delta[i]+=adjusted[i];
  }
  const scale = canvas.height/2.55;
  const project = (world,transform=[0,0,0]) => {
    const vector = sub(add(world,transform),centre);
    const perspective = el("camera").value === "perspective" ? 4.9/Math.max(.5,4.9-dot(vector,from)) : 1;
    return [canvas.width*.5+dot(vector,right)*scale*perspective,canvas.height*.52-dot(vector,up)*scale*perspective];
  };
  return {project,delta,centre,from,right,up,scale,perspective:el("camera").value==="perspective"};
}

function line(context, a, b, colour, width=1) {
  context.strokeStyle=colour; context.lineWidth=width;
  context.beginPath();context.moveTo(...a);context.lineTo(...b);context.stroke();
}

function renderPanel(canvas, rig, frame, time) {
  const ctx=canvas.getContext("2d");
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if (!rig) {
    ctx.font="16px system-ui";ctx.fillStyle="#48665a"; ctx.textAlign="center";
    ctx.fillText("No comparison for this clip",canvas.width/2,canvas.height/2);
    return;
  }
  const view=planeView(canvas,rig,frame,time);
  const {project,delta,centre}=view;
  const [gx,gy]=centre.map((n)=>Math.floor(n/.5)*.5);
  for (let i=-12;i<=12;i++) {
    const x=gx+i*.5, y=gy+i*.5;
    line(ctx,project([x,gy-6,rig.floor]),project([x,gy+6,rig.floor]),"#ccd8d0");
    line(ctx,project([gx-6,y,rig.floor]),project([gx+6,y,rig.floor]),"#ccd8d0");
  }
  if (rig.mesh) meshDraw(canvas,ctx,rig.mesh,frame,view,synchronize);
  if (el("rootPath").checked) trace(ctx,rig.path,project,green);
  if (el("feet").checked) {
    for (const bone of rig.feet) trace(ctx,rig.times.map((_,i) => Array.from(at(rig,i,bone).slice(0,3))),project,side(rig.boneNames[bone]));
  }
  const positions=rig.boneNames.map((_,i)=>Array.from(at(rig,frame,i).slice(0,3)));
  const visible = !rig.mesh || el("skeleton").checked && !rig.meshOnly;
  if (visible) for (let i=0;i<positions.length;i++) {
    const point=project(positions[i],delta), parent=rig.parents[i], name=rig.boneNames[i];
    if (parent>=0 && !/ik_|twist|corrective|target/i.test(name))
      line(ctx,project(positions[parent],delta),point,side(name),2.25);
    if (el("axes").checked && !/ik_|twist|corrective|target/i.test(name)) {
      const rotation=at(rig,frame,i).slice(3,7);
      for(const [axis,colour] of [[[.092,0,0],"#ba3d47"],[[0,.092,0],"#28854c"],[[0,0,.092],"#286bc2"]])
        line(ctx,point,project(add(positions[i],orientation(rotation,axis)),delta),colour,1.25);
    }
  }
  for (const bone of rig.feet) {
    if (!el("contact").checked || !contactAt(rig,frame,bone)) continue;
    const [x,y]=project(positions[bone],delta);
    ctx.fillStyle=side(rig.boneNames[bone]);ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
  }
}

function trace(ctx,path,project,colour) {
  for (let i=1;i<path.length;i++) line(ctx,project(path[i-1]),project(path[i]),colour,1);
}

function side(name) {
  if (/left|_l$|(^|[ :])l[ _-]/i.test(name)) return blue;
  if (/right|_r$|(^|[ :])r[ _-]/i.test(name)) return red;
  return green;
}

function speedAt(rig,frame,bone) {
  const back=Math.max(frame-1,0), next=Math.min(frame+1,rig.times.length-1);
  const v=sub(Array.from(at(rig,next,bone).slice(0,3)),Array.from(at(rig,back,bone).slice(0,3)));
  return mul(v,1/Math.max(.001,rig.times[next]-rig.times[back]));
}

function contactAt(rig,frame,bone) {
  const point=at(rig,frame,bone), speed=speedAt(rig,frame,bone);
  const threshold=rig.floor+(/toe|ball/i.test(rig.boneNames[bone])?.035:.095);
  return point[2]<=threshold && Math.abs(speed[2])<.22;
}

function synchronize() {
  if (!original) return;
  nativeFrame=nearest(original,elapsed);
  el("timeline").value=nativeFrame;
  el("time").textContent=elapsed.toFixed(3)+" s · "+(nativeFrame+1);
  renderPanel(el("sourceFrame"),original,nativeFrame,elapsed);
  const phase=(elapsed-interval()[0])/Math.max(.001,interval()[1]-interval()[0]);
  for(const [canvas,rig] of [["targetFrame",target],["previousFrame",previous]]) {
    const time=rig ? elapsed-(selection.comparison?.sourceInterval[0]??0) : 0;
    const frame=rig ? nearest(rig,rig.normalized ? phase*rig.times.at(-1) : time) : 0;
    renderPanel(el(canvas),rig,frame,elapsed);
  }
}

function measurements() {
  const model=selection.motion;
  const rootDistance=Math.hypot(...model.rootNetM.slice(0,2));
  const properties=[
    ["Source format","FBX · "+selection.fps.toFixed(2)+" fps"],
    ["Source duration",selection.durationS.toFixed(3)+" s"],
    ["Source root",model.rootMode],
    ["End-to-end root distance",rootDistance.toFixed(3)+" m"],
    ["Whole-take loop position RMS",model.loopPositionRmsM.toFixed(3)+" m"],
    ["Whole-take loop rotation RMS",model.loopRotationRmsDeg.toFixed(1)+"°"]
  ];
  for(const entry of selection.comparison?.metrics??[]) properties.push(entry);
  el("measurements").replaceChildren(...properties.flatMap(([name,value])=>{
    const key=document.createElement("dt"), item=document.createElement("dd");
    key.textContent=name;item.textContent=value;return [key,item];
  }));
  el("rigInfo").textContent=selection.archive+" · "+selection.member+" · "+original.boneCount+" bones · "+selection.meshes.length+" source meshes. Ground markers use the sampled foot-joint height and vertical speed.";
  plot();
}

function plot() {
  const canvas=el("plot"), ctx=canvas.getContext("2d");
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const duration=original.times.at(-1)||1;
  let feet=original.feet.filter(i=>/toe|ball/i.test(original.boneNames[i]));
  if (!feet.length) feet=original.feet.slice(0,2);
  for(const [row,bone] of feet.entries()) {
    const y=28+row*26;
    line(ctx,[150,y],[canvas.width-25,y],"#9bad9f",1);
    ctx.font="14px system-ui";ctx.fillStyle="#304f44";ctx.fillText(original.boneNames[bone],9,y+5);
    for(let frame=1;frame<original.times.length;frame++) {
      if (contactAt(original,frame,bone))
        line(ctx,[150+(canvas.width-175)*original.times[frame-1]/duration,y],[150+(canvas.width-175)*original.times[frame]/duration,y],side(original.boneNames[bone]),6);
    }
  }
  const errors=selection.comparison?.trajectoryError??[];
  if (errors.length) {
    const top=120, height=90, maximum=Math.max(.01,...errors);
    ctx.fillText("Target joint RMS",9,top+15);ctx.fillText((maximum*100).toFixed(1)+"% height",9,top+39);
    trace(ctx,errors.map((error,i)=>[i/(errors.length-1),error]),
      point=>[150+(canvas.width-175)*point[0],top+height*(1-point[1]/maximum)],green);
  }
  el("plotNote").textContent="Bars show estimated source stance. Locomotion in an in-place take requires a matching travel speed to interpret horizontal sliding.";
}

async function changeClip() {
  const token=++generation;
  selection=catalog[el("clip").selectedIndex];
  const current=selection;
  if (!current) return;
  playing=false; el("play").textContent="Play";
  el("status").textContent="Loading the source FBX playback…";
  try {
    const rig=await fetchClip(current.id,current.playback);
    const compare=current.comparison;
    const paired=compare ? await Promise.all([fetchClip(compare.targetId,compare.target),fetchClip(compare.previousId,compare.previous)]) : [];
    if (token!==generation) return;
    original=prepare(rig);
    target=paired[0] ? prepare(paired[0]) : null;
    previous=paired[1] ? prepare(paired[1]) : null;
    el("compareCycle").disabled=!compare;
    el("compareCycle").checked=!!compare;
    elapsed=interval()[0];
    el("timeline").max=original.times.length-1;
    el("status").textContent="Original Blender FBX evaluation · "+original.times.length+" samples";
    measurements();synchronize();
  } catch(error) {
    if (token===generation) el("status").textContent=error.message;
  }
}

function step(amount) {
  if (!original) return;
  playing=false;el("play").textContent="Play";
  elapsed=original.times[Math.max(0,Math.min(original.times.length-1,nativeFrame+amount))];
  synchronize();
}

function tick(now) {
  if (original && playing && last !== undefined) {
    elapsed+=(now-last)/1000*(+el("rate").value);
    const [start,end]=interval();
    if (elapsed>=end) {
      if (el("loop").checked) elapsed=start+(elapsed-start)%Math.max(.001,end-start);
      else {elapsed=end;playing=false;el("play").textContent="Play";}
    }
    synchronize();
  }
  last=now;
  requestAnimationFrame(tick);
}

for (const clip of catalog) {
  const item=document.createElement("option"); item.textContent=clip.label;
  if (clip.member.includes("Unity_Skel")) item.textContent+=" · Unity";
  else if (clip.member.includes("UE5_Skel")) item.textContent+=" · UE5";
  el("clip").append(item);
}
el("clip").addEventListener("change",changeClip);
el("back").addEventListener("click",()=>step(-1));
el("forward").addEventListener("click",()=>step(1));
el("play").addEventListener("click",()=>{
  if (!original) return;
  const [start,end]=interval();
  if (elapsed>=end || elapsed<start) elapsed=start;
  playing=!playing;el("play").textContent=playing?"Pause":"Play";
});
el("rate").addEventListener("input",event=>el("rateLabel").textContent=Number(event.target.value)+"×");
el("timeline").addEventListener("input",event=>{
  if (!original) return;
  playing=false;el("play").textContent="Play";
  elapsed=original.times[+event.target.value];synchronize();
});
for(const option of ["view","camera","movement","travel","skeleton","axes","feet","rootPath","contact","groundAdapt"]) el(option).addEventListener("input",synchronize);
el("compareCycle").addEventListener("change",()=>{elapsed=interval()[0];synchronize();});
if (catalog.length) changeClip();
else el("status").textContent="Generate the source catalogue before opening the laboratory.";
requestAnimationFrame(tick);
