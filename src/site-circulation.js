'use strict';

// Plan coordinates and widths are in PDF points. Use the same geographic fit as the water.
const siteDistrictVectorCache = new WeakMap();
const siteDistrictObstacleCache = new WeakMap();
const SITE_PATH_SURFACE = 0.085;
const sitePavingColor = (winter = false) => rgb(winter ? '#c4c6c0' : '#b6b8ac');

// A warm mineral tone and mild weathering let the cast concrete sit alongside grass and snow.
function sitePavingTone(points, color) {
  const x = points.reduce((sum, p) => sum + p[0], 0) / points.length,
    z = points.reduce((sum, p) => sum + p[2], 0) / points.length,
    weathering = 0.009 * Math.sin(x * 0.33 + z * 0.23) * Math.cos(z * 0.39 - x * 0.12) +
      0.005 * Math.sin(x * 0.91 - z * 1.36);
  return color.map(channel => channel + weathering);
}

// Set small aggregate flecks on the draped surface. A world grid keeps the finish stable when a view clips the path.
function drawSitePavingGrain(mesh, polygon, color, placed = null) {
  const step = 0.76, [a] = polygon;
  for (let i = 1; i + 1 < polygon.length; i++) {
    const [b, c] = [polygon[i], polygon[i + 1]],
      bx = b[0] - a[0], bz = b[2] - a[2], cx = c[0] - a[0], cz = c[2] - a[2],
      area = bx * cz - bz * cx;
    if (area >= -1e-7) continue;
    const bounds = axis => [Math.floor(Math.min(a[axis], b[axis], c[axis]) / step),
      Math.floor(Math.max(a[axis], b[axis], c[axis]) / step)],
      [left, right] = bounds(0), [near, far] = bounds(2);
    for (let u = left; u <= right; u++) for (let v = near; v <= far; v++) {
      const seed = Math.imul(u, 0x1b873593) ^ Math.imul(v, 0x27d4eb2d), roll = random(seed),
        x = (u + 0.13 + roll() * 0.74) * step, z = (v + 0.13 + roll() * 0.74) * step,
        size = 0.022 + 0.028 * roll(), angle = TAU * roll(),
        shade = roll() < 0.62 ? -0.037 : 0.034, vertices = [];
      // Stay within the triangle so spots end cleanly at joins, landings and the edge of a canal.
      for (let corner = 0; corner < 3; corner++) {
        const theta = angle - TAU * corner / 3, px = x + size * Math.cos(theta), pz = z + size * Math.sin(theta),
          s = ((px - a[0]) * cz - (pz - a[2]) * cx) / area,
          t = (bx * (pz - a[2]) - bz * (px - a[0])) / area;
        if (s < 0 || t < 0 || s + t > 1) break;
        vertices.push([px, a[1] + s * (b[1] - a[1]) + t * (c[1] - a[1]) + 0.006, pz]);
      }
      if (vertices.length !== 3) continue;
      if (placed) {
        // A pad or bridge approach can share the same paving surface as a through route.
        const key = [u, v, ...vertices.map(point => Math.round(point[1] * 1e5))].join('/');
        if (placed.has(key)) continue;
        placed.add(key);
      }
      mesh.tri(...vertices, color.map(channel => channel + shade));
    }
  }
}

function sitePavingJointFootprint(route, station, left, right, halfDepth) {
  return [[-halfDepth, left], [-halfDepth, right], [halfDepth, right], [halfDepth, left]].map(([along, across]) => {
    const [x, z] = route.at(station + along, across);
    return [x, 0, z];
  });
}
function siteDistrictVectors(registration, source) {
  const cached = siteDistrictVectorCache.get(registration);
  if (cached?.source === source) return cached.geometry;
  const project = (point) => westVillageToGround(point, registration), scale = westVillageScale(registration);
  const paths = source.paths.map(path => ({ ...path, width:path.width * scale, points:path.points.map(project) })),
    clean = paths.map(path => ({ ...path, points:siteDistrictRoundedPath(path.points,path.width) })),
    fitted = siteDistrictFitPathEnds(clean), geometry = {
    triangles: source.triangles.map(([ax, ay, bx, by, cx, cy]) =>
      [[ax, ay], [bx, by], [cx, cy]].map(project)),
    ...siteDistrictPathGeometry(fitted)
  };
  siteDistrictVectorCache.set(registration, { source, geometry });
  return geometry;
}

// Tangent fillets stay inside the traced corner and preserve points at the ends
// of each mapped run. Densify bends rather than adding corners to straight runs.
function siteDistrictRoundedPath(points, width) {
  const traced = points.filter((point,i) => !i || Math.hypot(...sub(point,points[i-1])) > 0.015);
  if (traced.length < 3) return traced;
  const rounded = [traced[0]];
  for (let i=1;i<traced.length-1;i++) {
    const a = traced[i-1], b = traced[i], c = traced[i+1], before = sub(b,a), after = sub(c,b),
      inLength = Math.hypot(...before), outLength = Math.hypot(...after), u = unit(before), v = unit(after),
      turn = Math.acos(clamp(dot(u,v),-1,1));
    if (turn < 0.025 || turn > Math.PI-0.10) {
      rounded.push(b);
      continue;
    }
    const reach = Math.min(inLength*0.45,outLength*0.45,Math.max(2.1,width*1.5)*Math.tan(turn/2)+0.55),
      start = b.map((n,j)=>n-u[j]*reach), finish = b.map((n,j)=>n+v[j]*reach),
      count = Math.max(2,Math.ceil(turn/0.105),Math.ceil(reach*2/1.22));
    for (let j=0;j<=count;j++) {
      const t = j/count;
      rounded.push(drawingMix(drawingMix(start,b,t),drawingMix(b,finish,t),t));
    }
  }
  rounded.push(traced.at(-1));
  return rounded;
}

// Close only short mismatches from tracing. The direction check rejects
// neighboring parallel runs; the wide route stays in place at endpoint pairs.
function siteDistrictFitPathEnds(paths) {
  const lookup = siteDistrictPathLookup(paths,8);
  return paths.map(path=>{
    const points = [...path.points];
    if (points.length < 2) return path;
    for (const index of [0,points.length-1]) {
      const point = points[index], inside = points[index === 0 ? 1 : index-1],
        end = lookup(point,Math.min(1.55,path.width*0.34),path.id);
      if (!end || end.distance < 0.012) continue;
      const delta = unit(sub(end.point,point)), heading = unit(sub(point,inside)),
        target = unit(end.vector), atStart = end.first && end.t < 0.015, atEnd = end.last && end.t > 0.985;
      if (dot(heading,delta) < 0.24 || Math.hypot(...sub(end.point,inside)) < 0.18) continue;
      if (atStart || atEnd) {
        const faces = dot(target,delta)*(atStart ? 1 : -1);
        if (faces < -0.12 || end.width < path.width || end.width === path.width && end.id > path.id) continue;
      } else if (Math.abs(dot(heading,target)) > 0.92) continue;
      points[index] = end.point;
    }
    return { ...path, points };
  });
}

