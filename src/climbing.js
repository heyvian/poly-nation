'use strict';

// Share the dock-reserved outdoor wall between the massing and detailed assemblies.
function drawExteriorClimbing(mesh, model, cutY) {
  const { mark, sector, box, line, ringPoint } = mesh, floorH = modelFloorPitch(model);
  const climbing = model.feature.climbing;
  if (climbing) {
    const c = climbing,
      lo = c.angle - c.half,
      hi = c.angle + c.half,
      face = rgb('#baaa91'),
      holdColors = ['#ae6a59', '#537e94', '#d5ac56', '#81749c', '#719879'].map(rgb),
      rgen = random(model.seed ^ 0x6acd9b7);
    mark('Climbing_Ground_Approach');
    sector(model.R + 0.02, model.R + 3.8, lo, hi, -0.19, 0.19, rgb('#bfae9c'));
    for (let f = 0; f < model.layers.length && f * floorH < c.height; f++) {
      const y = f * floorH + 0.08,
        hgt = Math.min(floorH, c.height - y, cutY - y);
      if (hgt <= 0) continue;
      mark(`Climbing_L${f + 1}_Wall`);
      sector(model.R + 0.015, c.face, lo, hi, y, hgt, face);
      mark(`Climbing_L${f + 1}_Holds`);
      const rows = 7,
        cols = Math.max(1, Math.floor(c.width / 0.68));
      for (let j = 0; j < rows; j++)
        for (let k = 0; k < cols; k++) {
          const a = lo + ((hi - lo) * (k + 0.5 + (rgen() - 0.5) * 0.64)) / cols,
            rad = c.face + 0.045,
            h = y + 0.25 + j * 0.52 + rgen() * 0.18;
          if (h + 0.2 > y + hgt) continue;
          box(
            rad * Math.cos(a),
            h,
            rad * Math.sin(a),
            0.13 + rgen() * 0.13,
            0.1 + rgen() * 0.1,
            0.1,
            a,
            holdColors[(j + k * 2) % holdColors.length]
          );
        }
      mark(`Climbing_L${f + 1}_Route_Lines`);
      for (let k = 1; k < Math.max(2, Math.floor(c.width / 2.2)); k++) {
        const a = lo + ((hi - lo) * k) / Math.max(2, Math.floor(c.width / 2.2));
        line(
          ringPoint(c.face + 0.015, a, y + 0.08),
          ringPoint(c.face + 0.015, a, y + hgt - 0.03),
          rgb('#8b8276')
        );
      }
    }
    if (cutY >= c.height) {
      mark('Climbing_Top_Anchors');
      for (let k = 0; k < Math.max(1, Math.floor(c.width / 2.2)); k++) {
        const a = lo + ((hi - lo) * (k + 0.5)) / Math.max(1, Math.floor(c.width / 2.2));
        box(
          (c.face + 0.04) * Math.cos(a),
          c.height - 0.2,
          (c.face + 0.04) * Math.sin(a),
          0.16,
          0.12,
          0.12,
          a,
          rgb('#776b60')
        );
      }
    }
  }
}

const atriumClimbs = new WeakMap();
const CLIMB_ROUTE_COLORS = ['#be6558', '#477d9c', '#d2a54d', '#827099', '#5d8c72'].map(rgb);

// The protected volume includes guards and the space occupied by people using
// the approaches. Stair heights follow their flights, not just the two openings.
function atriumClimbClearance(model) {
  const r = model.r, deck = f => buildStorey(model, f).base,
    bridges = (model.circulation.bridges ?? []).map(bridge => ({
      ...bridge, bottom: deck(bridge.f) - atriumBridgeDepth(r, bridge), top: deck(bridge.f) + 1.95
    })),
    stairs = (model.circulation.stairs ?? []).map(stair => ({
      ...stair, ...atriumStairAngles(stair), low: deck(stair.f - 1), high: deck(stair.f)
    })),
    lookouts = (model.siteCanalLookouts ?? []).filter(q => q.type !== 'dock').map(q => ({
      ...q, corners: [q.start, q.end].flatMap(a => [0, q.depth].map(d => canalLookoutPoint(q, a, d, 0)))
    }));
  return (angle, y, inner, outer, half) => {
    for (const b of bridges) {
      if (y < b.bottom - 0.95 || y > b.top + 0.50) continue;
      const edges = [angle - half, angle, angle + half].flatMap(a =>
        [inner, outer].map(d => d * Math.cos(a - b.heading)));
      if (Math.min(...edges) < b.offset + b.width / 2 + 0.9 &&
          Math.max(...edges) > b.offset - b.width / 2 - 0.9) return false;
    }
    for (const q of stairs) {
      if (outer < r - q.width - 1.00 || y < q.low - 1.0 || y > q.high + 2.45) continue;
      const center = (q.top + q.bottom) / 2, reach = half + 0.94 / r,
        delta = Math.atan2(Math.sin(angle - center), Math.cos(angle - center)),
        mid = center + delta, extent = Math.abs(q.top - q.bottom) / 2 + q.half;
      if (Math.abs(delta) > extent + reach) continue;
      const head = a => q.high + (q.low - q.high) * clamp((a - q.start) / (q.end - q.start), 0, 1),
        ends = [head(mid - reach), head(mid + reach)];
      if (y >= Math.min(...ends) - 1.0 && y <= Math.max(...ends) + 2.45) return false;
    }
    if (lookouts.length && y > deck(1) - 1 && y < deck(1) + 2.55) {
      for (const a of [angle - half, angle, angle + half]) for (const distance of [inner, (inner + outer) / 2, outer]) {
        if (lookouts.some(({ corners }) => [0, 2].every(axis => {
          const values = corners.map(p => p[axis]), value = distance * (axis ? Math.sin(a) : Math.cos(a));
          return value >= Math.min(...values) - 1.0 && value <= Math.max(...values) + 1.0;
        }))) return false;
      }
    }
    return true;
  };
}

