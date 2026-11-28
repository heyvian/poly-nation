'use strict';

const SITE_WHEEL_RADIUS = 31;
const SITE_ATTRACTION_NAMES = { wheel: 'River wheel', coaster: 'Roller coaster', swing: 'Swing boat', dock: 'Boat dock' };

function siteInsideOutline(point, outline) {
  return outline.reduce((inside, [ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    return ((az > point[1]) !== (bz > point[1]) && point[0] < (bx - ax) * (point[1] - az) / (bz - az) + ax) ? !inside : inside;
  }, false);
}

function siteCoasterFit(outline, terrain, clear) {
  if (outline.length < 3) return null;
  const planar = outline.reduce((best, a) => outline.reduce((axis, b) => {
    const span = Math.hypot(...sub(b, a));
    return span > axis.span ? { angle: Math.atan2(b[1] - a[1], b[0] - a[0]), span } : axis;
  }, best), { span: 0 });
  const c = Math.cos(planar.angle), s = Math.sin(planar.angle),
    u = p => p[0] * c + p[1] * s, v = p => -p[0] * s + p[1] * c,
    left = Math.min(...outline.map(u)), right = Math.max(...outline.map(u)),
    low = Math.min(...outline.map(v)), high = Math.max(...outline.map(v));
  let best = null;
  search: for (const scale of [0.78, 0.68, 0.58, 0.48, 0.38, 0.28]) {
    const long = (right - left) * scale / 2, short = (high - low) * scale / 2;
    if (long < 9 || short < 5) continue;
    for (const dx of [0, -0.12, 0.12, -0.23, 0.23]) for (const dz of [0, -0.12, 0.12, -0.23, 0.23]) {
      const a = (left + right) / 2 + dx * (right - left), b = (low + high) / 2 + dz * (high - low),
        footprint = Array.from({ length: 64 }, (_, i) => {
          const t = TAU * i / 64, x = a + (long + 1.6) * Math.cos(t), z = b + (short + 1.6) * Math.sin(t);
          return [x * c - z * s, x * s + z * c];
        });
      if (!footprint.every(p => siteInsideOutline(p, outline) && clear(p, 0.6))) continue;
      const center = [a * c - b * s, a * s + b * c],
        track = footprint.map((p, i) => {
          const d = (i + 4) % 64, envelope = clamp(Math.min(d - 5, 63 - d) / 13, 0, 1), t = i * TAU / 64,
            x = center[0] + (p[0] - center[0]) * 0.88, z = center[1] + (p[1] - center[1]) * 0.88;
          return [x, 0.0 + envelope * (2.1 + (0.5 + 0.5 * Math.sin(t * 2 - 0.7)) * Math.min(7.5, short * 0.33)), z];
        }),
        base = Math.max(...track.map(([x, , z]) => siteTerrainHeight(terrain, x, z))) + 1.15,
        [x, , z] = track[0], [bx, , bz] = track[2], axis = Math.atan2(bz - z, bx - x),
        boarding = (station, offset) => siteLine([x, z], axis, offset)(station);
      if (![[-7.4, 1.2], [-3.2, 2.85], [3.2, 2.85], [3.2, 0.35], [-3.2, 0.35]]
        .every(([station, offset]) => {
          const p = boarding(station, offset);
          return siteInsideOutline(p, outline) && clear(p, 0.75);
        })) continue;
      best = { track: track.map(([x, y, z]) => [x, base + y, z]), outline };
      break search;
    }
  }
  return best;
}

function siteWaterRideFit(kind, point, terrain, water, surface, registration, clear) {
  const river = kind === 'wheel', proposed = river ? surface?.existing : surface?.proposed;
  if (!proposed?.length) return null;
  const range = river ? 95 : 34, level = surface.level - terrain.datum;
  for (const { origin, angle: normal } of siteBoatBankSamples(proposed, point, range)) {
    const page = westVillageToPage(origin, registration);
    if (!westVillageInside(page) && (!river || westVillageParcelEdge(page) > 6 / westVillageScale(registration))) continue;
    const line = siteLine(origin, normal),
      wet = water.spans(line, -2, river ? 100 : 60).find(([from, to]) => from <= 2.2 && to > (river ? 12 : 3.0));
    if (!wet) continue;
    const [from, to] = wet, tangent = normal + Math.PI / 2,
      at = (along, across = 0) => siteLine(origin, normal, along)(across),
      dry = (p, pad = 0.9) => clear(p, pad) && !water.overlaps(p, pad),
      bank = from - (kind === 'wheel' ? 5.8 : 2.0),
      width = kind === 'wheel' ? 9.5 : kind === 'swing' ? 4.9 : 1.65,
      supports = [-width, width].map(side => at(side, bank));
    if (!supports.every(p => dry(p, kind === 'wheel' ? 2.1 : 0.65))) continue;
    if (river) {
      const center = from + 5.0, base = level + SITE_WHEEL_RADIUS + 0.56;
      if (!clear(at(0, center), 7) || ![-32, -20, 0, 20, 32].every(side =>
        water.overlaps(at(side, center), 0.5) && clear(at(side, center), 1))) continue;
      const piers = supports.concat([-width, width].map(side => at(side, bank - 8)));
      if (!piers.every(p => dry(p, 1.9))) continue;
      return { kind, origin, normal, tangent, center, water: level, y: base,
        at, piers, bank, from, to };
    }
    if (kind === 'swing' && (to - from > 32 || ![-width, width].every(side => dry(at(side, to + 2.1), 0.85)))) continue;
    return { kind, origin, normal, tangent, from, to, bank, water: level, at, supports };
  }
  return null;
}

function planSiteAttractions(options, terrain, surface, registration, project = null) {
  const empty = { swings: [], docks: [] };
  if (!terrain || !surface || !options || !options.wheel && !options.coaster && !options.swings?.length && !options.docks?.length) return empty;
  const water = siteFoundationWater(surface, [0, 0], terrain.size * Math.SQRT1_2),
    convert = p => westVillageToGround(p, registration),
    wing = project?.boatBay?.outline && siteDistrictRegion(project.boatBay.outline),
    clear = (p, padding) => p.every(value => Math.abs(value) < terrain.size / 2 - 2) &&
      (!project?.position || Math.hypot(...sub(p, project.position)) > project.radius + MODULE.depth + 1.4 + padding) &&
      (!wing || !wing.planes.every(plane => drawingDistance([p[0], 0, p[1]], plane) <= padding * Math.hypot(plane.x, plane.z))) &&
      westVillagePumphouseDistance(p, registration) > padding + 1.2,
    waterfront = (kind, p) => siteWaterRideFit(kind, convert(p), terrain, water, surface, registration, clear);
  return {
    wheel: options.wheel && waterfront('wheel', options.wheel),
    coaster: options.coaster && siteCoasterFit(options.coaster.map(convert), terrain,
      (p, padding) => clear(p, padding) && !water.overlaps(p, padding)),
    swings: options.swings?.map(p => waterfront('swing', p)) ?? [],
    docks: options.docks?.map(p => waterfront('dock', p)) ?? []
  };
}

function readSiteWheelOBJ(source) {
  const points = [], faces = [];
  for (const line of source.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/), tag = fields[0];
    if (tag === 'v' && fields.length >= 4) {
      const coordinates = fields.slice(1, 4).map(Number);
      if (!coordinates.every(Number.isFinite)) throw Error('The OBJ contains an invalid vertex.');
      points.push(coordinates);
    } else if (tag === 'f' && fields.length >= 4) {
      const face = fields.slice(1).filter(field => !field.startsWith('#')).map(field => {
        const index = Number(field.split('/')[0]);
        return index < 0 ? points.length + index : index - 1;
      });
      for (let i = 1; i + 1 < face.length; i++) faces.push([face[0], face[i], face[i + 1]]);
    }
    if (points.length > 100000 || faces.length > 45000) throw Error('Choose a simplified OBJ with fewer than 45,000 triangles.');
  }
  if (!points.length || !faces.length || faces.some(face => face.some(i => !points[i])))
    throw Error('Choose an OBJ with valid vertices and faces.');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) for (let axis = 0; axis < 3; axis++) {
    min[axis] = Math.min(min[axis], point[axis]); max[axis] = Math.max(max[axis], point[axis]);
  }
  const axes = [0, 1, 2].sort((a, b) => (max[b] - min[b]) - (max[a] - min[a])),
    up = axes[0] === 2 || axes[1] === 2 ? 2 : 1, width = axes.slice(0, 2).find(axis => axis !== up),
    depth = axes[2], scale = 2 * SITE_WHEEL_RADIUS / Math.max(max[up] - min[up], max[width] - min[width]);
  if (!Number.isFinite(scale)) throw Error('The OBJ has no measurable wheel diameter.');
  return { faces, points: points.map(p => [width, up, depth].map(axis => (p[axis] - (max[axis] + min[axis]) / 2) * scale)) };
}

