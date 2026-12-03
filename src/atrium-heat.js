'use strict';

// The exposed service routes start at actual Infinite Rinse room walls. Keep
// all bridges, lobby openings and the full sweep of the stair landings clear.
function atriumHeatClearArcs(model, floor) {
  const edge = 0.48 / model.r,
    openings = atriumEdgeOpenings(model, floor).map(([angle, half]) => [angle, half + edge]);
  for (const {f, top, bottom, half} of model.circulation.stairs ?? []) {
    if (floor === f || floor === f - 1)
      openings.push([(top + bottom) / 2, Math.abs(top - bottom) / 2 + half + edge]);
  }
  return openArcs(openings);
}

function atriumHeatServiceBays(model, floor, wallArcs = atriumHeatClearArcs(model, floor)) {
  const radius = model.r, edge = 0.36 / radius, bays = [];
  for (const room of model.rooms) {
    if (room.id !== 0 || room.f !== floor || Math.abs(room.r - radius) > 0.001 || room.R - room.r < 0.16) continue;
    const { start, end } = room, middle = (start + end) / 2,
      door = Math.min(0.6 / radius, (end - start) * 0.28) + edge,
      spans = room.facadeFacing && !room.sharedLobby
        ? [[start + edge, middle - door], [middle + door, end - edge]] : [[start + edge, end - edge]];
    for (const [from, to] of spans) for (const [a, b] of wallArcs) for (const shift of [-TAU, 0, TAU]) {
      const low = Math.max(from + shift, a), high = Math.min(to + shift, b), length = (high - low) * radius;
      if (length < 2.6) continue;
      const count = Math.ceil(length / 13);
      for (let i = 0; i < count; i++) {
        bays.push({ room, from: low + (high - low) * i / count, to: low + (high - low) * (i + 1) / count,
          angle: low + (high - low) * (i + 0.5) / count, width: Math.min(5.1, length / count) });
      }
    }
  }
  return bays;
}

const atriumHeatLayouts = new WeakMap();
const ATRIUM_HEAT_PALETTE = ['#208a9a', '#326caa', '#8b77b2', '#d89c53', '#cc766e', '#6e9d82'].map(rgb);
const ATRIUM_HEAT_STEEL = rgb('#4e6866');
const ATRIUM_HEAT_FLANGE = rgb('#b99e77');

function atriumHeatLayout(model) {
  if (atriumHeatLayouts.has(model)) return atriumHeatLayouts.get(model);
  const r = model.r, arcPad = 0.57 / r, sweep = model.layers.map((_, f) => atriumHeatClearArcs(model, f)),
    floors = sweep.map((arcs, f) => {
      const { base, soffit } = buildStorey(model, f);
      return { f, base, bays: soffit - base >= 3.28 ? atriumHeatServiceBays(model, f, arcs) : [], links: [], risers: [] };
    });
  const sectors = arcs => arcs.concat(arcs.map(([a,b])=>[a+TAU,b+TAU]));
  function crossesOnlyClearArc(arcs, a, b) {
    let tail = a - arcPad;
    for (const [from, to] of sectors(arcs)) {
      if (from > tail + 1e-6) return false;
      tail = Math.max(tail, to);
      if (tail >= b + arcPad - 1e-6) return true;
    }
    return false;
  }
  for (const row of floors) {
    const bays = row.bays.sort((a,b)=>a.angle-b.angle);
    for (const [i, a] of bays.entries()) {
      const b = bays[(i + 1) % bays.length], start = a.angle + a.width * 0.41 / r,
        end = b.angle + (i === bays.length - 1 ? TAU : 0) - b.width * 0.41 / r,
        meters = (end - start) * r, betweenRooms = a.room !== b.room;
      if (Math.min(a.width,b.width)<3.6 || meters < 2.7 || meters > (betweenRooms ? 27 : 12) ||
          !crossesOnlyClearArc(sweep[row.f], start, end)) continue;
      row.links.push({ start, end, from: a.room, to: b.room, betweenRooms,
        diameter: betweenRooms ? 0.68 : i % 2 ? 0.38 : 0.49 });
    }
  }
  // Stack ports in the overlap of real room spans. Mount the riser just inside
  // the slab edge and leave an air gap between it and the horizontal main.
  if (r >= 5.2) for (let f=0; f<floors.length-1; f++) {
    const candidates = floors[f].bays.flatMap(a => floors[f+1].bays.flatMap(b => {
      const low = Math.max(a.from, b.from), high = Math.min(a.to, b.to), overlap = (high-low)*r;
      return overlap >= 1.35 ? [{angle:(low+high)/2, overlap, from:a.room, to:b.room, lower:a, upper:b}] : [];
    })).sort((a,b)=>b.overlap-a.overlap);
    for (const run of candidates) {
      const risers = floors[f].risers, prev = floors[f-1]?.risers ?? [];
      if (risers.some(s => angDist(s.angle,run.angle)*r < 5.7) ||
          prev.some(s => angDist(s.angle,run.angle)*r < 1.8)) continue;
      const { lower, upper, ...route } = run;
      for (const bay of [lower, upper]) (bay.riserPorts ??= []).push(run.angle);
      risers.push({ ...route, toBase: floors[f+1].base, diameter: (f+risers.length)%3 === 0 ? 0.56 : 0.38 });
      if (risers.length === 2) break;
    }
  }
  atriumHeatLayouts.set(model, floors);
  return floors;
}

