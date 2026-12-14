'use strict';

// Match the moving groups emitted by the gantry and attraction builders. Their
// fixed runways, masts, docks and other supports stay in the cached backdrop.
function drawingPosePart(layer) {
  if (/^Crane_(Traveling_Gantry|Gantry_Photovoltaics|Cantilever_Restraints|Hoist(?:_Rails|_Lines)?|Lifting_Jaws|Caterpillar_(Pusher|Bogies|Linkages|Cars)|Public_Ride_Cabin(?:_Bearings)?|Moat_Barrier_\d+_-?1|Drawbridge_\d+)$/.test(layer))
    return 'gantry';
  if (layer === 'Swing_Crown_and_Seats') return 'tower';
  if (layer === 'Site_Attraction_Coaster_Cars') return 'coaster';
  if (layer === 'Site_Attraction_Canal_Swing_Boat') return 'ocean';
  if (/^Site_Attraction_River_Wheel_(Rotor|Boarding_Step)$/.test(layer)) return 'wheel';
  return '';
}

function drawingPoseMesh(part, source, bearing, poses) {
  const mesh = meshBuilder(), { model, stage, paint, site } = source;
  if (part === 'tower') {
    mesh.mark('Swing_Crown_and_Seats');
    buildSwing(mesh, model.feature.ride, swingPoseAtHeight(model.feature.ride,poses.tower));
  } else if (part === 'gantry') {
    const crane = model.crane, angle = bearing * Math.PI / 180;
    if (crane.runway === 'moat') drawCraneMoat(mesh,model,crane,paint,angle,false);
    drawCraneGantry(mesh,crane,{angle,stage},paint);
  } else if (site?.features) {
    const { features, terrain, winter, wheelOBJ } = site,
      selected = { wheel:part === 'wheel' ? features.wheel : null,
        coasters:part === 'coaster' ? features.coasters : [], swings:part === 'ocean' ? features.swings : [],
        docks:[], bumpers:[] };
    drawSiteAttractions(mesh,selected,terrain,0,true,wheelOBJ,winter,false,poses,true);
    placeMotionVertices(mesh.solid,0,mesh.solid.length,{...site,angle:0},true);
    placeMotionVertices(mesh.glass,0,mesh.glass.length,{...site,angle:0},true);
    return mesh;
  }
  if (site?.angle) for (const kind of ['solid','glass'])
    placeMotionVertices(mesh[kind],0,mesh[kind].length,{angle:site.angle,position:[0,0],foundation:0});
  return mesh;
}