function siteRideBox(mesh, point, y, width, height, length, bearing, color) {
  mesh.box(point[0], y, point[1], width, height, length, bearing, color, true);
}

function siteBoarding(mesh, a, b, low, high, width, wood, steel) {
  const axis = Math.atan2(b[1] - a[1], b[0] - a[0]), length = Math.hypot(...sub(b, a)), at = siteLine(a, axis),
    bands = Math.max(1, Math.ceil(length / 0.7)), across = (station, side, y) => {
      const [x, z] = siteLine(a, axis, side * width / 2)(station);
      return [x, y, z];
    };
  for (let i = 0; i < bands; i++) {
    const start = i * length / bands, end = (i + 1) * length / bands,
      y = low + i * (high - low) / bands, h = low + (i + 1) * (high - low) / bands;
    mesh.quad(across(start, -1, y), across(start, 1, y), across(end, 1, h), across(end, -1, h), wood);
  }
  for (const side of [-1, 1]) {
    drawAssemblyMember(mesh, across(0, side, low - 0.12), across(length, side, high - 0.12), 0.16, steel);
    if (length > 2.1) {
      drawAssemblyMember(mesh, across(0, side, low + 0.95), across(length, side, high + 0.95), 0.07, steel);
      for (const t of [0.04, 0.50, 0.96]) {
        const p = across(length * t, side, low + (high - low) * t);
        drawAssemblyMember(mesh, p, [p[0], p[1] + 0.95, p[2]], 0.07, steel);
      }
    }
  }
}

