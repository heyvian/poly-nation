'use strict';

// Look for a spot on the outboard runway where the ride can stop and meet a public path at grade.
function siteGantryBoarding(model, plan, network, context) {
  if (!plan.runway || !network || !model.crane) return null;
  const { position, terrain, water, runway } = plan, { tower } = model.crane,
    deck = runway.head + 1.16, platformOutside = tower + 6.85, platformInside = tower + 3.12,
    waiting = [], canStand = (p, angle) => !water.overlaps(p, 0.58) &&
      !context?.(siteFootprintAt(p, 0.87, 0.87, angle), siteTerrainHeight(terrain, ...p) - 0.24, deck),
    angles = Array.from({ length: 72 }, (_, i) => i * TAU / 72 + plan.angle);
  // Try shorter strings of cars if the available platforms cannot fit a full train on either side of the gantry.
  for (const angle of angles) for (const cars of [5, 4, 3]) {
    const limit = 9.55 + (cars - 1) * 3.95,
      at = (along, r) => siteLine(position, angle + along / tower)(r),
      landing = at(0, platformOutside - 0.30), path = network.nearest(landing, 35);
    if (!path || water.overlaps(landing, 1.2)) continue;
    const supported = [-0.94, -0.63, -0.32, 0, 0.32, 0.63, 0.94].map(t => [t * limit, at(t * limit, platformOutside - 0.95)])
      .filter(([, p]) => canStand(p, angle));
    if (supported.length < 5 || supported[0][0] > -0.61 * limit || supported.at(-1)[0] < 0.61 * limit) continue;
    if ([-0.92, -0.45, 0, 0.45, 0.92].some(t => water.overlaps(at(t * limit, platformInside + 0.24), 0.60))) continue;
    for (const offset of [0, -6, 6, -13, 13]) for (const reach of [13, 18, 23, 29]) {
      const start = at(offset, platformOutside + reach);
      if (water.overlaps(start, 1.2)) continue;
      const clear = p => !water.overlaps(p, 0.95) &&
        !context?.(siteFootprintAt(p, 1.8), siteTerrainHeight(terrain, ...p) - 0.15, deck + 1.7, false),
        // Reach the deck level before stepping beneath its outer edge beam.
        stair = siteRideAccess(terrain, null, start, landing, deck, 1.9, clear, null, 0.85);
      if (!stair) continue;
      const nearest = network.nearest(start, 22);
      if (!nearest) continue;
      const platformFeet = supported.map(([,point]) => siteDistrictRegion(siteFootprintAt(point, 0.88, 0.88, angle))),
        awayFromFeet = points => !platformFeet.some(({planes}) =>
          trimDrawingFace(points.map(([x,z]) => [x,0,z]),planes).length >= 3),
        tie = siteRidePathTie(stair,network,terrain,water,context,awayFromFeet,22);
      if (!tie) continue;
      // Include a lift beside the stair where its footing and lower approach fit.
      const footing = at(-2.05, platformOutside - 0.95),
        liftDoor = siteLine(footing, angle)(1.18),
        liftPath = network.nearest(liftDoor, 25), liftTie = liftPath && canStand(footing, angle) ?
          sitePublicPathLink(liftDoor, liftPath.point, 1.85, terrain, water,
            (points,low,high) => !awayFromFeet(points) || context?.(points,low,high,false), null, liftPath.level,
            { startHeading:angle, arrival:liftPath }) : null;
      const stairRun = stair.levels.at(-1)[0], protection = [
        siteFootprintAt(stair.at(stairRun / 2), stair.width + 1.10, stairRun + 1.4, stair.axis),
        ...supported.map(([,p]) => siteFootprintAt(p, 1.60)),
        ...(liftTie ? [siteFootprintAt(footing, 3.15, 3.25, angle), ...(liftTie.outline ? [liftTie.outline] : [])] : []),
        ...(tie.outline ? [tie.outline] : [])
      ].map(siteDistrictRegion),
        // Keep an inward passage past the existing shaft within the rest of the boarding deck's radius.
        liftBypass = liftTie ? { from:-4, to:1, edge:platformInside+0.18, lane:platformInside+0.86 } : null;
      waiting.push({ angle, localAngle: mod(angle - plan.angle, TAU), at, deck, lift: liftTie ? footing : null, liftTie, supported, stair, tie,
        cars, limit, protection, platformInside, platformOutside, liftBypass,
        cost: nearest.distance + reach * 0.57 + path.distance * 0.18 + (5 - cars) * 16 });
      break;
    }
  }
  return waiting.sort((a, b) => a.cost - b.cost)[0] ?? null;
}

