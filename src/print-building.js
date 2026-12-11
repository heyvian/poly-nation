'use strict';

// Fabrication volumes share the model datum. Each occupied cell contributes only
// its exposed faces, so slab edges, dock sockets and panel rebates form one shell.
function printBuildingCells(columns, rows, levels, point, hasCell, clockwise = false, wrapRows = false) {
  const triangles = [];
  const quad = (a, b, c, d) => {
    if (clockwise) triangles.push([a, b, c], [a, c, d]);
    else triangles.push([a, c, b], [a, d, c]);
  };
  const active = (i, j, k) =>
    i >= 0 && i < columns && k >= 0 && k < levels && (wrapRows || j >= 0 && j < rows) &&
    hasCell(i, wrapRows ? mod(j, rows) : j, k);
  for (let i = 0; i < columns; i++)
    for (let j = 0; j < rows; j++)
      for (let k = 0; k < levels; k++) {
        if (!active(i, j, k)) continue;
        const a = point(i, j, k), b = point(i + 1, j, k), c = point(i + 1, j + 1, k), d = point(i, j + 1, k),
          e = point(i, j, k + 1), f = point(i + 1, j, k + 1), g = point(i + 1, j + 1, k + 1), h = point(i, j + 1, k + 1);
        if (!active(i, j, k - 1)) quad(a, b, c, d);
        if (!active(i, j, k + 1)) quad(e, h, g, f);
        if (!active(i, j - 1, k)) quad(a, e, f, b);
        if (!active(i + 1, j, k)) quad(b, f, g, c);
        if (!active(i, j + 1, k)) quad(c, g, h, d);
        if (!active(i - 1, j, k)) quad(d, h, e, a);
      }
  return triangles;
}

function printBuildingStations(start, end, spacing, features = []) {
  const fixed = [start, ...features.filter((point) => point > start + 1e-7 && point < end - 1e-7), end]
    .sort((a, b) => a - b)
    .filter((point, i, list) => !i || point - list[i - 1] > 1e-7);
  const output = [start];
  for (let i = 1; i < fixed.length; i++) {
    const a = fixed[i - 1], b = fixed[i], count = Math.ceil((b - a) / spacing);
    for (let j = 1; j < count; j++) output.push(a + (b - a) * j / count);
    output.push(b);
  }
  return output;
}

function printBuildingRotate(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return ([x, y, z]) => [c * x + s * y, -s * x + c * y, z];
}

function printBuildingLocalAxis(radius, angle, elevation) {
  const rotate = printBuildingRotate(angle), [x, y] = printPolar(radius, angle);
  return (point) => {
    const [dx, dy, z] = rotate(point);
    return [dx + x, dy + y, z + elevation];
  };
}

const printDockHalfWidth = ({ mm, clearance }) => (mm(MODULE.width) - clearance) / 2;

// The assembly cassette seats on a near-full-width tongue. Keep the narrower
// connection in the other studies, which show the individual construction pieces.
function printKitSocket(ctx) {
  const { minWall, clearance } = ctx;
  return { depth: 2.8 * minWall, half: ctx.detail === 'assembly' ? .95 * printDockHalfWidth(ctx) : 1.8 * minWall, height: minWall,
    roof: minWall, allowance: clearance / 2 };
}

function printDockSocketRim({ model, mm, minWall, clearance }, socket) {
  return Math.max(mm(model.r) + minWall, mm(model.R) - socket.depth - clearance);
}

function printFloorBounds(ctx, floor) {
  const { model, mm, minWall, clearance } = ctx, top = mm(buildStorey(model, floor).base),
    socket = printKitSocket(ctx),
    socketTop = top - socket.roof, socketBottom = socketTop - socket.height - clearance;
  return { top, socketTop, socketBottom, bottom: Math.min(top - mm(model.slabThickness), socketBottom - minWall) };
}

function printBaseDatum(ctx) {
  const { model, mm, minWall } = ctx, plan = model.sitePlan;
  const lower = Math.min(printFloorBounds(ctx, 0).bottom - minWall, -2 * minWall);
  if (!plan) return lower;
  const terrain = Array.from({ length: 24 }, (_, i) => TAU * i / 24).flatMap((angle) =>
    [0, model.R / 2, model.R, model.R + MODULE.depth + 2.5].map((radius) =>
      mm(model.siteGroundAt(radius * Math.cos(angle), radius * Math.sin(angle)))));
  const canal = printBuildingCanal(ctx);
  return Math.min(lower, Math.max(-ctx.limit * 0.60, Math.min(...terrain, canal ?? Infinity) - minWall));
}

function printBuildingCanal(ctx) {
  const { model, mm } = ctx, plan = model.sitePlan;
  if (!plan?.water.overlaps(plan.position, model.R + MODULE.depth + 3)) return null;
  const depth = clamp(Number($('siteCanalDepth')?.value) || 2, 0.5, 8);
  return mm(plan.water.level - plan.foundation - depth);
}

function printBuildingWet(model, x, z) {
  const plan = model.sitePlan;
  if (!plan) return false;
  const [east, north] = plan.position, c = Math.cos(plan.angle), s = Math.sin(plan.angle);
  return plan.water.overlaps([east + c * x - s * z, north + s * x + c * z]);
}

// Use the base tiles to show the canal cut and foundation datum around the ring.
function printBuildingTerrain(ctx, outer) {
  const { model, mm, limit, minWall } = ctx, metres = mm(1),
    mate = Math.max(mm(model.feature.ride.towerRadius + 1.8), minWall * 4),
    floor = printFloorBounds(ctx, 0), datum = printBaseDatum(ctx),
    canalBed = printBuildingCanal(ctx),
    count = Math.ceil(2 * outer / Math.min(218, limit - 2)),
    cuts = Array.from({ length: count + 1 }, (_, i) => outer * (2 * i / count - 1)),
    spacing = Math.max(minWall * 2, Math.min(5, mm(1)));
  const top = (x, y, wet) => {
    const radius = Math.hypot(x, y),
      terrain = model.siteGroundAt ? mm(model.siteGroundAt(x / metres, -y / metres)) : 0,
      contact = radius < mm(model.R + 0.65) ? Math.min(terrain, floor.bottom) : terrain;
    return wet && canalBed != null ? Math.max(datum + minWall, canalBed)
      : Math.max(datum + minWall, Math.min(contact, datum + limit * 0.80));
  };
  for (let row = 0; row < count; row++)
    for (let col = 0; col < count; col++) {
      const xs = printBuildingStations(cuts[col], cuts[col + 1], spacing, [-mate, mate]),
        ys = printBuildingStations(cuts[row], cuts[row + 1], spacing, [-mate, mate]),
        inside = (i, j) => {
          const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
          return Math.hypot(x, y) < outer && (Math.abs(x) >= mate || Math.abs(y) >= mate);
        },
        surface = xs.map((x) => ys.map((y) => top(x, y, printBuildingWet(model, x / metres, -y / metres)))),
        triangles = printBuildingCells(xs.length - 1, ys.length - 1, 1,
          (i, j, k) => [xs[i], ys[j], k ? surface[i][j] : datum], inside);
      const id = `base-${row + 1}-${col + 1}`;
      if (triangles.length) ctx.add(id, 'Base', `Base tile ${row + 1}.${col + 1}`, triangles,
        { notes: [canalBed != null ? 'The terrain relief leaves a recessed canal.' : 'Print the flat underside on the bed.',
          'Arrange the numbered tiles in rows and leave the square mast seat open.'] });
    }
}

