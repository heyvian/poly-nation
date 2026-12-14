'use strict';

function siteLobbyGroundRegions(accesses) {
  return accesses.flatMap(access => {
    const areas = [], end = access.nodes.at(-1)[0],
      bounds = (from, to, width) => siteFootprintAt(access.at((from + to) / 2), width, to - from, access.angle);
    areas.push(bounds(access.threshold, end, access.width + 1.4));
    for (const [, court] of access.courts ?? [])
      areas.push(bounds(court.courtStart, court.end, court.courtWidth + 1.2));
    if (access.districtTie?.outline) areas.push(access.districtTie.outline);
    return areas.map(siteDistrictRegion);
  });
}

// Let the branch edge turn into the receiving edge with a rounded apron.
function sitePathApron(distance, radius) {
  if (!radius || distance >= radius) return 0;
  const progress = clamp(1 - distance / radius, 0, 1);
  return radius * (1 - Math.sqrt(1 - progress ** 2));
}

function sitePublicPathLink(a, b, width, terrain, water, context, low = null, targetLevel = null, {
  startHeading, departureEdge, arrival
} = {}) {
  const grade = p => siteTerrainHeight(terrain, ...p), start = low ?? grade(a) + SITE_PATH_SURFACE,
    target = targetLevel ?? grade(b) + SITE_PATH_SURFACE, length = Math.hypot(...sub(b, a));
  if (length < 0.20) return !water.overlaps(b) && Math.abs(start - target) <= 0.08 ? { joined: true } : null;
  const intoPath = arrival && Number.isFinite(arrival.heading) && Math.hypot(...sub(b,arrival.point)) < 0.12,
    along = intoPath && [Math.cos(arrival.heading),Math.sin(arrival.heading)],
    normal = along && [-along[1],along[0]], side = normal && Math.sign(dot(sub(a,b),normal)),
    cap = intoPath && arrival.edges && (arrival.first && arrival.t < 0.001 && dot(sub(b,a),along)>0.18 ? 0 :
      arrival.last && arrival.t > 0.999 && dot(sub(a,b),along)>0.18 ? 1 : null),
    atCap = cap === 0 || cap === 1,
    edge = atCap ? arrival.edges.map(edge=>edge[cap]) : intoPath && side && (arrival.edges?.[side > 0 ? 1 : 0] ??
      [-1,1].map(end => b.map((value,i)=>value+side*normal[i]*arrival.width/2+end*along[i]*width))),
    end = edge && drawingMix(...edge,!atCap && arrival.edges ? arrival.t : 0.5),
    edgeRun = end && Math.hypot(...sub(end,a)),
    inward = atCap ? along.map(value=>cap ? -value : value) : end && unit(sub(b,end)),
    canMeetEdge = edgeRun >= 0.25 && dot(sub(end,a),inward) > 0.14;
  const candidates = canMeetEdge ? [{ point:end,seam:edge },{ point:b }] : [{ point:b }];
  for (const { point, seam } of candidates) {
    const run = Math.hypot(...sub(point,a)), forward = unit(sub(point,a)),
      angle = Math.atan2(forward[1],forward[0]), across = [-forward[1],forward[0]],
      high = seam && arrival.level == null ? grade(point) + SITE_PATH_SURFACE : target,
      handle = Math.min(run*0.28,width*0.72+0.35),
      departure = Number.isFinite(startHeading) && [Math.cos(startHeading),Math.sin(startHeading)],
      from = departure && dot(departure,forward) > 0.36 ? departure : forward,
      apron = (span, center) => span ? Math.max(0,Math.min(width*0.76,run*0.42,
        ...span.map(p=>Math.hypot(...sub(p,center))-width/2))) : 0,
      startApron = from === departure ? apron(departureEdge,a) : 0,
      endApron = seam && !atCap ? apron(seam,point) : 0;
    if (Math.abs(start-high) > run*0.05+0.07) continue;
    const reaches = [handle,Math.min(run*0.42,width*1.5+0.65),0],
      finishes = startApron > 0.18 || endApron > 0.18 ? [true,false] : [false],
      options = finishes.flatMap(rounded => reaches.map(reach => ({ reach,rounded })));
    for (const { reach,rounded } of options) {
      const exit = reach && seam ? inward : forward, length = reach || run/3,
        p = a.map((value,i)=>value+(reach ? from : forward)[i]*length),
        q = point.map((value,i)=>value-exit[i]*length),
        count = Math.max(2,Math.ceil((run+2*reach)/(rounded ? 0.40 : 1.15))),
        points = Array.from({length:count+1},(_,i)=>{
          const fraction = i/count, t = rounded ? 0.65*fraction + 0.175*(1-Math.cos(Math.PI*fraction)) : fraction,
            u=1-t;
          return a.map((value,j)=>u*u*u*value+3*u*u*t*p[j]+3*u*t*t*q[j]+t*t*t*point[j]);
        }),
        route = siteDistrictRoute(points), {rails} = siteDistrictPathBoundary({points,width}),
        stations = [0,...route.segments.map(({to})=>to)];
      if (rails.length !== points.length) continue;
      if (from === departure)
        rails[0] = [-1,1].map(sign=>[a[0]-departure[1]*sign*width/2,a[1]+departure[0]*sign*width/2]);
      if (seam) {
        const tangent = unit(sub(seam[1],seam[0])),
          direction = dot(tangent,rails.at(-1)[1].map((value,i)=>value-point[i])) >= 0 ? 1 : -1;
        rails[count] = [-1,1].map(sign=>point.map((value,i)=>value+tangent[i]*sign*direction*width/2));
      }
      if (rounded) for (const [i, station] of stations.entries()) {
        const extra = sitePathApron(station,startApron)+sitePathApron(route.length-station,endApron);
        if (extra > 0) rails[i] = rails[i].map(p=>drawingMix(points[i],p,1+extra*2/width));
      }
      const surface = points.map((center,i)=>{
          const blend = seam ? clamp(1-(route.length-stations[i])/Math.min(1.8,run),0,1) : 0;
          return rails[i].map(pointOnEdge=>{
            const level = start+(high-start)*stations[i]/route.length,
              crossfall = arrival?.level == null ? (grade(pointOnEdge)-grade(center))*blend : 0;
            return [pointOnEdge[0],level+crossfall,pointOnEdge[1]];
          });
        });
      if (surface.some(sides=>sides.some(([x,y,z])=>Math.abs(y-grade([x,z])) > 0.72))) continue;
      const coords = rails.flat().map(pos=>[dot(sub(pos,a),forward),dot(sub(pos,a),across)]),
        xs = coords.map(([x])=>x), zs = coords.map(([,z])=>z),
        min = [Math.min(...xs),Math.min(...zs)], max = [Math.max(...xs),Math.max(...zs)],
        outline = siteFootprintAt(siteLine(a,angle,(min[1]+max[1])/2)((min[0]+max[0])/2),max[1]-min[1],max[0]-min[0],angle);
      const patches = rails.slice(1).map(([left,right],i)=>[rails[i][0],left,right,rails[i][1]]);
      if (patches.some(patch=>patch.some(([x,z],i)=>{
        const [u,v] = patch[(i+1)%4], [s,t] = patch[(i+2)%4];
        return (u-x)*(t-v)-(v-z)*(s-u) < -0.0001;
      }) || water.overlapsFootprint(patch) ||
        context?.(patch,Math.min(start,high)-0.14,Math.max(start,high)+2.55,false))) continue;
      const walk = points.map(([x,z],i)=>[x,start+(high-start)*stations[i]/route.length,z]);
      if (seam && !atCap) walk.push([b[0],target,b[1]]);
      return { joined:true,a,b:point,low:start,high,width,outline,surface,walk,terrain };
    }
  }
  return null;
}

