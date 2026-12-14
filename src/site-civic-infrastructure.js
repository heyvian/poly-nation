'use strict';

// Fit a pocket court alongside the lobby approach when it can serve the mapped theatre.
function fitPumphousePlaza(model, plan, registration, context) {
  if (!registration) return null;
  const reserved = [...siteDistrictReservedLand(model, plan), ...siteLobbyGroundRegions(plan.accesses),
    ...(plan.publicZones ?? []).flatMap(zone=>[zone.bounds,zone.link?.outline].filter(Boolean).map(siteDistrictRegion))],
    choices = [];
  for (const walk of plan.accesses) {
    const start = walk.nodes[0][0], end = walk.nodes.at(-1)[0];
    for (let station = start + 0.8; station <= end + 0.01; station += 0.8) {
      const origin = walk.at(station), distance = westVillagePumphouseDistance(origin, registration);
      if (distance > 30) continue;
      const level = siteWalkHeight(walk.nodes, station) + 0.018;
      for (const side of [-1, 1]) for (const [length, depth] of [[7.2, 5.7], [5.7, 4.6]]) {
        if (station - length/2 < start || station + length/2 > end) continue;
        const at = (along, across) => siteLine(origin, walk.angle, side * (walk.width / 2 + across))(along),
          bounds = [at(-length / 2, 0), at(length / 2, 0), at(length / 2, depth), at(-length / 2, depth)],
          inner = [at(-length / 2, 1.15), at(length / 2, 1.15), bounds[2], bounds[3]],
          center = at(0, depth / 2), towardTheatre = westVillagePumphouseDistance(center, registration);
        if (towardTheatre >= distance || plan.water.overlapsFootprint(bounds, 0.45) ||
          context(bounds, level - 0.55, level + 2.45, false) ||
          reserved.some(({ planes }) => trimDrawingFace(inner.map(([x,z]) => [x,0,z]), planes).length >= 3)) continue;
        // Extend the walk's profile across the forecourt so the whole shared edge stays flush.
        const count = Math.ceil(length / 0.65), stations = [
          ...Array.from({length:count+1},(_,i)=>length*(i/count-.5)),
          ...walk.nodes.map(([s])=>s-station).filter(s=>Math.abs(s)<length/2)
        ].sort((a,b)=>a-b).filter((s,i,list)=>!i || s-list[i-1] > 1e-6),
          height = along => siteWalkHeight(walk.nodes, station + along) + 0.018,
          poorGrade = stations.some(along=>[0,.25,.5,.75,1].some(offset=>{
            const exposed = height(along) - siteTerrainHeight(plan.terrain,...at(along,depth*offset));
            return exposed < -.35 || exposed > .64;
          }));
        if (poorGrade) continue;
        choices.push({ at, height, stations, origin, center, level, length, depth, side, angle:walk.angle, bounds,
          score:towardTheatre + (length<7 ? 2.2 : 0) });
      }
    }
  }
  return choices.sort((a,b) => a.score - b.score)[0] ?? null;
}

