'use strict';

const ATRIUM_FIN_MODES = ['none', 'open', 'shade', 'tracking'];
const CANAL_ATRIUM_MODES = ['open', 'glazed', 'floor-glass', 'seasonal'];
const ATRIUM_FIN = { chord: 0.72, spacing: 0.76 };
const ATRIUM_ROOF_BANDS = [0, 0.33, 0.66, 1];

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
  const limit = 82 * Math.PI / 180;
  if (mode === 'none') return null;
  if (mode === 'open' || (mode === 'tracking' && altitude <= 0)) return limit;
  if (altitude <= 0) return 0;
  const section = Math.atan2(Math.sin(altitude), Math.cos(altitude) * Math.abs(radialSun)),
    direction = radialSun < 0 ? -1 : 1;
  return direction * (mode === 'shade' ? clamp(section - Math.PI / 2, -limit, 0) : Math.min(section, limit));
}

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
  const sun = typeof climateStudySun === 'function' ? climateStudySun() : { altitude: 0.27, azimuth: Math.PI },
    heading = Math.PI / 2 + sun.azimuth - (model.sitePlan?.angle ?? model.siteGeometry?.angle ?? 0);
  mesh.mark('Atrium_Solar_Fins', 'Adjustable fins below the glazed roof bays');
  for (const { u, v, a, b } of translucent) {
    const tilt = atriumFinTilt(finMode, sun.altitude, Math.cos((a + b) / 2 - heading)),
      bladeHalf = ATRIUM_FIN.chord / 2 * Math.cos(tilt), rise = ATRIUM_FIN.chord / 2 * Math.sin(tilt),
      count = Math.max(1, Math.round((v - u) / ATRIUM_FIN.spacing));
    for (let i = 0; i < count; i++) {
      const radius = u + (v - u) * (i + 0.5) / count, inset = 0.055 / radius,
        pivot = point(radius, a)[1] - 0.52,
        blade = (angle, side, thickness = 0) => [(radius + side * bladeHalf) * Math.cos(angle),
          pivot + side * rise + thickness, (radius + side * bladeHalf) * Math.sin(angle)],
        corners = [blade(b - inset, -1), blade(b - inset, 1), blade(a + inset, 1), blade(a + inset, -1)];
      mesh.quad(...corners, shade);
      mesh.quad(...corners.slice().reverse(), shade);
      mesh.line(corners[1], corners[2], trim);
      if (i % 3 === 0) {
        const [x, , z] = point(radius, a + inset);
        mesh.line([x, pivot, z], [x, point(radius, a)[1], z], trim);
      }
    }
  }
}

function canalAtriumDescription(canal) {
  if (!canal) return 'Choose a site where water passes through the atrium to study this opening.';
  const access = canal.portal ? ' A stair reaches a dock at the water.' : ' A public dock needs a clear bank landing and stair run.';
  if (canal.mode === 'open') return `${Math.round(canal.openingArea)} m² of the atrium opens directly to the canal.` + access;
  if (canal.floorGlass) return (canal.mode === 'seasonal' ? 'The canal opens in summer. Walk-on glass closes the opening in winter.' :
    'Walk-on glass encloses the canal at the ground floor.') + access;
  if (!canal.fitted) return canal.reason;
  const upper = canal.upperStair ? ' A dry stair alongside the enclosure reaches Level 2.' :
    ' Access to Level 2 uses the existing circulation.';
  return canal.portal ? `Sloped glazing closes the atrium. A glazed door leads to ${canal.portal.stair ? 'a guarded stair and canal dock' : 'a guarded water landing'}.${upper}` :
    'Sloped glazing closes the atrium above the navigation clearance. A public canal door needs a clear bank approach.';
}

function canalDockEnclosureOutline(portal) {
  const reach = portal.stair ? Math.min(portal.stair.run, 3.95) : 0, side = portal.stair?.side ?? 1,
    low = -1.42 + (side < 0 ? -reach : 0), high = 1.42 + (side > 0 ? reach : 0);
  return [portal.point(low, 0), portal.point(low, 1.56), portal.point(high, 1.56), portal.point(high, 0)];
}

function canalGlassEdges(polygon) {
  return polygon.map((p, i) => {
    const q = polygon[(i + 1) % polygon.length], x = p[2] - q[2], z = q[0] - p[0];
    return { x, y: 0, z, level: x * p[0] + z * p[2] };
  });
}