function atriumClimbPadClear(model, pad, clear) {
  const { angle, inner, outer, half, y } = pad, r = model.r, plan = model.sitePlan,
    g = model.greenhouse, paths = g.approaches.map(ends => ({ ends, width: g.width / 2 + 0.88 }));
  if (inner < g.ringRadius + g.width / 2 + 0.90 ||
      !clear(angle, y, inner, outer, half) || !clear(angle, y + 2.0, inner, outer, half)) return false;
  if (plan?.canalAtrium) for (const landing of [plan.canalAtrium.portal, plan.canalAtrium.otherPortal].filter(Boolean)) {
    const local = ([x, z]) => {
      const dx = x - plan.position[0], dz = z - plan.position[1], c = Math.cos(plan.angle), s = Math.sin(plan.angle);
      return [dx * c + dz * s, -dx * s + dz * c];
    };
    const [x, , z] = landing.point(0, 0.3);
    paths.push({ ends: [local(landing.approach), local(landing.dry)], width: 1.85 },
      { ends: [local(landing.dry), local([x, z])], width: 1.85 });
  }
  for (let i = -3; i <= 3; i++) {
    const a = angle + half * i / 3;
    for (const d of [inner, (inner + outer) / 2, outer, r - 0.5]) {
      const point = [d * Math.cos(a), d * Math.sin(a)];
      if (paths.some(({ ends, width }) => canalWalkDistance(point, ends).distance < width)) return false;
      if (plan?.water?.overlaps([plan.position[0] + d * Math.cos(a + plan.angle),
        plan.position[1] + d * Math.sin(a + plan.angle)], 0.52)) return false;
    }
  }
  return true;
}

function atriumClimbSlice(model, angle, width, y, height, amplitude, phase) {
  const t = y / height, lean = Math.sin(Math.PI * t), meander =
    amplitude * lean * (0.72 * Math.sin(t * TAU + phase) + 0.28 * Math.sin(2 * t * TAU - phase));
  return { angle: angle + meander / (model.r - 2.2), y,
    radius: model.r - 2.12 - lean * (0.45 + 0.38 * Math.sin(2 * t * TAU + phase)),
    width: width * (0.87 + 0.13 * Math.cos(t * TAU * 1.55)) };
}

