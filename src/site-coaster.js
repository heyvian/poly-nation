'use strict';

function coasterEase(t) {
  const u = clamp(t, 0, 1);
  return u ** 3 * (10 - 15 * u + 6 * u ** 2);
}

function coasterDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

function coasterOutlineCheck(outline) {
  const edges = outline.map((point, i) => [point, outline[(i + 1) % outline.length]]);
  return (point, margin = 0) => siteInsideOutline(point, outline) &&
    (!margin || edges.every(edge => canalWalkDistance(point, edge).distance >= margin));
}

// Use the sketched line to orient a corridor. Leave room to either side for the return leg,
// dry station, and supports, then let the same area fitter check track and clearances.
function siteCoasterGuideAreas(points, registration, contains) {
  const scale = westVillageScale(registration), guide = [];
  function simplify(from, to) {
    let farthest = -1, error = 4.5 / scale;
    for (let i = from + 1; i < to; i++) {
      const { distance } = canalWalkDistance(points[i], [points[from], points[to]]);
      if (distance > error) { farthest = i; error = distance; }
    }
    if (farthest < 0) guide.push(points[from]);
    else {
      simplify(from, farthest);
      simplify(farthest, to);
    }
  }
  simplify(0, points.length - 1);
  guide.push(points.at(-1));
  const runs = guide.slice(1).map((point, i) => sub(point, guide[i])),
    length = runs.reduce((sum, edge) => sum + Math.hypot(...edge) * scale, 0),
    tangents = runs.map(edge => unit(edge)), normals = tangents.map(([x,y]) => [-y,x]),
    width = clamp(length * 0.48, 43, 86), cap = clamp(length * 0.15, 9, 22), areas = [];
  function side(offset, extension) {
    return guide.map(([x,y], i) => {
      const before = normals[i-1] ?? normals[0], after = normals[i] ?? normals.at(-1),
        join = unit([before[0] + after[0], before[1] + after[1]]),
        spread = offset / Math.max(0.62, dot(join, before));
      if (i === 0) { x -= tangents[0][0] * extension; y -= tangents[0][1] * extension; }
      if (i === guide.length - 1) { x += tangents.at(-1)[0] * extension; y += tangents.at(-1)[1] * extension; }
      return [x + join[0] * spread, y + join[1] * spread];
    });
  }
  for (const balance of [0.50, 0.23, 0.77, 0, 1]) {
    for (const breadth of [width, Math.max(36, 0.77 * width)]) {
      for (const extension of [cap, 0]) {
        const left = side(balance * breadth / scale, extension / scale),
          right = side((balance - 1) * breadth / scale, extension / scale),
          area = [...left, ...right.reverse()];
        if (area.length <= 50 && siteValidPlacementOutline(area, contains)) areas.push(area);
        if (areas.length === 10) return areas;
      }
    }
  }
  return areas;
}

// Carry the upright direction of the underlying route through an inversion as the rail is resampled.
function sampleCoasterPath(path, spacing, hints = null, kinds = null) {
  const lengths = [0];
  for (let i = 0; i < path.length; i++) lengths.push(lengths.at(-1) + Math.hypot(...sub(path[(i + 1) % path.length], path[i])));
  const length = lengths.at(-1), count = Math.ceil(length / spacing), track = [], frames = [], sections = [];
  let from = 0;
  for (let i = 0; i < count; i++) {
    const station = length * i / count;
    while (lengths[from + 1] <= station + 1e-9 && from + 1 < path.length) from++;
    const next = (from + 1) % path.length, span = lengths[from + 1] - lengths[from],
      blend = span > 1e-9 ? clamp((station - lengths[from]) / span, 0, 1) : 0;
    track.push(drawingMix(path[from], path[next], blend));
    if (kinds) sections.push(kinds[from]);
    if (hints) frames.push(hints[from] && hints[next] ? unit(drawingMix(hints[from], hints[next], blend)) : hints[from] ?? hints[next]);
  }
  return { track, length, hints: frames, sections };
}

function distributeCoasterTrack(path, spacing = 1.10) {
  return sampleCoasterPath(path, spacing).track;
}

// Remove the small raster steps in a closed guide before fitting track pieces to it.
function coasterGuideCorners(path, tolerance) {
  let opposite = 1;
  for (let i = 2; i < path.length; i++)
    if (coasterDistance(path[i], path[0]) > coasterDistance(path[opposite], path[0])) opposite = i;
  const points = [...path, path[0]].map(([u,,v]) => [u,v]), corners = [];
  function split(start, end) {
    let far = tolerance, index = -1;
    for (let i = start + 1; i < end; i++) {
      const distance = canalWalkDistance(points[i], [points[start], points[end]]).distance;
      if (distance > far) { far = distance; index = i; }
    }
    if (index < 0) corners.push(path[start]);
    else {
      split(start, index);
      split(index, end);
    }
  }
  split(0, opposite);
  split(opposite, path.length);
  return corners;
}

// A small radius family gives the layout the rhythm of a piece-built coaster.
const COASTER_TURN_RADII = [56, 40, 28, 20, 14, 10, 7.5, 6.0, 4.8];

