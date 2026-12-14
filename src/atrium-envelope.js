'use strict';

const ATRIUM_FIN_MODES = ['none', 'open', 'shade', 'tracking'];
const CANAL_ATRIUM_MODES = ['open', 'floor-glass', 'seasonal'];
const ATRIUM_FIN = { chord: 0.72, spacing: 0.76 };
const ATRIUM_ROOF_BANDS = [0, 0.33, 0.66, 1];
const ATRIUM_FIN_VERTICES = [0, 1, 2, 0, 2, 3, 3, 2, 1, 3, 1, 0];

function atriumEnvelopeOptions(model = null) {
  if (model?.atriumEnvelope) return model.atriumEnvelope;
  return {
    opaqueFraction: clamp(state.atriumOpaquePct ?? 0, 0, 80) / 100,
    finMode: state.atriumFinMode ?? 'none',
    canalMode: state.canalAtriumSeal ?? 'open'
  };
}

// The blade axis is tangential. Track the sun projected onto the radial section.
function atriumFinTilt(mode, altitude, radialSun = 1) {
  const open = 82 * Math.PI / 180;
  if (mode === 'none') return null;
  if (mode === 'open') return open;
  const parked = mode === 'shade' ? 0 : open;
  if (altitude <= 0) return parked;
  const up = Math.sin(altitude), section = Math.atan2(up, Math.cos(altitude) * radialSun),
    target = mode === 'shade' ? section - Math.PI / 2 : section,
    twilight = clamp(up / 0.045, 0, 1);
  // Move into the solar position as the sun rises. Keep the signed radial
  // projection so a blade can pass through vertical without flipping.
  return parked + (target - parked) * twilight * twilight * (3 - 2 * twilight);
}

function atriumFinClock(model) {
  if (!['shade', 'tracking'].includes(model.atriumEnvelope?.finMode)) return null;
  const { date, clock } = siteWorkspace.renderConditions();
  return date + '/' + clock;
}

function atriumFinCorners({ pivot, angle, length }, tilt) {
  const [x, y, z] = pivot, c = Math.cos(angle), s = Math.sin(angle),
    span = length / 2, run = ATRIUM_FIN.chord / 2 * Math.cos(tilt), rise = ATRIUM_FIN.chord / 2 * Math.sin(tilt);
  const end = (tangent, radial) => [x - tangent * span * s + radial * run * c,
    y + radial * rise, z + tangent * span * c + radial * run * s];
  return [end(1, -1), end(1, 1), end(-1, 1), end(-1, -1)];
}

function atriumFinSolarAngles([x, y, z], bearing) {
  return { altitude: Math.atan2(y, Math.hypot(x, z)), heading: Math.atan2(z, x) - bearing };
}

// The topology, color and finish buffers stay put. Move only the blade faces and edges.
function poseAtriumFins(mesh, direction) {
  if (!mesh.atriumFins) return;
  const { mode, bearing, blades, solid, lines } = mesh.atriumFins;
  if (mode === 'open') return;
  const { altitude, heading } = atriumFinSolarAngles(direction, bearing),
    stamp = Math.round(altitude * 900) + '/' + Math.round(heading * 900);
  if (mesh.atriumFinRevision === stamp) return;
  mesh.atriumFinRevision = stamp;
  for (const [i, blade] of blades.entries()) {
    const tilt = atriumFinTilt(mode, altitude, Math.cos(blade.angle - heading)),
      corners = atriumFinCorners(blade, tilt), ix = Math.cos(blade.angle), iz = Math.sin(blade.angle),
      nx = -ix * Math.sin(tilt), ny = Math.cos(tilt), nz = -iz * Math.sin(tilt);
    for (const [j, corner] of ATRIUM_FIN_VERTICES.entries()) {
      const at = solid + (i * 12 + j) * 10, sign = j < 6 ? 1 : -1;
      [mesh.solid[at], mesh.solid[at + 1], mesh.solid[at + 2]] = corners[corner];
      mesh.solid[at + 3] = sign * nx;
      mesh.solid[at + 4] = sign * ny;
      mesh.solid[at + 5] = sign * nz;
    }
    const at = lines + i * 20;
    [mesh.lines[at], mesh.lines[at + 1], mesh.lines[at + 2]] = corners[1];
    [mesh.lines[at + 10], mesh.lines[at + 11], mesh.lines[at + 12]] = corners[2];
  }
}

// Distribute insulated cassettes across the canopy, with movable fins below glazed bays.
function drawAtriumRoofPanels(mesh, model, { inner, outer, point, glazeLayer, alpha, cap = null }) {
  const { opaqueFraction, finMode } = atriumEnvelopeOptions(model), sectors = 96,
    opaque = Math.round(sectors * opaqueFraction), glass = rgb('#c4dfde'),
    panel = rgb('#898c80'), edge = rgb('#70776e'), shade = rgb('#b08e63'), trim = rgb('#6d685a'),
    insulated = [], translucent = [];
  mesh.mark(glazeLayer);
  for (let i = 0; i < sectors; i++) {
    const a = i * TAU / sectors, b = (i + 1) * TAU / sectors;
    if (cap) mesh.tri(cap, point(inner, b), point(inner, a), glass, mesh.glass, alpha);
    if (!opaque) {
      mesh.quad(point(inner, b), point(outer, b), point(outer, a), point(inner, a), glass, mesh.glass, alpha);
      if (finMode === 'none') continue;
    }
    for (let j = 0; j < ATRIUM_ROOF_BANDS.length - 1; j++) {
      const u = inner + (outer - inner) * ATRIUM_ROOF_BANDS[j],
        v = inner + (outer - inner) * ATRIUM_ROOF_BANDS[j + 1],
        corners = [point(u, b), point(v, b), point(v, a), point(u, a)],
        // Stagger the insulated panels between bands at a uniform circumferential density.
        station = (i + j * 19) * opaque / sectors,
        solid = Math.floor(station + opaque / sectors + 1e-8) > Math.floor(station + 1e-8);
      if (solid) insulated.push(corners);
      else {
        if (opaque) mesh.quad(...corners, glass, mesh.glass, alpha);
        translucent.push({ u, v, a, b });
      }
    }
  }
  if (insulated.length) {
    mesh.mark('Atrium_Insulated_Roof_Panels', 'Insulated roof cassettes');
    for (const corners of insulated) {
      const underside = corners.map(([x, y, z]) => [x, y - 0.18, z]);
      mesh.quad(...corners, panel);
      mesh.quad(...underside.slice().reverse(), panel);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        mesh.quad(corners[i], underside[i], underside[j], corners[j], edge);
        mesh.line(corners[i], corners[j], edge);
      }
    }
  }
  if (finMode === 'none') return;
  const bearing = model.sitePlan?.angle ?? model.siteGeometry?.angle ?? siteWorkspace.drawingBearing * Math.PI / 180,
    { altitude, heading } = atriumFinSolarAngles(siteWorkspace.renderConditions().light.direction, bearing),
    blades = [], hangers = [];
  mesh.atriumFins = { mode: finMode, bearing, blades, solid: mesh.solid.length, lines: mesh.lines.length };
  mesh.mark('Atrium_Solar_Fins', 'Adjustable fins below the glazed roof bays');
  for (const { u, v, a, b } of translucent) {
    const angle = (a + b) / 2, tilt = atriumFinTilt(finMode, altitude, Math.cos(angle - heading)),
      count = Math.max(1, Math.round((v - u) / ATRIUM_FIN.spacing));
    for (let i = 0; i < count; i++) {
      const radius = u + (v - u) * (i + 0.5) / count, half = Math.max(0.004, (b - a) / 2 - 0.055 / radius),
        pivot = point(radius * Math.cos(half), angle);
      pivot[1] = point(radius, angle)[1] - 0.52;
      const blade = { pivot, angle, length: 2 * radius * Math.sin(half) }, corners = atriumFinCorners(blade, tilt);
      blades.push(blade);
      mesh.quad(...corners, shade);
      mesh.quad(...corners.slice().reverse(), shade);
      mesh.line(corners[1], corners[2], trim);
      if (i % 3 === 0) {
        const [x, y, z] = point(radius, angle - half);
        hangers.push([[x, pivot[1], z], [x, y, z]]);
      }
    }
  }
  mesh.mark('Atrium_Solar_Fin_Hangers');
  for (const [[x, bottom, z], [, top]] of hangers)
    mesh.box(x, bottom, z, 0.028, top - bottom, 0.028, 0, trim);
}