function drawSiteGantryBoarding(mesh, plan, winter = false) {
  const station = plan.gantryBoarding;
  if (!station) return;
  const { deck, at, angle, supported, stair, tie, lift, limit, liftBypass, platformInside: inner, platformOutside: outer } = station,
    steel = rgb('#597069'), wood = rgb('#b3a388'), rail = rgb('#61756a'), concrete = rgb('#a8ad9f'),
    p = (s,r,y = deck) => { const [x,z] = at(s,r); return [x,y,z]; };
  mesh.mark('Site_Gantry_Ride_Boarding', 'Two elevated boarding platforms connected to a ground-level public approach');
  const ends = Math.floor(limit);
  for (let i = -ends; i < ends; i += 1) {
    const widened = liftBypass && i >= liftBypass.from && i < liftBypass.to,
      edge = i < -4 || i >= 4 ? inner : widened ? liftBypass.edge : outer - 1.67;
    mesh.quad(p(i,edge), p(i+1,edge), p(i+1,outer), p(i,outer), wood);
    drawAssemblyMember(mesh, p(i,outer,deck - 0.13), p(i+1,outer,deck - 0.13), 0.18, steel);
    if (widened) drawAssemblyMember(mesh, p(i,edge,deck-0.13), p(i+1,edge,deck-0.13), 0.18, steel);
  }
  if (liftBypass) {
    const { from,to,edge } = liftBypass, inside = Array.from({length:to-from+1},(_,i)=>p(from+i,edge));
    drawGuardRun(mesh,[...inside,p(to,outer-1.67)],rail);
  }
  // Keep the stair opening clear and return each guard to its side of the upper landing.
  const tangent = [-Math.sin(angle), Math.cos(angle)], stairEdges = [-1, 1].map(side => siteRideEdge(stair, stair.levels.at(-1), side))
    .sort((a, b) => dot([a[0] - b[0], a[2] - b[2]], tangent));
  for (const [side, [from, to]] of [[-ends, -2.8], [2.8, ends]].entries()) {
    const count = Math.ceil((to - from) / 2.5), points = Array.from({ length: count + 1 },
      (_, i) => p(from + (to - from) * i / count, outer)), end = stairEdges[side],
      radius = Math.hypot(end[0] - plan.position[0], end[2] - plan.position[1]);
    if (radius >= outer - 1.65 && radius <= outer + 0.02 &&
        Math.hypot(...sub(end, points[side ? 0 : count])) < 3.1)
      points.splice(side ? 0 : points.length, 0, end);
    drawGuardRun(mesh, points, rail);
  }
  for (let i = -ends; i < ends; i += 2.5) {
    if (Math.abs(i) > 4.5) {
      const landing = 7 + Math.round((Math.abs(i) - 7) / 3.95) * 3.95;
      if (Math.abs(Math.abs(i) - landing) > 0.8) drawAssemblyMember(mesh,
        p(i,inner,deck+1.10), p(i,inner), 0.073, rail);
    }
  }
  for (const side of [-1,1]) for (const [i,s] of [5.2,8.2,11.2,14.2].entries()) {
    if (s > ends-1.0) continue;
    drawFixedRideMarker(mesh,p(side*s,outer-0.05,deck+1.10),angle+Math.PI/2,i,0.21);
  }
  for (const [s, [x,z]] of supported) {
    const y = siteTerrainHeight(plan.terrain, x, z);
    mesh.box(x, y - 0.12, z, 0.88, 0.40, 0.88, angle, concrete, true);
    mesh.box(x, y + 0.24, z, 0.25, deck - y - 0.35, 0.26, angle, steel, true);
    drawAssemblyMember(mesh, p(s,outer-0.95,deck-0.70), p(s,inner+0.29,deck-0.09), 0.16, steel);
  }
  for (const i of [Math.floor(stair.levels.length * 0.46), Math.floor(stair.levels.length * 0.79)]) {
    const [s, top] = stair.levels[i], [x,z] = stair.at(s), y = siteTerrainHeight(plan.terrain, x, z);
    if (top > y + 0.75) {
      mesh.box(x, y - 0.12, z, 0.65, 0.23, 0.65, stair.axis, concrete, true);
      mesh.box(x, y + 0.10, z, 0.19, top - y - 0.24, 0.20, stair.axis, steel, true);
    }
  }
  if (lift) {
    const [x,z] = lift, base = siteTerrainHeight(plan.terrain, x, z);
    mesh.mark('Site_Gantry_Ride_Lift', 'Lift beside the public stair and outer concourse');
    mesh.box(x, base, z, 2.2, deck - base + 2.34, 2.25, angle, rgb('#849690'), true);
    mesh.box(x, deck + 2.31, z, 2.37, 0.16, 2.42, angle, steel, true);
    for (const y of [base, deck]) {
      const [a,b] = siteLine(lift, angle)(1.14);
      mesh.box(a, y + 0.03, b, 1.22, 2.03, 0.043, angle, rgb('#b5bbb0'), true);
    }
    drawSiteLobbyTie(mesh, station.liftTie, winter);
  }
  drawSiteRideAccess(mesh, stair, wood, steel, winter);
  drawSiteLobbyTie(mesh, tie, winter);
}