// Join the unbroken tangents with standard-radius turns. The cosine transitions
// enter and leave at zero curvature, so turns can follow a straight or form an S.
function coasterPieceRoute(corners, targetRadius, minimumRadius = 7.5) {
  if (corners.length < 3) return null;
  const path = [], pieces = [], transition = 0.28, steps = 80;
  for (const [i, corner] of corners.entries()) {
    const before = sub(corner, corners[mod(i - 1, corners.length)]),
      after = sub(corners[(i + 1) % corners.length], corner),
      incoming = unit(before), outgoing = unit(after),
      turn = Math.atan2(incoming[0] * outgoing[2] - incoming[2] * outgoing[0], dot(incoming, outgoing));
    if (Math.abs(turn) < 0.015) {
      path.push(corner);
      continue;
    }
    if (Math.abs(turn) > 2.64) return null;
    const curve = [[0,0]];
    for (let j = 0; j < steps; j++) {
      const heading = turn * coasterRamp((j + 0.5) / steps, transition, transition),
        [x,z] = curve.at(-1);
      curve.push([x + Math.cos(heading) / steps, z + Math.sin(heading) / steps]);
    }
    const [endX,endZ] = curve.at(-1), half = turn / 2,
      setback = (endX * Math.cos(half) + endZ * Math.sin(half)) / (2 * Math.cos(half)),
      bend = Math.abs(turn) / (1 - transition),
      room = Math.min(Math.hypot(...before), Math.hypot(...after)) * 0.46,
      radius = COASTER_TURN_RADII.find(radius => radius >= minimumRadius && radius <= targetRadius && radius * bend * setback <= room);
    if (!radius) return null;
    const length = radius * bend, trim = setback * length,
      start = corner.map((value, axis) => value - incoming[axis] * trim);
    pieces.push({ turn, radius, length });
    for (const [x,z] of curve.slice(0,-1))
      path.push([start[0] + length * (x * incoming[0] - z * incoming[2]), 0,
        start[2] + length * (x * incoming[2] + z * incoming[0])]);
    path.push(corner.map((value, axis) => value + outgoing[axis] * trim));
  }
  return { track: distributeCoasterTrack(path, 1.65), pieces };
}

// Trace inset circuits through the arms of a drawn outline and test their finished rails against it.
function coasterInsetRoutes(outline, safe, tight = false) {
  const [minX, maxX] = [Math.min(...outline.map(p => p[0])), Math.max(...outline.map(p => p[0]))],
    [minZ, maxZ] = [Math.min(...outline.map(p => p[1])), Math.max(...outline.map(p => p[1]))],
    pitch = Math.max(1.9, Math.sqrt((maxX - minX) * (maxZ - minZ) / 7800)),
    radius = clamp(Math.min(maxX - minX, maxZ - minZ) * 0.28, 14, 42),
    cols = Math.ceil((maxX - minX) / pitch), rows = Math.ceil((maxZ - minZ) / pitch), stride = cols + 1,
    margins = tight ? [3.8, 5.4, 7, 8.6, 10.2, 11.8] : [4.6, 6.2, 7.8, 9.4, 11, 12.6],
    scales = tight ? [1.7, 2.7, 4.0, 5.0, 6.5, 8.0] : [1.7, 2.7, 4.0, 5.0],
    minimumRadius = tight ? 4.8 : 7.5,
    results = [], seen = new Set();
  if (cols < 4 || rows < 4) return results;
  function offer(corners, turnRadius, edge) {
    const key = corners.map(point => point.map(v => Math.round(v * 2)).join('/')).sort().join('|') + ':' + turnRadius;
    if (seen.has(key)) return;
    seen.add(key);
    const candidate = coasterPieceRoute(corners, turnRadius, minimumRadius);
    if (!candidate) return;
    const { track } = candidate, area = coasterPlanArea(track);
    if (area > 105 && track.length > 27 && track.every(([x,,z]) => safe([x,z], 1.28)))
      results.push({ ...candidate, area, edge });
  }
  for (const margin of margins) {
    const mask = new Uint8Array(rows * cols);
    for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++)
      mask[z * cols + x] = Number(safe([minX + (x + 0.5) * pitch, minZ + (z + 0.5) * pitch], margin));
    const lines = [], byStart = new Map(),
      put = (from, to) => {
        const line = { from, to, visited: false }, group = byStart.get(from) ?? [];
        group.push(line);
        byStart.set(from, group);
        lines.push(line);
      },
      filled = (x, z) => x >= 0 && z >= 0 && x < cols && z < rows && mask[z * cols + x];
    for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) {
      if (!filled(x, z)) continue;
      const n = z * stride + x;
      if (!filled(x, z - 1)) put(n, n + 1);
      if (!filled(x + 1, z)) put(n + 1, n + stride + 1);
      if (!filled(x, z + 1)) put(n + stride + 1, n + stride);
      if (!filled(x - 1, z)) put(n + stride, n);
    }
    for (const first of lines) {
      if (first.visited) continue;
      let edge = first;
      const vertices = [];
      while (edge) {
        edge.visited = true;
        vertices.push([minX + edge.from % stride * pitch, 0, minZ + Math.floor(edge.from / stride) * pitch]);
        if (edge.to === first.from) break;
        edge = byStart.get(edge.to)?.find(candidate => !candidate.visited);
      }
      if (vertices.length < 16 || !edge) continue;
      // Try different simplification spacings. A small wobble in a sketched edge
      // does not deserve its own turn, but a concave arm can still carry track.
      const sampled = distributeCoasterTrack(vertices, pitch * 2.6),
        guide = sampled.map((p,i) => p.map((v,j) =>
          (sampled[mod(i-1,sampled.length)][j]+2*v+sampled[(i+1)%sampled.length][j])/4));
      for (const samples of [sampled,guide])
        for (const scale of scales)
          offer(coasterGuideCorners(samples,pitch*scale),radius,margin);
    }
  }
  return results.sort((a, b) => b.area + b.track.length * 3 - a.area - a.track.length * 3);
}

function coasterPlanArea(track) {
  return Math.abs(track.reduce((sum, a, i) => {
    const b = track[(i + 1) % track.length];
    return sum + a[0] * b[2] - b[0] * a[2];
  }, 0)) / 2;
}