function canalAtriumDescription(canal) {
  if (!canal) return 'Choose a site where water passes through the atrium to study this opening.';
  const access = canal.portal ? ` The ${canal.portal.dockLength.toFixed(1)} m mooring dock has ${canal.otherPortal ? 'access at both ends' : 'one public entrance'}.` :
    ' No public stair fits the bank and structure at this placement.';
  if (canal.floorGlass) return (canal.mode === 'seasonal' ? 'The canal opens in summer. Flat glass closes the opening in winter.' :
    'Flat glass encloses the canal at ground level.') + access;
  return (canal.reason ?? `${Math.round(canal.openingArea)} m² of the atrium opens directly to the canal.`) + access;
}

function canalDockEnclosureOutline(portal) {
  const { stair } = portal, side = stair?.side ?? 1,
    exit = stair?.treads.find(({step})=>step*stair.drop/stair.risers>=2.30),
    reach = exit?.to ?? stair?.run ?? 0,
    low = -1.42 + (side < 0 ? -reach : 0), high = 1.42 + (side > 0 ? reach : 0);
  return [portal.point(low, 0), portal.point(low, 1.56), portal.point(high, 1.56), portal.point(high, 0)];
}

function canalGlassEdges(polygon) {
  return polygon.map((p, i) => {
    const q = polygon[(i + 1) % polygon.length], x = p[2] - q[2], z = q[0] - p[0];
    return { x, y: 0, z, level: x * p[0] + z * p[2] };
  });
}

function canalAtriumOpeningRim(plan) {
  const count = 96, radius = plan.atriumRadius-.055;
  return Array.from({length:count},(_,i)=>siteLine(plan.position,plan.angle+i*TAU/count)(radius));
}

function canalAtriumOpeningPlanes(plan) {
  return siteDistrictRegion(canalAtriumOpeningRim(plan)).planes;
}

// Measure the exposed canal inside the atrium and check whether glazing can close
// it at floor level while preserving the modeled navigation opening.
function planCanalAtriumEnclosure(model, plan, districtSurface, crossDirection) {
  if (!districtSurface || !plan.anchor || !plan.water.overlaps(plan.position, model.r)) return null;
  const mode = atriumEnvelopeOptions(model).canalMode,
    study = siteWaterStudy(plan.terrain, districtSurface, 1),
    planes = canalAtriumOpeningPlanes(plan),
    area = (polygon) => Math.abs(polygon.reduce((sum, p, i) => {
      const q = polygon[(i + 1) % polygon.length];
      return sum + (p[0] - plan.position[0]) * (q[2] - plan.position[1]) -
        (q[0] - plan.position[0]) * (p[2] - plan.position[1]);
    }, 0)) / 2,
    clipped = study.faces.map(({ polygon }) => trimDrawingFace(polygon, planes))
      .filter((polygon) => polygon.length >= 3 && area(polygon) > 0.0001),
    faces = [];
  // Registered waterways can overlap at a confluence. Keep only the visible union.
  for (const polygon of clipped) {
    const previous = faces.map(canalGlassEdges);
    faces.push(...terrainOutsideSiteWater(polygon, previous).filter((face) => face.length >= 3 && area(face) > 0.0001));
  }
  const openingArea = faces.reduce((sum, polygon) => sum + area(polygon), 0);
  if (openingArea < 0.1) return null;
  const banks = study.banks.flatMap(({ line }) => {
    const cut = clipDrawingLine(...line, planes);
    if (!cut) return [];
    const [a, b] = cut, dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
    if (length < 0.01) return [];
    const center = drawingMix(a, b, 0.5), x = dz / length, z = -dx / length,
      leftWet = plan.water.overlaps([center[0] + x * 0.18, center[2] + z * 0.18]),
      rightWet = plan.water.overlaps([center[0] - x * 0.18, center[2] - z * 0.18]);
    if (leftWet === rightWet) return [];
    return [{ a, b, length, wet: leftWet ? [x, z] : [-x, -z] }];
  });
  const { portal, otherPortal } = planCanalWaterDock(model, plan, banks);
  for (const landing of [portal, otherPortal].filter(Boolean))
    landing.returnDeck = canalDockLandingReturn(landing, planes);
  const unsealed = { mode, fitted: false, openingArea, glazingArea: 0, residualOpenArea: openingArea,
    faces, banks, planes, portal, otherPortal, crossDirection };
  if (mode === 'open') return unsealed;
  if (plan.canalSpan.raised) return { ...unsealed, reason: 'The canal stays open here to maintain navigation clearance below the crossing.' };
  return { ...unsealed, fitted: true, floorGlass: true,
    glazingArea: mode === 'floor-glass' ? openingArea : 0, residualOpenArea: mode === 'floor-glass' ? 0 : openingArea };
}

