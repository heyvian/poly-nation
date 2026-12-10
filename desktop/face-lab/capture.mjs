const names = ("browDownLeft browDownRight browInnerUp browOuterUpLeft browOuterUpRight cheekPuff " +
  "cheekSquintLeft cheekSquintRight eyeBlinkLeft eyeBlinkRight eyeLookDownLeft eyeLookDownRight eyeLookInLeft " +
  "eyeLookInRight eyeLookOutLeft eyeLookOutRight eyeLookUpLeft eyeLookUpRight eyeSquintLeft eyeSquintRight " +
  "eyeWideLeft eyeWideRight jawForward jawLeft jawOpen jawRight mouthClose mouthDimpleLeft mouthDimpleRight " +
  "mouthFrownLeft mouthFrownRight mouthFunnel mouthLeft mouthLowerDownLeft mouthLowerDownRight mouthPressLeft " +
  "mouthPressRight mouthPucker mouthRight mouthRollLower mouthRollUpper mouthShrugLower mouthShrugUpper " +
  "mouthSmileLeft mouthSmileRight mouthStretchLeft mouthStretchRight mouthUpperUpLeft mouthUpperUpRight noseSneerLeft " +
  "noseSneerRight tongueOut").split(" ");
const canonical=new Map(names.map(name=>[name.toLowerCase(),name]));
const $=id=>document.getElementById(id);
const video=$("video"), timeline=$("timeline");
let file, readingFile, recording, chunks, localURL, clip, playing=false, worker, sourceStudy;
let animationStart, playbackTime=0, playbackRate=1, playbackFrame=0;
let faceMesh, legacyMesh;
const shapeInputs=new Map();

function say(text) { $("status").textContent=text; }
function percentile(data,q) { return [...data].sort((a,b)=>a-b)[Math.floor(q*(data.length-1))]; }
function swap(name) { return /Left$/.test(name)?name.replace(/Left$/,"Right"):name.replace(/Right$/,"Left"); }

export function normalize(raw, neutralSeconds=0, mirrored=false) {
  if (!raw.length) throw Error("The take contains no samples.");
  const unknown=new Set();
  const frames=raw.map((frame,i) => {
    if (!Number.isFinite(frame.time) || frame.time<0 || i && frame.time<=raw[i-1].time)
      throw Error("Frame times must be increasing, in seconds.");
    if (frame.coefficients===null) return {...frame,processed:null};
    const processed={};
    for (const [label,value] of Object.entries(frame.coefficients)) {
      const name=canonical.get(label.toLowerCase());
      if (!name) {if (label!=="_neutral") unknown.add(label);continue;}
      if (!Number.isFinite(value)||value<0||value>1) throw Error("Invalid coefficient for "+label);
      processed[mirrored?swap(name):name]=value;
    }
    let headMatrix=frame.headMatrix;
    if (mirrored && headMatrix) {
      // Reflect both coordinate bases in column-major space.
      const signs=[-1,1,1,1];
      headMatrix=headMatrix.map((value,at)=>value*signs[at%4]*signs[Math.floor(at/4)]);
    }
    return {...frame,processed,processedHeadMatrix:headMatrix};
  });
  const supported=names.filter(name=>frames.some(frame=>frame.processed && name in frame.processed));
  if (!supported.length) throw Error("No valid ARKit channels were detected.");
  const neutral={};
  for(const name of supported) {
    const sample=frames.filter(frame=>frame.time<neutralSeconds&&Number.isFinite(frame.processed?.[name]))
      .map(frame=>frame.processed[name]);
    if (sample.length) neutral[name]=percentile(sample,.5);
  }
  for(const frame of frames) if(frame.processed) for(const [name,value] of Object.entries(frame.processed)) {
    const base=neutral[name]??0;
    frame.processed[name]=Math.max(0,Math.min(1,(value-base)/Math.max(.01,1-base)));
  }
  return {frames,supported,missing:names.filter(name=>!supported.includes(name)),unknown:[...unknown],neutral,mirrored};
}

