'use strict';

// Compact response craft study envelope drawn from the user's 1:200 firehall plan.
// Draft and operating clearances are schematic allowances.
const SITE_FIREBOAT = Object.freeze({ length: 11.6, beam: 3.6, draft: 1.1, airDraft: 3.5 });
const SITE_MIN_FIREBOAT_DEPTH = Number((SITE_FIREBOAT.draft + 0.55).toFixed(2));
const SITE_BOAT_SLIP = 5.25;
const SITE_BOAT_QUAY = 1.65;
const SITE_FIREHALL_JOINT_MAX = 4.8;
const SITE_FIREHALL_QUAY_RISER = 0.168;
const SITE_FIREHALL_QUAY_FLIGHT_LIMIT = 18;
const SITE_FIREHALL_SHALLOW_CUT = 0.50;

function siteFirehallReserve(capacity) {
  return (capacity * (SITE_BOAT_SLIP + SITE_BOAT_QUAY) + SITE_BOAT_QUAY) * 26 + 42;
}

function siteFirehallPortals(model, position, bearing, water) {
  const pitch = TAU / model.slotN, portals = [];
  for (let slot = 0; slot < model.slotN; slot++) {
    const angle = slot * pitch, radius = coreBoundaryRadius(model, model.R, angle),
      at = siteLine(position, angle + bearing), candidate = model.slots[slot],
      frontage = model.circulation.regions.some(q => q.f === 0 && q.R >= model.R - 1e-6 &&
        q.kind !== 'elevator' && q.kind !== 'lobbyDivider' && angDist(angle, (q.start + q.end) / 2) <= (q.end - q.start) / 2 + 1e-7);
    if (model.blocked.has(slot) && (!candidate.contextReserved && !candidate.siteReserved || !frontage ||
        model.lobby.blocked.has(slot) || model.feature.blocked.has(slot) || model.feature.climbing?.blocked.has(slot))) continue;
    if (siteDryWalk(water, position, angle + bearing, radius - 1.25, radius + 0.4, 4.3))
      portals.push({ slot, angle, at, radius });
  }
  return portals;
}

// Continue the ground slab and exterior wall across the joint into the workshop.
// The wing runs along a real canal bank and must reach a dry corridor at the ring.
function siteFirehallJoint(bay, portals, position, water, floor, context) {
  const axes = [Math.cos(bay.angle), Math.sin(bay.angle)], across = [-axes[1], axes[0]],
    alongAt = world => dot(sub(world, bay.origin), axes), crossAt = world => dot(sub(world, bay.origin), across),
    faces = [
      { side: 0, point: bay.point(bay.serviceBack), normal: axes.map(value => -value), tangent: across,
        low: -bay.halfWidth, high: bay.halfWidth, value: crossAt },
      ...[-1, 1].map(side => ({ side, point: bay.point(bay.serviceBack, side * bay.halfWidth),
        normal: across.map(value => side * value), tangent: axes, low: bay.serviceBack, high: bay.quayBack, value: alongAt }))
    ];
  let best = null;
  for (const portal of portals) for (const face of faces) {
    const { slot, angle, at, radius } = portal, start = at(radius - 0.46), out = sub(at(radius + 1), at(radius)),
      denominator = dot(out, face.normal);
    if (denominator > -0.54) continue;
    const station = dot(sub(face.point, position), face.normal) / denominator,
      gap = station - radius, target = at(station), value = face.value(target),
      width = face.side ? 4.1 : Math.min(7.2, bay.halfWidth),
      faceHalf = width / 2 + 0.18;
    if (gap < -0.25 || gap > SITE_FIREHALL_JOINT_MAX || value < face.low + faceHalf + 0.1 ||
        value > face.high - faceHalf - 0.1) continue;
    const tangent = [-out[1], out[0]], sign = Math.sign(dot(tangent, face.tangent)),
      root = (side) => start.map((coord, axis) => coord + side * width / 2 * tangent[axis]),
      tip = (side) => target.map((coord, axis) => coord + side * faceHalf * sign * face.tangent[axis] -
        face.normal[axis] * 0.22),
      outline = [root(-1), tip(-1), tip(1), root(1)],
      floorArea = Math.max(0, gap) * width,
      score = gap + 2.3 * (1 + denominator) - 0.015 * width;
    if (score >= (best?.score ?? Infinity) || water.overlapsFootprint(outline) ||
        context?.(outline, floor - 0.25, bay.roofLevel)) continue;
    const inside = target.map((coord, axis) => coord - face.normal[axis] * 1.25);
    best = { slot, angle, side: face.side, station: value, width, openingWidth: 2 * faceHalf,
      path: [start, target, inside], outline, gap, area: floorArea, score };
  }
  return best;
}