function canalWalkDistance([x, z], [a, b]) {
  const dx = b[0] - a[0], dz = b[1] - a[1],
    t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1),
    nearest = [a[0] + t * dx, a[1] + t * dz];
  return { nearest, distance: Math.hypot(x - nearest[0], z - nearest[1]) };
}

// Test stair, landing, and dock samples against the plan and height of nearby
// girders, supports, bridges, and the public crossing.
function canalDockObstacles(model, plan, routes) {
  const { position: [x, z], floor, angle, crossingSoffit, transfers, columns, lateralBays } = plan,
    deck = (f) => plan.foundation + buildStorey(model, f).base,
    runs = [
      ...transfers.map(({ row, from, to, depth }) =>
        ({ ends: [row.at(from), row.at(to)], half: 0.39, bottom: crossingSoffit - depth, top: crossingSoffit })),
      ...transfers.flatMap(({ row, from, to, depth }) => [from, to].map((station) =>
        ({ ends: [row.at(station), row.at(station)], half: 0.50, bottom: -Infinity, top: crossingSoffit - depth }))),
      ...[...columns, ...lateralBays.flatMap(({ ends }) => ends)].filter(({ transfer }) => transfer)
        .map(({ at, size, transfer }) => ({ ends: [at, transfer.at], half: size / 2 + 0.15,
          bottom: crossingSoffit - Math.min(0.52, transfer.depth), top: crossingSoffit })),
      ...lateralBays.filter(({ wet }) => wet).flatMap(({ radius, start, end }) => {
        const count = Math.max(1, Math.ceil((end - start) * radius / 0.7)),
          at = (i) => siteLine(plan.position, angle + start + (end - start) * i / count)(radius);
        return Array.from({ length: count }, (_, i) => ({ ends: [at(i), at(i + 1)], half: 0.38,
          bottom: crossingSoffit - 0.46, top: crossingSoffit }));
      }),
      ...(plan.canalSpan.raised ? [] : routes.map(ends => ({ ends, half: model.greenhouse.width / 2,
        bottom: floor - 0.44, top: floor + 1.05 }))),
      ...(model.circulation.bridges ?? []).slice(0, 2).map(bridge => {
        const halfSpan = Math.sqrt(model.r ** 2 - bridge.offset ** 2),
          at = siteLine(plan.position, angle + bridge.heading + Math.PI / 2, -bridge.offset),
          top = deck(bridge.f);
        return { ends: [at(-halfSpan), at(halfSpan)], half: bridge.width / 2,
          bottom: top - atriumBridgeDepth(model.r, bridge), top: top + 1.05 };
      })
    ];
  return (point, y, headroom = 2.18, padding = 0.13) => {
    const r = Math.hypot(point[0] - x, point[1] - z);
    return r > plan.mastRadius + 1.55 + padding && r < model.r - 0.22 - padding &&
      !runs.some(({ ends, half, bottom, top }) => y - 0.20 < top && y + headroom > bottom &&
        canalWalkDistance(point, ends).distance < half + padding);
  };
}

function canalDockStairProfile(risers) {
  const flights = Math.ceil(risers/18), landings = new Set(Array.from({length:flights-1},(_,i)=>Math.round((i+1)*risers/flights))),
    treads = [];
  let run = 0;
  for (let step=1;step<risers;step++) {
    const landing = landings.has(step), depth = landing ? 1.35 : .29;
    treads.push({step,from:run,to:run+depth,landing});
    run += depth;
  }
  return {treads,run};
}

function planCanalWaterDock(model, plan, banks) {
  const { floor, water, position: [x, z] } = plan,
    dockLevel = water.level + CANAL_MOORING_DECK.depth, drop = floor - dockLevel,
    risers = Math.max(1, Math.ceil(drop / 0.172)), {treads,run} = canalDockStairProfile(risers),
    segments = model.greenhouse?.approaches ?? [];
  if (drop <= 0 || run > 23 || !segments.length) return {};
  const cos = Math.cos(plan.angle), sin = Math.sin(plan.angle),
    localToWorld = ([a, b]) => [x + a * cos - b * sin, z + a * sin + b * cos],
    routes = segments.map(segment => segment.map(localToWorld)),
    clear = canalDockObstacles(model, plan, routes), choices = [],
    ground = ([x, , z]) => [x, z],
    wetAt = (p) => water.overlaps(ground(p)),
    validDeck = (point, along, y, half = 1.50) => [0.12, 0.80, half].every(across =>
      wetAt(point(along, across)) && clear(ground(point(along, across)), y));
  for (const bank of banks) {
    const { a, b, length, wet } = bank;
    if (length < 4.5 + run) continue;
    const dx = (b[0] - a[0]) / length, dz = (b[2] - a[2]) / length;
    for (let station = 1.50; station < length - 1.50; station += 0.45) {
      const point = (along, across, y = floor) => [a[0] + (station + along) * dx + across * wet[0],
        y, a[2] + (station + along) * dz + across * wet[1]],
        dry = ground(point(0, -1.30));
      if (![-1.32, -0.66, 0, 0.66, 1.32].every(along =>
        [-0.12, 0.50, 1.44].every(across => clear(ground(point(along, across)), floor, 2.36)))) continue;
      const radial = Math.atan2(dry[1] - z, dry[0] - x),
        perimeter = [0, -0.08, 0.08, -0.16, 0.16, -0.25, 0.25].map(turn =>
          siteLine(plan.position, radial + turn)(model.r - 0.79)),
        anchors = [...routes.map(route => canalWalkDistance(dry, route).nearest),
          siteLine(plan.position, radial)(model.greenhouse.ringRadius), ...perimeter];
      // Bring visitors to the water from an existing atrium walk via a dry connector.
      const connections = anchors.flatMap(approach => {
        const distance = Math.hypot(...sub(approach, dry)), count = Math.max(1, Math.ceil(distance / 0.36));
        if (distance > Math.min(24, model.r * 0.86) || water.overlaps(approach, 0.60)) return [];
        for (let i = 0; i <= count; i++) {
          const p = dry.map((value, j) => value + (approach[j] - value) * i / count);
          if (water.overlaps(p, 0.60) || Math.hypot(p[0] - x, p[1] - z) <= plan.mastRadius + 2.0) return [];
        }
        return [{ approach, score: distance + (perimeter.includes(approach) ? 2.0 : 0) }];
      }).sort((a, b) => a.score - b.score);
      if (!connections.length) continue;
      const { approach, score } = connections[0];
      for (const side of [-1, 1]) {
        const near = 1.31 + run, end = Math.min(near + 18, side > 0 ? length - station : station);
        if (end < near + 1.60) continue;
        const stepsClear = [{step:0,from:0,to:0},...treads,{step:risers,from:run,to:run+.14}].every(({step,from,to}) => {
          const count = Math.max(1,Math.ceil((to-from)/.14));
          for (let i=0;i<=count;i++)
            if (!validDeck(point,side*(1.31+from+(to-from)*i/count),floor-drop*step/risers,1.44)) return false;
          return true;
        });
        if (!stepsClear) continue;
        let dockLength = 0;
        for (let distance = 0; near + distance <= end; distance += 0.30) {
          if (!validDeck(point, side * (near + distance), dockLevel)) break;
          dockLength = distance;
        }
        if (dockLength < 1.5) continue;
        choices.push({ bank, station, point, approach, dry, dockLength, near,
          stair: { side, dockLevel, drop, risers, run, treads }, score: score - 0.26 * dockLength });
      }
    }
  }
  if (!choices.length) return {};
  choices.sort((a, b) => a.score - b.score);
  let portal = choices[0], otherPortal = null, best = portal.score;
  // A second entrance can share the quay when the two stairs face each other along the bank.
  for (const first of choices.filter(p => p.stair.side === 1)) for (const second of choices.filter(p => p.stair.side === -1 && p.bank === first.bank)) {
    const length = second.station - first.station - first.near - second.near;
    if (length < 4 || length > first.dockLength || length > second.dockLength) continue;
    const score = 0.6 * (first.score + second.score) - 0.30 * length - 2;
    if (score >= best) continue;
    portal = { ...first, dockLength: length };
    otherPortal = second;
    best = score;
  }
  const at = (along, across) => ground(portal.point((portal.near + along) * portal.stair.side, across)),
    a = at(0,0), b = at(1,0), angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  portal.fleet = fitSiteDockFleet({ at, angle, start: 0, end: portal.dockLength, edge: CANAL_MOORING_DECK.outer, water: water.level,
    wet: point => water.overlaps(point), clear: (footprint, y, height) =>
      footprint.every(p => clear(p, y, height, 0.20)) });
  return { portal, otherPortal };
}

