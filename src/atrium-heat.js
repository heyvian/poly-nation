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

// The fitter and renderer share the service projections off the atrium wall.
const ATRIUM_HEAT_MAIN = { height: 2.67, returnHeight: 3.13, depth: 1.03 };
const ATRIUM_HEAT_RISER = { inlet: 2.57, outlet: 2.54, depth: 1.48, lowConnection: 2.03 };
const ATRIUM_HEAT_REGISTER = { low: 2.33, high: 3.06, depth: 0.48 };

function atriumHeatRoomAssembly(model, floor, index, bay) {
  const { angle, width } = bay, scale = Math.min(1,width/4.3),
    seed = ((model.seed ?? 606) + floor*29 + index*11) >>> 0,
    angleAt = x => angle+x*scale/model.r,
    clearOfRiser = (left,right) => (bay.riserPorts ?? []).every(a => a < angleAt(left) || a > angleAt(right)),
    clearOfMain = (left,right) => (bay.mainPorts ?? []).every(({angle:a,half}) =>
      a+half < angleAt(left) || a-half > angleAt(right));
  // The supply and return share a wall offset. Bend them in opposite directions
  // at staggered stations before bringing each through its own sleeve.
  const pipes = clearOfRiser(-2.13,0.49) && clearOfMain(-2.04,0.27) ? [
    { left:-1.79, right:-0.04, height:2.70, exit:3.04, depth:0.46, diameter:0.15+(seed%3)*0.02,
      paint:ATRIUM_HEAT_PALETTE[seed%ATRIUM_HEAT_PALETTE.length] },
    { left:-1.58, right:-0.49, height:2.39, exit:2.12, depth:0.46, diameter:0.11+(seed%3)*0.016,
      paint:ATRIUM_HEAT_PALETTE[(seed+3)%ATRIUM_HEAT_PALETTE.length] }
  ] : [];
  return { scale,seed,angleAt,pipes,register:clearOfRiser(0.24,1.84) && clearOfMain(0.17,1.84) };
}

function atriumRoomServiceSpans(model,row,room) {
  if (!row) return [];
  const r = model.r, spans = [], reserve = (a,b,pad) => spans.push([(a+b)/2,(b-a)/2+pad/r]);
  for (const [index,bay] of row.bays.entries()) {
    if (room && bay.room !== room) continue;
    const {pipes,register,angleAt} = atriumHeatRoomAssembly(model,row.f,index,bay);
    if (pipes.length) reserve(angleAt(-2.07),angleAt(.18),.22);
    if (register) reserve(angleAt(.98-bay.width*.18),angleAt(.98+bay.width*.18),.22);
  }
  for (const {pipes} of row.links)
    for (const {start,end,diameter} of pipes) reserve(start,end,.24+diameter/2);
  for (const level of [row,atriumHeatLayout(model)[row.f-1]])
    for (const {angle,diameter} of level?.risers ?? []) reserve(angle,angle,.27+diameter/2);
  return spans;
}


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
      const b = bays[(i + 1) % bays.length], wrap = i === bays.length-1 ? TAU : 0,
        start = a.angle + a.width * 0.41 / r, end = b.angle + wrap - b.width * 0.41 / r,
        meters = (end - start) * r, betweenRooms = a.room !== b.room;
      if (Math.min(a.width,b.width)<3.6 || meters < 2.7 || meters > (betweenRooms ? 27 : 12) ||
          !crossesOnlyClearArc(sweep[row.f], start, end)) continue;
      const diameter = betweenRooms ? 0.60 : i % 2 ? 0.38 : 0.49,
        pipes = [{ start,end,height:ATRIUM_HEAT_MAIN.height,diameter }];
      if (meters >= 4.0) {
        // Keep the later wall turns within the backing room even in a narrow bay.
        const tuck = 0.20/r, offset = 0.61/r;
        pipes.push({ start:start+clamp(a.to-tuck-start,0,offset), end:end-clamp(end-b.from-wrap-tuck,0,offset),
          height:ATRIUM_HEAT_MAIN.returnHeight,diameter:0.20 });
      }
      // Each room wall gives its penetrations separate space from pipes and grilles.
      for (const pipe of pipes) {
        const half = (pipe.diameter/2+0.08)/r;
        (a.mainPorts ??= []).push({ angle:pipe.start,half });
        (b.mainPorts ??= []).push({ angle:pipe.end-wrap,half });
      }
      row.links.push({ from:a.room,to:b.room,betweenRooms,pipes });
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
      const { lower, upper, ...route } = run, diameter = (f+risers.length)%3 === 0 ? 0.56 : 0.38,
        nearbyMain = row => Math.max(0,...row.links.flatMap(link=>link.pipes)
          .filter(({start,end,diameter:main}) =>
            angDist(run.angle,(start+end)/2) <= (end-start)/2+(diameter/2+main/2+0.10)/r).map(pipe=>pipe.diameter)),
        below = nearbyMain(floors[f]), above = nearbyMain(floors[f+1]),
        inlet = below ? ATRIUM_HEAT_RISER.lowConnection : ATRIUM_HEAT_RISER.inlet,
        outlet = above ? ATRIUM_HEAT_RISER.lowConnection : ATRIUM_HEAT_RISER.outlet,
        depth = below || above ? Math.max(ATRIUM_HEAT_RISER.depth,
          ATRIUM_HEAT_MAIN.depth+(Math.max(below,above)+diameter)/2+0.22) : ATRIUM_HEAT_RISER.depth;
      // Pass a nearby main in a separate depth plane. The room connection
      // passes under that main before the long elbow turns up into the riser.
      for (const bay of [lower, upper]) (bay.riserPorts ??= []).push(run.angle);
      risers.push({ ...route,toBase:floors[f+1].base,diameter,inlet,outlet,depth });
      if (risers.length === 2) break;
    }
  }
  atriumHeatLayouts.set(model, floors);
  return floors;
}