function sitePathLinkPoints(tie) {
  if (tie?.walk) return tie.walk;
  if (!tie?.a) return [];
  return [[tie.a[0],tie.low+0.012,tie.a[1]],[tie.b[0],tie.high+0.009,tie.b[1]]];
}

// Start on a usable terrace face and leave space at its corners.
function siteTerracePathEntry(bounds, center, destination) {
  let best = null;
  for (const [i,a] of bounds.entries()) {
    const b = bounds[(i+1)%bounds.length], middle = drawingMix(a,b,.5),
      tangent = unit(sub(b,a)), outward = unit(sub(middle,center)), room = Math.hypot(...sub(b,a))*.22;
    if (dot(sub(destination,middle),outward) < 0.12) continue;
    const offset = clamp(dot(sub(destination,middle),tangent)*0.42,-room,room),
      point = middle.map((value,j)=>value+tangent[j]*offset), score = Math.hypot(...sub(destination,point));
    if (!best || score < best.score) best = { point, score, startHeading:Math.atan2(outward[1],outward[0]), departureEdge:[a,b] };
  }
  return best;
}

// A district route can pass through the atrium where it can reconnect to the same network at both lobbies.
function siteAtriumDistrictReroute(plan, network, context) {
  if (!network || plan.accesses.length !== 2 || plan.moat || plan.anchor && !plan.groundCanalBridge) return null;
  const { accesses, terrain, water, position } = plan, choices = [];
  for (const path of network.paths) {
    const route = siteDistrictRoute(path.points);
    if (!route.length || path.width > 14) continue;
    const closest = (access) => {
      const last = access.nodes.at(-1)[0], start = access.nodes[0][0];
      let best = null;
      for (let station = start + 2.0; station <= last + 0.01; station += 2.2) {
        const from = access.at(station), low = siteWalkHeight(access.nodes, station);
        for (const part of route.segments) {
          const segment = [part.at(part.from), part.at(part.to)],
            { nearest, distance } = canalWalkDistance(from, segment);
          if (distance > 17 || best && distance >= best.distance) continue;
          if (Math.hypot(...sub(nearest, position)) < plan.radius + 1.1) continue;
          const tie = sitePublicPathLink(from, nearest, Math.min(3.2, access.width, path.width), terrain, water, context, low);
          if (!tie) continue;
          best = { tie: { ...tie, station }, distance, station: part.from + Math.hypot(...sub(nearest, segment[0])) };
        }
      }
      return best;
    };
    const ends = accesses.map(closest);
    if (!ends.every(Boolean)) continue;
    const [from, to] = ends.map(end => end.station).sort((a, b) => a - b);
    if (to - from < plan.radius * 1.45 || from < 3 || to > route.length - 3) continue;
    const count = Math.ceil((to - from) / 3),
      hits = Array.from({ length: count + 1 }, (_, i) => route.at(from + (to - from) * i / count));
    if (!hits.some(point => Math.hypot(...sub(point, position)) < plan.atriumRadius * 0.75)) continue;
    // Keep the other branches at a junction. A donor with a branch between
    // its two banks needs a separate junction design before it can be replaced.
    const disconnected = hits.some((p, i) => {
      if (i < 3 || i > count - 3 || Math.hypot(...sub(p, position)) > plan.radius + 4) return false;
      const other = network.nearest(p, 0.75, path.id);
      return other && Math.abs(Math.sin(other.heading - route.locate(from + (to - from) * i / count).angle)) > 0.38;
    });
    if (!disconnected) choices.push({ id: path.id, from, to, ends, cost: ends[0].distance + ends[1].distance });
  }
  return choices.sort((a, b) => a.cost - b.cost)[0] ?? null;
}