// Shorten bed rows at the actual connector footprint, keeping the rest of each
// growing bed and both original promenade routes in place.
function siteAtriumWalkBeds(model, plan) {
  const { greenhouse } = model, canal = plan.canalAtrium;
  if (!greenhouse || !canal?.portal) return greenhouse;
  const bearing = plan.angle + greenhouse.axis,
    center = ([x, z]) => [x - plan.position[0], z - plan.position[1]],
    c = Math.cos(bearing), s = Math.sin(bearing),
    project = ([dx, dz], y = 0) => [dx * c + dz * s, y, -dx * s + dz * c],
    routes = [canal.portal, canal.otherPortal].filter(Boolean).map(({ approach, dry, point }) =>
      [[approach, dry], [dry, [point(0, -0.06)[0], point(0, -0.06)[2]]]]
        .map(run => run.map(p => project(center(p))))).flat(),
    axis = greenhouse.axis;
  return { ...greenhouse, beds: greenhouse.beds.flatMap(bed => {
    const [along, , across] = project([bed.x * Math.cos(plan.angle) - bed.z * Math.sin(plan.angle),
      bed.x * Math.sin(plan.angle) + bed.z * Math.cos(plan.angle)]),
      edge = bed.depth / 2, side = bed.width / 2 + 1.16,
      limits = [{x: 0, y: 0, z: 1, level: across + side}, {x: 0, y: 0, z: -1, level: side - across}],
      cuts = routes.flatMap(([a, b]) => {
        const contact = clipDrawingLine(a, b, limits);
        return contact ? [[Math.min(...contact.map(p => p[0])) - 1.16 - along,
          Math.max(...contact.map(p => p[0])) + 1.16 - along]] : [];
      }),
      pieces = cuts.reduce((pieces, [left, right]) => pieces.flatMap(([a, b]) =>
        right <= a || left >= b ? [[a, b]] : [[a, Math.min(b, left)], [Math.max(a, right), b]]), [[-edge, edge]]);
    return pieces.filter(([a, b]) => b - a >= 0.55).map(([a, b]) => ({
      ...bed, x: bed.x + (a + b) / 2 * Math.cos(axis), z: bed.z + (a + b) / 2 * Math.sin(axis), depth: b - a
    }));
  }) };
}

function groundCanalRailPlan(model, plan) {
  const { approaches, ringRadius, width, axis } = model.greenhouse,
    cos = Math.cos(plan.angle), sin = Math.sin(plan.angle), [x, z] = plan.position,
    at = ([u, v]) => [x + u * cos - v * sin, z + u * sin + v * cos],
    half = width/2-.055, inner = ringRadius-half, outer = ringRadius+half,
    strips = approaches.map(segment => segment.map(at)), trim = ringRadius ? Math.sqrt(outer**2-half**2)-ringRadius : 0;
  return { at, axis, half, inner, outer, ringRadius, strips, trim, width };
}

