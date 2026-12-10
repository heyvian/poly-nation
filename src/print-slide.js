'use strict';

function planPrintSlide(ctx) {
  const { model, mm, minWall, add, instructions, limit } = ctx, slide = model.feature.slide;
  if (!slide || slide.points.length < 2) return;
  const printPoint = ([x, y, z]) => [mm(x), -mm(z), mm(y)],
    points = slide.points.filter((point, i, route) => !i || Math.hypot(...sub(point, route[i - 1])) > .0001),
    route = points.map(printPoint), radius = Math.max(mm(slide.tubeRadius), 1.65 * minWall),
    rings = slideTubeRings({ ...slide, points, tubeRadius: radius / mm(1) }, 16)
      .map(ring => ring.map(printPoint)),
    hollow = rings.map((ring, i) => ring.map(p => p.map((value, axis) =>
      route[i][axis] + (value - route[i][axis]) * (radius - minWall) / radius)));
  if (route.length < 2) return;
  const segments = [];
  for (let start = 0; start < route.length - 1;) {
    const origin = route[start], x = unit(sub(rings[start][0], origin)), y = unit(sub(rings[start][4], origin)),
      z = unit(cross(x, y)), local = p => [x, y, z].map(axis => dot(sub(p, origin), axis)),
      outer = [[0, rings[start].map(local)]], inner = [[0, hollow[start].map(local)]];
    let end = start + 1;
    for (; end < route.length; end++) {
      const ring = rings[end].map(local), distance = local(route[end])[2];
      if (end > start + 1 &&
        (distance > Math.min(54, limit - 2) || Math.min(...ring.map(p => p[2])) < .0001 ||
         dot(z, unit(sub(route[end], route[end - 1]))) < .72)) break;
      outer.push([distance, ring]);
      inner.push([distance, hollow[end].map(local)]);
    }
    const triangles = [], quad = (a, b, c, d) => triangles.push([a, b, c], [a, c, d]);
    function loft(ringList, reverse) {
      for (let i = 1; i < ringList.length; i++) {
        const lower = ringList[i - 1][1], upper = ringList[i][1];
        for (let j = 0; j < lower.length; j++) {
          const k = (j + 1) % lower.length;
          if (reverse) quad(lower[k], lower[j], upper[j], upper[k]);
          else quad(lower[j], lower[k], upper[k], upper[j]);
        }
      }
    }
    loft(outer, false);
    loft(inner, true);
    for (const endRing of [0, -1]) {
      const a = outer.at(endRing)[1], b = inner.at(endRing)[1];
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length;
        if (endRing === 0) quad(a[k], a[j], b[j], b[k]);
        else quad(a[j], a[k], b[k], b[j]);
      }
    }
    const assembly = ([a, b, c]) => origin.map((p, axis) => p + x[axis] * a + y[axis] * b + z[axis] * c);
    segments.push({ triangles, assembly });
    start = end - 1;
  }
  for (const [i, { triangles, assembly }] of segments.entries()) {
    const id = 'water-slide-' + String(i + 1).padStart(2, '0');
    add(id, 'Water slide', `Water slide · upper to lower · piece ${i + 1} of ${segments.length}`, triangles, {
      assembly, notes: ['Print on the supplied end face. Check support and brim settings for the curved tube.',
        'Dry-fit the numbered tube ends in sequence between the Infinite Rinse landings.']
    });
  }
  instructions.push('Dry-fit the hollow slide sections in numbered order from the upper Infinite Rinse room to the lower landing.');
}
