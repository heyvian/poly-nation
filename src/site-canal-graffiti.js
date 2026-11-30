'use strict';

// Canal walls accumulate different hands and generations of paint across the seeded site.
const SITE_CANAL_LETTERS = {
  A: [[[0, 0], [0.42, 1], [0.84, 0]], [[0.18, 0.40], [0.67, 0.40]]],
  B: [[[0, 0], [0, 1], [0.57, 1], [0.79, 0.81], [0.66, 0.56], [0, 0.51]],
    [[0, 0.51], [0.68, 0.51], [0.88, 0.29], [0.69, 0.04], [0, 0]]],
  C: [[[0.82, 0.87], [0.60, 1], [0.20, 0.87], [0, 0.58], [0.05, 0.22], [0.30, 0.03], [0.80, 0.14]]],
  D: [[[0, 0], [0, 1], [0.48, 1], [0.82, 0.73], [0.87, 0.37], [0.57, 0.04], [0, 0]]],
  E: [[[0.79, 1], [0, 1], [0, 0], [0.84, 0]], [[0, 0.51], [0.63, 0.51]]],
  F: [[[0, 0], [0, 1], [0.83, 1]], [[0, 0.52], [0.65, 0.52]]],
  H: [[[0, 0], [0, 1]], [[0.83, 0], [0.83, 1]], [[0, 0.48], [0.83, 0.54]]],
  I: [[[0.10, 1], [0.72, 1]], [[0.41, 1], [0.41, 0]], [[0.11, 0], [0.73, 0]]],
  G: [[[0.84, 0.87], [0.58, 1], [0.17, 0.80], [0, 0.48], [0.17, 0.12], [0.59, 0], [0.82, 0.20], [0.82, 0.45], [0.51, 0.45]]],
  K: [[[0, 0], [0, 1]], [[0.85, 0.99], [0.04, 0.45], [0.84, 0]]],
  L: [[[0, 1], [0, 0], [0.83, 0.07]]],
  M: [[[0, 0], [0, 1], [0.45, 0.38], [0.85, 1], [0.85, 0]]],
  N: [[[0, 0], [0, 1], [0.83, 0], [0.83, 1]]],
  O: [[[0.23, 0.03], [0, 0.28], [0.02, 0.73], [0.24, 0.97], [0.62, 1],
    [0.86, 0.71], [0.85, 0.31], [0.58, 0], [0.23, 0.03]]],
  P: [[[0, 0], [0, 1], [0.65, 1], [0.83, 0.74], [0.66, 0.51], [0, 0.52]]],
  R: [[[0, 0], [0, 1], [0.59, 1], [0.83, 0.78], [0.69, 0.55], [0.02, 0.51]], [[0.30, 0.50], [0.86, 0]]],
  S: [[[0.83, 0.90], [0.52, 1], [0.13, 0.89], [0.03, 0.63], [0.72, 0.42], [0.85, 0.19],
    [0.61, 0], [0.14, 0.02], [0, 0.14]]],
  T: [[[0, 1], [0.86, 1]], [[0.45, 1], [0.46, 0]]],
  U: [[[0, 1], [0, 0.25], [0.18, 0.02], [0.56, 0], [0.81, 0.25], [0.83, 1]]],
  V: [[[0, 1], [0.36, 0], [0.86, 1]]],
  W: [[[0, 1], [0.14, 0], [0.44, 0.56], [0.70, 0], [0.87, 1]]],
  X: [[[0, 1], [0.87, 0]], [[0, 0], [0.87, 1]]],
  Y: [[[0, 1], [0.44, 0.54], [0.83, 1]], [[0.44, 0.54], [0.37, 0]]]
};
const SITE_CANAL_WORDS = ['WAVE', 'SILT', 'DRIFT', 'EDDY', 'RISE', 'VAST', 'LOST', 'FLO'];
// The language belongs to the project: car-free space, pleasure and desire at every age.
const SITE_CANAL_MESSAGES = ['FUCK CARS', 'SEX AT ANY AGE', 'HEDONISM', 'DESIRE HAS NO AGE',
  'PLEASURE IS PUBLIC', 'OLD STILL HOT', 'MORE PLEASURE', 'AGE IS NO END'];
const SITE_CANAL_TAGS = ['FLO', 'VAST', 'RIP', 'YES', 'KISS', 'REED', 'EDDY', 'SALT', 'BEND'];
const SITE_CANAL_INKS = [
  ['#283d46', '#72b9c1', '#e0d28e'], ['#533641', '#d48491', '#f1c7ae'],
  ['#394339', '#a6b972', '#dfcf90'], ['#3d3249', '#b09bc6', '#e1caed'],
  ['#4e3730', '#d49b58', '#f0d098'], ['#25474c', '#73bda0', '#d7e6af']
];
const SITE_CANAL_BUFF = ['#a6aba7', '#95a0a2', '#899797', '#b2ac9d', '#8d9087'];
const SITE_CANAL_WAVE = [[0.04, 0.24], [0.22, 0.19], [0.36, 0.26], [0.47, 0.54],
  [0.59, 0.76], [0.77, 0.80], [0.91, 0.65], [0.91, 0.45], [0.81, 0.37], [0.72, 0.50], [0.77, 0.60]];