function parseCSV(body,fps) {
  const [header,...lines]=body.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
  const columns=header.split(",").map(value=>value.trim().replace(/^"|"$/g,""));
  const timeColumn=columns.findIndex(name=>/^(time|timestamp|time_s|seconds)$/i.test(name));
  const fpsColumn=columns.findIndex(name=>/^fps$/i.test(name));
  const timecodeColumn=columns.findIndex(name=>/^timecode$/i.test(name));
  const channels=columns.map((name,index)=>[name,index]).filter(([name])=>canonical.has(name.toLowerCase()));
  const rotationColumns=columns.map((name,index)=>[name,index])
    .filter(([name])=>/^(head|leftEye|rightEye)(yaw|pitch|roll)$/i.test(name));
  const rows=lines.filter(line=>line.trim()).map(line=>line.split(","));
  if (timecodeColumn>=0 && fpsColumn<0 && rows.length>1) {
    // Some supplied takes put milliseconds after the frame number. Only use
    // that suffix when it advances consistently at a standard sample rate.
    const codes=rows.map(row=>(row[timecodeColumn]??"").trim().replace(/^"|"$/g,""));
    if (codes.every(code=>/^\d{2}:\d{2}:\d{2}:\d{2}\.\d{3}$/.test(code))) {
      const ticks=codes.map(code=>{
        const [hours,minutes,seconds,,milliseconds]=code.split(/[:.]/).map(Number);
        return hours*3600+minutes*60+seconds+milliseconds/1000;
      });
      const matchingRate=[24,25,30,48,50,60,120].find(rate=>ticks.every((tick,i)=>
        Math.abs(tick-ticks[0]-i/rate)<.0011));
      if (matchingRate) fps=matchingRate;
    }
  }
  const start=timeColumn<0?0:+rows[0]?.[timeColumn];
  return rows.map((row,index)=>({
    time:timeColumn<0?index/(fpsColumn<0?fps:+row[fpsColumn]):+row[timeColumn]-start,
    coefficients:Object.fromEntries(channels.filter(([,column])=>row[column]?.trim()).map(([name,column])=>[name,Number(row[column])])),
    timecode:timecodeColumn<0?null:row[timecodeColumn],
    rotations:Object.fromEntries(rotationColumns.filter(([,column])=>row[column]?.trim()!=="" && Number.isFinite(Number(row[column])))
      .map(([name,column])=>[name,Number(row[column])])),
    tracking:"imported"
  }));
}

async function getWorker() {
  if (worker) return worker;
  const {FilesetResolver,FaceLandmarker}=await import("./vendor/vision_bundle.mjs");
  const files=await FilesetResolver.forVisionTasks(new URL("./vendor/wasm/",import.meta.url).href);
  worker=await FaceLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:new URL("./vendor/face_landmarker.task",import.meta.url).href,delegate:"CPU"},
    runningMode:"VIDEO",numFaces:1,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true
  });
  return worker;
}

function seek(seconds) {
  if (Math.abs(video.currentTime-seconds)<.0001 && video.readyState>=2) return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const listeners=new AbortController();
    video.addEventListener("seeked",()=>{
      listeners.abort();
      resolve();
    },{signal:listeners.signal});
    video.addEventListener("error",()=>{
      listeners.abort();
      reject(Error("The source video could not be read."));
    },{signal:listeners.signal});
    video.currentTime=seconds;
  });
}

async function track() {
  if (!Number.isFinite(video.duration)||video.duration<=0) throw Error("Load a video before tracking.");
  pausePlayback();
  if (worker) {worker.close();worker=null;}
  const tracker=await getWorker();
  const fps=Math.max(10,Math.min(60,Number($("fps").value)));
  const frames=[];
  const count=Math.ceil(video.duration*fps);
  for(let index=0;index<count;index++) {
    const time=index/fps;
    await seek(Math.min(time,video.duration-.001));
    const result=tracker.detectForVideo(video,time*1000);
    const landmarks=result.faceLandmarks?.[0];
    const categories=result.faceBlendshapes?.[0]?.categories;
    const matrix=result.facialTransformationMatrixes?.[0]?.data;
    frames.push({time,tracking:landmarks?"tracked":"missing",landmarks:landmarks?.map(({x,y,z})=>[x,y,z])??null,
      coefficients:categories?Object.fromEntries(categories.map(item=>[item.categoryName,item.score])):null,
      headMatrix:matrix?Array.from(matrix):null});
    if(index%8===0) say("Tracking frame "+(index+1)+" / "+count);
  }
  setClip({version:1,source:file?.name??"CREMA-D · 1001_DFA_HAP_XX",fps,
    license:file?"User-supplied. Record redistribution rights with the source.":"CREMA-D ODbL 1.0 and Database Contents License 1.0",
    ...normalize(frames,+$("neutral").value,$("mirrored").checked)});
  say("Tracked "+frames.filter(frame=>frame.tracking==="tracked").length+" of "+frames.length+" frames.");
  return clip;
}

