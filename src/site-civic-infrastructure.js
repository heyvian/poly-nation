'use strict';

// Fit a pocket court alongside the lobby approach when it can serve the mapped theatre.
function fitPumphousePlaza(model, plan, registration, context) {
  if (!registration) return null;
  const reserved = [...siteDistrictReservedLand(model, plan), ...siteLobbyGroundRegions(plan.accesses),
    ...(plan.publicZones ?? []).map(zone => siteDistrictRegion(zone.bounds))],
    choices = [];
  for (const walk of plan.accesses) {
    const start = walk.nodes[0][0], end = walk.nodes.at(-1)[0];
    for (let station = start + 0.8; station <= end + 0.01; station += 0.8) {
      const origin = walk.at(station), distance = westVillagePumphouseDistance(origin, registration);
      if (distance > 30) continue;
      const level = siteWalkHeight(walk.nodes, station) + 0.018;
      for (const side of [-1, 1]) for (const [length, depth] of [[7.2, 5.7], [5.7, 4.6]]) {
        const at = (along, across) => siteLine(origin, walk.angle, side * (walk.width / 2 + across))(along),
          bounds = [at(-length / 2, 0), at(length / 2, 0), at(length / 2, depth), at(-length / 2, depth)],
          inner = [at(-length / 2, 1.15), at(length / 2, 1.15), bounds[2], bounds[3]],
          center = at(0, depth / 2), towardTheatre = westVillagePumphouseDistance(center, registration);
        if (towardTheatre >= distance || plan.water.overlapsFootprint(bounds, 0.45) ||
          context(bounds, level - 0.55, level + 2.45, false) ||
          inner.some(p => Math.abs(siteTerrainHeight(plan.terrain, ...p) - level) > 0.64) ||
          reserved.some(({ planes }) => trimDrawingFace(inner.map(([x,z]) => [x,0,z]), planes).length >= 3)) continue;
        choices.push({ at, origin, center, level, length, depth, angle: walk.angle, bounds,
          score: towardTheatre + (length < 7 ? 2.2 : 0) });
      }
    }
  }
  return choices.sort((a,b) => a.score - b.score)[0] ?? null;
}

function drawPumphousePlaza(mesh, plan, winter) {
  const plaza = plan.pumphousePlaza;
  if (!plaza) return;
  const { at, level, length, depth, angle, bounds } = plaza,
    paving = rgb(winter ? '#babcb2' : '#b6b39d'), timber = rgb('#9e805c'), frame = rgb('#546760'),
    p = (along, across, y = level) => { const [x,z] = at(along,across); return [x,y,z]; };
  mesh.mark('Site_Pumphouse_Arrival_Plaza', 'Theatre forecourt adjoining the lobby walk, with a clear route past the seating');
  const grade = bounds.map(([x,z]) => [x,siteTerrainHeight(plan.terrain,x,z)-0.04,z]),
    top = bounds.map(([x,z]) => [x,level,z]);
  mesh.quad(...top,paving);
  for (let i = 0; i < 4; i++) mesh.quad(top[i],top[(i+1)%4],grade[(i+1)%4],grade[i],paving);
  for (let station = -length / 2 + 1.1; station < length / 2 - 0.2; station += 1.1)
    mesh.line(p(station,0.08,level+0.002),p(station,depth,level+0.002),rgb('#a29f90'));

  mesh.mark('Site_Pumphouse_Plaza_Stage', 'Low timber platform for small outdoor performances, with seating clear of the through route');
  const [sx,,sz] = p(length / 2 - 1.23,depth / 2 + 0.44);
  mesh.box(sx,level,sz,1.64,0.18,2.55,angle,timber,true);
  mesh.mark('Site_Pumphouse_Plaza_Loose_Furniture', 'Freestanding chairs and a small table can be rearranged for different events');
  for (const [i,[along,across]] of [[-1.28,2.0],[-1.4,3.13],[-1.15,4.07],[-2.42,2.46],[-2.27,3.62]].entries()) {
    const [x,,z] = p(Math.max(along, -length/2 + 0.48),across),
      yaw = angle + (i % 3 - 1) * 0.24, atChair = (u,v) => siteLine([x,z],yaw,v)(u);
    mesh.box(x,level+0.43,z,0.48,0.056,0.47,yaw,i % 2 ? timber : rgb('#a17158'),true);
    for (const a of [-0.17,0.17]) for (const b of [-0.17,0.17]) {
      const [fx,fz] = atChair(a,b);
      mesh.box(fx,level,fz,0.032,a < 0 ? 0.86 : 0.45,0.032,yaw,frame);
    }
    const [bx,bz] = atChair(-0.188,0);
    mesh.box(bx,level+0.69,bz,0.05,0.16,0.46,yaw,timber,true);
  }
  const [tx,,tz] = p(-0.16,depth-0.62);
  mesh.box(tx,level, tz,0.058,0.61,0.058,angle,frame);
  mesh.box(tx,level+0.61,tz,0.49,0.052,0.46,angle,timber,true);
}