// Shared triangle edges cancel, leaving bank edges to sample for possible canal mouths.
function siteBoatBankSamples(triangles, position, reach) {
  const edges = new Map(), coord = ([x, z]) => `${x.toFixed(4)}/${z.toFixed(4)}`;
  for (const triangle of triangles) for (let i = 0; i < 3; i++) {
    const a = triangle[i], b = triangle[(i + 1) % 3], inside = triangle[(i + 2) % 3],
      key = [coord(a), coord(b)].sort().join(':');
    if (edges.has(key)) edges.delete(key);
    else edges.set(key, { a, b, inside });
  }
  const samples = [];
  for (const { a, b, inside } of edges.values()) {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]], length = Math.hypot(dx, dz);
    if (length < 0.55) continue;
    const count = Math.ceil(length / 2.2), azimuth = Math.atan2(dz, dx),
      right = dx * (inside[1] - a[1]) - dz * (inside[0] - a[0]) > 0,
      angle = azimuth + (right ? 1 : -1) * Math.PI / 2;
    for (let i = 0; i <= count; i++) {
      const origin = [a[0] + dx * i / count, a[1] + dz * i / count],
        distance = Math.hypot(origin[0] - position[0], origin[1] - position[1]);
      if (distance <= reach) samples.push({ origin, angle, distance });
    }
  }
  return samples.sort((a, b) => a.distance - b.distance);
}

function siteFirehallClearsFeatures(model, position, bearing, outline, connection, floor, roof) {
  const occupied = [outline, connection.outline].map(points => siteDistrictRegion(points).planes),
    { climbing, slide } = model.feature, c = Math.cos(bearing), s = Math.sin(bearing),
    inWing = (x, z, clearance) => occupied.some(planes => planes.every(plane =>
      drawingDistance([x, 0, z], plane) <= clearance * Math.hypot(plane.x, plane.z)));
  if (climbing) {
    const reach = climbing.clearance, steps = Math.max(2, Math.ceil(climbing.width / 0.9));
    for (let i = 0; i <= steps; i++) {
      const angle = climbing.angle + bearing + climbing.half * (2 * i / steps - 1),
        at = siteLine(position, angle);
      for (let radius = 0; radius <= reach; radius += 0.8)
        if (inWing(...at(climbing.face + radius), 0.65)) return false;
    }
  }
  const base = BUILD_SECTION.slabBase + BUILD_SECTION.slabThickness;
  return !slide?.points.some(([x, y, z]) => y + floor - base - slide.tubeRadius < roof + 0.12 &&
    inWing(position[0] + x * c - z * s, position[1] + x * s + z * c, slide.tubeRadius + 0.15));
}