// Add deck depth and guards where the existing atrium promenade crosses the canal.
function drawGroundCanalBridge(mesh, model, plan, palette = null) {
  const level = plan.floor, metal = rgb('#57716a'), { guardHeight } = CANAL_DOCK_LANDING,
    { at, axis, half, inner, outer, ringRadius, strips, trim, width } = groundCanalRailPlan(model,plan);
  function bankContact(line, station, bearing, length, extension) {
    const [x,z] = line(station);
    for (const { a,b,wet } of plan.canalAtrium.banks) {
      const dist = (x-a[0])*wet[0]+(z-a[2])*wet[1], cross = Math.cos(bearing)*wet[0]+Math.sin(bearing)*wet[1];
      if (Math.abs(dist)>.025 || Math.abs(cross)<1e-3) continue;
      const contact = station+(CANAL_ATRIUM_BANK_RAIL-dist)/cross;
      const [u,v] = line(contact);
      if ((u-a[0])*(u-b[0])+(v-a[2])*(v-b[2])<.02 && contact>=0 && contact<=length) return contact;
    }
    return clamp(station+extension,0,length);
  }
  function guard(points) {
    const runs = [];
    for (let i=1;i<points.length;i++) {
      const a = points[i-1], b = points[i], dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz);
      if (length<1e-6) continue;
      const bearing = Math.atan2(dz,dx), line = siteLine(a,bearing), position = s=>{const [x,z]=line(s); return [x,level,z];};
      for (const [from,to] of plan.water.spans(line,0,length)) {
        const start = bankContact(line,from,bearing,length,-.24), end = bankContact(line,to,bearing,length,.24);
        if (end-start<1e-6) continue;
        const p = position(start), q = position(end), previous = runs.at(-1);
        if (previous && Math.hypot(...sub(p,previous.at(-1)))<1e-6) previous.push(q);
        else runs.push([p,q]);
      }
    }
    for (const run of runs) drawTimberGuardRun(mesh,run,guardHeight);
  }
  mesh.mark('Site_Canal_Atrium_Ground_Bridge', 'Ground-floor public crossing with glazed sides and bank-supported deck');
  for (const [a, b] of strips) {
    const bearing = Math.atan2(b[1]-a[1],b[0]-a[0]), center = siteLine(a,bearing), length = Math.hypot(...sub(a,b));
    for (const [from, to] of plan.water.spans(center,0,length)) {
      const [x,z] = center((from+to)/2);
      mesh.box(x,level-.23,z,width,.21,to-from,bearing,
        palette?.timber ? palette.boards[2] : metal, true);
    }
    for (const side of [-1,1]) {
      const edge = siteLine(a,bearing,side*half);
      guard([edge(0),edge(Math.max(0,length-trim))]);
    }
  }
  if (ringRadius) {
    const opening = Math.asin(half/outer);
    for (const [radius,spans] of [[inner,[[0,TAU]]],[outer,openArcs([[axis,opening],[axis+Math.PI,opening]])]])
      for (const [from,to] of spans) {
        const count = Math.ceil((to-from)*radius/.95);
        guard(Array.from({length:count+1},(_,i)=>{
          const angle = from+(to-from)*i/count;
          return at([radius*Math.cos(angle),radius*Math.sin(angle)]);
        }));
      }
  }
}

// When the opening is glazed, visitors can reach the mooring dock through
// glazed vestibules over the public stairs.
function drawCanalAtriumEnclosure(mesh, model, plan, winter = false) {
  const canal = plan.canalAtrium;
  if (!canal) return;
  drawCanalAtriumFloorEdge(mesh,model,plan);
  const sealed = canal.floorGlass && (canal.mode !== 'seasonal' || winter);
  if (sealed) drawCanalGlassDeck(mesh, plan);
  else drawCanalAtriumBankGuards(mesh,model,plan);
  for (const portal of [canal.portal, canal.otherPortal].filter(Boolean)) {
    drawCanalDockLanding(mesh, model, plan, portal, sealed);
    if (sealed) drawCanalDockVestibule(mesh, plan, portal);
  }
  if (canal.portal) {
    drawCanalMooringDock(mesh, plan, canal.portal, canal.otherPortal, winter);
    drawSiteCanalDockLights(mesh, plan, canal.portal, canal.otherPortal);
  }
}

function drawCanalAtriumFloorEdge(mesh,model,plan) {
  const y = plan.floor-.004, bottom = plan.foundation+buildStorey(model,0).underside,
    cap = rgb('#a9ae9f'),
    fascia = ([x,z],[u,v])=>mesh.quad([x,y,z],[u,y,v],[u,bottom,v],[x,bottom,z],cap);
  mesh.mark('Site_Canal_Atrium_Floor_Edge','Closed slab face around the cut at the canal');
  for (const {a,b,wet} of plan.canalAtrium.banks) {
    const points = [a,b].map(([x,,z])=>[x+wet[0]*.004,z+wet[1]*.004]);
    if ((b[2]-a[2])*wet[0]-(b[0]-a[0])*wet[1]<0) points.reverse();
    fascia(...points);
  }
  if (plan.canalSpan.raised) return;
  const rim = canalAtriumOpeningRim(plan);
  for (const [i,a] of rim.entries()) {
    const b = rim[(i+1)%rim.length], dx = b[0]-a[0], dz = b[1]-a[1],
      reach = Math.hypot(dx,dz), at = siteLine([a[0]-dz/reach*.004,a[1]+dx/reach*.004],Math.atan2(dz,dx));
    for (const [from,to] of plan.water.spans(at,0,reach))
      if (to-from>.015) fascia(at(to),at(from));
  }
}

function drawCanalDockVestibule(mesh, plan, portal) {
  const corners = canalDockEnclosureOutline(portal), clear = plan.floor + 2.32,
    glass = rgb('#a6cdce'), metal = rgb('#536c68'),
    top = ([x, , z]) => [x, clear, z];
  mesh.mark('Site_Canal_Atrium_Dock_Vestibule', 'Flat-roofed glazed stair enclosure');
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length];
    if (i !== 3) mesh.quad(a, b, top(b), top(a), glass, mesh.glass, 0.25);
    drawAssemblyMember(mesh, a, top(a), 0.067, metal);
    drawAssemblyMember(mesh, top(a), top(b), 0.078, metal);
  }
  for (const [a, b] of [[corners[3], portal.point(0.95, 0)], [portal.point(-0.95, 0), corners[0]]])
    if (Math.hypot(...sub(a, b)) > 0.04) mesh.quad(a, b, top(b), top(a), glass, mesh.glass, 0.25);
  mesh.quad(...corners.map(top), glass, mesh.glass, 0.23);
}

// Cut the stair enclosures out of the level glazing and its panel frame grid.
function drawCanalGlassDeck(mesh, plan) {
  const { faces, portal, otherPortal } = plan.canalAtrium, y = plan.floor - 0.022,
    colour = rgb('#a8cfd4'), frame = rgb('#667c78'), point = (p) => [p[0], y, p[2]],
    cuts = [portal, otherPortal].filter(Boolean).map(landing =>
      siteDistrictRegion(canalDockEnclosureOutline(landing).map(([x, , z]) => [x, z])).planes);
  mesh.mark('Site_Canal_Atrium_Walk_On_Glass', 'Transparent floor panels over the canal opening');
  for (const polygon of faces) for (const p of cuts.length ? terrainOutsideSiteWater(polygon, cuts) : [polygon]) {
    const vertices = p.map(point);
    for (let i = 1; i + 1 < vertices.length; i++) mesh.tri(vertices[0], vertices[i], vertices[i + 1], colour, mesh.glass, 0.29);
  }
  mesh.mark('Site_Canal_Atrium_Glass_Deck_Frames', 'Bank-supported panel grid');
  const region = faces.map(canalGlassEdges), reach = plan.atriumRadius,
    step = 2.7, lineY = y - 0.06;
  for (const direction of [plan.canalAtrium.crossDirection, plan.canalAtrium.crossDirection + Math.PI / 2]) {
    for (let r = -Math.floor(reach / step) * step; r <= reach; r += step) {
      const at = siteLine(plan.position, direction, r),
        points = [-reach, reach].map(s => { const [x,z] = at(s); return [x,lineY,z]; });
      for (const sides of region) {
        const span = clipDrawingLine(...points, sides);
        if (!span) continue;
        const parts = cuts.reduce((runs, planes) => runs.flatMap(([a, b]) => {
          const blocked = clipDrawingLine(a, b, planes);
          return blocked ? [[a, blocked[0]], [blocked[1], b]] : [[a, b]];
        }), [span]);
        for (const [a, b] of parts) if (Math.hypot(...sub(a, b)) > 0.05) drawAssemblyMember(mesh, a, b, 0.075, frame);
      }
    }
  }
}

