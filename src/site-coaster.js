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

// Carry the upright direction of the underlying route through an inversion as the rail is resampled.
function sampleCoasterPath(path, spacing, hints = null) {
  const lengths = [0];
  for (let i = 0; i < path.length; i++) lengths.push(lengths.at(-1) + Math.hypot(...sub(path[(i + 1) % path.length], path[i])));
  const length = lengths.at(-1), count = Math.ceil(length / spacing), track = [], frames = [];
  let from = 0;
  for (let i = 0; i < count; i++) {
    const station = length * i / count;
    while (lengths[from + 1] <= station + 1e-9 && from + 1 < path.length) from++;
    const next = (from + 1) % path.length, span = lengths[from + 1] - lengths[from],
      blend = span > 1e-9 ? clamp((station - lengths[from]) / span, 0, 1) : 0;
    track.push(drawingMix(path[from], path[next], blend));
    if (hints) frames.push(hints[from] && hints[next] ? unit(drawingMix(hints[from], hints[next], blend)) : hints[from] ?? hints[next]);
  }
  return { track, length, hints: frames };
}

function distributeCoasterTrack(path, spacing = 1.10) {
  return sampleCoasterPath(path, spacing).track;
}

// A periodic cubic spline rounds the raster corners and keeps tangents continuous across the station seam.
function smoothCoasterPath(path, spacing = 1.1) {
  const result = [], count = path.length;
  for (let i = 0; i < count; i++) {
    const a = path[mod(i - 1, count)], b = path[i], c = path[(i + 1) % count], d = path[(i + 2) % count],
      steps = Math.max(2, Math.ceil(Math.hypot(...sub(b, c)) / spacing));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t,
        weights = [(1-t)**3, 3*t3-6*t2+4, -3*t3+3*t2+3*t+1, t3];
      result.push(b.map((_, k) => (weights[0] * a[k] + weights[1] * b[k] + weights[2] * c[k] + weights[3] * d[k]) / 6));
    }
  }
  return result;
}

// Trace inset circuits through the arms of a drawn outline. Smooth before testing the clearance margin.
function coasterInsetRoutes(outline, safe, turnFactor = 0.11) {
  const [minX, maxX] = [Math.min(...outline.map(p => p[0])), Math.max(...outline.map(p => p[0]))],
    [minZ, maxZ] = [Math.min(...outline.map(p => p[1])), Math.max(...outline.map(p => p[1]))],
    pitch = Math.max(1.9, Math.sqrt((maxX - minX) * (maxZ - minZ) / 7800)),
    turningRun = clamp(Math.sqrt((maxX - minX) * (maxZ - minZ)) * turnFactor, 7.0, 11.8),
    cols = Math.ceil((maxX - minX) / pitch), rows = Math.ceil((maxZ - minZ) / pitch), stride = cols + 1,
    results = [];
  if (cols < 4 || rows < 4) return results;
  for (const margin of [4.6, 7.1, 10.1]) {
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
      const track = distributeCoasterTrack(smoothCoasterPath(distributeCoasterTrack(vertices, turningRun)), 1.65),
        area = coasterPlanArea(track);
      if (area > 105 && track.length > 27 && track.every(([x,,z]) => safe([x,z], 1.28))) results.push({ track, area });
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
        curve = value => Math.sign(value) * Math.abs(value) ** 0.70,
        footprint = Array.from({ length: 96 }, (_, i) => {
          const t = TAU * i / 96, x = a + long * curve(Math.cos(t)), z = b + wide * curve(Math.sin(t));
          return [x*c - z*s, 0, x*s + z*c];
        });
      if (!footprint.every(([x,,z]) => safe([x,z],1.38))) continue;
      const track = distributeCoasterTrack(smoothCoasterPath(distributeCoasterTrack(footprint, 5.5)), 1.65);
      yield { track, area: coasterPlanArea(track) };
    }
  }
}