function siteDistrictPathGeometry(paths) {
  const nearest = siteDistrictPathLookup(paths), ribbons = paths.flatMap(siteDistrictRibbon), junctions = new Set();
  // Round the outside of a shared corner at the actual centerline junction.
  for (const { id, points, width } of paths) {
    if (points.length < 2) continue;
    for (const point of [points[0],points.at(-1)]) {
      const key = point.map(value=>Math.round(value*100)).join('/'), other = nearest(point,0.024,id);
      if (!other || junctions.has(key)) continue;
      junctions.add(key);
      const radius = Math.min(width,other.width)/2, count = Math.max(12,Math.ceil(TAU*radius/1.25));
      ribbons.push(Array.from({length:count},(_,i)=>siteLine(point,i*TAU/count)(radius)));
    }
  }
  return { paths,ribbons,nearest };
}

function siteDistrictPathLookup(paths, cell = 32) {
  const segments = paths.flatMap(path => {
    const { points,rails } = siteDistrictPathBoundary(path);
    return points.slice(1).map((b,i)=>{
      const a = points[i], vector = sub(b,a);
      return { a, vector, squared:dot(vector,vector), width:path.width, id:path.id, originalId:path.originalId,
        edges:[0,1].map(side=>[rails[i][side],rails[i+1][side]]),
        first:i===0,last:i===points.length-2,heading:Math.atan2(vector[1],vector[0]),
        minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minZ:Math.min(a[1],b[1]),maxZ:Math.max(a[1],b[1]) };
    });
  });
  const nearby = siteDistrictIndex(segments,cell);
  return ([x, z], reach = 14, except = null) => {
    let best = null;
    for (const segment of nearby({ minX: x - reach, maxX: x + reach, minZ: z - reach, maxZ: z + reach })) {
      if (segment.id === except || except != null && segment.originalId === except) continue;
      const { a, vector, squared } = segment, t = clamp(dot([x - a[0], z - a[1]], vector) / squared, 0, 1),
        point = a.map((coord, axis) => coord + vector[axis] * t), distance = Math.hypot(x - point[0], z - point[1]);
      if (distance <= reach && (!best || distance < best.distance)) best = { ...segment, point, distance, t };
    }
    return best;
  };
}

function siteDistrictPathBoundary({ points, width }) {
  const path = [];
  for (const p of points) if (!path.length || Math.hypot(...sub(p,path.at(-1))) > 0.015) path.push(p);
  const normals = path.slice(1).map(([x, z], i) => {
      const dx = x - path[i][0], dz = z - path[i][1], length = Math.hypot(dx, dz);
      return [-dz / length, dx / length];
    });
  if (!normals.length) return {points:path,rails:[]};
  const rails = path.map((point, i) => {
    const a = normals[Math.max(0, i - 1)], b = normals[Math.min(normals.length - 1, i)],
      offset = width / (2 * Math.max(0.55, 1 + dot(a, b)));
    return [-1, 1].map(side => point.map((coord, axis) => coord + side * offset * (a[axis] + b[axis])));
  });
  return {points:path,rails};
}

function siteDistrictRibbon(path) {
  const {points,rails} = siteDistrictPathBoundary(path);
  return rails.slice(1).flatMap(([left, right], i) => {
    const [a, b] = rails[i], steps = Math.max(1, Math.ceil(Math.hypot(...sub(points[i+1],points[i])) / 4)),
      mix = (p, q, t) => p.map((coord, axis) => coord + (q[axis] - coord) * t);
    return Array.from({ length: steps }, (_, j) => {
      const start = j / steps, end = (j + 1) / steps;
      return [mix(a, left, start), mix(a, left, end), mix(b, right, end), mix(b, right, start)];
    });
  });
}

function siteDistrictRegion(points) {
  const winding = Math.sign(points.reduce((sum, [x, z], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return sum + x * v - z * u;
  }, 0));
  if (!winding) return null;
  return {
    points,
    minX: Math.min(...points.map(([x]) => x)), maxX: Math.max(...points.map(([x]) => x)),
    minZ: Math.min(...points.map(([, z]) => z)), maxZ: Math.max(...points.map(([, z]) => z)),
    planes: points.map(([x, z], i) => {
      const [nextX, nextZ] = points[(i + 1) % points.length],
        nx = winding * (nextZ - z), nz = winding * (x - nextX);
      return { x: nx, y: 0, z: nz, level: nx * x + nz * z };
    })
  };
}

function siteDistrictIndex(regions, step = 32) {
  const bins = new Map();
  const visit = ({ minX, maxX, minZ, maxZ }, callback) => {
    for (let x = Math.floor(minX / step); x <= Math.floor(maxX / step); x++)
      for (let z = Math.floor(minZ / step); z <= Math.floor(maxZ / step); z++)
        callback(x + '/' + z);
  };
  for (const region of regions) visit(region, (key) => {
    if (bins.has(key)) bins.get(key).push(region);
    else bins.set(key, [region]);
  });
  return (bounds) => {
    const matches = new Set();
    visit(bounds, (key) => {
      for (const region of bins.get(key) ?? []) {
        if (region.maxX >= bounds.minX && region.minX <= bounds.maxX &&
            region.maxZ >= bounds.minZ && region.minZ <= bounds.maxZ) matches.add(region);
      }
    });
    return [...matches];
  };
}

// Represent the theatre, paths, and bridges as height ranges so an overhead crossing can leave space below.
function siteDistrictObstacles(registration, terrain, surface) {
  const cached = siteDistrictObstacleCache.get(terrain);
  if (cached?.registration === registration && cached.surface?.existing === surface?.existing &&
    cached.surface?.proposed === surface?.proposed && cached.surface?.level === surface?.level) return cached.test;
  const theatre = westVillagePumphouseVolume(registration, terrain), elevations = theatre.flat().map(p => p[2]),
    base = Math.min(...elevations), roof = Math.max(...elevations),
    context = theatre.filter(face => face.every(p => p[2] === roof)).map(face => ({
      ...siteDistrictRegion(face.map(([x, z]) => [x, z])), bottom: () => base, top: () => roof
    }));
  if (surface) {
    const vectors = siteDistrictVectors(registration, WEST_VILLAGE_CIRCULATION),
      bridges = siteDistrictBridgeCandidates(vectors, terrain, surface, [], null).bridges,
      water = siteFoundationWater(surface, [0, 0], terrain.size * Math.SQRT1_2);
    for (const corners of vectors.ribbons) {
      const region = siteDistrictRegion(corners);
      if (region) context.push({ ...region, walkingRoute: true, bottom: p => water.overlaps([p[0], p[2]]) ? Infinity : siteTerrainHeight(terrain, p[0], p[2]),
        top: p => siteTerrainHeight(terrain, p[0], p[2]) + 2.5 });
    }
    for (const bridge of bridges) for (const part of bridge.parts) {
      const deckHeight = p => bridge.height(part.station(p));
      context.push({ ...part, bottom: p => part.deck ? deckHeight(p) - bridge.depth : siteTerrainHeight(terrain, p[0], p[2]),
        top: p => deckHeight(p) + (part.deck ? Math.max(2.5, bridge.form.height + (bridge.form.kind === 'covered' ? bridge.form.roofRise : 0)) : 2.5) });
    }
  }
  const query = siteDistrictIndex(context);
  function overlaps(corners, includeWalkingRoutes) {
    const footprint = siteDistrictRegion(corners);
    if (!footprint) return [];
    const points = corners.map(([x, z]) => [x, 0, z]);
    return query(footprint).flatMap(({ planes, bottom, top, walkingRoute }) => {
      if (walkingRoute && !includeWalkingRoutes) return [];
      const overlap = trimDrawingFace(points, planes);
      return overlap.length >= 3 ? [{ overlap, bottom, top }] : [];
    });
  }
  const test = (corners, lower = -Infinity, upper = Infinity, includeWalkingRoutes = true) => overlaps(corners, includeWalkingRoutes)
    .some(({ overlap, bottom, top }) => Math.min(...overlap.map(bottom)) < upper + 0.10 &&
      Math.max(...overlap.map(top)) > (typeof lower === 'function' ? Math.min(...overlap.map(lower)) : lower) - 0.10);
  test.highest = corners => Math.max(-Infinity, ...overlaps(corners, true).flatMap(({ overlap, bottom, top }) =>
    overlap.filter(p => Number.isFinite(bottom(p))).map(top)));
  siteDistrictObstacleCache.set(terrain, { registration, surface, test });
  return test;
}