// Keep the groundwater study separate from public canal water and the greenhouse filter circuit.
function fitSiteRinseWells(model, plan, registration, network) {
  if (!registration || !plan.surface?.primaryCanal?.length) return null;
  const { position, terrain, water, surface } = plan, parcel = westVillageParcel(registration);
  const north = position[1], route = siteDistrictRoute(surface.primaryCanal),
    buried = Math.min(water.level - 2.5, plan.floor - 4.2),
    reserved = siteDistrictReservedLand(model, plan),
    inside = p => siteInsideOutline(p, parcel),
    candidates = [], count = 6, spacing = 4.6;
  for (let station = 3; station < route.length - 3; station += 2.7) {
    const { angle } = route.locate(station), side = Math.cos(angle) < 0 ? -1 : 1;
    for (const offset of [8, 10.5, 13.5, 17, 21, 26, 32, 39]) {
      const wellheads = Array.from({ length: count }, (_,i) => route.at(station + (i - (count - 1)/2) * spacing, side*offset)),
        clear = p => {
          const near = network?.nearest(p, 12);
          return p[1] > north - 4 && inside(p) && !water.overlaps(p, 1.2) &&
            (!near || near.distance > near.width / 2 + 0.7) &&
            !reserved.some(region => region.planes.every(plane => drawingDistance([p[0],0,p[1]],plane) <= 0));
        };
      if (!wellheads.every(clear)) continue;
      const middle = route.at(station,side*offset),
        score = Math.hypot(...sub(middle,position)) + offset * 0.8;
      candidates.push({ wellheads, score });
      break;
    }
  }
  const best = candidates.sort((a,b) => a.score-b.score)[0];
  if (!best) return null;
  const rooms = model.rooms.filter(room => room.id === 0).map(room => ({ room, f:room.f })),
    room = rooms.sort((a,b) => a.f-b.f || Math.sin((b.room.start+b.room.end)/2+plan.angle) -
      Math.sin((a.room.start+a.room.end)/2+plan.angle))[0],
    dry = plan.lowerRooms.filter(room => room.at((room.inner+room.outer)/2)[1] > north - model.R/2),
    service = dry.sort((a,b) => Math.sin(b.angle)-Math.sin(a.angle))[0],
    irAngle = room ? (room.room.start+room.room.end)/2+plan.angle : Math.PI/2,
    inward = Math.max(model.r + 1, model.R - 2.4),
    servicePoint = service ? service.at((service.outer+service.inner)/2) :
      Array.from({length:48},(_,i) => ({ angle:irAngle + Math.ceil(i/2)*(i%2 ? 1 : -1)*TAU/48 }))
        .map(({angle}) => siteLine(position,angle)(inward)).find(p => !water.overlaps(p, 1.15));
  if (!servicePoint) return null;
  const serviceY = service ? service.level + 0.61 : plan.floor - 1.80,
    combine = [servicePoint[0],serviceY,servicePoint[1]], roomY = plan.foundation + buildStorey(model,room?.f ?? 0).base + 0.45,
    ir = siteLine(position,irAngle)(room ? (room.room.r+room.room.R)/2 : inward), endpoint = [ir[0],roomY,ir[1]],
    takeoff = siteLine(servicePoint,plan.angle + Math.PI/2)(1.9);
  return { wellheads:best.wellheads, buried, combine, endpoint, takeoff, terrain };
}

