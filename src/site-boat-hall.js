'use strict';

// Compact response craft study envelope drawn from the user's 1:200 firehall plan.
// Draft and operating clearances are schematic allowances.
const SITE_FIREBOAT = Object.freeze({ length: 11.6, beam: 3.6, draft: 1.1, airDraft: 3.5 });
const SITE_FIREBOAT_HULL = [[-.5,-.48],[-.5,.48],[.22,.5],[.41,.31],[.5,0],[.41,-.31],[.22,-.5]];
const SITE_MIN_FIREBOAT_DEPTH = Number((SITE_FIREBOAT.draft + 0.55).toFixed(2));
const SITE_BOAT_SLIP = 5.25;
const SITE_BOAT_QUAY = 1.65;
const SITE_FIREHALL_JOINT_MAX = 33;
const SITE_FIREHALL_QUAY_RISER = 0.168;
const SITE_FIREHALL_QUAY_FLIGHT_LIMIT = 18;
const SITE_FIREHALL_BANK_CUT_LIMIT = 4.2;
const SITE_FIREHALL_LANTERN_RISE = 1.02;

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
    // A wet dock reserve can already have a usable ring floor above the canal.
    if (frontage && model.siteGeometry?.span && !model.siteGeometry.span.raised ||
        siteDryWalk(water, position, angle + bearing, radius - 1.25, radius + 0.4, 4.3))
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
      { side: 2, point: bay.point(bay.rim), normal: axes, tangent: across,
        low: -bay.halfWidth, high: bay.halfWidth, value: crossAt },
      ...[-1, 1].map(side => ({ side, point: bay.point(bay.serviceBack, side * bay.halfWidth),
        normal: across.map(value => side * value), tangent: axes, low: bay.serviceBack, high: bay.rim - 1.4, value: alongAt }))
    ];
  let best = null;
  for (const portal of portals) for (const face of faces) {
    const { slot, angle, at, radius } = portal, start = at(radius - 0.55), out = sub(at(radius + 1), at(radius)),
      denominator = dot(out, face.normal);
    if (denominator > -0.36) continue;
    const station = dot(sub(face.point, position), face.normal) / denominator,
      gap = station - radius, target = at(station), value = face.value(target),
      width = face.side ? 3.3 : Math.min(5.2, bay.halfWidth),
      faceHalf = width / 2 + 0.18;
    if (gap < -0.25 || gap > SITE_FIREHALL_JOINT_MAX || value < face.low + faceHalf + 0.1 ||
        value > face.high - faceHalf - 0.1) continue;
    const tangent = [-out[1], out[0]], sign = Math.sign(dot(tangent, face.tangent)),
      root = (side) => start.map((coord, axis) => coord + side * width / 2 * tangent[axis]),
      tip = (side) => target.map((coord, axis) => coord + side * faceHalf * sign * face.tangent[axis] -
        face.normal[axis] * 0.22),
      outline = [root(-1), tip(-1), tip(1), root(1)],
      floorArea = Math.max(0, gap) * width,
      score = gap + 2.3 * (1 + denominator) + (face.side === 2 ? 3 : Number(face.side !== 0)) - 0.015 * width,
      overWater = water.overlapsFootprint(outline), deckSoffit = floor - 0.47;
    if (score >= (best?.score ?? Infinity) ||
        ((overWater || face.side === 2) && deckSoffit < bay.level + bay.boat.airDraft + 0.40) ||
        context?.(outline, deckSoffit, bay.roofLevel)) continue;
    const inside = target.map((coord, axis) => coord - face.normal[axis] * 1.25);
    best = { slot, angle, side: face.side, station: value, width, openingWidth: 2 * faceHalf,
      path: [start, target, inside], outline, gap, area: floorArea, overWater, score };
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

// Match launch water to the widest mapped canal before comparing nearby banks.
// The registered canal centerline runs west to east on the south-down plan.
function siteFirehallMainBank(origin, normal, primary) {
  const edge = primary.map(([a,b]) => ({ ...canalWalkDistance(origin, [a,b]), axis: unit(sub(b,a)) }))
    .sort((a,b) => a.distance - b.distance)[0];
  return edge && edge.distance < 17 ? {
    south: dot(sub(origin,edge.nearest), [-edge.axis[1],edge.axis[0]]) > 2.0 &&
      dot([Math.cos(normal),Math.sin(normal)], [-edge.axis[1],edge.axis[0]]) < -0.16
  } : null;
}

function siteFirehallProfiles(capacity) {
  const abreast = { lanes: capacity, tandem: 0, slip: 5.10, quay: 1.45 };
  return capacity === 6 ? [abreast, { lanes: 4, tandem: 2, slip: 5.10, quay: 1.45 },
    { lanes: 6, tandem: 0, slip: 4.8, quay: 1.25 }, { lanes: 4, tandem: 2, slip: 4.8, quay: 1.25 }]
    : [abreast, { lanes: 3, tandem: 0, slip: 4.8, quay: 1.25 }];
}

function siteFirehallBoatBay(model, position, surface, terrain, accessAngle, boatCapacity, { floor, context }) {
  if (!surface?.proposed?.length) return null;
  const capacity = Number(boatCapacity) === 6 ? 6 : 3, reach = model.R + 76,
    district = siteFoundationWater(surface, position, reach + 28),
    canal = siteFoundationWater({ proposed: surface.proposed }, position, reach + 28),
    primary = (surface.primaryCanal ?? []).slice(1).map((end, i) => [surface.primaryCanal[i], end]),
    level = surface.level - terrain.datum, bearing = accessAngle - model.lobby.angle,
    deck = clamp(floor, level + 0.21, level + 0.84), roofLevel = floor + model.floorHeight,
    plateDepth = model.slabThickness ?? BUILD_SECTION.slabThickness, ceiling = roofLevel - plateDepth,
    portals = siteFirehallPortals(model, position, bearing, district), { crane } = model,
    reachQuay = Math.ceil((floor - deck) / SITE_FIREHALL_QUAY_RISER);
  if (!portals.length || floor < level + 0.21 || ceiling < level + SITE_FIREBOAT.airDraft + 0.37 ||
      reachQuay > 2 * SITE_FIREHALL_QUAY_FLIGHT_LIMIT) return null;
  const banks = siteBoatBankSamples(surface.proposed, position, reach)
    .filter(sample => sample.distance >= model.R - 13)
    .map(sample => ({ ...sample, main: siteFirehallMainBank(sample.origin, sample.angle, primary) }));
  // Fully search the south bank before letting a closer bank or a branch win.
  for (const tier of [0,1,2]) {
    let best = null;
    for (const { origin, angle: normal, main } of banks) {
      if (tier === 0 ? !main?.south : tier === 1 ? !main || main.south : false) continue;
      const rims = tier < 2 ? [-1.35, 0.55, -3.8, -6.6, -10.8] : [-4.7, -8.1, -11.0, -1.3];
      for (const profile of siteFirehallProfiles(capacity)) for (const rim of rims)
        for (const offsetAngle of [0, -0.12, 0.12, -0.25, 0.25, -0.41, 0.41, -0.57, 0.57]) {
          const angle = normal + offsetAngle, cos = Math.cos(angle), sin = Math.sin(angle),
            { lanes, tandem, slip, quay } = profile, pitch = slip + quay,
            sideLane = quay + 0.62, halfWidth = lanes * pitch / 2 + sideLane - quay / 2,
            slipCenters = Array.from({ length: lanes }, (_, i) => (i - (lanes - 1) / 2) * pitch),
            endClear = 2.27, singleBack = rim - SITE_FIREBOAT.length - endClear,
            back = singleBack - (tandem ? SITE_FIREBOAT.length + 0.75 : 0),
            quayBack = back - (reachQuay > 9 ? 4.85 : 3.45), serviceBack = quayBack - 4.35,
            point = (s, across = 0) => [origin[0] + s*cos - across*sin, origin[1] + s*sin + across*cos],
            at = (s) => point(s, slipCenters[Math.floor((lanes - 1) / 2)]),
            radial = p => Math.hypot(...sub(p, position)),
            localStation = dot(sub(position, origin), [cos, sin]), localAcross = dot(sub(position, origin), [-sin, cos]),
            nearest = (a,b,pad=0) => radial(point(clamp(localStation,a,b), clamp(localAcross, -halfWidth + pad, halfWidth - pad)));
          if (nearest(serviceBack,rim) < model.R - 0.18 || nearest(serviceBack,rim) > model.R + SITE_FIREHALL_JOINT_MAX + 1.0) continue;
          const box = (a,b,lo=-halfWidth,hi=halfWidth) => [point(a,lo),point(b,lo),point(b,hi),point(a,hi)],
            outline = box(serviceBack,rim), dry = box(serviceBack,quayBack),
            radialExtent = Math.max(...outline.map(radial)), moat = craneMoatBounds(crane);
          const roofTop = roofLevel + SITE_FIREHALL_LANTERN_RISE;
          if (outline.some(p => p.some(v => Math.abs(v) > terrain.size/2 - 4)) ||
              (moat && radialExtent > moat.inner - 0.8 && nearest(serviceBack, rim) < moat.outer + 0.8) ||
              district.overlapsFootprint(dry) || context?.(outline, deck - 0.3, roofTop)) continue;
          const bay = { origin, angle, at, point, back, singleBack, quayBack, serviceBack, rim, halfWidth, sideLane, level, deck,
            serviceFloor: floor, ceiling, roofLevel, roofTop, plateDepth, wallThickness: facadeThickness(model),
            capacity, slipCenters, tandem, berthWidth: slip, quayWidth: quay, boat: SITE_FIREBOAT };
          const connection = siteFirehallJoint(bay, portals, position, district, floor, context);
          if (!connection || !siteFirehallClearsFeatures(model, position, bearing, outline, connection, floor, roofTop)) continue;
          const obstructsLobby = p => {
            const [dx, dz] = sub(p, position), along = dx * Math.cos(accessAngle) + dz * Math.sin(accessAngle),
              cross = dz * Math.cos(accessAngle) - dx * Math.sin(accessAngle);
            return Math.abs(along) < model.R + 23 && Math.abs(cross) < 4.1;
          };
          if ([...outline, ...connection.outline].some(obstructsLobby)) continue;
          // Test both sides of every launch lane. Extend the cut apron until each
          // slip reaches continuous canal water, keeping room to turn beyond the doors.
          const laneHalf = SITE_FIREBOAT.beam / 2 + 0.38, release = [],
            sides = slipCenters.flatMap(c => [c-laneHalf,c,c+laneHalf]);
          for (const across of sides) {
            const span = canal.spans(station => point(station,across), rim - 1.5, 32)
              .find(([from,to]) => from < rim + 18 && to - Math.max(from,rim) >= (tier < 2 ? 8.0 : 5.4));
            if (!span) break;
            release.push({ across, enter: span[0], leave: span[1] });
          }
          if (release.length !== sides.length) continue;
          const end = Math.max(rim + 1.0, ...release.map(q => q.enter + 1.10)),
            far = Math.min(...release.map(q => q.leave)),
            primaryCanal = primary.length > 0 && release.filter(({ across, enter, leave }) => primary.some(line =>
              canalWalkDistance(point((Math.max(enter,rim)+leave)/2,across),line).distance < 8.3)).length >= release.length / 2,
            canalWidth = release.map(q => q.leave-q.enter).sort((a,b)=>a-b)[Math.floor(release.length/2)];
          if (far < end + (tier < 2 ? 6.65 : 4.20) || tier < 2 && !primaryCanal) continue;
          const clearance = box(rim - 0.30, Math.min(far - 0.2,end+11.6), -halfWidth + 0.12, halfWidth - 0.12);
          if (context?.(clearance, level - SITE_FIREBOAT.draft, level + SITE_FIREBOAT.airDraft + 0.34)) continue;
          const probes = [-halfWidth+0.35,0,halfWidth-0.35],
            bankRise = Math.max(...[serviceBack, (serviceBack+quayBack)/2, quayBack].flatMap(s =>
              probes.map(x => siteTerrainHeight(terrain,...point(s,x)) - floor)));
          if (bankRise > SITE_FIREHALL_BANK_CUT_LIMIT || !primaryCanal && bankRise > 0.15) continue;
          const bankCut = bankRise > 0.15 ? bankRise + 0.14 : 0,
            wingUnderRail = crane?.runway === 'elevated' &&
              Math.max(radialExtent,...connection.outline.map(radial)) > crane.tower - crane.groundGauge / 2 - 1.1 &&
              nearest(serviceBack,rim) < crane.tower + crane.groundGauge / 2 + 1.1,
            [a,b,c,d] = box(quayBack,end),
            turning = Math.min(...release.map(q => q.leave-rim)),
            score = connection.score * 0.66 + Math.abs(offsetAngle)*8 + radialExtent * 0.055 + bankCut*3.0 +
              Math.abs(rim)*0.32 - 0.16*turning + (tandem ? 1.0 : 0) + (slip < 5 ? 1.6 : 0);
          if (score >= (best?.score ?? Infinity)) continue;
          best = { ...bay, connection, outline, end, wingUnderRail, primaryCanal, southBank: !!main?.south && primaryCanal,
            canalWidth, bankCut, clearance, triangles: [[a,b,c],[a,c,d]], score,
            area: (rim-serviceBack)*2*halfWidth + connection.area,
            maintenanceArea: (quayBack-serviceBack)*2*halfWidth + (connection.side ? sideLane*(rim-quayBack) : 0) + connection.area,
            contextReach: Math.max(radialExtent, ...clearance.map(radial)) + 8 };
        }
    }
    if (best) return siteFirehallRoofModules(siteFirehallWorkshop(best,model,position,bearing,terrain,district,context),
      model,position,bearing,context);
  }
  return null;
}

// Put the larger dry workroom where the land behind the slips actually widens.
// The narrow service strip still works where this extension cannot fit.
function siteFirehallWorkshop(bay, model, position, bearing, terrain, water, context) {
  const { serviceBack, halfWidth, point, roofLevel, serviceFloor, connection } = bay;
  for (const [width,depth] of [[6.4,4.7],[5.1,3.4],[4.3,2.7]]) for (const side of [-1,1]) {
    const center = side*(halfWidth-width/2-0.75), from = center-width/2, to = center+width/2,
      base = serviceBack-depth, area = width*depth;
    if (bay.area+area > siteFirehallReserve(bay.capacity) ||
        !connection.side && Math.abs(center-connection.station) < (width+connection.openingWidth)/2+0.3) continue;
    const outline = [point(base,from),point(serviceBack+0.13,from),point(serviceBack+0.13,to),point(base,to)],
      rise = Math.max(...outline.map(p=>siteTerrainHeight(terrain,...p)-serviceFloor));
    if (rise > SITE_FIREHALL_BANK_CUT_LIMIT || water.overlapsFootprint(outline) ||
        context?.(outline,serviceFloor-0.3,roofLevel) ||
        outline.some(p=>Math.hypot(...sub(p,position)) < model.R+0.10) ||
        !siteFirehallClearsFeatures(model,position,bearing,outline,connection,serviceFloor,roofLevel)) continue;
    return { ...bay, workshop: {from,to,base,center,outline}, area: bay.area+area,
      maintenanceArea: bay.maintenanceArea+area, bankCut: Math.max(bay.bankCut, rise > 0.15 ? rise+0.14 : 0),
      contextReach: Math.max(bay.contextReach,...outline.map(p=>Math.hypot(...sub(p,position))+8)) };
  }
  return bay;
}

// Two shortened cassettes land across the original service strip, clear of
// the lanterns and the crane. Their stair opens into the dry workshop below.
function siteFirehallRoofModules(bay, model, position, bearing, context) {
  const { halfWidth, serviceBack, roofLevel, point, angle, connection } = bay,
    { R, crane } = model, c = Math.cos(angle), s = Math.sin(angle),
    [dx,dz] = sub(position,bay.origin), projectU = dx*c+dz*s, projectV = dz*c-dx*s,
    stair = { station:serviceBack+1.45, width:1.55, start:-3.7, end:3.7 },
    top = roofLevel+MODULE.height+.21;
  if (halfWidth<7.3 || roofLevel-bay.serviceFloor < 2.7) return bay;
  const boxes = [];
  for (const side of [-1,1]) for (const length of [13.5,9,6.75,5.8]) {
    const v1 = side*(halfWidth-.68), v0 = v1-side*length,
      lo = Math.min(v0,v1), hi = Math.max(v0,v1);
    if (Math.abs(v0)<4.95 || bay.area+MODULE.width*(length+boxes.reduce((sum,p)=>sum+p.length,0)) > siteFirehallReserve(bay.capacity)) continue;
    const station = serviceBack+2.54, a = station-MODULE.width/2, b = station+MODULE.width/2,
      outline = [point(a,lo),point(b,lo),point(b,hi),point(a,hi)],
      near = Math.hypot(...sub(point(clamp(projectU,a,b),clamp(projectV,lo,hi)),position)),
      far = Math.max(...outline.map(p=>Math.hypot(...sub(p,position))));
    if (near < R+BUILD_SECTION.dockGap+MODULE.depth+.18 ||
        crane && far > crane.tower-crane.groundGauge/2-1.23 ||
        context?.(outline,roofLevel,top) || !siteFirehallClearsFeatures(model,position,bearing,outline,connection,bay.serviceFloor,top)) continue;
    boxes.push({ side, station, door:v0, end:v1, length, outline,
      programme:side<0 ? 'Watch office' : 'Crew ready room' });
    break;
  }
  if (!boxes.length) return bay;
  const area = boxes.reduce((sum,p)=>sum+p.length*MODULE.width,0);
  return { ...bay, roofModules: boxes, roofStair:stair, roofModuleArea:area, area:bay.area+area };
}

function siteFirehallFootprints(bay) {
  return [bay.outline,...(bay.workshop ? [bay.workshop.outline] : [])];
}

// Grade the footprint down to the ring threshold, with bank-side retaining
// returns at the workshop. Keep the terrain underneath a spanning link intact.
function siteFirehallBankProfile(bay, profile) {
  if (!bay?.bankCut) return profile;
  const faces = [...siteFirehallFootprints(bay), ...(!bay.connection.overWater ? [bay.connection.outline] : [])]
      .map(outline => siteDistrictRegion(outline).planes),
    floorEdge = bay.serviceFloor - 0.14, blend = 1.30;
  return (x,z,y) => {
    const height = profile ? profile(x,z,y) : y;
    if (height <= floorEdge) return height;
    const p = [x,0,z], distance = Math.max(0,Math.min(...faces.map(planes => Math.max(...planes.map(plane =>
      drawingDistance(p,plane)/Math.hypot(plane.x,plane.z))))));
    const t = clamp(1-distance/blend,0,1);
    return height-(height-floorEdge)*t*t*(3-2*t);
  };
}

function siteFirehallDoorRaised(bay, index) {
  const count = bay.slipCenters.length;
  return index === (count === 3 ? 1 : count - 2) || count >= 4 && index === 0;
}

// A door, its boat lane, and the flanking quay piers use the same bay grid.
function siteFirehallSlipGrid({ slipCenters, berthWidth, quayWidth }) {
  const slips = slipCenters.map(center => ({ center, left:center-berthWidth/2, right:center+berthWidth/2 })),
    piers = [slips[0].left-quayWidth/2,
      ...slips.slice(1).map(({left},i)=>(slips[i].right+left)/2),
      slips.at(-1).right+quayWidth/2];
  return { slips, piers };
}

// Recover local coordinate helpers from the stored wing origin and bearing.
function siteHydrateFirehall(data) {
  if (!data) return null;
  const [x, z] = data.origin, c = Math.cos(data.angle), s = Math.sin(data.angle),
    point = (station, across = 0) => [x + station * c - across * s, z + station * s + across * c],
    sectionCenter = data.slipCenters[Math.floor((data.slipCenters.length - 1) / 2)];
  return { ...data, point, at: (station) => point(station, sectionCenter) };
}

// Reserve module bays that overlap the wing at its height, ground bays over
// the basin, and the facade bay used by the workshop joint.
function siteFirehallDockConflicts(bay, model, position, bearing) {
  const planes = [...siteFirehallFootprints(bay), bay.connection.outline].map(corners => siteDistrictRegion(corners).planes),
    basin = siteFoundationWater({ proposed: bay.triangles }, position, model.R + 100), blocked = new Set();
  for (const slot of model.slots) {
    if (slot.blocked || bay.serviceFloor + slot.f * model.floorHeight - BUILD_SECTION.rootDepth > bay.roofTop + 0.14) continue;
    const { corners, angle } = siteModuleFootprint(model, slot, position, bearing),
      footprint = corners.map(([x, z]) => [x, 0, z]), axis = [Math.cos(angle), Math.sin(angle)],
      touchesWing = planes.some(outline => {
        const overlap = trimDrawingFace(footprint, outline);
        if (overlap.length < 3) return false;
        const closest = Math.min(...overlap.map(([x, , z]) => dot(sub([x, z], position), axis))),
          bottom = bay.serviceFloor + slot.f * model.floorHeight - dockTrussDepth(clamp((closest - model.R) /
            (MODULE.depth + BUILD_SECTION.dockGap), 0, 1)) - 0.14;
        return bottom < bay.roofTop + 0.12;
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

function siteFirehallCrewDecks(bay) {
  const side = bay.connection.side;
  if (!side) return [];
  const { halfWidth, sideLane, quayBack, rim } = bay,
    decks = (side === 2 ? [-1, 1] : [side]).map(edge => {
      const sides = [edge * halfWidth, edge * (halfWidth - sideLane)].sort((a, b) => a - b);
      return [quayBack - 0.07, rim - 0.04, ...sides];
    });
  if (side === 2) decks.push([rim - 2.10, rim, -halfWidth, halfWidth]);
  return decks;
}

function siteFirehallCrewGuards(bay, access) {
  const { halfWidth, sideLane, quayBack, rim } = bay, side = bay.connection.side;
  if (!side) return [];
  const front = side === 2, end = rim - (front ? 2.08 : 0.16);
  return (front ? [-1, 1] : [side]).map(face => {
    const edge = face * (halfWidth - sideLane),
      atLanding = access && edge > access.start - access.landing && edge < access.start,
      start = atLanding ? access.flights[0].station + access.width / 2 : quayBack;
    return { start, end, edge };
  }).filter(({ start, end }) => end > start);
}

function drawSiteFirehallQuayAccess(mesh, bay, access, concrete, steel, paving) {
  const { point, angle, deck, serviceFloor, ceiling, halfWidth, quayBack } = bay,
    { width, landing, start, end, middle, flights: [first, second], lift } = access,
    at = (station, across, y) => { const [x,z] = point(station, across); return [x,y,z]; },
    box = (station, across, y, w, h, length, paint) =>
      siteRideBox(mesh, point(station, across), y, w, h, length, angle, paint),
    rail = (points) => {
      const feet = points.map(([u, v, y]) => at(u, v, y)), raise = ([x, y, z]) => [x, y + 1.05, z],
        posts = feet.slice(1).flatMap((b, i) => {
          const a = feet[i], count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.45));
          return Array.from({ length: count }, (_, j) => drawingMix(a, b, j / count));
        });
      drawHandrailRun(mesh, feet.map(raise), steel, 0.065);
      for (const p of [...posts, feet.at(-1)]) drawAssemblyMember(mesh, p, raise(p), 0.057, steel);
    };
  mesh.mark('Site_Firehall_Quay_Retaining_Wall', 'Workshop retaining wall above the lower marine quay');
  box(quayBack - 0.18, 0, bay.level - 1.8, 2 * halfWidth, serviceFloor - bay.level + 1.62, 0.36, concrete);
  for (const [a,b] of [[-halfWidth, start-landing], [start, lift.across-lift.width/2], [lift.across+lift.width/2,halfWidth]]) {
    rail([[quayBack - 0.08, a, serviceFloor], [quayBack - 0.08, b, serviceFloor]]);
  }

  mesh.mark('Site_Firehall_Quay_Stair', 'Switchback stair between the ring-level workshop and the crew quay');
  const outer = second.station + width/2, inner = first.station - width/2;
  box(first.station, start-landing/2, serviceFloor-0.16, landing, 0.16, width, paving);
  box(second.station, start-landing/2, deck-0.13, landing, 0.13, width, paving);
  box((inner+outer)/2, end+landing/2, middle-0.18, landing, 0.18, outer-inner, paving);
  for (const station of [inner+0.13, outer-0.13])
    box(station, end+landing-0.17, deck, 0.22, middle-deck, 0.22, steel);
  for (const { station, from, to, upper, lower, risers } of [first, second]) {
    const tread = (to-from)/(risers-1), riser = (upper-lower)/risers;
    for (let j = 1; j < risers; j++)
      box(station, from + (j-0.5)*tread, upper - j*riser - 0.115, Math.abs(tread), 0.115, width, paving);
    for (const side of [-1,1]) {
      const u = station + side*(width/2-0.045),
        edge = (t, height) => at(u, from + (to-from)*t, upper + (lower-upper)*t + height);
      drawAssemblyMember(mesh, edge(0,-0.14), edge(1,-0.14), 0.13, steel);
    }
  }
  const left = inner + 0.045, right = outer - 0.045, main = first.station + width / 2 - 0.045,
    returnSide = second.station - width / 2 + 0.045;
  // Keep the workshop's side entry and the quay exit clear, while following both landings.
  rail([[left, start, serviceFloor], [left, end, middle], [left, end + landing, middle],
    [right, end + landing, middle], [right, end, middle], [right, start, deck]]);
  rail([[left, start - landing, serviceFloor], [main, start - landing, serviceFloor], [main, start, serviceFloor],
    [main, end, middle], [returnSide, end, middle], [returnSide, start, deck], [returnSide, start - landing, deck]]);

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

// Model sheets use the same hall and deck as the site views, in the core's local datum.
function drawFittedFirehall(mesh, model, plan, { winter = false, local = false, liveHall = false,
  canalDepth = plan?.canalDepth ?? 2 } = {}) {
  const bay = plan?.boatBay;
  if (!bay) return mesh;
  const target = mesh.mark ? mesh : meshBuilder(), kinds = ['solid', 'glass', 'lines'],
    concrete = rgb('#b3b1a1'), steel = rgb('#546e65'), paving = sitePavingColor(winter),
    starts = local ? Object.fromEntries(kinds.map(kind => [kind, target[kind].length])) : null;
  drawSiteFirehallBoatHall(target, bay, plan.terrain, concrete, steel, paving, winter, liveHall, canalDepth);
  drawSiteFirehallJoint(target, bay, model, plan, concrete, steel, paving);
  drawFirehallUpperRooms(target,bay,model,steel,paving);
  if (!local) drawSiteFirehallLights(target, bay);
  if (starts) for (const kind of kinds)
    placeMotionVertices(target[kind], starts[kind], target[kind].length - starts[kind], plan, true);
  // A Massing mesh already closed its builder. Preserve its group offsets when appending the annex.
  if (target !== mesh) {
    for (const group of target.groups) mesh.groups.push({ ...group,
      ...Object.fromEntries(kinds.map(kind => [kind, group[kind] + mesh[kind].length])) });
    for (const kind of kinds) for (const value of target[kind]) mesh[kind].push(value);
  }
  return mesh;
}

function siteFirehallDoor(bay) {
  const { connection, serviceFloor, ceiling, deck, level, boat, rim, berthWidth } = bay,
    head = Math.min(connection.side === 2 ? serviceFloor - 0.44 : ceiling - 0.38,
      Math.max(level + boat.airDraft + 0.43, deck + 3.91)),
    sill = level - 0.062, height = head - sill, rows = Math.ceil(height / 0.36);
  return { head, sill, height, rows, spacing: height / rows, width: berthWidth + 0.025, face: rim - 0.34 };
}

function siteFirehallPanelPose(door, distance) {
  const radius = 0.42, bend = door.height - radius, arc = radius * Math.PI / 2;
  if (distance <= bend) return [door.face, door.sill + distance, 0];
  if (distance >= bend + arc) return [door.face - radius - (distance - bend - arc), door.head, Math.PI / 2];
  const turn = (distance - bend) / radius;
  return [door.face - radius*(1-Math.cos(turn)), door.head-radius+radius*Math.sin(turn), turn];
}

function siteFirehallDoorPanel(door, row, opening) {
  return siteFirehallPanelPose(door,(row+0.5)*door.spacing+(door.height+0.28)*opening);
}

function drawSiteFirehallPanel(mesh, bay, door, row, offset, opening) {
  const [s,y,tilt] = siteFirehallDoorPanel(door,row,opening),
    c = Math.cos(tilt), t = Math.sin(tilt), panel = row % 2 ? rgb('#b36959') : rgb('#a65c4f'),
    at = (u,v,w) => {
      const [x,z] = bay.point(s+u*c-v*t,offset+w);
      return [x,y+u*t+v*c,z];
    }, thick = 0.052, h = (door.spacing-0.018)/2, w = door.width/2,
    faces = [-thick, thick].map(u => [at(u,-h,-w),at(u,h,-w),at(u,h,w),at(u,-h,w)]);
  mesh.quad(...faces[0].slice().reverse(),panel);
  mesh.quad(...faces[1],panel);
  for (let i=0; i<4; i++) {
    const j = (i+1)%4;
    mesh.quad(faces[0][i],faces[0][j],faces[1][j],faces[1][i],panel);
  }
  if (row === door.rows-3) for (const cross of [-1.45,0,1.45]) {
    const u = thick+0.003, v = h*0.63, a = cross-0.48, b = cross+0.48;
    mesh.quad(at(u,-v,a),at(u,v,a),at(u,v,b),at(u,-v,b),rgb('#92b3b5'));
  }
}

function siteFirehallObstacles(plan, features) {
  const bay = plan.boatBay, door = siteFirehallDoor(bay),
    dock = plan.canalAtrium, berth = plan.moduleBerth,
    footprints = (features?.docks ?? []).filter(Boolean).flatMap(({float,approach})=>[
      float.footprint, ...float.fleet.summer.map(({footprint})=>footprint),
      siteWaterRideAccessFootprint(approach.at(0),approach.at(approach.levels.at(-1)[0]),approach.width)
    ]);
  for (const portal of [dock?.portal,dock?.otherPortal].filter(Boolean)) {
    const { point, stair } = portal, { half, front } = CANAL_DOCK_LANDING,
      outline = (a,b,edge)=>[[a,0],[b,0],[b,edge],[a,edge]].map(([s,w])=>{
        const [x,,z] = point(s,w);
        return [x,z];
      });
    footprints.push(outline(-half,half,front));
    if (stair.run > .045) footprints.push(outline(stair.side*half,stair.side*(half+stair.run),front));
    if (portal.fleet) footprints.push(...portal.fleet.summer.map(({footprint})=>footprint));
  }
  if (berth) {
    const travel = sub(berth.launch,berth.point), c = Math.cos(berth.heading), s = Math.sin(berth.heading);
    footprints.push(siteFootprintAt(drawingMix(berth.point,berth.launch,.5),
      MODULE_FLOAT.width+Math.abs(dot(travel,[-s,c]))+.4,
      MODULE_FLOAT.length+Math.abs(dot(travel,[c,s]))+.4,berth.heading));
  }
  const { slips } = siteFirehallSlipGrid(bay),
    jambs = [[-bay.halfWidth,slips[0].left], ...slips.map(({right},i)=>[right,slips[i+1]?.left ?? bay.halfWidth])];
  for (const [left,right] of jambs) footprints.push([
    bay.point(door.face-.32,left),bay.point(bay.rim+.3,left),
    bay.point(bay.rim+.3,right),bay.point(door.face-.32,right)
  ]);
  return siteFirehallFootprintCheck([
    ...footprints.map(siteDistrictRegion),canalMooringDeckRegion(plan),...siteRunwayPierFootprints(plan)
  ]);
}

function siteFirehallFootprintCheck(regions) {
  const nearby = siteDistrictIndex(regions.filter(Boolean),12);
  return footprint => {
    const points = footprint.map(([x,z])=>[x,0,z]);
    return nearby(siteDistrictRegion(footprint)).some(({planes})=>trimDrawingFace(points,planes).length>=3);
  };
}

// Sweep the padded outline of the hull along a straight launch and return lane.
function siteFireboatLaunchFootprint(bay, point, travel) {
  const beam = bay.boat.beam+.36, length = bay.boat.length+.54,
    corners = SITE_FIREBOAT_HULL.map(([u,v])=>[u*length,v*beam]),
    swept = corners.flatMap(([u,v],i)=> {
      // During a straight move the widest points form parallel sides between the two poses.
      if (travel && (i===2 || i===6)) return i===2 ? [[u,v],[u+travel,v]] : [[u+travel,v],[u,v]];
      return [[u+(i>=3 && i<=5 ? travel : 0),v]];
    });
  return swept.map(([u,v])=>siteLine(point,bay.angle,v)(u));
}

function siteFirehallDispatch(plan, winter, features) {
  const bay = plan?.boatBay;
  if (winter || !bay?.clearance) return null;
  const [x,z] = bay.clearance[1], [a,b] = bay.origin, half = bay.boat.length/2,
    limit = (x-a)*Math.cos(bay.angle)+(z-b)*Math.sin(bay.angle),
    lead = bay.rim-half-1.2, out = limit-half-0.40;
  if (out < bay.rim+half+0.55) return null;
  const blocked = siteFirehallObstacles(plan,features), exits = bay.slipCenters.map(offset=>{
    const travel = out-lead,
      clear = distance => !blocked(siteFireboatLaunchFootprint(bay,bay.point(lead,offset),distance));
    if (clear(travel)) return out;
    let lower = 0, upper = travel;
    while (upper-lower > .1) {
      const middle = (lower+upper)/2;
      if (clear(middle)) lower = middle;
      else upper = middle;
    }
    return lower >= 1.2 ? lead+lower : lead;
  });
  const period = 12+bay.slipCenters.length*34, door = siteFirehallDoor(bay),
    ease = (time,start,stop) => {
      const t = clamp((time-start)/(stop-start),0,1);
      return t*t*(3-2*t);
    };
  return { bay, door, period, state(index,time) {
    const phase = mod(time,period)-6-index*34;
    return {
      opening: exits[index]>lead ? ease(phase,0.7,5.7)-ease(phase,28.2,32.4) : 0,
      center: lead+(exits[index]-lead)*(ease(phase,6.2,15.6)-ease(phase,17.1,27.6)),
      warning: exits[index]>lead && phase >= 0 && phase < 15.6 && mod(phase,1.05) < 0.55
    };
  } };
}

const firehallRoutes = new WeakMap();

function fitFirehallResponse(plan, features) {
  const bay = plan?.boatBay;
  if (!bay?.clearance) return null;
  const cached = firehallRoutes.get(plan);
  if (cached && cached.features === features) return cached.route;
  const { length } = bay.boat,
    wet = siteFoundationWater(plan.surface,bay.at(bay.rim),185),
    blocked = siteFirehallObstacles(plan,features),
    fits = (point, heading) => {
      // Enclose the fenders and the additional projection of the cabin as the boat banks.
      const banks = Math.abs(fireboatTurn(bay.angle,heading))>.001,
        beam = bay.boat.beam+(banks ? .8 : .36),
        corners = SITE_FIREBOAT_HULL.map(([u,v])=>siteLine(point,heading,v*beam)(u*(length+.54)));
      return !blocked(corners) && corners.every((p,i)=>[p,drawingMix(p,corners[(i+1)%corners.length],.5)]
        .every(q=>siteInsideOutline(q,bay.outline) || wet.overlaps(q)));
    },
    connects = (a,b) => {
      const turn = fireboatTurn(a.heading,b.heading);
      const checks = Math.abs(turn) > .0001 ? [.25,.5,.75,1] : [.5,1];
      return checks.every(t=>fits(drawingMix(a.p,b.p,t),a.heading+turn*t));
    };
  let best = null;
  for (const [index,offset] of bay.slipCenters.entries()) {
    const parked = bay.rim-length/2-1.2, rest = bay.point(parked,offset);
    // Try bending while the stern is still in the mouth. The padded hull
    // must clear both jambs and the opposite bank for the entire turn.
    for (const depth of [length*.18,length*.29,length*.39,length/2+.15,length/2+.45,7.4,8.6,10,11.5,13]) {
      const station = bay.rim+depth, start = bay.point(station,offset), steps = Math.ceil(station-parked),
        straight = Array.from({length:steps+1},(_,i)=>({p:bay.point(parked+(station-parked)*i/steps,offset),heading:bay.angle}));
      if (!fits(straight[0].p,bay.angle) || !straight.slice(1).every((sample,i)=>connects(straight[i],sample))) continue;
      for (const degrees of [0,10,-10,20,-20,30,-30,40,-40]) {
        // The West Village drawing coordinates increase toward geographic west.
        const east = Math.PI+degrees*Math.PI/180, turn = fireboatTurn(bay.angle,east);
        for (const radius of [24,18,14,12,9,7,5]) {
          const bank = Math.sign(turn)*radius, arc = Array.from({length:Math.abs(turn) > .0001 ? 16 : 0},(_,j)=>{
            const heading = bay.angle+turn*(j+1)/16;
            return {p:[start[0]+bank*(Math.sin(heading)-Math.sin(bay.angle)),
              start[1]+bank*(Math.cos(bay.angle)-Math.cos(heading))],heading};
          });
          if (!arc.every((sample,i)=>connects(arc[i-1] ?? straight.at(-1),sample))) continue;
          const samples = [...straight,...arc], tangent = siteLine(samples.at(-1).p,east);
          for (let distance=1; distance<=97; distance++) {
            const sample = {p:tangent(distance),heading:east};
            if (!connects(samples.at(-1),sample)) break;
            samples.push(sample);
          }
          const eastward = rest[0]-samples.at(-1).p[0];
          const score = eastward-5.0*depth;
          if (eastward >= 18 && score > (best?.score ?? -Infinity))
            best = { index, offset, samples, eastward, score, turnStart:steps, turnEnd:steps+arc.length };
        }
      }
    }
  }
  if (best) {
    // Start feeding the wheel in while the bow comes through the mouth.
    // Keep the fitted centerline and test the gently advancing heading at
    // the same clearance as the full arc before accepting the earlier steer.
    const distances = [0];
    for (let i=1;i<best.samples.length;i++)
      distances.push(distances[i-1]+Math.hypot(...sub(best.samples[i].p,best.samples[i-1].p)));
    const bend = distances[best.turnStart];
    for (const lead of [3.6,3.0,2.5,1.9,1.4,.8]) {
      let ahead = 1;
      const steered = best.samples.map((sample,i)=>{
        const fade = clamp(1-(distances[i]-bend)/3.5,0,1);
        if (fade <= 0) return sample;
        const at = Math.min(distances.at(-1),distances[i]+lead);
        while (ahead < distances.length-1 && distances[ahead] < at) ahead++;
        const a = best.samples[ahead-1].heading, b = best.samples[ahead].heading,
          t = (at-distances[ahead-1])/(distances[ahead]-distances[ahead-1]),
          look = a+fireboatTurn(a,b)*t,
          change = fade*clamp(fireboatTurn(sample.heading,look)*.55,-.058,.058);
        return {...sample,heading:sample.heading+change};
      });
      if (!steered.slice(1).every((sample,i)=>connects(steered[i],sample))) continue;
      best.samples = steered;
      const first = steered.findIndex(sample=>Math.abs(fireboatTurn(bay.angle,sample.heading))>.008);
      if (first >= 0) best.turnStart = first;
      break;
    }
  }
  const route = best && timeFirehallResponse(bay,best);
  firehallRoutes.set(plan,{ features,route });
  return route;
}

function siteFirehallResponseClearance(plan, features, winter) {
  const route = winter ? null : fitFirehallResponse(plan,features);
  return route?.blocks ?? (()=>false);
}

function fireboatTurn(from,to) {
  return Math.atan2(Math.sin(to-from),Math.cos(to-from));
}

function timeFirehallResponse(bay, route) {
  const { samples, turnStart, turnEnd } = route, distances = [0], times = [0], castOff = 2.95;
  const swept = samples.slice(1).map(({p,heading},i)=>{
    const start = samples[i], turn = fireboatTurn(start.heading,heading),
      shift = Math.hypot(...sub(start.p,p)), angle = start.heading+turn/2,
      pad = shift+Math.hypot(bay.boat.beam,bay.boat.length)*Math.abs(turn)/2;
    return siteDistrictRegion(siteFootprintAt(drawingMix(start.p,p,.5),bay.boat.beam+.8+pad,bay.boat.length+.54+pad,angle));
  });
  for (let i=1;i<samples.length;i++) distances.push(distances.at(-1)+Math.hypot(...sub(samples[i].p,samples[i-1].p)));
  const speeds = distances.map(distance=>Math.min(Math.sqrt(4.4*distance),
    3.9+1.4*clamp((distance-distances[turnStart])/7,0,1)+3.1*clamp((distance-distances[turnEnd])/12,0,1)));
  for (let i=1;i<samples.length;i++) times.push(times.at(-1)+2*(distances[i]-distances[i-1])/(speeds[i-1]+speeds[i]));
  const duration = castOff+times.at(-1), span = (values,value)=>Math.max(1,values.findIndex(v=>v>=value)),
    along = (distance)=>{
      const i = span(distances,clamp(distance,0,distances.at(-1))), a = samples[i-1], b = samples[i],
        t = clamp((distance-distances[i-1])/(distances[i]-distances[i-1]),0,1);
      return { p:drawingMix(a.p,b.p,t), yaw:a.heading+fireboatTurn(a.heading,b.heading)*t };
    };
  return { ...route, duration, castOff, blocks:siteFirehallFootprintCheck(swept), state(time) {
    const drive = clamp(time-castOff,0,times.at(-1)), i = span(times,drive),
      dt = times[i]-times[i-1], t = drive-times[i-1], acceleration = (speeds[i]-speeds[i-1])/dt,
      speed = speeds[i-1]+acceleration*t,
      distance = clamp(distances[i-1]+speeds[i-1]*t+.5*acceleration*t*t,0,distances.at(-1)),
      {p,yaw} = along(distance), moving = drive>0 && time<duration-.02,
      turning = fireboatTurn(along(distance-2.2).yaw,along(distance+2.2).yaw)/4.4,
      lean = clamp(Math.atan(speed*speed*turning/9.81),-.16,.16),
      trim = .049*clamp(speed/8.4,0,1)+.008*Math.sin(drive*3.6)*clamp(speed/4,0,1),
      heave = .035*Math.sin(drive*5)*clamp(speed/5,0,1),
      doorT = clamp((time-.10)/2.7,0,1);
    return { opening:doorT*doorT*(3-2*doorT), warning:time>.06 && time<9 && mod(time,.93)<.44,
      boat:{p,yaw,pitch:trim,roll:lean,level:bay.level+heave},
      flash:time>.06 && time<duration-.02, wake:moving && distance>distances[turnStart]+2 && speed>4.5 };
  }};
}

function fireboatBasis({yaw,pitch,roll}) {
  const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch),
    cr = Math.cos(roll), sr = Math.sin(roll);
  return {forward:[c*cp,sp,s*cp],up:[-c*sp*cr-s*sr,cp*cr,-s*sp*cr+c*sr]};
}

function siteFirehallBeacon(bay, door, offset, lit) {
  return [bay.rim+(lit ? 0.375 : 0.235),door.head+0.487,offset+0.56];
}

function fireboatFlash(time, side) {
  const phase = mod(time, .84);
  return side < 0 ? phase < .12 || phase >= .21 && phase < .34 : phase >= .43 && phase < .56 || phase >= .64 && phase < .77;
}

function drawFireboatFlash(mesh, bay, center, offset, side, flashing) {
  const cross = offset+side*.32, top = bay.level+(flashing ? 2.933 : 2.74),
    lens = (u,v) => {
      const [x,z] = bay.point(center+.07+u,cross+v);
      return [x,top,z];
    }, color = rgb(side<0 ? '#ff443e' : '#f9e8e4'),
    corners = [lens(-.126,-.294),lens(-.126,.294),lens(.126,.294),lens(.126,-.294)],
    low = p=>[p[0],p[1]-.075,p[2]];
  mesh.quad(...corners,color,mesh.solid,RIDE_LENS);
  for (let i=0;i<corners.length;i++) {
    const a = corners[i], b = corners[(i+1)%corners.length];
    mesh.quad(b,a,low(a),low(b),color,mesh.solid,RIDE_LENS);
  }
}

function poseFireboatMesh(mesh, starts, bay, center, offset, boat) {
  const [x,z] = bay.point(center,offset), c = Math.cos(bay.angle), s = Math.sin(bay.angle),
    {forward,up} = fireboatBasis(boat), side = cross(forward,up),
    rotate = (u,y,v)=>forward.map((value,i)=>u*value+y*up[i]+v*side[i]);
  for (const kind of ['solid','glass','lines']) {
    const vertices = mesh[kind];
    for (let i=starts[kind];i<vertices.length;i+=10) {
      const u = vertices[i]-x, v = vertices[i+2]-z,
        p = rotate(c*u+s*v,vertices[i+1]-bay.level,-s*u+c*v),
        nx = vertices[i+3], nz = vertices[i+5], n = rotate(c*nx+s*nz,vertices[i+4],-s*nx+c*nz);
      vertices[i] = p[0]+boat.p[0];
      vertices[i+1] = p[1]+boat.level;
      vertices[i+2] = p[2]+boat.p[1];
      for (let j=0;j<3;j++) vertices[i+3+j] = n[j];
    }
  }
}

function drawFireboatWake(mesh, bay, point, heading, visible) {
  const stern = bay.boat.length/2, level = bay.level+(visible ? .029 : -2.6),
    pale = rgb('#dcebe7');
  for (const side of [-1,1]) {
    for (let i=0;i<5;i++) {
      const from = -stern-.62-i*1.05, to = from-.83, spread = side*i*.19,
        p = (u,v)=>{ const [x,z] = siteLine(point,heading,side*.75+spread+v)(u); return [x,level+.002*i,z]; };
      // Taper the disturbed water as it trails the hull.
      mesh.quad(p(from,-.12),p(to,-.17),p(to,.17),p(from,.12),pale,mesh.glass,.52-i*.068);
    }
  }
}

function drawSiteFirehallDispatch(mesh, dispatch, time, nativeMotion = false, response = null, responseTime = 0, only = -1) {
  if (!dispatch) return [];
  const { bay, door } = dispatch, amber = rgb('#ffc259'), ranges = [];
  for (const [i, offset] of bay.slipCenters.entries()) {
    if (only >= 0 && only !== i) continue;
    const normal = dispatch.state(i,response ? 0 : time),
      shot = response?.index === i ? response.state(responseTime) : null,
      { center } = normal, { opening, warning } = shot ?? normal,
      starts = Object.fromEntries(['solid','glass','lines'].map(kind=>[kind,mesh[kind].length]));
    mesh.mark('Site_Firehall_Rescue_Boat',`Slip ${i+1}`);
    markSiteMotionPart(mesh,'Site_Firehall_Rescue_Boat',`fireboat-${i}`,nativeMotion);
    drawSiteFireboat(mesh,bay,center,offset,bay.level);
    for (const side of [-1,1]) {
      markSiteMotionPart(mesh,'Site_Firehall_Rescue_Lightbar',`firehall-flash-${i}-${side}`,nativeMotion);
      drawFireboatFlash(mesh,bay,center,offset,side,shot?.flash && fireboatFlash(responseTime,side));
    }
    if (shot) poseFireboatMesh(mesh,starts,bay,center,offset,shot.boat);
    markSiteMotionPart(mesh,'Site_Firehall_Rescue_Wake',`firehall-wake-${i}`,nativeMotion);
    drawFireboatWake(mesh,bay,shot?.boat.p ?? bay.point(center,offset),shot?.boat.yaw ?? bay.angle,shot?.wake);
    mesh.mark('Site_Firehall_Bay_Alarm_Lights',`Slip ${i+1}`);
    markSiteMotionPart(mesh,'Site_Firehall_Bay_Alarm_Lights',`firehall-beacon-${i}`,nativeMotion);
    const [s,y,cross] = siteFirehallBeacon(bay,door,offset,warning),
      lens = (u,v) => { const [x,z] = bay.point(s,cross+u); return [x,y+v,z]; };
    mesh.quad(lens(-.107,-.056),lens(-.107,.056),lens(.107,.056),lens(.107,-.056),amber,mesh.solid,RIDE_LENS);
    mesh.mark('Site_Firehall_Garage_Doors_Moving',`Slip ${i+1} sectional door`);
    for (let row=0; row<door.rows; row++) {
      markSiteMotionPart(mesh,'Site_Firehall_Garage_Doors_Moving',`firehall-door-${i}-${row}`,nativeMotion);
      drawSiteFirehallPanel(mesh,bay,door,row,offset,opening);
    }
    ranges[i] = Object.fromEntries(Object.entries(starts).map(([kind,start])=>[kind,[start,mesh[kind].length]]));
  }
  return ranges;
}

function drawSiteFirehallBoatHall(mesh, bay, terrain, concrete, steel, paving, winter = false, liveHall = false, canalDepth = 2) {
  if (!bay) return;
  const { back, quayBack, serviceBack, rim, halfWidth, angle, point, level, deck, serviceFloor, ceiling, roofLevel,
    plateDepth, wallThickness, slipCenters, boat, quayWidth, sideLane, connection: joint } = bay,
    walls = rgb('#b7b9af'), siding = rgb('#6c534a'), trim = rgb('#ddba8e'), roof = rgb('#667a73'), glass = rgb('#92b3b5'),
    box = (along, across, y, width, height, length, color) => {
      const [x, z] = point(along, across);
      mesh.box(x, y, z, width, height, length, angle, color, true);
    },
    vertex = (along, across, y) => { const [x, z] = point(along, across); return [x, y, z]; },
    longitudinal = (from, to, cross, y, width, height, color) => box((from + to) / 2, cross, y, width, height, to - from, color),
    transverse = (along, from, to, y, length, height, color) => box(along, (from + to) / 2, y, to - from, height, length, color),
    { slips, piers:fingers } = siteFirehallSlipGrid(bay),
    frames = [serviceBack + 0.25, quayBack, (back + rim) / 2, rim - 0.30],
    pierStations = [...frames.slice(0, -1), back + 1.6],
    frontEntry = joint.side === 2, roofFace = rim - 0.16,
    frontSolid = [[-halfWidth, slips[0].left], ...slips.slice(1).map(({ left }, i) => [slips[i].right, left]),
      [slips.at(-1).right, halfWidth]],
    bed = (x, z) => Math.min(level - canalDepth, siteTerrainHeight(terrain, x, z)),
    door = siteFirehallDoor(bay), doorHead = door.head;
  mesh.mark('Site_Firehall_Boat_Garage_Deck_Surface', 'Service quay and parallel finger piers');
  transverse((back + quayBack) / 2, -halfWidth, halfWidth, deck - 0.26, back - quayBack, 0.26, paving);
  for (const cross of fingers) {
    longitudinal(back, rim + 0.26, cross, deck - 0.26, quayWidth, 0.26, paving);
    for (const station of [back + 0.9, (back + rim) / 2, rim - 1.2]) {
      box(station, cross - quayWidth / 2 + 0.17, deck, 0.18, 0.26, 0.2, steel);
      box(station, cross + quayWidth / 2 - 0.17, deck, 0.18, 0.26, 0.2, steel);
    }
  }

  mesh.mark('Site_Firehall_Boat_Foundations', 'Dry-bank support and piled bearing along the wet quays');
  transverse((serviceBack + quayBack) / 2, -halfWidth, halfWidth, serviceFloor - 0.29, quayBack - serviceBack, 0.29, concrete);
  for (const cross of fingers) for (const station of pierStations) {
    const [x, z] = point(station, cross), wet = station >= quayBack,
      top = station < quayBack ? serviceFloor - 0.18 : deck - 0.18,
      low = wet ? bed(x, z) - 0.20 : Math.min(top - 0.25, siteTerrainHeight(terrain, x, z) - 0.42);
    box(station, cross, low, 0.47, top - low, 0.47, concrete);
    drawSitePile(mesh, x, z, low, concrete, SITE_PILE_DISPLAY_LENGTH, 0.17);
  }
  const mouthBase = level - 0.26, mouthThickness = 0.36;
  mesh.mark('Site_Firehall_Mouth_Foundations', 'Concrete jamb stems continue through the canal bed to bored piles');
  for (const [a, b] of frontSolid) {
    const [x, z] = point(roofFace, (a + b) / 2), pileHead = bed(x, z) - 0.48;
    transverse(roofFace, a, b, pileHead, mouthThickness, mouthBase - pileHead, concrete);
    drawSitePile(mesh, x, z, pileHead, concrete, SITE_PILE_DISPLAY_LENGTH, 0.17);
  }

  mesh.mark('Site_Firehall_Boat_Maintenance', 'Marine workshop, gear storage, washdown and continuous transfer quay');
  const rear = joint.side === 0,
    opening = rear ? [joint.station - joint.openingWidth / 2, joint.station + joint.openingWidth / 2] : null,
    shopEntry = bay.workshop && [bay.workshop.center-1.28,bay.workshop.center+1.28],
    rearCuts = [opening,shopEntry].filter(Boolean).sort(([a],[b])=>a-b),
    rearSpans = [-halfWidth,...rearCuts.flat(),halfWidth];
  for (let i=1;i<rearSpans.length;i+=2) {
    const [from,to] = [rearSpans[i-1],rearSpans[i]];
    transverse(serviceBack + wallThickness / 2, from, to, serviceFloor - 0.26, wallThickness, ceiling - serviceFloor + 0.26, walls);
  }
  if (opening) transverse(serviceBack + 0.16, ...opening, ceiling - 0.38, 0.34, 0.38, steel);
  if (shopEntry) {
    const { base, center, from, to } = bay.workshop, w=to-from,
      top=ceiling-0.38, timber=rgb('#b9956d');
    mesh.mark('Site_Firehall_Workshop_Deck_Surface', 'Dry gear repair and washdown workroom');
    transverse((base+serviceBack)/2,from,to,serviceFloor-0.28,serviceBack-base+.08,0.28,concrete);
    mesh.mark('Site_Firehall_Workshop_Enclosure', 'Set-back dry workroom under a lower metal roof');
    transverse(serviceBack+0.12,...shopEntry,serviceFloor+2.37,0.32,ceiling-serviceFloor-2.37,walls);
    transverse(base+0.12,from,to,serviceFloor-0.25,0.24,top-serviceFloor+0.25,walls);
    for (const edge of [from,to]) longitudinal(base,serviceBack+0.12,edge,serviceFloor-0.25,0.24,top-serviceFloor+0.25,siding);
    transverse((base+serviceBack)/2,from-.14,to+.14,top,serviceBack-base+.32,0.22,roof);
    transverse((base+serviceBack)/2,from+.12,to-.12,top-.03,serviceBack-base,0.04,walls);
    transverse(base+0.53,from+.40,to-.40,serviceFloor,0.79,0.91,steel);
    transverse(base+0.53,from+.34,to-.34,serviceFloor+0.91,0.88,0.06,timber);
    box(base+1.87,center+w/2-.51,serviceFloor,0.78,2.13,1.2,siding);
  }
  const clearOfDoor = (offset, width) => rearCuts.every(([a,b]) => offset + width/2 + .22 < a || offset - width/2 - .22 > b);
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

  // Keep the upper staff route inside the weather envelope. The crossing above
  // the slip heads bears on the jambs and leaves the boat envelope open below.
  if (joint.side) {
    mesh.mark('Site_Firehall_Crew_Deck_Surface', 'Ring-level crew gallery to the dry workshop');
    for (const [from, to, left, right] of siteFirehallCrewDecks(bay))
      transverse((from + to) / 2, left, right, serviceFloor - 0.24, to - from, 0.24, paving);
    mesh.mark('Site_Firehall_Crew_Deck_Guards', 'Crew gallery guards open where the workshop stair landing meets the deck');
    for (const { start, end, edge } of siteFirehallCrewGuards(bay, access))
      longitudinal(start, end, edge, serviceFloor, 0.09, 1.04, walls);
    if (frontEntry) {
      transverse(rim - 2.08, -halfWidth + sideLane, halfWidth - sideLane, serviceFloor, 0.09, 1.04, walls);
    }
  }

  mesh.mark('Site_Firehall_Boat_Structure', 'Sealed wall returns with boat-hall roof framing above the slip envelopes');
  for (const side of [-1, 1]) {
    const connected = joint.side === side, cross = side * (halfWidth - wallThickness / 2),
      mouth = connected ? [joint.station - joint.openingWidth / 2, joint.station + joint.openingWidth / 2] : null,
      runs = mouth ? [[serviceBack, mouth[0]], [mouth[1], rim]] : [[serviceBack, rim]],
      low = level - 0.27;
    const shell = [rgb('#b3b9ac'),rgb('#c6b496'),rgb('#a3afac'),rgb('#ad7462'),rgb('#bcb8a9')];
    for (const [from, to] of runs) {
      const stations = [from,...frames.filter(s=>s>from+.10 && s<to-.10),to];
      for (let i=1;i<stations.length;i++) {
        const a = stations[i-1], b = stations[i], finish = shell[(i+Number(side>0))%shell.length],
          outside = side*(halfWidth+.034), band = serviceFloor+.11;
        longitudinal(a,b,cross,low,wallThickness,ceiling-low,walls);
        longitudinal(a+.045,b-.045,outside,band,.076,ceiling-band-.10,finish);
        for (const y of [band+.18,band+.96,ceiling-.28])
          longitudinal(a+.045,b-.045,outside+side*.038,y,.027,.045,materialTint(finish,.72));
        box(a+.055,outside,band,.10,ceiling-band,.11,steel);
        box(b-.055,outside,band,.10,ceiling-band,.11,steel);
      }
    }
    if (mouth) {
      longitudinal(...mouth, cross, ceiling - 0.38, 0.36, 0.38, steel);
      longitudinal(...mouth, cross, low, wallThickness, serviceFloor - low - 0.03, walls);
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
  mesh.mark('Site_Firehall_Boat_Structure', 'Roof members follow the slip piers and finger quays');
  for (const cross of fingers)
    longitudinal(quayBack,frames.at(-1),cross,ceiling-.28,.24,.28,steel);
  mesh.mark('Site_Firehall_Mouth_Enclosure', 'Solid harbor-facing piers and sealed wall above the sectional doors');
  const portal = frontEntry ? [joint.station-joint.openingWidth/2,joint.station+joint.openingWidth/2] : null;
  for (const [a,b] of frontSolid) {
    transverse(roofFace, a, b, mouthBase, mouthThickness, doorHead - mouthBase, walls);
    transverse(roofFace+0.195, a+0.08,b-0.08, level+0.10, 0.06, doorHead-level-0.21, siding);
  }
  const facadeBand = (from,to,low,high) => {
    if (to - from > 0.025 && high > low)
      transverse(roofFace,from,to,low,0.36,high-low,walls);
  };
  facadeBand(-halfWidth,halfWidth,doorHead,portal ? serviceFloor : ceiling);
  if (portal) {
    facadeBand(-halfWidth,portal[0],serviceFloor,ceiling);
    facadeBand(portal[1],halfWidth,serviceFloor,ceiling);
  }
  transverse(rim + 0.22,-halfWidth,halfWidth,doorHead + 0.22,0.85,0.17,roof);
  for (const [i,{left:a,right:b}] of slips.entries()) {
    for (const side of [a,b]) box(roofFace+0.18,side,level-0.21,0.095,doorHead-level+0.21,0.10,steel);
    const textY = doorHead + 0.54;
    if (textY < ceiling - 0.24 && (!portal || textY < serviceFloor - 0.20 || a > portal[1] || b < portal[0])) {
      transverse(rim + 0.045,(a+b)/2-.38,(a+b)/2+.38,textY,0.10,0.28,siding);
      for (let j=0;j<=i;j++) box(rim+0.105,(a+b)/2+(j-i/2)*0.115,textY+.049,0.041,0.175,0.018,trim);
    }
    for (const side of [a-.16,b+.16]) if (!portal || side < portal[0]-.12 || side > portal[1]+.12)
      box(roofFace+.235,side,doorHead+.10,.17,Math.max(.10,ceiling-doorHead-.10),.19,steel);
  }
  // The service basin stays wet under the doors. Tracks and raised panels leave the boat openings unobstructed.
  const { sill, height: doorHeight, width } = door, track = rgb('#63736f'), hood = rgb('#5a655c'), amber = rgb('#7c4a2c');
  mesh.mark('Site_Firehall_Garage_Door_Tracks', 'Galvanized jamb guides and overhead tracks at each slip');
  for (const offset of slipCenters) for (const side of [-1, 1]) {
    const cross = offset + side * (width / 2 + 0.055);
    const bend = doorHeight - 0.42;
    const guide = d => {
      const [s,y] = siteFirehallPanelPose(door,d);
      return vertex(s,cross,y);
    };
    let start = vertex(door.face,cross,sill);
    for (const d of [bend, bend+0.22, bend+0.44, bend+0.66, doorHeight*2+0.51]) {
      const end = guide(d);
      drawAssemblyMember(mesh,start,end,0.074,track);
      start = end;
    }
  }
  mesh.mark('Site_Firehall_Bay_Alarm_Housings', 'Small amber departure beacons above the slip doors');
  for (const offset of slipCenters) {
    box(rim+0.24,offset+0.56,doorHead+0.40,0.27,0.18,0.20,hood);
    box(rim+0.348,offset+0.56,doorHead+0.427,0.22,0.12,0.026,amber);
  }
  if (!liveHall) {
    for (const [index, offset] of slipCenters.entries()) {
      const open = siteFirehallDoorRaised(bay,index);
      mesh.mark(open ? 'Site_Firehall_Garage_Doors_Open' : 'Site_Firehall_Garage_Doors_Closed',
        `Slip ${index + 1} sectional door · ${open ? 'raised' : 'closed'}`);
      for (let row = 0; row < door.rows; row++)
        drawSiteFirehallPanel(mesh,bay,door,row,offset,open ? 1 : 0);
    }
  }
  drawSiteFirehallRoof(mesh, bay, vertex, longitudinal, transverse, roof, siding);

  // The same slips show boats afloat in summer and on cradles in winter.
  const lead = rim - boat.length / 2 - 1.2,
    stowed = winter ? Math.max(0, Math.min(boat.draft + 0.06, ceiling - level - 2.91)) : 0,
    hullLevel = level + stowed;
  for (const [index, offset] of slipCenters.entries()) {
    for (const rear of index < bay.tandem ? [false,true] : [false]) {
      if (liveHall && !rear) continue;
      const center = rear ? lead-boat.length-0.75 : lead, name = `Slip ${index+1}${rear ? ' reserve' : ''}`;
      if (winter) {
        mesh.mark('Site_Firehall_Boat_Storage_Hoist',name);
        for (const station of [center - 2.7, center + 2.7]) {
          transverse(station, offset - boat.beam / 2, offset + boat.beam / 2, hullLevel - boat.draft - 0.08, 0.32, 0.16, steel);
          for (const side of [-1, 1]) longitudinal(station - 0.08, station + 0.08, offset + side * (boat.beam / 2 + 0.09),
            hullLevel - boat.draft, 0.07, ceiling - 0.14 - hullLevel + boat.draft, steel);
        }
      }
      mesh.mark(winter ? 'Site_Firehall_Winter_Boat_Storage' : 'Site_Firehall_Rescue_Boat',name);
      drawSiteFireboat(mesh,bay,center,offset,hullLevel,winter);
    }
  }
}

function drawSiteFireboat(mesh, bay, center, offset, hullLevel, winter = false) {
    const {boat, point, angle} = bay,
      red = rgb('#a7483c'), white = rgb('#eadfca'), dark = rgb('#344440'), glass = rgb('#678788'), steel = rgb('#8d9a92'),
      rubber = rgb('#363934'), deck = rgb('#9caba2'), signal = rgb('#d9a85b'),
      hull = SITE_FIREBOAT_HULL,
      hullPoint = ([u, v], y, scale = 1) => {
        const [x,z] = point(center + u*boat.length*scale, offset + v*boat.beam*scale);
        return [x,y,z];
      },
      box = (station, cross, y, width, height, length, color) => {
        const [x,z] = point(station,cross);
        mesh.box(x,y,z,width,height,length,angle,color,true);
      };
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      mesh.quad(hullPoint(a, hullLevel - boat.draft + 0.1, 0.74), hullPoint(b, hullLevel - boat.draft + 0.1, 0.74),
        hullPoint(b, hullLevel + 0.22, .96), hullPoint(a, hullLevel + 0.22, .96), red);
      mesh.quad(hullPoint(a,hullLevel+.22,.96),hullPoint(b,hullLevel+.22,.96),
        hullPoint(b,hullLevel+.35,.978),hullPoint(a,hullLevel+.35,.978),white);
      mesh.quad(hullPoint(a,hullLevel+.35,.978),hullPoint(b,hullLevel+.35,.978),
        hullPoint(b,hullLevel+.60),hullPoint(a,hullLevel+.60),red);
      mesh.tri(hullPoint([0, 0], hullLevel + 0.6), hullPoint(b, hullLevel + 0.6), hullPoint(a, hullLevel + 0.6), deck);
      drawAssemblyMember(mesh,hullPoint(a,hullLevel+.49),hullPoint(b,hullLevel+.49),.075,rubber);
      const keel = hullLevel - boat.draft + 0.1;
      mesh.tri(hullPoint([0, 0], keel, 0.74), hullPoint(a, keel, 0.74), hullPoint(b, keel, 0.74), red);
    }
    const part = (s,c,y,w,h,l,color) => box(center+s,offset+c,hullLevel+y,w,h,l,color),
      at = (s,c,y) => { const [x,z] = point(center+s,offset+c); return [x,hullLevel+y,z]; },
      tube = (a,b,r,color) => drawAssemblyMember(mesh,at(...a),at(...b),r,color);
    // An angled pilothouse gives the working boat a distinct profile at water level.
    const cabin = [[-1.16,-1.34],[1.65,-1.34],[2.32,-.91],[2.32,.91],[1.65,1.34],[-1.16,1.34]],
      upper = ([s,c])=>[s-.27,c*.94,2.61],
      lower = ([s,c])=>[s,c,1.91],
      corner = ([s,c],y)=>at(s,c,y);
    for (let i=0;i<cabin.length;i++) {
      const a=cabin[i], b=cabin[(i+1)%cabin.length], lowA=lower(a), lowB=lower(b), topA=upper(a), topB=upper(b);
      mesh.quad(corner(b,.59),corner(a,.59),at(...lowA),at(...lowB),red);
      mesh.quad(at(...lowB),at(...lowA),at(...topA),at(...topB),glass);
      tube(lowA,lowB,.047,dark);
      tube(topA,topB,.048,white);
      tube(lowA,topA,.042,dark);
    }
    part(.39,0,2.62,2.75,.13,3.72,white);
    part(-.22,0,2.758,2.22,.038,2.33,deck);
    part(.07,0,2.75,1.37,.092,.29,dark);
    part(.07,-.32,2.842,.58,.087,.24,rgb('#a74d49'));
    part(.07,.32,2.842,.58,.087,.24,rgb('#d4c2b6'));
    for (const side of [-1,1]) {
      for (const station of [-.40,.67])
        tube([station,side*1.35,1.91],[station-.27,side*1.27,2.61],.039,dark);
      part(-.71,side*1.354,.78,.113,1.13,.64,dark);
      part(-.71,side*1.415,1.47,.026,.32,.41,glass);
      part(-.86,side*1.433,1.20,.036,.032,.16,steel);
      part(1.51,side*1.47,2.48,.23,.10,.23,rubber);
      part(1.51,side*1.47,2.58,.18,.085,.16,rgb(side>0?'#cb4740':'#3b8b68'));
      for (const station of [-4.5,-3.05,-1.8,2.68,3.62,4.57]) {
        const rail = s => side*(s>3.5 ? 1.34-(s-3.5)*.48 : 1.53);
        tube([station,rail(station),.62],[station,rail(station),1.22],.034,steel);
        if (station!==-1.8 && station!==4.57) {
          const next = ({'-4.5':-3.05,'-3.05':-1.8,'2.68':3.62,'3.62':4.57})[station];
          tube([station,rail(station),1.22],[next,rail(next),1.22],.035,steel);
        }
      }
      part(-4.44,side*.76,.22,.54,.85,.94,dark);
      part(-4.55,side*.76,1.07,.38,.09,.63,steel);
      part(-3.26,side*1.04,.62,.65,.43,1.18,white);
      part(-3.26,side*1.04,1.04,.63,.055,1.15,rubber);
      part(-2.18,side*.74,.62,.31,.33,.39,signal);
      for (const s of [-4.94,3.98]) {
        part(s,side*1.10,.60,.24,.06,.35,steel);
        tube([s-.12,side*1.10,.69],[s+.12,side*1.10,.69],.038,dark);
      }
      // Deck handholds and the removable hose tray sit below the side rails.
      tube([-2.36,side*.99,1.01],[-1.52,side*.99,1.01],.037,steel);
      for (const s of [-2.34,-1.54]) tube([s,side*.99,.68],[s,side*.99,1.01],.029,steel);
      part(-5.53,side*.72,winter ? -.32 : -.53,.46,.24,.25,dark);
    }
    tube([2.33,0,1.92],[2.06,0,2.61],.048,dark);
    for (const side of [-1,1])
      tube([2.332,side*.28,2.04],[2.322,side*.71,2.23],.019,dark);
    part(-.64,0,2.75,.10,winter ? .11 : .45,.10,steel);
    part(-.64,0,winter ? 2.86 : 3.20,.88,.11,.27,white);
    part(1.77,0,2.75,.29,.12,.22,dark);
    part(1.90,0,2.84,.37,.23,.26,steel);
    part(2.04,0,2.87,.25,.16,.035,white);
    if (!winter) {
      tube([-.39,.31,2.70],[-.39,.31,boat.airDraft-.03],.025,dark);
      tube([-.39,-.31,2.70],[-.31,-.31,3.34],.021,dark);
    }
    // Articulated foredeck water monitor, hose locker and recessed deck hatch.
    part(3.11,0,.60,.37,.13,.41,dark);
    tube([3.11,0,.69],[3.11,0,1.13],.11,steel);
    tube([3.11,0,1.13],[3.59,0,1.27],.10,red);
    tube([3.53,0,1.25],[3.75,0,1.32],.072,steel);
    part(-2.78,0,.60,.87,.05,1.13,dark);
    part(-2.78,0,.65,.76,.03,1.00,deck);
    part(-4.68,0,.61,1.05,.058,.52,dark);
    for (const cross of [-.36,-.18,0,.18,.36]) part(-4.68,cross,.67,.035,.017,.43,steel);
    if (mesh.exploreDetail) {
      for (const side of [-1,1]) {
        // Coiled hose on an open deck reel and the textured side step.
        const reel = (i,r) => [-3.25+Math.cos(i*TAU/10)*r,side*.87,.96+Math.sin(i*TAU/10)*r];
        for (let i=0;i<10;i++) tube(reel(i,.151),reel(i+1,.151),.036,signal);
        for (const s of [-.88,-.79,-.70,-.61,-.52]) part(s,side*1.54,.634,.23,.018,.026,dark);
        for (const h of [1.08,1.16,1.24]) tube([-.18,side*1.343,h],[.19,side*1.343,h],.024,dark);
        tube([1.91,side*.17,2.86],[1.91,side*.17,3.09],.022,steel);
      }
      for (const s of [-2.99,-2.61]) tube([s,-.11,.688],[s,.11,.688],.023,steel);
    }
}

// Cut the roof plate around glazed lanterns. The sloping opaque half sheds
// rain away from the glazed half, and solid triangular end caps close the hall.
function drawSiteFirehallRoof(mesh, bay, at, longitudinal, transverse, enamel, trim) {
  const { quayBack, serviceBack, rim, halfWidth, roofLevel: high, ceiling: low, plateDepth } = bay,
    from = quayBack+1.35, to = rim-4.8, nightGlass = rgb('#98b5b5'), roof = rgb('#a2ada4'),
    monitors = bay.slipCenters.filter((v,i) => i%2===0).map(mid => [mid-1.04,mid+1.04]),
    stair = bay.roofStair, headroom = stair ? stair.start+(stair.end-stair.start)*.36 : 0,
    stations = [serviceBack-.055, from, to, rim+.40,...(stair ? [stair.station-stair.width/2,stair.station+stair.width/2] : [])].sort((a,b)=>a-b),
    sides = [-halfWidth-.055,...monitors.flat(),halfWidth+.055,...(stair ? [headroom,stair.end] : [])].sort((a,b)=>a-b),
    flat = (a,b,c,d,y) => [at(a,c,y),at(a,d,y),at(b,d,y),at(b,c,y)];
  const panels = [];
  for (let i=1;i<stations.length;i++) for (let j=1;j<sides.length;j++) {
    const a=stations[i-1], b=stations[i], c=sides[j-1], d=sides[j];
    if (a>=from && b<=to && monitors.some(([l,r])=>c>=l && d<=r)) continue;
    if (stair && a>=stair.station-stair.width/2 && b<=stair.station+stair.width/2 && c>=headroom && d<=stair.end) continue;
    panels.push([a,b,c,d]);
  }
  mesh.mark('Site_Firehall_Roof_Deck_Surface', 'Continuous roof deck around the lanterns and workshop stair');
  for (const panel of panels) mesh.quad(...flat(...panel,high),roof);
  mesh.mark('Site_Firehall_Boat_Floor_Plate', 'Sealed soffit and cassette bearings');
  for (const panel of panels) mesh.quad(...flat(...panel,low).reverse(),roof);
  const rear=stations[0], front=stations.at(-1);
  for (const edge of [sides[0],sides.at(-1)]) longitudinal(rear,front,edge,low,0.14,plateDepth,enamel);
  for (const end of [rear,front]) transverse(end,sides[0],sides.at(-1),low,0.16,plateDepth,enamel);
  if (stair) {
    const [a,b] = [stair.station-stair.width/2,stair.station+stair.width/2];
    for (const u of [a,b]) transverse(u,headroom,stair.end,low,.095,plateDepth,enamel);
    for (const v of [headroom,stair.end]) longitudinal(a,b,v,low,.095,plateDepth,enamel);
  }
  // The roof opening is sealed to its curb on all four sides.
  for (const [c,d] of monitors) {
    const mid=c+0.77*(d-c), peak=bay.roofTop, curb=high+0.15;
    mesh.mark('Site_Firehall_Roof_Lantern_Frame', 'Raised asymmetric metal and glass lantern');
    for (const v of [c,d]) longitudinal(from,to,v,low,0.105,curb-low,enamel);
    for (const s of [from,to]) {
      transverse(s,c,d,low,0.12,curb-low,enamel);
      const points=[at(s,c,curb),at(s,d,curb),at(s,mid,peak)];
      mesh.tri(...(s===from ? points : points.slice().reverse()),trim);
    }
    mesh.quad(at(from,c,curb),at(from,mid,peak),at(to,mid,peak),at(to,c,curb),enamel);
    mesh.quad(at(from,c,curb-0.034),at(to,c,curb-0.034),at(to,mid,peak-0.034),at(from,mid,peak-0.034),roof);
    longitudinal(from,to,mid,peak-0.056,0.095,0.065,enamel);
    const count=Math.ceil((to-from)/1.25);
    for (let i=0;i<=count;i++) {
      const s=from+(to-from)*i/count;
      drawAssemblyMember(mesh,at(s,mid,peak),at(s,d,curb),0.051,enamel);
    }
    mesh.mark('Site_Firehall_Roof_Lantern_Glazing', 'Diffused daylight over the workshop and slips');
    const pane=[at(from,mid,peak),at(from,d,curb),at(to,d,curb),at(to,mid,peak)];
    mesh.quad(...pane,nightGlass,mesh.glass,0.58);
    mesh.quad(...pane.slice().reverse(),nightGlass,mesh.glass,0.58);
  }
}

function drawFirehallUpperRooms(mesh,bay,model,steel,paving) {
  if (!bay.roofModules?.length) return;
  const { angle, halfWidth, point, roofLevel, serviceFloor, roofStair:stair } = bay, assignments = materialWorkspace.assignments(),
    at = (u,v,y)=>{ const [x,z]=point(u,v); return [x,y,z]; },
    box = (u,v,y,w,h,d,color)=>mesh.box(...at(u,v,y),w,h,d,angle,color,true),
    steps = Math.ceil((roofLevel-serviceFloor)/.172),
    step = (stair.end-stair.start)/steps, rise = (roofLevel-serviceFloor)/steps,
    headroom = stair.start+(stair.end-stair.start)*.36;
  mesh.mark('Site_Firehall_Roof_Stair','Workshop stair to the two roof cassettes');
  for (let i=0;i<steps;i++) {
    const y=serviceFloor+(i+1)*rise, v=stair.start+(i+.5)*step;
    box(stair.station,v,y-rise,step+.008,rise,stair.width,paving);
  }
  for (const side of [-1,1]) {
    const u=stair.station+side*(stair.width/2-.04),
      a=at(u,stair.start,serviceFloor), b=at(u,stair.end,roofLevel);
    drawAssemblyMember(mesh,a,b,.16,steel);
    drawHandrailRun(mesh,[at(u,stair.start,serviceFloor+1.03),at(u,stair.end,roofLevel+1.03)],steel,.061);
    for (let i=0;i<steps;i+=4) {
      const v=stair.start+i*step, y=serviceFloor+i*rise;
      drawAssemblyMember(mesh,at(u,v,y),at(u,v,y+1.03),.043,steel);
    }
  }
  mesh.mark('Site_Firehall_Roof_Guard','Guarded upper deck and module landings');
  const left = stair.station - stair.width / 2 + 0.04, right = stair.station + stair.width / 2 - 0.04,
    rear = bay.serviceBack + 0.04, front = bay.rim + 0.32, edge = halfWidth - 0.05;
  drawGuardRun(mesh, [[left, stair.end], [left, headroom], [right, headroom], [right, stair.end]]
    .map(([u, v]) => at(u, v, roofLevel)), steel, { height: 1.03 });
  drawGuardRun(mesh, [[rear, -edge], [front, -edge], [front, edge], [rear, edge], [rear, -edge]]
    .map(([u, v]) => at(u, v, roofLevel)), steel, { endPost: false });
  for (const [i,pod] of bay.roofModules.entries()) {
    const heading = angle+pod.side*Math.PI/2, [x,z] = point(pod.station,pod.door),
      slot = {f:1,j:i,i:model.slotN*(model.layers.length+1)+i,p:FIREHALL,angle:heading},
      plan = furnishedModulePlan(model,slot,assignments,model.seed,false,firehallRoofModuleShell(pod,i)),
      start = mesh.groups.length;
    mesh.mark('Site_Firehall_Roof_Module_Bearings',pod.programme);
    for (const u of [pod.station-1.74,pod.station+1.74])
      box(u,(pod.door+pod.end)/2,roofLevel,.25,.13,pod.length,steel);
    drawFittedModule(mesh,slot,x,roofLevel+.31,z,{assignments,view:{seed:model.seed},finishJoints:true},plan,
      {assembly:true,enclosure:true,interiors:true,chassisDepth:pod.length,lighting:mesh.moduleLightingEnabled});
    for (const group of mesh.groups.slice(start+1)) {
      group.layer = 'Site_Firehall_Roof_Module_'+group.layer;
      group.name = pod.programme;
      group.presentationCassette = { id:slot.i, programme:'fire' };
    }
    const y=roofLevel+.31+DOCK_ENTRY.finish, width=DOCK_ENTRY.width+1.25;
    mesh.mark('Site_Firehall_Roof_Module_Deck_Surface',pod.programme);
    box(pod.station,pod.door-pod.side*.52,roofLevel,1.05,y-roofLevel,width,paving);
    box(pod.station,pod.door-pod.side*1.17,roofLevel,.30,(y-roofLevel)*.50,width,paving);
  }
}

function firehallRoofModuleShell(pod,index) {
  return { length:pod.length, roof:index ? 'shed' : 'bevel',
    values:{structure:'steel-frame',facade:index ? 'reclaimed-boards' : 'corrugated'},
    interior:{ id:index ? 'roof-ready' : 'roof-watch',name:pod.programme, zones:index
      ? [['locker',1.25],['bath',1.75],['crew',0]]
      : [['office',2.65],['meeting',3.65],['breakout',0]] } };
}

function drawSiteFirehallJoint(mesh, bay, model, plan, concrete, steel, paving) {
  const { connection, ceiling, roofLevel, wallThickness } = bay, { floor, terrain } = plan,
    points = connection.outline, slab = rgb('#7d8b82'), walls = rgb('#b7b9af'),
    at = ([x, z], y) => [x, y, z],
    face = (height, color, upwards) => mesh.quad(...(upwards ? points.slice().reverse() : points).map(point => at(point, height)), color);
  mesh.mark('Site_Firehall_Boat_Core_Joint', 'Continuous core slab and thickened façade at the marine wing');
  for (const [y,color,up] of [[floor,paving,true],[floor-0.22,concrete,false],[ceiling,slab,false],[roofLevel,slab,true]])
    face(y,color,up);
  for (const [a, b] of [[points[0], points[1]], [points[3], points[2]]]) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length <= 0.06) continue;
    const angle=Math.atan2(dz,dx), cx=(a[0]+b[0])/2, cz=(a[1]+b[1])/2;
    mesh.box(cx,floor-0.22,cz,wallThickness,roofLevel-floor+0.22,length+0.10,angle,walls,true);
    if (length >= 1.0) {
      mesh.box(cx,floor-0.22,cz,wallThickness+.06,0.35,length,angle,steel);
      mesh.box(cx,ceiling-0.15,cz,wallThickness+.06,0.22,length,angle,slab);
    }
  }
  mesh.mark('Site_Firehall_Boat_Core_Bearings', 'Radial roof girder connections and dry-bank foundation continuation');
  const portal = model.slots[connection.slot], cap = side => {
    const axis = dockSupportAxis(plan.grid, portal, side);
    return siteLine(plan.position, axis.angle + plan.angle)(plan.grid.outer);
  };
  for (const [side, tip] of [[-1, points[1]], [1, points[2]]]) {
    const root = cap(side), depth = 0.36, level = ceiling - depth / 2;
    drawAssemblyMember(mesh, at(root, level), at(tip, level), 0.22, steel, depth);
    if (!connection.overWater && !plan.water?.overlaps(tip,0.45) && connection.side !== 2) {
      const y = Math.min(siteTerrainHeight(terrain, ...tip) - 0.34, floor - 0.40);
      mesh.box(tip[0], y, tip[1], 0.44, floor - y - 0.20, 0.44, 0, concrete);
      drawSitePile(mesh, tip[0], tip[1], y, concrete, SITE_PILE_DISPLAY_LENGTH, 0.17);
    }
    mesh.box(tip[0], floor, tip[1], 0.22, ceiling - floor, 0.22, bay.angle, steel);
  }
}