function planCanalAtriumEnclosure(model, plan, districtSurface, crossDirection) {
  if (!districtSurface || !plan.anchor || !plan.water.overlaps(plan.position, model.r)) return null;
  const mode = atriumEnvelopeOptions(model).canalMode, radius = model.r + 0.01,
    study = siteWaterStudy(plan.terrain, districtSurface, 1),
    planes = Array.from({ length: 96 }, (_, i) => {
      const angle = (i + 0.5) * TAU / 96, x = Math.cos(angle), z = Math.sin(angle);
      return { x, y: 0, z, level: x * plan.position[0] + z * plan.position[1] + radius * Math.cos(Math.PI / 96) };
    }),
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
  const portal = planCanalWaterDock(model, plan, banks),
    unsealed = { mode, fitted: false, openingArea, glazingArea: 0, residualOpenArea: openingArea,
      faces, banks, portal, crossDirection };
  if (mode === 'open') return unsealed;
  if (mode === 'floor-glass' || mode === 'seasonal') {
    if (plan.canalSpan.raised) return { ...unsealed, reason: 'Walk-on glass at grade needs a level crossing with 3.5 m of clear headroom.' };
    return { ...unsealed, fitted: true, floorGlass: true,
      glazingArea: mode === 'floor-glass' ? openingArea : 0, residualOpenArea: mode === 'floor-glass' ? 0 : openingArea };
  }
  const affectedTransfers = plan.rows.flatMap((row) => row.transfers.flatMap((span) => {
    if (Math.abs(row.offset) > radius) return [];
    const ends = [span.from, span.to].map((station) => {
      const [x, z] = row.at(station);
      return [x, 0, z];
    });
    return clipDrawingLine(...ends, planes) ? [span.depth] : [];
  })),
    top = (plan.atriumSoffit ?? plan.crossingSoffit) - Math.max(0, ...affectedTransfers) - 0.08,
    bottom = Math.max(plan.floor + 2.22, study.level + plan.water.clearance + 0.15);
  if (model.layers.length < 2 || top - bottom < 0.15)
    return { ...unsealed, reason: 'The enclosure needs a second floor and room above the study navigation clearance.' };
  const stairConflict = (model.circulation.stairs ?? []).some(({ f, top, bottom, width, risers, half }) => {
    if (f !== 1) return false;
    for (let i = 0; i <= 2 * risers; i++) {
      const t = i / (2 * risers), sweep = (bottom - top) + 2 * half * Math.sign(bottom - top),
        angle = top - half * Math.sign(sweep) + t * sweep + plan.angle,
        at = siteLine(plan.position, angle);
      if (plan.water.overlaps(at(model.r - width / 2), width / 2 - 0.01)) return true;
    }
    return false;
  });
  if (stairConflict) return { ...unsealed, reason: 'The canal stays open here because glazing would cross the ground-level bridge stair.' };
  const axis = [Math.cos(crossDirection), Math.sin(crossDirection)],
    project = ([x, , z]) => (x - plan.position[0]) * axis[0] + (z - plan.position[1]) * axis[1],
    stations = faces.flat().map(project), min = Math.min(...stations), max = Math.max(...stations),
    rise = Math.min(top - bottom, 1.6), slope = rise / (max - min),
    roof = (p) => top - (project(p) - min) * slope,
    returns = faces.flatMap((polygon) => polygon.flatMap((a, i) => {
      const b = polygon[(i + 1) % polygon.length];
      return planes.some((plane) => Math.abs(drawingDistance(a, plane)) < 1e-6 &&
        Math.abs(drawingDistance(b, plane)) < 1e-6) ? [[a, b]] : [];
    })),
    bankDoor = canalAtriumPortal(model, plan, banks, roof),
    publicDock = bankDoor?.stair ? bankDoor : portal,
    upperStair = canalAtriumUpperStair(model, plan, bankDoor),
    glazingArea = openingArea * Math.hypot(1, slope) + banks.reduce((sum, { a, b, length }) =>
      sum + length * ((roof(a) + roof(b)) / 2 - plan.floor), 0) + returns.reduce((sum, [a, b]) =>
      sum + Math.hypot(a[0] - b[0], a[2] - b[2]) * ((plan.atriumSoffit ?? plan.crossingSoffit) - (roof(a) + roof(b)) / 2), 0);
  return { mode, fitted: true, openingArea, glazingArea, residualOpenArea: 0, faces, banks, roof, returns, portal: publicDock,
    bankDoor, upperStair, crossDirection,
    normalBearing: mod(crossDirection - Math.PI / 2, TAU) };
}