function setClip(data) {
  clip=data;timeline.max=data.frames.length-1;timeline.value=0;
  $("save").disabled=false;
  const options=data.supported.map(name=>{const o=document.createElement("option");o.value=name;o.textContent=name;return o;});
  $("channel").replaceChildren(...options);
  if (data.supported.includes("mouthSmileLeft")) $("channel").value="mouthSmileLeft";
  window.faceCapture=data;
  $("targetNote").textContent=data===sourceStudy?.capture ? sourceStudy.targetNote :
    "Draft preview from the current coefficients. The editable rig bake evaluates the jaw and head together.";
  draw(0);
}

function draw(index) {
  if(!clip)return;
  const frame=clip.frames[index];
  $("time").textContent=frame.time.toFixed(3)+" s";
  if (video.readyState>=2 && !playing) video.currentTime=Math.min(frame.time, video.duration-.001);
  const over=$("landmark"),ctx=over.getContext("2d");
  over.width=video.videoWidth||480;over.height=video.videoHeight||360;
  ctx.clearRect(0,0,over.width,over.height);
  if ($("landmarks").checked && frame.landmarks) {
    ctx.fillStyle="#74efd0";
    for (const [x,y] of frame.landmarks) {ctx.beginPath();ctx.arc(x*over.width,y*over.height,1.2,0,Math.PI*2);ctx.fill();}
  }
  drawGraph(index);
  const measurements=[["Samples",clip.frames.length],["Channels present",clip.supported.length],
    ["Missing canonical channels",clip.missing.join(", ")||"None"],["Frame tracking",frame.tracking],
    ["Head transform",frame.processedHeadMatrix?"Available":"Unavailable"]];
  $("quality").replaceChildren(...measurements.flatMap(([name,value])=>{
    const term=document.createElement("dt"), detail=document.createElement("dd");term.textContent=name;detail.textContent=value;
    return [term,detail];
  }));
  renderFaces(index);
}

function typed(encoded,Type) {
  return new Type(Uint8Array.from(atob(encoded),char=>char.charCodeAt(0)).buffer);
}

async function loadMesh(path) {
  const response=await fetch(path);
  if(!response.ok)throw Error("A facial mesh could not be loaded.");
  const asset=await response.json();
  asset.positions=typed(asset.positions,Int16Array);
  asset.indices=typed(asset.indices,Uint32Array);
  asset.uv=typed(asset.uv,Float32Array);
  return asset;
}

function renderFace(id,mesh,frame,blendFrames) {
  if(!mesh)return;
  const canvas=$(id),ctx=canvas.getContext("2d");
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const angle=+$("angle").value*Math.PI/180;
  const from=[Math.sin(angle),-Math.cos(angle),0],right=[Math.cos(angle),Math.sin(angle),0],up=[0,0,1];
  const scale=canvas.height/0.47;
  window.MotionMeshView.draw(canvas,ctx,mesh,frame,{
    centre:mesh.focus,delta:[0,0,0],right,up,from,scale,blendFrames,
    light:+$("light").value,cameraDistance:.8,perspective:$("projection").value==="perspective",
    wireframe:$("inspect").value==="wire"
  },()=>renderFaces(+timeline.value));
  if($("inspect").value!=="pivots")return;
  ctx.fillStyle="#b94d57";ctx.font="14px system-ui";
  for(const [label,point] of Object.entries(mesh.report?.pivotCoordinatesM??{})) {
    const p=point.map((n,i)=>n-mesh.focus[i]);
    const x=canvas.width*.5+(p[0]*right[0]+p[1]*right[1])*scale,y=canvas.height*.52-p[2]*scale;
    ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();ctx.fillText(label,x+7,y-6);
  }
}