function siteAtriumPublicWalk(model, plan) {
  const { axis, ringRadius } = model.greenhouse, from = axis + plan.angle,
    c = Math.cos(from), s = Math.sin(from),
    at = (distance, offset = 0) => [plan.position[0] + distance * c - offset * s, plan.floor + 0.015,
      plan.position[1] + distance * s + offset * c];
  return [at(model.R - 0.05), at(model.r), at(ringRadius),
    ...Array.from({ length: 12 }, (_, i) => {
      const turn = (i + 1) * Math.PI / 12;
      return at(ringRadius * Math.cos(turn), ringRadius * Math.sin(turn));
    }), at(-model.r), at(-model.R + 0.05)];
}

// Give the climbing wall a public arrival off the connected ground network.
function siteClimbingPlaza(model, plan, network, context) {
  const climb = model.feature.climbing;
  if (!climb || !network || plan.moat) return null;
  const { water, terrain, position } = plan, angle = climb.angle + plan.angle, at = siteLine(position, angle),
    start = Math.max(model.R + 0.32, climb.face - 0.26),
    mouth = model.plaza.mouth, limit = Math.min(mouth + 13, plan.runway?.radii[0] - 2.4 || Infinity),
    width = Math.min(7.4, climb.width * 0.62 + 1.65);
  if (limit < start + 5) return null;
  const reserved = siteDistrictIndex(siteDistrictReservedLand(model,plan));
  const obstruction = (points, low, high) => context?.(points,low,high,false) ||
    reserved(siteDistrictRegion(points)).some(({planes}) =>
      trimDrawingFace(points.map(([x,z])=>[x,0,z]),planes).length >= 3);
  let lateral = null;
  for (let end = limit; end > start + 4; end -= 2) {
    const center = at((start + end) / 2), bounds = siteFootprintAt(center, width, end - start, angle);
    if (water.overlapsFootprint(bounds) || context?.(bounds, -Infinity, Infinity, false)) continue;
    const nodes = [[start, siteTerrainHeight(terrain, ...at(start)) + 0.06]];
    for (let station = start + 1.65; station < end; station += 1.65)
      nodes.push([station, siteTerrainHeight(terrain, ...at(station)) + 0.075]);
    const ground = siteTerrainHeight(terrain, ...at(end)) + 0.085;
    nodes.push([end, ground]);
    const near = network.nearest(at(end), 22),
      tie = near ? sitePublicPathLink(at(end), near.point, 3.05, terrain, water, context, ground, near.level,
        {startHeading:angle,arrival:near}) : null;
    if (tie) return { center, bounds, at, angle, width, nodes, start, end, tie };
    if (lateral) continue;
    // A short landing at the wall can turn toward a lobby walk where the radial line meets a bridge or other work.
    const entryStation = end-1.65, height = siteWalkHeight(nodes,entryStation);
    for (const entrySide of [-1,1]) {
      const entry = siteLine(position,angle,entrySide*width/2)(entryStation), heading = angle+entrySide*Math.PI/2,
        arrival = network.nearest(entry,22);
      if (!arrival || dot(sub(arrival.point,entry),[Math.cos(heading),Math.sin(heading)]) <= 0) continue;
      const sideTie = sitePublicPathLink(entry,arrival.point,2.55,terrain,water,obstruction,height,arrival.level,
        {startHeading:heading,arrival});
      if (sideTie) {
        lateral = { center, bounds, at, angle, width, nodes, start, end, tie:sideTie, entryStation, entrySide };
        break;
      }
    }
  }
  return lateral;
}

// Outdoor destinations can join a surviving district path or a graded lobby approach.
function sitePublicApproachNetwork(plan, district) {
  const approaches = plan.accesses.filter(access => access.districtTie?.joined).flatMap((access,i) =>
    access.nodes.slice(1).map(([b,y],j) => {
      const [a,low] = access.nodes[j];
      return { a:access.at(a), b:access.at(b), low, y, heading:access.angle, width:access.width, id:`lobby-${i}` };
    }));
  return { nearest(p, reach, except = null) {
    let best = district.nearest(p,reach,except);
    for (const { a,b,low,y,heading,width,id } of approaches) {
      if (id === except) continue;
      const { nearest, distance } = canalWalkDistance(p,[a,b]);
      if (distance > reach || distance >= (best?.distance ?? Infinity)) continue;
      const t = Math.hypot(...sub(nearest,a))/Math.max(1e-6,Math.hypot(...sub(b,a)));
      best = { point:nearest,distance,width,heading,id,level:low+(y-low)*t };
    }
    return best;
  } };
}