function siteFootprintAt(point, width, depth = width, angle = 0) {
  const left = siteLine(point, angle, -width / 2), right = siteLine(point, angle, width / 2);
  return [left(-depth / 2), left(depth / 2), right(depth / 2), right(-depth / 2)];
}

// Reserve land for permanent work such as runway piers and the firehall connection before laying out public space.
function siteDistrictReservedLand(model, plan, includeModules = true) {
  if (!model || !plan) return [];
  const { position, angle } = plan, [x, z] = position, radius = model.R + 0.35,
    core = Array.from({ length: 36 }, (_, i) => {
      const azimuth = i * TAU / 36;
      return [x + radius * Math.cos(azimuth), z + radius * Math.sin(azimuth)];
    }),
    modules = includeModules ? model.slots.filter((slot) => !slot.f && !slot.blocked && dockInUse(slot) && !plan.omitted?.has(slot.i))
      .map((slot) => siteModuleFootprint(model, slot, position, angle).corners) : [], boat = plan.boatBay,
    hall = boat ? siteFirehallFootprints(boat) : [],
    wingJoint = boat?.connection ? [boat.connection.outline] : [],
    runwayPiers = plan.runway?.poles.flatMap((azimuth) => plan.runway.radii.map((radius) => {
      const left = siteLine(position, azimuth, -0.68), right = siteLine(position, azimuth, 0.68);
      return [left(radius - 0.68), left(radius + 0.68), right(radius + 0.68), right(radius - 0.68)];
    })) ?? [];
  const parks = (plan.rinseParks ?? []).flatMap(park=>includeModules ? [park.bounds,park.link.outline] : [park.bounds]);
  return [...[core, ...modules, ...runwayPiers, ...wingJoint, ...hall, ...parks].map(siteDistrictRegion),
    ...siteRinseMonumentVolumes(plan.rinseMonuments),
    ...(includeModules ? plan.gantryBoarding?.protection ?? [] : [])].filter(Boolean);
}

// Station variables are actual metres along the fitted and sampled centerline.
function siteDistrictRoute(points) {
  const segments = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b[0] - a[0], dz = b[1] - a[1], run = Math.hypot(dx, dz);
    if (run < 1e-5) continue;
    const angle = Math.atan2(dz, dx), lengthAtStart = length;
    segments.push({ from: length, to: length + run, angle,
      at: (station, offset = 0) => siteLine(a, angle, offset)(station - lengthAtStart) });
    length += run;
  }
  function locate(station) {
    let left = 0, right = segments.length-1;
    while (left < right) {
      const middle = (left+right) >> 1;
      if (station > segments[middle].to) left = middle+1;
      else right = middle;
    }
    return segments[left];
  }
  function at(station, offset = 0) {
    const part = locate(station);
    if (!offset || Math.abs(station - part.to) > 1e-6) return part.at(station, offset);
    const next = locate(station + 0.001),
      a = [-Math.sin(part.angle), Math.cos(part.angle)], b = [-Math.sin(next.angle), Math.cos(next.angle)],
      scale = offset / Math.max(0.62, 1 + dot(a, b));
    return part.at(station).map((value, i) => value + (a[i] + b[i]) * scale);
  }
  return { segments, length, locate, at };
}

function siteDistrictWetSpans(route, water) {
  const merged = [];
  for (const part of route.segments) {
    for (const [from, to] of water.spans(part.at, part.from, part.to)) {
      const previous = merged.at(-1);
      if (previous && from <= previous[1] + 1.15) previous[1] = to;
      else merged.push([from, to]);
    }
  }
  return merged;
}

// The fill is continuous at junctions, including where a traced centerline ends.
// Follow the gentlest continuation to obtain a usable length for a graded approach.
function siteDistrictExtendedRoute(path, paths) {
  const visited = new Set([path.id]);
  function tail(first, second) {
    const points = [first];
    let heading = Math.atan2(first[1] - second[1], first[0] - second[0]), run = 0;
    while (run < 105) {
      const current = points.at(-1);
      let best = null, score = Infinity;
      for (const candidate of paths) {
        if (visited.has(candidate.id) || candidate.points.length < 2) continue;
        for (const reversed of [false, true]) {
          const a = candidate.points.at(reversed ? -1 : 0), b = candidate.points.at(reversed ? -2 : 1),
            gap = Math.hypot(a[0] - current[0], a[1] - current[1]),
            turn = angDist(heading, Math.atan2(b[1] - a[1], b[0] - a[0]));
          if (gap > 2 || turn > 1.28 || turn + gap * 0.22 >= score) continue;
          best = { candidate, reversed };
          score = turn + gap * 0.22;
        }
      }
      if (!best) break;
      const { candidate, reversed } = best, next = reversed ? [...candidate.points].reverse() : candidate.points;
      visited.add(candidate.id);
      for (const position of next) {
        const last = points.at(-1), dx = position[0] - last[0], dz = position[1] - last[1],
          step = Math.hypot(dx, dz);
        if (step < 1e-5) continue;
        points.push(position);
        heading = Math.atan2(dz, dx);
        run += step;
        if (run > 105) break;
      }
    }
    return { points: points.slice(1), run };
  }
  const before = tail(path.points[0], path.points[1]), after = tail(path.points.at(-1), path.points.at(-2)),
    route = siteDistrictRoute([...before.points.reverse(), ...path.points, ...after.points]),
    from = before.run, to = route.length - after.run;
  return { route, from, to };
}

function siteDistrictBridgeParts(bridge) {
  const cuts = [bridge.from, bridge.landingFrom, bridge.seatFrom, bridge.wetFrom, bridge.wetTo, bridge.seatTo, bridge.landingTo, bridge.to]
    .filter(Number.isFinite).filter((station,i,all)=>all.indexOf(station)===i);
  return bridge.route.segments.flatMap((segment) => {
    const start = Math.max(bridge.from, segment.from), finish = Math.min(bridge.to, segment.to);
    if (finish - start < 1e-4) return [];
    const [x, z] = segment.at(start), dx = Math.cos(segment.angle), dz = Math.sin(segment.angle),
      station = ([px, , pz]) => start + (px - x) * dx + (pz - z) * dz,
      split = [start, ...cuts.filter((cut) => cut > start + 1e-5 && cut < finish - 1e-5), finish],
      regions = [];
    for (let i = 1; i < split.length; i++) {
      const a = split[i - 1], b = split[i], half = bridge.width / 2,
        at = bridge.route.at,
        outline = siteDistrictRegion([at(a, -half), at(b, -half), at(b, half), at(a, half)]);
      if (outline) regions.push({ ...outline, station, from:a, to:b,
        deck: a >= bridge.seatFrom - 1e-5 && b <= bridge.seatTo + 1e-5 });
    }
    return regions;
  });
}

