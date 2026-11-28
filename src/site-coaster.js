'use strict';

function coasterInsetRoutes(outline) {
  const [minX, maxX] = [Math.min(...outline.map(p => p[0])), Math.max(...outline.map(p => p[0]))],
    [minZ, maxZ] = [Math.min(...outline.map(p => p[1])), Math.max(...outline.map(p => p[1]))],
    pitch = Math.max(1.9, Math.sqrt((maxX - minX) * (maxZ - minZ) / 7800)),
    cols = Math.ceil((maxX - minX) / pitch), rows = Math.ceil((maxZ - minZ) / pitch), stride = cols + 1,
    edges = outline.map((point, i) => [point, outline[(i + 1) % outline.length]]),
    safe = (p, margin) => siteInsideOutline(p, outline) &&
      edges.every(edge => canalWalkDistance(p, edge).distance >= margin), results = [];
  for (const margin of [3.15, 4.8, 7.1]) {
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
      let edge = first, vertices = [];
      for (;;) {
        edge.visited = true;
        vertices.push([minX + edge.from % stride * pitch, minZ + Math.floor(edge.from / stride) * pitch]);
        if (edge.to === first.from) break;
        edge = byStart.get(edge.to)?.find(candidate => !candidate.visited);
        if (!edge) { vertices = []; break; }
      }
      if (vertices.length < 16) continue;
      const soften = points => points.map((p, i) => {
        const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length],
          sample = p.map((value, j) => value * 0.46 + 0.27 * (a[j] + b[j]));
        return safe(sample, 1.55) ? sample : p;
      });
      for (let i = 0; i < 8; i++) vertices = soften(vertices);
      const track = distributeCoasterTrack(vertices.map(([x,z]) => [x,0,z]), 2.35);
      if (track.length < 35 || track.some(([x,,z]) => !safe([x,z], 1.34))) continue;
      const area = Math.abs(track.reduce((sum, a, i) => {
        const b = track[(i + 1) % track.length];
        return sum + a[0] * b[2] - b[0] * a[2];
      }, 0)) / 2;
      if (area < 140) continue;
      results.push({ track, area, safe });
    }
  }
  return results.sort((a, b) => b.area + b.track.length * 3 - a.area - a.track.length * 3);
}

function siteAdaptiveCoaster(outline, terrain, clear, clearance, supportClear) {
  let best = null;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]),
    ground = p => siteTerrainHeight(terrain, ...p), position = p => [p[0], p[2]];
  for (const { track, area, safe } of coasterInsetRoutes(outline).slice(0, 6)) {
    const count = track.length, local = (i, shift = 0) => track[mod(i + shift, count)],
      candidates = [];
    for (let i = 0; i < count; i += 2) {
      const p = local(i), a = local(i, -2), b = local(i, 2), axis = Math.atan2(b[2] - a[2], b[0] - a[0]),
        chord = dist(a, b), p2 = siteLine(position(p), axis, 0), curvature = canalWalkDistance(position(p), [position(a), position(b)]).distance;
      if (chord < 7.3 || curvature > 0.67) continue;
      const level = Math.max(ground(position(p)) + 1.15, ...[-3.4, 0, 3.4].map(s => clearance(p2(s))));
      if (level > ground(position(p)) + 2.35) continue;
      for (const sign of [-1, 1]) {
        const place = (s, across) => siteLine(position(p), axis, across * sign)(s);
        const footprint = [-3.6, 0, 3.6].flatMap(s => [0.6, 2.64].map(o => place(s, o)));
        if (!footprint.every(p => safe(p, 0.54) && clear(p, 0.52))) continue;
        const station = place(0,1.65), threshold = place(-3.08,1.65),
          legal = (p, pad) => siteInsideOutline(p, outline) && clear(p, pad),
          access = [-9, -12, -15, 8, 11].flatMap(s => [1.65, 3.5, 5.8].map(o => place(s, o)))
            .map(start => siteRideAccess(terrain, null, start, threshold, level - 0.02, 1.35, legal)).find(Boolean);
        if (access) {
          candidates.push({ i, axis, station, approach: access, level, rank: curvature * 3 + Math.abs(level - ground(station)) });
          break;
        }
      }
    }
    for (const station of candidates.sort((a,b)=>a.rank-b.rank).slice(0, 8)) {
      const path = Array.from({ length: count }, (_, i) => local(station.i, i)), run = count * 2.35,
        peak = clamp(0.090 * run, 10.5, 32.5),
        distance = path.map((p, i) => dist(p, path[mod(i - 1, count)])),
        elevations = path.map((p, i) => {
          const t = i / count, envelope = clamp(Math.min(i, count - i) / 7, 0, 1),
            lift = Math.sin(Math.PI * clamp((t - 0.065) / 0.42, 0, 1)) ** 3,
            second = Math.sin(Math.PI * clamp((t - 0.47) / 0.47, 0, 1)) ** 3;
          const grade = ground(position(p)) + 1.16,
            style = peak * (lift + 0.55 * second + 0.11 * Math.sin(TAU * t * 3) ** 2);
          return Math.max(clearance(position(p)), grade, station.level + envelope * style);
        });
      for (let i = 0; i < 2 * count; i++) {
        const j = i % count, before = mod(j - 1, count);
        elevations[j] = Math.max(elevations[j], elevations[before] - distance[j] * 0.59);
      }
      for (let i = 2 * count - 1; i >= 0; i--) {
        const j = i % count, after = (j + 1) % count;
        elevations[j] = Math.max(elevations[j], elevations[after] - distance[after] * 0.59);
      }
      if (Math.max(...[-1,0,1].map(i => elevations[mod(i,count)])) > station.level + 0.36) continue;
      const rail = path.map(([x,,z],i) => [x,elevations[i],z]), loops = [];
      for (const part of [0.27, 0.57, 0.73, 0.40, 0.84]) {
        if (loops.length >= clamp(Math.round(run / 105), 1, 4)) break;
        let winner = null;
        for (const shift of [0, -3, 3, -7, 7, -11, 11]) {
          const start = Math.round(count * part) + shift;
          for (const length of [12, 10, 8, 7]) {
            const end = start + length;
            if (start < 6 || end > count - 7 || loops.some(loop => loop.start - 4 < end && loop.end + 4 > start)) continue;
            if (dist(rail[start], rail[end]) < length * 1.92) continue;
            const points = siteCoasterInversion(rail, outline, clearance, start, end);
            if (points) { winner = { start, end, points }; break; }
          }
          if (winner) break;
        }
        if (winner) loops.push(winner);
      }
      for (const loop of loops.sort((a,b)=>b.start-a.start))
        rail.splice(loop.start + 1, loop.end - loop.start - 1, ...loop.points);
      const spaced = distributeCoasterTrack(rail), structure = siteCoasterSupports(spaced, outline, terrain, supportClear);
      if (!structure || spaced.some(([x,y,z]) => !safe([x,z],1.10) || y < clearance([x,z]) - 0.22)) continue;
      const score = area * 0.085 + spaced.length + loops.length * 18;
      if (!best || score > best.score) best = { track: spaced, structure, outline, inversions: loops.length, approach: station.approach,
        station: station.station, stationAngle: station.axis, score, area };
      // This outline has already found a dry station and a continuous clearance envelope.
      break;
    }
    if (best && best.area >= area * 0.93) break;
  }
  return best;
}