function drawAtriumServiceTube(mesh, points, diameter, color) {
  if (points.length < 2) return;
  let side;
  const radius = diameter / 2, steps = 10, rings = points.map((point,i) => {
    const axis = unit(sub(points[Math.min(i+1,points.length-1)], points[Math.max(i-1,0)])),
      ref = Math.abs(axis[1]) < 0.85 ? [0,1,0] : [1,0,0];
    if (side) side = unit(side.map((x,k) => x - axis[k] * dot(side,axis)));
    if (!side || Math.hypot(...side) < 0.5) side = unit(cross(ref,axis));
    const normal = cross(axis,side);
    return Array.from({length:steps}, (_,j) => {
      const angle = j*TAU/steps;
      return point.map((x,k) => x + radius * (side[k]*Math.cos(angle) + normal[k]*Math.sin(angle)));
    });
  });
  for (let i=1; i<rings.length; i++) for (let j=0; j<steps; j++) {
    const k = (j+1)%steps;
    mesh.quad(rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j],color);
  }
  for (let j=1; j<steps-1; j++) {
    mesh.tri(rings[0][0],rings[0][j+1],rings[0][j],color);
    const end = rings.at(-1);
    mesh.tri(end[0],end[j],end[j+1],color);
  }
}

function drawAtriumRegister(mesh, at, angle, y, width, variant) {
  const accents = ATRIUM_HEAT_PALETTE, frame = rgb('#a1b5aa'), dark = rgb('#304d55'),
    trim = accents[(variant+1)%accents.length], u = 0.98;
  const box = (u,y,d,w,h,depth,color) => mesh.box(...at(u,y,d),w,h,depth,angle,color);
  if (variant === 1) {
    const d = Math.min(0.73,width*0.22);
    drawAtriumServiceTube(mesh,[at(u,y+0.35,-0.06),at(u,y+0.35,0.33)],d,trim);
    drawAtriumServiceTube(mesh,[at(u,y+0.35,0.33),at(u,y+0.35,0.37)],d*0.82,dark);
    for (let i=-2;i<=2;i++)
      box(u,y+0.335+i*d*0.12,0.38,d*(i === 0 ? 0.75 : Math.abs(i) === 1 ? 0.67 : 0.49),0.022,0.024,frame);
    return;
  }
  const w = Math.min(width*0.36,[1.38,0,0.58,1.03][variant]),
    h = [0.35,0,0.71,0.55][variant], count = [5,0,9,7][variant], from = y + (0.73-h)*0.5,
    grille = variant === 2 ? trim : frame;
  box(u,from,0.18,w,h,0.35,trim);
  box(u,from+0.043,0.362,w-0.09,h-0.086,0.033,dark);
  for (let i=0;i<count;i++) {
    const lip = from+0.057+(h-0.11)*i/count;
    box(u,lip,0.395,w-0.12,0.024,0.063,grille);
  }
  if (variant === 3)
    box(u,from+0.045,0.411,0.033,h-0.09,0.043,trim);
}

