"use strict";

const meshPrograms = new WeakMap();

function compileSurface(canvas,redraw) {
  const view=document.createElement("canvas");
  view.width=canvas.width;view.height=canvas.height;
  const gl=view.getContext("webgl2",{alpha:true,antialias:true,preserveDrawingBuffer:true});
  if (!gl) return null;
  function compile(type,source) {
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const vertex=compile(gl.VERTEX_SHADER,`#version 300 es
in vec3 position;
in vec3 normal;
in vec2 texcoord;
uniform vec3 translation, right, up, forward;
uniform vec2 scale;
uniform bool perspective;
uniform float cameraDistance;
out vec2 uv;
out vec3 surfaceNormal;
void main() {
  vec3 at=position+translation;
  float z=dot(at,forward);
  float w=perspective?clamp((cameraDistance-z)/cameraDistance,0.10,2.5):1.0;
  gl_Position=vec4(dot(at,right)*scale.x,dot(at,up)*scale.y-.04*w,-z*.10,w);
  surfaceNormal=normal;
  uv=texcoord;
}`);
  const fragment=compile(gl.FRAGMENT_SHADER,`#version 300 es
precision highp float;
uniform sampler2D atlas;
uniform float exposure;
uniform bool wireframe;
in vec2 uv;
in vec3 surfaceNormal;
out vec4 pixel;
void main() {
  if (wireframe) { pixel=vec4(.16,.35,.28,1.); return; }
  vec4 sampled=texture(atlas,uv);
  if (sampled.a<0.44) discard;
  float light=.68+.30*abs(dot(normalize(surfaceNormal),normalize(vec3(-.35,-.42,.83))));
  pixel=vec4(sampled.rgb*light*exposure,1.0);
}`);
  const program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const positions=gl.createBuffer(), normals=gl.createBuffer(), texcoords=gl.createBuffer(), indices=gl.createBuffer(), wireIndices=gl.createBuffer(), texture=gl.createTexture();
  let mesh=null, frameData=null, normalData=null, sharedNormals=null, normalSlots=null, ready=false;
  const location = name=>gl.getUniformLocation(program,name);
  const locations=Object.fromEntries(["translation","right","up","forward","scale","perspective","cameraDistance","exposure","wireframe"].map(name=>[name,location(name)]));
  const positionId=gl.getAttribLocation(program,"position"), normalId=gl.getAttribLocation(program,"normal"), uvId=gl.getAttribLocation(program,"texcoord");
  gl.enableVertexAttribArray(positionId);gl.enableVertexAttribArray(normalId);gl.enableVertexAttribArray(uvId);
  gl.enable(gl.DEPTH_TEST);
  function bind(asset) {
    mesh=asset;ready=false;frameData=new Float32Array(asset.vertices*3);
    normalData=new Float32Array(frameData.length);
    const points=new Map();
    normalSlots=new Uint32Array(asset.vertices);
    for(let vertex=0;vertex<asset.vertices;vertex++) {
      const i=vertex*3, key=asset.positions.slice(i,i+3).join("/");
      if(!points.has(key))points.set(key,points.size*3);
      normalSlots[vertex]=points.get(key);
    }
    sharedNormals=new Float32Array(points.size*3);
    gl.bindBuffer(gl.ARRAY_BUFFER,texcoords);gl.bufferData(gl.ARRAY_BUFFER,asset.uv,gl.STATIC_DRAW);
    gl.vertexAttribPointer(uvId,2,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,asset.indices,gl.STATIC_DRAW);
    const lines=new Uint32Array(asset.indices.length*2);
    for(let i=0;i<asset.indices.length;i+=3) {
      const [a,b,c]=asset.indices.subarray(i,i+3);
      lines.set([a,b,b,c,c,a],i*2);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,wireIndices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,lines,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,positions);gl.bufferData(gl.ARRAY_BUFFER,frameData.byteLength,gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(positionId,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,normals);gl.bufferData(gl.ARRAY_BUFFER,normalData.byteLength,gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(normalId,3,gl.FLOAT,false,0,0);
    const image=new Image();
    image.onload=()=>{
      if(mesh!==asset)return;
      gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);ready=true;redraw();
    };
    image.src=asset.atlas;
  }
  function smoothNormals() {
    sharedNormals.fill(0);
    for(let i=0;i<mesh.indices.length;i+=3) {
      const a=mesh.indices[i]*3,b=mesh.indices[i+1]*3,c=mesh.indices[i+2]*3,p=frameData;
      const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
      const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
      for(let k=i;k<i+3;k++) {
        const s=normalSlots[mesh.indices[k]];
        sharedNormals[s]+=x;sharedNormals[s+1]+=y;sharedNormals[s+2]+=z;
      }
    }
    for(let v=0;v<mesh.vertices;v++) {
      const s=normalSlots[v];normalData[v*3]=sharedNormals[s];normalData[v*3+1]=sharedNormals[s+1];normalData[v*3+2]=sharedNormals[s+2];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,normals);gl.bufferSubData(gl.ARRAY_BUFFER,0,normalData);
  }
  return {render(ctx,asset,pose,vp) {
    if(mesh!==asset)bind(asset);
    if(!ready)return;
    const offset=pose*frameData.length;
    for(let i=0;i<frameData.length;i++)frameData[i]=mesh.positions[offset+i]*asset.quantum;
    if (vp.blendFrames) {
      for (const [pose,weight] of vp.blendFrames) {
        const sample=pose*frameData.length;
        for(let i=0;i<frameData.length;i++)frameData[i]+=(mesh.positions[sample+i]-mesh.positions[offset+i])*asset.quantum*weight;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,positions);gl.bufferSubData(gl.ARRAY_BUFFER,0,frameData);
    smoothNormals();
    gl.uniform3fv(locations.translation,vp.delta.map((n,i)=>n-vp.centre[i]));
    gl.uniform3fv(locations.right,vp.right);gl.uniform3fv(locations.up,vp.up);
    gl.uniform3fv(locations.forward,vp.from);gl.uniform2f(locations.scale,2*vp.scale/canvas.width,2*vp.scale/canvas.height);
    gl.uniform1i(locations.perspective,!!vp.perspective);
    gl.uniform1f(locations.cameraDistance,vp.cameraDistance??4.9);
    gl.uniform1f(locations.exposure,vp.light??1.0);
    gl.uniform1i(locations.wireframe,!!vp.wireframe);
    gl.viewport(0,0,view.width,view.height);gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,vp.wireframe?wireIndices:indices);
    gl.drawElements(vp.wireframe?gl.LINES:gl.TRIANGLES,asset.indices.length*(vp.wireframe?2:1),gl.UNSIGNED_INT,0);
    ctx.drawImage(view,0,0);
  }};
}

function meshDraw(canvas,ctx,asset,pose,vp,redraw) {
  if(!meshPrograms.has(canvas))meshPrograms.set(canvas,compileSurface(canvas,redraw));
  meshPrograms.get(canvas)?.render(ctx,asset,pose,vp);
}

window.MotionMeshView = {draw:meshDraw};