function planCanalWaterDock(model, plan, banks) {
  const dockLevel = plan.water.level + (plan.canalSpan.raised ? 0.27 : 0.48), drop = plan.floor - dockLevel,
    risers = Math.max(1, Math.ceil(drop / 0.172)), run = (risers - 1) * 0.29,
    segments = model.greenhouse?.approaches ?? [];
  if (drop < -0.15 || run > 23 || !segments.length) return null;
  const [x, z] = plan.position, cos = Math.cos(plan.angle), sin = Math.sin(plan.angle),
    localToWorld = ([a,b]) => [x + a * cos - b * sin, z + a * sin + b * cos],
    routes = segments.map(segment => segment.map(localToWorld)), choices = [];
  for (const bank of banks) {
    const { a, b, length, wet } = bank;
    if (length < 2.9) continue;
    const dx = (b[0] - a[0]) / length, dz = (b[2] - a[2]) / length;
    for (let station = 1.45; station < length - 1.45; station += 0.8) {
      const point = (along, across, y = plan.floor) => [a[0] + (station + along) * dx + across * wet[0],
        y, a[2] + (station + along) * dz + across * wet[1]],
        dry = point(0, -1.3), wetSide = point(0, 1.4);
      if (Math.hypot(wetSide[0] - x, wetSide[2] - z) > model.r - 0.65 ||
        Math.hypot(dry[0] - x, dry[2] - z) < plan.mastRadius + 2.7) continue;
      const anchors = routes.map(([u, v]) => {
        const vx = v[0] - u[0], vz = v[1] - u[1], f = clamp(((dry[0] - u[0]) * vx + (dry[2] - u[1]) * vz) / (vx * vx + vz * vz), 0, 1);
        return [u[0] + f * vx, u[1] + f * vz];
      });
      const radial = Math.atan2(dry[2] - z, dry[0] - x);
      for (const turn of [0, -0.08, 0.08, -0.16, 0.16, -0.25, 0.25])
        anchors.push(siteLine(plan.position, radial + turn)(model.r - 0.6));
      for (const approach of anchors) {
        const lengthToWalk = Math.hypot(approach[0] - dry[0], approach[1] - dry[2]);
        if (lengthToWalk > 13 || plan.water.overlaps(approach, 0.35) ||
          Array.from({ length: 16 }, (_, i) => i / 15).some(t => plan.water.overlaps(
            [dry[0] + t * (approach[0] - dry[0]), dry[2] + t * (approach[1] - dry[2])], 0.39))) continue;
        for (const side of [-1, 1]) {
          const end = 1.31 + run + 1.55;
          const count = Math.ceil(end / 0.58), clear = Array.from({length: count + 1}, (_, i) => end * i / count).every(distance => {
            const p = point(side * distance, 0.95);
            return Math.hypot(p[0] - x, p[2] - z) < model.r - 0.35 &&
              Math.hypot(p[0] - x, p[2] - z) > plan.mastRadius + 1.95 &&
              plan.water.overlaps([p[0], p[2]]);
          });
          if (clear) choices.push({ bank, t: station / length, half: 0.95 / length, point, approach, dry,
            stair: { side, dockLevel, drop, risers, run }, score: lengthToWalk + 0.012 * Math.abs(station - length / 2) });
        }
      }
    }
  }
  return choices.sort((a, b) => a.score - b.score)[0] ?? null;
}

function drawGroundCanalBridge(mesh, model, plan) {
  const { approaches, ringRadius, width } = model.greenhouse, level = plan.floor,
    metal = rgb('#57716a'), glass = rgb('#a8cfd4'),
    cos = Math.cos(plan.angle), sin = Math.sin(plan.angle), [x, z] = plan.position,
    at = ([u, v]) => [x + u * cos - v * sin, z + u * sin + v * cos],
    strips = approaches.map(segment => segment.map(at));
  function guard(a, b, span) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz),
      axis = Math.atan2(dz, dx), line = siteLine(a, axis);
    if (length < 0.04) return;
    for (const [from, to] of span ?? plan.water.spans(line, 0, length)) {
      const start = Math.max(0, from - 0.24), end = Math.min(length, to + 0.24);
      if (end - start < 0.05) continue;
      const position = (s, y) => { const [x, z] = line(s); return [x, y, z]; },
        segments = Math.ceil((end - start) / 1.6);
      for (let j = 0; j < segments; j++) {
        const a = start + (end - start) * j / segments, b = start + (end - start) * (j + 1) / segments;
        const lower = level + 0.12, upper = level + 1.04;
        mesh.quad(position(a, lower), position(b, lower), position(b, upper), position(a, upper), glass, mesh.glass, 0.31);
        drawAssemblyMember(mesh, position(a, upper), position(b, upper), 0.055, metal);
      }
    }
  }
  mesh.mark('Site_Canal_Atrium_Ground_Bridge', 'Ground-floor public crossing with glazed sides and bank-supported deck');
  for (const [a, b] of strips) {
    const axis = Math.atan2(b[1] - a[1], b[0] - a[0]), at = siteLine(a, axis), length = Math.hypot(...sub(a,b));
    for (const [from, to] of plan.water.spans(at, 0, length)) {
      const [x,z] = at((from + to) / 2);
      mesh.box(x, level - 0.23, z, width, 0.21, to - from, axis, metal, true);
      for (const side of [-1, 1]) {
        const outer = siteLine(a, axis, side * (width / 2 - 0.055));
        guard(outer(0), outer(length), [[from, to]]);
      }
    }
  }
  if (ringRadius) {
    const count = Math.ceil(TAU * ringRadius / 0.95);
    for (const side of [-1, 1]) {
      const radius = ringRadius + side * width / 2;
      for (let i = 0; i < count; i++) guard(at([radius * Math.cos(i * TAU / count), radius * Math.sin(i * TAU / count)]),
        at([radius * Math.cos((i + 1) * TAU / count), radius * Math.sin((i + 1) * TAU / count)]));
    }
  }
}