function renderFaces(index) {
  if(faceMesh) {
    const mode=$("expression").value;
    let frame=Math.min(index,faceMesh.sampleCount-1), blend=null;
    if(mode==="individual") {
      frame=faceMesh.sampleCount;
      blend=[...shapeInputs.values()].map((slider,i)=>[frame+i+1,+slider.value]).filter(([,weight])=>weight>0);
    } else if(mode==="capture" && clip && clip!==sourceStudy?.capture) {
      frame=faceMesh.sampleCount;
      const channels=clip.frames[index]?.processed;
      blend=faceMesh.channels.flatMap((name,i)=>channels?.[name]>0?[[frame+i+1,channels[name]]]:[]);
    } else if(mode!=="capture") {
      frame=faceMesh.sampleCount+1+faceMesh.channels.length+Number(mode);
    }
    renderFace("target",faceMesh,frame,blend);
  }
  if(legacyMesh) {
    const progress=index/Math.max(1,clip.frames.length-1);
    renderFace("legacy",legacyMesh,Math.round(progress*(legacyMesh.sampleCount-1)),null);
  }
}

function shapeControls() {
  for(const [index,label] of faceMesh.combinations.entries()) {
    const option=document.createElement("option");
    option.value=index;option.textContent=label;$("expression").append(option);
  }
  for(const name of faceMesh.channels) {
    const label=document.createElement("label"), slider=document.createElement("input");
    label.textContent=name;slider.type="range";slider.min=0;slider.max=1;slider.step=.01;slider.value=0;
    slider.oninput=()=>{$("expression").value="individual";renderFaces(+timeline.value);};
    label.append(slider);$("shapes").append(label);shapeInputs.set(name,slider);
  }
}

function drawGraph(index) {
  const canvas=$("graph"),ctx=canvas.getContext("2d"),name=$("channel").value;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  for (const [colour,kind] of [["#929d96","coefficients"],["#227458","processed"]]) {
    ctx.strokeStyle=colour;ctx.lineWidth=2;ctx.beginPath();let drawing=false;
    clip.frames.forEach((frame,frameIndex)=>{
      const coefficients=frame[kind], value=coefficients && Object.entries(coefficients)
        .find(([field])=>field.toLowerCase()===name.toLowerCase())?.[1];
      if (!Number.isFinite(value)) {drawing=false;return;}
      const x=14+frameIndex/Math.max(1,clip.frames.length-1)*(canvas.width-28),y=10+(1-value)*(canvas.height-25);
      if(drawing)ctx.lineTo(x,y);else {ctx.moveTo(x,y);drawing=true;}
    });
    ctx.stroke();
  }
  const x=14+index/Math.max(1,clip.frames.length-1)*(canvas.width-28);
  ctx.strokeStyle="#374a40";ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();
}

function useVideo(url) {
  pausePlayback();
  clip=null;
  $("save").disabled=true;
  if(localURL)URL.revokeObjectURL(localURL);
  localURL=url.startsWith("blob:")?url:null;
  video.srcObject=null;
  if (url) video.src=url;
  else video.removeAttribute("src");
  video.load();
}

$("sample").onclick=()=>{
  readingFile=file=null;
  useVideo("source-crema.mp4");
  if(sourceStudy?.capture) setClip(sourceStudy.capture);
  say("CREMA-D sample loaded. Track video to process it again.");
};
$("capture").onclick=async()=>{
  readingFile=null;
  const controls=["file","sample","camera","capture","play","back","next","timeline","landmarks"].map($);
  controls.forEach(control=>control.disabled=true);
  try{await track();}catch(error){say(error.message);}finally{controls.forEach(control=>control.disabled=false);}
};
$("save").onclick=()=>{
  if (!clip) return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(clip)],{type:"application/json"}));
  const link=document.createElement("a");link.href=url;link.download="poly-nation-face-performance.json";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$("file").onchange=async event=>{
  const selected=readingFile=event.target.files[0];
  if(!selected)return;
  if (selected.type.startsWith("video/")){
    file=selected;
    useVideo(URL.createObjectURL(selected));
    return;
  }
  try{
    const text=await selected.text();
    if (readingFile!==selected) return;
    const parsed=/\.csv$/i.test(selected.name)?null:JSON.parse(text);
    const fps=+$("fps").value;
    const raw=parsed?.frames??parseCSV(text,fps);
    const normalized=normalize(raw,+$("neutral").value,$("mirrored").checked);
    const seconds=normalized.frames.at(-1).time-normalized.frames[0].time;
    file=selected;
    useVideo("");
    $("expression").value="capture";
    setClip({...parsed,version:1,source:parsed?.source??selected.name,fps:seconds>0?(normalized.frames.length-1)/seconds:fps,...normalized});
    say("Imported "+raw.length+" frames.");
  }catch(error){if(readingFile===selected) say(error.message);}
};
$("camera").onclick=async()=>{
  const camera=$("camera"), sources=["file","sample","capture"].map($);
  camera.disabled=true;
  if(recording?.state==="recording"){recording.stop();return;}
  readingFile=null;
  sources.forEach(control=>control.disabled=true);
  let stream;
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    useVideo("");
    video.srcObject=stream;await video.play();
    chunks=[];
    recording=new MediaRecorder(stream);
    recording.ondataavailable=event=>chunks.push(event.data);
    recording.onstop=()=>{
      stream.getTracks().forEach(streamTrack=>streamTrack.stop());
      file=new File(chunks,"webcam.webm",{type:recording.mimeType||"video/webm"});
      useVideo(URL.createObjectURL(file));
      camera.textContent="Record webcam";
      camera.disabled=false;
      sources.forEach(control=>control.disabled=false);
    };
    recording.start();
    camera.textContent="Stop recording";
    camera.disabled=false;
  }catch(error){
    stream?.getTracks().forEach(track=>track.stop());
    video.srcObject=null;
    camera.disabled=false;
    sources.forEach(control=>control.disabled=false);
    say(error.message);
  }
};