// The permanent Firehall wing holds the workshop, service quay and response slips.
// Its joint reaches the core corridor that serves Firehall modules, while the fit
// keeps the approach to the public lobbies clear.
function siteFirehallBoatBay(model, position, surface, terrain, accessAngle, boatCapacity, { floor, context }) {
  if (!surface?.proposed?.length) return null;
  const capacity = Number(boatCapacity) === 6 ? 6 : 3,
    reach = model.R + 65,
    district = siteFoundationWater(surface, position, reach + 25),
    canal = siteFoundationWater({ proposed: surface.proposed }, position, reach + 25),
    primary = (surface.primaryCanal ?? []).slice(1).map((end, i) => [surface.primaryCanal[i], end]),
    slipPitch = SITE_BOAT_SLIP + SITE_BOAT_QUAY, halfWidth = (capacity * slipPitch + SITE_BOAT_QUAY) / 2,
    level = surface.level - terrain.datum,
    deck = clamp(floor, level + 0.21, level + 0.84), roofLevel = floor + model.floorHeight,
    plateDepth = model.slabThickness ?? BUILD_SECTION.slabThickness, ceiling = roofLevel - plateDepth,
    slipCenters = Array.from({ length: capacity }, (_, i) => (i - (capacity - 1) / 2) * slipPitch),
    sectionCenter = slipCenters[Math.floor((capacity - 1) / 2)],
    bearing = accessAngle - model.lobby.angle,
    portals = siteFirehallPortals(model, position, bearing, district),
    { crane } = model;
  // The ring and workshop stay at site grade. Taller banks use two stair flights and a service lift to the crew quay.
  const quaySteps = Math.ceil((floor - deck) / SITE_FIREHALL_QUAY_RISER);
  if (!portals.length || floor < level + 0.21 || ceiling < level + SITE_FIREBOAT.airDraft + 0.37 ||
      quaySteps > 2 * SITE_FIREHALL_QUAY_FLIGHT_LIMIT) return null;
  let best = null;
  for (const { origin, angle: normal, distance } of siteBoatBankSamples(surface.proposed, position, reach)) {
    if (distance < model.R - 12) continue;
    const mainBank = primary.some(line => canalWalkDistance(origin,line).distance < 15),
      setbacks = mainBank ? [11, 7, 4.8, 14.5] : [11];
    // The wide reach offers maneuvering room beyond the mouth. Test shorter aprons before moving to a branch.
    for (const setback of setbacks) for (const variation of [0, -0.10, 0.10, -0.21, 0.21, -0.32, 0.32, -0.45, 0.45, -0.61, 0.61]) {
      const angle = normal + variation, cos = Math.cos(angle), sin = Math.sin(angle),
        rim = -setback, back = rim - SITE_FIREBOAT.length - 3.3, quayBack = back - 4.85, serviceBack = quayBack - 6.25,
        point = (station, offset = 0) => [origin[0] + station * cos - offset * sin, origin[1] + station * sin + offset * cos],
        at = (station) => point(station, sectionCenter),
        localStation = (world) => (world[0] - origin[0]) * cos + (world[1] - origin[1]) * sin,
        localOffset = (world) => (world[1] - origin[1]) * cos - (world[0] - origin[0]) * sin,
        nearest = (from, to) => point(clamp(localStation(position), from, to), clamp(localOffset(position), -halfWidth, halfWidth)),
        radialDistance = p => Math.hypot(...sub(p, position)),
        backDistance = radialDistance(nearest(serviceBack, quayBack));
      if (backDistance < model.R - 0.3 || backDistance > model.R + SITE_FIREHALL_JOINT_MAX + 0.4 ||
          radialDistance(nearest(quayBack, 3)) < model.R + 0.15) continue;
      const bay = { origin, angle, at, point, back, serviceBack, quayBack, rim, halfWidth, level, deck,
        serviceFloor: floor, ceiling, roofLevel, plateDepth, wallThickness: facadeThickness(model),
        capacity, slipCenters, berthWidth: SITE_BOAT_SLIP, boat: SITE_FIREBOAT };
      const connection = siteFirehallJoint(bay, portals, position, district, floor, context);
      if (!connection) continue;
      const crossProbes = [-halfWidth + 0.35, ...slipCenters, halfWidth - 0.35],
        intervals = Math.ceil(halfWidth), spacing = 2 * halfWidth / intervals;
      let mouth = [], bestMouth = [];
      for (let i = 0; i <= intervals; i++) {
        const offset = -halfWidth + i * spacing, span = canal.spans(along => point(along, offset), -6, 18)
          .find(([from, to]) => from <= 7 && to - from >= 2.9);
        if (!span) { mouth = []; continue; }
        mouth.push({ offset, edge: span[0], width: span[1]-span[0] });
        if (mouth.length > bestMouth.length) bestMouth = [...mouth];
      }
      // Parallel slips share a maneuvering basin. The canal connection needs one clear mouth.
      if ((bestMouth.length - 1) * spacing < 8.2) continue;
      const end = Math.max(0.55, ...bestMouth.map(({ edge }) => edge + 1.25)),
        outline = [point(serviceBack, -halfWidth), point(rim, -halfWidth), point(rim, halfWidth), point(serviceBack, halfWidth)],
        dryCorners = [outline[0], point(quayBack, -halfWidth), point(quayBack, halfWidth), outline[3]],
        radialExtent = Math.max(...outline.map(radialDistance)),
        moat = craneMoatBounds(crane),
        radiusNear = radialDistance(nearest(serviceBack, rim)),
        wingUnderRail = crane?.runway === 'elevated' && radialExtent > crane.tower - crane.groundGauge / 2 - 1.1 &&
          radiusNear < crane.tower + crane.groundGauge / 2 + 1.1;
      if (outline.some(p => p.some(coord => Math.abs(coord) > terrain.size / 2 - 4)) ||
          (moat && radialExtent > moat.inner - 0.8 && radiusNear < moat.outer + 0.8) ||
          context?.(outline, deck - 0.3, roofLevel) || district.overlapsFootprint(dryCorners) ||
          !siteFirehallClearsFeatures(model, position, bearing, outline, connection, floor, roofLevel)) continue;
      const highBank = Math.max(...[serviceBack, (serviceBack+quayBack)/2, quayBack].flatMap(station =>
        crossProbes.map(offset => siteTerrainHeight(terrain, ...point(station, offset)) - floor)));
      if (highBank > 0.15 && (!mainBank || highBank + 0.14 > SITE_FIREHALL_SHALLOW_CUT)) continue;
      if ([...outline, ...connection.outline].some(([x, z]) => {
        const dx = x - position[0], dz = z - position[1], along = dx * Math.cos(accessAngle) + dz * Math.sin(accessAngle),
          across = dz * Math.cos(accessAngle) - dx * Math.sin(accessAngle);
        return Math.abs(along) < model.R + 23 && Math.abs(across) < 5.4;
      })) continue;
      // Check the actual water reached by the apron. Either bank can win if it has a dry connection to the core.
      const primaryCanal = primary.length > 0 && bestMouth.filter(({edge, width, offset}) =>
        primary.some(line => canalWalkDistance(point(edge+width/2,offset),line).distance < 6)).length >= bestMouth.length/2,
        canalWidth = bestMouth.map(({width}) => width*Math.cos(variation)).sort((a,b) => a-b)[Math.floor(bestMouth.length/2)],
        [a, b, c, d] = [point(quayBack, -halfWidth), point(end, -halfWidth), point(end, halfWidth), point(quayBack, halfWidth)],
        bankCut = highBank > 0.15 ? highBank + 0.14 : 0,
        score = connection.score * 3 + Math.abs(variation) + radialExtent * 0.07 - 0.12 * canalWidth +
          Math.abs(setback-11)*0.12 + bankCut * 1.8;
      if (bankCut && !primaryCanal) continue;
      if (best && (best.primaryCanal && !primaryCanal || best.primaryCanal === primaryCanal && score >= best.score)) continue;
      best = { ...bay, connection, outline, end, wingUnderRail, primaryCanal, canalWidth, bankCut, triangles: [[a, b, c], [a, c, d]],
        area: (rim - serviceBack) * 2 * halfWidth + connection.area,
        maintenanceArea: (quayBack - serviceBack) * 2 * halfWidth + connection.area,
        contextReach: Math.max(radialExtent, ...[b, c].map(radialDistance)) + 8, score };
    }
  }
  return best;
}

