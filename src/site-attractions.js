'use strict';

const SITE_WHEEL_RADIUS = 31;
const SITE_ATTRACTION_NAMES = { wheel: 'River wheel', coaster: 'Roller coaster', swing: 'Swing boat', dock: 'Boat dock',
  juniper: 'Juniper grove', plaza: 'Public plaza', freight: 'Module transfer berth' };

function siteInsideOutline(point, outline) {
  return outline.reduce((inside, [ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    return ((az > point[1]) !== (bz > point[1]) && point[0] < (bx - ax) * (point[1] - az) / (bz - az) + ax) ? !inside : inside;
  }, false);
}

function siteCoasterInversion(track, outline, clearance, start, end) {
  const a = track[start], b = track[end], dx = b[0] - a[0], dz = b[2] - a[2], run = Math.hypot(dx, dz),
    axis = Math.atan2(dz, dx),
    radius = clamp(run * 0.28, 3.35, 9.4);
  if (run < 12) return null;
  for (const side of [1, -1]) {
    const curve = Array.from({ length: 49 }, (_, i) => {
      const u = i / 48, t = u * TAU, lead = run * u + radius * Math.sin(t),
        drift = side * Math.min(run * 0.27, 8.6) * Math.sin(Math.PI * u) ** 2,
        [x, z] = siteLine([a[0], a[2]], axis, drift)(lead);
      return [x, a[1] + (b[1] - a[1]) * u + radius * (1 - Math.cos(t)), z];
    });
    const legal = curve.every(([x, y, z], i) => {
      const p = [x, z];
      return y >= clearance(p) - 0.01 &&
        [-1.4, 0, 1.4].every(offset => siteInsideOutline(siteLine(p, axis, offset)(0), outline)) &&
        (i < 5 || i > curve.length - 6 || track.every(([tx, ty, tz], j) =>
          j >= start - 1 && j <= end + 1 || Math.hypot(tx - x, tz - z) > 2.74 || Math.abs(ty - y) > 3.0));
    });
    if (legal) return curve.slice(1, -1);
  }
  return null;
}

function distributeCoasterTrack(path, spacing = 1.25) {
  const lengths = [0], closed = [...path, path[0]];
  for (let i = 1; i < closed.length; i++) lengths.push(lengths.at(-1) + Math.hypot(...sub(closed[i], closed[i - 1])));
  const total = lengths.at(-1), count = Math.ceil(total / spacing);
  let segment = 0;
  return Array.from({ length: count }, (_, i) => {
    const distance = total * i / count;
    while (lengths[segment + 1] < distance) segment++;
    return drawingMix(closed[segment], closed[segment + 1], (distance - lengths[segment]) / (lengths[segment + 1] - lengths[segment]));
  });
}

function siteCoasterSupports(track, outline, terrain, clear) {
  const bents = [];
  for (let i = 0; i < track.length; i += 4) {
    const a = track[i], q = track[(i + 1) % track.length], axis = Math.atan2(q[2]-a[2],q[0]-a[0]),
      center = [a[0],a[2]], blocked = track.some((p,j) =>
        Math.min(mod(i-j,track.length),mod(j-i,track.length)) > 5 && a[1] - p[1] > 1.2 &&
        Math.hypot(p[0]-a[0],p[2]-a[2]) < 1.5);
    if (blocked) continue;
    for (const width of [0.85, 1.65, 2.65, 3.5, 4.8, 6.3, 8.6, 10.8]) {
      const feet = [-width, width].map(side => siteLine(center, axis, side)(0));
      if (feet.every(p => siteInsideOutline(p, outline) && clear(p, 0.65))) {
        bents.push({ index: i, feet: feet.map(([x,z]) => [x,siteTerrainHeight(terrain,x,z),z]) });
        break;
      }
    }
  }
  if (bents.length < 4) return null;
  const spans = bents.flatMap(({ index }, i) => {
    const end = bents[(i+1)%bents.length].index, steps = mod(end-index,track.length);
    return steps > 6 ? [{index,end,steps}] : [];
  });
  return spans.some(span => span.steps > 53) ? null : {bents, spans};
}

function siteCoasterFit(outline, terrain, clear, clearance = point => siteTerrainHeight(terrain,...point) + 1.1, supportClear = clear) {
  if (outline.length < 3) return null;
  const adaptive = siteAdaptiveCoaster(outline, terrain, clear, clearance, supportClear);
  if (adaptive) return adaptive;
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
          const t = TAU * i / 64, squircle = value => Math.sign(value) * Math.abs(value) ** 0.64,
            x = a + (long + 1.6) * squircle(Math.cos(t)), z = b + (short + 1.6) * squircle(Math.sin(t));
          return [x * c - z * s, x * s + z * c];
        });
      if (!footprint.every(p => siteInsideOutline(p, outline))) continue;
      const center = [a * c - b * s, a * s + b * c],
        track = footprint.map((p, i) => {
          const d = Math.min(i, 64 - i), envelope = clamp((d - 4) / 11, 0, 1), t = i * TAU / 64,
            x = center[0] + (p[0] - center[0]) * 0.88, z = center[1] + (p[1] - center[1]) * 0.88,
            lift = Math.sin(Math.PI * clamp((i - 5) / 31, 0, 1)) ** 2 * Math.min(13, long * 0.27);
          return [x, lift + envelope * (1.7 + (0.5 + 0.5 * Math.sin(t * 3 - 0.7)) * Math.min(7.5, short * 0.37)), z];
        }),
        base = Math.max(...track.map(([x, , z]) => siteTerrainHeight(terrain, x, z))) + 1.15,
        [x, , z] = track[0], [bx, , bz] = track[2], axis = Math.atan2(bz - z, bx - x),
        boarding = (station, offset) => siteLine([x, z], axis, offset)(station);
      if (![[-7.4, 1.2], [-3.2, 2.85], [3.2, 2.85], [3.2, 0.35], [-3.2, 0.35]]
        .every(([station, offset]) => {
          const p = boarding(station, offset);
          return siteInsideOutline(p, outline) && clear(p, 0.75);
        })) continue;
      const station = boarding(0, 1.55), threshold = boarding(-2.9, 1.55),
        legal = (p, padding) => siteInsideOutline(p, outline) && clear(p, padding),
        approach = [-9.0, -11, -13].flatMap(run => [1.55, 3.8, 5.5, -1.5].map(offset => boarding(run, offset)))
          .map(start => siteRideAccess(terrain, null, start, threshold, base - 0.02, 1.35, legal)).find(Boolean);
      if (!approach) continue;
      const levels = track.map(([x,y,z],i) => Math.max(base + y, clearance([x,z]))),
        edges = track.map((p,i)=>Math.hypot(p[0]-track[(i+63)%64][0],p[2]-track[(i+63)%64][2])),
        saneGrade = 0.62, additions = [];
      for (let i=0;i<128;i++) {
        const j=i%64, prev=(j+63)%64;
        levels[j]=Math.max(levels[j],levels[prev]-edges[j]*saneGrade);
      }
      for (let i=127;i>=0;i--) {
        const j=i%64, next=(j+1)%64;
        levels[j]=Math.max(levels[j],levels[next]-edges[next]*saneGrade);
      }
      if (Math.max(...levels.slice(0,3)) > base + 0.25 || Math.max(...levels.slice(-2)) > base + 0.35) continue;
      const rail = track.map(([x,y,z],i) => [x,levels[i],z]);
      for (const [from, to] of [[12, 23], [36, 47], [25, 33]]) {
        const inversion = siteCoasterInversion(rail, outline, clearance, from, to);
        if (inversion && !additions.some(([a,b]) => from - 3 < b && to + 3 > a)) additions.push([from, to, inversion]);
        if (additions.length >= (long > 27 ? 2 : 1)) break;
      }
      for (const [from, to, points] of additions.sort((a,b) => b[0]-a[0])) rail.splice(from + 1, to - from - 1, ...points);
      const spaced = distributeCoasterTrack(rail), structure = siteCoasterSupports(spaced, outline, terrain, supportClear);
      if (!structure || spaced.some(([x,y,z]) => y < clearance([x,z]) - 0.22)) continue;
      best = { track: spaced, structure, outline, inversions: additions.length, approach, station, stationAngle: axis };
      break search;
    }
  }
  return best;
}