function drawAtriumFibre(mesh, mark, at, span, seed, diameter, hang = 0) {
  const textile = [rgb('#ede0bf'), rgb('#d79fae'), rgb('#86b8ba'), rgb('#577193')],
    yarn = [...ATRIUM_HEAT_PALETTE, ...textile], rng = random(seed);
  mesh.mark(mark + '_Yarn', 'Striped wool wraps on a removable sleeve');
  for (let i=0;i<12;i++) {
    const s = span*(i/12-0.5);
    drawAtriumServiceTube(mesh,[at(s,0,0),at(s+span/12+0.005,0,0)],
      diameter+0.046+0.016*(i%2),yarn[(seed+i)%yarn.length]);
  }
  if (!hang) return;
  mesh.mark(mark + '_Fibre', 'Knotted fibre art hanging into the atrium');
  const cords = hang > 0.7 ? 23 : 15;
  for (let i=0;i<cords;i++) {
    const t = i/(cords-1), x = span*(t-0.5), join = 0.043*(i%3-1),
      drop = hang*(0.54+0.38*Math.sin(Math.PI*t)+0.06*rng()),
      lower = at(x+join,-drop,0.035*Math.sin(i)),
      knot = at(x-join,-hang*0.40,0.12), color=textile[(i+seed)%textile.length];
    drawAssemblyMember(mesh,at(x,-diameter*0.39,diameter*0.31),knot,0.023,color);
    drawAssemblyMember(mesh,knot,lower,0.017,color);
    if (i%2 === 0)
      drawAssemblyMember(mesh,lower,at(x+join,-drop-0.028,0.035*Math.sin(i)),0.031,color);
  }
}