// A smooth compact circuit gives a narrow or obstructed region a second chance at a dry station.
function* coasterOvalRoutes(outline, safe) {
  const center = outline.reduce(([x,z], p) => [x + p[0] / outline.length, z + p[1] / outline.length], [0,0]),
    [xx, xz, zz] = outline.reduce((sum, [x,z]) => {
      const a = x - center[0], b = z - center[1];
      return [sum[0] + a*a, sum[1] + a*b, sum[2] + b*b];
    }, [0,0,0]),
    axis = 0.5 * Math.atan2(2*xz, xx-zz), c = Math.cos(axis), s = Math.sin(axis),
    u = ([x,z]) => x*c + z*s, v = ([x,z]) => -x*s + z*c,
    us = outline.map(u), vs = outline.map(v), lowU = Math.min(...us), highU = Math.max(...us),
    lowV = Math.min(...vs), highV = Math.max(...vs), length = highU-lowU, width = highV-lowV;
  for (const scale of [0.79,0.67,0.55,0.43]) {
    const long = length * scale / 2, wide = width * scale / 2;
    if (long < 9 || wide < 5.2) continue;
    for (const [du,dv] of [[0,0],[-.13,0],[.13,0],[0,-.14],[0,.14],[-.13,-.14],[.13,.14],[-.13,.14],[.13,-.14]]) {
      const a = (lowU+highU)/2 + du*length, b = (lowV+highV)/2 + dv*width,
        corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) => {
          const x = a + u*long, z = b + v*wide;
          return [x*c - z*s,0,x*s + z*c];
        }), route = coasterPieceRoute(corners, Math.min(40, Math.max(4.8, wide * 0.83)), 4.8);
      if (route?.track.every(([x,,z]) => safe([x,z],1.38)))
        yield { ...route, area: coasterPlanArea(route.track) };
    }
  }
}

// A longer coaster makes a second pass through the infield rather than tracing the parcel once.
function coasterInfieldRoutes(outline, safe) {
  const bounds = (points) => [0, 1].map(axis => [Math.min(...points.map(q => q[axis])), Math.max(...points.map(q => q[axis]))]),
    directions = outline.map((a, i) => sub(outline[(i+1) % outline.length], a))
      .sort((a,b) => Math.hypot(...b)-Math.hypot(...a)),
    angle = Math.atan2(directions[0][1], directions[0][0]), c = Math.cos(angle), s = Math.sin(angle),
    [[x0,x1],[z0,z1]] = bounds(outline.map(([x,z]) => [x*c+z*s, -x*s+z*c])),
    width = x1-x0, depth = z1-z0, options = [];
  if (Math.min(width,depth) < 68 || width*depth < 6500) return options;
  for (const scale of [0.88, 0.78, 0.69]) for (const side of [-1, 1]) {
    const controls = [[-1,-1],[1,-1],[1,1],[0.34,1],[0.34,-0.30],[-0.34,-0.30],[-0.34,1],[-1,1]]
      .map(([u,v]) => {
        const x = (x0+x1+u*width*scale)/2, z = (z0+z1+side*v*depth*scale)/2;
        return [x*c-z*s,0,x*s+z*c];
      }),
      fit = coasterPieceRoute(controls, clamp(Math.min(width,depth)*0.28,16,40));
    if (!fit) continue;
    const { track } = fit;
    if (track.every(([x,,z]) => safe([x,z],1.65)))
      options.push({ ...fit, area: coasterPlanArea(track), infield: true });
  }
  return options;
}

function coasterStations(track, area, terrain, safe, clear, clearance, compact = false, minimum = 0, preferred = null) {
  const stationLength = Math.max(minimum, compact ? clamp(Math.sqrt(area)*0.15,8.6,13.8)
    : clamp(Math.sqrt(area)*(area<1800 ? 0.15 : 0.18),8.7,22.0)), half = stationLength / 2,
    candidates = [], count = track.length,
    actualStep = track.reduce((sum, p, i) => sum + coasterDistance(p, track[(i + 1) % count]), 0) / count;
  const step = count > 145 ? 3 : 2,
    indices = Array.from({length:Math.ceil(count/step)},(_,i)=>i*step);
  if (preferred != null && !indices.includes(preferred)) indices.push(preferred);
  for (const i of indices) {
    const [x,,z] = track[i], steps = Math.ceil((half + 1.75) / actualStep),
      a = track[mod(i - steps, count)], b = track[mod(i + steps, count)],
      [dx,dz] = [b[0]-a[0],b[2]-a[2]], axis = Math.atan2(dz,dx),
      line = [[a[0],a[2]],[b[0],b[2]]], drift = Math.max(...Array.from({length:2*steps+1}, (_,j) => {
        const [u,,v] = track[mod(i - steps + j,count)];
        return canalWalkDistance([u,v],line).distance;
      }));
    // The boarding platform belongs on an actual straight, including the rail at each end.
    if (drift > 0.018) continue;
    const terrainAtTrack = siteTerrainHeight(terrain,x,z),
      centerline = siteLine([x,z],axis),
      level = Math.max(terrainAtTrack + 1.23, ...[-half,-half/2,0,half/2,half].map(s => clearance(centerline(s)) + 0.10));
    if (level > terrainAtTrack + 2.75) continue;
    candidates.push({ i, axis, x, z, stationLength, level, drift, half });
  }
  const places = [];
  for (const candidate of candidates.sort((a,b)=>
    Number(b.i===preferred)-Number(a.i===preferred) || a.drift-b.drift || a.level-b.level).slice(0,34)) {
    const { i, axis, x, z, half } = candidate;
    if (places.some(previous => Math.min(mod(i-previous.i,count),mod(previous.i-i,count)) * actualStep < 12)) continue;
    for (const side of [-1,1]) {
      const at = (s, offset) => siteLine([x,z],axis,side*offset)(s),
        box = [-half,0,half].flatMap(s => [0.70,3.12].map(o => at(s,o)));
      if (!box.every(p => safe(p, 0.42) && clear(p,0.48))) continue;
      const level = Math.max(candidate.level, ...box.map(p => siteTerrainHeight(terrain,...p)+0.32));
      if (level > siteTerrainHeight(terrain,x,z)+2.75) continue;
      const station = at(0,1.95), threshold = at(-half+0.68,1.95),
        legal = (p,pad) => safe(p,0.16) && clear(p,pad),
        approach = [-half-3.8,-half-6.8,-half-9.8,half+5.5].flatMap(s => [1.95,3.55,5.2].map(o => at(s,o)))
          .filter(start => legal(start,0.52))
          .map(start => siteRideAccess(terrain, null, start, threshold, level+(compact ? 0.02 : 0.37), compact ? 1.35 : 1.45, legal)).find(Boolean);
      if (!approach) continue;
      places.push({ ...candidate, level, station, approach });
      break;
    }
    if (places.length >= 6) break;
  }
  return places;
}