function siteRideAccess(terrain, water, start, finish, high, width, clear = () => true, context = null) {
  const bankCut = Boolean(context);
  const axis = Math.atan2(finish[1] - start[1], finish[0] - start[0]), run = Math.hypot(...sub(finish, start)),
    at = siteLine(start, axis), startLevel = Math.max(...[-0.45, 0, 0.45].map(side =>
      siteTerrainHeight(terrain, ...siteLine(start, axis, side * width)(0)))) + 0.09,
    rise = high - startLevel;
  if (run < 1.4) return null;
  // Keep the first landing level until the gangway clears the bank, then fit the flight.
  let land = 1.05;
  while (!bankCut && water && land < run - 1.35 && ![-0.44, 0, 0.44].every(side =>
    water.overlaps(siteLine(start, axis, side * width)(land)))) land += 0.32;
  const stair = Math.abs(rise) > (run - land) * 0.063,
    n = stair ? Math.ceil(Math.abs(rise) / 0.168) : 1, usable = run - land,
    breaks = Math.floor((n - 1) / 12), flight = Math.min(0.46, (usable - breaks * 1.25) / n);
  if (usable < 0.65 || stair && flight < 0.28) return null;
  const levels = [[0, startLevel], [land, startLevel]];
  if (stair) for (let i = 0; i < n; i++) {
    const offset = Math.floor(i / 12) * 1.25 + land + i * flight, top = startLevel + rise * i / n;
    if (i && i % 12 === 0) levels.push([offset, top]);
    levels.push([offset + flight, top], [offset + flight, startLevel + rise * (i + 1) / n]);
  }
  if (levels.at(-1)[0] < run - 1e-6) levels.push([run, high]);
  const checks = levels.every(([s, h], i) => {
    const a = levels[i - 1] ?? levels[i], count = Math.ceil(Math.abs(s - a[0]) / 0.32);
    return Array.from({length:count + 1}, (_, k) => count ? k / count : 1).every(t => {
      const station = a[0] + (s - a[0]) * t, y = a[1] + (h - a[1]) * t;
      return [-0.46, 0, 0.46].every(side => {
        const p = siteLine(start, axis, side * width)(station);
        const ground = siteTerrainHeight(terrain, ...p);
        if (!clear(p, 0.12)) return false;
        if (!water || !water.overlaps(p)) {
          if (ground > y + (bankCut ? 9.5 : 0.025)) return false;
          if (bankCut && ground - y > 0.22 && context(siteFootprintAt(p,0.68), y, ground + 0.65)) return false;
        }
        return true;
      });
    });
  });
  if (!checks) return null;
  const bottom = levels.at(-1)[0],
    cutStart = bankCut ? levels.slice(1).findIndex(([end, h], i) => {
      const [from, y] = levels[i];
      if (end - from < 1e-5) return false;
      const station = (from + end) / 2;
      return [-0.5, 0, 0.5].some(side => {
        const p = siteLine(start, axis, side * (width + 0.16))(station);
        return !water.overlaps(p) && siteTerrainHeight(terrain, ...p) > (h + y) / 2 + 0.035;
      });
    }) : -1,
    cuts = cutStart >= 0 ? [siteDistrictRegion(siteFootprintAt(at((levels[cutStart][0] + bottom) / 2),
      width + 0.16, bottom - levels[cutStart][0] + 0.025, axis))] : [];
  return { at, width, axis, levels, stair, cuts, terrain: bankCut ? terrain : null, water };
}