function sitePublicRealm(model, plan, registration, network, context) {
  if (!registration || !network || !model.plaza?.zones.length) return [];
  const { position, angle, terrain, water } = plan,
    limit = plan.runway ? model.crane.tower + 20 : plan.moat ? plan.moat.inner - 1.0 : model.plaza.outer,
    start = model.plaza.mouth + 3.1, occupied = siteDistrictReservedLand(model, plan),
    reserved = [...occupied, ...siteLobbyGroundRegions(plan.accesses),
      ...(plan.climbingPlaza ? [siteDistrictRegion(plan.climbingPlaza.bounds)] : []),
      ...(plan.gantryBoarding?.tie?.outline ? [siteDistrictRegion(plan.gantryBoarding.tie.outline)] : [])],
    within = p => westVillageInside(westVillageToPage(p, registration)),
    collision = (corners, regions) => {
      const points = corners.map(([x, z]) => [x, 0, z]);
      return regions.some(({ planes }) => trimDrawingFace(points, planes).length >= 3);
    };
  const zones = [],
    sorted = [...model.plaza.zones].sort((a, b) => Number(/volleyball|pickleball/.test(b.kind)) - Number(/volleyball|pickleball/.test(a.kind)));
  function fit(center, heading, width, depth, sport) {
    const bounds = siteFootprintAt(center, width + 0.6, depth + 0.6, heading),
      distance = bounds.map(p => Math.hypot(...sub(p, position)));
    if (Math.max(...distance) > limit || Math.min(...distance) < start - 5.6 || !bounds.every(within) ||
      water.overlapsFootprint(bounds) || context?.(bounds) || collision(bounds, reserved)) return null;
    const levels = [...bounds, center].map(p => siteTerrainHeight(terrain, ...p)), level = Math.max(...levels),
      relief = level - Math.min(...levels);
    if (relief > (sport ? 0.85 : 1.4)) return null;
    const walkTo = near => {
      const entry = siteTerracePathEntry(bounds,center,near.point),
        connects = (point, options) => sitePublicPathLink(point,near.point,1.85,terrain,water,context,level+.025,near.level,
          {...options,arrival:near}),
        clear = link => link?.outline && link.outline.every(within) && !collision(link.outline,occupied);
      let link = entry && connects(entry.point,entry);
      if (!clear(link)) {
        const toward = unit(sub(near.point,center)), along = [Math.cos(heading),Math.sin(heading)], across = [-along[1],along[0]],
          edge = Math.min(depth/2/Math.max(0.001,Math.abs(dot(toward,along))),
            width/2/Math.max(0.001,Math.abs(dot(toward,across)))),
          distance = Math.min(near.distance*.8,edge-.08);
        link = connects(center.map((value,j)=>value+toward[j]*distance));
      }
      return clear(link) ? link : null;
    };
    const mouthWidth = link => Math.hypot(...sub(...link.surface.at(-1)));
    let near = network.nearest(center,21);
    for (let i=0; near && i<2; i++) {
      let selected = near, link = walkTo(near);
      // A short facet of the main curve can leave no edge for an apron.
      // Ease the branch into the same walk a little farther along when clear.
      if (near.edges && (!link || mouthWidth(link) < 2.30)) {
        const along = [Math.cos(near.heading),Math.sin(near.heading)];
        for (const shift of [-1.8,1.8,-3.6,3.6]) {
          const probe = near.point.map((value,j)=>value+shift*along[j]), next = network.nearest(probe,2),
            distance = next && Math.hypot(...sub(next.point,center));
          if (next?.id !== near.id || next.distance > 1.15 ||
            Math.hypot(...sub(next.point,near.point)) < 0.55 || distance > 21) continue;
          const arrival = {...next,distance}, alternate = walkTo(arrival);
          if (alternate && mouthWidth(alternate) >= 2.30) {
            selected = arrival;
            link = alternate;
            break;
          }
        }
      }
      if (link) return { bounds, level, relief, near:selected, link };
      near = network.nearest(center,21,near.id);
    }
    return null;
  }
  // Reserve room for the full courts first. Use smaller gathering spaces where the preferred programme cannot fit.
  for (const original of sorted) {
    let best = null;
    const sports = original.kind === 'volleyball' || original.kind === 'pickleball',
      alternatives = [original.kind, ...(sports ? ['picnic'] : ['green'])];
    for (const kind of alternatives) {
      const width = kind === 'volleyball' ? 17 : kind === 'pickleball' ? 14.6 : clamp(original.width, 9.2, 15),
        depth = kind === 'volleyball' ? 9.2 : kind === 'pickleball' ? 7.3 : 11.8;
      for (const shift of [0, -0.07, 0.07, -0.14, 0.14, -0.21, 0.21]) for (const r of [
        original.r, start + 2.4, original.r + 8, original.r + 16, limit - 8
      ]) {
        if (r < start || r > limit - 4) continue;
        const heading = original.angle + angle + shift, center = siteLine(position, heading)(r),
          candidate = fit(center, heading, width, depth, sports);
        if (!candidate) continue;
        const { bounds, level, relief, near, link } = candidate,
          cost = 10 * Math.abs(shift) + 0.035 * Math.abs(r - original.r) + 0.13 * near.distance + 0.08 * relief;
        if (best && cost >= best.cost) continue;
        best = { ...original, kind, angle: heading, r, width, depth, center, bounds, level, cost, link };
      }
      if (best) break;
    }
    if (!best) continue;
    const footprint = [best.bounds,best.link.outline].map(siteDistrictRegion);
    reserved.push(...footprint);
    occupied.push(...footprint);
    zones.push(best);
  }
  // Smaller rooms in the landscape use normal furniture sizes and fit between the full courts.
  const pockets = ['patio', 'play', 'green', 'fountain', 'picnic'];
  for (const r of [start + 3.1, start + 7, limit - 5.3, start + 14, limit - 13, start + 20]) {
    if (r < start || r > limit - 3) continue;
    for (let i = 0; i < 52 && zones.length < model.plaza.zones.length + 10; i++) {
      const heading = angle + (i + 0.5) * TAU / 52, center = siteLine(position, heading)(r),
        kind = pockets.find(name => !zones.some(zone => zone.kind === name)) ?? pockets[(i + zones.length) % pockets.length],
        width = kind === 'play' ? 6.8 : 5.4, depth = kind === 'play' ? 5.8 : 5.2,
        fitPocket = fit(center, heading, width, depth, false);
      if (!fitPocket || fitPocket.near.distance > 16) continue;
      const { bounds, level, link } = fitPocket;
      const footprint = [bounds,link.outline].map(siteDistrictRegion);
      reserved.push(...footprint);
      occupied.push(...footprint);
      zones.push({ kind, angle: heading, r, width, depth, center, bounds, level, small: true, link });
    }
  }
  return zones;
}