// Shape a shallow pad around the dry workshop and its joint, then blend back to surveyed grade.
function siteFirehallBankProfile(bay, profile) {
  if (!bay?.bankCut) return profile;
  const faces = [bay.outline, bay.connection.outline].map(outline => siteDistrictRegion(outline).planes),
    floorEdge = bay.serviceFloor - 0.14, blend = 1.65;
  return (x,z,y) => {
    const height = profile ? profile(x,z,y) : y;
    if (height <= floorEdge) return height;
    const p = [x,0,z], distance = Math.max(0,Math.min(...faces.map(planes => Math.max(...planes.map(plane =>
      drawingDistance(p,plane)/Math.hypot(plane.x,plane.z))))));
    const t = clamp(1-distance/blend,0,1);
    return height-(height-floorEdge)*t*t*(3-2*t);
  };
}

// Recover local coordinate helpers from the stored wing origin and bearing.
function siteHydrateFirehall(data) {
  if (!data) return null;
  const [x, z] = data.origin, c = Math.cos(data.angle), s = Math.sin(data.angle),
    point = (station, across = 0) => [x + station * c - across * s, z + station * s + across * c],
    sectionCenter = data.slipCenters[Math.floor((data.capacity - 1) / 2)];
  return { ...data, point, at: (station) => point(station, sectionCenter) };
}

// Reserve module bays that overlap the wing at its height, ground bays over
// the basin, and the facade bay used by the workshop joint.
function siteFirehallDockConflicts(bay, model, position, bearing) {
  const planes = [bay.outline, bay.connection.outline].map(corners => siteDistrictRegion(corners).planes),
    basin = siteFoundationWater({ proposed: bay.triangles }, position, model.R + 100), blocked = new Set();
  for (const slot of model.slots) {
    if (slot.blocked || bay.serviceFloor + slot.f * model.floorHeight - BUILD_SECTION.rootDepth > bay.roofLevel + 0.14) continue;
    const { corners, angle } = siteModuleFootprint(model, slot, position, bearing),
      footprint = corners.map(([x, z]) => [x, 0, z]), axis = [Math.cos(angle), Math.sin(angle)],
      touchesWing = planes.some(outline => {
        const overlap = trimDrawingFace(footprint, outline);
        if (overlap.length < 3) return false;
        const closest = Math.min(...overlap.map(([x, , z]) => dot(sub([x, z], position), axis))),
          bottom = bay.serviceFloor + slot.f * model.floorHeight - dockTrussDepth(clamp((closest - model.R) /
            (MODULE.depth + BUILD_SECTION.dockGap), 0, 1)) - 0.14;
        return bottom < bay.roofLevel + 0.12;
      });
    if (touchesWing || slot.f === 0 && basin.overlapsFootprint(corners)) blocked.add(slot.i);
  }
  blocked.add(bay.connection.slot);
  return [...blocked];
}

function siteFirehallQuayAccess(bay) {
  const { serviceFloor, deck, halfWidth, quayBack, slipCenters } = bay, rise = serviceFloor - deck;
  if (rise <= 1.5) return null;
  // The flights run across the hall so the slip doors retain a continuous quay in front of them.
  const risers = Math.ceil(rise / SITE_FIREHALL_QUAY_RISER), first = Math.ceil(risers / 2),
    width = 1.28, landing = 1.30, start = -halfWidth + 2.43, end = start + (first - 1) * 0.29,
    top = serviceFloor, middle = top - rise * first / risers,
    flight1 = { station: quayBack + width / 2, from: start, to: end, upper: top, lower: middle, risers: first },
    flight2 = { station: quayBack + width * 1.5 + 0.14, from: end, to: start, upper: middle, lower: deck, risers: risers - first },
    liftWidth = 2.20, liftLength = 2.62,
    // Centre the lift between the existing quay columns, beyond the stair landing.
    lift = { station: quayBack + liftLength / 2, across: slipCenters.find(v => v - liftWidth / 2 > end + landing + 0.25),
      width: liftWidth, length: liftLength };
  return { width, landing, start, end, middle, flights: [flight1, flight2], lift };
}

