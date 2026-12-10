'use strict';

const ATRIUM_ACCENT_FRAME = [0.23,0.19,0.15];
const ATRIUM_ACCENT_LENS = [1.03,0.81,0.57];
const ATRIUM_ACCENT_GLOW = [0.92,0.69,0.44];

// Low-output fixtures get a fitted wash on the surface receiving the light.
// This also keeps the soft lighting visible outside Studio's nearby spotlight budget.
function drawAtriumAccentWash(mesh, at, opacity, segments = 20) {
  const center = at(0,0), rings = Array.from({length:segments},(_,i) => {
    const t = i*TAU/segments, x = Math.cos(t), y = Math.sin(t);
    return [at(x*.47,y*.47),at(x,y)];
  });
  for (const [i,[middle,edge]] of rings.entries()) {
    const [next,outer] = rings[(i+1)%segments], fade = opacity*.46;
    mesh.tri(center,middle,next,ATRIUM_ACCENT_GLOW,mesh.glass,[opacity,fade,fade]);
    mesh.tri(middle,edge,outer,ATRIUM_ACCENT_GLOW,mesh.glass,[fade,0,0]);
    mesh.tri(middle,outer,next,ATRIUM_ACCENT_GLOW,mesh.glass,[fade,0,fade]);
  }
}

function drawAtriumBridgeAccents(mesh, bridge, spanAt, point, bottom, timber) {
  const {offset,width} = bridge;
  for (const side of [-1,1]) {
    const edge = offset+side*width/2, across = edge-side*.086,
      span = spanAt(edge)-.11, station = (u,v,y) => point(across-side*v,u,y), low = bottom-(timber ? .154 : .025);
    if (span < .35) continue;
    mesh.mark('Assembly_Atrium_Accent_Housings','Continuous channel beneath the bridge edge');
    mesh.box(...station(0,0,low),2*span,.050,.067,bridge.heading,ATRIUM_ACCENT_FRAME);
    const atriumLamps=[-.70,0,.70].map(fraction=>({position:station(span*fraction,0,low-.023),
      target:station(span*fraction,-.72,low-2.4),reach:4.3,intensity:.32}));
    mesh.mark('Assembly_Atrium_Accent_Lenses','Continuous warm bridge strip',{atriumLamps});
    mesh.quad(station(-span,-.025,low-.003),station(-span,.025,low-.003),
      station(span,.025,low-.003),station(span,-.025,low-.003),ATRIUM_ACCENT_LENS);
    mesh.mark('Assembly_Atrium_Accent_Wash','Warm light grazing the solid soffit border');
    for (const [near,far,start,end] of [[-.065,0,0,.29],[0,.145,.29,0]]) {
      const a=station(-span,near,bottom-.009), b=station(span,near,bottom-.009),
        c=station(span,far,bottom-.009), d=station(-span,far,bottom-.009);
      mesh.tri(a,b,c,ATRIUM_ACCENT_GLOW,mesh.glass,[start,start,end]);
      mesh.tri(a,c,d,ATRIUM_ACCENT_GLOW,mesh.glass,[start,end,end]);
    }
  }
}

function atriumSconceSpans(model, f, climbing) {
  const r = model.r, heat = atriumHeatLayout(model), blocked = atriumRoomServiceSpans(model,heat[f]);
  if (climbing && climbing.top > buildStorey(model,f).base)
    blocked.push([climbing.pad.angle,climbing.pad.half+.55/r]);
  for (const floor of [f-1,f,f+1]) {
    if (floor < 0 || floor >= model.layers.length) continue;
    const planter = atriumIrrigatedPlanter(model,floor,climbing);
    if (planter) blocked.push([planter.angle,(planter.width/2+planter.spread+.20)/r]);
  }
  return intersectRoomArcs(atriumHeatClearArcs(model,f),openArcs(blocked));
}

function addAtriumSconceSites(sites, room, openings, clear, r) {
  const pad = .25/r, span = [room.start+pad,room.end-pad],
    holes = openings.map(o=>[(o.start+o.end)/2,(o.end-o.start)/2+(o.projection ? .46 : .22)/r]),
    usable = intersectRoomArcs(clear,openArcs(holes));
  for (const [a,b] of usable) for (const shift of [-TAU,0,TAU]) {
    const start = Math.max(span[0],a+shift), end = Math.min(span[1],b+shift), length = (end-start)*r;
    if (length >= 1.08) sites.push({angle:(start+end)/2,length});
  }
}