function canalAtriumPortal(model, plan, banks, roof) {
  if (!model.greenhouse?.approaches.length) return null;
  const [centerX, centerZ] = plan.position, cos = Math.cos(plan.angle), sin = Math.sin(plan.angle),
    approachRuns = model.greenhouse.approaches.map((segment) => segment.map(([x, z]) =>
      [centerX + x * cos - z * sin, centerZ + x * sin + z * cos]));
  for (const bank of banks) {
    const { a, b, length, wet } = bank;
    for (let station = 1.8; station <= length - 1.8; station += 0.6) {
      const t = station / length, p = drawingMix(a, b, t),
        point = (along, offset, y = plan.floor) => [p[0] + along * (b[0] - a[0]) / length + offset * wet[0],
          y, p[2] + along * (b[2] - a[2]) / length + offset * wet[1]],
        dry = point(0, -0.9), approach = approachRuns.find(([from, to]) => {
          const dx = to[0] - from[0], dz = to[1] - from[1], u = clamp(((dry[0] - from[0]) * dx +
            (dry[2] - from[1]) * dz) / (dx * dx + dz * dz), 0, 1);
          if (Math.hypot(dry[0] - from[0] - dx * u, dry[2] - from[1] - dz * u) >= 0.44) return false;
          const samples = Math.ceil(Math.hypot(dx, dz) * u / 0.7);
          for (let i = 0; i <= samples; i++) {
            const t = u * i / Math.max(1, samples);
            if (plan.water.overlaps([from[0] + dx * t, from[1] + dz * t], 0.46)) return false;
          }
          return true;
        });
      if (!approach || Math.min(roof(point(-0.95, 0)), roof(point(0.95, 0))) < plan.floor + 2.17 ||
          Math.hypot(p[0] - centerX, p[2] - centerZ) > model.r - 3.8) continue;
      const edges = [-1.32, 1.32].flatMap((side) => [point(side, -0.3), point(side, 1.5)]);
      if (edges.some((q) => Math.hypot(q[0] - centerX, q[2] - centerZ) < plan.mastRadius + 1.35) ||
          ![-1.0, 1.0].every((side) => {
            const q = point(side, 3.1);
            return plan.water.overlaps([q[0], q[2]]);
          })) continue;
      const dockLevel = plan.water.level + 0.42, drop = plan.floor - dockLevel,
        risers = Math.ceil(drop / 0.175), run = (risers - 1) * 0.29,
        stairSide = drop >= 0.34 && drop <= 1.65 ? [-1, 1].find((side) => {
          const outer = 1.31 + run + 1.55;
          if (station + side * outer < 0.25 || station + side * outer > length - 0.25) return false;
          return [1.31, 1.31 + run, outer].every((along) => {
            const p = point(along * side, 4.5);
            return Math.hypot(p[0] - centerX, p[2] - centerZ) < model.r - 0.4 && plan.water.overlaps([p[0], p[2]]);
          });
        }) : null;
      return { bank, t, half: 0.95 / length, point, approach: approach[0],
        stair: stairSide ? { side: stairSide, dockLevel, drop, risers, run } : null };
    }
  }
  return null;
}