function drawSiteSmallBoat(mesh, point, y, angle, length, color, wood, pitch = 0) {
  const c = Math.cos(pitch), s = Math.sin(pitch);
  const at = (u, v, h) => {
    const [x, z] = siteLine(point, angle, v)(u * c - h * s);
    return [x, y + u * s + h * c, z];
  }, half = length / 2, beam = length * 0.135,
    rim = [[-half, 0], [-half * 0.62, -beam], [half * 0.54, -beam], [half, 0], [half * 0.54, beam], [-half * 0.62, beam]];
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i], b = rim[(i + 1) % rim.length];
    mesh.quad(at(a[0], a[1], 0.19), at(b[0], b[1], 0.19), at(b[0] * 0.82, b[1] * 0.56, -0.04), at(a[0] * 0.82, a[1] * 0.56, -0.04), color);
    mesh.tri(at(a[0], a[1], 0.16), at(b[0], b[1], 0.16), at(0, 0, 0.04), wood);
  }
  for (const station of [-0.24, 0.25]) {
    const u = half * station, v = beam * 0.86;
    mesh.quad(at(u - 0.10, -v, 0.22), at(u - 0.10, v, 0.22), at(u + 0.10, v, 0.22), at(u + 0.10, -v, 0.22), wood);
  }
}