function drawSiteCanalGraffiti(mesh, panels) {
  const batches = new Map(), banks = new Map(), spacing = 11.8;
  for (const panel of panels) {
    const { run, from, to, top, bottom } = panel;
    if (!banks.has(run)) banks.set(run, []);
    const slope = edge => (edge(to) - edge(from)) / (to - from),
      upper = slope(top), lower = slope(bottom);
    banks.get(run).push({ from, to, faces: [
      { x: -1, y: 0, z: 0, level: -from },
      { x: 1, y: 0, z: 0, level: to },
      { x: -upper, y: 1, z: 0, level: top(from) - upper * from - 0.025 },
      { x: lower, y: -1, z: 0, level: lower * from - bottom(from) - 0.012 }
    ] });
  }
  const pick = (options, roll) => options[Math.floor(roll() * options.length)];
  const aged = (color, mix) => '#' + rgb(color).map((v, i) =>
    Math.round(255 * (v * (1 - mix) + [0.60, 0.62, 0.60][i] * mix)).toString(16).padStart(2, '0')).join('');

  for (const [run, sections] of banks) {
    const { at, grade, level, length, reverse, seed } = run;
    // Artist positions are seeded in metres along the bank, independent of concrete formwork.
    const anchors = new Map();
    for (const section of sections)
      for (let i = Math.max(0, Math.floor(section.from / spacing) - 1);
        i <= Math.min(Math.ceil(length / spacing) - 1, Math.floor(section.to / spacing) + 1); i++) {
        if (!anchors.has(i)) anchors.set(i, []);
        anchors.get(i).push(section);
      }
    for (const [i, surfaces] of anchors) {
      const roll = random((seed ^ Math.imul(i + 1, 0x27d4eb2d)) >>> 0),
        cellEnd = Math.min(length, (i + 1) * spacing), cellWidth = cellEnd - i * spacing,
        center = i * spacing + cellWidth * (0.27 + roll() * 0.48),
        height = Math.min(4.7, grade(center) - level - 0.14);
      if (cellWidth < 1.65 || height < 0.30 || roll() < (cellWidth < 4 ? 0.59 : 0.09)) continue;

      // Work on a flat canvas in bank coordinates, then cut the strokes to each actual face.
      function paint(points, offset, color, role) {
        const polygon = points.map(([x, y]) => [center + (reverse ? -x : x), level + y, 0]),
          xs = polygon.map(([x]) => x), left = Math.min(...xs), right = Math.max(...xs),
          id = 'Site_Canal_Graffiti_' + role + '_' + color.slice(1);
        let batch = batches.get(id);
        for (const { from, to, faces } of surfaces) {
          if (left >= to || right <= from) continue;
          const cut = faces.reduce((shape, plane) => clipDrawingPolygon(shape, plane), polygon);
          if (cut.length < 3) continue;
          if (!batch) batches.set(id, batch = { color: rgb(color), polygons: [] });
          batch.polygons.push(cut.map(([x, y]) => at(x, y, offset)));
        }
      }
      function stroke(points, width, offset, color, role) {
        for (let j = 1; j < points.length; j++) {
          const [x, y] = points[j - 1], [u, v] = points[j],
            d = Math.hypot(u - x, v - y), r = width / 2;
          if (d < 0.001) continue;
          const a = r * (y - v) / d, b = r * (u - x) / d;
          paint([[x + a, y + b], [x - a, y - b], [u - a, v - b], [u + a, v + b]], offset, color, role);
          if (j < points.length - 1 && width > 0.07)
            paint([[u - r, v], [u, v - r], [u + r, v], [u, v + r]], offset, color, role);
        }
      }
      function lettering(word, x, y, h, limit, offset, inks, style) {
        const [outline, fill, glint] = inks, thin = style === 'hand',
          step = style === 'throwup' ? 0.78 : 0.95,
          w = Math.min(h * (thin ? 0.91 : 1.02), limit / (word.length * step)),
          lean = (roll() - 0.39) * (thin ? 0.98 : 0.62),
          role = thin ? 'Tags' : style === 'throwup' ? 'Throwups' : 'Pieces';
        x -= w * word.length * step / 2;
        for (const [j, letter] of Array.from(word).entries()) {
          const jitter = (roll() - 0.5) * h * (thin ? 0.29 : 0.35), rise = 0.83 + roll() * 0.29;
          for (const path of SITE_CANAL_LETTERS[letter] ?? []) {
            const points = path.map(([u, v]) => [x + (j * step + u + lean * v) * w, y + v * h * rise + jitter]);
            if (!thin && style === 'piece')
              stroke(points.map(([a, b]) => [a + 0.14 * w, b - 0.13 * h]), h * 0.29, offset, outline, role);
            stroke(points, h * (thin ? 0.081 : style === 'throwup' ? 0.40 : 0.30),
              offset + 0.002, outline, role);
            if (!thin) stroke(points, h * (style === 'throwup' ? 0.26 : 0.17), offset + 0.004, fill, role);
            if (!thin && path.length > 4 && roll() > 0.48) {
              const [p, q] = points.slice(1, 3);
              stroke([[p[0], p[1] + h * 0.057], [q[0], q[1] + h * 0.057]], h * 0.035, offset + 0.005, glint, role);
            }
          }
        }
        if (thin && roll() > 0.43) stroke([[x - 0.15 * h, y - h * 0.15], [x + w * word.length * 0.54, y - h * 0.23],
          [x + w * word.length * step, y - h * 0.07]], h * 0.053, offset + 0.004, outline, role);
        return w * word.length * step;
      }
      function buff(x, y, w, h, offset) {
        const roller = pick(SITE_CANAL_BUFF, roll), rough = roll() * 0.17 + 0.03;
        paint([[x, y + h * rough], [x + w * 0.33, y], [x + w * 0.79, y + h * 0.024], [x + w, y + h * 0.13],
          [x + w * 0.96, y + h * 0.85], [x + w * 0.74, y + h * 0.94], [x + w * 0.28, y + h],
          [x - w * 0.04, y + h * 0.90]], offset, roller, 'Buff');
        stroke([[x + w * 0.07, y + h * 0.33], [x + w * 0.88, y + h * 0.38]],
          h * 0.16, offset + 0.001, aged(roller, 0.44), 'Buff');
      }
      const old = pick(SITE_CANAL_INKS, roll), fresh = pick(SITE_CANAL_INKS, roll),
        contrast = roll(), h = Math.min(height * 0.62, 2.25), w = Math.min(cellWidth * 0.97, 9.7),
        baseline = Math.max(0.15, height * 0.19), variation = (roll() - 0.5) * w * 0.57;
      const ghosts = old.map(color => aged(color, 0.55 + roll() * 0.23));
      if (contrast < 0.15 && h > 0.50) {
        const points = SITE_CANAL_WAVE.map(([u, v]) => [(u - 0.55) * w * 1.24, baseline + v * h * 1.20]);
        stroke(points, h * 0.58, 0.012, ghosts[0], 'Murals');
        stroke(points, h * 0.37, 0.014, ghosts[1], 'Murals');
        stroke(points.map(([x, y]) => [x + h * 0.19, y + 0.08 * h]), h * 0.09, 0.018, ghosts[2], 'Murals');
      } else {
        lettering(pick(SITE_CANAL_WORDS, roll), -variation, baseline + h * 0.12,
          h * 1.12, w * 1.2, 0.012, ghosts, 'throwup');
      }
      if (contrast < 0.76) buff(-w * 0.32 + variation * 0.32, baseline + h * 0.19, w * 0.66, h * 0.64, 0.022);
      const message = contrast < 0.36 && w > 4
        ? (roll() < 0.39 ? 'FUCK CARS' : pick(SITE_CANAL_MESSAGES, roll)) : pick(SITE_CANAL_WORDS, roll),
        markHeight = Math.min(h * (0.68 + roll() * 0.32), message.length > 10 ? w * 0.13 : h),
        markY = baseline + h * (roll() * 0.46 - 0.08),
        markWidth = lettering(message, variation, markY, markHeight, w, 0.030, fresh,
          contrast < 0.35 ? 'hand' : contrast < 0.63 ? 'piece' : 'throwup');
      if (contrast > 0.54 && contrast < 0.89) buff(variation - w * 0.21, markY - h * 0.19,
        w * (0.22 + roll() * 0.31), h * 0.62, 0.041);
      lettering(contrast > 0.84 && w > 4 ? 'FUCK CARS' : pick(SITE_CANAL_TAGS, roll),
        variation + w * (0.12 + roll() * 0.20), baseline + h * (0.26 + roll() * 0.44), h * 0.42,
        w * 0.57, 0.050, [pick(['#eee8d7', '#302a31', '#6b3344', '#e8ba71', '#315d65'], roll)], 'hand');
      if (contrast < 0.53) lettering(pick(SITE_CANAL_TAGS, roll), variation - w * 0.31, baseline * 0.69,
        h * 0.27, w * 0.37, 0.056, [fresh[0]], 'hand');

      const focus = center + (reverse ? -variation : variation);
      if (markWidth > 1.4 && height > 0.6 && surfaces.some(({ from, to }) => focus > from && focus < to)) {
        const point = at(focus, level + markY + markHeight * 0.53, 0), inward = sub(at(focus, point[1], 1), point);
        (mesh.canalWallViews ??= []).push({ point, az: Math.atan2(inward[2], inward[0]), height, letterHeight: markHeight });
      }
    }
  }
  for (const [layer, { color, polygons }] of batches) {
    mesh.mark(layer, layer.includes('_Buff_') ? 'Canal graffiti · roller overpaint' : 'Canal graffiti · painted tags and pieces');
    for (const polygon of polygons)
      for (let i = 1; i + 1 < polygon.length; i++) mesh.tri(polygon[0], polygon[i], polygon[i + 1], color);
  }
}