function drawSiteFirehallQuayAccess(mesh, bay, access, concrete, steel, paving) {
  const { point, angle, deck, serviceFloor, ceiling, halfWidth, quayBack } = bay,
    { width, landing, start, end, middle, flights: [first, second], lift } = access,
    at = (station, across, y) => { const [x,z] = point(station, across); return [x,y,z]; },
    box = (station, across, y, w, h, length, paint) =>
      siteRideBox(mesh, point(station, across), y, w, h, length, angle, paint),
    rail = (a, b, y, station) => {
      drawAssemblyMember(mesh, at(station,a,y+1.05), at(station,b,y+1.05), 0.065, steel);
      const posts = Math.ceil((b-a)/1.45);
      for (let i = 0; i <= posts; i++) {
        const v = a + (b-a)*i/posts;
        drawAssemblyMember(mesh, at(station,v,y), at(station,v,y+1.05), 0.057, steel);
      }
    };
  mesh.mark('Site_Firehall_Quay_Retaining_Wall', 'Workshop retaining wall above the lower marine quay');
  box(quayBack - 0.18, 0, bay.level - 1.8, 2 * halfWidth, serviceFloor - bay.level + 1.62, 0.36, concrete);
  for (const [a,b] of [[-halfWidth, start-landing], [start, lift.across-lift.width/2], [lift.across+lift.width/2,halfWidth]]) {
    rail(a,b,serviceFloor,quayBack - 0.08);
  }

  mesh.mark('Site_Firehall_Quay_Stair', 'Switchback stair between the ring-level workshop and the crew quay');
  const outer = second.station + width/2, inner = first.station - width/2;
  box(first.station, start-landing/2, serviceFloor-0.16, landing, 0.16, width, paving);
  box(second.station, start-landing/2, deck-0.13, landing, 0.13, width, paving);
  box((inner+outer)/2, end+landing/2, middle-0.18, landing, 0.18, outer-inner, paving);
  for (const station of [inner+0.13, outer-0.13])
    box(station, end+landing-0.17, deck, 0.22, middle-deck, 0.22, steel);
  for (const [i, { station, from, to, upper, lower, risers }] of [first, second].entries()) {
    const tread = (to-from)/(risers-1), riser = (upper-lower)/risers;
    for (let j = 1; j < risers; j++)
      box(station, from + (j-0.5)*tread, upper - j*riser - 0.115, Math.abs(tread), 0.115, width, paving);
    for (const side of [-1,1]) {
      const u = station + side*(width/2-0.045),
        edge = (t, height) => at(u, from + (to-from)*t, upper + (lower-upper)*t + height);
      drawAssemblyMember(mesh, edge(0,-0.14), edge(1,-0.14), 0.13, steel);
      drawAssemblyMember(mesh, edge(0,1.05), edge(1,1.05), 0.063, steel);
      for (const t of [0,0.33,0.66,1]) drawAssemblyMember(mesh, edge(t,0), edge(t,1.05), 0.055, steel);
    }
    // The upper flight enters from the workshop and the lower flight opens onto the quay.
    const guard = i ? station-width/2+0.045 : station+width/2-0.045;
    rail(start-landing,start,i ? deck : serviceFloor,guard);
  }
  for (const station of [inner+0.045, outer-0.045]) rail(end,end+landing,middle,station);
  drawAssemblyMember(mesh, at(inner,end+landing,middle+1.05), at(outer,end+landing,middle+1.05), 0.065, steel);
  drawAssemblyMember(mesh, at(inner,start-landing,serviceFloor+1.05),
    at(first.station+width/2,start-landing,serviceFloor+1.05), 0.065, steel);

  // A through-car lift faces the workshop at the top and the open quay at the bottom.
  mesh.mark('Site_Firehall_Quay_Lift', 'Through-car service lift with workshop and quay thresholds');
  const { station, across, width: liftWidth, length } = lift, shaftHeight = ceiling - deck - 0.16,
    glass = rgb('#809da0'), door = rgb('#aebdb8'), roof = rgb('#c0c5b9');
  box(station, across, deck-0.19, liftWidth, 0.19, length, concrete);
  box(station, across, deck+shaftHeight, liftWidth+0.14, 0.14, length+0.14, roof);
  for (const side of [-1,1]) {
    const v = across + side*liftWidth/2, low = station-length/2, high = station+length/2;
    for (const u of [low,high]) box(u,v,deck,0.11,shaftHeight,0.11,steel);
    box(station,v,deck+0.12,0.064,shaftHeight-0.16,length,glass);
    for (const y of [deck+2.22, serviceFloor, serviceFloor+2.22])
      box(station,v,y,0.11,0.105,length,steel);
  }
  for (const [y,u] of [[deck,station+length/2], [serviceFloor,station-length/2]]) {
    box(u,across,y+0.02,liftWidth-0.13,2.13,0.088,door);
    mesh.line(at(u+0.05,across,y+0.06),at(u+0.05,across,y+2.11),steel);
    box(u,across,y+2.15,liftWidth,0.16,0.17,steel);
  }
}