function drawSitePublicRealm(mesh, plan, winter = false, onlyZones = null) {
  const { terrain } = plan;
  const paving = sitePavingColor(winter), grain = [];
  const concrete = top => {
    const color = sitePavingTone(top, paving);
    mesh.quad(...top, color);
    grain.push({ top, color });
  };
  if (!onlyZones) {
    if (plan.climbingPlaza) {
      const { at, angle, width, nodes, tie } = plan.climbingPlaza, x = -Math.sin(angle) * width / 2, z = Math.cos(angle) * width / 2,
        edge = ([s,y], side) => { const [a,b] = at(s); return [a+x*side,y,b+z*side]; };
      mesh.mark('Site_Climbing_Wall_Public_Plaza', 'Public approach from a connected path to the climbing wall');
      for (let i=1; i<nodes.length; i++) {
        const a = nodes[i-1], b = nodes[i];
        concrete([edge(a, 1), edge(b, 1), edge(b, -1), edge(a, -1)]);
      }
      drawSiteLobbyTie(mesh, tie, winter);
      const { end, entrySide } = plan.climbingPlaza, seat = rgb('#a8926f'), stone = rgb('#aba99a');
      mesh.mark('Site_Public_Realm_Parcel_Furniture', 'Climbing wall bench keeps the approach open');
      for (const side of [-1, 1]) {
        if (side === entrySide) continue;
        const [x, y, z] = edge([end - 2.1, nodes.at(-1)[1]], side * 0.74);
        mesh.box(x, y, z, 0.48, 0.42, 1.64, angle, stone, true);
        mesh.box(x, y + 0.42, z, 0.55, 0.09, 1.79, angle, seat, true);
      }
    }
    mesh.mark('Site_Public_Path_Grain', 'Concrete aggregate on the public climbing approach');
    for (const { top, color } of grain) drawSitePavingGrain(mesh, top, color);
  }
  for (const [index, zone] of (onlyZones ?? plan.publicZones ?? []).entries()) {
    const top = zone.level + 0.025,
      upper = zone.bounds.map(([x, z]) => [x, top, z]),
      grade = zone.bounds.map(([x, z]) => [x, siteTerrainHeight(terrain, x, z), z]),
      paving = zone.small ? sitePavingTone(upper,sitePavingColor(winter)) : rgb('#c4c3ad');
    mesh.mark('Site_Public_Realm_Terraces', 'Shallow landings on local grade');
    mesh.quad(upper[0], upper[3], upper[2], upper[1], paving);
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      mesh.quad(upper[i], upper[next], grade[next], grade[i], paving);
    }
    if (zone.link) drawSiteLobbyTie(mesh, zone.link, winter);
    drawSeasonalPlazaZone(mesh, zone, top, index, winter);
  }
}