function coasterStations(track, area, terrain, safe, clear, clearance) {
  const stationLength = clamp(Math.sqrt(area) * 0.15, 8.6, 13.8), half = stationLength / 2,
    candidates = [], count = track.length,
    actualStep = track.reduce((sum, p, i) => sum + coasterDistance(p, track[(i + 1) % count]), 0) / count;
  for (let i = 0; i < count; i += count > 145 ? 3 : 2) {
    const [x,,z] = track[i], steps = Math.ceil(half / actualStep),
      a = track[mod(i - steps, count)], b = track[mod(i + steps, count)],
      [dx,dz] = [b[0]-a[0],b[2]-a[2]], axis = Math.atan2(dz,dx),
      errors = [-steps, steps].map(shift => {
        const [u,,v] = track[mod(i + shift, count)];
        const [px,pz] = siteLine([x,z],axis)(shift*actualStep);
        return Math.hypot(px-u,pz-v);
      }), drift = Math.max(...errors);
    if (drift > 1.18) continue;
    const terrainAtTrack = siteTerrainHeight(terrain,x,z),
      centerline = siteLine([x,z],axis),
      level = Math.max(terrainAtTrack + 1.23, ...[-half,-half/2,0,half/2,half].map(s => clearance(centerline(s)) + 0.10));
    if (level > terrainAtTrack + 2.75) continue;
    candidates.push({ i, axis, x, z, stationLength, level, drift, half });
  }
  const places = [];
  for (const candidate of candidates.sort((a,b)=>a.drift-b.drift || a.level-b.level).slice(0, 34)) {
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
          .map(start => siteRideAccess(terrain, null, start, threshold, level-0.02, 1.35, legal)).find(Boolean);
      if (!approach) continue;
      places.push({ ...candidate, level, station, approach });
      break;
    }
    if (places.length >= 6) break;
  }
  return places;
}