function canalAtriumUpperStair(model, plan, portal) {
  if (!portal) return null;
  const width = 1.20, radius = model.r - width / 2, half = 0.68 / radius,
    going = 0.29, risers = Math.ceil(plan.pitch / 0.175), turn = 2 * half + going * (risers - 1) / radius,
    { regions, bridges, stairs } = model.circulation,
    upper = regions.filter((q) => q.f === 1 && q.r <= model.r + 0.001 &&
      ['link', 'residual', 'bridgeAccess', 'slide_bypass', 'slide_return'].includes(q.kind)),
    guard = atriumGuardSpans({ ...model, siteCanalLookouts: plan.lookouts }, 1),
    bridge = bridges?.find(({ f }) => f === 1), [doorX, , doorZ] = portal.point(0, -1.2),
    [centerX, centerZ] = plan.position, [rimX, rimZ] = portal.approach,
    approachAngle = Math.atan2(rimZ - centerZ, rimX - centerX) - plan.angle,
    conflicts = (angle) => (stairs ?? []).some((stair) => (stair.f === 1 || stair.f === 2) &&
      angDist(angle, (stair.top + stair.bottom) / 2) * radius < Math.abs(stair.top - stair.bottom) * radius / 2 + 1.2),
    dry = (angle, from = model.r - width - 0.09, to = model.r + 0.05, length = 0.42) =>
      siteDryWalk(plan.water, plan.position, angle + plan.angle, from, to, length),
    choices = [];
  if (radius < 4 || turn > 1.25) return null;
  for (const { start, end } of upper) {
    for (let top = start + half + 0.07 / radius; top + half + 0.07 / radius < end; top += 0.25 / radius) {
      if (!guard.some(([a, b]) => angDist(top, (a + b) / 2) + half + 0.04 / radius <= (b - a) / 2)) continue;
      const [topX, topZ] = siteLine(plan.position, top + plan.angle)(model.r + 0.04);
      if (plan.columns.some(({ side, at: [x, z], size }) => side === 'inner' &&
        Math.hypot(x - topX, z - topZ) < 0.66 + size / 2)) continue;
      for (const direction of [-1, 1]) {
        const bottom = top + direction * turn, [landX, landZ] = siteLine(plan.position, bottom + plan.angle)(radius),
          length = Math.hypot(landX - doorX, landZ - doorZ);
        if (length > 15 || !dry(bottom, model.r - 1.55, model.r + 0.04, 1.68)) continue;
        const delta = Math.atan2(Math.sin(bottom - approachAngle), Math.cos(bottom - approachAngle)),
          count = Math.ceil(Math.abs(delta) * radius / 0.52),
          clearApproach = Array.from({ length: count + 1 }, (_, i) => approachAngle + delta * i / Math.max(1, count))
            .every((angle) => dry(angle, model.r - 1.5, model.r - 0.04, 0.60));
        if (!clearApproach) continue;
        let near = false, clear = true;
        for (let i = -2; i <= 30; i++) {
          const t = i / 28, angle = top + direction * turn * t,
            [x, z] = siteLine(plan.position, angle + plan.angle)(radius),
            depth = plan.pitch * clamp(t, 0, 1), localY = plan.floor + plan.pitch - depth;
          if (!dry(angle) || conflicts(angle)) {
            clear = false;
            break;
          }
          near ||= plan.water.overlaps([x, z], 4.2);
          const occupiedLanding = depth < 2.55 && plan.lookouts.some(({ type, angle: heading, start, end }) =>
            type === 'ring' && angDist(angle, heading) * model.r < (end - start) / 2 + 0.7);
          if (occupiedLanding) {
            clear = false;
            break;
          }
          if (bridge && depth < 2.55) {
            const station = radius * Math.cos(angle - bridge.heading);
            if (Math.abs(station - bridge.offset) < bridge.width / 2 + 0.72) {
              clear = false;
              break;
            }
          }
          const underTransfer = plan.rows.some((row) => {
            const dx = x - plan.position[0], dz = z - plan.position[1],
              cross = -dx * Math.sin(row.angle) + dz * Math.cos(row.angle) - row.offset,
              station = dx * Math.cos(row.angle) + dz * Math.sin(row.angle);
            return Math.abs(cross) < 1.12 && row.transfers.some(({ from, to, depth }) =>
              station > from - 0.65 && station < to + 0.65 &&
              localY - 0.25 < (plan.atriumSoffit ?? plan.crossingSoffit) && localY + 2.25 > (plan.atriumSoffit ?? plan.crossingSoffit) - depth);
          });
          if (underTransfer) {
            clear = false;
            break;
          }
        }
        if (near && clear) choices.push({ f: 1, top, bottom, width, radius, half, risers, going, canal: true, length });
      }
    }
  }
  return choices.sort((a, b) => a.length - b.length)[0] ?? null;
}

