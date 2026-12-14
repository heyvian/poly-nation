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
      waiting.push({ angle, localAngle: mod(angle - plan.angle, TAU), at, deck, tower, lift: liftTie ? footing : null, liftTie, supported, stair, tie,
        cars, limit, protection, platformInside, platformOutside, liftBypass,
        cost: nearest.distance + reach * 0.57 + path.distance * 0.18 + (5 - cars) * 16 });
      break;
    }
  }
  return waiting.sort((a, b) => a.cost - b.cost)[0] ?? null;
}

function drawSiteGantryBoardingGuards(mesh, plan, station, edges, point, rail) {
  const { angle, deck, tower, lift, stair, cars, platformOutside: outer } = station,
    { position } = plan, margin = 0.08, rim = outer - margin,
    start = edges[0].from, end = edges.at(-1).to;
  function arc(from, to, radius) {
    const bays = Math.max(1, Math.ceil((to - from) / 1.5));
    return Array.from({length:bays + 1}, (_, i) => point(from + (to - from) * i / bays, radius));
  }
  function stationOf([x, , z]) {
    const bearing = Math.atan2(z - position[1], x - position[0]) - angle;
    return tower * Math.atan2(Math.sin(bearing), Math.cos(bearing));
  }
  function rimCrossing(a, b, extend = 1) {
    const [dx, , dz] = sub(b, a), x = a[0] - position[0], z = a[2] - position[1],
      length = dx ** 2 + dz ** 2, dot = x * dx + z * dz,
      discriminant = dot ** 2 - length * (x ** 2 + z ** 2 - rim ** 2);
    if (length < 1e-8 || discriminant < 0) return null;
    const root = Math.sqrt(discriminant),
      t = [(-dot - root) / length, (-dot + root) / length].find(value => value >= -1e-7 && value <= extend + 1e-7);
    return t === undefined ? null : drawingMix(a, b, t);
  }

  mesh.mark('Site_Gantry_Ride_Platform_Guards', 'Continuous platform guards and openings aligned with the boarding cars');
  const stopped = craneCaterpillarPose({tower, boarding:{angle:0, cars}}, 0, 1),
    openings = stopped.map(({ angle: bearing }) => tower * Math.atan2(Math.sin(bearing), Math.cos(bearing)))
      .sort((a, b) => a - b), halfOpening = 0.74 * tower / (station.platformInside + margin);
  function trackSide(from, to) {
    const points = edges.flatMap(edge => {
      const a = Math.max(from, edge.from), b = Math.min(to, edge.to);
      return b > a ? arc(a, b, edge.radius + margin) : [];
    });
    if (from === start) points.unshift(point(start, rim));
    if (to === end) points.push(point(end, rim));
    drawGuardRun(mesh, points, rail);
  }
  let from = start;
  for (const gate of openings) {
    trackSide(from, gate - halfOpening);
    from = gate + halfOpening;
  }
  trackSide(from, end);

  // Locate the guard breaks from the actual shaft walls and stair handrails.
  const stairContacts = [-1, 1].map(side => {
    const hand = (stair.guardLevels ?? stair.levels).map(node => siteRideEdge(stair, node, side));
    for (let i = hand.length - 1; i > 0; i--) {
      const hit = rimCrossing(hand[i - 1], hand[i]);
      if (hit) return hit;
    }
    const last = hand.at(-1),
      crossing = rimCrossing(hand.at(-2), last, 3) ?? point(stationOf(last), rim);
    crossing[1] = deck;
    drawGuardRun(mesh, [crossing, last], rail);
    return crossing;
  }).sort((a, b) => stationOf(a) - stationOf(b));
  const exteriorBreaks = [stairContacts];
  if (lift) {
    const corners = siteFootprintAt(lift, 2.20, 2.25, angle).map(([x, z]) => [x, deck, z]),
      crossings = corners.map((a, i) => rimCrossing(a, corners[(i + 1) % corners.length]))
        .filter(Boolean).sort((a, b) => stationOf(a) - stationOf(b));
    if (crossings.length === 2) exteriorBreaks.push(crossings);
  }
  let first = point(start, rim);
  const exteriorRun = (a, b) => {
    const from = stationOf(a), to = stationOf(b);
    if (to - from <= 0.045) return;
    const points = arc(from, to, rim);
    drawGuardRun(mesh, [a, ...points.slice(1, -1), b], rail);
  };
  for (const [left, right] of exteriorBreaks.sort((a, b) => stationOf(a[0]) - stationOf(b[0]))) {
    exteriorRun(first, left);
    if (stationOf(right) > stationOf(first)) first = right;
  }
  exteriorRun(first, point(end, rim));
}

function drawSiteGantryBoarding(mesh, plan, winter = false) {
  const station = plan.gantryBoarding;
  if (!station) return;
  const { deck, at, angle, supported, stair, tie, lift, limit, liftBypass, platformInside: inner, platformOutside: outer } = station,
    steel = rgb('#597069'), wood = rgb('#b3a388'), rail = rgb('#61756a'), concrete = rgb('#a8ad9f'),
    p = (s,r,y = deck) => { const [x,z] = at(s,r); return [x,y,z]; };
  mesh.mark('Site_Gantry_Ride_Boarding', 'Two elevated boarding platforms connected to a ground-level public approach');
  const ends = Math.floor(limit), edges = [
    {from:-ends, to:-4, radius:inner},
    ...(liftBypass ? [{from:liftBypass.from, to:liftBypass.to, radius:liftBypass.edge}] : []),
    {from:liftBypass?.to ?? -4, to:4, radius:outer - 1.67},
    {from:4, to:ends, radius:inner}
  ];
  const beam = (a, b) => drawAssemblyMember(mesh, a, b, 0.18, steel), base = deck - 0.13;
  for (const [index, {from, to, radius}] of edges.entries()) {
    for (let i = from; i < to; i++) {
      mesh.quad(p(i,radius), p(i+1,radius), p(i+1,outer), p(i,outer), wood);
      beam(p(i,outer,base), p(i+1,outer,base));
      beam(p(i,radius,base), p(i+1,radius,base));
    }
    beam(p(from,edges[index - 1]?.radius ?? outer,base), p(from,radius,base));
  }
  beam(p(ends,inner,base), p(ends,outer,base));
  drawSiteGantryBoardingGuards(mesh, plan, station, edges, p, rail);
  mesh.mark('Site_Gantry_Ride_Boarding', 'Boarding platforms and steel frames');
  for (const side of [-1,1]) for (const [i,s] of [5.2,8.2,11.2,14.2].entries()) {
    if (s > ends-1.0) continue;
    const target = at(side*s,outer-.72);
    drawSiteRideDownlight(mesh,p(side*s,outer-.09,deck+1.10),target,angle+Math.PI/2,i,
      { size:.24,length:1.12,width:.48,intensity:.46,surface:()=>deck,
        accepts:point=>Math.hypot(...sub(point,target))<1.13 });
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