// Fit a continuous route from a dry pad. Inspect the whole profile, and cap
// it before a bridge, stair or outlook when a longer profile cannot fit.
function planAtriumClimbing(model) {
  if (atriumClimbs.has(model)) return atriumClimbs.get(model);
  const requested = model.climbWidth ?? model.feature.climbing?.width;
  if (!requested || !model.greenhouse || model.r < 8.2) return null;
  const r = model.r, base = buildStorey(model, 0).base + 0.035,
    height = Math.min(19.8, model.roofPlan.y - base - 1.10),
    widths = [...new Set([clamp(requested * 0.36, 1.65, 3.6), 1.65])],
    clear = atriumClimbClearance(model), heat = atriumHeatLayout(model),
    corners = Math.ceil(TAU * (r - 2.2) / 1.25);
  if (height < 2.1) return null;
  let best = null, score = -Infinity;
  for (const width of widths) {
    for (let i = 0; i < corners; i++) {
      const angle = model.greenhouse.axis + (i + .5) * TAU / corners,
        pad = { angle, inner: r - 4.65, outer: r - 1.24, y: base, half: (width / 2 + 1.0) / (r - 3.1) };
      if (!atriumClimbPadClear(model, pad, clear)) continue;
      for (const phase of [0.3, 1.85, 3.45, 4.95]) {
        const amplitude = Math.min(3.7, 0.24 * height, 0.20 * r), count = Math.ceil(height / 0.32), rows = [];
        for (let j = 0; j <= count; j++) {
          const slice = atriumClimbSlice(model, angle, width, height * j / count, height, amplitude, phase);
          slice.y += base;
          const half = (slice.width / 2 + 0.38) / slice.radius;
          if (!clear(slice.angle, slice.y, slice.radius - 0.91, slice.radius + 0.69, half)) break;
          rows.push(slice);
        }
        if (rows.length < 5) continue;
        // Take the pipe sleeves through a real Infinite Rinse wall at a free service height.
        const service = heat.map(({ base: y, bays }, f) => {
          const a = rows.find(q => q.y >= y + 1.55);
          if (!a || a.y > y + 1.9 || rows.at(-1).y < y + 2.3 ||
              !bays.some(b => angDist(a.angle, b.angle) <= (b.to - b.from) / 2 - 0.47 / r) ||
              !clear(a.angle, a.y + 0.23, a.radius + 0.29, r, (a.width / 2 + 0.30) / r)) return null;
          return { f, at: a, y };
        }).filter(Boolean);
        const reach = rows.at(-1).y - base, spread = Math.max(...rows.map(q => angDist(angle, q.angle))) * (r - 2.2),
          rank = reach + 0.71 * width + 0.24 * spread + (service.length ? 1.25 : 0) + 0.12 * service.length;
        if (rank > score) {
          best = { pad, rows, base, top: rows.at(-1).y, width, service: service[0] ?? null };
          score = rank;
        }
      }
    }
  }
  atriumClimbs.set(model, best);
  return best;
}

// Cut only the ends of bed rows that touch the new belay pad.
function atriumClimbBeds(model, beds, axis) {
  const wall = planAtriumClimbing(model);
  if (!wall) return beds;
  const { angle, half, inner, outer } = wall.pad, c = Math.cos(axis), s = Math.sin(axis),
    footprint = [inner - 0.18, outer + 0.16].flatMap(r => [angle - half, angle, angle + half].map(a =>
      [r * Math.cos(a - axis), r * Math.sin(a - axis)])),
    along = footprint.map(p => p[0]), across = footprint.map(p => p[1]),
    lo = Math.min(...along), hi = Math.max(...along), near = Math.min(...across), far = Math.max(...across);
  return beds.flatMap(b => {
    const x = c * b.x + s * b.z, z = -s * b.x + c * b.z;
    if (z + b.width / 2 <= near || z - b.width / 2 >= far || x + b.depth / 2 <= lo || x - b.depth / 2 >= hi)
      return [b];
    return [[-b.depth / 2, lo - x], [hi - x, b.depth / 2]].filter(([a, b]) => b - a >= 0.55)
      .map(([a, end]) => ({ ...b, x: b.x + (a + end) / 2 * c, z: b.z + (a + end) / 2 * s, depth: end - a }));
  });
}