function siteWaterRideApproach(terrain, water, geometry, width, elevation, clear, context, network) {
  const { at, from, to, center, bank, kind } = geometry,
    cutBank = kind !== 'wheel',
    fixed = kind === 'wheel' ? center - 3.12 : from + (kind === 'swing' ? 1.10 : 0.81);
  let best = null;
  for (const shore of cutBank ? [bank-1.4, bank-3.4, bank-6.75, bank-11, bank-16, bank-23] : [bank - 0.35, from - 1.25, bank - 1.8, bank - 4.4]) {
    for (const along of [0, -3, 3, -5.5, 5.5, -8, 8, -11, 11, -15, 15, -19, 19]) {
      const start = at(along, shore), finish = at(0, fixed);
      if (water.overlaps(start, 0.68)) continue;
      const approach = siteRideAccess(terrain, water, start, finish, elevation, width, clear, cutBank ? context : null);
      if (!approach) continue;
      if (!cutBank) return { approach, landing: finish };
      const nearest = network.nearest(start, 40), gap = nearest ? Math.max(0, nearest.distance - nearest.width / 2 + 0.2) : 40,
        end = nearest?.distance > 1e-5 ? start.map((x, i) => x + (nearest.point[i] - x) * Math.min(1, gap / nearest.distance)) : start,
        distance = Math.hypot(...sub(end, start)), sample = Math.max(1, Math.ceil(distance / 0.44)),
        linked = distance < 0.25 || distance <= 25 && Array.from({ length: sample + 1 }, (_, i) =>
          start.map((x, axis) => x + (end[axis] - x) * i / sample)).every(p =>
          clear(p, 0.85) && !water.overlaps(p, 0.78) && !context(siteFootprintAt(p, 1.50), 0, Infinity, false)),
        score = approach.levels.at(-1)[0] + Math.abs(along) * 0.22 + (linked ? distance : 32);
      if (linked && distance > 0.25) approach.path = [start, end];
      if (!best || score < best.score) best = { approach, landing: finish, score };
      if (linked && distance < 0.35) return best;
    }
    if (best && best.score < Math.abs(shore - fixed) + 6) break;
  }
  return best;
}

function siteWaterRideFit(kind, point, terrain, water, surface, registration, clear, pierClear, context, network) {
  const river = kind === 'wheel', proposed = river ? surface?.existing : surface?.proposed;
  if (!proposed?.length) return null;
  const range = river ? 95 : 63, level = surface.level - terrain.datum;
  for (const { origin, angle: normal } of siteBoatBankSamples(proposed, point, range)) {
    const page = westVillageToPage(origin, registration);
    if (!westVillageInside(page) && (!river || westVillageParcelEdge(page) > 6 / westVillageScale(registration))) continue;
    const line = siteLine(origin, normal),
      wet = water.spans(line, -2, river ? 100 : 60).find(([from, to]) => from <= 2.2 && to > (river ? 12 : 3.0));
    if (!wet) continue;
    const [from, to] = wet, tangent = normal + Math.PI / 2,
      at = (along, across = 0) => siteLine(origin, normal, along)(across),
      dry = (p, pad = 0.9) => pierClear(p, pad) && !water.overlaps(p, pad),
      bank = from - (kind === 'wheel' ? 5.8 : 2.0),
      width = kind === 'wheel' ? 9.5 : kind === 'swing' ? 4.9 : 1.65,
      supports = [-width, width].map(side => at(side, bank));
    if (river) {
      const center = from + 5.0, base = level + SITE_WHEEL_RADIUS + 0.56;
      if (!clear(at(0, center), 7) || ![-32, -20, 0, 20, 32].every(side =>
        water.overlaps(at(side, center), 0.5) && clear(at(side, center), 1))) continue;
      if (Array.from({length:21}, (_,i) => -30 + i*3).some(side =>
        context.highest(siteFootprintAt(at(side,center), 5.2, 3.4, tangent)) >
          base - Math.sqrt(SITE_WHEEL_RADIUS**2-side**2) - 2.2)) continue;
      const piers = [];
      for (const back of [0, 6]) for (const side of [-1, 1]) {
        const foot = [0, 2, 4, 6, -2, -4, 8, 10, 12].flatMap(along =>
          [0, -2, -4, -7, -10, -14, -20, -26, 1.65, 2.8].map(setback => at(side * (width + along), bank - back + setback)))
          .find(candidate => dry(candidate, 1.67) && piers.every(p => Math.hypot(...sub(p, candidate)) > 4.3));
        if (foot) piers.push(foot);
      }
      if (piers.length !== 4) continue;
      const position = { kind, origin, normal, tangent, center, water: level, y: base, at, piers, bank, from, to },
        access = siteWaterRideApproach(terrain, water, position, 3.25, level + 0.47, clear, context, network);
      if (access) return { ...position, ...access };
      continue;
    }
    if (!supports.every(p => dry(p, 0.65))) continue;
    if (kind === 'swing' && (to - from > 32 || ![-width, width].every(side => dry(at(side, to + 2.1), 0.85)))) continue;
    if (kind === 'dock' && (to-from < 4.25 || ![-3.6,0,3.6].every(station => water.overlaps(at(station,from+2.05))))) continue;
    const center = at(0, kind === 'dock' ? from + 1.05 : (from+to)/2);
    if (context(siteFootprintAt(center, Math.min(to-from, 5.2), kind === 'swing' ? 13.3 : 6.5, tangent),
      level - 0.2, level + (kind === 'swing' ? 13 : 2.4), false)) continue;
    const position = { kind, origin, normal, tangent, from, to, bank, water: level, at, supports },
      access = siteWaterRideApproach(terrain, water, position, kind === 'swing' ? 1.95 : 1.62,
        level + (kind === 'swing' ? 0.64 : 0.35), clear, context, network);
    if (access) return { ...position, ...access };
  }
  return null;
}