function drawPumphousePlaza(mesh, plan, winter) {
  const plaza = plan.pumphousePlaza;
  if (!plaza) return;
  const { at, height, stations, length, depth, side, angle } = plaza,
    paving = rgb(winter ? '#babcb2' : '#b6b39d'), timber = rgb('#9e805c'), frame = rgb('#546760'),
    p = (along, across, offset = 0) => { const [x,z] = at(along,across); return [x,height(along)+offset,z]; },
    grade = ([x,y,z]) => {
      const level = siteTerrainHeight(plan.terrain,x,z);
      return [x,level > y ? level+.025 : level-.04,z];
    },
    skirt = (a,b) => mesh.quad(a,b,grade(b),grade(a),paving);
  mesh.mark('Site_Pumphouse_Arrival_Plaza', 'Theatre forecourt adjoining the lobby walk, with a clear route past the seating');
  for (let i=1;i<stations.length;i++) {
    const a=stations[i-1], b=stations[i], nearA=p(a,0), nearB=p(b,0), farB=p(b,depth), farA=p(a,depth);
    if (side > 0) mesh.quad(nearA,farA,farB,nearB,paving);
    else mesh.quad(nearA,nearB,farB,farA,paving);
    skirt(farB,farA);
  }
  skirt(p(-length/2,depth),p(-length/2,0));
  skirt(p(length/2,0),p(length/2,depth));
  for (let station = -length / 2 + 1.1; station < length / 2 - 0.2; station += 1.1)
    mesh.line(p(station,0.08,0.002),p(station,depth,0.002),rgb('#a29f90'));

  mesh.mark('Site_Pumphouse_Plaza_Stage', 'Low timber platform for small outdoor performances, with seating clear of the through route');
  const [sx,sy,sz] = p(length / 2 - 1.28,depth / 2 + 0.44);
  mesh.box(sx,sy-.07,sz,1.64,0.25,2.55,angle,timber,true);
  mesh.mark('Site_Pumphouse_Plaza_Loose_Furniture', 'Freestanding chairs and a small table can be rearranged for different events');
  for (const [i,[along,across]] of [[-1.28,2.0],[-1.4,3.13],[-1.15,4.07],[-2.42,2.46],[-2.27,3.62]].entries()) {
    const [x,level,z] = p(Math.max(along, -length/2 + 0.48),across),
      yaw = angle + (i % 3 - 1) * 0.24, atChair = (u,v) => siteLine([x,z],yaw,v)(u);
    mesh.box(x,level+0.43,z,0.48,0.056,0.47,yaw,i % 2 ? timber : rgb('#a17158'),true);
    for (const a of [-0.17,0.17]) for (const b of [-0.17,0.17]) {
      const [fx,fz] = atChair(a,b);
      mesh.box(fx,level-.025,fz,0.032,a < 0 ? 0.885 : 0.475,0.032,yaw,frame);
    }
    const [bx,bz] = atChair(-0.188,0);
    mesh.box(bx,level+0.69,bz,0.05,0.16,0.46,yaw,timber,true);
  }
  const [tx,ty,tz] = p(-0.16,depth-0.62);
  mesh.box(tx,ty,tz,0.058,0.61,0.058,angle,frame);
  mesh.box(tx,ty+0.61,tz,0.49,0.052,0.46,angle,timber,true);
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

const SITE_RINSE_BANK_FEED = '#345f95';

// Take the southern edge of the digitized Bow River triangles across the study.
function westVillageNorthBank() {
  const [left,top,right,bottom] = WEST_VILLAGE_PLAN.limits, bank = [];
  for (let x=left+5;x<right-5;x+=4) {
    let y = -Infinity;
    for (const face of WEST_VILLAGE_WATER.river) for (let i=0;i<6;i+=2) {
      const j = (i+2)%6, a = face[i], b = face[j];
      if (a===b || x<Math.min(a,b) || x>Math.max(a,b)) continue;
      y = Math.max(y,face[i+1]+(face[j+1]-face[i+1])*(x-a)/(b-a));
    }
    if (y>=top && y<bottom-7) bank.push([x,y]);
  }
  // Narrow slivers where the reference triangles meet bridges and the
  // meander can spike beyond the continuous river edge. Follow the local median.
  return bank.map(([x,y],i)=>{
    if (i<6 || i>=bank.length-6) return [x,y];
    const nearby = bank.slice(i-6,i+7).map(p=>p[1]).sort((a,b)=>a-b);
    return [x,nearby[6]];
  });
}

// In-pipe monuments follow the registered northern shore. Vary the height,
// keeping a common landward alignment and moving along it to clear crossings.
function fitSiteRinseMonuments(model, plan, registration, context) {
  if (!registration || !plan.surface?.existing?.length) return null;
  const [left,top,right,bottom] = WEST_VILLAGE_PLAN.limits,
    inStudy = point=>{const [x,y] = westVillageToPage(point,registration); return x>=left && x<=right && y>=top && y<=bottom;},
    bank = siteDistrictRoute(westVillageNorthBank().map(point=>westVillageToGround(point,registration))),
    water = siteFoundationWater(plan.surface,bank.at(bank.length*.5),bank.length+18),
    occupied = siteDistrictIndex([...siteDistrictReservedLand(model,plan),...siteLobbyGroundRegions(plan.accesses),
      ...(plan.rinseWells?.wellheads ?? []).map(point=>siteDistrictRegion(siteFootprintAt(point,2.7)))]),
    types = [
      {height:10.6,head:3.55,radius:.75,color:'#a76478',band:'#ddb18c'},
      {height:8.6,head:3.05,radius:.66,color:'#6f948b',band:'#bdc494'},
      {height:13.3,head:4.05,radius:.91,color:'#7a649d',band:'#c7a7cf'},
      {height:6.8,head:2.55,radius:.59,color:'#b28254',band:'#e7c491'}
    ], towers = [], count = Math.max(3,Math.ceil(bank.length/39.5));
  // Group the visible pipes at service intervals. Each pair leaves room for
  // access along the bank while connecting to the same buried collector.
  const pairs = Array.from({length:count},(_,group)=>[-4.2,4.2].map((spread,i)=>({
    group, nominal:bank.length*(group+.5)/count+spread,
    type:types[(group*3+i)%types.length]
  }))).flat();
  for (const {group,nominal,type:profile} of pairs) {
    const type = {...profile,height:profile.height*1.24,head:profile.head*1.23,radius:profile.radius*1.27};
    let tower;
    for (const setback of [5.4,7.5,9.6,11.7,13.8]) {
      for (const shift of [0,-2,2,-4,4,-7,7,-11,11,-16,16]) {
        const station = nominal+shift, edge = bank.at(station), {angle} = bank.locate(station),
          landward = westVillageToPage(siteLine(edge,angle,3)(0),registration)[1] >
            westVillageToPage(edge,registration)[1] ? 1 : -1,
          point = siteLine(edge,angle,landward*setback)(0),
          bounds = siteFootprintAt(point,2*type.radius+1.1,2*type.radius+1.1,angle),
          region = siteDistrictRegion(bounds), face = bounds.map(([x,z])=>[x,0,z]),
          levels = [...bounds,point].map(p=>siteTerrainHeight(plan.terrain,...p)),
          base = Math.min(...levels)-.14, level = Math.max(...levels)+.05;
        if (station < 3 || station > bank.length-3 || station-(towers.at(-1)?.station ?? -Infinity) < (group===towers.at(-1)?.group ? 5.6 : 18) ||
            level-base > 1.85 || water.overlapsFootprint(bounds) ||
            !bounds.every(inStudy) || context(bounds,base,level+type.height+.85) ||
            occupied(region).some(({planes})=>trimDrawingFace(face,planes).length>=3)) continue;
        tower = { ...type, height:type.height+(group%5)*.15, point, bounds, base, level, station, setback, angle, group };
        break;
      }
      if (tower) break;
    }
    if (tower) towers.push(tower);
  }
  if (!towers.length) return null;
  const service = plan.rinseWells, buried = Math.min(plan.water.level-2.4,
    (service?.buried ?? plan.floor-4.2)-.78,...towers.map(tower=>tower.base-1.2)),
    header = towers.map(({point:[x,z]})=>[x,buried,z]);
  // Keep this incoming line separate from the lower-core groundwater manifold.
  const core = service ? [service.combine[0]-.73,service.combine[1]-.28,service.combine[2]+.86] : null;
  const branch = core && header.reduce((nearest,point)=>Math.hypot(point[0]-core[0],point[2]-core[2]) <
    Math.hypot(nearest[0]-core[0],nearest[2]-core[2]) ? point : nearest);
  const feed = branch ? [branch,[core[0],buried,core[2]],core] : [];
  return { towers, header, feed, buried };
}

function siteRinseMonumentVolumes(monuments) {
  return (monuments?.towers ?? []).map(({bounds,base,level,height})=>({
    ...siteDistrictRegion(bounds), low:base, high:level+height+.85
  }));
}

function siteRinseMonumentFooting({level,radius}) {
  return { top:level+.035, radius:radius*.255+1.085 };
}

function drawSiteRinseMonuments(mesh, monuments, includes = () => true) {
  for (const [index,tower] of (monuments?.towers ?? []).entries()) {
    if (!includes(tower)) continue;
    mesh.mark('Site_Infinite_Rinse_Monument_Towers',`North-bank cattail in-pipe ${index+1}`);
    drawSiteRinseCattail(mesh,tower,siteRinseMonumentFooting(tower));
  }
}

function drawSiteRinseCattail(mesh, tower, footing) {
  const studio = globalThis.polyNationNativeLife === true, count = studio ? 64 : 24,
    sleeve = rgb('#566e6c'), steel = rgb('#657d74'), concrete = rgb('#b5b3a5'),
    {point:[x,z],base,level,height,head,radius,color,band} = tower,
    top = level+height, bottom = top-head, tint = rgb(color), accent = rgb(band),
    tube = (a,b,d,paint)=>drawAtriumServiceTube(mesh,[[x,a,z],[x,b,z]],d,paint,studio ? 48 : 16,null,studio),
    profile = [[0,.20],[.045,.55],[.12,.87],[.20,.98],[.37,1],[.44,.997],[.47,.997],
      [.63,.985],[.66,.98],[.80,.94],[.90,.81],[.966,.58],[1,.20]],
    directions = Array.from({length:count+1},(_,i)=>[Math.cos(i*TAU/count),Math.sin(i*TAU/count)]),
    rings = profile.map(([fraction,ratio])=>directions.map(([c,s])=>[x+ratio*radius*c,bottom+fraction*head,z+ratio*radius*s])),
    normals = studio ? profile.map((_,i)=>{
      const [from,inner] = profile[Math.max(0,i-1)], [to,outer] = profile[Math.min(i+1,profile.length-1)],
        slope = (outer-inner)*radius/((to-from)*head);
      return directions.map(([c,s])=>unit([c,-slope,s]));
    }) : null;
  tube(base,footing.top,footing.radius*2,concrete);
  tube(footing.top-.02,bottom+.06,radius*.51,steel);
  tube(footing.top-.02,footing.top+.115,radius*.77,sleeve);
  tube(bottom-.17,bottom+.035,radius*.64,sleeve);
  tube(top-.015,top+.59,radius*.24,sleeve);
  tube(top+.52,top+.62,radius*.30,steel);
  for (let j=0;j<count;j++) {
    const k = j+1;
    mesh.tri([x,bottom,z],rings[0][j],rings[0][k],sleeve);
    mesh.tri([x,top,z],rings.at(-1)[k],rings.at(-1)[j],sleeve);
    for (let i=1;i<rings.length;i++) {
      const paint = i===6 || i===8 ? accent : tint.map(value=>value*(!studio && j%6===0 ? .84 : i<3 || i>10 ? .93 : 1));
      if (!normals) mesh.quad(rings[i-1][k],rings[i-1][j],rings[i][j],rings[i][k],paint);
      else for (const [row,column] of [[i-1,k],[i-1,j],[i,j],[i-1,k],[i,j],[i,k]])
        mesh.solid.push(...rings[row][column],...normals[row][column],...paint,1);
    }
  }
}

function siteRinseFlowArrow(feed, size = 4) {
  if (feed.length<2) return [];
  const [x,,z] = feed[0], [u,,v] = feed[1], run = Math.hypot(u-x,v-z);
  if (run < 1.5*size) return [];
  const angle = Math.atan2(v-z,u-x), centre = [(x+u)*.5,(z+v)*.5];
  return [siteLine(centre,angle,size*.35)(-size*.53),siteLine(centre,angle)(size*.42),
    siteLine(centre,angle,-size*.35)(-size*.53)];
}

function drawSiteRinseBankFeed(mesh, monuments) {
  if (!monuments) return;
  const {towers,header,feed,buried} = monuments, blue = rgb(SITE_RINSE_BANK_FEED);
  mesh.mark('Site_Infinite_Rinse_North_Bank_Collection','North-bank in-pipes and buried collection header');
  for (const {point:[x,z],base,radius} of towers)
    drawAtriumServiceTube(mesh,[[x,buried,z],[x,base+.045,z]],radius*.36,blue,12);
  if (header.length>1) drawAtriumServiceTube(mesh,atriumPipeElbows(header,.75),.43,blue,14);
  if (!feed.length) return;
  mesh.mark('Site_Infinite_Rinse_Bank_Feed_To_Core','Incoming bank-side conveyance to the lower Poly Nation treatment rooms');
  drawAtriumServiceTube(mesh,atriumPipeElbows(feed,.55),.51,blue,14);
}
