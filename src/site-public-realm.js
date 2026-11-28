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

function sitePublicRealm(model, plan, registration, network, context) {
  if (!registration || !network || !model.plaza?.zones.length) return [];
  const { position, angle, terrain, water } = plan,
    limit = plan.runway ? model.crane.tower + 20 : plan.moat ? plan.moat.inner - 1.0 : model.plaza.outer,
    start = model.plaza.mouth + 6.5, reserved = [...siteDistrictReservedLand(model, plan), ...siteLobbyGroundRegions(plan.accesses)],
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
  for (const r of [limit - 5.3, start + 4, start + 11, start + 19, limit - 13]) {
    if (r < start || r > limit - 3) continue;
    for (let i = 0; i < 52 && zones.length < model.plaza.zones.length; i++) {
      const heading = angle + (i + 0.5) * TAU / 52, center = siteLine(position, heading)(r),
        kind = pockets.find(name => !zones.some(zone => zone.kind === name)) ?? pockets[(i + zones.length) % pockets.length],
        width = kind === 'play' ? 6.8 : 5.4, depth = kind === 'play' ? 5.8 : 5.2,
        fitPocket = fit(center, heading, width, depth, false);
      if (!fitPocket || fitPocket.near.distance > 16) continue;
      const { bounds, level } = fitPocket;
      reserved.push(siteDistrictRegion(bounds));
      zones.push({ kind, angle: heading, r, width, depth, center, bounds, level, small: true });
    }
  }
  return zones;
}

function drawSitePublicRealm(mesh, plan) {
  const { terrain } = plan;
  for (const [index, zone] of (plan.publicZones ?? []).entries()) {
    const paving = rgb('#c4c3ad'), [x, z] = zone.center, top = zone.level + 0.025,
      upper = zone.bounds.map(([x, z]) => [x, top, z]),
      grade = zone.bounds.map(([x, z]) => [x, siteTerrainHeight(terrain, x, z), z]);
    mesh.mark('Site_Public_Realm_Terraces', 'Shallow landings on local grade');
    mesh.quad(...upper, paving);
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      mesh.quad(upper[i], upper[next], grade[next], grade[i], paving);
    }
    if (zone.small) drawSitePublicPocket(mesh, zone, top);
    else drawPlazaZone(mesh, zone, x, z, top - 0.18, index, 'Site_Public_Realm_');
  }
}

function drawSitePublicPocket(mesh, zone, base) {
  const { angle, center, kind } = zone, wood = rgb('#ae926e'), steel = rgb('#667c70'), green = rgb('#91a780'),
    stone = rgb('#beb9a5'), water = rgb('#86b2b8'),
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
    if (kind === 'patio') {
      box(0.55, 0, 0.79, 0.055, 0.055, 1.51, steel);
      const [x, z] = at(0.55), crown = [x, base + 2.78, z];
      for (let i = 0; i < 8; i++) {
        const edge = t => [x + 1.32 * Math.cos(t * TAU / 8), base + 2.26, z + 1.32 * Math.sin(t * TAU / 8)];
        mesh.tri(crown, edge(i), edge(i + 1), i % 2 ? wood : stone);
      }
    }
  }
}

function drawSiteLobbyTie(mesh, tie) {
  if (!tie?.a) return;
  const { a, b, low, high, width } = tie, dx = b[0] - a[0], dz = b[1] - a[1],
    length = Math.hypot(dx, dz), normal = [-dz / length * width / 2, dx / length * width / 2],
    at = (p, y, side) => [p[0] + side * normal[0], y, p[1] + side * normal[1]];
  mesh.mark('Site_Access_Mapped_Path_Tie', 'At-grade link between lobby plaza and mapped circulation');
  mesh.quad(at(a, low + 0.02, -1), at(a, low + 0.02, 1), at(b, high, 1), at(b, high, -1), rgb('#d7b78d'));
}