// The climbing face leans and wanders in plan. A separate back frame carries
// the panels, and the heat branch stays tucked behind the holds.
function drawAtriumClimbing(mesh, model, cutY) {
  const wall = planAtriumClimbing(model);
  if (!wall) return;
  const { pad, top, rows, service } = wall, { mark, quad, tri, sector, ringPoint, box } = mesh,
    visible = rows.filter(q => q.y <= cutY), deck = rgb('#b7a18e'), steel = rgb('#4f6763'),
    panels = ['#8a9e91', '#aab0a0', '#879b9d', '#a58d78', '#788f8a', '#9ba899'].map(rgb),
    point = (q, u, offset = 0) => ringPoint(q.radius + offset + 0.17 * (1 - Math.abs(u)), q.angle + u * q.width / (2 * q.radius), q.y),
    bands = [-1, -0.44, 0, 0.48, 1], anchorColor = rgb('#b39a68'),
    rng = random(model.seed ^ 0x66a21cf);
  if (visible.length < 2) return;
  if (visible.length < rows.length && cutY - visible.at(-1).y > 0.015) {
    const a = visible.at(-1), b = rows[visible.length], t = (cutY - a.y) / (b.y - a.y);
    visible.push({ y: cutY, angle: a.angle + (b.angle - a.angle) * t,
      radius: a.radius + (b.radius - a.radius) * t, width: a.width + (b.width - a.width) * t });
  }
  mark('Climbing_Atrium_Belay_Deck_Surface', 'Padded belay bay off the perimeter walk');
  sector(pad.inner, pad.outer, pad.angle - pad.half, pad.angle + pad.half, pad.y - 0.03, 0.04, deck);
  mark('Climbing_Atrium_Wall', 'Faceted indoor climbing wall');
  for (let i = 1; i < visible.length; i++) {
    const a = visible[i - 1], b = visible[i];
    for (let j = 0; j < bands.length - 1; j++) {
      const u = bands[j], v = bands[j + 1], p = point(a, u), q = point(a, v), r = point(b, v), s = point(b, u),
        tone = (Math.floor(i / 4) + 3 * j) % panels.length;
      tri(p, q, s, panels[tone]);
      tri(q, r, s, panels[(tone + Number(i % 4 === 0)) % panels.length]);
      quad(point(a, u, .18), point(b, u, .18), point(b, v, .18), point(a, v, .18), panels[0]);
    }
    for (const side of [-1, 1]) {
      const corners = [point(a, side), point(a, side, .18), point(b, side, .18), point(b, side)];
      quad(...(side > 0 ? corners : corners.reverse()), panels[2]);
    }
  }
  for (const [q, end] of [[visible[0], false], [visible.at(-1), true]]) for (let j = 1; j < bands.length; j++) {
    const u = bands[j - 1], v = bands[j], corners = [point(q, u), point(q, v), point(q, v, .18), point(q, u, .18)];
    quad(...(end ? corners : corners.reverse()), panels[2]);
  }
  mark('Climbing_Atrium_Back_Frame', 'Side posts, crossrails and slab-edge ties');
  const clear = atriumClimbClearance(model),
    levels = model.layers.slice(1).map((_, f) => buildStorey(model, f + 1).base - 0.15);
  for (let i = 1; i < visible.length; i++) {
    const a = visible[i - 1], b = visible[i];
    for (const side of [-0.87, 0.87]) drawAssemblyMember(mesh, point(a, side, .24), point(b, side, .24), .11, steel);
    if (i % 4 === 0 || i === visible.length - 1)
      drawAssemblyMember(mesh, point(b, -.87, .24), point(b, .87, .24), .095, steel);
    const bearing = levels.find(y => y >= a.y && y < b.y);
    if (bearing !== undefined && clear(b.angle, bearing, b.radius + 0.22, model.r + 0.075, 0.25 / model.r))
      drawAssemblyMember(mesh, point(b, 0, .28), ringPoint(model.r + .075, b.angle, bearing), .15, steel);
  }
  mark('Climbing_Atrium_Holds', 'Five coloured lines and larger volumes');
  for (let i = 2; i < visible.length; i++) {
    const q = visible[i];
    if (q.y > cutY - 0.20) break;
    for (let j = 0; j < 5; j++) {
      const u = (j - 2) * 0.35 + (rng() - .5) * .21, [x, y, z] = point(q, u, -.048),
        size = 0.08 + rng() * 0.13 + Number((i + j * 3) % 19 === 0) * .095;
      box(x, y - size * .43, z, size, size * .86, size * .74, q.angle + 0.3 * rng(), CLIMB_ROUTE_COLORS[(j + Math.floor(i / 9)) % 5]);
    }
  }
  if (cutY >= top) {
    mark('Climbing_Atrium_Top_Anchors', 'Top-rope anchors at the end of each lane');
    const q = rows.at(-2);
    for (const side of [-.69, 0, .69]) {
      const p = point(q, side, -.10);
      drawAssemblyMember(mesh, point(q, side, .16), p, .095, steel);
      drawAtriumServiceTube(mesh, [p, [p[0], p[1] - .13, p[2]]], .145, anchorColor);
    }
  }
  if (service && service.at.y + 0.68 <= cutY) {
    mark('Climbing_Atrium_Heat_Pipes', 'Infinite Rinse supply and return in the climbing wall frame');
    for (const [i, side] of [-0.89, 0.89].entries()) {
      const inlet = service.at, offset = 0.43 + 0.11 * i, path = visible
        .filter(q => q.y >= inlet.y + 0.46 + 0.16 * i && q.y <= top - 0.34);
      if (!path.length) continue;
      const a = inlet.angle + side * inlet.width / (2 * inlet.radius),
        port = ringPoint(model.r + 0.11, a, inlet.y + i * .23),
        bend = point({ ...inlet, y: port[1] }, side, offset + .16), d = i ? 0.15 : 0.24;
      drawAtriumServiceTube(mesh, [port, bend, ...path.map(q => point(q, side, offset))], d, ATRIUM_HEAT_PALETTE[i ? 1 : 0]);
      drawAtriumServiceTube(mesh, [port, ringPoint(model.r - 0.13, a, port[1])], d + .09, ATRIUM_HEAT_FLANGE);
      for (let j = 1; j < path.length; j += 7)
        drawAssemblyMember(mesh, point(path[j], side, offset), point(path[j], side, .20), .072, steel);
    }
  }
}