// Straight spool centerlines meet at fixed-radius fittings. Round each elbow
// inside the available tangent lengths, including the shallow turns along the ring.
function atriumPipeElbows(points, radius) {
  const path = [points[0]];
  for (let i=1;i<points.length-1;i++) {
    const a = points[i-1], b = points[i], c = points[i+1],
      before = sub(b,a), after = sub(c,b), first = Math.hypot(...before), next = Math.hypot(...after);
    if (Math.min(first,next)<1e-6) continue;
    const x = before.map(v=>v/first), z = after.map(v=>v/next),
      cosine = clamp(dot(x,z),-1,1), turn = Math.acos(cosine);
    if (turn<0.005 || turn>Math.PI-0.005) {
      path.push(b);
      continue;
    }
    const half = Math.tan(turn/2), reach = Math.min(radius*half,first*0.43,next*0.43),
      elbow = reach/half, normal = unit(z.map((v,j)=>v-cosine*x[j])),
      start = b.map((v,j)=>v-reach*x[j]), steps = Math.max(2,Math.ceil(turn/(Math.PI/12)));
    for (let k=0;k<=steps;k++) {
      const t = k*turn/steps;
      path.push(start.map((v,j)=>v+elbow*(Math.sin(t)*x[j]+(1-Math.cos(t))*normal[j])));
    }
  }
  path.push(points.at(-1));
  return path;
}