function drawSiteFirehallBoatHall(mesh, bay, terrain, concrete, steel, paving, winter = false) {
  if (!bay) return;
  const { back, quayBack, serviceBack, rim, halfWidth, angle, point, level, deck, serviceFloor, ceiling, roofLevel,
    plateDepth, wallThickness, slipCenters, boat } = bay,
    walls = rgb('#c9c8bf'), siding = walls, trim = rgb('#e3c6a0'), roof = rgb('#c7c8bd'), glass = rgb('#8caeae'),
    red = rgb('#a7483c'), white = rgb('#eadfca'), dark = rgb('#3c514f'),
    box = (along, across, y, width, height, length, color) => {
      const [x, z] = point(along, across);
      mesh.box(x, y, z, width, height, length, angle, color, true);
    },
    vertex = (along, across, y) => { const [x, z] = point(along, across); return [x, y, z]; },
    longitudinal = (from, to, cross, y, width, height, color) => box((from + to) / 2, cross, y, width, height, to - from, color),
    transverse = (along, from, to, y, length, height, color) => box(along, (from + to) / 2, y, to - from, height, length, color),
    outerQuays = [-halfWidth + SITE_BOAT_QUAY / 2, halfWidth - SITE_BOAT_QUAY / 2],
    fingers = [outerQuays[0], ...slipCenters.slice(1).map((right, i) => (slipCenters[i] + right) / 2), outerQuays[1]],
    frames = [serviceBack + 0.25, quayBack, (back + rim) / 2, rim - 0.16];
  mesh.mark('Site_Firehall_Boat_Garage', 'Enclosed canal fireboat hall and connected launch apron');
  transverse((back + quayBack) / 2, -halfWidth, halfWidth, deck - 0.26, back - quayBack, 0.26, paving);
  for (const cross of fingers) {
    longitudinal(back, rim + 1.35, cross, deck - 0.26, SITE_BOAT_QUAY, 0.26, paving);
    for (const station of [back + 0.9, (back + rim) / 2, rim - 1.2]) {
      box(station, cross - SITE_BOAT_QUAY / 2 + 0.17, deck, 0.18, 0.26, 0.2, steel);
      box(station, cross + SITE_BOAT_QUAY / 2 - 0.17, deck, 0.18, 0.26, 0.2, steel);
    }
  }

  mesh.mark('Site_Firehall_Boat_Foundations', 'Dry-bank support and piled bearing along the wet quays');
  transverse((serviceBack + quayBack) / 2, -halfWidth, halfWidth, serviceFloor - 0.29, quayBack - serviceBack, 0.29, concrete);
  for (const cross of fingers) for (const station of [...frames, back + 1.6]) {
    const [x, z] = point(station, cross), wet = station >= quayBack,
      top = station < quayBack ? serviceFloor - 0.18 : deck - 0.18,
      low = wet ? level - 2.2 : Math.min(top - 0.25, siteTerrainHeight(terrain, x, z) - 0.42);
    box(station, cross, low, 0.47, top - low, 0.47, concrete);
    drawSitePile(mesh, x, z, low, concrete, SITE_PILE_DISPLAY_LENGTH, 0.17);
  }

  mesh.mark('Site_Firehall_Boat_Maintenance', 'Marine workshop, gear storage, washdown and continuous transfer quay');
  const joint = bay.connection, rear = joint.side === 0,
    opening = rear ? [joint.station - joint.openingWidth / 2, joint.station + joint.openingWidth / 2] : null;
  for (const [from, to] of opening ? [[-halfWidth, opening[0]], [opening[1], halfWidth]] : [[-halfWidth, halfWidth]])
    transverse(serviceBack + wallThickness / 2, from, to, serviceFloor, wallThickness, ceiling - serviceFloor, walls);
  if (opening) transverse(serviceBack + 0.16, ...opening, ceiling - 0.38, 0.34, 0.38, steel);
  const clearOfDoor = (offset, width) => !rear || Math.abs(offset - joint.station) > (width + joint.openingWidth) / 2 + 0.22;
  for (const offset of slipCenters) {
    if (clearOfDoor(offset, 2.95)) {
      box(serviceBack + 0.86, offset, serviceFloor, 2.85, 0.96, 0.68, steel);
      box(serviceBack + 0.86, offset, serviceFloor + 0.93, 2.95, 0.07, 0.75, trim);
    }
    if (clearOfDoor(offset + 2.03, 0.86)) box(serviceBack + 1.0, offset + 2.03, serviceFloor, 0.86, 2.02, 0.72, siding);
    box(quayBack - 0.37, offset + 1.17, serviceFloor + 0.01, 0.85, 0.06, 0.16, steel);
  }
  const access = siteFirehallQuayAccess(bay);
  if (access) drawSiteFirehallQuayAccess(mesh, bay, access, concrete, steel, paving);
  else {
    // A low bank only needs the short transfer stair from the workshop to the quay.
    const steps = Math.ceil((serviceFloor - deck) / 0.16);
    for (let step = 0; step < steps; step++) {
      const run = (back - quayBack - 1.85) / steps, top = serviceFloor - (serviceFloor - deck) * (step + 1) / steps;
      transverse(quayBack + (step + 0.5) * run, -halfWidth, halfWidth, deck - 0.12, run, top - deck + 0.12, paving);
    }
  }
  mesh.mark('Site_Firehall_Boat_Maintenance', 'Workshop equipment track above the quay threshold');
  const equipmentTrack = Math.min(serviceFloor + 2.95, ceiling - 0.72);
  transverse(quayBack - 0.44, -halfWidth, halfWidth, equipmentTrack, 0.28, 0.32, steel);
  for (const offset of slipCenters) box(quayBack - 0.44, offset, equipmentTrack - 0.30, 0.4, 0.4, 0.5, siding);

  mesh.mark('Site_Firehall_Boat_Structure', 'Core-aligned wing slab, perimeter posts and canal-side portal frames');
  for (const side of [-1, 1]) {
    const connected = joint.side === side, cross = side * (halfWidth - wallThickness / 2),
      mouth = connected ? [joint.station - joint.openingWidth / 2, joint.station + joint.openingWidth / 2] : null,
      runs = mouth ? [[serviceBack, mouth[0]], [mouth[1], rim]] : [[serviceBack, rim]],
      low = deck - 0.12;
    for (const [from, to] of runs) {
      longitudinal(from, to, cross, low, wallThickness, ceiling - low, walls);
    }
    if (mouth) {
      longitudinal(...mouth, cross, ceiling - 0.38, 0.36, 0.38, steel);
      for (const jamb of mouth) box(jamb, cross, serviceFloor, 0.21, ceiling - serviceFloor, 0.23, steel);
    }
  }
  for (const station of frames) {
    const quay = station > quayBack + 0.3,
      frameHeight = quay ? 0.27 : 0.42;
    transverse(station, -halfWidth, halfWidth, ceiling - frameHeight, 0.32, frameHeight, steel);
    for (const cross of fingers) {
      if (rear && station < quayBack && Math.abs(cross - joint.station) < joint.openingWidth / 2 + 0.14) continue;
      if (!rear && Math.sign(cross) === joint.side && Math.abs(cross) > halfWidth - 1.2 &&
          Math.abs(station - joint.station) < joint.openingWidth / 2 + 0.2) continue;
      const floor = station < quayBack ? serviceFloor : deck;
      box(station, cross, floor, 0.27, ceiling - floor, 0.28, steel);
    }
  }
  const doorHead = Math.min(ceiling - 0.16, Math.max(level + boat.airDraft + 0.35, Math.min(deck + 4.1, ceiling - 0.42)));
  for (const offset of slipCenters) {
    box(rim - 0.16, offset, doorHead, SITE_BOAT_SLIP + 0.24, ceiling - doorHead, 0.46, walls);
    for (const side of [-1, 1]) box(rim - 0.16, offset + side * (SITE_BOAT_SLIP / 2 + 0.07),
      deck - 0.14, doorHead - deck + 0.14, 0.17, 0.28, steel);
  }
  // The service basin stays wet under the doors. Tracks and raised panels leave the boat openings unobstructed.
  const sill = level + 0.09, doorHeight = doorHead - sill, rows = Math.ceil(doorHeight / 0.48),
    spacing = doorHeight / rows, width = SITE_BOAT_SLIP - 0.13, track = rgb('#63736f'),
    enamel = [rgb('#a65c4f'), rgb('#b36959')], gasket = rgb('#6f4842');
  mesh.mark('Site_Firehall_Garage_Door_Tracks', 'Galvanized jamb guides and overhead tracks at each slip');
  for (const offset of slipCenters) for (const side of [-1, 1]) {
    const cross = offset + side * (width / 2 + 0.035);
    box(rim - 0.37, cross, sill, 0.105, doorHeight + 0.08, 0.14, track);
    longitudinal(rim - doorHeight - 0.6, rim - 0.31, cross, doorHead + 0.055, 0.105, 0.12, track);
  }
  for (const [index, offset] of slipCenters.entries()) {
    const open = index % 3 === (bay.capacity === 3 ? 1 : 2);
    mesh.mark(open ? 'Site_Firehall_Garage_Doors_Open' : 'Site_Firehall_Garage_Doors_Closed',
      `Slip ${index + 1} sectional door · ${open ? 'raised' : 'closed'}`);
    for (let row = 0; row < rows; row++) {
      const color = enamel[row % 2], windowBand = row === rows - 3;
      if (open) {
        box(rim - 0.53 - (row + 0.5) * spacing, offset, doorHead + 0.06, width, 0.09, spacing - 0.017, color);
        continue;
      }
      const y = sill + row * spacing;
      box(rim - 0.34, offset, y, width, spacing - 0.015, 0.115, color);
      if (windowBand) for (const across of [-1.45, 0, 1.45])
        box(rim - 0.275, offset + across, y + 0.08, 0.96, spacing - 0.16, 0.033, glass);
      if (!row) box(rim - 0.30, offset, y, width, 0.054, 0.17, gasket);
    }
  }
  mesh.mark('Site_Firehall_Boat_Floor_Plate', 'First elevated slab extended over the marine hall');
  const plateRear = serviceBack - 0.035, plateFront = rim + 0.035, plateEdge = halfWidth + 0.035,
    panels = Math.ceil((plateFront - plateRear) / 2.6), bays = Math.ceil(2 * plateEdge / 2.6);
  for (let i = 0; i < panels; i++) for (let j = 0; j < bays; j++) {
    const a = plateRear + (plateFront - plateRear) * i / panels, b = plateRear + (plateFront - plateRear) * (i + 1) / panels,
      lo = plateEdge * (2 * j / bays - 1), hi = plateEdge * (2 * (j + 1) / bays - 1),
      slab = y => [vertex(a, lo, y), vertex(a, hi, y), vertex(b, hi, y), vertex(b, lo, y)];
    mesh.quad(...slab(roofLevel), roof);
    mesh.quad(...slab(ceiling).reverse(), roof);
  }
  for (const edge of [-plateEdge, plateEdge]) longitudinal(plateRear, plateFront, edge, ceiling, 0.08, plateDepth, roof);
  for (const end of [plateRear, plateFront]) transverse(end, -plateEdge, plateEdge, ceiling, 0.08, plateDepth, roof);

  // The same slips show boats afloat in summer and on cradles in winter.
  mesh.mark(winter ? 'Site_Firehall_Winter_Boat_Storage' : 'Site_Firehall_Rescue_Boat',
    winter ? 'Fireboats stored on hoist cradles above canal ice' : 'Compact fire response vessels at the interior berths');
  const center = (back + rim) / 2, hull = [[-0.5, -0.48], [-0.5, 0.48], [0.22, 0.5], [0.41, 0.31], [0.5, 0], [0.41, -0.31], [0.22, -0.5]];
  const stowed = winter ? Math.max(0, Math.min(boat.draft + 0.06, ceiling - level - 2.91)) : 0,
    hullLevel = level + stowed;
  for (const offset of slipCenters) {
    const hullPoint = ([u, v], y, scale = 1) => vertex(center + u * boat.length * scale, offset + v * boat.beam * scale, y);
    if (winter) for (const station of [center - 2.7, center + 2.7]) {
      transverse(station, offset - boat.beam / 2, offset + boat.beam / 2, hullLevel - boat.draft - 0.08, 0.32, 0.16, steel);
      for (const side of [-1, 1]) longitudinal(station - 0.08, station + 0.08, offset + side * (boat.beam / 2 + 0.09),
        hullLevel - boat.draft, 0.07, ceiling - 0.14 - hullLevel + boat.draft, steel);
    }
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      mesh.quad(hullPoint(a, hullLevel - boat.draft + 0.1, 0.74), hullPoint(b, hullLevel - boat.draft + 0.1, 0.74),
        hullPoint(b, hullLevel + 0.6), hullPoint(a, hullLevel + 0.6), red);
      mesh.tri(hullPoint([0, 0], hullLevel + 0.6), hullPoint(b, hullLevel + 0.6), hullPoint(a, hullLevel + 0.6), white);
      const keel = hullLevel - boat.draft + 0.1;
      mesh.tri(hullPoint([0, 0], keel, 0.74), hullPoint(a, keel, 0.74), hullPoint(b, keel, 0.74), red);
    }
    box(center + 0.58, offset, hullLevel + 0.6, 2.68, 1.43, 3.35, red);
    box(center + 0.63, offset, hullLevel + 2.03, 2.72, 0.58, 3.19, glass);
    box(center + 0.53, offset, hullLevel + 2.61, 2.80, 0.13, 3.48, white);
    box(center - 0.28, offset, hullLevel + 2.72, 0.095, winter ? 0.13 : boat.airDraft - 2.72, 0.10, dark);
    box(center + 3.08, offset, hullLevel + 0.58, 0.27, 0.51, 0.30, steel);
    box(center + 3.21, offset, hullLevel + 1.03, 0.18, 0.15, 0.49, red);
    for (const cross of [-0.72, 0.72]) box(center - 4.17, offset + cross, hullLevel + 0.19, 0.52, 0.74, 0.81, dark);
  }
}