function siteBridgeDeckRegions(parts) {
  return parts.filter(part=>part.deck).flatMap(({points:[a,b,c,d]}) =>
    [[d,c,b],[d,b,a]].map(siteDistrictRegion).filter(Boolean));
}

// Hold a dry landing level where a tight corner makes the approach walk back
// into the deck footprint. Start the change in grade clear of that overlap.
function siteDistrictBridgeLandings(bridge, low, high) {
  const {seatFrom,seatTo,width} = bridge, reach = Math.max(8,width*1.55),
    parts = siteDistrictBridgeParts({ ...bridge, from:Math.max(low,seatFrom-reach), to:Math.min(high,seatTo+reach) }),
    deckAt = siteDistrictIndex(siteBridgeDeckRegions(parts));
  let landingFrom = seatFrom, landingTo = seatTo;
  for (const part of parts) {
    if (part.deck) continue;
    const points = part.points.map(([x,z])=>[x,0,z]);
    for (const {planes} of deckAt(part)) {
      const overlap = trimDrawingFace(points,planes), area = Math.abs(overlap.reduce((sum,[x,,z],i)=>{
        const [u,,v] = overlap[(i+1)%overlap.length];
        return sum+x*v-z*u;
      },0))/2;
      if (area < .055) continue;
      const stations = overlap.map(point=>clamp(part.station(point),part.from,part.to));
      if (part.to <= seatFrom) landingFrom = Math.max(low+.5,Math.min(landingFrom,...stations));
      else landingTo = Math.min(high-.5,Math.max(landingTo,...stations));
    }
  }
  return [Math.min(seatFrom,landingFrom),Math.max(seatTo,landingTo)];
}

function siteBridgeForm(id, span, width) {
  const seed = [...id].reduce((value, char) => Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261),
    rng = random(seed), forms = span > 55 ? ['arch', 'truss', 'cable'] : ['arch', 'covered', 'truss', 'beam', 'cable'],
    kind = forms[Math.floor(rng() * forms.length)],
    height = kind === 'arch' ? clamp(span * (0.12 + 0.06 * rng()), 1.65, 8.5)
      : kind === 'covered' ? 2.85 + rng() * 0.50
        : kind === 'cable' ? clamp(span * 0.17, 2.6, 8.3) : kind === 'truss' ? 1.25 + rng() * 1.2 : 1.2,
    colors = ['#54746a', '#465e57', '#88705e', '#7e806e', '#62777e'];
  return { kind, height, panels: Math.max(3, Math.ceil(span / (2.5 + rng() * 1.8))),
    color: colors[Math.floor(rng() * colors.length)], roofRise: Math.min(width * 0.20, 0.85), phase: rng() < 0.5 ? 0 : 1 };
}

function drawSiteBridgeForm(mesh, bridge, viewCuts) {
  const { id, form, route, width, seatFrom, seatTo } = bridge, span = seatTo - seatFrom,
    color = rgb(form.color), canopy = rgb(form.phase ? '#7a8b85' : '#a38465'),
    at = (t, side, rise) => {
      const station = seatFrom + t * span, [x, z] = route.at(station, side * width / 2);
      return [x, bridge.height(station) + rise, z];
    },
    member = (a, b, section = 0.16) => {
      const line = clipDrawingLine(a, b, viewCuts);
      if (line) drawAssemblyMember(mesh, ...line, section, color);
    },
    roof = polygon => {
      const bounded = trimDrawingFace(polygon, viewCuts);
      for (let i = 1; i + 1 < bounded.length; i++) mesh.tri(bounded[0], bounded[i], bounded[i + 1], canopy);
    },
    top = t => form.kind === 'arch' ? 0.23 + 4 * t * (1 - t) * form.height : form.height,
    tower = form.phase ? 0.34 : 0.66,
    cable = t => {
      const leg = t <= tower ? t / tower : (1 - t) / (1 - tower);
      return 0.22 + (form.height - 0.22) * leg ** 1.26;
    };
  mesh.mark('Site_District_Pedestrian_Bridge_Character', `${id} · ${form.kind}`);
  const stations = [...Array.from({ length: form.panels + 1 }, (_, i) => i / form.panels),
    ...(form.kind === 'cable' ? [tower] : []),
    ...route.segments.map(({ to }) => (to - seatFrom) / span).filter(t => t > 0.002 && t < 0.998)]
    .sort((a, b) => a - b).filter((value, i, all) => !i || value - all[i - 1] > 1e-5);
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1], b = stations[i];
    for (const side of [-1, 1]) {
      if (form.kind === 'cable') {
        member(at(a, side, cable(a)), at(b, side, cable(b)), 0.093);
        if (a > 0.035 && cable(a) > 0.62) member(at(a, side, 0.13), at(a, side, cable(a)), 0.060);
        if (i === 1) member(at(tower, side, -bridge.depth), at(tower, side, form.height), 0.31);
      } else if (form.kind !== 'beam') {
        const upperA = at(a, side, top(a)), upperB = at(b, side, top(b));
        member(upperA, upperB, form.kind === 'arch' ? 0.26 : 0.16);
        member(at(a, side, 0.10), form.kind === 'truss' && (i + form.phase) % 2 ? upperB : upperA,
          form.kind === 'covered' ? 0.18 : 0.095);
        if (form.kind === 'truss' && !(i % 2)) member(upperA, at(b, side, 0.12), 0.10);
        if (i === stations.length - 1 && form.kind === 'covered') member(at(b, side, 0), upperB, 0.18);
      } else {
        const bottom = at(a, side, -bridge.depth + 0.055);
        member(bottom, at(b, side, -bridge.depth + 0.055), 0.19);
        if (form.phase) member(at(a, side, 0.14), at(b, side, 0.14), 0.16);
      }
    }
    if (i === 1 && form.kind === 'cable') member(at(tower, -1, form.height), at(tower, 1, form.height), 0.18);
    if (form.kind === 'covered') for (const side of [-1, 1]) {
      const base = top(a), crest = base + form.roofRise;
      roof([at(a, side, base), at(b, side, base), at(b, 0, crest), at(a, 0, crest)]);
      member(at(a, side, base), at(a, 0, crest), 0.13);
    }
  }
}