const CANAL_DOCK_LANDING = { half:1.31, back:-1, front:1.50, depth:.19, railInner:.18, railOuter:1.42, guardHeight:1.05 };
const CANAL_MOORING_DECK = { inner:0.02, outer:1.58, depth:0.20 };
const CANAL_ATRIUM_BANK_RAIL = -.10;

function canalMooringDeckRegion(plan) {
  const portal = plan?.canalAtrium?.portal;
  if (!portal) return null;
  const { point, near, dockLength, stair: { side } } = portal,
    { inner, outer } = CANAL_MOORING_DECK,
    start = near * side, end = (near + dockLength) * side;
  return siteDistrictRegion([[start, inner], [end, inner], [end, outer], [start, outer]].map(([along, across]) => {
    const [x, , z] = point(along, across);
    return [x, z];
  }));
}

// Close small pockets where the blind end of the landing is next to the atrium
// rim. Fit the panel to the same faceted boundary used to cut the ground floor.
function canalDockLandingReturn({point,stair,bank},planes) {
  const {half,front,railOuter} = CANAL_DOCK_LANDING, maxReach = 3,
    end = -stair.side*half, out = end-stair.side*maxReach;
  function edge(across) {
    const start = point(end,across), stop = point(out,across);
    if (planes.some(plane=>drawingDistance(start,plane)>1e-7) ||
        planes.every(plane=>drawingDistance(stop,plane)<=1e-7)) return null;
    return clipDrawingLine(start,stop,planes)?.[1];
  }
  const bankEdge = edge(0), bankEnd = stair.side>0 ? bank.a : bank.b;
  // A bank segment can also end at a canal bend. In that case there is no
  // adjoining slab to receive the return.
  if (!bankEdge || Math.hypot(bankEdge[0]-bankEnd[0],bankEdge[2]-bankEnd[2])>.025) return null;
  const guardEnd = edge(railOuter);
  if (!guardEnd || !edge(front)) return null;
  const outline = trimDrawingFace([
    point(end,0),point(out,0),point(out,front),point(end,front)
  ],planes);
  return outline.length>=3 ? {outline,guardEnd} : null;
}

function drawCanalAtriumBankGuards(mesh,model,plan) {
  if (!model.greenhouse || plan.floor-plan.water.level<.50) return;
  const { half, guardHeight } = CANAL_DOCK_LANDING, { banks,portal,otherPortal } = plan.canalAtrium,
    [x,z] = plan.position, crossing = plan.groundCanalBridge ? groundCanalRailPlan(model,plan) : null,
    crossings = crossing ? crossing.strips.map(([a,b])=>{
      const angle = Math.atan2(b[1]-a[1],b[0]-a[0]), reach = Math.hypot(...sub(a,b))-crossing.trim,
        edge = side=>siteLine(a,angle,side*crossing.half);
      return siteDistrictRegion([edge(-1)(-.08),edge(-1)(reach),edge(1)(reach),edge(1)(-.08)]).planes;
    }) : [],
    ring = crossing?.ringRadius ? [crossing.inner,crossing.outer] : null;
  mesh.mark('Site_Canal_Atrium_Bank_Guards','Guard along the open atrium bank, joined to the dock stair landing');
  for (const bank of banks) {
    const {a,b,wet,length} = bank, along = [(b[0]-a[0])/length,(b[2]-a[2])/length],
      point = distance=>[a[0]+along[0]*distance+wet[0]*CANAL_ATRIUM_BANK_RAIL,plan.floor,
        a[2]+along[1]*distance+wet[1]*CANAL_ATRIUM_BANK_RAIL],
      station = p=>(p[0]-a[0])*along[0]+(p[2]-a[2])*along[1],
      holes = [portal,otherPortal].filter(p=>p?.bank===bank).map(({station,stair,returnDeck})=>
        stair.side > 0 ? [returnDeck ? 0 : station-half+.055,station+half+stair.run] :
          [station-half-stair.run,returnDeck ? length : station+half-.055]);
    for (const planes of crossings) {
      const span = clipDrawingLine(point(0),point(length),planes);
      if (span) holes.push(span.map(station));
    }
    if (ring) {
      const start = point(0), dx = start[0]-x, dz = start[2]-z, center = -dx*along[0]-dz*along[1],
        offset = (dx*along[1]-dz*along[0])**2, [inner,outer] = ring.map(r=>Math.sqrt(Math.max(0,r*r-offset)));
      if (outer>.001) holes.push([center-outer,center-inner],[center+inner,center+outer]);
    }
    const spans = holes.reduce((runs,[a,b])=>runs.flatMap(([from,to])=>
      a>=to || b<=from ? [[from,to]] : [[from,Math.max(from,a)],[Math.min(to,b),to]]),[[0,length]]);
    for (const [from,to] of spans)
      if (to-from>.045) drawTimberGuardRun(mesh,[point(from),point(to)],guardHeight);
  }
}