function drawSitePublicPocket(mesh, zone, base, winter = false) {
  const { angle, center, kind } = zone, wood = rgb('#ae926e'), steel = rgb('#667c70'), green = rgb('#91a780'),
    stone = rgb('#beb9a5'), water = rgb(winter ? '#b8ced3' : '#86b2b8'),
    at = (along, across = 0) => siteLine(center, angle, across)(along),
    box = (along, across, y, width, depth, height, color) => {
      const [x, z] = at(along, across);
      mesh.box(x, base + y, z, width, height, depth, angle, color, true);
    };
  mesh.mark('Site_Public_Realm_' + kind, 'Compact ' + kind + ' terrace');
  for (const side of [-1, 1]) {
    box(-1.2, side * 1.2, 0, 0.43, 1.9, 0.40, stone);
    box(-1.2, side * 1.2, 0.40, 0.62, 2.0, 0.105, wood);
  }
  if (kind === 'fountain') {
    box(0.85, 0, 0, 1.75, 1.65, 0.48, stone);
    box(0.85, 0, 0.48, 1.5, 1.39, 0.035, water);
  } else if (kind === 'green') {
    box(0.94, 0, 0, 2.88, 1.92, 0.37, stone);
    box(0.94, 0, 0.37, 2.64, 1.66, 0.10, green);
    box(0.94, 0, 0.44, 0.18, 0.18, 1.68, wood);
    box(0.94, 0, 1.9, 1.57, 1.65, 0.72, green);
  } else if (kind === 'play') {
    for (let i = 0; i < 3; i++) box(0.62, (i - 1) * 1.55, 0, 0.95, 1.15, 0.34 + i * 0.18, [wood, green, water][i]);
  } else {
    box(0.55, 0, 0, 0.17, 0.17, 0.73, steel);
    box(0.55, 0, 0.73, 1.29, 1.26, 0.085, wood);
    if (kind === 'patio' && !winter) {
      box(0.55, 0, 0.79, 0.055, 0.055, 1.51, steel);
      const [x, z] = at(0.55), crown = [x, base + 2.78, z];
      for (let i = 0; i < 8; i++) {
        const edge = t => [x + 1.32 * Math.cos(t * TAU / 8), base + 2.26, z + 1.32 * Math.sin(t * TAU / 8)];
        mesh.tri(crown, edge(i), edge(i + 1), i % 2 ? wood : stone);
      }
    }
  }
}

function drawSiteLobbyTie(mesh, tie, winter = false) {
  if (!tie?.a) return;
  const { a,b,width,terrain } = tie, {rails} = siteDistrictPathBoundary({points:[a,b],width}),
    surface = tie.surface ?? sitePathLinkPoints(tie).map(([,y],i)=>rails[i]?.map(([x,z])=>[x,y,z]));
  if (surface.length < 2 || surface.some(strip=>!strip)) return;
  const patches = surface.slice(1).map(([left,right],i)=>{
    const top = [surface[i][0],surface[i][1],right,left];
    return {top,paving:sitePavingTone(top,sitePavingColor(winter))};
  });
  mesh.mark('Site_Access_Mapped_Path_Tie', 'Graded link between site circulation and its destination');
  for (const {top,paving} of patches) mesh.quad(...top,paving);
  if (terrain) {
    mesh.mark('Site_Public_Path_Edges', 'Paving edges seated into finished grade');
    for (const {top,paving} of patches) for (const [a,b] of [[top[1],top[2]],[top[3],top[0]]]) {
      const lower = ([x,y,z])=>[x,Math.min(y-0.012,siteTerrainHeight(terrain,x,z)-0.04),z],
        lowA=lower(a), lowB=lower(b);
      if (a[1]-lowA[1] > 0.135 || b[1]-lowB[1] > 0.135)
        mesh.quad(a,lowA,lowB,b,paving.map(channel=>channel*0.87));
    }
  }
  mesh.mark('Site_Public_Path_Grain', 'Concrete aggregate continuing across the approach');
  for (const {top,paving} of patches) drawSitePavingGrain(mesh,top,paving);
}