function coasterProfile(route, station, terrain, clearance) {
  const count = route.length, base = Array.from({ length: count }, (_,i) => route[(i+station.i)%count]),
    distances = base.map((p,i) => coasterDistance(p,base[mod(i-1,count)])),
    run = distances.reduce((sum,n)=>sum+n,0), step = run/count, freeRun = run - 2*station.half - 2,
    peak = clamp(Math.min(freeRun*0.097, 6+Math.sqrt(coasterPlanArea(base))*0.25), 6.7, 39),
    phases = [[0,0],[.045,.10],[.25,1],[.43,.15],[.60,.68],[.76,.12],[.88,.31],[1,0]],
    track = [], grades = [], limits = [], pinned = [];
  for (const [i,[x,,z]] of base.entries()) {
    const s = (i >= count/2 ? i-count : i) * step,
      align = 1 - coasterEase((Math.abs(s) - station.half - 0.8) / 8.2),
      [straightX,straightZ] = siteLine([station.x,station.z],station.axis)(s),
      px = x+(straightX-x)*align, pz = z+(straightZ-z)*align,
      grade = siteTerrainHeight(terrain,px,pz), needed = Math.max(grade+1.12,clearance([px,pz])),
      fixed = Math.abs(s) <= station.half+0.86, t = clamp((i*step-station.half-1)/freeRun,0,1),
      phase = phases.findIndex(([end],j)=>j>0 && t<=end), [a,low] = phases[phase-1], [b,high] = phases[phase],
      y = station.level + peak*(low+(high-low)*coasterEase((t-a)/(b-a)));
    if (fixed && needed > station.level+0.02 || needed > grade + Math.min(62,peak*1.52+10)) return null;
    pinned.push(fixed);
    limits.push(needed);
    grades.push(fixed ? station.level : Math.max(y,needed + (needed > y ? 0.32 : 0.08)));
    track.push([px,0,pz]);
  }
  // Raise neighboring samples gently where the rider envelope crosses a canal, path or building.
  for (const direction of [1,-1]) for (let i=0; i<2*count; i++) {
    const j = mod(direction*i,count), k = mod(j-direction,count), limit = coasterDistance(track[j],track[k])*0.71;
    if (!pinned[j]) grades[j] = Math.max(grades[j],grades[k]-limit);
  }
  for (let pass=0; pass<4; pass++) {
    const filtered = grades.map((y,i) => pinned[i] ? station.level :
      Math.max(limits[i]+0.06, 0.58*y + 0.21*(grades[mod(i-1,count)]+grades[(i+1)%count])));
    grades.splice(0,count,...filtered);
  }
  if (grades.some((y,i) => Math.abs(y-grades[(i+1)%count]) > coasterDistance(track[i],track[(i+1)%count])*0.76+0.06)) return null;
  return { track:smoothCoasterPath(track.map(([x,,z],i)=>[x,grades[i],z])), peak };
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

function coasterLoopCandidates(track, peak, safe, clearance, stationLength) {
  const offered = [], edge = Math.ceil((stationLength/2+5)/1.64),
    desired = clamp(peak*0.61, 8.0, 17.5),
    forwardSpan = COASTER_LOOP_TEMPLATE.at(-1)[0],
    highest = Math.max(...track.map(p=>p[1]));
  if (track.length < 68 || peak < 9) return offered;
  for (let start=edge; start<track.length-edge-14; start+=4) {
    for (const steps of [24,20,17,15]) {
      const end = start+steps;
      if (end >= track.length-edge) continue;
      const a = track[start], b = track[end], run = coasterDistance(a,b),
        center = [a[0],a[2]], axis = Math.atan2(b[2]-a[2],b[0]-a[0]),
        facing = [Math.cos(axis),0,Math.sin(axis)], side = [facing[2],0,-facing[0]],
        first = sub(track[start+1],track[start-1]), last = sub(track[end+1],track[end-1]),
        along = [dot(first,facing),dot(last,facing)];
      if (run < 25 || run < 1.50*steps || along[0] < 1 || along[1] < 1 || Math.abs(b[1]-a[1]) > run*0.23) continue;
      const entry = [dot(first,side)/along[0],first[1]/along[0]], exit = [dot(last,side)/along[1],last[1]/along[1]];
      if (Math.max(Math.abs(entry[0]),Math.abs(exit[0])) > 0.36 || Math.max(Math.abs(entry[1]),Math.abs(exit[1])) > 0.34) continue;
      const width = Math.min(run*0.19,7.2), height = Math.min(desired,(run - 12)/forwardSpan),
        centerLine = (s) => {
          const u = s/run, t2 = u*u, t3 = t2*u, A = run*(t3-2*t2+u), B = run*(t3-t2),
            y = a[1]*(2*t3-3*t2+1)+b[1]*(3*t2-2*t3)+A*entry[1]+B*exit[1];
          return [center[0]+facing[0]*s+side[0]*(A*entry[0]+B*exit[0]),y,
            center[1]+facing[2]*s+side[2]*(A*entry[0]+B*exit[0])];
        };
      if (height < 7.8 || track.slice(start,end+1).some(([x,,z]) => canalWalkDistance([x,z],[center,[b[0],b[2]]]).distance > 2.25)) continue;
      for (const sign of [-1,1]) {
        const begin = 3.1, finish = begin+forwardSpan*height, data = [],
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
        const progress = start/track.length, rhythm = Math.min(Math.abs(progress-.42),Math.abs(progress-.76));
        offered.push({ start,end,data,side,rank: height - 8*rhythm - Math.abs(b[1]-a[1])*0.45 });
        break;
      }
    }
  }
  return offered.sort((a,b)=>b.rank-a.rank);
}

function coasterFrameField(track,hints,stationLength) {
  const n = track.length, frame = [], horizontal = p => [p[0],0,p[2]],
    at = i => track[mod(i,n)];
  for (let i=0;i<n;i++) {
    const forward = unit(sub(at(i+1),at(i-1))), [fx,,fz] = forward,
      reference = hints[i] ?? unit([fz,0,-fx]), along = dot(reference,forward),
      lateral = unit(reference.map((x,j)=>x-along*forward[j])), up = unit(cross(forward,lateral)),
      a = unit(horizontal(sub(at(i),at(i-3)))), b = unit(horizontal(sub(at(i+3),at(i)))),
      curvature = Math.atan2(a[0]*b[2]-a[2]*b[0],dot(a,b)),
      stationFade = coasterEase((Math.min(i,n-i)*1.1-stationLength/2-0.7)/8),
      bank = hints[i] ? 0 : clamp(curvature*1.44,-0.77,0.77)*stationFade*(1-forward[1]**2),
      side = lateral.map((x,j)=>x*Math.cos(bank)+up[j]*Math.sin(bank));
    frame.push({ forward, side, up:unit(cross(forward,side)) });
  }
  return frame;
}

function coasterTrackClears(track, safe, clearance) {
  const bins = new Map(), size = 4, count = track.length;
  for (const [[x,y,z],i] of track.map((p,i)=>[p,i])) {
    if (!safe([x,z],1.06) || y<clearance([x,z])-0.16) return false;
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

function siteCoasterFit(outline, terrain, clear, clearance = point => siteTerrainHeight(terrain,...point) + 1.1,
  supportClear = clear, supportMemberClear) {
  if (outline.length < 3) return null;
  const safe = coasterOutlineCheck(outline), routes = coasterInsetRoutes(outline,safe).slice(0,5);
  let best = null;
  function tryRoute({ track: route, area }) {
    for (const station of coasterStations(route,area,terrain,safe,clear,clearance)) {
      const profile = coasterProfile(route,station,terrain,clearance);
      if (!profile) continue;
      const base = distributeCoasterTrack(profile.track,1.65);
      if (!coasterTrackClears(base,safe,clearance)) continue;
      const loops = coasterLoopCandidates(base,profile.peak,safe,clearance,station.stationLength),
        combinations = [], maxLoops = Math.min(3,Math.max(1,Math.floor(base.length/78)));
      for (const primary of loops.slice(0,4)) {
        const selected = [primary];
        for (const loop of loops) {
          if (selected.length >= maxLoops) break;
          if (selected.every(other=>loop.start>other.end+9 || loop.end<other.start-9)) selected.push(loop);
        }
        combinations.push(selected);
        if (selected.length>1) combinations.push([primary]);
      }
      combinations.push([]);
      for (const layout of combinations) {
        const path = [...base], hints = Array(path.length).fill(null);
        for (const loop of [...layout].sort((a,b)=>b.start-a.start)) {
          path.splice(loop.start+1,loop.end-loop.start-1,...loop.data);
          hints.splice(loop.start+1,loop.end-loop.start-1,...loop.data.map(()=>loop.side));
        }
        const sampled = sampleCoasterPath(path,1.10,hints), { track, length } = sampled;
        if (!coasterTrackClears(track,safe,clearance)) continue;
        const frames = coasterFrameField(track,sampled.hints,station.stationLength),
          structure = siteCoasterSupports(track,outline,terrain,supportClear,supportMemberClear,frames);
        if (!structure) continue;
        const high = Math.max(...track.map(p=>p[1])), low = Math.min(...track.map(p=>p[1])),
          height = Math.max(...track.map(([x,y,z])=>y-siteTerrainHeight(terrain,x,z))),
          score = area*.045 + length + layout.length*31 + (high-low)*1.35;
        if (!best || score>best.score) best = { track, frames, structure, outline, inversions:layout.length,
          approach:station.approach, station:station.station, stationAngle:station.axis, stationLength:station.stationLength, score, area,
          metrics:{ length,height,drop:high-low,inversions:layout.length } };
        if (layout.length || !loops.length) return;
        break;
      }
      if (best?.area === area && !loops.length) return;
    }
  }
  for (const route of routes) {
    tryRoute(route);
    if (best && best.area>=route.area*.92 && best.inversions) return best;
  }
  // A second rounding radius can shift a straight run without abandoning a larger usable footprint.
  if (!best || !best.inversions && best.metrics.length >= 150) {
    for (const route of coasterInsetRoutes(outline,safe,0.085).slice(0,3)) {
      tryRoute(route);
      if (best?.inversions) return best;
    }
  }
  if (best) return best;
  for (const route of coasterOvalRoutes(outline,safe)) {
    tryRoute(route);
    if (best) break;
  }
  return best;
}