// Integrate a slope that rounds into and out of a constant grade. Lift and drop can use different transitions.
function coasterRamp(t, entry, exit) {
  const blend = (u, w) => (u - w * Math.sin(Math.PI*u/w)/Math.PI) / 2;
  const area = 1 - (entry + exit) / 2;
  return (t < entry ? blend(t, entry) : t > 1-exit ? area - blend(1-t, exit) : t - entry/2) / area;
}

// Fit the vertical clearance as broad ramps. Sample the elevation independently of the
// horizontal alignment so a bridge, bank or threshold cannot bend an intended straight.
function coasterRailProfile(route, station, targets, limits, sections, gradeLimit) {
  const count = route.length, step = coasterDistance(route[0],route[1]),
    pinned = sections.map(kind => kind === 'station'),
    distance = i => Math.min(i,count-i)*step, baseLift = Array(count).fill(0);
  for (const [i,level] of limits.entries()) {
    if (pinned[i]) continue;
    const rise = level + 0.20 - targets[i];
    if (rise <= 0) continue;
    const reach = Math.max(8.5,3.5*rise+4.4), neighbors = Math.min(Math.floor(count/2),Math.ceil(reach/step));
    for (let j=-neighbors;j<=neighbors;j++) {
      const index = mod(i+j,count), increase = rise * coasterEase(1 - Math.abs(j)*step/reach);
      baseLift[index] = Math.max(baseLift[index],increase);
    }
  }
  const lift = baseLift.map((height,i) => {
    const before = baseLift[mod(i-2,count)] + 2*baseLift[mod(i-1,count)],
      after = 2*baseLift[(i+1)%count] + baseLift[(i+2)%count];
    return (3*height+before+after)/9;
  });
  const departure = station.half + 1.20;
  for (const scale of [1.07,1.32,1.62]) {
    const grades = targets.map((height,i) => pinned[i] ? station.level :
      height + scale*lift[i]*coasterEase((distance(i)-departure)/6.0));
    if (grades.some((y,i) => y < limits[i]-0.055 || Math.abs(y-grades[(i+1)%count]) >
        coasterDistance(route[i],route[(i+1)%count])*gradeLimit + 0.06)) continue;
    const track = [], parts = [];
    for (const [i,a] of route.entries()) {
      const b = route[(i+1)%count], steps = 3, y0=grades[mod(i-1,count)], y1=grades[i],
        y2=grades[(i+1)%count], y3=grades[(i+2)%count];
      for (let j=0;j<steps;j++) {
        const t=j/steps, t2=t*t, t3=t*t2, stationRun = Math.min(i+t,count-i-t)*step <= station.half+0.27,
          y = stationRun ? station.level :
            ((1-t)**3*y0 + (3*t3-6*t2+4)*y1 + (-3*t3+3*t2+3*t+1)*y2 + t3*y3)/6;
        track.push([a[0]+(b[0]-a[0])*t,y,a[2]+(b[2]-a[2])*t]);
        parts.push(sections[i]);
      }
    }
    return { track, sections:parts };
  }
  return null;
}