function createDrawingPosePreview(canvas, geometry, frame, planes, settings, source) {
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) return null;
  const {basis, originX, originY, margin, scale, optics, drawingHeight} = frame,
    drawingWidth = frame.width - margin*2,
    resolution = Math.min(1,960/Math.max(drawingWidth,drawingHeight)),
    width = Math.max(1,Math.round(drawingWidth*resolution)), height = Math.max(1,Math.round(drawingHeight*resolution)),
    depth = new Float32Array(width*height).fill(-Infinity), image = ctx.createImageData(width,height),
    clips = planes.map(({normal,offset,flip,retainDocks}) => {
      const sign = flip ? -1 : 1;
      return {x:normal[0]*sign,y:normal[1]*sign,z:normal[2]*sign,level:offset*sign,retainDocks};
    }), dockClips = clips.filter(plane => !plane.retainDocks),
    sun = unit([-0.4,1,0.65]), paper = rgb(settings.pens.paper),
    details = settings.drawingDetails, pens = details.pens,
    paperColor = new Uint8ClampedArray([...paper.map(channel => channel*255),255]),
    background = new Uint32Array(image.data.buffer);
  background.fill(new Uint32Array(paperColor.buffer)[0]);
  canvas.width = width;
  canvas.height = height;

  function project(point) {
    const sheet = [originX+dot(point,basis.right)*scale,originY-dot(point,basis.up)*scale,dot(point,basis.back)],
      [x,y,z] = optics ? optics.project(sheet) : sheet;
    return [(x-margin)*width/drawingWidth,(y-margin)*height/drawingHeight,z];
  }
  function visible(detail, texture, glazing) {
    const pen = pens[detail?.role];
    return !(glazing && settings.glazing || detail?.graffiti && details.graffitiOpacity === 0 ||
      detail?.fitOut && details.fitOut === false || detail?.entourage && details.entourage === false ||
      texture && details.finishes === false || detail?.buriedService && planes.some(plane => plane.normal[1] === 0) ||
      pen?.lineOpacity === 0 && pen.fillOpacity === 0 ||
      detail?.role !== 'context' && settings.buildingLineOpacity === 0 && settings.buildingFillOpacity === 0);
  }
  function shade(normal, color, detail) {
    const pen = pens[detail?.role], opacity = detail?.role === 'context'
      ? Math.max(pen.lineOpacity,pen.fillOpacity) : Math.max(settings.buildingLineOpacity,settings.buildingFillOpacity);
    const rgb = drawingFaceColor({normal,color},sun,0);
    return rgb.map((channel,i) => channel*opacity/100+paperColor[i]*(1-opacity/100));
  }
  function raster(targetDepth, targetImage, points, projected, normal, color, detail, component, bounds) {
    const active = component === 'docks' ? dockClips : clips,
      clipped = active.length ? trimDrawingFace(points,active) : points;
    if (clipped.length < 3) return;
    const polygon = clipped === points && projected ? projected : clipped.map(project);
    if (bounds) for (const [x,y] of polygon) {
      bounds[0] = Math.min(bounds[0],x);
      bounds[1] = Math.min(bounds[1],y);
      bounds[2] = Math.max(bounds[2],x);
      bounds[3] = Math.max(bounds[3],y);
    }
    rasterDrawingPolygon(targetDepth,width,height,polygon,targetImage,shade(normal,color,detail));
  }
  const triangle = [null,null,null], projectedTriangle = [null,null,null], projected = geometry.points.map(project),
    parts = new Set(geometry.poseFaces.values());
  for (const face of geometry.faces) {
    if (geometry.poseFaces.has(face) || !visible(face.drawingDetail,face.texture || face.surfaceFinish,face.glazing)) continue;
    raster(depth,image.data,readDrawingTriangle(face,geometry.points,triangle),readDrawingTriangle(face,projected,projectedTriangle),
      face.normal,face.color,face.drawingDetail,face.component);
  }

  const canvasDepth = new Float32Array(depth.length), canvasImage = ctx.createImageData(width,height),
    canvasPixels = new Uint32Array(canvasImage.data.buffer),
    cache = new Map(), changed = new Set(parts);
  let request = 0, lastBearing, lastPoses;
  function rasterRide(part) {
    const mesh = drawingPoseMesh(part,source,lastBearing,lastPoses),
      layer = cache.get(part) ?? {depth:new Float32Array(depth.length),pixels:new Uint32Array(depth.length)},
      bounds = [Infinity,Infinity,-Infinity,-Infinity];
    layer.depth.fill(-Infinity);
    const bytes = new Uint8ClampedArray(layer.pixels.buffer);
    for (const [i,group] of mesh.groups.entries()) {
      if (drawingPosePart(group.layer) !== part) continue;
      const detail = drawingGroupDetail(group), component = drawingComponent(group.layer), next = mesh.groups[i+1];
      for (const kind of ['solid','glass']) {
        if (!visible(detail,false,kind === 'glass')) continue;
        const vertices = mesh[kind], end = next?.[kind] ?? vertices.length;
        for (let j=group[kind]; j<end; j+=30)
          raster(layer.depth,bytes,[vertices.slice(j,j+3),vertices.slice(j+10,j+13),vertices.slice(j+20,j+23)],
            null,vertices.slice(j+3,j+6),vertices.slice(j+6,j+9),detail,component,bounds);
      }
    }
    layer.bounds = [Math.max(0,Math.floor(bounds[0])),Math.max(0,Math.floor(bounds[1])),
      Math.min(width,Math.ceil(bounds[2])),Math.min(height,Math.ceil(bounds[3]))];
    cache.set(part,layer);
  }
  function paint() {
    request = 0;
    for (const part of changed) rasterRide(part);
    changed.clear();
    canvasDepth.set(depth);
    canvasPixels.set(background);
    for (const layer of cache.values()) {
      const [left,top,right,bottom] = layer.bounds;
      for (let y=top; y<bottom; y++) for (let i=y*width+left; i<y*width+right; i++) {
        if (layer.depth[i] <= canvasDepth[i]) continue;
        canvasDepth[i] = layer.depth[i];
        canvasPixels[i] = layer.pixels[i];
      }
    }
    ctx.putImageData(canvasImage,0,0);
  }
  return {
    update(bearing,poses) {
      if (bearing !== lastBearing && parts.has('gantry')) changed.add('gantry');
      for (const part of parts) if (poses[part] !== lastPoses?.[part]) changed.add(part);
      lastBearing = bearing;
      lastPoses = {...poses};
      if (!request && changed.size) request = requestAnimationFrame(paint);
      else if (!request && !parts.size) ctx.putImageData(image,0,0);
    },
    close() {
      cancelAnimationFrame(request);
      canvas.width = canvas.height = 1;
    }
  };
}