function drawSiteFirehallJoint(mesh, bay, model, plan, concrete, steel, paving) {
  const { connection, ceiling, roofLevel, wallThickness } = bay, { floor, terrain } = plan,
    points = connection.outline, slab = rgb('#c7c8bd'), walls = rgb('#c9c8bf'),
    at = ([x, z], y) => [x, y, z],
    face = (height, color) => mesh.quad(...points.map(point => at(point, height)), color);
  mesh.mark('Site_Firehall_Boat_Core_Joint', 'Continuous core slab and thickened façade at the marine wing');
  face(floor, paving);
  face(floor - 0.22, concrete);
  face(ceiling, slab);
  face(roofLevel, slab);
  for (const [a, b] of [[points[0], points[1]], [points[3], points[2]]]) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length > 0.06) mesh.box((a[0] + b[0]) / 2, floor - 0.22, (a[1] + b[1]) / 2,
      wallThickness, roofLevel - floor + 0.22, length, Math.atan2(dz, dx), walls, true);
  }
  mesh.mark('Site_Firehall_Boat_Core_Bearings', 'Radial roof girder connections and dry-bank foundation continuation');
  const portal = model.slots[connection.slot], cap = side => {
    const axis = dockSupportAxis(plan.grid, portal, side);
    return siteLine(plan.position, axis.angle + plan.angle)(plan.grid.outer);
  };
  for (const [side, tip] of [[-1, points[1]], [1, points[2]]]) {
    const root = cap(side), depth = 0.36, level = ceiling - depth / 2;
    drawAssemblyMember(mesh, at(root, level), at(tip, level), 0.22, steel, depth);
    const y = Math.min(siteTerrainHeight(terrain, ...tip) - 0.34, floor - 0.40);
    mesh.box(tip[0], y, tip[1], 0.44, floor - y - 0.20, 0.44, 0, concrete);
    drawSitePile(mesh, tip[0], tip[1], y, concrete, SITE_PILE_DISPLAY_LENGTH, 0.17);
    mesh.box(tip[0], floor, tip[1], 0.22, ceiling - floor, 0.22, bay.angle, steel);
  }
}