function coasterProfile(route, station, terrain, clearance) {
  const count = route.length, base = Array.from({ length: count }, (_,i) => route[(i+station.i)%count]),
    run = base.reduce((sum,p,i)=>sum+coasterDistance(p,base[(i+1)%count]),0), step = run/count,
    departure = station.half+1.2, returnAt = run-departure, brake = returnAt-clamp(run*.048, 6.5, 23),
    start = departure+clamp(run*.024,4,12), dropRun = clamp(run*.105,14.5,48),
    pointAt = distance => base[Math.round(clamp(distance/step,0,count-1))],
    turn = (from,to) => 1-coasterDistance(pointAt(from),pointAt(to)) / Math.max(1,to-from);
  // Seek the most direct early lift and drop alignments. A tight turn belongs on the course below the lift.
  const options = [0.245,0.29,0.215,0.335,0.185].map(ratio => {
    const crest = start+(brake-start)*ratio, valley = crest+dropRun;
    const height = Math.min(38,(crest-start)*0.49,dropRun*0.65,7+Math.sqrt(coasterPlanArea(base))*0.27);
    const rank = height - 21*Math.max(0,turn(start,crest)) - 17*Math.max(0,turn(crest,valley));
    return { crest, valley, height, rank };
  }).filter(q=>q.height>=3.8 && brake-q.valley>=11)
    .sort((a,b)=>b.rank-a.rank);
  if (!options.length) return null;
  const { crest, valley, height:peak } = options[0], valleyRise = Math.max(0.42,peak*0.045),
    pieces = [], add = (kind, from, to, low, high, entry=0.30, exit=0.30) =>
      pieces.push({ kind, from, to, low, high, entry, exit });
  add('station',0,departure,0,0);
  add('departure',departure,start,0,0);
  add('lift',start,crest,0,peak,0.18,0.16);
  add('first-drop',crest,valley,peak,valleyRise,0.22,0.37);
  const second = valley+(brake-valley)*0.10,
    hills = Math.min(3,Math.floor((brake-second)/34)),
    lap = (brake-second)/Math.max(1,hills), rise = peak*0.52;
  add('runout',valley,second,valleyRise,valleyRise);
  for (let i=0;i<hills;i++) {
    const mark = second+i*lap, top = mark+lap*[0.46,0.37,0.57][i],
      next = mark+lap, hill = Math.max(valleyRise+0.4,rise*[1,0.67,0.41][i]), end = i+1===hills ? 0 : valleyRise;
    add('camelback',mark,top,valleyRise,hill,0.40,0.43);
    add('descent',top,next,hill,end,0.33,0.40);
  }
  if (!hills) add('return',second,brake,valleyRise,0,0.47,0.47);
  add('brakes',brake,returnAt,0,0);
  add('station',returnAt,run,0,0);

  const targets = [], limits = [], kinds = [];
  let current = 0;
  for (const [i,[x,,z]] of base.entries()) {
    const distance = i*step, grade = siteTerrainHeight(terrain,x,z), needed = Math.max(grade+1.10,clearance([x,z]));
    while (distance>pieces[current].to) current++;
    const {kind, from,to,low,high,entry,exit} = pieces[current],
      y = station.level + low+(high-low)*coasterRamp((distance-from)/(to-from),entry,exit),
      fixed = kind === 'station';
    if ((fixed && needed > station.level+0.02) || needed > grade + Math.min(60,peak*1.49+10)) return null;
    kinds.push(kind);
    limits.push(needed);
    targets.push(y);
  }
  const profile = coasterRailProfile(base,station,targets,limits,kinds,0.96);
  return profile && { ...profile, peak };
}

// A constrained canal reach can supply the vertical rhythm. Keep the stations fixed and broad ramps over obstacles.
function coasterTerrainProfile(route, station, terrain, clearance, stackedArea = null, flipCrossing = false) {
  const count = route.length, base = Array.from({ length: count }, (_,i) => route[(i+station.i)%count]),
    distances = base.map((p,i) => coasterDistance(p,base[mod(i-1,count)])),
    run = distances.reduce((sum,n)=>sum+n,0), step = run/count, freeRun = run - 2*station.half - 2,
    peak = clamp(Math.min(freeRun*0.097, 6+Math.sqrt(stackedArea ?? coasterPlanArea(base))*0.25), 6.7, 39),
    phases = [[0,0],[.045,0],[.27,1],[.47,.13],[.68,.57],[.88,.08],[1,0]],
    targets = [], limits = [], kinds = [];
  for (const [i,[x,,z]] of base.entries()) {
    const s = (i >= count/2 ? i-count : i) * step, grade = siteTerrainHeight(terrain,x,z),
      needed = Math.max(grade+1.12,clearance([x,z])),
      fixed = Math.abs(s) <= station.half+0.86, t = clamp((i*step-station.half-1)/freeRun,0,1),
      phase = phases.findIndex(([end],j)=>j>0 && t<=end), [a,low] = phases[phase-1], [b,high] = phases[phase],
      y = station.level + peak*(low+(high-low)*coasterEase((t-a)/(b-a)));
    if (fixed && needed > station.level+0.02 || needed > grade + Math.min(62,peak*1.52+10)) return null;
    kinds.push(fixed ? 'station' : t<0.045 ? 'departure' : t<0.27 ? 'lift' : t<0.47 ? 'first-drop' :
      t<0.68 ? 'camelback' : t<0.88 ? 'descent' : 'brakes');
    limits.push(needed);
    targets.push(y);
  }
  let profile = coasterRailProfile(base,station,targets,limits,kinds,0.79);
  if (stackedArea && profile) profile = coasterStackedProfile(base,station,targets,limits,kinds,profile,flipCrossing);
  return profile && { ...profile, peak };
}

// Integrate the tangent through one full turn. Curvature enters and exits gradually, with a tighter crown.
const COASTER_LOOP_TEMPLATE = (() => {
  const pieces = 112, ramp = 0.12, rotation = TAU/(1-ramp), result = [[0,0,0]];
  function heading(t) {
    if (t > 1-ramp) return TAU - heading(1-t);
    return rotation*(t<ramp ? t/2-ramp*Math.sin(Math.PI*t/ramp)/TAU : t-ramp/2);
  }
  let x = 0, y = 0, height = 0;
  for (let i=0; i<pieces; i++) {
    const a = heading((i+0.5)/pieces), stride = (1+0.40*Math.cos(a))/pieces;
    x += stride*Math.cos(a);
    y += stride*Math.sin(a);
    height = Math.max(height,y);
    result.push([x,y,(i+1)/pieces]);
  }
  return result.map(([x,y,t])=>[x/height,y/height,t]);
})();