function drawCanalDockLanding(mesh, model, plan, portal, enclosed) {
  const { point, stair } = portal, floor = plan.floor, angle = Math.atan2(portal.bank.wet[1], portal.bank.wet[0]),
    { half, back, front, depth, railInner, railOuter, guardHeight } = CANAL_DOCK_LANDING,
    height = 2.12, [x, , z] = point(0,(back+front)/2), glass = rgb('#a6cdce'), metal = rgb('#536c68'),
    deck = rgb('#c4b7a1'), returnDeck = enclosed ? null : portal.returnDeck;
  if (enclosed) {
    mesh.mark('Site_Canal_Atrium_Public_Door', 'Weather-sealed access vestibule to the public water landing');
    for (const [from, to] of [[-0.95, -0.02], [0.02, 0.95]]) {
      const edges = [from, to];
      mesh.quad(point(from, 0, floor + 0.025), point(to, 0, floor + 0.025),
        point(to, 0, floor + height), point(from, 0, floor + height), glass, mesh.glass, 0.36);
      for (const edge of edges) drawAssemblyMember(mesh, point(edge, 0, floor), point(edge, 0, floor + height), 0.046, metal);
      const handle = to < 0 ? to - 0.16 : from + 0.16;
      drawAssemblyMember(mesh, point(handle, -0.035, floor + 0.88), point(handle, -0.035, floor + 1.16), 0.031, metal);
    }
    drawAssemblyMember(mesh, point(-0.95, 0, floor + height), point(0.95, 0, floor + height), 0.09, metal);
  }
  if (returnDeck) {
    mesh.mark('Site_Canal_Atrium_Public_Landing','Fitted floor return to the curved atrium slab');
    const outline = [...returnDeck.outline], under = ([x,y,z])=>[x,y-depth,z];
    if (cross(sub(outline[1],outline[0]),sub(outline[2],outline[0]))[1]<0) outline.reverse();
    for (let i=1;i+1<outline.length;i++) {
      mesh.tri(outline[0],outline[i],outline[i+1],deck);
      mesh.tri(under(outline[0]),under(outline[i+1]),under(outline[i]),deck);
    }
    for (const [i,a] of outline.entries()) {
      const b = outline[(i+1)%outline.length];
      mesh.quad(b,a,under(a),under(b),deck);
    }
  }
  mesh.mark('Site_Canal_Atrium_Public_Landing', 'Guarded bank-mounted landing at the atrium threshold');
  mesh.box(x,floor-depth,z,half*2,depth,front-back,angle,deck);
  if (stair?.run > .045) {
    const [sx,,sz] = point(stair.side*(half+stair.run/2),-.063);
    mesh.box(sx,floor-depth,sz,stair.run,depth,.466,angle,deck);
  }
  for (const side of [-1, 1]) {
    const w = side * 1.16;
    drawAssemblyMember(mesh, point(w, -0.21, floor - 0.74), point(w, 1.44, floor - 0.20), 0.13, metal);
  }
  drawCanalDockConnector(mesh,model,plan,portal,deck,returnDeck);
  mesh.mark('Site_Canal_Atrium_Landing_Guards', 'Landing guard returns into the rail at the stair head');
  const entry = stair?.side ?? 1, closedSide = -entry*(half-.055), outerEnd = entry*(stair ? half : half-.055),
    stairGuard = stair ? canalDockStairGuard(point,stair,floor) : {},
    run = returnDeck ? [returnDeck.guardEnd,point(outerEnd,railOuter)] :
      [point(closedSide,CANAL_ATRIUM_BANK_RAIL),point(closedSide,railOuter),point(outerEnd,railOuter)];
  if (!stair) run.push(point(outerEnd,CANAL_ATRIUM_BANK_RAIL));
  if (stair?.run > .045) run.push(...canalDockStairLine(point,stair,floor,railOuter).slice(1));
  drawTimberGuardRun(mesh,run,guardHeight,true,stairGuard);
  if (stair?.run > .045) {
    const head = point(entry*half,railInner), back = CANAL_ATRIUM_BANK_RAIL,
      turn = point(entry*(half+Math.min(.20,stair.run)),back), end=point(entry*(half+stair.run),back);
    drawTimberGuardRun(mesh,[head,turn,...(stair.run>.20 ? [end] : [])],guardHeight);
  }
  if (stair) drawCanalAtriumDockStair(mesh, portal, angle, floor, metal, deck, stairGuard);
}

function drawCanalDockConnector(mesh,model,plan,{point,approach,dry},deck,returnDeck) {
  const {half,back,front} = CANAL_DOCK_LANDING, y = plan.floor,
    rectangle = (left,right,from,to)=>[
      point(left,from,y),point(right,from,y),point(right,to,y),point(left,to,y)
    ],
    threshold = rectangle(-half+.13,half-.13,-1.64,back),
    apron = rectangle(-half,half,back,front),
    region = points=>siteDistrictRegion(points.map(([x,,z])=>[x,z])),
    length = Math.hypot(...sub(dry,approach)), parts = [threshold],
    existing = returnDeck ? [region(returnDeck.outline)] : [];
  if (length>.04) {
    const angle = Math.atan2(dry[1]-approach[1],dry[0]-approach[0]),
      at = (side,along)=>{const [x,z] = siteLine(approach,angle,side*.74)(along); return [x,y,z];},
      run = [at(-1,0),at(1,0),at(1,length+.07),at(-1,length+.07)];
    // Set the connector and threshold on one plane, and draw only their union.
    parts.push(...outsideDrawingRegions(run,[threshold,apron].map(points=>region(points).planes)));
  }
  if (model.greenhouse) {
    const {approaches,axis,width,ringRadius} = model.greenhouse, c = Math.cos(plan.angle), s = Math.sin(plan.angle),
      at = ([x,z])=>[plan.position[0]+x*c-z*s,plan.position[1]+x*s+z*c],
      edge = ([x,z],side)=>at([x-Math.sin(axis)*side*width/2,z+Math.cos(axis)*side*width/2]);
    for (const [a,b] of approaches) existing.push(siteDistrictRegion([edge(a,-1),edge(b,-1),edge(b,1),edge(a,1)]));
    const cut = siteCanalOpening(plan,!plan.canalSpan.raised),
      rings = [[model.r-ATRIUM_PERIMETER_WALK_WIDTH,model.r,false]];
    if (ringRadius) rings.push([ringRadius-width/2,ringRadius+width/2,plan.groundCanalBridge]);
    const angles = coreBoundaryAngles(null,0,TAU);
    for (const [inner,outer,crossing] of rings) for (let i=1;i<angles.length;i++) {
      const point = (r,angle)=>at([r*Math.cos(angle),r*Math.sin(angle)]),
        outline = [point(inner,angles[i-1]),point(outer,angles[i-1]),point(outer,angles[i]),point(inner,angles[i])]
          .map(([x,z])=>[x,y,z]),
        dry = cut && !crossing ? cut.dryParts(outline) : [outline];
      existing.push(...dry.map(region));
    }
  }
  mesh.mark('Site_Canal_Atrium_Walk_Connector','Flush connector between the atrium walk and stair landing');
  const existingAt = siteDistrictIndex(existing.filter(Boolean));
  for (const part of parts.flatMap(points=>{
    const shape = region(points);
    return shape ? outsideDrawingRegions(points,existingAt(shape).map(({planes})=>planes)) : [];
  })) {
    for (let i=1;i+1<part.length;i++) {
      const a = part[0], b = part[i], c = part[i+1], normal = cross(sub(b,a),sub(c,a))[1];
      if (normal>1e-9) mesh.tri(a,b,c,deck);
      if (normal< -1e-9) mesh.tri(a,c,b,deck);
    }
  }
}

