'use strict';

// Study dimensions for visible load paths and site fit. The members are schematic.
function siteCoasterSupports(track, outline, terrain, clear, supportMemberClear = () => true, trackFrames) {
  const count = track.length, at = i => track[mod(i, count)],
    stations = [0],
    frames = trackFrames ?? track.map((p, i) => {
      const forward = unit(sub(at(i + 1), at(i - 1))), side = unit([forward[2], 0, -forward[0]]);
      return { forward, side, up: cross(forward, side) };
    });
  for (let i = 0; i < count; i++) stations.push(stations[i] + Math.hypot(...sub(at(i + 1), at(i))));
  const run = stations[count], distance = (a, b) => mod(stations[b] - stations[a], run),
    ground = ([x, z]) => siteTerrainHeight(terrain, x, z), plan = ([x, , z]) => [x, z],
    move = (p, direction, size) => p.map((coordinate, i) => coordinate + direction[i] * size),
    spine = track.map((p, i) => move(p, frames[i].up, -0.70));
  if (run < 45) return null;

  const nearbyRail = siteDistrictIndex(track.map((a, i) => {
    const b = at(i + 1), delta = sub(b, a);
    return { a, delta, length2: dot(delta, delta), i, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
      minZ: Math.min(a[2], b[2]), maxZ: Math.max(a[2], b[2]) };
  }), 7);

  function member(a, b, width, role, from, to = from) {
    const length = Math.hypot(...sub(b, a));
    if (length < 0.05) return { a, b, width, role };
    const padding = width / 2, radius = 1.06 + padding, steps = Math.max(2, Math.ceil(length / 1.35)),
      arc = distance(from, to);
    for (let step = 0; step <= steps; step++) {
      const p = drawingMix(a, b, step / steps), [x, y, z] = p;
      if (!siteInsideOutline([x, z], outline) || y < ground([x, z]) + Math.min(0.07, padding)) return null;
      for (const segment of nearbyRail({ minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius })) {
        // Allow a short connection to this coil of track. A separate lower or crossing rail must still clear the steel.
        if (distance(from, segment.i) <= arc + 2.45 || distance(mod(segment.i + 1, count), from) <= 2.45) continue;
        const offset = sub(p, segment.a), t = segment.length2 > 1e-7 ? clamp(dot(offset, segment.delta) / segment.length2, 0, 1) : 0;
        if (Math.hypot(...move(offset, segment.delta, -t)) < radius) return null;
      }
    }
    return supportMemberClear(a, b, padding) ? { a, b, width, role } : null;
  }

  const tried = new Map(), clearPad = ([x,z], width) => clear([x,z], width*Math.SQRT1_2) &&
    [-0.5,0.5].every(dx => [-0.5,0.5].every(dz => siteInsideOutline([x+dx*width,z+dz*width],outline)));
  function fitPier(index, width, footingWidth, height) {
    const [x,,z] = spine[index], y = ground([x,z]);
    if (!clearPad([x,z], footingWidth)) return null;
    const post = member([x,y+0.22,z], spine[index], width, 'leg', index);
    return post ? { index, feet:[[x,y,z]], footingWidth, kind:'tubular pier', members:[post], height } : null;
  }

  function fitBent(index) {
    if (tried.has(index)) return tried.get(index);
    const center = spine[index], frame = frames[index], level = center[1], height = level - ground(plan(center));
    let result = null;
    if (height >= 0.26 && height <= 48 && Math.abs(frame.forward[1]) < 0.85 && frame.up[1] > 0.38) {
      // A single tubular pier is enough to express the low bays. If it would
      // pass through a lower run or block the ground, try a straddling frame.
      const footingWidth = clamp(0.96 + height*0.078, 0.96, 3.85);
      if (height <= 7.1 && Math.abs(frame.forward[1]) < 0.68 && frame.up[1] > 0.63) {
        result = fitPier(index, clamp(0.30+height*.038,0.32,0.60), footingWidth, height);
        if (result) {
          tried.set(index, result);
          return result;
        }
      }
      const axis = unit([frame.forward[0], 0, frame.forward[2]]), side = [axis[2], 0, -axis[0]],
        tower = height > 10.2, leg = clamp(0.30 + height * 0.020, 0.31, 1.08),
        brace = Math.max(0.12, leg * 0.39), cap = Math.max(0.26, leg * 1.08),
        spread = tower ? Math.max(2.45, height * 0.19) : Math.max(1.1, height * 0.21),
        depth = tower ? Math.max(1.6, height * 0.125) : 0,
        shape = tower ? [[-1, -1], [-1, 1], [1, 1], [1, -1]] : [[0, -1], [0, 1]],
        capWidth = tower ? 0.78 : Math.min(0.78, spread * 0.65), capDepth = tower ? 0.44 : 0;
      for (const widening of [1, 1.32, 1.67]) {
        const positions = shape.map(([along, across]) => plan(move(move(center, axis, along * depth * widening),
          side, across * spread * widening)));
        if (!positions.every(point => clearPad(point,footingWidth))) continue;
        const feet = positions.map(([x, z]) => [x, ground([x, z]), z]),
          bases = feet.map(([x, y, z]) => [x, y + 0.22, z]),
          heads = shape.map(([along, across]) => move(move(center, axis, along * capDepth), side, across * capWidth)),
          rises = bases.map((point) => level - point[1]), maxRise = Math.max(...rises), minRise = Math.min(...rises);
        if (minRise < 0.06 || maxRise > (tower ? 47.8 : 11.25) || maxRise - minRise > Math.max(2.6, maxRise * 0.25)) continue;
        const members = bases.map((base, i) => member(base, heads[i], leg, 'leg', index));
        if (tower) {
          // The tapered steel tower opens up below the high track. Wide bays have triangulated braces.
          const tiers = clamp(Math.ceil(maxRise / 11.8), 1, 4),
            rings = Array.from({ length: tiers + 1 }, (_, layer) => bases.map((base, i) =>
              drawingMix(base, heads[i], (layer + 0.15) / (tiers + 0.15))));
          for (let layer = 0; layer < tiers; layer++) {
            const low = rings[layer], high = rings[layer + 1], top = layer + 1 === tiers;
            for (let corner = 0; corner < 4; corner++) {
              const next = (corner + 1) % 4, advance = (corner + layer) % 2 === 0;
              members.push(member(high[corner], high[next], top ? cap : brace, top ? 'cap' : 'brace', index));
              members.push(member(low[advance ? corner : next], high[advance ? next : corner], brace, 'brace', index));
            }
          }
          members.push(member(drawingMix(heads[0], heads[1], 0.5), drawingMix(heads[2], heads[3], 0.5), cap, 'cap', index));
        } else {
          members.push(member(heads[0], heads[1], cap, 'cap', index));
          if (minRise > 5.2) {
            const knees = bases.map((point, i) => drawingMix(point, heads[i], 0.62));
            members.push(member(knees[0], move(center, side, -capWidth * 0.32), brace, 'brace', index),
              member(knees[1], move(center, side, capWidth * 0.32), brace, 'brace', index));
          }
        }
        if (members.every(Boolean)) {
          result = { index, feet, footingWidth, kind: tower ? 'braced tower' : 'portal', members, height: maxRise };
          break;
        }
      }
    }
    tried.set(index, result);
    return result;
  }

  function fitSpan(start, finish) {
    const { index } = start, end = finish.index, steps = mod(end - index, count), length = distance(index, end),
      chord = Math.hypot(...sub(plan(spine[index]), plan(spine[end]))),
      invert = Array.from({ length: steps + 1 }, (_, i) => frames[mod(index + i, count)].up[1]).some(y => y < 0.15);
    if (length <= 16.3 && !invert) return false;
    if (chord > 36 || length > (invert ? 71 : 42)) return null;

    // Transfer spans carry the rail between two fitted bearings. A double lower chord follows an inversion's outside.
    const divisions = Math.ceil(length / 3.85),
      nodes = Array.from({ length: divisions + 1 }, (_, i) => mod(index + Math.round(steps * i / divisions), count)),
      targetDepth = invert ? clamp(length*0.027,0.88,1.58) : clamp(length*0.066,0.9,2.6);
    for (const ratio of [1, 0.76, 0.58]) {
      const depth = targetDepth * ratio;
      if (depth < Math.min(1.15, chord / 22)) continue;
      const geometry = nodes.map((n, i) => {
        const fade = Math.min(1, i * 0.72, (divisions - i) * 0.72), lower = move(spine[n], frames[n].up, -depth * fade),
          side = frames[n].side;
        return { index: n, spine: spine[n], left: move(lower, side, -0.48 * fade), right: move(lower, side, 0.48 * fade) };
      });
      const members = [];
      for (let i = 1; i < geometry.length; i++) {
        const a = geometry[i - 1], b = geometry[i], chordWidth = clamp(0.23 + length * 0.004, 0.25, 0.55),
          webWidth = chordWidth * 0.43;
        const advance = i % 2 !== 0;
        for (const side of ['left', 'right']) {
          members.push(member(a[side], b[side], chordWidth, 'chord', a.index, b.index));
          if (advance ? i > 1 : i < divisions)
            members.push(member(advance ? a.spine : a[side], advance ? b[side] : b.spine, webWidth, 'web', a.index, b.index));
        }
        if (i < divisions && i % 2 === 0) members.push(member(b.left, b.right, webWidth, 'web', b.index));
        if (members.includes(null)) break;
      }
      if (members.every(Boolean)) return { index, end, steps, length, depth, members };
    }
    return null;
  }

  const bents = [], hasFreePads = (bent, others = bents) => others.every(other => {
    if (other.index === bent.index) return true;
    const gap = (bent.footingWidth + other.footingWidth) / 2 + 0.16;
    return bent.feet.every(([x, , z]) => other.feet.every(([px, , pz]) => Math.abs(x - px) >= gap || Math.abs(z - pz) >= gap));
  }), stationIndex = (target) => {
    const s = mod(target, run);
    let lo = 0, hi = count;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (stations[mid] <= s) lo = mid;
      else hi = mid;
    }
    return lo;
  }, countGoal = Math.max(5, Math.round(run / 12.6));
  for (let slot = 0; slot < countGoal; slot++) {
    const target = run * slot / countGoal;
    for (const offset of [0, -1.8, 1.8, -3.6, 3.6]) {
      const index = stationIndex(target + offset);
      if (bents.some(bent => Math.min(distance(bent.index, index), distance(index, bent.index)) < 5.45)) continue;
      const bent = fitBent(index);
      if (!bent || !hasFreePads(bent)) continue;
      bents.push(bent);
      break;
    }
  }
  if (bents.length < 4) return null;
  bents.sort((a, b) => a.index - b.index);
  const spans = [];
  for (let i = 0; i < bents.length; i++) {
    const a = bents[i], b = bents[(i + 1) % bents.length], span = fitSpan(a, b);
    if (span) spans.push(span);
    if (span !== null) continue;
    // Rescue a long gap by trying bearings inside it before rejecting the route.
    const length = distance(a.index, b.index);
    let found = false;
    for (const fraction of [0.5, 0.36, 0.64, 0.25, 0.75]) {
      const index = stationIndex(stations[a.index] + length * fraction);
      if (distance(a.index, index) < 5.45 || distance(index, b.index) < 5.45) continue;
      const bent = fitBent(index);
      if (!bent || !hasFreePads(bent)) continue;
      const first = fitSpan(a, bent);
      if (first === null || fitSpan(bent, b) === null) continue;
      if (first) spans.push(first);
      bents.splice(i + 1, 0, bent);
      found = true;
      break;
    }
    if (!found) return null;
  }
  // Refine the accepted bearings in place so a quieter frame cannot change the track alignment.
  // Retain triangulated bearings at transfer trusses and where a post would obstruct the ground or another rail.
  const transferBearings = new Set(spans.flatMap(({ index,end }) => [index,end])),
    footing = height => clamp(0.58 + height*0.035, 0.64, 1.60),
    widthByRole = { leg:0.84, brace:0.77, cap:0.85, chord:0.84, web:0.75 },
    slimmerMembers = members => members.map(item => ({ ...item, width:item.width*widthByRole[item.role] })),
    refined = bents.map(bent => ({ ...bent, footingWidth:Math.min(bent.footingWidth,footing(bent.height)),
      members:slimmerMembers(bent.members) }));
  for (const [i,bent] of bents.entries()) {
    const { index } = bent, center = spine[index], { forward,up } = frames[index],
      height = center[1]-ground(plan(center));
    if (transferBearings.has(index) || height < 0.26 || height > 16 || Math.abs(forward[1]) >= 0.66 || up[1] <= 0.66) continue;
    const pier = fitPier(index,clamp(0.24+height*0.021,0.27,0.56),footing(height),height);
    if (pier && hasFreePads(pier,refined)) refined[i] = pier;
  }
  return { bents:refined, spans:spans.map(span => ({ ...span, members:slimmerMembers(span.members) })) };
}