function coasterLoopCandidates(track, peak, safe, clearance, stationLength, sections) {
  const offered = [], edge = Math.ceil((stationLength/2+5)/1.64),
    desired = clamp(peak*0.61, 8.0, 17.5),
    forwardSpan = COASTER_LOOP_TEMPLATE.at(-1)[0],
    highest = Math.max(...track.map(p=>p[1]));
  if (track.length < 68 || peak < 9) return offered;
  for (let start=edge; start<track.length-edge-14; start+=4) {
    for (const steps of [24,20,17,15]) {
      const end = start+steps;
      if (end >= track.length-edge || sections.slice(start,end+1).some(kind => ['departure','lift','brakes'].includes(kind))) continue;
      const a = track[start], b = track[end], run = coasterDistance(a,b),
        center = [a[0],a[2]], axis = Math.atan2(b[2]-a[2],b[0]-a[0]),
        facing = [Math.cos(axis),0,Math.sin(axis)], side = [facing[2],0,-facing[0]],
        first = sub(track[start+1],track[start-1]), last = sub(track[end+1],track[end-1]),
        along = [dot(first,facing),dot(last,facing)];
      if (run < 25 || run < 1.50*steps || along[0] < 1 || along[1] < 1 || Math.abs(b[1]-a[1]) > run*0.23) continue;
      const entry = [dot(first,side)/along[0],first[1]/along[0]], exit = [dot(last,side)/along[1],last[1]/along[1]];
      if (Math.max(Math.abs(entry[0]),Math.abs(exit[0])) > 0.078 || Math.max(Math.abs(entry[1]),Math.abs(exit[1])) > 0.29) continue;
      const width = Math.min(run*0.19,7.2), height = Math.min(desired,(run - 15)/forwardSpan),
        centerLine = (s) => {
          const u = s/run, v = 1-u, t = coasterEase(u), A = run*u*v**3*(1+3*u), B = -run*v*u**3*(1+3*v),
            y = (1-t)*a[1]+t*b[1]+A*entry[1]+B*exit[1];
          return [center[0]+facing[0]*s+side[0]*(A*entry[0]+B*exit[0]),y,
            center[1]+facing[2]*s+side[2]*(A*entry[0]+B*exit[0])];
        };
      if (height < 7.8 || track.slice(start,end+1).some(([x,,z]) => canalWalkDistance([x,z],[center,[b[0],b[2]]]).distance > 0.26)) continue;
      for (const sign of [-1,1]) {
        const begin = 4.5, finish = begin+forwardSpan*height, data = [],
          add = (s,y,z) => {
            const point = centerLine(s);
            data.push([point[0]+side[0]*z,point[1]+y,point[2]+side[2]*z]);
          };
        for (let i=1; i<4; i++) add(begin*i/4,0,0);
        for (const [x,y,t] of COASTER_LOOP_TEMPLATE) add(begin+x*height,y*height,sign*width*coasterEase(t));
        const segments = Math.ceil(run-finish);
        for (let i=1;i<segments;i++) add(finish+(run-finish)*i/segments,0,sign*width*(1-coasterEase(i/segments)));
        // Site rises can put an attractive straight on top of the lift. Keep loop crowns below the crest.
        if (!data.every(([x,y,z]) => y <= highest - 0.25 && safe([x,z],1.14) && y >= clearance([x,z])-0.06)) continue;
        const rhythm = sections[start] === 'runout' || sections[start] === 'first-drop' ? 0 : 0.33;
        offered.push({ start,end,data,side,kind:'loop',rank: height - 8*rhythm - Math.abs(b[1]-a[1])*0.45 });
        break;
      }
    }
  }
  return offered.sort((a,b)=>b.rank-a.rank);
}

function coasterFrameField(track,hints,sections,stationLength) {
  const n = track.length, crest = Math.max(...track.map(p=>p[1])), horizontal = p => [p[0],0,p[2]],
    at = i => track[mod(i,n)], weight = [1,2,3,4,5,4,3,2,1];
  const raw = track.map((_, i) => {
    const forward = unit(sub(at(i+1),at(i-1))), [fx,,fz] = forward,
      reference = hints[i] ?? unit([fz,0,-fx]), along = dot(reference,forward),
      lateral = unit(reference.map((x,j)=>x-along*forward[j])), up = unit(cross(forward,lateral)),
      a = unit(horizontal(sub(at(i),at(i-3)))), b = unit(horizontal(sub(at(i+3),at(i)))),
      curvature = Math.atan2(a[0]*b[2]-a[2]*b[0],dot(a,b)),
      stationFade = coasterEase((Math.min(i,n-i)*1.1-stationLength/2-0.7)/8),
      kind = sections[i], slow = kind==='lift' || kind==='station' || kind==='brakes',
      velocity = slow ? 6.2 : Math.min(coasterTightTurnSpeed(at(i-2),at(i),at(i+2)),
        clamp(Math.sqrt(26+8*Math.max(0,crest-at(i)[1])),8,24)),
      bank = hints[i] ? 0 : clamp(Math.atan(velocity**2 * curvature / (9.81 * 3.3)),-0.87,0.87)
        * stationFade*(1-forward[1]**2);
    return { forward, lateral, up, bank, stationFade };
  });
  // Let the rail roll through the approach, with level platforms and a separate frame through each loop.
  return raw.map(({ forward, lateral, up, stationFade }, i) => {
    const bank = hints[i] ? 0 : stationFade * weight.reduce((sum, w, j) => sum + w * raw[mod(i + j - 4,n)].bank, 0) / 25,
      side = lateral.map((value,j) => value*Math.cos(bank)+up[j]*Math.sin(bank));
    return { forward, side, up: unit(cross(forward,side)) };
  });
}