function canalDockStairGuard(point, stair, floor) {
  const [x0,,z0] = point(0,0), [x1,,z1] = point(1,0), { half } = CANAL_DOCK_LANDING,
    stairRise = stair.drop/stair.risers, {treads} = stair.treads ? stair : canalDockStairProfile(stair.risers);
  return { stairRise, postBase: ([x,y,z]) => {
    const run = stair.side*((x-x0)*(x1-x0)+(z-z0)*(z1-z0))-half;
    if (run<=1e-7 || run>=stair.run-1e-7) return y;
    const tread = treads.find(({to})=>run<to-1e-7);
    return tread ? floor-stairRise*tread.step : y;
  } };
}

function canalDockStairLine(point, stair, floor, offset) {
  const {half} = CANAL_DOCK_LANDING,
    at = (station,y)=>point(stair.side*(half+station),offset,y);
  return [at(0,floor),...stair.treads.filter(({landing})=>landing).flatMap(({step,from,to})=>{
    const y = floor-stair.drop*step/stair.risers;
    return [at(from,y),at(to,y)];
  }),at(stair.run,stair.dockLevel)];
}

function drawCanalAtriumDockStair(mesh, { point, stair }, angle, floor, metal, deck, stairGuard) {
  const { side, drop, risers, treads } = stair, { half, railInner, railOuter, guardHeight } = CANAL_DOCK_LANDING,
    y = step=>floor-drop*step/risers, at = station=>side*(half+station), angleAlong = angle+Math.PI/2;
  mesh.mark('Site_Canal_Atrium_Water_Stair', 'Bank-supported public stair down to the canal');
  for (const {step,from,to,landing} of treads) {
    const [x,,z] = point(at((from+to)/2),.80), depth = landing ? .19 : .10, level = y(step);
    mesh.box(x,level-depth,z,1.28,depth,to-from,angleAlong,deck);
    if (landing) for (const station of [from+.16,to-.16])
      drawAssemblyMember(mesh,point(at(station),-.29,level-.62),point(at(station),1.42,level-.21),.14,metal);
  }
  if (risers <= 1) return;
  for (const offset of [railInner,railOuter]) {
    const line = canalDockStairLine(point,stair,floor,offset).map(([x,y,z])=>[x,y-.18,z]);
    for (let i=1;i<line.length;i++) drawAssemblyMember(mesh,line[i-1],line[i],.09,metal);
  }
  mesh.mark('Site_Canal_Atrium_Stair_Guards', 'Sloping bank-side guard on the dock stair');
  drawTimberGuardRun(mesh,canalDockStairLine(point,stair,floor,railInner),guardHeight,true,stairGuard);
}

function drawCanalMooringDock(mesh, plan, portal, otherPortal, winter) {
  const { point, near, dockLength, stair: { side, dockLevel } } = portal, start = near * side, stop = (near + dockLength) * side,
    { inner, outer, depth } = CANAL_MOORING_DECK,
    [x, , z] = point((start + stop) / 2, (inner + outer) / 2),
    [a, , b] = point(0, 0), [c, , d] = point(1, 0),
    angle = Math.atan2(d - b, c - a), deck = rgb('#b7a68c'), timber = rgb('#897b68'), metal = rgb('#536c68');
  mesh.mark('Site_Canal_Atrium_Dock','Continuous bank-side mooring dock',{
    finishMaterial:'deckTimber',finishMap:{kind:'linear',heading:angle,origin:[x,dockLevel,z]}
  });
  mesh.box(x, dockLevel - depth, z, outer - inner, depth, dockLength, angle, deck, true);
  for (let station = 0.25; station < dockLength; station += 0.68) {
    const at = start + side * station;
    mesh.line(point(at, 0.065, dockLevel + 0.006), point(at, 1.52, dockLevel + 0.006), timber);
  }
  const bays = Math.max(1, Math.ceil(dockLength / 2.75));
  mesh.mark('Site_Canal_Atrium_Dock','Mooring dock steel brackets and rail',{finishMaterial:'exposedSteel'});
  for (let i = 0; i <= bays; i++) {
    const at = start + side * (0.19 + (dockLength - 0.38) * i / bays);
    drawAssemblyMember(mesh, point(at, -0.15, dockLevel - 0.64), point(at, 1.50, dockLevel - 0.18), 0.14, metal);
  }
  if (!otherPortal) {
    for (const offset of [0.08, 1.50])
      drawAssemblyMember(mesh, point(stop, offset, dockLevel), point(stop, offset, dockLevel + 1.05), 0.068, metal);
    drawAssemblyMember(mesh, point(stop, 0.08, dockLevel + 1.05), point(stop, 1.50, dockLevel + 1.05), 0.06, metal);
  }
  drawSiteDockFleet(mesh, portal.fleet, winter, dockLevel, 'Site_Canal_Atrium', timber, metal);
}

function canalAtriumSectionCut(plan) {
  const canal = plan.canalAtrium;
  if (!canal?.portal) return null;
  const { portal } = canal, { run, side, dockLevel, risers, drop, treads } = portal.stair,
    p = portal.point(0, 0.75), q = portal.point(side, 0.75),
    angle = Math.atan2(q[2] - p[2], q[0] - p[0]), at = siteLine([p[0], p[2]], angle),
    landings = treads.filter(({landing})=>landing).map(({step,from,to})=>
      [CANAL_DOCK_LANDING.half+(from+to)/2,plan.floor-drop*step/risers,'Stair landing']);
  return { kind: 'canal-envelope', title: 'Atrium and canal · Public water access',
    note: canal.mode === 'floor-glass' && canal.floorGlass ? 'The flat glass roof over the canal has a glazed public entrance to the water stair.' :
      canal.mode === 'seasonal' && canal.floorGlass ? 'The summer section shows the open canal. Flat glazing closes it in winter.' :
        'The atrium walk joins a guarded stair to the bank-side mooring dock.',
    at, angle, from: -4, to: portal.near + portal.dockLength + (canal.otherPortal ? run + 2.5 : 2.3),
    crown: plan.floor + 3.25, recede: 2.2,
    labels: [[0, plan.floor, 'Atrium public landing'], ...landings, [portal.near + portal.dockLength / 2, dockLevel, 'Mooring dock'],
      [run + 1.4, plan.water.level - 0.08, 'Study water level']] };
}