// Keep each crossing on the mapped route and look for dry seats across the full route width.
function siteDistrictBridgeCandidates(vectors, terrain, surface, reserved, moat) {
  const reach = terrain.size * Math.SQRT1_2,
    proposedWater = { ...surface, garage: [] },
    water = siteFoundationWater(proposedWater, [0, 0], reach),
    elevation = (point) => siteTerrainHeight(terrain, ...point),
    waterLevel = surface.level - terrain.datum,
    occupied = siteDistrictIndex([...reserved, ...(moat?.triangles ?? []).map(siteDistrictRegion).filter(Boolean)]),
    bridges = [], interruptions = [];
  const terrainContains = (point) => point.every((v) => Math.abs(v) < terrain.size / 2 - 0.5);
  for (const path of vectors.paths) {
    if (path.points.length < 2) continue;
    const { route, from: traceFrom, to: traceTo } = siteDistrictExtendedRoute(path, vectors.paths),
      wet = siteDistrictWetSpans(route, water);
    for (const [i, [wetFrom, wetTo]] of wet.entries()) {
      const span = wetTo - wetFrom, center = (wetFrom + wetTo) / 2;
      if (span < 1.1 || wetFrom < 0.25 || wetTo > route.length - 0.25 ||
          center < traceFrom - 0.02 || center > traceTo + 0.02) continue;
      const lower = wet[i - 1]?.[1] ?? 0, upper = wet[i + 1]?.[0] ?? route.length,
        midpoint = route.at(center), bearing = route.locate(center).angle, width = path.width;
      if (bridges.some((bridge) => Math.hypot(midpoint[0] - bridge.midpoint[0], midpoint[1] - bridge.midpoint[1]) <
        Math.max(1.6, width * 0.35) && Math.abs(Math.sin(bridge.bearing - bearing)) < 0.32)) continue;
      const leftLimit = Math.max(lower + 0.1, wetFrom - Math.max(9, width * 1.7)),
        rightLimit = Math.min(upper - 0.1, wetTo + Math.max(9, width * 1.7));
      const abutment = (edge, direction, limit) => {
        for (let run = 0.42; direction * (edge + direction * run - limit) <= 1e-6; run += 0.24) {
          const station = edge + direction * run,
            probes = [-0.49, -0.24, 0, 0.24, 0.49].map(offset => route.at(station, offset * width));
          if (probes.every(p => terrainContains(p) && !water.overlaps(p, 0.34))) return station;
        }
        return null;
      };
      const seatFrom = abutment(wetFrom, -1, leftLimit), seatTo = abutment(wetTo, 1, rightLimit);
      if (seatFrom == null || seatTo == null) continue;
      const depth = Math.min(1.25, Math.max(0.27, span / 27)),
        soffit = waterLevel + (span > 45 ? 1.65 : 0.82),
        target = soffit + depth,
        bankHeight = (station) => Math.max(...[-0.49, -0.25, 0, 0.25, 0.49]
          .map(side => elevation(route.at(station, side * width)))) + SITE_PATH_SURFACE,
        bankA = bankHeight(seatFrom), bankB = bankHeight(seatTo),
        desiredA = Math.max(bankA, target), desiredB = Math.max(bankB, target),
        minDeck = waterLevel + depth + 0.25;
      // Use the available route length to meet the deck. The study records approaches that exceed its target grade.
      const approach = (seat, end, direction, desired) => {
        let station = end, natural = elevation(route.at(end)) + SITE_PATH_SURFACE,
          attainable = natural + Math.abs(seat - end) * 0.05;
        for (let run = 0.5; direction * (seat + direction * run - end) < 0; run += 0.5) {
          const at = seat + direction * run, height = elevation(route.at(at)) + SITE_PATH_SURFACE, canMeet = height + run * 0.05;
          if (canMeet >= desired) return { station: at, height, available: canMeet };
          if (canMeet > attainable) [station, natural, attainable] = [at, height, canMeet];
        }
        return { station, height: natural, available: attainable };
      };
      const low = Math.max(lower + 0.12, seatFrom - 110), high = Math.min(upper - 0.12, seatTo + 110),
        [landingFrom,landingTo] = siteDistrictBridgeLandings({route,width,seatFrom,seatTo,wetFrom,wetTo},low,high),
        a = approach(landingFrom,low,-1,desiredA), b = approach(landingTo,high,1,desiredB),
        from = a.station, to = b.station, pitch = (seatTo - seatFrom) * 0.05;
      let endA = Math.max(minDeck, bankA, Math.min(desiredA, a.available)),
        endB = Math.max(minDeck, bankB, Math.min(desiredB, b.available));
      endA = Math.max(endA, endB - pitch);
      endB = Math.max(endB, endA - pitch);
      const bridge = {
          id: path.id + '-' + (i + 1), kind: path.kind, route, midpoint, bearing, from, to, width,
          seatFrom, seatTo, landingFrom, landingTo, wetFrom, wetTo, depth, level: (endA + endB) / 2, waterLevel,
          grade: Math.max(Math.abs(endA - a.height) / Math.max(0.01, landingFrom - from),
            Math.abs(endB - b.height) / Math.max(0.01, to - landingTo), Math.abs(endB - endA) / (seatTo - seatFrom)),
          at: (station) => route.at(station),
          height(station) {
            if (station < seatFrom) return a.height + (endA - a.height) *
              Math.min(1,(station-from)/Math.max(.01,landingFrom-from));
            if (station > seatTo) return endB + (b.height - endB) *
              Math.max(0,(station-landingTo)/Math.max(.01,to-landingTo));
            return endA + (endB - endA) * (station - seatFrom) / (seatTo - seatFrom);
          }
        };
      bridge.form = siteBridgeForm(bridge.id, seatTo - seatFrom, width);
      bridge.parts = siteDistrictBridgeParts(bridge);
      if (bridge.parts.some(({ deck, ...part }) => {
        const points = part.points.map(([x, z]) => [x, 0, z]);
        return occupied(part).some(({ planes }) => {
          const overlap = trimDrawingFace(points, planes);
          if (overlap.length < 3) return false;
          return deck || Math.abs(overlap.reduce((area, point, i) => {
            const next = overlap[(i + 1) % overlap.length];
            return area + point[0] * next[2] - point[2] * next[0];
          }, 0)) > 1.1;
        });
      })) {
        interruptions.push(bridge.id);
        continue;
      }
      bridges.push(bridge);
    }
  }
  return { bridges, interruptions };
}

function siteDistrictDrape(polygon, terrain, add) {
  const count = terrain.count - 1, span = terrain.size / count, origin = -terrain.size / 2,
    cell = (p) => clamp(Math.floor((p - origin) / span), 0, count - 1),
    minX = Math.min(...polygon.map(([x]) => x)), maxX = Math.max(...polygon.map(([x]) => x)),
    minZ = Math.min(...polygon.map(([, , z]) => z)), maxZ = Math.max(...polygon.map(([, , z]) => z)),
    divisions = terrain.groundProfile ? Math.ceil(span / 10) : 1;
  const clip = (part, x, z, size) => trimDrawingFace(part, [
    { x: -1, y: 0, z: 0, level: -x }, { x: 1, y: 0, z: 0, level: x + size },
    { x: 0, y: 0, z: -1, level: -z }, { x: 0, y: 0, z: 1, level: z + size }
  ]);
  for (let col = cell(minX); col <= cell(maxX); col++) {
    const x = origin + col * span, column = trimDrawingFace(polygon, [
      { x: -1, y: 0, z: 0, level: -x }, { x: 1, y: 0, z: 0, level: x + span }
    ]);
    if (column.length < 3) continue;
    for (let row = cell(minZ); row <= cell(maxZ); row++) {
      const z = origin + row * span,
        patch = trimDrawingFace(column, [
          { x: 0, y: 0, z: -1, level: -z }, { x: 0, y: 0, z: 1, level: z + span }
        ]);
      if (patch.length < 3) continue;
      for (const side of [-1, 1]) {
        // The shared diagonal is where interpolation changes in the rendered DEM.
        const planar = clipDrawingPolygon(patch, { x: side, y: 0, z: side, level: side * (x + z + span) });
        if (planar.length < 3) continue;
        if (divisions === 1) add(planar);
        else {
          const size = span / divisions,
            range = (minimum, maximum, start) => [Math.max(0, Math.floor((minimum - start) / size)),
              Math.min(divisions - 1, Math.floor((maximum - start) / size))],
            [left, right] = range(minX, maxX, x), [far, near] = range(minZ, maxZ, z);
          for (let u = left; u <= right; u++) for (let v = far; v <= near; v++) {
            const piece = clip(planar, x + u * size, z + v * size, size);
            if (piece.length >= 3) add(piece);
          }
        }
      }
    }
  }
}