function coasterTrackClears(track, safe, clearance, margin = 1.32) {
  const bins = new Map(), size = 4, count = track.length;
  for (const [[x,y,z],i] of track.map((p,i)=>[p,i])) {
    if (!safe([x,z],margin) || y<clearance([x,z])-0.16) return false;
    const u = Math.floor(x/size), v = Math.floor(z/size);
    for (let a=u-1;a<=u+1;a++) for (let b=v-1;b<=v+1;b++)
      if ((bins.get(`${a}/${b}`)??[]).some(([j,px,py,pz]) =>
        Math.min(i-j,count-i+j)>8 && Math.abs(y-py)<2.65 && Math.hypot(x-px,z-pz)<2.55)) return false;
    const key = `${u}/${v}`;
    if (!bins.has(key)) bins.set(key,[]);
    bins.get(key).push([i,x,y,z]);
  }
  return true;
}

// Compact turn pieces are short running sections. Slow the animation where
// the plan radius is tighter than the larger banked catalogue elements.
function coasterTightTurnSpeed(a, b, c) {
  const [x,,z] = sub(b,a), [u,,v] = sub(c,b), twiceArea = Math.abs(x*v-z*u);
  if (twiceArea < 1e-6) return Infinity;
  const radius = Math.hypot(x,z)*Math.hypot(u,v)*Math.hypot(x+u,z+v)/(2*twiceArea);
  return radius < 7.25 ? Math.sqrt(5.0*radius) : Infinity;
}

// Use the actual lift, running course, and brakes for the animated train's speed profile.
function siteCoasterTiming(track, sections) {
  const distances = [0], times = [0], count = track.length;
  for (let i=0;i<count;i++) distances.push(distances[i]+Math.hypot(...sub(track[(i+1)%count],track[i])));
  const total = distances.at(-1), liftEnd = sections.lastIndexOf('lift'),
    crest = track[Math.min(count-1,liftEnd+1)][1],
    drive = sections.lastIndexOf('departure'), brake = sections.indexOf('brakes'),
    speeds = track.map((p,i) => {
      const kind = sections[i];
      if (kind==='station') return 1.4;
      if (kind==='departure' || kind==='lift') return 3.2;
      const coast = clamp(Math.sqrt(Math.max(21,10.24+17.3*(crest-p[1])-0.12*Math.max(0,distances[i]-distances[liftEnd+1]))),4.5,26);
      if (kind!=='brakes') return kind === 'loop' || kind === 'corkscrew' ? coast : Math.min(coast,
        coasterTightTurnSpeed(track[mod(i-2,count)],p,track[(i+2)%count]));
      const room = distances[sections.lastIndexOf('brakes')+1]-distances[i];
      return Math.min(coast,Math.sqrt(1.4**2+6.7*room));
    });
  for (let i=count-1;i>=0;i--) {
    const next = speeds[(i+1)%count], length = distances[i+1]-distances[i];
    speeds[i] = Math.min(speeds[i],Math.sqrt(next**2+7.0*length));
  }
  for (let i=1;i<count;i++) {
    // Friction drives ease the train out of the station before it locks on to the chain.
    const length=distances[i]-distances[i-1];
    speeds[i]=Math.min(speeds[i],Math.sqrt(speeds[i-1]**2+(i<=drive+1 || i>brake ? 4.2 : 7)*length));
  }
  for (let i=0;i<count;i++)
    times.push(times[i]+2*(distances[i+1]-distances[i])/(speeds[i]+speeds[(i+1)%count]));
  return { distances,times,total,speeds };
}

const SITE_COASTER_CAR_PITCH = 1.82;

function siteCoasterCarCount(stationLength) {
  // The full train sits on the boarding straight with clearance at both ends.
  return clamp(1 + Math.floor((stationLength - 1.38 - 1.5) / SITE_COASTER_CAR_PITCH), 3, 7);
}