function pausePlayback() {
  playing=false;
  cancelAnimationFrame(playbackFrame);
  playbackFrame=0;
  video.pause();
  $("play").textContent="Play";
}

function frameStep(amount) {
  pausePlayback();
  timeline.value=Math.max(0,Math.min(+timeline.max,+timeline.value+amount));draw(+timeline.value);
}
$("back").onclick=()=>frameStep(-1);$("next").onclick=()=>frameStep(1);
timeline.oninput=()=>frameStep(0);$("landmarks").onchange=()=>draw(+timeline.value);
$("channel").onchange=()=>drawGraph(+timeline.value);
$("play").onclick=()=>{
  if(!clip)return;
  if(playing){pausePlayback();return;}
  playing=true;
  $("play").textContent="Pause";
  playbackTime=clip.frames[+timeline.value].time;
  if (playbackTime>=clip.frames.at(-1).time){
    playbackTime=0;
    timeline.value=0;
    draw(0);
  }
  playbackRate=+$("speed").value;
  animationStart=performance.now();
  if (video.readyState>=2){video.currentTime=playbackTime;video.playbackRate=playbackRate;video.play().catch(()=>{});}
  playbackFrame=requestAnimationFrame(advance);
};
$("speed").onchange=()=>{
  const now=performance.now();
  if(playing) {
    playbackTime+=(now-animationStart)/1000*playbackRate;
    animationStart=now;
  }
  playbackRate=+$("speed").value;
  video.playbackRate=playbackRate;
};
function advance(now) {
  if(!playing)return;
  const time=!video.paused || video.ended ? video.currentTime :
    playbackTime+(now-animationStart)/1000*playbackRate;
  const previous=+timeline.value;
  let index=previous;
  while(index+1<clip.frames.length && clip.frames[index+1].time<=time)index++;
  if(index!==previous){
    timeline.value=index;
    draw(index);
  }
  if(index+1===clip.frames.length || video.ended) pausePlayback();
  else playbackFrame=requestAnimationFrame(advance);
}
video.addEventListener("ended",()=>{
  if(!playing)return;
  cancelAnimationFrame(playbackFrame);
  advance(performance.now());
});

for(const name of ["angle","projection","light","inspect","expression"]) $(name).oninput=()=>renderFaces(+timeline.value);
$("resetShapes").onclick=()=>{
  for(const slider of shapeInputs.values())slider.value=0;
  $("expression").value="individual";renderFaces(+timeline.value);
};
fetch("study.json").then(response=>response.ok?response.json():null).then(async data=>{
  if (!data) return;
  sourceStudy=data;
  if(!file && !$("camera").disabled && !$("capture").disabled && !video.srcObject && !clip) video.src=sourceStudy.sourceVideo;
  const results=await Promise.all([loadMesh(sourceStudy.faceMesh),loadMesh(sourceStudy.previousMesh)]);
  faceMesh=results[0];legacyMesh=results[1];
  shapeControls();
  $("targetNote").textContent=sourceStudy.targetNote??"";
  $("legacyNote").textContent=sourceStudy.previousNote??"";
  if(!file && !$("camera").disabled && !$("capture").disabled && !video.srcObject && !clip) setClip(sourceStudy.capture);
  else if(clip) draw(+timeline.value);
}).catch(error=>say(error.message));