function drawCanalAtriumEnclosure(mesh, plan, winter = false) {
  const canal = plan.canalAtrium;
  if (!canal) return;
  const { faces, banks, returns, roof, bankDoor, portal, crossDirection } = canal,
    glass = rgb('#a6cdce'), metal = rgb('#536c68');
  if (canal.floorGlass && (canal.mode !== 'seasonal' || winter)) drawCanalGlassDeck(mesh, plan);
  if (!roof) {
    if (portal) {
      const sealed = canal.floorGlass && (canal.mode !== 'seasonal' || winter);
      drawCanalDockLanding(mesh, plan, portal, sealed);
      if (sealed) {
        const corners = canalDockEnclosureOutline(portal), clear = plan.floor + 2.3;
        mesh.mark('Site_Canal_Atrium_Dock_Vestibule', 'Glazed headroom enclosure above the first flight');
        for (let i = 0; i < corners.length - 1; i++) {
          const a = corners[i], b = corners[i+1], highA = [a[0],clear,a[2]], highB = [b[0],clear,b[2]];
          mesh.quad(a,b,highB,highA,glass,mesh.glass,0.25);
          drawAssemblyMember(mesh, a, highA, 0.066, metal);
          drawAssemblyMember(mesh, highA, highB, 0.066, metal);
        }
        mesh.quad(...corners.map(([x, , z]) => [x, clear, z]), glass, mesh.glass, 0.23);
      }
    }
    return;
  }
  const
    at = ([x, , z], y) => [x, y, z], upper = (p) => at(p, roof(p)),
    pane = (a, b, lowA, lowB, highA = roof(a), highB = roof(b), opacity = 0.34) => {
      if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 0.001) return;
      mesh.quad(at(a, lowA), at(b, lowB), at(b, highB), at(a, highA), glass, mesh.glass, opacity);
    };
  mesh.mark('Site_Canal_Atrium_Glazing', 'Sloped atrium enclosure above the canal');
  for (const polygon of faces) {
    const points = polygon.map(upper);
    for (let i = 1; i < points.length - 1; i++) mesh.tri(points[0], points[i], points[i + 1], glass, mesh.glass, 0.31);
  }
  for (const bank of banks) {
    const { a, b, length } = bank, count = Math.ceil(length / 1.55),
      steps = Array.from({ length: count + 1 }, (_, i) => i / count);
    const door = bankDoor ?? portal,
      doorway = door?.bank === bank ? [door.t - door.half, door.t + door.half] : null;
    const stations = doorway ? [...steps.filter((t) => t < doorway[0] || t > doorway[1]), ...doorway].sort((x, y) => x - y) : steps;
    for (let i = 0; i < stations.length - 1; i++) {
      const p = drawingMix(a, b, stations[i]), q = drawingMix(a, b, stations[i + 1]),
        door = doorway && stations[i] === doorway[0], sill = plan.floor + (door ? 2.12 : 0);
      pane(p, q, sill, sill);
      mesh.line(at(p, sill), upper(p), metal);
      mesh.line(upper(p), upper(q), metal);
    }
  }
  for (const [a, b] of returns) pane(a, b, roof(a), roof(b), (plan.atriumSoffit ?? plan.crossingSoffit), (plan.atriumSoffit ?? plan.crossingSoffit));
  // The existing crossing rows take the glazed span to bank bearings. Keep new steel out of the water.
  mesh.mark('Site_Canal_Atrium_Rafters', 'Glazing rails and hangers at the raised crossing frame');
  const planes = faces.map(canalGlassEdges), reach = plan.radius * 1.01,
    spans = (atStation, from, to) => {
      const [x, z] = atStation(from), [u, v] = atStation(to), a = [x, 0, z], b = [u, 0, v];
      return planes.map((sides) => clipDrawingLine(a, b, sides)).filter((span) => span &&
        Math.hypot(span[0][0] - span[1][0], span[0][2] - span[1][2]) > 0.05);
    };
  for (const [angle, spacing] of [[crossDirection, 1.65], [crossDirection + Math.PI / 2, 2.75]]) {
    for (let offset = Math.ceil(-reach / spacing) * spacing; offset < reach; offset += spacing) {
      for (const [a, b] of spans(siteLine(plan.position, angle, offset), -reach, reach))
        drawAssemblyMember(mesh, at(a, roof(a) - 0.04), at(b, roof(b) - 0.04), 0.07, metal);
    }
  }
  for (const row of plan.rows) for (const { from, to, depth } of row.transfers) {
    for (const [a, b] of spans(row.at, from, to)) {
      const count = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 2.12);
      for (let i = 0; i < count; i++) {
        const p = drawingMix(a, b, (i + 0.5) / count);
        drawAssemblyMember(mesh, upper(p), at(p, (plan.atriumSoffit ?? plan.crossingSoffit) - depth), 0.045, metal);
      }
    }
  }
  if (portal) drawCanalDockLanding(mesh, plan, portal, true);
}