function planSiteAttractions(options, terrain, surface, registration, project = null) {
  const empty = { swings: [], docks: [], coasters: [], plazas: [] };
  if (!terrain || !surface || !options) return empty;
  const outlines = options.coasters ?? (options.coaster ? [options.coaster] : []);
  if (!options.wheel && !outlines.length && !options.swings?.length && !options.docks?.length && !options.plazas?.length) return empty;
  const water = siteFoundationWater(surface, [0, 0], terrain.size * Math.SQRT1_2),
    waterLevel = surface.level - terrain.datum,
    convert = p => westVillageToGround(p, registration),
    wing = project?.boatBay?.outline && siteDistrictRegion(project.boatBay.outline),
    context = siteDistrictObstacles(registration, terrain, surface),
    network = siteDistrictVectors(registration, WEST_VILLAGE_CIRCULATION),
    stationRegions = siteDistrictIndex(project?.gantryBoarding?.protection ?? []),
    clear = (p, padding) => p.every(value => Math.abs(value) < terrain.size / 2 - 2) &&
      (!project?.position || Math.hypot(...sub(p, project.position)) > project.radius + MODULE.depth + 1.4 + padding) &&
      (!wing || !wing.planes.every(plane => drawingDistance([p[0], 0, p[1]], plane) <= padding * Math.hypot(plane.x, plane.z))) &&
      westVillagePumphouseDistance(p, registration) > padding + 1.2,
    rideZones = [], tracks = [],
    avoidsRides = (p, pad) => rideZones.every(({ point, radius }) => Math.hypot(...sub(point,p)) > radius + pad),
    pierClear = (p, padding) => {
      if (!clear(p, padding) || !avoidsRides(p, padding)) return false;
      const foot = siteFootprintAt(p, 2 * padding + 0.45), region = siteDistrictRegion(foot);
      return !context(foot) && !stationRegions(region).some(({ planes }) => trimDrawingFace(foot.map(([x,z]) => [x,0,z]), planes).length >= 3) &&
        (!project?.runway || Math.abs(Math.hypot(...sub(p,project.position))-project.crane.tower) > project.crane.groundGauge / 2 + padding + 1.0);
    },
    waterfront = (kind, p) => {
      const ride = siteWaterRideFit(kind, convert(p), terrain, water, surface, registration,
        (p,pad) => clear(p,pad) && avoidsRides(p,pad), pierClear, context, network);
      if (ride) {
        const center = ride.center ?? (ride.from + ride.to) / 2;
        rideZones.push({point:ride.at(0,center), radius:kind === 'wheel' ? 31 : kind === 'swing' ? 8.5 : 4,
          top:kind === 'wheel' ? ride.y + SITE_WHEEL_RADIUS + 2 : ride.water + (kind === 'swing' ? 13 : 2.2)});
      }
      return ride;
    },
    wheel = options.wheel && waterfront('wheel', options.wheel),
    swings = options.swings?.map(p => waterfront('swing', p)) ?? [],
    docks = options.docks?.map(p => waterfront('dock', p)) ?? [],
    levels = new Map(),
    clearance = p => {
      const key = p.map(value => Math.round(value * 2)).join('/');
      if (levels.has(key)) return levels.get(key);
      const grade = siteTerrainHeight(terrain, ...p), wet = water.overlaps(p,0.9), fit = siteFootprintAt(p, 2.3),
        r = project ? Math.hypot(...sub(p,project.position)) : Infinity,
        crane = project?.crane, floor = project?.foundation ?? 0;
      // Include the deepest transfer truss below the running rails in the crossing envelope.
      let top = Math.max(grade + 1.07, wet ? waterLevel + 6.08 : -Infinity, context.highest(fit) + 2.62);
      if (project && r <= project.radius + MODULE.depth + 1.2) top = Math.max(top, floor + project.roofLevel + 5.6);
      if (project?.mastRadius && r < project.mastRadius + 6.5) top = Math.max(top, floor + project.rideHeight + 4);
      if (crane && r < crane.extent + 1.0 && r > crane.roofInner - 1.9) top = Math.max(top, floor + crane.head + crane.depth + 2.7);
      for (const ride of rideZones) if (Math.hypot(...sub(p,ride.point)) <= ride.radius + 1.5) top = Math.max(top, ride.top + 2.62);
      for (const query of tracks) for (const part of query({ minX: p[0] - 2, maxX: p[0] + 2, minZ: p[1] - 2, maxZ: p[1] + 2 }))
        if (Math.hypot(p[0] - part.x, p[1] - part.z) < 3.8) top = Math.max(top, part.y + 3.75);
      levels.set(key, top);
      return top;
    },
    dry = (p,padding) => pierClear(p,padding) && !water.overlaps(p,padding),
    coasters = outlines.map(outline => {
      levels.clear();
      const fit = siteCoasterFit(outline.map(convert), terrain, dry, clearance, (p, padding) => dry(p, padding) &&
        !tracks.some(query => query({ minX:p[0]-2.2, maxX:p[0]+2.2, minZ:p[1]-2.2, maxZ:p[1]+2.2 }).some(part =>
          Math.hypot(part.x - p[0], part.z - p[1]) < padding + 1.75)));
      if (fit) tracks.push(siteDistrictIndex(fit.track.map(([x,y,z]) => ({
        x,y,z,minX:x-0.9,maxX:x+0.9,minZ:z-0.9,maxZ:z+0.9
      })), 11));
      return fit;
    }),
    rideLand = siteDistrictIndex([
      ...[...docks, ...swings, wheel].flatMap(ride => ride?.approach.cuts ?? []),
      ...coasters.filter(Boolean).flatMap(({ structure }) => structure.bents.flatMap(({ feet }) =>
        feet.map(([x,,z]) => siteDistrictRegion(siteFootprintAt([x,z], 2.0)))))
    ]),
    plazas = sitePlacedPlazas(options.plazas, project, project?.terrain ?? terrain, registration, network, (foot, ...height) =>
      context(foot, ...height) || rideLand(siteDistrictRegion(foot)).some(({ planes }) =>
        trimDrawingFace(foot.map(([x,z]) => [x,0,z]), planes).length >= 3));
  return { wheel, swings, docks, coaster: coasters.find(Boolean) ?? null, coasters, plazas };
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
  const depthScale = Math.min(scale, 3.2 / Math.max(0.001, max[depth] - min[depth]));
  return { faces, points: points.map(p => [width, up, depth]
    .map(axis => (p[axis] - (max[axis] + min[axis]) / 2) * (axis === depth ? depthScale : scale))) };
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

function drawSiteRideAccess(mesh, access, wood, steel, winter = false) {
  if (!access) return;
  const { at, width, axis, levels, stair, terrain, water } = access,
    edge = ([station, y], side, raise = 0) => {
      const [x,z] = at(station);
      return [x - Math.sin(axis) * side * width / 2, y + raise, z + Math.cos(axis) * side * width / 2];
    };
  mesh.mark(terrain ? 'Site_Attraction_Cut_Bank_Stairs' : stair ? 'Site_Attraction_Fitted_Stairs' : 'Site_Attraction_Fitted_Gangway',
    terrain ? 'Recessed access following the bank cut' : 'Site-fitted access and guardrails');
  for (let i = 1; i < levels.length; i++) {
    const previous = levels[i - 1], next = levels[i];
    mesh.quad(edge(previous, -1), edge(previous, 1), edge(next, 1), edge(next, -1), wood);
    if (next[0] - previous[0] < 1e-5) continue;
    for (const side of [-1, 1]) {
      drawAssemblyMember(mesh, edge(previous, side, -0.12), edge(next, side, -0.12), 0.13, steel);
      if (i === 1 || i === levels.length - 1 || i % 4 === 0) drawAssemblyMember(mesh,
        edge(previous, side), edge(previous, side, 1.04), 0.061, steel);
    }
  }
  if (access.path && terrain) {
    const [from, to] = access.path, axis = Math.atan2(to[1] - from[1], to[0] - from[0]),
      length = Math.hypot(...sub(to, from)), count = Math.ceil(length / 0.75), concrete = sitePavingColor(winter),
      bankPath = (s, side) => {
        const [x, z] = siteLine(from, axis, side * width / 2)(s),
          y = siteTerrainHeight(terrain, x, z) + SITE_PATH_SURFACE,
          merge = clamp(s / 1.35, 0, 1);
        return [x, (1 - merge) * levels[0][1] + merge * y, z];
      };
    mesh.mark('Site_Attraction_Bank_Path', 'Concrete footpath from the district walk to the stair landing');
    for (let i = 1; i <= count; i++) {
      const a = length * (i - 1) / count, b = length * i / count;
      mesh.quad(bankPath(a, -1), bankPath(b, -1), bankPath(b, 1), bankPath(a, 1), concrete);
    }
  }
  if (terrain && access.cuts.length) {
    const wall = rgb('#adab96'), cap = rgb('#777f70');
    mesh.mark('Site_Attraction_Bank_Retaining_Walls', 'Stone cheek walls from tread to local grade');
    for (let i = 1; i < levels.length; i++) for (const side of [-1,1]) {
      const a = levels[i-1], b = levels[i];
      if (b[0] - a[0] < 1e-6) continue;
      const atEdge = station => edge(station, side * (1 + 0.16 / width)),
        p = atEdge(a), q = atEdge(b), top = ([x,y,z]) => [x,
          water.overlaps([x,z]) ? y : Math.max(y, siteTerrainHeight(terrain,x,z)), z],
        upperA = top(p), upperB = top(q);
      if (Math.max(upperA[1]-p[1],upperB[1]-q[1]) < 0.015) continue;
      mesh.quad(p,q,upperB,upperA,wall);
      mesh.quad(upperA,upperB,q,p,wall);
      drawAssemblyMember(mesh, upperA, upperB, 0.11, cap);
      mesh.quad(edge(a,side),edge(b,side),q,p,wall);
    }
  }
  for (const side of [-1, 1]) {
    const hand = levels.filter((_, i) => i === 0 || i === levels.length - 1 || i % 4 === 0);
    for (let i = 1; i < hand.length; i++)
      drawAssemblyMember(mesh, edge(hand[i - 1], side, 1.04), edge(hand[i], side, 1.04), 0.066, steel);
  }
}

function drawSiteSmallBoat(mesh, point, y, angle, length, color, wood, pitch = 0, kind = 'canoe') {
  const c = Math.cos(pitch), s = Math.sin(pitch);
  const at = (u, v, h) => {
    const [x, z] = siteLine(point, angle, v)(u * c - h * s);
    return [x, y + u * s + h * c, z];
  }, half = length / 2, beam = length * (kind === 'rowboat' ? 0.17 : kind === 'kayak' ? 0.073 : 0.11),
    stern = kind === 'rowboat' ? beam * 0.62 : 0,
    rim = [[-half, -stern], [-half * 0.62, -beam], [half * 0.54, -beam], [half, 0],
      [half * 0.54, beam], [-half * 0.62, beam], [-half, stern]];
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i], b = rim[(i + 1) % rim.length];
    mesh.quad(at(a[0], a[1], 0.19), at(b[0], b[1], 0.19), at(b[0] * 0.82, b[1] * 0.56, -0.04), at(a[0] * 0.82, a[1] * 0.56, -0.04), color);
    mesh.tri(at(a[0], a[1], 0.15), at(b[0], b[1], 0.15), at(0, 0, kind === 'kayak' ? 0.18 : 0.02), kind === 'kayak' ? color : wood);
    mesh.line(at(a[0],a[1],0.2),at(b[0],b[1],0.2),wood);
  }
  if (kind === 'kayak') {
    const ink = rgb('#424e4d'), point = (i, scale = 1) => at(0.44 * scale * Math.cos(i * TAU / 10), beam * 0.68 * scale * Math.sin(i * TAU / 10), 0.22);
    for (let i = 0; i < 10; i++) mesh.tri(at(0,0,0.222),point(i+1),point(i),ink);
    drawAssemblyMember(mesh, at(0.35,-0.76,0.26), at(0.67,0.75,0.26), 0.029, wood);
    return;
  }
  for (const station of [-0.24, 0.25]) {
    const u = half * station, v = beam * 0.86;
    mesh.quad(at(u - 0.10, -v, 0.22), at(u - 0.10, v, 0.22), at(u + 0.10, v, 0.22), at(u + 0.10, -v, 0.22), wood);
  }
  if (kind === 'rowboat') for (const side of [-1, 1]) {
    drawAssemblyMember(mesh, at(0.43,side*0.18,0.29), at(-0.33,side*(beam+0.34),0.20), 0.036, wood);
    mesh.quad(at(-0.29,side*(beam+0.3),0.208),at(-0.42,side*(beam+0.27),0.208),
      at(-0.69,side*(beam+0.52),0.194),at(-0.52,side*(beam+0.56),0.194),wood);
  }
}

