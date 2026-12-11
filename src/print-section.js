'use strict';

function printPlacedPoint(plan, mm, [x, y, z]) {
  const c = Math.cos(plan.angle), s = Math.sin(plan.angle),
    dx = x - plan.position[0], dz = z - plan.position[1];
  return [mm(c * dx + s * dz), mm(s * dx - c * dz), mm(y - plan.floor)];
}

function printSectionPlanes(model, mm, { direction, side }, parts) {
  const plan = model.sitePlan, portal = plan?.canalAtrium?.portal;
  const target = portal ? printPlacedPoint(plan, mm,
    portal.point(portal.stair.side * (portal.near + portal.dockLength / 2), .78)) : null;
  const baseline = target && Math.hypot(target[0], target[1]) > 1e-6
    ? Math.atan2(target[1], target[0]) : -(model.lobby?.angle ?? 0);
  const angle = baseline + (direction === 'perpendicular' ? Math.PI / 2 : 0) + (side === 'opposite' ? Math.PI : 0),
    along = [Math.cos(angle), Math.sin(angle), 0], normal = [-along[1], along[0], 0],
    nominal = .08, near = new Set([-nominal, nominal]);
  // Keep the cut within 0.08 print mm of the requested plane, between mesh
  // vertices. A vertex exactly on the plane can leave a pinched cut boundary.
  for (const { triangles, assembly, options } of parts) {
    if (options.guide || options.keepWhole) continue;
    for (const face of triangles) for (const vertex of face) {
      const signed = dot(assembly(vertex), normal);
      if (Math.abs(signed) < nominal) near.add(signed);
    }
  }
  const stations = [...near].sort((a, b) => a - b);
  const candidates = stations.slice(1).map((right, i) => {
    const left = stations[i], offset = (left + right) / 2;
    return { offset, rank: right - left - Math.abs(offset) * .25 };
  }).sort((a, b) => b.rank - a.rank);
  return candidates.slice(0, 12).map(({ offset }) => ({
    id: (direction === 'perpendicular' ? 'cross-section' : 'atrium-section') + (side === 'opposite' ? '-opposite' : ''),
    title: direction === 'perpendicular' ? 'Perpendicular section' : portal ? 'Atrium and canal dock section' : 'Atrium section',
    angle, offset,
    project: world => [dot(world, along), -world[2], dot(world, normal) - offset],
    place: ([u, v, w]) => [u * along[0] + (w + offset) * normal[0], u * along[1] + (w + offset) * normal[1], -v]
  }));
}

const printSectionSnap = value => Math.round(value * 10000) / 10000;
const printSamePoint = (a, b) => a.every((coordinate, i) => coordinate === b[i]);

function printSectionFan(ring, output) {
  ring = ring.filter((p, i) => !printSamePoint(p, ring[(i + ring.length - 1) % ring.length]));
  if (ring.length < 3) return;
  if (ring.length === 3) {
    output.push(ring);
    return;
  }
  const centre = ring[0].map((_, axis) => ring.reduce((sum, point) => sum + point[axis], 0) / ring.length);
  for (let i = 0; i < ring.length; i++) output.push([centre, ring[i], ring[(i + 1) % ring.length]]);
}

// Triangulate the cut surface in strips. Match the strip vertices on both
// sides and carry those same subdivisions back onto the clipped wall faces.
function printSectionCap(edges, polygons) {
  const columns = [...new Set(edges.flatMap(edge => edge.map(p => p[0])))].sort((a, b) => a - b),
    between = (value, a, b) => value > Math.min(a, b) && value < Math.max(a, b),
    at = ([a, b], x) => [x, printSectionSnap(a[1] + (x - a[0]) / (b[0] - a[0]) * (b[1] - a[1])), 0],
    values = columns.map(x => [...new Set(edges.flatMap(([a, b]) => {
      if (a[0] === x && b[0] === x) return [a[1], b[1]];
      return x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0]) ? [at([a, b], x)[1]] : [];
    }))].sort((a, b) => a - b)),
    columnIndex = new Map(columns.map((x, i) => [x, i])),
    insert = (sorted, a, b) => {
      const selected = sorted.filter(value => between(value, a, b));
      return a < b ? selected : selected.reverse();
    },
    fill = [];
  for (let i = 1; i < columns.length; i++) {
    const left = columns[i - 1], right = columns[i], centre = (left + right) / 2,
      hits = edges.filter(([a, b]) => between(centre, a[0], b[0]))
        .sort((a, b) => at(a, centre)[1] - at(b, centre)[1]);
    if (hits.length % 2) throw Error('The section cut has an unpaired boundary.');
    for (let j = 0; j < hits.length; j += 2) {
      const a = at(hits[j], left), b = at(hits[j + 1], left), c = at(hits[j + 1], right), d = at(hits[j], right),
        ring = [a, ...insert(values[i - 1], a[1], b[1]).map(y => [left, y, 0]),
          ...(b[1] === a[1] ? [] : [b]), c,
          ...insert(values[i], c[1], d[1]).map(y => [right, y, 0]), ...(d[1] === c[1] ? [] : [d])];
      if (ring.length >= 3) printSectionFan(ring, fill);
    }
  }
  for (const polygon of polygons) {
    const ring = polygon.flatMap((a, i) => {
      const b = polygon[(i + 1) % polygon.length];
      if (a[2] || b[2]) return [a];
      if (a[0] === b[0]) return [a, ...insert(values[columnIndex.get(a[0])], a[1], b[1]).map(y => [a[0], y, 0])];
      return [a, ...insert(columns, a[0], b[0]).map(x => at([a, b], x))];
    });
    printSectionFan(ring, fill);
  }
  return fill;
}