function drawAtriumServiceTube(mesh, points, diameter, color, steps = 10) {
  if (points.length < 2) return;
  let side;
  const radius = diameter / 2, rings = points.map((point,i) => {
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

function atriumIrrigatedPlanter(model,floor,climb = planAtriumClimbing(model)) {
  const levels = atriumHeatLayout(model), row = levels[floor], r = model.r;
  if (!row) return null;
  const preferCascade = floor > 0 && floor%3 !== 0, lower = levels[floor-1],
    soffitBelow = preferCascade ? buildStorey(model,floor-1).soffit : row.base,
    clearBelow = preferCascade ? atriumHeatClearArcs(model,floor-1) : [],
    servicesBelow = preferCascade ? atriumRoomServiceSpans(model,lower) : [];
  const candidates = row.bays.flatMap((bay,index)=>{
    const {pipes,scale,seed,angleAt} = atriumHeatRoomAssembly(model,floor,index,bay);
    if (!pipes.length) return [];
    const supply = pipes[0], angle = angleAt((supply.left+supply.right)/2),
      width = clamp((supply.right-supply.left)*scale-.28,.66,1.45),
      half = (width/2+.36)/r;
    if (climb && climb.top>row.base+.65 && angDist(angle,climb.pad.angle)<climb.pad.half+half) return [];
    const spread = .37, halfDrop = (width/2+spread)/r,
      backedBelow = preferCascade && model.rooms.some(room=>room.f === floor-1 && Math.abs(room.r-r)<.002 &&
        [-TAU,0,TAU].some(shift=>angle+shift-halfDrop>=room.start && angle+shift+halfDrop<=room.end)),
      clear = backedBelow && clearBelow.some(([a,b])=>angle-halfDrop>=a && angle+halfDrop<=b) &&
        (!climb || climb.top<row.base-1.1 || angDist(angle,climb.pad.angle)>climb.pad.half+halfDrop),
      below = clear && servicesBelow.every(([a,b])=>angDist(a,angle)>b+halfDrop),
      // Over occupied walls, the shorter cascades can reach into the ceiling
      // zone of the next storey, above its pipe returns and wall grilles.
      limit = clear ? Math.max(soffitBelow-.38,lower.base+3.42) : soffitBelow-.14,
      drop = below ? 2.88+.12*(seed%4) : preferCascade ? Math.min(2.56,row.base+1.85-limit) :
        floor === 0 ? 1.67 : 1.86+.09*(seed%3);
    return [{angle,width,seed,base:row.base,height:1.95,cascade:drop>2.2,drop,spread}];
  });
  return candidates.sort((a,b)=>b.drop-a.drop || b.width-a.width)[0] ?? null;
}

function drawAtriumIrrigatedPlanter(mesh,model,planter,layer) {
  const {angle,width,base,height,seed,cascade,drop} = planter, rng = random(seed),
    radius = model.r, rim = base+height, depth = .34,
    wood = rgb('#ad7955'), dark = rgb('#7d5742'), soil = rgb('#514237'),
    metal = rgb('#5b7063'), pipe = rgb('#539b90'), brass = rgb('#bca171'),
    greens = ['#315c39','#628349','#819c57','#3e8058','#8ea65c','#426d49'].map(rgb),
    at = (x,y,d) => mesh.ringPoint(radius-d,angle+x/radius,y),
    strip = (a,b,inner,outer,y,h,color)=>mesh.sector(radius-outer,radius-inner,
      angle+a/radius,angle+b/radius,y,h,color);
  mesh.mark(layer+'_Planter','Clay trough and brackets below an exposed Infinite Rinse run');
  strip(-width/2,width/2,.035,depth-.025,rim-.24,.055,dark);
  strip(-width/2,width/2,depth-.041,depth,rim-.24,.24,wood);
  strip(-width/2,width/2,.033,.068,rim-.24,.24,wood);
  for (const x of [-width/2,width/2-.043])
    strip(x,x+.043,.046,depth-.027,rim-.24,.24,wood);
  strip(-width/2+.035,width/2-.035,.069,depth-.038,rim-.069,.019,soil);
  strip(-width/2-.013,width/2+.013,depth-.042,depth+.009,rim-.047,.044,wood);
  for (const x of [-width*.31,width*.31]) {
    drawAssemblyMember(mesh,at(x,rim-.25,.01),at(x,rim-.25,depth-.017),.037,metal);
    drawAssemblyMember(mesh,at(x,rim-.40,.01),at(x,rim-.25,depth-.065),.032,metal);
  }
  mesh.mark(layer+'_Irrigation','Treated Infinite Rinse drip-water branch feeding the planter');
  const intake = -width*.33;
  drawAtriumServiceTube(mesh,atriumPipeElbows([
    at(intake,rim+.29,-.016),at(intake,rim+.29,.19),at(intake,rim-.023,.19),
    at(width*.36,rim-.023,.19)
  ],.045),.026,pipe,8);
  drawAtriumServiceTube(mesh,[at(intake,rim+.20,.19),at(intake,rim+.15,.19)],.056,brass,8);
  for (const offset of [-.24,0,.24]) {
    const x = width*offset;
    drawAtriumServiceTube(mesh,[at(x,rim-.022,.19),at(x,rim-.047,.19)],.034,metal,6);
  }
  mesh.mark(layer+'_Trailing_Plants',cascade ? 'Full, long cascade below the atrium water line' : 'Trails below the atrium water line');
  const strands = Math.ceil(width/(cascade ? .065 : .105));
  for (let i=0;i<strands;i++) {
    const x = width*((i+.5)/strands-.5), phase = rng()*TAU, swing = .05+rng()*.12,
      length = drop*(i%5 === 2 ? 1 : .40+rng()*.57),
      front = depth+.065+rng()*(cascade ? .23 : .10), crown = .09+rng()*.13,
      vine = t => at(x+swing*Math.sin(t*7+phase)*t,rim+crown*Math.sin(Math.PI*Math.min(1,t*5))-length*t,
        front+.06*Math.sin(t*7+phase)),
      start = at(x,rim-.045,.18), leaves = Math.ceil(length/(cascade ? .11 : .12)),
      segments = cascade ? 8 : 5;
    drawAssemblyMember(mesh,start,vine(.018),.013,greens[0]);
    for (let j=0;j<segments;j++) drawAssemblyMember(mesh,vine(j/segments),vine((j+1)/segments),.008,greens[0]);
    for (let j=0;j<leaves;j++) {
      const t = (j+.18+.32*rng())/leaves, [sx,y,sz] = vine(t), side = (i+j)%2 ? -1 : 1,
        spread = (.096+rng()*(cascade ? .15 : .09))*(1-.44*t), twist = .25+rng()*.75,
        leaf = (x,h,d) => [sx-x*Math.sin(angle)-d*Math.cos(angle),y+h,sz+x*Math.cos(angle)-d*Math.sin(angle)],
        narrow = (i+seed)%3 === 0, root = leaf(0,0,0),
        a = leaf(side*spread*.44,spread*(narrow ? .08 : .29),spread*.34*twist),
        tip = leaf(side*spread,-spread*(narrow ? .81 : .43),spread*.67*twist),
        b = leaf(side*spread*.27,-spread*(narrow ? .43 : .57),-spread*.18),
        rib = leaf(side*spread*.51,-spread*.17,spread*.43*twist);
      mesh.tri(root,a,rib,greens[(i+j)%greens.length]);
      mesh.tri(a,tip,rib,greens[(i+j)%greens.length]);
      mesh.tri(tip,b,rib,greens[(i+j+1)%greens.length]);
      mesh.tri(b,root,rib,greens[(i+j+1)%greens.length]);
    }
  }
}

function drawAtriumHeatServices(mesh, model, floor, { base, soffit }, visibleFloors = Infinity, climbing = true) {
  if (soffit - base < 3.28) return;
  const r = model.r, fitted = atriumHeatLayout(model)[floor];
  if (!fitted) return;
  const steel = ATRIUM_HEAT_STEEL, flange = ATRIUM_HEAT_FLANGE, palette = ATRIUM_HEAT_PALETTE,
    layer = `Infinite_Rinse_Atrium_Heat_L${floor+1}`,
    around = (a,y,d) => mesh.ringPoint(r-d,a,y),
    tube = (points,d,c) => drawAtriumServiceTube(mesh,points,d,c),
    spool = (points,d,c) => tube(atriumPipeElbows(points,1.08*d),d,c),
    wall = climbing ? planAtriumClimbing(model) : null,
    textileClear = (angle,y,half) => !wall || y > wall.top || angDist(angle,wall.pad.angle) > wall.width/(2*(r-1.6))+half;
  const sleeve = (angle,y,diameter,lip) =>
    tube([around(angle,y,-0.03),around(angle,y,0.10)],diameter+lip,flange);
  function bracket(a,b,y,depth,diameter) {
    const left = around(a,y,depth), right = around(b,y,depth),
      middle = drawingMix(left,right,0.5), drop = Math.min(0.07,diameter*0.36),
      stub = 0.04/Math.hypot(...sub(right,left));
    drawAssemblyMember(mesh,around((a+b)/2,y-drop,0.034),[middle[0],y-drop,middle[2]],0.065,steel);
    tube([drawingMix(left,right,0.5-stub),drawingMix(left,right,0.5+stub)],diameter+0.052,steel);
  }
  for (const [index,bay] of fitted.bays.entries()) {
    const {angle,width} = bay, {scale,seed,angleAt,pipes,register} = atriumHeatRoomAssembly(model,floor,index,bay),
      at = (x,y,d) => around(angleAt(x),base+y,d);
    if (pipes.length) {
      mesh.mark(layer, 'Parallel room supply and return with staggered elbows and wall sleeves');
      for (const {left,right,height,exit,depth,diameter,paint} of pipes) {
        spool([[left,height,-0.15],[left,height,depth],[right,height,depth],
          [right,exit,depth],[right,exit,-0.15]].map(p=>at(...p)),diameter,paint);
        sleeve(angleAt(left),base+height,diameter,0.10);
        sleeve(angleAt(right),base+exit,diameter,0.10);
        bracket(angleAt(left),angleAt(right),base+height,depth,diameter);
      }
      const {left,right,height,depth,diameter} = pipes[0], first = at(left,height,depth), last = at(right,height,depth),
        middle = (angleAt(left)+angleAt(right))/2, length = Math.hypot(...sub(last,first)), span = Math.min(0.64,length-0.63);
      if (index === 0 && floor % 3 !== 1 && span > 0.36 && textileClear(middle,base+height-0.53,(span/2+0.4)/r))
        drawAtriumFibre(mesh,layer,(t,h,d)=>{
          const p = drawingMix(first,last,0.57+t/length);
          return [p[0]-d*Math.cos(middle),p[1]+h,p[2]-d*Math.sin(middle)];
        },span,seed,diameter);
    }
    if (register) {
      mesh.mark(layer + '_Register', ['Wide slotted register', 'Round diffuser', 'Tall louvre', 'Twin grille'][seed%4]);
      drawAtriumRegister(mesh,at,angle,ATRIUM_HEAT_REGISTER.low,width*scale,seed%4);
    }
  }
  let hangingFibre = false;
  for (const {pipes,betweenRooms} of fitted.links) {
    const main = pipes[0], count = Math.ceil((main.end-main.start)*r/3.1),
      joints = Array.from({length:count-1},(_,i)=>main.start+(main.end-main.start)*(i+1)/count);
    for (const [i,{start,end,height,diameter}] of pipes.entries()) {
      const y = base+height, depth = ATRIUM_HEAT_MAIN.depth,
        stations = [start,...joints.filter(a=>a>start+0.24/r && a<end-0.24/r),end], n = stations.length-1,
        points = [around(start,y,-0.16), ...stations.map(a=>around(a,y,depth)), around(end,y,-0.16)],
        paint = i ? drawingMix(palette[(floor+3)%palette.length],steel,0.28) :
          palette[betweenRooms ? 1 : (floor+4)%palette.length];
      mesh.mark(layer + '_Main', i ? 'Parallel return turning into the wall at staggered sleeves' :
        betweenRooms ? 'Heat main connecting adjacent Infinite Rinse rooms' : 'Distribution main serving a long Infinite Rinse room');
      spool(points,diameter,paint);
      for (const angle of [start,end]) sleeve(angle,y,diameter,i ? 0.09 : 0.14);
      for (let j=0;j<n;j+=i ? 2 : 1) bracket(stations[j],stations[j+1],y,depth,diameter);
      if (!i && betweenRooms && floor > 0 && !hangingFibre) {
        const j = Math.floor(n/2), a = stations[j], b = stations[j+1], center = (a+b)/2,
          first = around(a,y,depth), last = around(b,y,depth), length = Math.hypot(...sub(last,first)),
          span = Math.min(1.22,length-0.60);
        if (span > 0.50 && textileClear(center,y-1.05,(span/2+0.55)/r)) {
          drawAtriumFibre(mesh,layer,(t,h,d)=>{
            const p = drawingMix(first,last,0.5+t/length);
            return [p[0]-d*Math.cos(center),p[1]+h,p[2]-d*Math.sin(center)];
          },span,(model.seed ?? 606)+floor,diameter,1.05);
          hangingFibre = true;
        }
      }
    }
  }
  const planter = atriumIrrigatedPlanter(model,floor,wall);
  if (planter) drawAtriumIrrigatedPlanter(mesh,model,planter,layer);
  // Assign each vertical link to its lower storey. Cutaways can leave the
  // connection out when its upper room is hidden.
  if (floor+1 >= visibleFloors) return;
  for (const {angle,toBase,diameter,inlet,outlet,depth:setback} of fitted.risers) {
    const y = base+inlet, high = toBase+outlet,
      points = [[y,-0.16],[y,setback],[high,setback],[high,-0.16]];
    mesh.mark(layer + '_Riser', 'Vertical heat connection between Infinite Rinse rooms');
    spool(points.map(([y,d])=>around(angle,y,d)),diameter,palette[(floor+2)%palette.length]);
    for (const level of [y,high]) sleeve(angle,level,diameter,0.13);
    const mid = toBase-0.42;
    drawAssemblyMember(mesh,around(angle,mid,0.025),around(angle,mid,setback),0.078,steel);
    tube([around(angle,mid-0.08,setback),around(angle,mid+0.08,setback)],diameter+0.10,steel);
  }
}