function drawOceanMotionBoat(mesh, point, height, axis, pitch, shell, steel, wood) {
  const c = Math.cos(pitch), s = Math.sin(pitch),
    at = (u,v,h) => {
      const [x,z] = siteLine(point, axis, v)(u*c-h*s);
      return [x, height + u*s+h*c,z];
    },
    profile = [[-4.1,0.21,1.16],[-3.15,0.93,0.89],[-1.95,1.08,0.69],
      [0,1.13,0.62],[1.85,1.02,0.68],[3.10,0.78,0.93],[4.45,0.025,1.38]];
  for (let i = 1; i < profile.length; i++) {
    const [a, wa, ha] = profile[i-1], [b, wb, hb] = profile[i];
    for (const side of [-1,1]) {
      mesh.quad(at(a,side*wa,ha),at(b,side*wb,hb),at(b,side*wb*0.55,0.12),at(a,side*wa*0.55,0.12),shell);
      drawAssemblyMember(mesh, at(a,side*wa,ha),at(b,side*wb,hb),0.11,wood);
    }
    mesh.quad(at(a,-wa*0.87,0.42),at(b,-wb*0.87,0.42),at(b,wb*0.87,0.42),at(a,wa*0.87,0.42),wood);
  }
  for (const u of [-2.9,-1.9,-0.92,0.09,1.05,2.03,2.94]) {
    const facing = u < 0 ? 1 : -1;
    mesh.quad(at(u-0.27,-0.88,0.77),at(u+0.24,-0.88,0.77),at(u+0.24,0.88,0.77),at(u-0.27,0.88,0.77),wood);
    for (const side of [-1,1]) {
      drawAssemblyMember(mesh,at(u-0.23*facing,side*0.82,0.48),at(u-0.23*facing,side*0.82,1.31),0.085,steel);
      drawAssemblyMember(mesh,at(u-0.23*facing,side*0.82,1.11),at(u+0.25*facing,side*0.84,1.11),0.062,steel);
    }
    mesh.quad(at(u-0.23*facing,-0.83,0.77),at(u-0.23*facing,0.83,0.77),
      at(u-0.23*facing,0.83,1.27),at(u-0.23*facing,-0.83,1.27),shell);
  }
  for (const end of [-1,1]) {
    const length = end > 0 ? 4.22 : 3.94;
    drawAssemblyMember(mesh,at(end*length,0,0.64),at(end*length,0,1.48),0.12,steel);
    drawAssemblyMember(mesh,at(end*length,0,1.48),at(end*(length-0.53),0,1.78),0.13,wood);
  }
}