// Split large rings into bed-sized sectors. Prefer seams between bay centres to keep sockets intact.
function printBuildingRingCuts(ctx) {
  const { model, limit, mm } = ctx, R = mm(model.R),
    facet = model.coreEnvelope === 'faceted' ? R / Math.cos(Math.PI / model.slotN) : R,
    pitch = TAU / model.slotN,
    target = Math.min(Math.PI / 2, 2 * Math.asin(Math.min(0.8, (limit - 9) / (2 * facet)))),
    bayStep = Math.floor(target / pitch),
    desired = Math.ceil(TAU / target);
  if (2 * facet < limit - 2) return [0, TAU];
  if (bayStep < 1) return Array.from({ length: desired + 1 }, (_, i) => TAU * i / desired);
  const wedges = Math.ceil(model.slotN / bayStep);
  return Array.from({ length: wedges + 1 }, (_, i) => pitch / 2 + Math.floor(i * model.slotN / wedges) * pitch);
}

// A dry tile only touching another at a corner would create a shared vertical
// edge with four faces. Trim that pinch before exposing the floor surfaces.
function printSeparateDryCorners(cells, wrapped) {
  const rows = cells[0].length;
  let trimmed;
  do {
    trimmed = false;
    for (let i = 1; i < cells.length; i++) for (let j = Number(!wrapped); j < rows; j++) {
      const previous = mod(j - 1, rows),
        a = cells[i - 1][previous], b = cells[i - 1][j], c = cells[i][previous], d = cells[i][j];
      const pinch = a.insideSlab && d.insideSlab && !b.insideSlab && !c.insideSlab ? a
        : b.insideSlab && c.insideSlab && !a.insideSlab && !d.insideSlab ? b : null;
      if (!pinch) continue;
      pinch.insideSlab = false;
      trimmed = true;
    }
  } while (trimmed);
}

// Wall ends beside a clipped canal edge can touch another wall only at a
// corner. Remove the smaller patch to make that edge printable.
function printSeparateWallCorners(cells, radii, angles, wrapped) {
  const rows = angles.length - 1;
  for (let level = 0; level < cells[0][0].courses.length; level++) {
    let trimmed;
    do {
      trimmed = false;
      for (let i = 1; i < cells.length; i++) for (let j = Number(!wrapped); j < rows; j++) {
        const p = mod(j - 1, rows),
          a = cells[i - 1][p].courses, b = cells[i - 1][j].courses,
          c = cells[i][p].courses, d = cells[i][j].courses,
          inner = (radii[i] - radii[i - 1]) * (radii[i] + radii[i - 1]),
          outer = (radii[i + 1] - radii[i]) * (radii[i + 1] + radii[i]),
          left = angles[p + 1] - angles[p], right = angles[j + 1] - angles[j],
          patch = a[level] && d[level] && !b[level] && !c[level] ? (inner * left < outer * right ? a : d)
            : b[level] && c[level] && !a[level] && !d[level] ? (inner * right < outer * left ? b : c) : null;
        if (!patch) continue;
        patch[level] = false;
        trimmed = true;
      }
    } while (trimmed);
  }
}

function printCoreInterior(ctx, floor, roof, top, next, roomUses, climbing, slidePortals) {
  if (roof || ctx.detail !== 'assembly') return { walls: [], bays: [] };
  const { model, mm, minWall } = ctx, storey = buildStorey(model, floor),
    thickness = minWall / mm(1), walls = [], bays = [], wallRuns = new Map(),
    keepHeight = value => clamp(mm(value), top, next);
  function addWall(low, high, from, to, bottom, head, atrium = false) {
    const start = clamp(mm(low), mm(model.r), mm(model.R)), end = clamp(mm(high), mm(model.r), mm(model.R)),
      base = keepHeight(bottom), cap = head >= storey.soffit - 1e-7 ? next : keepHeight(head);
    if (end - start > 0.001 && cap - base > 0.001 && to - from > 0.00001)
      walls.push({ start, end, center: (from + to) / 2, half: (to - from) / 2, base, cap, atrium });
  }
  for (const { span, y, height } of coreFacadeSpans(model, floor, storey, slidePortals))
    addWall(model.R - Math.max(thickness, facadeThickness(model)), model.R, ...span, y, y + height);
  for (const [index, room] of model.rooms.entries()) {
    if (room.f !== floor || room.R - room.r < .16) continue;
    const { door, publicDoor, lobbyHead, windows } = coreRoomOpenings(model, room, roomUses.get(room), storey, climbing),
      wall = Math.min(room.R - room.r, thickness),
      span = (low, high, openings, atrium = false) => coreRoomWallCourses(room.start, room.end, storey.base, storey.soffit,
        openings, (from, to, base, cap) => addWall(low, high, from, to, base, cap, atrium)),
      corridor = room.facadeFacing ? windows.slice() : [];
    if (door) corridor.push(door);
    if (publicDoor) corridor.push(publicDoor);
    corridor.sort((a, b) => a.start - b.start);
    span(room.r, room.r + wall, room.facadeFacing ? corridor : windows, Math.abs(room.r-model.r)<.002);
    if (!room.facadeFacing) span(room.R - wall, room.R, corridor);
    const suite = floor===0 ? rinsePathrooms(model).get(room) : null;
    if (suite) for (const q of rinseSuiteWalls(suite,storey,thickness))
      addWall(q.r,q.R,q.start,q.end,q.bottom,q.head);
    for (const angle of [room.start, room.end]) {
      const half = wall / (room.r + room.R), portal = room.sharedLobby,
        leaf = (low, high, bottom) => addWall(low, high, angle - half, angle + half, bottom, storey.soffit);
      if (portal && angDist(angle, portal.angle) < 1e-7) {
        const from = clamp(portal.r - portal.width / 2, room.r, room.R),
          to = clamp(portal.r + portal.width / 2, room.r, room.R);
        leaf(room.r, from, storey.base);
        leaf(to, room.R, storey.base);
        leaf(from, to, storey.base + lobbyHead);
      } else leaf(room.r, room.R, storey.base);
    }
    for (const [radius, inner] of [[room.r, true], ...(!room.facadeFacing ? [[room.R, false]] : [])]) {
      const key = `${inner}/${radius.toFixed(4)}`;
      if (!wallRuns.has(key)) wallRuns.set(key, { radius, inner, rooms: [] });
      wallRuns.get(key).rooms.push(room);
    }
    for (const [windowIndex, window] of windows.entries())
      if (window.projection || ctx.filamentKit) bays.push({ index, windowIndex, room, window,
        sill: keepHeight(window.bottom), head: keepHeight(window.top) });
  }
  const clearArcs = atriumHeatClearArcs(model, floor);
  for (const { radius, inner, rooms } of wallRuns.values()) {
    const joints = coreRoomWallJoints(rooms, radius), atrium = inner && Math.abs(radius-model.r)<.002,
      spans = atrium ? intersectRoomArcs(joints, clearArcs) : joints;
    for (const [a, b] of spans) addWall(inner ? radius : radius - thickness, inner ? radius + thickness : radius,
      a, b, storey.base, storey.soffit, atrium);
  }
  return { walls, bays };
}

