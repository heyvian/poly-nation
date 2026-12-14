'use strict';

function drawingOrbitMesh(geometry, planes, settings) {
  const mesh = meshBuilder(), triangle = [null, null, null], clips = planes.map(({normal,offset,flip,retainDocks}) => {
    const sign = flip ? -1 : 1;
    return {x:normal[0]*sign,y:normal[1]*sign,z:normal[2]*sign,level:offset*sign,retainDocks};
  }), dockClips = clips.filter(plane => !plane.retainDocks);
  mesh.mark('Drawing orbit');
  mesh.extent = mesh.H = 1;
  for (const [x,y,z] of geometry.points) {
    mesh.extent = Math.max(mesh.extent,Math.abs(x),Math.abs(z));
    mesh.H = Math.max(mesh.H,Math.abs(y));
  }
  const details = settings.drawingDetails, pens = details.pens;
  for (const face of geometry.faces) {
    const detail = face.drawingDetail, pen = pens[detail?.role];
    if (face.glazing && settings.glazing || details.entourage === false && detail?.entourage ||
        details.fitOut === false && detail?.fitOut || details.finishes === false && face.texture ||
        pen?.fillOpacity === 0 && pen.lineOpacity === 0 || detail?.graffiti && details.graffitiOpacity === 0 ||
        detail?.role !== 'context' && settings.buildingFillOpacity === 0 && settings.buildingLineOpacity === 0) continue;
    const polygon = trimDrawingFace(readDrawingTriangle(face,geometry.points,triangle),face.component === 'docks' ? dockClips : clips);
    for (let i = 1; i+1 < polygon.length; i++) mesh.tri(polygon[0],polygon[i],polygon[i+1],face.color);
  }
  mesh.solid = new Float32Array(mesh.solid);
  return mesh;
}

function drawingOrbitSurface(vertices, point, basis) {
  // Intersect the orthographic cursor ray with the visible preview triangles.
  const back = basis.back;
  let nearest = -Infinity;
  for (let i = 0; i < vertices.length; i += 30) {
    const x = vertices[i], y = vertices[i+1], z = vertices[i+2],
      nx = vertices[i+3], ny = vertices[i+4], nz = vertices[i+5],
      divisor = nx*back[0]+ny*back[1]+nz*back[2];
    if (Math.abs(divisor) < 1e-8) continue;
    const distance = (nx*(x-point[0])+ny*(y-point[1])+nz*(z-point[2])) / divisor;
    if (distance <= nearest) continue;
    const hit = point.map((value,axis) => value+back[axis]*distance);
    const outside = (a,b) => {
      const dx = vertices[b]-vertices[a], dy = vertices[b+1]-vertices[a+1], dz = vertices[b+2]-vertices[a+2],
        px = hit[0]-vertices[a], py = hit[1]-vertices[a+1], pz = hit[2]-vertices[a+2];
      return nx*(dy*pz-dz*py)+ny*(dz*px-dx*pz)+nz*(dx*py-dy*px) < -1e-6;
    };
    if (!outside(i,i+10) && !outside(i+10,i+20) && !outside(i+20,i)) nearest = distance;
  }
  return Number.isFinite(nearest) ? point.map((value,axis) => value+back[axis]*nearest) : null;
}

function createDrawingOrbit(canvas, mesh, camera, target, half, paper) {
  const gl = canvas.getContext('webgl',{antialias:true,alpha:false}), gpu = createWebGLRenderer(gl),
    software = !gpu && canvas.getContext('2d');
  if (!gpu && !software) return null;
  if (gpu) {
    gl.clearColor(...rgb(paper),1);
    uploadWebGLMesh(gl,gpu,mesh);
  }
  let focus = target, grab = null, frame = 0;
  function paint() {
    frame = 0;
    const aspect = canvas.clientWidth/Math.max(1,canvas.clientHeight),
      view = {...camera,pan:0,zoom:half/baseViewHalf(mesh,camera,aspect)};
    mesh.orbitPivot = target;
    if (gpu) paintWebGL(canvas,gl,gpu,view);
    else paintSoftware(mesh,{canvas,ctx:software},view,canvas,1);
  }
  function redraw() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function pan(x,y) {
    const {right,up} = orbitBasis(camera),
      offset = right.map((axis,i) => x*axis+y*up[i]);
    target = target.map((value,i) => value+offset[i]);
    focus = focus.map((value,i) => value+offset[i]);
  }
  canvas.onpointerdown = event => {
    if (grab || ![0,1,2].includes(event.button)) return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(event.pointerId);
    canvas.dataset.dragging = 'true';
    grab = {id:event.pointerId,x:event.clientX,y:event.clientY,pan:event.shiftKey || event.button !== 0};
  };
  canvas.onpointermove = event => {
    if (grab?.id !== event.pointerId) return;
    const dx = event.clientX-grab.x, dy = event.clientY-grab.y;
    if (grab.pan || event.shiftKey) {
      const unit = 2*half/Math.max(1,canvas.clientHeight);
      pan(-dx*unit,dy*unit);
    } else {
      const previous = orbitBasis(camera), relative = sub(target,focus),
        across = dot(relative,previous.right), height = dot(relative,previous.up), depth = dot(relative,previous.back);
      camera.az = mod(camera.az-dx*.008,TAU);
      camera.el = clamp(camera.el+dy*.008,-Math.PI/2,Math.PI/2);
      const {right,up,back} = orbitBasis(camera);
      target = focus.map((value,i) => value+across*right[i]+height*up[i]+depth*back[i]);
    }
    grab.x = event.clientX;
    grab.y = event.clientY;
    redraw();
  };
  canvas.onlostpointercapture = () => {
    grab = null;
    delete canvas.dataset.dragging;
  };
  canvas.oncontextmenu = event => event.preventDefault();
  const cursor = event => {
    const rect = canvas.getBoundingClientRect(), unit = 2*half/rect.height;
    return [(event.clientX-rect.left-rect.width/2)*unit,(rect.top+rect.height/2-event.clientY)*unit];
  };
  const zoom = event => {
    event.preventDefault();
    const previous = half, [x,y] = cursor(event), change = event.deltaY*({1:16,2:canvas.clientHeight}[event.deltaMode] ?? 1);
    half = clamp(half*Math.exp(clamp(change,-180,180)*.002),.5,3500);
    const shift = 1-half/previous;
    pan(x*shift,y*shift);
    redraw();
  };
  canvas.addEventListener('wheel',zoom,{passive:false});
  canvas.ondblclick = event => {
    const basis = orbitBasis(camera), [x,y] = cursor(event),
      point = target.map((value,i) => value+x*basis.right[i]+y*basis.up[i]);
    focus = drawingOrbitSurface(mesh.solid,point,basis) ?? point;
  };
  redraw();
  return {
    redraw,
    snapshot: () => ({camera,target,half}),
    close() {
      cancelAnimationFrame(frame);
      for (const type of ['pointerdown','pointermove','lostpointercapture','contextmenu','dblclick']) canvas['on'+type] = null;
      canvas.removeEventListener('wheel',zoom);
      delete canvas.dataset.dragging;
      releaseModelRenderer(canvas,gl,gpu,software && {canvas,ctx:software});
    }
  };
}