// Where both lobby ties fit, leave the mapped route in place on either side of the new atrium connection.
function siteDistrictReroutedVectors(vectors, reroute) {
  if (!reroute) return vectors;
  const paths = vectors.paths.flatMap(path => {
    if (path.id !== reroute.id) return [path];
    const route = siteDistrictRoute(path.points), stops = route.segments.map(part => part.to);
    return [[0, reroute.from], [reroute.to, route.length]].map(([from, to], i) => ({
      ...path, id: path.id + '-atrium-' + (i + 1), originalId: path.id,
      points: [from, ...stops.filter(station => station > from && station < to), to].map(station => route.at(station))
    }));
  });
  return { ...vectors, ...siteDistrictPathGeometry(paths) };
}

// Walking routes and paving share the same fitted bridges, ground openings and atrium connections.
function siteDistrictWalkCuts(terrain, registration, surface, model, supportPlan, bankCuts, source) {
  const vectors = siteDistrictReroutedVectors(siteDistrictVectors(registration, source), supportPlan?.reroute), reserved = siteDistrictReservedLand(model, supportPlan, false),
    moat = supportPlan?.moat,
    plan = siteDistrictBridgeCandidates(vectors, terrain, surface, reserved, moat),
    waterRegions = [...(surface.existing ?? []), ...(surface.proposed ?? []), ...(surface.garage ?? []),
      ...(moat?.triangles ?? [])].map(siteDistrictRegion).filter(Boolean),
    cutsAt = siteDistrictIndex([...waterRegions, ...reserved, ...bankCuts]),
    bridgesAt = siteDistrictIndex(plan.bridges.flatMap(({ parts }) => parts));
  return { vectors, plan, cutsAt, bridgesAt };
}

// Remove overlapping slabs and recover the perimeter of their union. Probing
// just outside an edge also suppresses seams where two ribbons share a side.
function siteJoinedPaving(pieces, cover, outline) {
  const regions = pieces.map((points,i)=>({ ...siteDistrictRegion(points.map(([x,,z])=>[x,z])), points,i }))
    .filter(region=>region.planes);
  const nearby = siteDistrictIndex(regions);
  for (const region of regions) {
    const { points,i,planes } = region, others = nearby(region).filter(other=>other!==region);
    if (cover) for (const face of outsideDrawingRegions(points,others.filter(other=>other.i<i).map(other=>other.planes))) cover(face);
    for (const [j,a] of points.entries()) {
      const b = points[(j+1)%points.length], dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
      if (length < 0.008) continue;
      const edge = planes.find(plane=>Math.abs(drawingDistance(a,plane))+Math.abs(drawingDistance(b,plane))<1e-5);
      if (!edge) continue;
      const norm = Math.hypot(edge.x,edge.z), shift = point=>[point[0]+edge.x*.003/norm,0,point[2]+edge.z*.003/norm],
        probe = shift(a), t = p=>((p[0]-probe[0])*dx+(p[2]-probe[2])*dz)/(length*length),
        blocked = others.flatMap(other=>{
          const hit=clipDrawingLine(probe,shift(b),other.planes);
          return hit ? [hit.map(t)] : [];
        }).sort((x,y)=>x[0]-y[0]);
      let from=0;
      for (const [lo,hi] of [...blocked,[1,1]]) {
        if (lo-from>0.008/length) outline(drawingMix(a,b,from),drawingMix(a,b,lo),i,edge);
        from=Math.max(from,hi);
      }
    }
  }
}

function siteDistrictBridgeHeight(bridge, pavement, point, station) {
  const { seatFrom,seatTo,from,to } = bridge, y = bridge.height(station);
  if (station >= seatFrom && station <= seatTo) return y;
  const [end,seat] = station < seatFrom ? [from,seatFrom] : [to,seatTo],
    blend = Math.min(1,Math.abs(station-end)/Math.max(0.01,Math.min(3.5,Math.abs(seat-end)))),
    natural = pavement(point);
  return Math.max(natural,natural+(y-natural)*blend);
}