// Fill gaps in the public path network after the designer's placements have fitted.
// These small destinations give the district uses between the larger attractions.
function siteParcelPathRooms(plan, registration, features, forests, layout, cuts) {
  const { terrain, water, position } = plan,
    outdoors = p => westVillageInside(westVillageToPage(p, registration)),
    ground = p => siteTerrainHeight(terrain, ...p),
    context = siteDistrictObstacles(registration,plan.originalTerrain,plan.surface),
    groves = forests.map(boundary => ({points:boundary.map(p => westVillageToGround(p, registration))})),
    depot = groves.length ? siteBerryDepot(plan,registration,groves,layout) : null,
    wheel = features.wheel, berth = plan.moduleBerth,
    rideAccess = siteWaterRideAccessRegions(features),
    fixed = siteDistrictIndex([...rideAccess,...siteRinseVolumes(plan),...plan.publicZones.flatMap(zone=>[zone.bounds,zone.link?.outline].filter(Boolean).map(siteDistrictRegion)),
      ...(plan.climbingPlaza ? [siteDistrictRegion(plan.climbingPlaza.bounds)] : []),
      ...(berth ? [berth.point,berth.launch].map(p=>siteDistrictRegion(siteFootprintAt(p,MODULE_FLOAT.width+3,MODULE_FLOAT.length+3,berth.heading))) : []),
      ...(depot ? [siteDistrictRegion(siteFootprintAt(depot.point,depot.width+2,depot.length+2,depot.heading))] : [])].filter(Boolean)),
    coasterAreas = features.coasters.filter(Boolean).map(ride => ride.pageOutline.map(p=>westVillageToGround(p,registration))),
    authored = [...groves.map(grove=>grove.points),...coasterAreas],
    inAuthoredArea = p => authored.some(outline=>siteInsideOutline(p,outline) ||
      outline.some((a,i)=>canalWalkDistance(p,[a,outline[(i+1)%outline.length]]).distance<0.65)),
    onWheel = p => wheel && Math.hypot(...sub(p,wheel.at(0,wheel.center)))<29,
    crossFixed = bounds => {
      const face = bounds.map(([x,z])=>[x,0,z]), region = siteDistrictRegion(bounds);
      return region && fixed(region).some(({planes})=>trimDrawingFace(face,planes).length>=3);
    },
    closeToFreight = p => berth && canalWalkDistance(p,[berth.point,berth.launch]).distance<4.0,
    closeToDepot = p => depot && canalWalkDistance(p,[depot.point,depot.approach]).distance<1.85,
    reserve = p => onWheel(p) || closeToFreight(p) || closeToDepot(p) || inAuthoredArea(p),
    candidates = [];
  for (const path of (cuts?.vectors ?? siteDistrictReroutedVectors(layout.network,plan.reroute)).paths) {
    const route = siteDistrictRoute(path.points);
    for (let s = 4.8; s < route.length-4.8; s += 4.6) {
      const origin = route.at(s), { angle } = route.locate(s);
      if (!outdoors(origin) || Math.hypot(...sub(origin,position)) < plan.radius+MODULE.depth+3.6) continue;
      for (const side of [-1,1]) for (const setback of [1.08,2.1,3.2,4.4]) {
        const width = 4.5, depth = 7.6, strip = path.width/2,
          at = extra => route.at(s,side*(strip+extra)),
          center = at(setback+width/2), approach = at(setback), curb = at(-0.19),
          bounds = siteFootprintAt(center,width+0.19,depth+0.21,angle),
          samples = [...bounds,center,approach,curb];
        if (!samples.every(outdoors) || ![...bounds,center].every(p=>layout.clear(p,0.34) && !reserve(p)) ||
          crossFixed(bounds) || water.overlapsFootprint(bounds) || reserve(approach) || reserve(curb)) continue;
        const levels = [center,...bounds].map(ground), level = Math.max(...levels)+0.055,
          relief = level-Math.min(...levels),
          arrival = (cuts?.vectors ?? layout.network).nearest(origin,0.03),
          link = sitePublicPathLink(approach,origin,1.92,terrain,water,context,level,null,{arrival});
        if (relief > 0.23 || !link?.a || Math.abs(link.high-link.low) > 0.05*Math.hypot(...sub(link.a,link.b)) ||
          crossFixed(link.outline) || !link.outline.every(outdoors) || link.outline.some(reserve)) continue;
        const pathSample = [origin[0],ground(origin)+SITE_PATH_SURFACE,origin[1]];
        if (cuts && [...cuts.cutsAt({minX:origin[0],maxX:origin[0],minZ:origin[1],maxZ:origin[1]}),
          ...cuts.bridgesAt({minX:origin[0],maxX:origin[0],minZ:origin[1],maxZ:origin[1]})]
          .some(({planes})=>planes.every(plane=>drawingDistance(pathSample,plane)<=0))) continue;
        const waterView = water.overlaps(at(setback+width+3.72),3.0) || water.overlaps(at(setback+width+7.12),2.5);
        candidates.push({ angle,side,origin,center,bounds,level,link,width,depth,waterView,broad:path.width>=5.3,relief,setback });
      }
    }
  }
  const rooms = [], programs = ['lookout','cycle','shelter','table','lookout','shelter','cycle','table'];
  // Spread the stops along different walks. Where the terrain cannot accept a new
  // platform and step-free connection, the path and meadow continue as they are.
  for (const kind of programs) {
    let best = null;
    for (const room of candidates) {
      if (kind === 'lookout' && !room.waterView) continue;
      const spacing = Math.min(105,...rooms.map(other=>Math.hypot(...sub(other.center,room.center))));
      if (spacing < 23) continue;
      const score = spacing - room.relief*29 - room.setback*.65 + (kind === 'cycle' && room.broad ? 17 : 0) +
        (kind === 'shelter' && !room.waterView ? 7 : 0);
      if (!best || score > best.score) best = { ...room, kind, score };
    }
    if (best) rooms.push(best);
  }
  return rooms;
}