function drawSiteAttractions(mesh, plans, terrain, time, moving = false, wheelOBJ = null, winter = false) {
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
      const bank = p.at(0, p.from - 3.2);
      drawSiteRideAccess(mesh, p.approach, wood, steel, winter);
      mesh.mark('Site_Attraction_River_Wheel_Boarding', 'Fixed side boarding landing outside the paddle sweep');
      siteRideBox(mesh, p.at(0, p.center - 2.53), p.water + 0.25, 2.6, 0.22, 1.26, p.normal, wood);
      for (const side of [-1, 1]) {
        const a = p.at(side * 1.21, p.center - 3.15), b = p.at(side * 1.21, p.center - 1.91);
        member(at3(a, p.water + 1.51), at3(b, p.water + 1.51), 0.071);
        member(at3(a, p.water + 0.46), at3(a, p.water + 1.51), 0.071);
        member(at3(b, p.water + 0.46), at3(b, p.water + 1.51), 0.071);
      }
      if (winter) drawSiteWheelIceProtection(mesh, p, terrain);
      mesh.mark('Site_Attraction_River_Wheel_Control');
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
        const t = angle + TAU * i / spokes - Math.PI / 2, axle = rotor((r - 1.7) * Math.cos(t), (r - 1.7) * Math.sin(t)),
          [x, y, z] = axle, deck = Math.max(p.water + 0.022, y - 2.25), center = [x, z],
          body = i % 3 === 0 ? accent : i % 3 === 1 ? cream : orange;
        member(axle, [x, deck + 2.59, z], 0.16, dark);
        const portal = p.normal + Math.PI - Math.PI / 9;
        const point = (row, i) => {
          const t = portal + i * TAU / 9, [height, radius] = row;
          return [x + radius * Math.cos(t), deck + height, z + radius * Math.sin(t)];
        }, rings = [[0,0.18],[0.27,0.93],[0.78,1.34],[1.43,1.43],[2.12,1.21],[2.59,0.49],[2.68,0.04]];
        for (let band = 0; band < rings.length - 1; band++) for (let j = 0; j < 9; j++) {
          const low = rings[band], high = rings[band + 1],
            corners = [point(low, j + 1), point(low, j), point(high, j), point(high, j + 1)];
          const door = j === 0 && band >= 1 && band <= 3;
          mesh.quad(...corners, door ? rgb('#729296') : band >= 2 && band <= 3 ? glass : body);
          if (door || band >= 2 && band <= 3) {
            mesh.line(corners[1], corners[2], steel);
            mesh.line(corners[2], corners[3], steel);
          }
        }
        siteRideBox(mesh, center, deck + 0.328, 1.7, 0.12, 1.95, p.tangent, wood);
        siteRideBox(mesh, center, deck + 2.12, 0.10, 0.035, 0.16, p.tangent, [1.16, 0.79, 0.53]);
        siteRideBox(mesh, center, deck + 2.156, 0.22, 0.095, 0.26, p.tangent, dark);
      }
      // Geometry stays constant during animation so the dynamic buffer can update in place.
      const deployed = !wheelOBJ && phase < 5, reach = deployed ? Math.min(0.94, phase * 2.75, (5 - phase) * 2.75) : 0;
      mesh.mark('Site_Attraction_River_Wheel_Boarding_Step', 'Retractable threshold synchronized to the stopped gondola');
      siteRideBox(mesh, p.at(0, p.center - 2.29 + reach), p.water + 0.335, 1.02, 0.127, 0.78, p.normal, dark);
    }
  }
  for (const coaster of (plans.coasters ?? [plans.coaster]).filter(Boolean)) {
    const { track, structure, approach, station: platform, stationAngle: stationAxis } = coaster,
      count = track.length, at = i => track[mod(i, count)],
      directions = track.map((p, i) => unit(sub(at(i+1), at(i-1)))), axes = [],
      across = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
    let previousSide;
    for (const [i, direction] of directions.entries()) {
      let side = unit([direction[2], 0, -direction[0]]);
      if (previousSide && dot(previousSide, side) < 0) side = side.map(x => -x);
      previousSide = side;
      const a = sub(at(i), at(i - 2)), b = sub(at(i + 2), at(i)),
        turn = Math.atan2(a[0] * b[2] - a[2] * b[0], a[0] * b[0] + a[2] * b[2]),
        bank = clamp(turn * 1.13, -0.49, 0.49) * clamp((Math.min(i, count - i) - 4) / 7, 0, 1) * (1 - direction[1] ** 2),
        up = unit(across(direction, side));
      axes.push(side.map((value, axis) => value * Math.cos(bank) + up[axis] * Math.sin(bank)));
    }
    const offset = (p, i, side) => p.map((value, axis) => value + axes[mod(i, count)][axis] * side);
    if (!moving) {
      mesh.mark('Site_Attraction_Coaster_Track', 'Terrain-fitted continuous twin rail loop and boarding station');
      for (let i = 0; i < count; i++) {
        const a = at(i), b = at(i + 1);
        for (const side of [-0.41, 0.41]) member(offset(a, i, side), offset(b, i + 1, side), 0.12, accent);
        member(sub(a,[0,0.24,0]), sub(b,[0,0.24,0]), 0.23, dark);
        member(offset(a, i, -0.55), offset(a, i, 0.55), 0.12, wood);
      }
      mesh.mark('Site_Attraction_Coaster_Bents', 'Footings placed outside water and public paths');
      for (const { index, feet } of structure.bents) {
        const a = at(index), left = offset(a, index, -0.78), right = offset(a, index, 0.78),
          low = footing([feet[0][0], feet[0][2]], 0.92), high = footing([feet[1][0], feet[1][2]], 0.92);
        for (const [foot, top] of [[low,left],[high,right]]) {
          const shoulder = [foot[0], Math.max(foot[1], Math.min(foot[1] + 2.75, top[1] - 0.2)), foot[2]];
          if (shoulder[1] > foot[1] + 0.01) member(foot, shoulder, 0.24);
          member(shoulder, top, 0.22);
        }
        member(left, right, 0.14);
      }
      mesh.mark('Site_Attraction_Coaster_Transfer_Trusses', 'Clear spans with bearings outside paths and water');
      for (const { index, steps } of structure.spans) {
        for (let j = 0; j < steps; j += 3) {
          const from = index + j, to = index + Math.min(j + 3, steps), depth = clamp(steps * 0.045, 0.63, 2.4),
            a = sub(at(from),[0,depth,0]), b = sub(at(to),[0,depth,0]);
          member(a,b,0.19);
          member(a,at(to),0.14);
          member(at(from), at(to), 0.14);
        }
      }
      const [, y] = at(0);
      mesh.mark('Site_Attraction_Coaster_Station', 'Boarding platform, canopy and grade-fitted approach');
      siteRideBox(mesh, platform, y - 0.30, 2.0, 0.28, 6.2, stationAxis, wood);
      siteRideBox(mesh, platform, y + 2.25, 2.45, 0.18, 6.1, stationAxis, accent);
      for (const side of [-2.75, 2.75]) {
        const p = siteLine(platform, stationAxis, 0.82)(side);
        member(at3(p, y - 0.1), at3(p, y + 2.29), 0.15);
      }
      drawSiteRideAccess(mesh, approach, wood, steel, winter);
    } else {
      mesh.mark('Site_Attraction_Coaster_Cars', 'Three rolling cars and open seats');
      const seconds = clamp(count * 1.25 / 10.8, 24, 115), cycle = mod(time, seconds + 4),
        station = clamp((cycle - 4) / seconds, 0, 1) * count;
      for (let i = 0; i < 3; i++) {
        const t = station - i * 1.65, base = Math.floor(t), k = mod(base,count), next = mod(k+1,count),
          w = mod(t, 1), p = drawingMix(at(base), at(base+1), w),
          forward = unit(drawingMix(directions[k],directions[next],w)),
          side = unit(drawingMix(axes[k],axes[next],w)), up = unit(across(forward,side)),
          atSeat = (u,v,h) => p.map((value,j) => value + u * forward[j] + v * side[j] + h * up[j]);
        for (const offset of [-0.55, 0.55]) {
          mesh.quad(atSeat(offset,-0.54,0.12), atSeat(offset,0.54,0.12), atSeat(offset,0.54,0.47), atSeat(offset,-0.54,0.47), i % 2 ? accent : orange);
          member(atSeat(offset,-0.42,0.47), atSeat(offset,0.42,0.47), 0.13, dark);
        }
        for (const side of [-0.54,0.54]) mesh.quad(atSeat(-0.55,side,0.12),atSeat(0.55,side,0.12),atSeat(0.55,side,0.47),atSeat(-0.55,side,0.47),i % 2 ? accent : orange);
        mesh.quad(atSeat(-0.55,-0.54,0.23),atSeat(0.55,-0.54,0.23),atSeat(0.55,0.54,0.23),atSeat(-0.55,0.54,0.23),wood);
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
      drawSiteRideAccess(mesh, p.approach, wood, steel, winter);
      const end = p.at(0, middle - 1.30), reach = Math.hypot(...sub(end,p.landing));
      if (reach > 0.35) siteBoarding(mesh, p.landing, end, p.water + 0.64, p.water + 0.64, 1.70, wood, steel);
      siteRideBox(mesh, end, p.water + 0.45, 1.55, 0.19, 7.3, p.tangent, wood);
      const control = p.at(3.3,p.bank-0.8);
      mesh.mark('Site_Attraction_Swing_Boat_Shielded_Lights', 'Low boarding markers recessed behind their hoods');
      for (const s of [-3.1, 3.1]) {
        const marker = siteLine(end, p.tangent, 0.58)(s);
        siteRideBox(mesh, marker, p.water + 0.67, 0.11, 0.046, 0.17, p.tangent, [1.16, 0.73, 0.41]);
        siteRideBox(mesh, marker, p.water + 0.715, 0.23, 0.085, 0.28, p.tangent, dark);
      }
      mesh.mark('Site_Attraction_Swing_Boat_Control');
      siteRideBox(mesh, control, siteTerrainHeight(terrain,...control), 1.75, 2.25, 1.8, p.tangent, steel);
    } else {
      mesh.mark('Site_Attraction_Canal_Swing_Boat', 'Swing boat and pivot arms');
      const phase = mod(time, 19), a = phase < 4 ? 0 : Math.sin((phase - 4) * TAU / 5) * Math.sin((phase - 4) * Math.PI / 15) * 0.91,
        swingArm = y - p.water - 0.72, center = p.at(swingArm * Math.sin(a), middle),
        base = y - swingArm * Math.cos(a);
      for (const side of [-1, 1]) member(pivot(side), at3(p.at(swingArm * Math.sin(a), middle + side * 0.72), base + 0.12), 0.22);
      drawOceanMotionBoat(mesh, center, base, p.tangent, a * 0.86, accent, steel, cream);
    }
  }
  if (!moving) for (const p of plans.docks ?? []) if (p) {
    mesh.mark('Site_Attraction_Canal_Dock', 'Hinged bank gangway, float and low-poly canoes');
    const float = p.landing, y = p.water + 0.35;
    footing(p.supports[0], 0.62); footing(p.supports[1], 0.62);
    drawSiteRideAccess(mesh, p.approach, wood, steel, winter);
    siteRideBox(mesh, float, y - 0.27, 1.68, 0.27, 6.1, p.tangent, wood);
    for (const [i, kind] of ['rowboat','canoe','kayak'].entries()) {
      const along = (i-1)*3.12, across = p.from + 2.24,
        boat = winter ? p.at(along*1.3,p.bank-1.55) : p.at(along,across + (i===1 ? 0.52 : 0));
      drawSiteSmallBoat(mesh, boat, winter ? siteTerrainHeight(terrain, ...boat) + 0.22 : p.water + 0.15,
        p.tangent, i === 0 ? 2.9 : i === 1 ? 3.8 : 2.9, [steel,accent,orange][i], cream, 0, kind);
    }
  }
}