// Give each connected wall panel its own STL. A sector seam can separate a
// lintel from its jamb, and both pieces need their own flat bed contact.
function printAtriumWallPanels(ctx, floor, suffix, angles, levels, mask, wrapped, point, assembly) {
  const rows = mask.length, heights = levels.length-1, groups = mask.map(row=>row.map(()=>-1));
  let part = 0;
  for (let j=0;j<rows;j++) for (let k=0;k<heights;k++) {
    if (!mask[j][k] || groups[j][k]>=0) continue;
    const index = part++, queue = [[j,k]];
    groups[j][k] = index;
    for (let i=0;i<queue.length;i++) {
      const [row,level] = queue[i];
      for (let [a,b] of [[row-1,level],[row+1,level],[row,level-1],[row,level+1]]) {
        if (wrapped) a = mod(a,rows);
        if (!mask[a]?.[b] || groups[a][b]>=0) continue;
        groups[a][b] = index;
        queue.push([a,b]);
      }
    }
    const triangles = printBuildingCells(1,angles.length-1,heights,point,
      (_,row,level)=>groups[row][level]===index,true,wrapped);
    ctx.add(`atrium-wall-l${floor+1}-s${suffix}-${part}`,'Atrium walls',
      `Level ${floor+1} · atrium wall ${suffix}.${part}`,triangles,{assembly, material: ctx.filamentKit ? 'wood' : undefined,
        notes:['Print this piece in the atrium wall filament. Match its level and sector to the core.',
          'Seat the base on the floor slab. Dry-fit the face and neighboring pieces before stacking the next level.']});
  }
}

// Slab-level keys hide under the finished floor. Leave the canal and section
// edges bare, and make the final sector lower into place with two open seats.
function printRingSeamKeys(ctx, cuts, inner, rim, outer, slices, slab, dry) {
  if (!ctx.filamentKit || ctx.limit !== PRINT_LIMIT || cuts.length < 3) return [];
  const { model, mm, minWall, clearance } = ctx, half = 2.5 * minWall,
    reach = 2.4 * minWall, sectorCount = cuts.length - 1,
    height = Math.min(2 * minWall, slab.top - slab.bottom - minWall - clearance),
    section = ctx.section && printSectionPlanes(model, mm, ctx.section, [])[0];
  if (height < minWall) return [];
  const radialStep = (outer - inner) / slices;
  return cuts.slice(0, -1).map((angle, i) => {
    const previous = cuts[i ? i - 1 : sectorCount - 1] - (i ? 0 : TAU), next = cuts[i + 1];
    for (const fraction of [.50, .36, .64, .24, .76]) {
      const radius = inner + fraction * (rim - inner), margin = half + clearance / 2,
        stripe = Math.floor((radius - inner) / radialStep),
        low = radius - margin, high = radius + margin, seat = (reach + clearance) / radius;
      if (low <= inner + stripe * radialStep + minWall || high >= inner + (stripe + 1) * radialStep - minWall ||
          high >= rim - minWall || Math.min(angle - previous, next - angle) < 2 * seat) continue;
      const sound = [low, radius, high].every(r => [-2 * seat, -seat, 0, seat, 2 * seat].every(delta =>
        dry(r, angle + delta) && (!section || section.project([...printPolar(r, angle + delta), slab.bottom])[2] > 1)));
      if (sound) return { radius, half, run: reach / radius, seat, height };
    }
    return null;
  });
}