function siteCoasterFit(outline, terrain, clear, clearance = point => siteTerrainHeight(terrain,...point) + 1.1,
  supportClear = clear, supportMemberClear, design = null) {
  if (outline.length < 3) return null;
  const safe = coasterOutlineCheck(outline), pins = design?.pins ?? [], other = design?.other ?? 'auto';
  function contourRoutes(tight = false) {
    const edges = new Map();
    for (const route of coasterInsetRoutes(outline,safe,tight)) {
      if (!edges.has(route.edge)) edges.set(route.edge,[]);
      const nearby = edges.get(route.edge);
      if (nearby.length < 2) nearby.push(route);
    }
    const candidates = [...edges.values()];
    return [...candidates.map(q=>q[0]),...candidates.map(q=>q[1]).filter(Boolean)];
  }
  let best = null;
  function tryRoute({ track: route, area, infield = false, stacked = false, pieces, crossings: sketchedCrossings }, compact = false,
    preferred = null, flip = false) {
    const regular = coasterStations(route,area,terrain,safe,clear,clearance,compact,0,preferred),
      longer = compact && route.length >= 185 ? coasterStations(route,area,terrain,safe,clear,clearance,true,14,preferred) : [];
    for (const station of [...longer, ...regular]) {
      const profile = compact ? coasterTerrainProfile(route,station,terrain,clearance,stacked ? area : null,flip) :
        coasterProfile(route,station,terrain,clearance);
      if (!profile) continue;
      const {track:base, sections} = sampleCoasterPath(profile.track,compact ? 1.65 : 1.60,null,profile.sections);
      if (!coasterTrackClears(base,safe,clearance,compact ? 1.06 : 1.32)) continue;
      const allowed = kind => other === 'auto' || other === kind,
        wants = kind => allowed(kind) || pins.some(pin=>pin.kind === kind),
        loops = wants('loop') ? coasterLoopCandidates(base,profile.peak,safe,clearance,station.stationLength,sections) : [],
        screws = wants('corkscrew') ? coasterCorkscrewCandidates(base,profile.peak,safe,clearance,station.stationLength,sections) : [],
        candidates = compact ? [...screws,...loops] : [...loops,...screws],
        elements = candidates.filter(element=>allowed(element.kind)),
        combinations = [], maxLoops = Math.max(pins.length,Math.min(3,Math.max(1,Math.floor(base.length/78))));
      function extend(selected) {
        selected = selected.slice();
        for (const loop of elements) {
          if (selected.length >= maxLoops) break;
          if (selected.every(other=>coasterElementsApart(loop,other))) selected.push(loop);
        }
        return selected;
      }
      if (pins.length) {
        for (const {assigned,error} of coasterPinnedLayouts(pins,candidates,base)) {
          const extra = extend(assigned);
          if (extra.length > assigned.length) combinations.push({ layout:extra,error });
          combinations.push({ layout:assigned,error });
        }
      } else {
        for (const primary of [...elements.slice(0,3), ...(compact ? loops : screws).filter(element=>allowed(element.kind)).slice(0,2)]) {
          const layout = extend([primary]);
          combinations.push({ layout,error:0 });
          if (layout.length>1) combinations.push({ layout:[primary],error:0 });
        }
        combinations.push({ layout:[],error:0 });
      }
      for (const {layout,error} of combinations) {
        const path = [...base], kinds = [...sections], hints = Array(path.length).fill(null);
        for (const loop of [...layout].sort((a,b)=>b.start-a.start)) {
          path.splice(loop.start+1,loop.end-loop.start-1,...loop.data);
          kinds.splice(loop.start+1,loop.end-loop.start-1,...loop.data.map(()=>loop.kind));
          hints.splice(loop.start+1,loop.end-loop.start-1,...(loop.hints ?? loop.data.map(()=>loop.side)));
        }
        const sampled = sampleCoasterPath(path,1.04,hints,kinds), { track, length } = sampled;
        if (!coasterTrackClears(track,safe,clearance,compact ? 1.06 : 1.32)) continue;
        const crossings = coasterPlanCrossings(track);
        if (crossings.some(({ separation }) => separation < COASTER_CROSSING_CLEARANCE) || stacked && !crossings.length ||
            sketchedCrossings?.length && !coasterCrossingsMatch(sketchedCrossings,track,crossings)) continue;
        const frames = coasterFrameField(track,sampled.hints,sampled.sections,station.stationLength),
          structure = siteCoasterSupports(track,outline,terrain,supportClear,supportMemberClear,frames);
        if (!structure) continue;
        const high = Math.max(...track.map(p=>p[1])), low = Math.min(...track.map(p=>p[1])),
          height = Math.max(...track.map(([x,y,z])=>y-siteTerrainHeight(terrain,x,z))),
          score = area*.014 + length + layout.length*26 + (high-low)*1.75 + (infield ? 26 : 0) + (stacked ? 72 : 0) - error*8,
          corkscrews = layout.filter(({ kind }) => kind === 'corkscrew').length;
        if (!best || score>best.score) {
          best = { track, frames, sections:sampled.sections, structure, outline, infield, pieces,
            alignment:route, compact, stationIndex:station.i,
            cars:siteCoasterCarCount(station.stationLength), inversions:layout.length, corkscrews, crossings, stacked,
            approach:station.approach, station:station.station, stationAngle:station.axis, stationLength:station.stationLength, score, area,
            metrics:{ length,height,drop:high-low,inversions:layout.length } };
        }
        if (layout.length || !elements.length) return;
        break;
      }
      if (best?.area === area && !elements.length) return;
    }
  }
  if (design?.alignment) {
    const track = design.alignment.map(([x,z])=>[x,0,z]), overlaps = coasterPlanCrossings(track),
      route = { track, area:design.area ?? Math.max(coasterPlanArea(track),track.length*7),
        stacked:overlaps.length > 0, crossings:overlaps.map(crossing=>coasterCrossingPoint(track,crossing)) };
    if (!track.every(([x,,z])=>safe([x,z],1.06))) return null;
    tryRoute(route,route.stacked || design.compact,design.station);
    if (!best) tryRoute(route,true,design.station,route.stacked);
    return best;
  }
  if (design?.sketch) {
    const sketches = coasterSketchedRoutes(design.sketch,safe);
    for (const route of sketches) {
      for (const track of [route.track,route.track.slice().reverse()]) {
        const directed = { ...route,track };
        tryRoute(directed,route.stacked);
        if (!best) tryRoute(directed,true,null,route.stacked);
        if (best) return best;
      }
    }
    return null;
  }
  const routes = [...coasterInfieldRoutes(outline,safe).slice(0,3),...contourRoutes()];
  for (const route of coasterStackedRoutes(outline,safe)) {
    tryRoute(route,true);
    if (best?.stacked && best.inversions) return best;
  }
  // Try the longest contour and infield circuits before searching smaller envelopes.
  for (const route of routes) {
    tryRoute(route);
    if (best?.inversions && best.area >= route.area * 0.92) return best;
  }
  if (best && best.metrics.length >= 260) return best;
  for (const route of routes) {
    tryRoute(route,true);
    if (best?.inversions) return best;
  }
  if (!best) for (const route of coasterOvalRoutes(outline,safe)) {
    tryRoute(route,true);
    if (best) break;
  }
  // Try the tight contour in both directions so the lift and return can swap sides of a crossing.
  if (!best) for (const route of contourRoutes(true)) {
    tryRoute(route);
    if (!best) tryRoute({ ...route, track:[...route.track].reverse(),
      pieces:[...route.pieces].reverse().map(piece => ({ ...piece, turn:-piece.turn })) });
    if (best) break;
  }
  return best;
}
