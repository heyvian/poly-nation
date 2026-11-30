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

// Aim for a short, dry ground connection that can follow nearby grades.
function sitePublicPathLink(a, b, width, terrain, water, context, low = null) {
  const length = Math.hypot(...sub(b, a)), angle = Math.atan2(b[1] - a[1], b[0] - a[0]),
    start = low ?? siteTerrainHeight(terrain, ...a) + SITE_PATH_SURFACE,
    high = siteTerrainHeight(terrain, ...b) + SITE_PATH_SURFACE;
  if (length < 0.20) return { joined: true };
  const outline = siteFootprintAt(a.map((value, i) => (value + b[i]) / 2), width, length + 0.26, angle);
  if (water.overlapsFootprint(outline) || Math.abs(start - high) > length * 0.05 + 0.07 ||
    context?.(outline, Math.min(start, high) - 0.14, Math.max(start, high) + 2.55, false)) return null;
  const at = siteLine(a, angle), count = Math.max(1, Math.ceil(length / 1.28));
  for (let i = 1; i < count; i++) {
    const t = i / count, ground = siteTerrainHeight(terrain, ...at(t * length));
    if (Math.abs(start + (high - start) * t - ground) > 0.72) return null;
  }
  return { joined: true, a, b, low: start, high, width, outline };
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
          best = { tie, distance, station: part.from + Math.hypot(...sub(nearest, segment[0])) };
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

// Give the climbing wall a public arrival and leave room for the route around the core.
function siteClimbingPlaza(model, plan, network, context) {
  const climb = model.feature.climbing;
  if (!climb || !network || plan.moat) return null;
  const { water, terrain, position } = plan, angle = climb.angle + plan.angle, at = siteLine(position, angle),
    start = Math.max(model.R + 0.32, climb.face - 0.26),
    mouth = model.plaza.mouth, limit = Math.min(mouth + 13, plan.runway?.radii[0] - 2.4 || Infinity),
    width = Math.min(7.4, climb.width * 0.62 + 1.65);
  if (limit < start + 5) return null;
  for (let end = limit; end > start + 4; end -= 2) {
    const center = at((start + end) / 2), bounds = siteFootprintAt(center, width, end - start, angle);
    if (water.overlapsFootprint(bounds) || context?.(bounds, -Infinity, Infinity, false)) continue;
    const nodes = [[start, siteTerrainHeight(terrain, ...at(start)) + 0.06]];
    for (let station = start + 1.65; station < end; station += 1.65)
      nodes.push([station, siteTerrainHeight(terrain, ...at(station)) + 0.075]);
    const ground = siteTerrainHeight(terrain, ...at(end)) + 0.085;
    nodes.push([end, ground]);
    const near = network.nearest(at(end), 22),
      tie = near ? sitePublicPathLink(at(end), near.point, 3.05, terrain, water, context, ground) : null;
    return { center, bounds, at, angle, width, nodes, start, end, tie };
  }
  return null;
}

// Retain dry stretches of the ring promenade where water or nearby structures divide the loop.
function siteRingPublicWalk(model, plan, context) {
  if (!model.plaza) return [];
  const { water, terrain, position, angle } = plan, r = model.plaza.mouth + 1.2, width = 2.8,
    count = Math.max(40, Math.ceil(TAU * r / 2.55)), walk = [];
  for (let i = 0; i < count; i++) {
    const a = i * TAU / count + angle, b = (i + 1) * TAU / count + angle,
      corners = [siteLine(position, a)(r - width / 2), siteLine(position, b)(r - width / 2),
        siteLine(position, b)(r + width / 2), siteLine(position, a)(r + width / 2)],
      grade = corners.map(p => siteTerrainHeight(terrain, ...p));
    if (water.overlapsFootprint(corners) || Math.max(...grade) - Math.min(...grade) > 0.55 ||
      context?.(corners, Math.min(...grade) - 0.14, Math.max(...grade) + 2.6, false) ||
      plan.runway?.poles.some(azimuth => Math.abs(plan.runway.radii[0] - r) < 2.9 && angDist(azimuth, (a + b) / 2) * r < 2.1)) continue;
    walk.push({ corners, grade: grade.map(y => y + SITE_PATH_SURFACE) });
  }
  return walk;
}

function sitePublicRealm(model, plan, registration, network, context) {
  if (!registration || !network || !model.plaza?.zones.length) return [];
  const { position, angle, terrain, water } = plan,
    limit = plan.runway ? model.crane.tower + 20 : plan.moat ? plan.moat.inner - 1.0 : model.plaza.outer,
    start = model.plaza.mouth + 3.1, reserved = [...siteDistrictReservedLand(model, plan), ...siteLobbyGroundRegions(plan.accesses),
      ...plan.ringWalk.map(({ corners }) => siteDistrictRegion(corners)),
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
      relief = level - Math.min(...levels), near = network.nearest(center, 21);
    return relief <= (sport ? 0.85 : 1.4) && near ? { bounds, level, relief, near } : null;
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
        const { bounds, level, relief, near } = candidate,
          cost = 10 * Math.abs(shift) + 0.035 * Math.abs(r - original.r) + 0.13 * near.distance + 0.08 * relief;
        if (best && cost >= best.cost) continue;
        best = { ...original, kind, angle: heading, r, width, depth, center, bounds, level, cost };
      }
      if (best) break;
    }
    if (!best) continue;
    reserved.push(siteDistrictRegion(best.bounds));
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
      const { bounds, level } = fitPocket;
      reserved.push(siteDistrictRegion(bounds));
      const start = center.map((value, j) => value + (fitPocket.near.point[j] - value) * Math.min(0.65, 2.5 / Math.max(0.5, fitPocket.near.distance))),
        link = sitePublicPathLink(start, fitPocket.near.point, 1.75, terrain, water, context, level + 0.025);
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
    mesh.mark('Site_Public_Ring_Walk', 'Segmented public promenade around dry portions of the module ring');
    for (const { corners, grade } of plan.ringWalk ?? []) {
      concrete(corners.map(([x, z], i) => [x, grade[i], z]));
    }
    if (plan.climbingPlaza) {
      const { at, angle, width, nodes, tie } = plan.climbingPlaza, x = -Math.sin(angle) * width / 2, z = Math.cos(angle) * width / 2,
        edge = ([s,y], side) => { const [a,b] = at(s); return [a+x*side,y,b+z*side]; };
      mesh.mark('Site_Climbing_Wall_Public_Plaza', 'Public approach from the district to the climbing wall and ring walk');
      for (let i=1; i<nodes.length; i++) {
        const a = nodes[i-1], b = nodes[i];
        concrete([edge(a, 1), edge(b, 1), edge(b, -1), edge(a, -1)]);
      }
      drawSiteLobbyTie(mesh, tie, winter);
      const { end } = plan.climbingPlaza, seat = rgb('#a8926f'), stone = rgb('#aba99a');
      for (const side of [-1, 1]) {
        const [x, y, z] = edge([end - 2.1, nodes.at(-1)[1]], side * 0.74);
        mesh.box(x, y, z, 0.48, 0.42, 1.64, angle, stone, true);
        mesh.box(x, y + 0.42, z, 0.55, 0.09, 1.79, angle, seat, true);
      }
    }
    mesh.mark('Site_Public_Path_Grain', 'Concrete aggregate on public promenades and climbing approaches');
    for (const { top, color } of grain) drawSitePavingGrain(mesh, top, color);
  }
  for (const [index, zone] of (onlyZones ?? plan.publicZones ?? []).entries()) {
    const paving = rgb('#c4c3ad'), top = zone.level + 0.025,
      upper = zone.bounds.map(([x, z]) => [x, top, z]),
      grade = zone.bounds.map(([x, z]) => [x, siteTerrainHeight(terrain, x, z), z]);
    mesh.mark('Site_Public_Realm_Terraces', 'Shallow landings on local grade');
    mesh.quad(...upper, paving);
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
  const { a, b, low, high, width } = tie, dx = b[0] - a[0], dz = b[1] - a[1],
    length = Math.hypot(dx, dz), normal = [-dz / length * width / 2, dx / length * width / 2],
    at = (p, y, side) => [p[0] + side * normal[0], y, p[1] + side * normal[1]];
  if (length < 0.015) return;
  const top = [at(a, low + 0.012, -1), at(a, low + 0.012, 1), at(b, high + 0.009, 1), at(b, high + 0.009, -1)],
    paving = sitePavingTone(top, sitePavingColor(winter));
  mesh.mark('Site_Access_Mapped_Path_Tie', 'At-grade link between lobby plaza and mapped circulation');
  mesh.quad(...top, paving);
  mesh.mark('Site_Public_Path_Grain', 'Concrete aggregate continuing across the approach');
  drawSitePavingGrain(mesh, top, paving);
}