function drawAtriumHeatServices(mesh, model, floor, { base, soffit }, visibleFloors = Infinity) {
  if (soffit - base < 3.28) return;
  const r = model.r, fitted = atriumHeatLayout(model)[floor];
  if (!fitted) return;
  const steel = ATRIUM_HEAT_STEEL, flange = ATRIUM_HEAT_FLANGE, palette = ATRIUM_HEAT_PALETTE,
    layer = `Infinite_Rinse_Atrium_Heat_L${floor+1}`,
    around = (a,y,d) => mesh.ringPoint(r-d,a,y),
    tube = (points,d,c) => drawAtriumServiceTube(mesh,points,d,c);
  for (const [index,bay] of fitted.bays.entries()) {
    const {angle,width} = bay, u = Math.min(1,width/4.3),
      at = (x,y,d) => around(angle+x*u/r,base+y,d),
      seed = ((model.seed ?? 606) + floor*29 + index*11) >>> 0, main = 0.24 + (seed%3)*0.04,
      portClear = (left,right) => (bay.riserPorts ?? []).every(a => a < angle+left*u/r || a > angle+right*u/r),
      showPipes = portClear(-2.04,0.70),
      branch = palette[seed%palette.length];
    if (showPipes) {
      mesh.mark(layer, 'Room supply and return');
      for (const [i,y,d,diameter] of [[0,2.67,0.53,main],[1,2.30,0.35,0.13+(seed%3)*0.027]]) {
        const left = -1.53, right = 0.16, color = i ? palette[(seed+3)%palette.length] : branch;
        tube([[left,y,-0.15],[left,y,d-0.16],[left+0.13,y,d-0.03],[left+0.25,y,d],
          [right-0.19,y,d],[right-0.07,y,d-0.064],[right,y,d-0.18],[right,y,-0.15]].map(p=>at(...p)),diameter,color);
        for (const port of [left,right])
          tube([at(port,y,-0.03),at(port,y,0.087)],diameter+0.105,flange);
        for (const x of [-1.17,-0.28]) {
          drawAssemblyMember(mesh,at(x,y-0.07,0.04),at(x,y-0.07,d),0.076,steel);
          tube([at(x-0.044,y,d),at(x+0.044,y,d)],diameter+0.045,steel);
        }
      }
      if (index === 0 && floor % 3 !== 1)
        drawAtriumFibre(mesh,layer,(t,h,d)=>at(t-0.70,2.67+h,0.53+d),0.70,seed,main,floor%2 === 0 ? 0.53 : 0);
    }
    if (portClear(0.24,1.84)) {
      mesh.mark(layer + '_Register', ['Wide slotted register', 'Round diffuser', 'Tall louvre', 'Twin grille'][seed%4]);
      drawAtriumRegister(mesh,at,angle,2.33,width*u,seed%4);
    }
  }
  for (const {start,end,diameter,betweenRooms} of fitted.links) {
    const y = base+2.86, setback = 1.03, n = Math.ceil((end-start)*r/0.68),
      bends = [[start,y,-0.16],[start,y,setback-0.24],[start+0.16/r,y,setback-0.06]],
      run = Array.from({length:n+1},(_,i)=>[start+0.29/r+(end-start-0.58/r)*i/n,y,setback]),
      points = [...bends,...run,[end-0.16/r,y,setback-0.06],[end,y,setback-0.24],[end,y,-0.16]];
    mesh.mark(layer + '_Main', betweenRooms ? 'Heat main connecting adjacent Infinite Rinse rooms' : 'Distribution main serving a long Infinite Rinse room');
    tube(points.map(p=>around(...p)),diameter,palette[betweenRooms ? 1 : (floor+4)%palette.length]);
    for (const angle of [start,end])
      tube([around(angle,y,-0.017),around(angle,y,0.13)],diameter+0.14,flange);
    for (let a = start+1.8/r; a<end-1.2/r; a+=3.2/r) {
      drawAssemblyMember(mesh,around(a,y-0.11,0.027),around(a,y-0.11,setback),0.10,steel);
      tube([around(a-0.046/r,y,setback),around(a+0.046/r,y,setback)],diameter+0.09,steel);
    }
    // The broader textile hangs over the open atrium, inside the guard line.
    if (betweenRooms && floor > 0) {
      const center = start + (end-start)*0.65;
      drawAtriumFibre(mesh,layer,(t,h,d)=>around(center+t/(r-setback),y+h,setback+d),
        1.32,(model.seed ?? 606)+floor,diameter,1.15);
    }
  }
  // Assign each vertical link to its lower storey. Cutaways can leave the
  // connection out when its upper room is hidden.
  if (floor+1 >= visibleFloors) return;
  for (const {angle,toBase,diameter} of fitted.risers) {
    const y = base+2.57, high = toBase+2.54, setback = 1.48,
      points = [[y,-0.16],[y,setback-0.29],[y+0.11,setback-0.10],[y+0.30,setback],
        [high-0.30,setback],[high-0.11,setback-0.10],[high,setback-0.29],[high,-0.16]];
    mesh.mark(layer + '_Riser', 'Vertical heat connection between Infinite Rinse rooms');
    tube(points.map(([y,d])=>around(angle,y,d)),diameter,palette[(floor+2)%palette.length]);
    for (const level of [y,high])
      tube([around(angle,level,-0.02),around(angle,level,0.13)],diameter+0.13,flange);
    const mid = toBase-0.42;
    drawAssemblyMember(mesh,around(angle,mid,0.025),around(angle,mid,setback),0.078,steel);
    tube([around(angle,mid-0.08,setback),around(angle,mid+0.08,setback)],diameter+0.10,steel);
  }
}