function printClipSection(triangles, assembly, section, keepPrintOrientation = false, limit = PRINT_LIMIT, remnant = 0) {
  const points = printTransform(triangles, p => section.project(assembly(p))),
    { min, max } = printBounds(points);
  if (max[2] <= remnant) return null;
  if (min[2] >= 0) return { triangles, assembly, clipped: false };
  const edges = [], polygons = [];
  for (const face of points) {
    const polygon = [], seam = [];
    for (const [i, a] of face.entries()) {
      const b = face[(i + 1) % face.length];
      if (a[2] > 0) polygon.push(a);
      if ((a[2] > 0) !== (b[2] > 0)) {
        const t = a[2] / (a[2] - b[2]),
          p = [printSectionSnap(a[0] + (b[0] - a[0]) * t), printSectionSnap(a[1] + (b[1] - a[1]) * t), 0];
        polygon.push(p);
        seam.push(p);
      }
    }
    if (polygon.length) polygons.push(polygon.filter((p, i) =>
      !printSamePoint(p, polygon[(i + polygon.length - 1) % polygon.length])));
    if (seam.length && !printSamePoint(seam[0], seam[1])) edges.push(seam);
  }
  const clipped = printSectionCap(edges, polygons), bounds = printBounds(clipped);
  if (!keepPrintOrientation && sub(bounds.max, bounds.min).every(axis => axis <= limit + 1e-6))
    return { triangles: clipped, assembly: section.place, clipped: true, cutFaceOnBed: true };
  // Keep fitted assemblies in their original bed orientation. Large pieces
  // can also exceed their envelope when rotated to the cut face.
  const origin = assembly([0, 0, 0]), axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(p => sub(assembly(p), origin));
  return { triangles: printTransform(clipped, p => axes.map(axis => dot(sub(section.place(p), origin), axis))),
    assembly, clipped: true };
}

function planPrintMooringDock(ctx) {
  const { mm, minWall, model, add, instructions } = ctx, plan = model.sitePlan, portal = plan?.canalAtrium?.portal;
  if (!portal) return;
  const { side, dockLevel, risers } = portal.stair,
    start = CANAL_DOCK_LANDING.half, end = portal.near + portal.dockLength,
    origin = printPlacedPoint(plan, mm, portal.point(start * side, .78, plan.floor)),
    step = printPlacedPoint(plan, mm, portal.point((start + 1) * side, .78, plan.floor)),
    [dx, dy] = unit(sub(step, origin)), drop = mm(plan.floor - dockLevel),
    steps = Math.max(1, Math.min(risers, Math.floor(drop / (minWall * .6)))),
    run = mm(portal.near - start), length = mm(end - start),
    outline = [[0, -drop - minWall], [length, -drop - minWall], [length, -drop], [run, -drop]];
  for (let n = steps; n > 0; n--) {
    const x = run * (n - 1) / steps;
    outline.push([x, -drop * n / steps], [x, -drop * (n - 1) / steps]);
  }
  add('atrium-water-dock', 'Base', 'Atrium stair and mooring dock',
    printExtrude(outline, -mm(.78), mm(.78)), {
      assembly: ([x, y, z]) => [origin[0] + dx * x + dy * z, origin[1] + dy * x - dx * z, y],
      notes: ['Fit the upper stair edge at the atrium floor datum. The lower deck follows the fitted mooring dock.']
    });
  instructions.push('Dry-fit the canal stair and lower mooring dock against the atrium landing on the canal bank.');
}