function drawSiteParcelPathRooms(mesh, plan, rooms, winter) {
  const stone = rgb('#aaa99d'), wood = rgb('#a68c69'), steel = rgb('#586c65'), dark = rgb('#576357'),
    ground = (x,z) => siteTerrainHeight(plan.terrain,x,z),
    names = { lookout:'Quiet canal outlook',cycle:'Public cycle repair and pause',
      shelter:'Weather shelter and shared bench',table:'Shared outdoor table and planting' };
  for (const room of rooms) {
    const { kind, side, center, level, angle, width, depth, bounds, link } = room,
      at = (along, across = 0) => siteLine(center,angle,across*side)(along),
      point = (along, across, y) => { const [x,z] = at(along,across); return [x,level+y,z]; },
      box = (along, across, y, w, d, h, color) => {
        const [x,z] = at(along,across);
        mesh.box(x,level+y,z,w,h,d,angle,color,true);
      },
      top = bounds.map(([x,z])=>[x,level,z]);
    mesh.mark('Site_Public_Realm_Parcel_Path_Rooms',names[kind]);
    mesh.quad(top[0],top[3],top[2],top[1],sitePavingTone(top,sitePavingColor(winter)));
    for (let i=0; i<top.length; i++) {
      const a=top[i], b=top[(i+1)%top.length];
      mesh.quad(a,b,[b[0],ground(b[0],b[2])-0.05,b[2]],[a[0],ground(a[0],a[2])-0.05,a[2]],stone);
    }
    drawSiteLobbyTie(mesh,link,winter);
    mesh.mark('Site_Public_Realm_Parcel_Furniture',names[kind]);
    const back = width/2-0.60, open = -width/2+0.4;
    if (kind === 'cycle') {
      // Bike rails and a repair post sit to the far edge, outside the route and spur.
      for (const along of [-2.3,-1.25,-0.2,0.85]) {
        for (const u of [-0.31,0.31]) box(along+u,back,0,0.078,0.081,0.81,steel);
        box(along,back,0.76,0.083,0.70,0.083,steel);
      }
      box(2.45,back,0,0.14,0.15,1.21,steel);
      box(2.45,back,1.08,0.43,0.18,0.09,steel);
      box(2.45,back-0.73,0,0.16,0.17,0.76,steel);
    } else {
      for (const along of [-1.3,1.35]) {
        const offset = kind === 'table' ? back-0.78 : back;
        for (const leg of [-0.66,0.66]) box(along+leg, offset,0,0.33,0.13,0.40,stone);
        for (const slat of [-0.16,0,0.16]) box(along,offset+slat,0.40,0.139,1.96,0.06,wood);
        if (kind !== 'table') box(along,offset+(kind === 'lookout' ? -0.21 : 0.21),0.48,0.085,1.95,0.35,wood);
      }
      if (kind === 'table') {
        for (const along of [-1.45,1.52]) box(along,back,0,0.10,0.16,0.74,steel);
        box(0.03,back,0.73,0.68,3.45,0.081,wood);
      }
    }
    if (kind === 'shelter') {
      const a=-2.95, b=2.93, rim=back+0.34;
      for (const u of [a,b]) for (const v of [open,rim]) box(u,v,0,0.115,0.115,2.68,steel);
      const canopy = [point(a-.16,open-.15,2.63),point(b+.16,open-.15,2.63),
        point(b+.16,rim+.18,2.78),point(a-.16,rim+.18,2.78)];
      mesh.quad(...canopy,dark);
      for (const v of [open,rim]) drawAssemblyMember(mesh,point(a,v,2.60),point(b,v,2.60),0.10,steel);
      for (const u of [a,b]) drawAssemblyMember(mesh,point(u,open,2.60),point(u,rim,2.73),0.10,steel);
      for (const u of [-2.65,-2.35,-2.05,-1.75,-1.45,-1.15,1.15,1.45,1.75,2.05,2.35,2.65])
        box(u,rim,0.17,0.045,0.10,2.05,wood);
      if (winter) {
        mesh.mark('Site_Public_Realm_Parcel_Windbreak_Glazing','Removable clear winter wind screens');
        for (const u of [a+0.015,b-0.015]) mesh.quad(point(u,rim,0.18),point(u,0.05,0.18),point(u,0.05,2.17),point(u,rim,2.17),
          rgb('#b9ced0'),mesh.glass,0.53);
        mesh.mark('Site_Parcel_Shelter_Roof_Snow','Drift held behind the shelter eave');
        const [x,z] = at(0.26,0.35);
        drawSnowDrift(mesh,[x,z],()=>level+2.765,4.85,2.28,0.15,angle);
      }
    }
    mesh.mark('Site_Parcel_Public_Planters',names[kind]);
    for (const u of [-depth/2+0.66,depth/2-0.66]) {
      const [x,z] = at(u,open+0.06);
      box(u,open+0.06,0,0.78,0.98,0.34,stone);
      box(u,open+0.06,0.34,0.67,0.86,0.05,rgb(winter ? '#e1e9ea' : '#7c8264'));
      if (window.polyNationNativeLife) {
        for (const edge of [-1,1]) {
          box(u+edge*.465,open+.06,.332,.79,.078,.057,stone);
          box(u,open+.06+edge*.36,.332,.056,.078,.88,stone);
          box(u,open+.06+edge*.30,.012,.052,.054,.79,steel);
        }
      }
      drawSiteJuniper(mesh,[x,z],level+0.39,kind === 'lookout' ? 0.62 : 0.97,angle+u,winter,true);
    }
    const lamp = at(depth/2-0.66,back+0.21);
    mesh.mark('Site_Parcel_Public_Downlights','Shielded lights at public path rooms');
    drawSiteCutoffLight(mesh,[lamp[0],level,lamp[1]],at(1.5,0.02),{
      height:kind === 'shelter' ? 2.28 : 1.28,angle,length:1.72,width:0.89,opacity:0.25,surface:()=>level,
      accepts:p=>siteInsideOutline(p,bounds)
    });
  }
}
