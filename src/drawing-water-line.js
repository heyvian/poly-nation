'use strict';

const drawingWaterlinePath = (segments, pixelsPerMillimetre) => drawingSurfaceLinePath(segments, pixelsPerMillimetre, false);
const drawingGroundlinePath = (segments, pixelsPerMillimetre) => drawingSurfaceLinePath(segments, pixelsPerMillimetre, true);

// Join the visible pieces of each straight section span before styling its ink.
function drawingSurfaceLinePath(segments, pixelsPerMillimetre, soil) {
  const tolerance = 0.02 * pixelsPerMillimetre, runs = new Map();
  for (const [[ax, ay], [bx, by]] of segments) {
    const x = bx - ax, y = by - ay, length = Math.hypot(x, y);
    if (length <= tolerance) continue;
    const sign = x < 0 || (x === 0 && y < 0) ? -1 : 1,
      u = sign * x / length, v = sign * y / length,
      normal = -v * ax + u * ay,
      key = `${Math.round(Math.atan2(v, u) * 1e5)},${Math.round(normal / tolerance)}`;
    if (!runs.has(key)) runs.set(key, { u, v, normal, intervals: [] });
    const a = ax * u + ay * v, b = bx * u + by * v;
    runs.get(key).intervals.push([Math.min(a, b), Math.max(a, b)]);
  }

  const paths = [], coordinate = ([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  for (const { u, v, normal, intervals } of runs.values()) {
    function draw(a, b) {
      const length = b - a, count = Math.max(3, Math.ceil(length / ((soil ? 1.3 : 2.2) * pixelsPerMillimetre))),
        taper = 2.6 * pixelsPerMillimetre,
        amplitude = (soil ? 0.22 : 0.24) * pixelsPerMillimetre;
      const points = Array.from({ length: count + 1 }, (_, i) => {
        const distance = i * length / count,
          along = a + distance,
          mm = along / pixelsPerMillimetre,
          strength = Math.min(distance / taper, (length - distance) / taper, 1),
          variation = soil ? 0.51 * Math.sin(mm / 0.63) + 0.49 * Math.sin(mm / 1.92 + 0.6)
            : 0.56 * Math.sin(mm / 1.12) + 0.44 * Math.sin(mm / 2.81 + 0.8),
          across = normal + amplitude * strength * variation;
        return [along * u - across * v, along * v + across * u];
      });
      let path = `M${coordinate(points[0])}`;
      for (let i = 1; i < count - 1; i++) {
        const current = points[i], next = points[i + 1],
          middle = [(current[0] + next[0]) / 2, (current[1] + next[1]) / 2];
        path += `Q${coordinate(current)} ${coordinate(middle)}`;
      }
      paths.push(`${path}Q${coordinate(points[count - 1])} ${coordinate(points[count])}`);
    }
    intervals.sort((a, b) => a[0] - b[0]);
    let [start, end] = intervals[0];
    for (const [a, b] of intervals.slice(1)) {
      if (a <= end + tolerance) {
        end = Math.max(end, b);
      } else {
        draw(start, end);
        start = a;
        end = b;
      }
    }
    draw(start, end);
  }
  return paths.join('');
}

// Work in cut station and real elevation. Only close, grade-level concrete covers the soil.
function drawingExposedGroundEdges(edge, sectionPoint, paving, coreReach) {
  let [a, b] = edge;
  if (sectionPoint(a)[0] > sectionPoint(b)[0]) [a, b] = [b, a];
  const [low, yLow] = sectionPoint(a), [high, yHigh] = sectionPoint(b);
  if (high - low < 1e-6) return [];
  let runs = [[low, high]];
  function cover(from, to) {
    if (to <= from) return;
    runs = runs.flatMap(([start, end]) =>
      from >= end || to <= start ? [[start, end]]
        : [[start, Math.min(end, from)], [Math.max(start, to), end]].filter(([u, v]) => v - u > 1e-6));
  }
  if (coreReach > 0) cover(-coreReach, coreReach);
  const grade = s => yLow + (yHigh - yLow) * (s - low) / (high - low);
  for (const [[start, yStart], [end, yEnd]] of paving) {
    const from = Math.max(low, start), to = Math.min(high, end);
    if (to - from < 1e-6) continue;
    const gap = yStart + (yEnd - yStart) * (from - start) / (end - start) - grade(from),
      slope = (yEnd - yStart) / (end - start) - (yHigh - yLow) / (high - low);
    if (Math.abs(slope) < 1e-6) {
      if (gap >= -0.08 && gap <= 0.55) cover(from, to);
    } else {
      const lower = from + (-0.08 - gap) / slope, upper = from + (0.55 - gap) / slope;
      cover(Math.max(from, Math.min(lower, upper)), Math.min(to, Math.max(lower, upper)));
    }
  }
  return runs.map(interval => interval.map(s => drawingMix(a, b, (s - low) / (high - low))));
}