function drawSiteDistrictPaths(mesh, terrain, registration, surface, {
  model = null, supportPlan = null, bounds = null, showParcel = true, winter = false, bankCuts = [],
  source = typeof WEST_VILLAGE_CIRCULATION === 'undefined' ? null : WEST_VILLAGE_CIRCULATION,
  context = null
} = {}) {
  if (!terrain || !registration || !source || !surface) return { bridges: [], interruptions: [] };
  const { vectors, plan, cutsAt, bridgesAt } = context ??
    siteDistrictWalkCuts(terrain, registration, surface, model, supportPlan, bankCuts, source),
    routes = vectors.ribbons.map((ribbon) => {
      const outline = siteDistrictRegion(ribbon);
      if (!outline) return null;
      const points = ribbon.map(([x, z]) => [x, 0, z]);
      if (ribbon.reduce((area,[x,z],i)=>{
        const [u,v] = ribbon[(i+1)%ribbon.length];
        return area+x*v-z*u;
      },0) > 0) points.reverse();
      return { ...outline, points };
    }).filter(Boolean),
    routesAt = siteDistrictIndex(routes),
    range = terrain.size / 2,
    viewCuts = [...(bounds ?? []), { x: -1, y: 0, z: 0, level: range }, { x: 1, y: 0, z: 0, level: range },
      { x: 0, y: 0, z: -1, level: range }, { x: 0, y: 0, z: 1, level: range }],
    ground = ([x, , z]) => siteTerrainHeight(terrain, x, z),
    paving = sitePavingColor(winter), deck = rgb(winter ? '#bcb9ab' : '#b7a988'),
    beam = rgb('#7e7967'), rail = rgb('#5d685e'), concrete = rgb('#9c9f93');
  const face = (points, height, color, depth = 0) => {
    const top = points.map((point) => [point[0], height(point), point[2]]);
    for (let i = 1; i + 1 < top.length; i++) {
      const tri = [top[0], top[i], top[i + 1]];
      if (Math.abs((tri[1][0] - tri[0][0]) * (tri[2][2] - tri[0][2]) -
          (tri[1][2] - tri[0][2]) * (tri[2][0] - tri[0][0])) < 1e-8) continue;
      mesh.tri(...tri, color);
      if (depth) mesh.tri(...tri.reverse().map(([x, y, z]) => [x, y - depth, z]), beam);
    }
    return top;
  };
  const grain = [], pavement = p => ground(p) + SITE_PATH_SURFACE,
    concreteSurface = (patch, height = pavement) => {
      const color = sitePavingTone(patch, paving);
      grain.push({ top: face(patch, height, color), color });
    },
    visible = (p, padding = 0) => viewCuts.every(plane => drawingDistance(p, plane) <= -padding * Math.hypot(plane.x, plane.z)),
    sawCut = (route, station, left, right, blocked) => {
      // Give the joint an actual width so it recedes naturally in district views.
      const strip = sitePavingJointFootprint(route, station, left, right, 0.016),
        bounded = trimDrawingFace(strip, viewCuts), color = sitePavingTone(strip, paving).map(channel => channel - 0.061);
      if (bounded.length < 3) return;
      for (const dry of terrainOutsideSiteWater(bounded, blocked.map(({ planes }) => planes)))
        siteDistrictDrape(dry, terrain, patch => face(patch, point => pavement(point) + 0.006, color));
    };
  // Build the paths from the registered widths and alignments, then remove the parts occupied by water or other work.
  mesh.mark('Site_District_Paths', 'Cast concrete walking and cycling surfaces following the terrain');
  const landPaving = [];
  for (const entry of routes) {
    const bounded = trimDrawingFace(entry.points, viewCuts);
    if (bounded.length < 3) continue;
    const dry = terrainOutsideSiteWater(bounded, [...cutsAt(entry), ...bridgesAt(entry)].map(({ planes }) => planes));
    landPaving.push(...dry);
  }
  const perimeter = [];
  siteJoinedPaving(landPaving,piece=>siteDistrictDrape(piece,terrain,concreteSurface),(a,b)=>perimeter.push([a,b]));
  mesh.mark('Site_District_Path_Perimeter','Joined pavement edges');
  for (const [a,b] of perimeter) {
    const count = Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/1.7)),
      at = i=>{ const p=drawingMix(a,b,i/count); return [p[0],pavement(p)+.015,p[2]]; };
    for (let i=0;i<count;i++) mesh.line(at(i),at(i+1),rgb('#8e9384'));
  }
  mesh.mark('Site_District_Path_Joints', 'Narrow saw cuts in the cast concrete paving');
  for (const path of vectors.paths) {
    const route = siteDistrictRoute(path.points), half = path.width / 2, spacing = clamp(path.width, 4.1, 6.2),
      lanes = path.width >= 10.2 ? [[-half + 0.14, -1.05, 0], [1.05, half - 0.14, spacing / 2]] :
        [[-half + 0.14, half - 0.14, 0]];
    for (const [left, right, stagger] of lanes) {
      if (right - left < 0.1) continue;
      for (let station = spacing + stagger; station < route.length - 2; station += spacing) {
        const segment = route.locate(station);
        if (Math.min(station - segment.from, segment.to - station) < 0.10) continue;
        const [x, z] = route.at(station);
        if (!visible([x, 0, z])) continue;
        const junction = vectors.nearest([x, z], half + 4, path.originalId ?? path.id);
        if (junction && junction.distance < junction.width / 2 + Math.min(half, 1.7)) continue;
        const reach = half + 0.05, area = { minX: x - reach, maxX: x + reach, minZ: z - reach, maxZ: z + reach };
        sawCut(route, station, left, right, [...cutsAt(area), ...bridgesAt(area)]);
      }
    }
  }
  mesh.mark('Site_District_Boulevard_Medians', 'Planted medians in the broadest walking and cycling boulevards');
  const inReserved = p => {
    const [x,z] = p, bounds = {minX:x-1.5,maxX:x+1.5,minZ:z-1.5,maxZ:z+1.5},
      point = [x,0,z];
    return [...cutsAt(bounds),...bridgesAt(bounds)].some(({planes}) => planes.every(plane =>
      drawingDistance(point,plane) <= 0.65*Math.hypot(plane.x,plane.z)));
  };
  for (const path of vectors.paths) {
    if (path.width < 10.2) continue;
    const route = siteDistrictRoute(path.points);
    for (let s=6; s<route.length-6; s+=7.5) {
      const center = route.at(s), [x,z] = center, angle = route.locate(s).angle, p=[x,0,z], junction=vectors.nearest(center,12,path.originalId ?? path.id);
      if (viewCuts.some(plane=>drawingDistance(p,plane)>-2.6) ||
        junction && junction.distance < junction.width/2+2.15 ||
        [-2.45,0,2.45].some(offset=>inReserved(siteLine(center,angle)(offset)))) continue;
      const y=ground(p), raised = (station,offset,h) => {
        const [x,z] = siteLine(center,angle,offset)(station);
        return [x,ground([x,0,z])+h,z];
      };
      const a=raised(-3,-1.01,0.22), b=raised(-3,1.01,0.22), c=raised(3,1.01,0.22), d=raised(3,-1.01,0.22),
        soil = rgb(winter ? '#c8cfce' : '#9ba98c'), curb = rgb(winter ? '#b9bdb4' : '#a7ad98');
      mesh.quad(a,b,c,d,soil);
      for (const [p,q] of [[a,b],[b,c],[c,d],[d,a]]) drawAssemblyMember(mesh,p,q,0.13,curb);
      if (Math.round(s/7.5)%2) drawSiteJuniper(mesh,center,y+0.22,2.95+0.55*Math.sin(s*0.13),angle,winter,true);
    }
  }

  mesh.mark('Site_District_Path_Furniture', 'Low-poly bench bays and junipers along clear landward edges');
  const wood = rgb('#938169'), base = rgb('#a5a59a'), placed = [];
  for (const path of vectors.paths) {
    const route = siteDistrictRoute(path.points);
    for (let s = 8; s < route.length - 6; s += 16.5) {
      const center = route.at(s), bearing = route.locate(s).angle, side = Math.floor(s / 15) % 2 ? 1 : -1,
        edge = path.width / 2, p = route.at(s, side * (edge + 1.20)), q = route.at(s + 2.80, side * (edge + 1.85)),
        nearest = vectors.nearest(p, 14, path.originalId ?? path.id);
      if (!visible([p[0], 0, p[1]], 2.4) || inReserved(p) || inReserved(q) ||
        nearest && nearest.distance < nearest.width / 2 + 2.1 ||
        placed.some(other => Math.hypot(...sub(p, other)) < 6.0)) continue;
      const y = ground([p[0], 0, p[1]]), local = siteLine(p, bearing),
        corners = [local(-1.17), local(1.17)];
      if (corners.some(point => inReserved(point) || Math.abs(ground([point[0], 0, point[1]]) - y) > 0.20)) continue;
      placed.push(p);
      const seat = siteDistrictRegion(siteFootprintAt(p, 2.45, 2.65, bearing)),
        extension = siteFootprintAt(route.at(s, side * (edge + 0.49)), 1.24, 2.0, bearing),
        pad = points => siteDistrictDrape(points.map(([x,z]) => [x,0,z]).reverse(), terrain, concreteSurface);
      pad(seat.points);
      pad(extension);
      for (const [x, z] of corners.map((_, i) => local(i ? 0.72 : -0.72)))
        mesh.box(x, y + SITE_PATH_SURFACE, z, 0.47, 0.39, 0.13, bearing, base);
      mesh.box(p[0], y + 0.44, p[1], 0.48, 0.092, 1.92, bearing, wood);
      const back = route.at(s, side * (edge + 1.44));
      mesh.box(back[0], y + 0.55, back[1], 0.086, 0.34, 1.92, bearing, wood);
      if (window.polyNationNativeLife) (mesh.nativeBenches ??= []).push({point:[p[0],y+.532,p[1]],
        facing:Math.atan2(center[1]-p[1],center[0]-p[0])});
      drawSiteJuniper(mesh, q, ground([q[0], 0, q[1]]), 2.8 + 0.4 * Math.sin(s), bearing, winter,true);
    }
  }

  for (const bridge of plan.bridges) {
    const { id, route, width, depth, seatFrom, seatTo } = bridge;
    const deckAt = siteDistrictIndex(siteBridgeDeckRegions(bridge.parts));
    const approachHeight = (point,station) => siteDistrictBridgeHeight(bridge,pavement,point,station);
    let renderedDeck = false;
    for (const part of bridge.parts) {
      const { station, deck: isDeck } = part;
      const surface = part.points.map(([x, z]) => [x, 0, z]).reverse(),
        patches = [trimDrawingFace(surface, viewCuts)].filter(polygon => polygon.length >= 3);
      if (!patches.length) continue;
      mesh.mark(isDeck ? 'Site_District_Pedestrian_Bridge_Decks' : 'Site_District_Pedestrian_Bridge_Approaches', id);
      for (const patch of patches) {
        if (isDeck) face(patch, (p) => bridge.height(station(p)), deck, depth);
        else for (const dry of terrainOutsideSiteWater(patch, [...cutsAt(part), ...deckAt(part)].map(({ planes }) => planes)))
          siteDistrictDrape(dry, terrain, piece => concreteSurface(piece, p => approachHeight(p, station(p))));
      }
      renderedDeck ||= isDeck;
    }
    if (!renderedDeck) continue;
    drawSiteBridgeForm(mesh, bridge, viewCuts);
    mesh.mark('Site_District_Pedestrian_Bridge_Deck_Joints', id);
    const deckJointColor = deck.map(value => value - 0.067),
      deckSlope = (bridge.height(seatTo) - bridge.height(seatFrom)) / (seatTo - seatFrom);
    for (let station = seatFrom + 1.4; station < seatTo; station += bridge.form.kind === 'covered' ? 1.1 : 2.1) {
      const segment = route.locate(station);
      if (Math.min(station - segment.from, segment.to - station, seatTo - station) < 0.035) continue;
      const [x, z] = segment.at(station), y = bridge.height(station) + 0.007,
        strip = sitePavingJointFootprint(route, station, -0.42 * width, 0.42 * width, 0.019),
        bounded = trimDrawingFace(strip, viewCuts);
      if (bounded.length >= 3) face(bounded,
        ([u, , v]) => y + ((u - x) * Math.cos(segment.angle) + (v - z) * Math.sin(segment.angle)) * deckSlope, deckJointColor);
    }
    mesh.mark('Site_District_Pedestrian_Bridge_Rails', id);
    // A tight bend can make the inside offset double back across the next
    // leg. Fit the rail to the exterior of the built deck and approaches.
    const openings = [bridge.from, bridge.to].map(station => [-1,1].map(side => route.at(station,side*width/2))),
      faces = bridge.parts.flatMap(({points}) => {
        const [a,b,c,d] = points.map(([x,z])=>[x,0,z]).reverse();
        return [[a,b,c],[a,c,d]];
      }), spans = [];
    siteJoinedPaving(faces,null,(a,b,index,edge) => {
      if (openings.some(opening => [a,b].every(([x,,z]) => canalWalkDistance([x,z],opening).distance < .012))) return;
      const {station,deck:overWater} = bridge.parts[Math.floor(index/2)], length = Math.hypot(...sub(a,b)),
        profile = ([x,,z]) => [x,approachHeight([x,0,z],station([x,0,z])),z],
        steps = Math.ceil(length/2.7), inset = .12/Math.hypot(edge.x,edge.z),
        girderPoint = ([x,y,z]) => [x-edge.x*inset,y-depth/2,z-edge.z*inset];
      for (let i=1;i<=steps;i++) {
        const start = profile(drawingMix(a,b,(i-1)/steps)), end = profile(drawingMix(a,b,i/steps));
        if (!overWater && Math.max(start[1]-ground(start),end[1]-ground(end)) < .55) continue;
        const span = clipDrawingLine(start,end,viewCuts);
        const girder = clipDrawingLine(girderPoint(start),girderPoint(end),viewCuts);
        if (span && Math.hypot(...sub(...span)) > .012) spans.push(span);
        if (girder) drawAssemblyMember(mesh,...girder,.13,beam,depth);
      }
    });
    const meets = (a,b) => Math.hypot(...sub(a,b)) < .019;
    while (spans.length) {
      const run = spans.pop();
      for (const reverse of [false,true]) {
        if (reverse) run.reverse();
        let end = run.at(-1), next = spans.findIndex(pair => pair.some(point => meets(point,end)));
        while (next >= 0) {
          const [[a,b]] = spans.splice(next,1);
          end = meets(a,end) ? b : a;
          run.push(end);
          next = spans.findIndex(pair => pair.some(point => meets(point,end)));
        }
      }
      drawGuardRun(mesh,run,rail);
    }
    mesh.mark('Site_District_Pedestrian_Bridge_Abutments', id);
    const pier = (station, footing, size, across = 0) => {
      const [x, z] = route.at(station, across), top = bridge.height(station) - depth;
      if (top - footing < 0.02 || viewCuts.some((plane) => drawingDistance([x, 0, z], plane) > 0)) return;
      mesh.box(x, footing, z, size, top - footing, size * 0.85, route.locate(station).angle, concrete);
    };
    for (const station of [seatFrom, seatTo]) {
      const [x, z] = route.at(station), grade = siteTerrainHeight(terrain, x, z) - 0.55,
        top = bridge.height(station) - depth;
      if (top > grade && visible([x, 0, z])) mesh.box(x, grade, z, width - 0.18, top - grade + 0.06, 0.94,
        route.locate(station).angle, concrete, true);
    }
    const count = Math.ceil((seatTo - seatFrom) / 32);
    for (let i = 1; i < count; i++) {
      const station = seatFrom + (seatTo - seatFrom) * i / count,
        bed = Math.min(siteTerrainHeight(terrain, ...route.at(station)) - 0.5, bridge.waterLevel - 1.8);
      for (const side of [-1, 1]) pier(station, bed, 0.68, side * width * 0.24);
    }
  }
  mesh.mark('Site_District_Path_Grain', 'Exposed aggregate flecks in the concrete');
  const placedGrain = new Set();
  for (const { top, color } of grain) drawSitePavingGrain(mesh, top, color, placedGrain);
  if (showParcel) {
    mesh.mark('Site_District_Parcel_4_Outline', 'Parcel 4 project boundary');
    const parcel = westVillageParcel(registration), boundary = rgb('#5d795f');
    for (const [i, a] of parcel.entries()) {
      const b = parcel[(i + 1) % parcel.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const point = (t) => {
        const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        return [x, ground([x, 0, z]) + 0.14, z];
      };
      for (let from = 0; from < length; from += 6) {
        const line = clipDrawingLine(point(from / length), point(Math.min(length, from + 3.8) / length), viewCuts);
        if (line) mesh.line(...line, boundary);
      }
    }
  }
  return { ...plan, coversGround(x, z) {
    return routesAt({ minX: x, maxX: x, minZ: z, maxZ: z }).some(({ planes }) =>
      planes.every((plane) => plane.x * x + plane.z * z <= plane.level));
  } };
}