function drawCanalGlassDeck(mesh, plan) {
  const { faces, portal } = plan.canalAtrium, y = plan.floor - 0.022, colour = rgb('#a8cfd4'), frame = rgb('#667c78'),
    point = (p) => [p[0], y, p[2]],
    cut = portal && siteDistrictRegion(canalDockEnclosureOutline(portal).map(([x, , z]) => [x, z]));
  mesh.mark('Site_Canal_Atrium_Walk_On_Glass', 'Transparent floor panels over the canal opening');
  for (const polygon of faces) for (const p of cut ? terrainOutsideSiteWater(polygon, [cut.planes]) : [polygon]) {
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
        const interrupted = cut && clipDrawingLine(...span, cut.planes),
          parts = interrupted ? [[span[0], interrupted[0]], [interrupted[1], span[1]]] : [span];
        for (const [a, b] of parts) if (Math.hypot(...sub(a, b)) > 0.05) drawAssemblyMember(mesh, a, b, 0.075, frame);
      }
    }
  }
}

function drawCanalDockLanding(mesh, plan, portal, enclosed) {
  const { point, stair } = portal, floor = plan.floor, angle = Math.atan2(portal.bank.wet[1], portal.bank.wet[0]),
    height = 2.12, [x, , z] = point(0, 0.65), glass = rgb('#a6cdce'), metal = rgb('#536c68'), deck = rgb('#b7a68c');
  if (enclosed) {
    mesh.mark('Site_Canal_Atrium_Public_Door', 'Weather-sealed access vestibule to the public water landing');
    for (const [from, to] of [[-0.95, 0], [0, 0.95]]) {
      mesh.quad(point(from, 0), point(to, 0), point(to, 0, floor + height), point(from, 0, floor + height), glass, mesh.glass, 0.36);
      drawAssemblyMember(mesh, point(from, 0), point(from, 0, floor + height), 0.069, metal);
    }
    drawAssemblyMember(mesh, point(0.95, 0), point(0.95, 0, floor + height), 0.069, metal);
    drawAssemblyMember(mesh, point(-0.95, 0, floor + height), point(0.95, 0, floor + height), 0.09, metal);
  }
  mesh.mark('Site_Canal_Atrium_Public_Landing', 'Guarded bank-mounted landing at the atrium threshold');
  mesh.box(x, floor - 0.19, z, 2.62, 0.19, 1.7, angle, deck, true);
  if (portal.dry) {
    const [a, b] = portal.approach, [c, , d] = portal.dry, length = Math.hypot(a - c, b - d);
    if (length > 0.04) mesh.box((a+c)/2, floor - 0.15, (b+d)/2, 1.45, 0.16, length, Math.atan2(b-d, a-c), deck, true);
    const [dx, , dz] = point(0, -0.67);
    mesh.box(dx, floor - 0.14, dz, 1.9, 0.15, 1.38, angle, deck, true);
  }
  for (const side of [-1, 1]) {
    const w = side * 1.16;
    drawAssemblyMember(mesh, point(w, -0.21, floor - 0.74), point(w, 1.44, floor - 0.20), 0.13, metal);
    if (stair?.side !== side)
      drawAssemblyMember(mesh, point(w, 0.03, floor + 1.05), point(w, 1.44, floor + 1.05), 0.06, metal);
    for (const d of [0.03, 1.44]) drawAssemblyMember(mesh, point(w, d), point(w, d, floor + 1.05), 0.07, metal);
  }
  drawAssemblyMember(mesh, point(-1.16, 1.44, floor + 1.05), point(1.16, 1.44, floor + 1.05), 0.06, metal);
  if (stair) drawCanalAtriumDockStair(mesh, portal, angle, floor, metal, deck);
}