function printBuildingRing(ctx, floor, active, cuts, grid, roomUses, climbing, slidePortals) {
  const { model, detail, mm, minWall, limit, clearance } = ctx,
    metres = mm(1), roof = floor === model.layers.length,
    top = roof ? mm(model.roofPlan.y) : printFloorBounds(ctx, floor).top,
    slab = roof ? { top, bottom: top - Math.max(minWall, mm(model.slabThickness)) } : printFloorBounds(ctx, floor),
    next = roof ? top : floor + 1 < model.layers.length ? printFloorBounds(ctx, floor + 1).bottom
      : mm(model.roofPlan.y) - Math.max(minWall, mm(model.slabThickness)),
    { walls, bays } = printCoreInterior(ctx, floor, roof, top, next, roomUses, climbing, slidePortals),
    socket = printKitSocket(ctx), inner = mm(model.r), outer = mm(model.R),
    wall = Math.max(minWall, mm(facadeThickness(model))),
    lining = !roof && detail!=='structure',
    wallBack = inner+minWall, linerSeat = wallBack+clearance/2,
    linerHead = next-Math.min(clearance/2,Math.max(0,next-top-minWall)),
    rim = printDockSocketRim(ctx, socket),
    supportZones = grid.axes.flatMap((axis) => ['inner', 'outer'].flatMap((side) => {
      if (!axis.active[side] && !(axis.lintel[side] && floor + 1 >= model.lobby.levels)) return [];
      const radius = mm(grid[side]), half = Math.max(minWall, mm(coreColumnSize(grid, model.crane, axis, side))) / 2,
        start = Math.max(inner, radius - half), end = Math.min(outer, radius + half);
      return end - start < minWall / 2 ? [] : [{ angle: axis.angle, half: half / radius, start, end }];
    })),
    openings = active.map((slot) => {
      const width = mm(dockBayOpening(model, slot).width);
      return { angle: slot.angle, inset: Math.atan((socket.half + socket.allowance) / rim),
        half: Math.atan(Math.max(1.2 * minWall, width / 2) / (outer - wall)) };
    }),
    lobby = roof ? [] : lobbyHoles(model.lobby, floor),
    bridgeOpenings = (model.circulation.bridges ?? []).filter((bridge) => bridge.f === floor).flatMap(({ heading, offset, width }) => {
      const angleLow = Math.acos(clamp((offset + width / 2) / model.r, -1, 1)),
        angleHigh = Math.acos(clamp((offset - width / 2) / model.r, -1, 1)),
        mid = (angleLow + angleHigh) / 2, half = (angleHigh - angleLow) / 2 + 1 / inner;
      return [[heading + mid, half], [heading - mid, half]];
    }),
    plazaGalleries = floor === 1 && model.lobby.gallery ? mm(model.lobby.gallery) : inner,
    slices = Math.ceil((outer - inner) / (limit * 0.72)),
    dry = (radius, angle) => !(floor === 0 && printBuildingWet(model,
      radius / metres * Math.cos(angle), radius / metres * Math.sin(angle))) &&
      !(floor === 1 && radius < plazaGalleries && lobby.some(([center, half]) => angDist(center, angle) < half)),
    seams = printRingSeamKeys(ctx, cuts, inner, rim, outer, slices, slab, dry);
  for (let segment = 0; segment < cuts.length - 1; segment++) {
    const a = cuts[segment], b = cuts[segment + 1], heading = (a + b) / 2,
      last = segment === cuts.length - 2, leftKey = seams[segment], rightKey = seams[last ? 0 : segment + 1],
      leftTab = segment === 0 ? leftKey : null, rightTab = last ? null : rightKey,
      leftSeat = segment ? leftKey : null, rightSeat = last ? rightKey : null,
      keys = [leftTab, rightTab, leftSeat, rightSeat].filter(Boolean),
      spans = walls.filter(({ center, half }) => angDist(center, heading) < (b - a) / 2 + half),
      start = a - (leftTab?.run ?? 0), end = b + (rightTab?.run ?? 0),
      features = [...coreFaceDividers(coreOutline(model), start, end), a, b],
      angular = (at, half) => {
        for (const target of [at - half, at + half]) {
          const angle = a + mod(target - a, TAU);
          if (angle > a && angle < b) features.push(angle);
        }
      };
    if (leftSeat) features.push(a + leftSeat.seat);
    if (rightSeat) features.push(b - rightSeat.seat);
    for (const port of openings) {
      angular(port.angle, port.half);
      angular(port.angle, port.inset);
    }
    for (const [angle, half] of lobby) angular(angle, half);
    for (const [angle, half] of bridgeOpenings) angular(angle, half);
    for (const { center, half } of spans) angular(center, half);
    if (!roof && detail === 'structure') for (const zone of supportZones) angular(zone.angle, zone.half);
    const angles = printBuildingStations(start, end, Math.min(0.065, 7 / outer), features),
      rotate = printBuildingRotate(-heading),
      basePoint = (radius, angle, z) => {
        const [x, y] = printPolar(mm(coreBoundaryRadius(model, radius / metres, angle)), angle);
        return rotate([x, y, z]);
      };
    for (let stripe = 0; stripe < slices; stripe++) {
      const r = inner + stripe * (outer - inner) / slices,
        R = inner + (stripe + 1) * (outer - inner) / slices,
        details = [inner + wall, inner + wall + minWall, outer - wall, rim, plazaGalleries],
        spacing = floor === 0 && model.sitePlan?.anchor ? 5 : Infinity;
      if (lining) details.push(wallBack,linerSeat);
      if (detail === 'structure') for (const { start, end } of supportZones) details.push(start, end);
      const slabLevels = printBuildingStations(slab.bottom, top, Infinity, [slab.socketBottom, slab.socketTop,
          ...keys.flatMap(({height})=>[slab.bottom+height,slab.bottom+height+clearance])]),
        bodyStart = slabLevels.length - 1,
        levels = roof ? slabLevels : [...slabLevels.slice(0, -1),
          ...printBuildingStations(top, next, Infinity, [...spans.flatMap(({ base, cap }) => [base, cap]),
            ...(lining ? [linerHead] : [])])],
        radii = printBuildingStations(r, R, spacing, [...details, ...spans.flatMap(({ start, end }) => [start, end]),
          ...keys.flatMap(({radius,half})=>[radius-half-clearance/2,radius-half,radius+half,radius+half+clearance/2])]),
        bodyMidpoints = levels.slice(bodyStart, -1).map((z, k) => (z + levels[bodyStart + k + 1]) / 2),
        cell = radii.slice(0, -1).map((value, i) => angles.slice(0, -1).map((angle, j) => {
          const radius = (value + radii[i + 1]) / 2, azimuth = (angle + angles[j + 1]) / 2,
            within = (center, half) => angDist(center, azimuth) < half,
            lobbyVoid = lobby.some(([center, half]) => within(center, half)),
            outside = azimuth < a || azimuth > b, insideSlab = !outside && dry(radius, azimuth),
            tab = azimuth < a ? leftTab : azimuth > b ? rightTab : null,
            seat = leftSeat && azimuth < a + leftSeat.seat ? leftSeat : rightSeat && azimuth > b - rightSeat.seat ? rightSeat : null,
            tongue = tab && Math.abs(radius - tab.radius) < tab.half ? slab.bottom + tab.height : null,
            recess = seat && Math.abs(radius - seat.radius) < seat.half + clearance/2
              ? slab.bottom + seat.height + clearance : null,
            keyway = radius >= rim && openings.some((port) => within(port.angle, port.inset)),
            bridge = radius < inner + wall + minWall && bridgeOpenings.some(([center, half]) => within(center, half)),
            column = supportZones.some((zone) => radius > zone.start && radius < zone.end && within(zone.angle, zone.half));
          return { insideSlab, keyway, tongue, recess, backing: !lining || radius >= linerSeat,
            walls: spans.filter(({ start, end, center, half }) => radius > start && radius < end && within(center, half)),
            body: !lobbyVoid && !bridge && (detail === 'massing' || detail === 'structure' && column) };
        }));
      if (floor === 0 && model.sitePlan?.anchor) printSeparateDryCorners(cell, cuts.length === 2);
      for (const row of cell) for (const q of row) q.courses = bodyMidpoints.map(z=>q.insideSlab && q.backing &&
        (q.body || q.walls.some(({base,cap,atrium})=>!atrium && z>base && z<cap)));
      if (spans.length) printSeparateWallCorners(cell, radii, angles, cuts.length === 2);
      const triangles = printBuildingCells(radii.length - 1, angles.length - 1, levels.length - 1,
          (i, j, k) => basePoint(radii[i], angles[j], levels[k]), (i, j, k) => {
            const { insideSlab, keyway, tongue, recess, courses } = cell[i][j], height = (levels[k] + levels[k + 1]) / 2;
            if (tongue !== null) return height < tongue;
            if (!insideSlab) return false;
            if ((recess !== null && height < recess) || (keyway && height > slab.socketBottom && height < slab.socketTop)) return false;
            return k < bodyStart || courses[k - bodyStart];
          }, true, cuts.length === 2);
      if (!triangles.length) continue;
      const tag = roof ? 'roof' : `level-${floor + 1}`,
        suffix = `${segment + 1}${slices > 1 ? '-' + (stripe + 1) : ''}`;
      ctx.add(`core-${tag}-${suffix}`, 'Core', `${roof ? 'Roof ring' : 'Level ' + (floor + 1)} · sector ${suffix}`, triangles,
        { assembly: printBuildingRotate(heading), material: ctx.filamentKit ? 'ring' : undefined,
          notes: ['Lay the floor slab on the bed. Dry fit adjacent sector edges before joining.',
            ...(keys.length ? ['Match the underside tongues and seats. Lower the seat over its matching tongue.'] : []),
            ...(roof ? ['The atrium opening stays clear of printed glazing.'] : ['Use the numbered floor and sector for assembly.'])] });
      if (lining && stripe===0) {
        const band = cell.slice(0,radii.findIndex(radius=>radius>=wallBack-1e-7)), walls = spans.filter(span=>span.atrium),
          mask = angles.slice(0,-1).map((angle,j)=>{
            const azimuth = (angle+angles[j+1])/2,
              runs = walls.filter(({center,half})=>angDist(center,azimuth)<half),
              seat = band.every(row=>row[j].insideSlab);
            return bodyMidpoints.map(z=>seat && z<linerHead &&
              (cell[0][j].body || runs.some(({base,cap})=>z>base && z<cap)));
          }), heights = levels.slice(bodyStart);
        printAtriumWallPanels(ctx,floor,suffix,angles,heights,mask,cuts.length===2,
          (i,j,k)=>basePoint(i ? wallBack : inner,angles[j],heights[k]),printBuildingRotate(heading));
      }
    }
  }
  for (const bay of bays) printCoreWindowBay(ctx, bay);
  return seams.some(Boolean);
}