function drawSiteAttractions(mesh, plans, terrain, time, moving = false, wheelOBJ = null) {
  const steel = rgb('#54746a'), dark = rgb('#405b57'), wood = rgb('#b89a70'), concrete = rgb('#b9beb3'),
    accent = rgb('#b37661'), cream = rgb('#e2d8c4'), glass = rgb('#8aaeb0'), orange = rgb('#d2a267'),
    at3 = ([x, z], y) => [x, y, z],
    footing = (p, width) => {
      const h = siteTerrainHeight(terrain, ...p);
      siteRideBox(mesh, p, h - 0.24, width, 0.57, width, 0, concrete);
      return [p[0], h + 0.3, p[1]];
    },
    member = (a, b, width = 0.18, paint = steel) => drawAssemblyMember(mesh, a, b, width, paint);
  if (plans.wheel) {
    const p = plans.wheel, rotor = (x, y, depth = 0) => at3(p.at(x, p.center + depth), p.y + y),
      r = SITE_WHEEL_RADIUS, spokes = 22, phase = mod(time, 31), turn = Math.floor(time / 31) + clamp((phase - 5) / 26, 0, 1),
      angle = turn * TAU / spokes;
    if (!moving) {
      mesh.mark('Site_Attraction_River_Wheel_Structure', 'Dry south-bank trussed cantilever and axle');
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1, a = footing(p.piers[i], 3.15), b = footing(p.piers[i + 2], 3.15),
          end = rotor(0, 0, side * 1.85), shoulder = at3(p.at(side * 6.5, p.bank - 2), p.y + 1.45);
        member(a, shoulder, 0.82); member(b, shoulder, 0.65); member(shoulder, end, 0.81);
        for (const t of [0.26, 0.5, 0.74]) {
          const at = (u, q) => a.map((value, j) => value + (shoulder[j] - value) * u + (b[j] - value) * q * (1 - u));
          member(at(t - 0.17, 0), at(t + 0.03, 1), 0.28);
          member(at(t - 0.17, 1), at(t + 0.03, 0), 0.24);
        }
      }
      member(rotor(0, 0, -5), rotor(0, 0, 5), 1.35, dark);
      const bank = p.at(0, p.from - 3.2), deck = p.at(0, p.center - 1.4);
      siteBoarding(mesh, bank, deck, siteTerrainHeight(terrain, ...bank) + 0.08, p.water + 0.57, 3.4, wood, steel);
      siteRideBox(mesh, p.at(0, p.center - 1.32), p.water + 0.31, 2.6, 0.26, 5.5, p.normal, wood);
      siteRideBox(mesh, p.at(0, p.bank - 3.2), siteTerrainHeight(terrain, ...bank), 2.2, 1.9, 2.2, p.normal, accent);
    } else {
      mesh.mark('Site_Attraction_River_Wheel_Rotor', 'Paddle wheel, clutch hub and level gondolas');
      if (wheelOBJ) {
        const c = Math.cos(angle), s = Math.sin(angle);
        for (const face of wheelOBJ.faces) mesh.tri(...face.map(i => {
          const [x, y, z] = wheelOBJ.points[i];
          return rotor(x * c - y * s, x * s + y * c, z);
        }), steel);
      } else for (let i = 0; i < spokes; i++) {
        const a = angle + TAU * i / spokes, b = a + TAU / spokes,
          at = (radius, t, depth) => rotor(radius * Math.cos(t), radius * Math.sin(t), depth);
        for (const side of [-1, 1]) {
          member(at(r, a, side), at(r, b, side), 0.32);
          member(rotor(0, 0, side), at(r, a, side), 0.23);
          member(at(r * 0.57, a, side), at(r, b, side), 0.16);
        }
        mesh.quad(at(r - 0.3, a, -1.6), at(r + 1.9, a + 0.015, -1.6), at(r + 1.9, a + 0.015, 1.6), at(r - 0.3, a, 1.6), orange);
      }
      for (let i = 0; i < spokes; i++) {
        const t = angle + TAU * i / spokes - Math.PI / 2, axle = rotor((r - 0.18) * Math.cos(t), (r - 0.18) * Math.sin(t)),
          [x, y, z] = axle, deck = Math.max(p.water + 0.025, y - 0.86), center = [x, z];
        member(axle, [x, deck + 1.29, z], 0.10, dark);
        siteRideBox(mesh, center, deck, 1.58, 0.26, 1.70, p.tangent, i % 3 ? cream : accent);
        siteRideBox(mesh, center, deck + 0.25, 1.40, 0.93, 1.55, p.tangent, glass);
        siteRideBox(mesh, center, deck + 1.18, 1.48, 0.12, 1.64, p.tangent, steel);
      }
    }
  }
  if (plans.coaster) {
    const { track } = plans.coaster, count = track.length, at = i => track[mod(i, count)];
    if (!moving) {
      mesh.mark('Site_Attraction_Coaster_Track', 'Terrain-fitted continuous twin rail loop and boarding station');
      for (let i = 0; i < count; i++) {
        const a = at(i), b = at(i + 1), direction = Math.atan2(b[2] - a[2], b[0] - a[0]),
          offset = (p, side) => [p[0] - Math.sin(direction) * side, p[1], p[2] + Math.cos(direction) * side];
        for (const side of [-0.37, 0.37]) member(offset(a, side), offset(b, side), 0.10, dark);
        member(offset(a, -0.55), offset(a, 0.55), 0.12, wood);
        if (i % 3 === 0) {
          const left = offset(a, -0.60), right = offset(a, 0.60),
            low = footing([left[0], left[2]], 0.8), high = footing([right[0], right[2]], 0.8);
          member(low, left, 0.19); member(high, right, 0.19); member(low, right, 0.11);
        }
      }
      const [x, y, z] = at(0), b = at(2), angle = Math.atan2(b[2] - z, b[0] - x), platform = siteLine([x, z], angle, 1.55)(0);
      siteRideBox(mesh, platform, y - 0.30, 2.0, 0.28, 6.2, angle, wood);
      siteRideBox(mesh, platform, y + 2.25, 2.45, 0.18, 6.1, angle, accent);
      for (const side of [-2.75, 2.75]) {
        const p = siteLine(platform, angle, 0.82)(side);
        member(at3(p, y - 0.1), at3(p, y + 2.29), 0.15);
      }
      const foot = siteLine(platform, angle, 0.35)(-7.0), threshold = siteLine(platform, angle)(-2.9);
      siteBoarding(mesh, foot, threshold, siteTerrainHeight(terrain, ...foot) + 0.03, y - 0.02, 1.30, wood, steel);
    } else {
      mesh.mark('Site_Attraction_Coaster_Cars', 'Three rolling cars and open seats');
      const cycle = mod(time, 27), station = clamp((cycle - 3) / 24, 0, 1) * count;
      for (let i = 0; i < 3; i++) {
        const t = station - i * 1.24, a = at(Math.floor(t)), b = at(Math.floor(t) + 1),
          w = mod(t, 1), p = a.map((value, axis) => value + w * (b[axis] - value)), heading = Math.atan2(b[2] - a[2], b[0] - a[0]);
        siteRideBox(mesh, [p[0], p[2]], p[1] + 0.10, 0.95, 0.34, 1.28, heading, i % 2 ? accent : orange);
        const back = siteLine([p[0], p[2]], heading)(-0.39);
        siteRideBox(mesh, back, p[1] + 0.36, 0.77, 0.43, 0.18, heading, dark);
      }
    }
  }
  for (const p of plans.swings ?? []) if (p) {
    const middle = (p.from + p.to) / 2, y = Math.max(p.water + 7.8, siteTerrainHeight(terrain, ...p.at(0, p.bank)) + 5.2),
      pivot = side => at3(p.at(0, middle + side * 0.96), y);
    if (!moving) {
      mesh.mark('Site_Attraction_Canal_Swing_Structure', 'Bank-supported X frame and canal loading deck');
      for (const side of [-1, 1]) for (const end of [-4.9, 4.9]) {
        const foot = footing(p.at(end, side < 0 ? p.bank : p.to + 2.1), 1.27), head = pivot(side);
        member(foot, head, 0.36);
        member(foot, [head[0], head[1] - 1.02, head[2]], 0.15);
      }
      member(pivot(-1), pivot(1), 0.37, dark);
      const land = p.at(0, p.bank - 0.9), load = p.at(0, middle - 1.25);
      siteBoarding(mesh, land, load, siteTerrainHeight(terrain, ...land) + 0.06, p.water + 0.64, 1.9, wood, steel);
    } else {
      mesh.mark('Site_Attraction_Canal_Swing_Boat', 'Swing boat and pivot arms');
      const phase = mod(time, 19), a = phase < 4 ? 0 : Math.sin((phase - 4) * TAU / 5) * Math.sin((phase - 4) * Math.PI / 15) * 0.91,
        swingArm = y - p.water - 0.72, center = p.at(swingArm * Math.sin(a), middle),
        base = y - swingArm * Math.cos(a);
      for (const side of [-1, 1]) member(pivot(side), at3(p.at(swingArm * Math.sin(a), middle + side * 0.72), base + 0.12), 0.22);
      drawSiteSmallBoat(mesh, center, base, p.tangent, 6.5, accent, cream, a * 0.73);
    }
  }
  if (!moving) for (const p of plans.docks ?? []) if (p) {
    mesh.mark('Site_Attraction_Canal_Dock', 'Hinged bank gangway, float and low-poly canoes');
    const bank = p.at(0, p.bank - 0.65), float = p.at(0, p.from + Math.min(1.8, (p.to - p.from) * 0.33)), y = p.water + 0.35;
    footing(p.supports[0], 0.62); footing(p.supports[1], 0.62);
    siteBoarding(mesh, bank, float, siteTerrainHeight(terrain, ...bank) + 0.025, y, 1.55, wood, steel);
    siteRideBox(mesh, float, y - 0.27, 1.68, 0.27, 6.1, p.tangent, wood);
    for (const side of [-1, 1]) {
      drawSiteSmallBoat(mesh, p.at(side * 1.7, p.from + Math.min(3.15, (p.to - p.from) * 0.70)), p.water + 0.15,
        p.tangent, side > 0 ? 3.9 : 3.3, side > 0 ? steel : accent, cream);
    }
  }
}
