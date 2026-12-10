'use strict';

const ATRIUM_ACCENT_FRAME = [0.23,0.19,0.15];
const ATRIUM_ACCENT_LENS = [0.77,0.59,0.38];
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

function drawAtriumBridgeAccents(mesh, bridge, spanAt, point, bottom) {
  const {offset,width} = bridge;
  for (const side of [-1,1]) {
    const edge = offset+side*width/2, across = edge-side*.086,
      span = spanAt(edge)-.95, count = clamp(Math.floor(2*span/8),1,3),
      length = Math.min(2.55,span*.60);
    if (length < .58) continue;
    for (let i=0;i<count;i++) {
      const along = -span+2*span*(i+.5)/count,
        station = (u,v,y) => point(across-side*v,along+u,y), low = bottom-.021;
      mesh.mark('Assembly_Atrium_Accent_Housings','Shielded bridge soffit strip');
      mesh.box(...station(0,0,low),length+.09,.039,.053,bridge.heading,ATRIUM_ACCENT_FRAME);
      mesh.mark('Assembly_Atrium_Accent_Lenses','Recessed warm bridge light');
      mesh.quad(station(-length/2,-.014,low-.001),station(-length/2,.014,low-.001),
        station(length/2,.014,low-.001),station(length/2,-.014,low-.001),ATRIUM_ACCENT_LENS);
      mesh.mark('Assembly_Atrium_Accent_Wash','Low warm light on the solid bridge border');
      drawAtriumAccentWash(mesh,(u,v)=>station(u*(length/2+.43),.026+v*.10,bottom-.006),.095,24);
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
    mesh.mark('Assembly_Atrium_Accent_Lenses','Warm opal beneath the sconce hood');
    mesh.box(...point(.096,0,y-.042),.151,.012,.064,angle,ATRIUM_ACCENT_LENS);
    mesh.mark('Assembly_Atrium_Accent_Wash','Soft falloff grazing the timber beneath the sconce');
    drawAtriumAccentWash(mesh,(u,v)=>point(.012,u*width*(1-.22*v),y-.52+.52*v),.15);
    placed.push(angle);
    if (placed.length === 3) break;
  }
}