function printCoreWindowFrame(ctx, { index, windowIndex, room, window, sill, head }) {
  const { model, mm, minWall, clearance, add } = ctx,
    point = coreOutline(model)?.point ?? ((r, a, y) => [r * Math.cos(a), y, r * Math.sin(a)]),
    [left, right] = [window.start, window.end].map(a => point(room.r, a, 0)).map(([x, y, z]) => [mm(x), -mm(z), mm(y)]),
    across = unit(sub(right, left)), inward = cross(across, [0, 0, 1]), back = drawingMix(left, right, .5),
    w = Math.hypot(...sub(right, left)), h = head - sill, trim = .40, bar = minWall,
    rx = w / 2 + trim, ry = h / 2 + trim,
    divisions = window.style === 'picture' ? [.23, .77] : window.style === 'ribbon' ? [.34, .67]
      : window.style === 'clerestory' ? [.5] : [],
    vertical = divisions.map(fraction => (fraction - .5) * w).filter(x => Math.abs(x) < rx - 2 * bar),
    transom = window.style === 'tall' && h > 6 ? h * .15 : null,
    x = printBuildingStations(-rx, rx, Infinity, [-rx + bar, rx - bar, ...vertical.flatMap(u => [u - bar / 2, u + bar / 2])]),
    y = printBuildingStations(-ry, ry, Infinity, [-ry + bar, ry - bar,
      ...(transom == null ? [] : [transom - bar / 2, transom + bar / 2])]),
    id = `atrium-frame-l${room.f + 1}-r${index + 1}-${windowIndex + 1}`;
  if (w < 2 * bar || h < 2 * bar) return;
  const triangles = printBuildingCells(x.length - 1, y.length - 1, 1,
    (i, j, k) => [x[i], y[j], k * minWall], (i, j) => {
      const u = (x[i] + x[i + 1]) / 2, v = (y[j] + y[j + 1]) / 2;
      return i === 0 || i === x.length - 2 || j === 0 || j === y.length - 2 ||
        vertical.some(at => Math.abs(u - at) < bar / 2) || transom != null && Math.abs(v - transom) < bar / 2;
    });
  add(id, 'Atrium window frames', `Level ${room.f + 1} · ${window.style} atrium window · room ${index + 1}`, triangles, {
    material: 'silver-silk', keepPrintOrientation: true,
    assembly: ([u, v, w]) => [back[0] + u * across[0] + (w + clearance / 2) * inward[0],
      back[1] + u * across[1] + (w + clearance / 2) * inward[1], (sill + head) / 2 + v],
    notes: ['Print flat. Tack the top and jambs to the atrium face of the matching numbered opening.']
  });
}