function drawAtriumSconces(mesh, model, storey, sites) {
  const r = model.r, y = Math.min(storey.base+2.62,storey.soffit-.29), placed = [];
  if (y-storey.base < 2.38) return;
  for (const {angle,length} of sites.sort((a,b)=>b.length-a.length)) {
    if (placed.some(a=>angDist(a,angle)*r < 9.5)) continue;
    const point = (inset,u,level) => mesh.ringPoint(r-inset,angle+u/r,level),
      width = Math.min(.66,length/2-.10);
    mesh.mark('Assembly_Atrium_Accent_Housings','Shielded bronze sconce on timber');
    mesh.box(...point(.024,0,y-.07),.265,.174,.082,angle,ATRIUM_ACCENT_FRAME);
    mesh.box(...point(.097,0,y-.032),.222,.112,.115,angle,ATRIUM_ACCENT_FRAME);
    mesh.mark('Assembly_Atrium_Accent_Lenses','Warm opal beneath the sconce hood',{atriumLamp:{
      position:point(.13,0,y-.07),target:point(.055,0,y-1.05),reach:2.9,intensity:.33}});
    mesh.box(...point(.096,0,y-.042),.151,.012,.064,angle,ATRIUM_ACCENT_LENS);
    mesh.mark('Assembly_Atrium_Accent_Wash','Soft falloff grazing the timber beneath the sconce');
    drawAtriumAccentWash(mesh,(u,v)=>point(.012,u*width*(1-.22*v),y-.62+.62*v),.26);
    placed.push(angle);
    if (placed.length === 3) break;
  }
}

function drawAtriumPoolLights(mesh, model, top, cell) {
  const {outline,frame,length,seating} = cell, lawn = atriumDryFootprint(model), center = frame(0,0),
    paths = model.greenhouse.approaches ?? [], around = p => {
      if (Math.hypot(...p)>model.r-ATRIUM_PERIMETER_WALK_WIDTH ||
          paths.some(([a,b])=>canalWalkDistance(p,[a,b]).distance<model.greenhouse.width/2)) return top;
      return top-ATRIUM_WALK_FINISH_DEPTH;
    }, count = seating && length>7 ? 4 : 2;
  for (let i=0;i<count;i++) {
    const root=outline[Math.floor((i+.50)*outline.length/count)%outline.length],
      [nx,nz]=unit(sub(root,center)), angle=Math.atan2(nz,nx),
      field=(u,v)=>[root[0]+nx*u-nz*v,root[1]+nz*u+nx*v],
      at=(u,v,h)=>{ const [x,z]=field(u,v); return [x,around([x,z])+h,z]; };
    if (!lawn([field(.12,-.44),field(1,-.44),field(1,.44),field(.12,.44)])) continue;
    mesh.mark('Assembly_Atrium_Accent_Housings','Recessed pool toe light');
    mesh.box(...at(.018,0,.10),.236,.11,.079,angle,ATRIUM_ACCENT_FRAME);
    mesh.mark('Assembly_Atrium_Accent_Lenses','Pool toe light diffuser',{atriumLamp:{
      position:at(.10,0,.15),target:at(.73,0,.035),reach:1.8,intensity:.35}});
    mesh.box(...at(.062,0,.122),.167,.031,.020,angle,ATRIUM_ACCENT_LENS);
    mesh.mark('Assembly_Atrium_Accent_Wash','Warm floor wash beside the pool');
    drawAtriumAccentWash(mesh,(u,v)=>at(.64+u*.55,v*.64,.012),.31);
  }
}

function atriumMastLampStations(model, thickness) {
  if (!model.greenhouse) return [];
  return model.layers.flatMap((_,f)=>{
    const {soffit}=buildStorey(model,f,thickness);
    return [0,1,2].map(i=>({f,y:soffit-.11,angle:model.greenhouse.axis+.44+i*TAU/3}));
  });
}

function drawAtriumMastLights(mesh, model, cut, thickness, palette) {
  if (!model.greenhouse) return;
  const tower=model.feature.ride.towerRadius,
    timber=palette?.mast==='clt' && atriumMastWrapRadius(model)>tower+.025,
    radius=timber ? atriumMastWrapRadius(model) : tower;
  for (const {y,angle} of atriumMastLampStations(model,thickness)) {
    if (y+.08>cut) continue;
    const at=(d,u,h)=>mesh.ringPoint(radius+d,angle+u/radius,y+h);
    mesh.mark('Assembly_Atrium_Accent_Housings','Shielded mast lamp aligned with the storey head');
    mesh.box(...at(.085,0,-.065),.32,.145,.18,angle,ATRIUM_ACCENT_FRAME);
    mesh.mark('Assembly_Atrium_Accent_Lenses','Mast lamp diffuser',{atriumLamp:{
      position:at(.22,0,-.09),target:at(1.74,0,-1.43),reach:4.0,intensity:.35}});
    mesh.box(...at(.143,0,-.074),.216,.016,.10,angle,ATRIUM_ACCENT_LENS);
    if (timber) {
      mesh.mark('Assembly_Atrium_Accent_Wash','Warm vertical wash on the CLT mast');
      drawAtriumAccentWash(mesh,(u,v)=>at(.017,u*.84,-.70+v*.69),.26);
    }
  }
}