function drawSiteRinseWells(mesh, plan) {
  const network = plan.rinseWells;
  if (!network) return;
  const { wellheads, buried, combine, endpoint, takeoff, terrain } = network,
    supply = rgb('#467b83'), returnPipe = rgb('#af785b'), steel = rgb('#637d76'), concrete = rgb('#b1b1a3'),
    pipe = (a,b,r,paint) => Math.hypot(...sub(a,b)) > 0.015 && drawAtriumServiceTube(mesh,[a,b],r*2,paint,10),
    head = (p,y) => [p[0],y,p[1]];
  mesh.mark('Site_Infinite_Rinse_North_Injection_Wellheads','North-side groundwater injection row, with capped valves over the buried header');
  for (const p of wellheads) {
    const grade = siteTerrainHeight(terrain,...p);
    mesh.box(p[0],grade-0.09,p[1],0.85,0.18,0.85,0,concrete,true);
    pipe(head(p,grade+0.07),head(p,grade+0.64),0.105,supply);
    pipe(head(p,grade+0.58),head(p,grade+0.66),0.17,steel);
    pipe(head(p,grade+0.37),[p[0]+0.23,grade+0.37,p[1]],0.07,steel);
  }
  mesh.mark('Site_Infinite_Rinse_Buried_Injection_Header','Study routing below grade, separate from the public waterways');
  for (const [i,p] of wellheads.entries()) {
    pipe(head(p,buried-1.1),head(p,siteTerrainHeight(terrain,...p)+0.12),0.08,supply);
    if (i) pipe(head(wellheads[i-1],buried),head(p,buried),0.15,supply);
  }
  mesh.mark('Site_Infinite_Rinse_Lower_Core_Recovery','Separate groundwater recovery risers and manifold feeding the Infinite Rinse core');
  for (const [i, offset] of [-0.44,0.44].entries()) {
    const foot = [takeoff[0]+offset,buried-1.32-i*0.24,takeoff[1]],
      low = [foot[0],buried-0.4,foot[2]],
      turn = [combine[0]+offset,low[1],combine[2]],
      top = [turn[0],combine[1],turn[2]];
    pipe(foot,low,0.125,returnPipe);
    pipe(low,turn,0.125,returnPipe);
    pipe(turn,top,0.125,returnPipe);
    pipe(head([top[0],top[2]],top[1]-0.25),head([top[0],top[2]],top[1]-0.13),0.18,steel);
    pipe(top,combine,0.115,returnPipe);
  }
  const feed = [combine[0],buried,combine[2]], inlet = head(wellheads[Math.floor(wellheads.length/2)],buried);
  mesh.mark('Site_Infinite_Rinse_Buried_Injection_Feed','The treated-water feed leaves the lower service area below the ground and canals');
  pipe(inlet,feed,0.145,supply);
  pipe(feed,[combine[0],combine[1]-0.14,combine[2]],0.145,supply);
  mesh.mark('Site_Infinite_Rinse_Lower_Core_Recovery','Recovery riser continues to the assigned Infinite Rinse room');
  const riser = [endpoint[0],combine[1],endpoint[2]];
  if (Math.hypot(...sub(riser,combine)) > 0.03) pipe(combine,riser,0.17,returnPipe);
  pipe(riser,endpoint,0.155,returnPipe);
}