function printCoreWindowBay(ctx, opening) {
  const { index, windowIndex, room, window, sill, head } = opening;
  if (!window.projection) return printCoreWindowFrame(ctx, opening);
  const { model, minWall, mm, clearance, inserts, add } = ctx,
    point = coreOutline(model)?.point ?? ((r, a, y) => [r * Math.cos(a), y, r * Math.sin(a)]),
    [left, frontLeft, frontRight, right] = coreRoomBayFaces(room.r, window, point).map(([x, y, z]) => [mm(x), -mm(z), mm(y)]),
    back = drawingMix(left, right, .5), front = drawingMix(frontLeft, frontRight, .5),
    across = unit(sub(right, left)), up = [0, 0, 1], inward = cross(across, up), offset = sub(front, back),
    throat = Math.hypot(...sub(left, right)), face = Math.hypot(...sub(frontLeft, frontRight)), height = head - sill,
    depth = dot(offset, inward), shift = dot(offset, across),
    id = `atrium-bay-l${room.f + 1}-r${index + 1}-${windowIndex + 1}`,
    label = `Level ${room.f + 1} · ${window.shape === 'box' ? 'box' : 'splayed'} atrium bay · room ${index + 1}`;
  if (Math.min(throat, face, height) < 2 * minWall + .6 || depth < .7) return;
  const rect = (x, w, h) => [[x - w / 2, -h / 2], [x + w / 2, -h / 2], [x + w / 2, h / 2], [x - w / 2, h / 2]],
    outer = [[0, rect(0, throat + minWall, height + minWall)],
      [depth, rect(shift, face, height)]],
    inner = [[0, rect(0, throat - minWall, height - minWall)]],
    paneSeat = 1.15, lip = minWall * .48, notes = ['Lay the wide rear face on the bed. Fix the frame around its matching atrium opening before stacking the next floor.'];
  if (depth >= paneSeat + minWall && Math.min(face, height) >= 3 * minWall) {
    const land = depth - paneSeat, t = land / depth,
      width = throat + minWall + (face - throat - minWall) * t - 2 * lip,
      h = height + minWall * (1 - t) - 2 * lip,
      paneWidth = Math.min(width, face - 2 * lip) - clearance,
      paneHeight = height - 2 * lip - clearance;
    inner.push([land, rect(shift * t, width - minWall, h - minWall)], [land, rect(shift * t, width, h)],
      [depth, rect(shift, face - 2 * lip, height - 2 * lip)]);
    inserts.push({ id: `${id}-acrylic`, label: `${label} · front pane`, partId: id, thickness: 1,
      shape: rect(0, paneWidth, paneHeight), notes: 'Fit the 1 mm front pane in the recessed face after a test cut.' });
    notes.push('Seat the front pane in the 1 mm acrylic rebate.');
  } else inner.push([depth, rect(shift, face - 2 * minWall, height - 2 * minWall)]);
  add(id, 'Atrium window bays', label, printAtriumSleeve(outer, inner), { notes,
    ...(ctx.filamentKit ? { material: 'silver-silk', keepPrintOrientation: true } : {}),
    assembly: ([u, v, w]) => [back[0] + u * across[0] + w * inward[0], back[1] + u * across[1] + w * inward[1],
      (sill + head) / 2 + v] });
}

function printDockShape(ctx, slot) {
  const { model, mm, minWall, clearance } = ctx, socket = printKitSocket(ctx),
    sourceRadius = mm(dockFootRadius(model)),
    face = mm(coreBoundaryRadius(model, model.R, slot.angle)) - sourceRadius,
    rim = printDockSocketRim(ctx, socket),
    tongueEnd = mm(coreBoundaryRadius(model, rim / mm(1), slot.angle)) - sourceRadius + clearance / 2,
    floor = printFloorBounds(ctx, slot.f), low = floor.socketBottom + socket.allowance;
  return { socket, sourceRadius, seat: face + 0.06, tongueEnd, low, deck: floor.top - low,
    width: printDockHalfWidth(ctx), length: mm(MODULE.depth) };
}

function printDockTray(ctx, slot, id) {
  const { mm, minWall } = ctx,
    { socket, sourceRadius, seat, tongueEnd, low, deck, width, length } = printDockShape(ctx, slot),
    planted = slot.use === 'garden',
    planter = Math.max(minWall, Math.min(width * .64, mm(.75))),
    beds = planted ? [[.18, .4], [.48, .7], [.78, .92]].map(range => range.map(t => length * t)) : [],
    x = [tongueEnd, seat, ...beds.flat(), length],
    y = printBuildingStations(-width, width, Infinity,
      [-socket.half, socket.half, ...(planted ? [-width + planter + .45, width - planter - .45] : [])]),
    z = [0, socket.height, deck, ...(planted ? [deck + Math.max(minWall, mm(0.52))] : [])],
    triangles = printBuildingCells(x.length - 1, y.length - 1, z.length - 1,
      (i, j, k) => [x[i], y[j], z[k]], (i, j, k) => {
        const center = (y[j] + y[j + 1]) / 2;
        if (i === 0) return k === 0 && Math.abs(center) < socket.half;
        if (k < 2) return true;
        const along = (x[i] + x[i + 1]) / 2;
        return planted && beds.some(([start, end]) => along > start && along < end) &&
          Math.abs(center) > width - planter - .45;
      });
  ctx.add(id, planted ? 'Gardens' : 'Dock supports', `Level ${slot.f + 1} · bay ${slot.j + 1} · ${planted ? 'garden deck' : slot.use === 'balcony' || slot.siteCanalLookout ? 'balcony deck' : 'docking tray'}`,
    triangles, { assembly: printBuildingLocalAxis(sourceRadius, slot.angle, low), material: ctx.filamentKit ? 'ring' : undefined,
      notes: ['Print on the flat underside. Slide the tongue into the matching core-rim socket.',
        planted ? 'The three raised planters on each side print with the deck. The centre stays clear.' :
          'Leave the tongue unglued for removal.'] });
}

// Reproduce the assembled socket, including its curved or faceted sides, on a
// small part so bridge sag and elephant's foot can be checked before a floor.
function printDockFitSample(ctx, slot) {
  const { model, mm, minWall, clearance, add } = ctx,
    { socket, width, deck, seat, tongueEnd } = printDockShape(ctx, slot),
    rim = printDockSocketRim(ctx, socket), outer = mm(model.R),
    half = Math.atan((socket.half + socket.allowance) / rim), side = 1.6 * minWall / rim,
    angles = printBuildingStations(-half - side, half + side, Math.min(.065, 7 / outer), [-half, half]),
    radii = [rim - minWall * 1.8, rim, outer],
    levels = [0, minWall, minWall + socket.height + clearance, minWall + socket.height + clearance + socket.roof],
    female = printBuildingCells(2, angles.length - 1, 3, (i, j, k) => {
      const angle = angles[j], radius = mm(coreBoundaryRadius(model, radii[i] / mm(1), slot.angle + angle));
      return [radius * Math.cos(angle) - outer, radius * Math.sin(angle), levels[k]];
    }, (i, j, k) => !(i === 1 && k === 1 && Math.abs((angles[j] + angles[j + 1]) / 2) < half)),
    length = [tongueEnd, seat, seat + 6], across = [-width, -socket.half, socket.half, width],
    heights = [0, socket.height, deck],
    male = printBuildingCells(2, 3, 2, (i, j, k) => [length[i], across[j], heights[k]],
      (i, j, k) => i === 1 || j === 1 && k === 0),
    fit = `The ${(2 * socket.half).toFixed(2)} × ${socket.height} mm tongue has ${clearance} mm total fit clearance.`;
  add('dock-socket-fit-test', 'Test pieces', 'Dock socket fit sample', female,
    { guide: true, material: 'ring', notes: [fit,
      'Print both samples on their supplied flat faces with the core filament and layer settings.',
      'After cooling, slide the tongue into the rim. Remove bridge strands and correct elephant’s foot before printing full floors.'] });
  add('dock-tongue-fit-test', 'Test pieces', 'Dock tongue fit sample', male,
    { guide: true, material: 'ring', notes: [fit,
      'After cooling, slide the broad tongue into the socket sample. It should move with light hand pressure.'] });
}