function drawCanalAtriumDockStair(mesh, { point, stair }, angle, floor, metal, deck) {
  const { side, dockLevel, drop, risers, run } = stair, landing = 1.31,
    y = (i) => floor - drop * i / risers, edge = (i) => side * (landing + i * 0.29),
    angleAlong = angle + Math.PI / 2;
  mesh.mark('Site_Canal_Atrium_Water_Stair', 'Bank-supported public stair down to the canal');
  for (let i = 0; i < risers - 1; i++) {
    const [x, , z] = point((edge(i) + edge(i + 1)) / 2, 0.80);
    mesh.box(x, y(i + 1) - 0.10, z, 1.28, 0.10, 0.29, angleAlong, deck);
  }
  for (const offset of [0.18, 1.42]) {
    drawAssemblyMember(mesh, point(edge(0), offset, floor - 0.18), point(edge(risers - 1), offset, dockLevel - 0.18), 0.09, metal);
    drawAssemblyMember(mesh, point(edge(0), offset, floor + 1.05), point(edge(risers - 1), offset, dockLevel + 1.05), 0.06, metal);
    for (const i of [0, Math.floor((risers - 1) / 2), risers - 1]) drawAssemblyMember(mesh,
      point(edge(i), offset, y(i) - 0.05), point(edge(i), offset, y(i) + 1.05), 0.062, metal);
  }
  mesh.mark('Site_Canal_Atrium_Dock', 'Cantilevered landing at the study canal level');
  const near = side * (landing + run), far = near + side * 1.55, [x, , z] = point((near + far) / 2, 0.8);
  mesh.box(x, dockLevel - 0.21, z, 1.58, 0.21, 1.55, angleAlong, deck, true);
  for (const at of [near + side * 0.20, far - side * 0.16])
    drawAssemblyMember(mesh, point(at, -0.18, dockLevel - 0.66), point(at, 1.53, dockLevel - 0.19), 0.14, metal);
  for (const offset of [0.08, 1.5])
    drawAssemblyMember(mesh, point(far, offset, dockLevel), point(far, offset, dockLevel + 1.05), 0.068, metal);
  drawAssemblyMember(mesh, point(far, 0.08, dockLevel + 1.05), point(far, 1.5, dockLevel + 1.05), 0.06, metal);
}

function canalAtriumSectionCut(plan) {
  const canal = plan.canalAtrium;
  if (!canal?.roof && canal?.portal?.stair) {
    const { portal } = canal, { run, side, dockLevel } = portal.stair,
      p = portal.point(0, 0.75), q = portal.point(side, 0.75),
      angle = Math.atan2(q[2]-p[2], q[0]-p[0]), at = siteLine([p[0], p[2]], angle);
    return { kind: 'canal-envelope', title: 'Atrium and canal · Public water access',
      note: canal.mode === 'floor-glass' ? 'Walk-on glass sits at ground floor. The glazed vestibule keeps the water stair within the sealed boundary.' :
        canal.mode === 'seasonal' ? 'The summer section shows the open canal. In winter, glazed panels close this opening at ground floor.' :
          'A guarded landing from the atrium links to a public dock at the study water level.',
      at, angle, from: -5, to: run + 6, crown: plan.floor + 3.25, recede: 2.2,
      labels: [[0, plan.floor, 'Atrium public landing'], [run + 2.0, dockLevel, 'Canal dock'], [run + 1.4, plan.water.level - 0.08, 'Study water level']] };
  }
  if (!canal?.roof) return null;
  const { portal, roof, faces, crossDirection } = plan.canalAtrium,
    points = faces.flat(), p = portal ? portal.point(0, 0) : points.reduce((sum, q) => sum.map((value, i) =>
      value + q[i] / points.length), [0, 0, 0]),
    angle = portal ? Math.atan2(portal.bank.wet[1], portal.bank.wet[0]) : crossDirection,
    at = siteLine([p[0], p[2]], angle),
    spans = plan.water.spans(at, -plan.radius * 2, plan.radius * 2),
    span = spans.find(([a, b]) => a < 0.1 && b > 0.1) ?? spans.sort(([a, b], [c, d]) => (d - c) - (b - a))[0];
  if (!span) return null;
  const [from, to] = span, studySpan = Math.min(to, plan.radius), glazingStation = (Math.max(-plan.radius, from) + studySpan) / 2,
    [x, z] = at(glazingStation);
  return { kind: 'canal-envelope', title: 'Atrium and canal · Sloped glass enclosure',
    note: 'The glazing rises to the next-storey crossing. The channel stays open underneath, with structural bearings on the banks.',
    at, angle, from: Math.max(-plan.radius - 5, from - 6), to: Math.min(plan.radius + 5, to + 6),
    crown: plan.crossingDeck + 1.6, recede: 2.4,
    labels: [[glazingStation, roof([x, 0, z]), 'Sloped insulated glazing'],
      [glazingStation, plan.water.level - 0.18, 'Continuous water channel'],
      ...(portal ? [[0, plan.floor + 1.25, 'Weather-sealed public canal door'], [0.8, plan.floor, 'Guarded water landing']] : [])] };
}