function printModuleTop(form, normalized, station) {
  const end = form.profile.findIndex(([across]) => across >= normalized);
  if (end <= 0) return moduleRoofAt(form, form.profile[end === 0 ? 0 : form.profile.length - 1][1], station);
  const [a, low] = form.profile[end - 1], [b, high] = form.profile[end];
  return moduleRoofAt(form, low + (high - low) * (normalized - a) / (b - a), station);
}

// Give the clear insert a printable shoulder and a shallow recess to show enclosure depth.
function printModulePane(ctx, form) {
  const { mm, minWall, clearance } = ctx, front = form.length,
    actualHalf = mm(moduleHalfAt(form, front)),
    half = Math.min(actualHalf * 0.68, mm(1.05)),
    shoulder = minWall,
    top = Math.min(...form.stations.flatMap((x) =>
      form.profile.map(([across]) => mm(printModuleTop(form, across, x))))),
    sill = Math.max(1.5 * minWall, mm(0.45)),
    head = Math.min(top - minWall, mm(2.55)),
    rebate = 1 + clearance,
    relief = Math.max(1.4 * minWall, mm(0.72));
  if (half < 2.05 * minWall || head - sill < 4 * minWall ||
      mm(front) < relief + rebate + minWall) return null;
  return { low: sill, high: head, innerLow: sill + shoulder, innerHigh: head - shoulder,
    outer: half / actualHalf, inner: (half - shoulder) / actualHalf, width: 2 * half - clearance,
    height: head - sill - clearance, seat: mm(front) - rebate, recess: mm(front) - rebate - relief };
}

const PRINT_MODULE_FORMS = {
  flat: 'flat', bevel: 'flat', sawtooth: 'flat', stepped: 'flat',
  gable: 'gable', cabin: 'gable', gambrel: 'gable', hip: 'gable',
  shed: 'shed', saltbox: 'shed', butterfly: 'shed', clerestory: 'shed', lantern: 'shed', folded: 'shed',
  vault: 'vault', streamliner: 'vault'
};

function printAssemblyModuleForm(model, slot, material) {
  const seed = dockDesignSeed(model.seed ?? state.seed, slot),
    source = material.unique ? material.form.kind : PROGRAM_MODULE_FORM[material.program],
    kind = PRINT_MODULE_FORMS[source] ?? 'flat';
  return moduleEnvelope(kind, material.form.length, random(seed ^ 0x71023be3), true,
    random(seed ^ 0xc12c3703)() < .5 ? -1 : 1);
}

function printModuleInsert(ctx, id, label, pane) {
  ctx.inserts.push({ id: `insert-${id}`, label: `${label} · front panel`, partId: id,
    shape: [[0, 0], [pane.width, 0], [pane.width, pane.height], [0, pane.height]], thickness: 1,
    notes: 'Flat acrylic. The printed rebate includes the selected clearance. Test a cut against its matching module before batch cutting.' });
}

// Share the chassis and enclosure faces so the whole cassette exports as one solid.
function printDockModule(ctx, slot, id, form, label, pane) {
  const { mm, minWall } = ctx,
    { socket, sourceRadius, seat, tongueEnd, low, deck, width, length } = printDockShape(ctx, slot),
    bodyLength = mm(form.length),
    x = printBuildingStations(tongueEnd, length, Infinity,
      [seat, ...form.stations.map(mm), ...(pane ? [pane.seat, pane.recess] : [])]),
    key = socket.half / width,
    y = printBuildingStations(-1, 1, Infinity, [-key, key, ...form.profile.map(([across]) => across),
      ...(pane ? [-pane.outer, -pane.inner, pane.inner, pane.outer] : [])]),
    levels = [0, socket.height, deck, ...(pane ? [pane.low, pane.innerLow, pane.innerHigh, pane.high] : [minWall])
      .map(height => deck + height)],
    triangles = printBuildingCells(x.length - 1, y.length - 1, levels.length,
      (i, j, k) => {
        const station = clamp(x[i] / mm(1), 0, form.length),
          side = k <= 2 ? width : mm(moduleHalfAt(form, station)),
          height = k < levels.length ? levels[k] : deck + mm(printModuleTop(form, y[j], station));
        return [x[i], side * y[j], height];
      }, (i, j, k) => {
        if (i === 0) return k === 0 && Math.abs((y[j] + y[j + 1]) / 2) < key;
        if (k < 2) return true;
        const center = (x[i] + x[i + 1]) / 2, across = Math.abs((y[j] + y[j + 1]) / 2);
        if (center <= 0 || center >= bodyLength) return false;
        if (!pane) return true;
        if (center > pane.seat && across < pane.outer && k >= 3 && k <= 5) return false;
        return !(center > pane.recess && across < pane.inner && k === 4);
      });
  const notes = ['Print on the flat underside. The module, dock and tongue are one piece.',
    'Slide the tongue into the matching numbered core bay. Leave it unglued for removal.'];
  if (pane) {
    notes.push('Dry-fit the matching 1 mm acrylic panel in the front rebate.');
    printModuleInsert(ctx, id, label, pane);
  }
  ctx.add(id, 'Modules', label, triangles, { assembly: printBuildingLocalAxis(sourceRadius, slot.angle, low),
    material: ctx.filamentKit ? 'ring' : undefined, notes });
}

function printBuildingModule(ctx, slot, id, usePane) {
  const { model, mm, assignments } = ctx,
    material = moduleMaterialSelection(model, slot, assignments ?? {}, model.seed ?? state.seed),
    assembly = ctx.detail === 'assembly',
    form = assembly ? printAssemblyModuleForm(model, slot, material) : material.form,
    program = slot.p === EMPTY ? 'Commercial / retail' : P[slot.p].name,
    label = `Level ${slot.f + 1} · bay ${slot.j + 1} · ${program}${assembly ? ` · ${form.kind} dock cassette` : ''}`,
    pane = usePane ? printModulePane(ctx, form) : null;
  if (ctx.detail !== 'structure') {
    printDockModule(ctx, slot, id, form, label, pane);
    return Boolean(pane);
  }
  const x = printBuildingStations(0, mm(form.length), Infinity, [...form.stations.map(mm), ...(pane ? [pane.seat, pane.recess] : [])]),
    y = printBuildingStations(-1, 1, Infinity,
      [...form.profile.map(([point]) => point), ...(pane ? [-pane.outer, -pane.inner, pane.inner, pane.outer] : [])]),
    z = pane ? [0, pane.low, pane.innerLow, pane.innerHigh, pane.high] : [0],
    triangles = printBuildingCells(x.length - 1, y.length - 1, z.length,
      (i, j, k) => {
        const station = x[i] / mm(1);
        return [x[i], y[j] * mm(moduleHalfAt(form, station)),
          k < z.length ? z[k] : mm(printModuleTop(form, y[j], station))];
      }, (i, j, k) => {
        if (!pane) return true;
        const along = (x[i] + x[i + 1]) / 2, across = Math.abs((y[j] + y[j + 1]) / 2);
        if (along > pane.seat && across < pane.outer && k >= 1 && k <= 3) return false;
        return !(along > pane.recess && across < pane.inner && k === 2);
      }),
    notes = ['Print on the solid flat underside. Place on the matching docking tray.'];
  if (pane) {
    notes.push('Fit the matching flat 1 mm acrylic panel in the shallow front rebate. The deeper recess reads as the interior opening.');
    printModuleInsert(ctx, id, label, pane);
  }
  ctx.add(id, 'Modules', label, triangles,
    { assembly: printBuildingLocalAxis(mm(dockFootRadius(model)), slot.angle, printFloorBounds(ctx, slot.f).top),
      notes });
  return Boolean(pane);
}

// In the structure kit, separate the transfer beams so the span from bank to bank can be inspected.
function printCanalTransferBeams(ctx) {
  const { model, mm, limit, minWall, detail } = ctx, plan = model.sitePlan;
  if (detail !== 'structure' || !plan?.anchor || model.layers.length < 2) return;
  const c = Math.cos(plan.angle), s = Math.sin(plan.angle), [x, z] = plan.position,
    upper = printFloorBounds(ctx, 1).bottom, width = Math.max(1.7 * minWall, mm(0.48));
  const local = ([px, pz]) => [mm(c * (px - x) + s * (pz - z)), mm(s * (px - x) - c * (pz - z))];
  for (const [rowIndex, row] of plan.rows.entries()) {
    for (const [spanIndex, beam] of row.transfers.entries()) {
      const [ax, ay] = local(row.at(beam.from)), [bx, by] = local(row.at(beam.to)),
        length = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / length, uy = (by - ay) / length,
        height = Math.max(minWall, mm(beam.depth)), count = Math.ceil(length / (limit - 4));
      for (let i = 0; i < count; i++) {
        const start = i * length / count, end = (i + 1) * length / count;
        ctx.add(`canal-transfer-${rowIndex + 1}-${spanIndex + 1}-${i + 1}`, 'Base',
          `Canal transfer · row ${rowIndex + 1} · span ${spanIndex + 1} · piece ${i + 1}`,
          printBox(0, -width / 2, 0, end - start, width / 2, height),
          { assembly: ([along, across, up]) => [ax + ux * (along + start) - uy * across,
            ay + uy * (along + start) + ux * across, upper - height + up],
            notes: ['The transfer fits under the first elevated level. Align its ends with the dry banks before joining.'] });
      }
    }
  }
}

function planPrintBuilding(ctx) {
  const { model, detail, mm, instructions, warnings } = ctx,
    grid = buildSupportGrid(model), cuts = printBuildingRingCuts(ctx),
    slots = model.slots.filter((slot) => !slot.blocked && dockInUse(slot)),
    roomUses = detail === 'assembly' ? coreProgrammePlans(model) : null,
    climbing = roomUses ? planAtriumClimbing(model) : null,
    slidePortals = roomUses && model.feature.slide
      ? buildSlidePortals(model, slideTubeRings(model.feature.slide, BUILD_SLIDE_SIDES, true)) : null,
    glazed = new Set(),
    radius = Math.max(mm(model.R + 2.5), mm(model.R + BUILD_SECTION.dockGap + MODULE.depth + 1.8));
  printBuildingTerrain(ctx, radius);
  printCanalTransferBeams(ctx);
  let keyed = false;
  for (let f = 0; f <= model.layers.length; f++)
    keyed = printBuildingRing(ctx, f, slots.filter((slot) => slot.f === f), cuts, grid, roomUses, climbing, slidePortals) || keyed;
  for (const slot of slots) {
    const key = `l${slot.f + 1}-b${slot.j + 1}`,
      enclosed = slot.p !== EMPTY || slot.use === 'retail';
    if (!enclosed || detail === 'structure') printDockTray(ctx, slot, `dock-${key}`);
    if (!enclosed) continue;
    const canGlaze = detail !== 'massing' && !glazed.has(slot.p);
    if (printBuildingModule(ctx, slot, `module-${key}`, canGlaze)) glazed.add(slot.p);
  }
  if (ctx.filamentKit && detail === 'assembly' && slots.length) {
    printDockFitSample(ctx, slots[0]);
    instructions.push('Print the dock tongue and socket samples first in the core filament. Cool, clear loose bridge strands, and dry-fit before printing complete floor sectors.');
  }
  instructions.push('Join the numbered base tiles, then assemble core sectors by level. Leave the mast receiver opening clear.',
    detail === 'structure'
      ? 'Docking trays share the indexed bay numbers on each floor. Trial-fit the tongue before attaching the module to its tray.'
      : 'Slide each one-piece module and dock cassette into its numbered core bay. Trial-fit a tongue before joining the core tiers.',
    keyed ? 'Lower the underside seats over their matching sector tongues. Where a sector has two seats, lower it between its neighbors.'
      : 'Use removable tape to register adjacent sector edges during dry fit.',
    'The core kit thickens thin slab edges and support details to the selected printable wall thickness.');
  if (roomUses) instructions.push('Fit the numbered atrium window bays, exposed heat pipes and climbing panels while the inside faces are accessible. The smallest bays print as openings.');
  if (detail!=='structure') instructions.push('Print the Atrium walls plates in a separate filament. Seat the numbered wall pieces on their matching floor slabs before stacking the next level.');
  if (glazed.size) instructions.push('Flat acrylic inserts are provided for one representative enclosed module per available programme. Fit the panes into their front rebates while the modules are accessible.');
  else if (detail !== 'massing' && slots.some((slot) => slot.p !== EMPTY || slot.use === 'retail'))
    warnings.push('The modules are too small at this scale for a 1 mm acrylic insert with printable edges.');
}
