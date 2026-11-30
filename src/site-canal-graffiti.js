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
  L: [[[0, 1], [0, 0], [0.83, 0.07]]],
  N: [[[0, 0], [0, 1], [0.83, 0], [0.83, 1]]],
  O: [[[0.23, 0.03], [0, 0.28], [0.02, 0.73], [0.24, 0.97], [0.62, 1],
    [0.86, 0.71], [0.85, 0.31], [0.58, 0], [0.23, 0.03]]],
  R: [[[0, 0], [0, 1], [0.59, 1], [0.83, 0.78], [0.69, 0.55], [0.02, 0.51]], [[0.30, 0.50], [0.86, 0]]],
  S: [[[0.83, 0.90], [0.52, 1], [0.13, 0.89], [0.03, 0.63], [0.72, 0.42], [0.85, 0.19],
    [0.61, 0], [0.14, 0.02], [0, 0.14]]],
  T: [[[0, 1], [0.86, 1]], [[0.45, 1], [0.46, 0]]],
  V: [[[0, 1], [0.36, 0], [0.86, 1]]],
  W: [[[0, 1], [0.14, 0], [0.44, 0.56], [0.70, 0], [0.87, 1]]],
  Y: [[[0, 1], [0.44, 0.54], [0.83, 1]], [[0.44, 0.54], [0.37, 0]]]
};
const SITE_CANAL_WORDS = ['WAVE', 'WEIR', 'SILT', 'FLO', 'ECHO', 'DRIFT', 'BEND', 'REED', 'EDDY', 'RISE', 'VAST', 'LOST'];
const SITE_CANAL_INKS = [
  ['#283d46', '#72b9c1', '#e0d28e'], ['#533641', '#d48491', '#f1c7ae'],
  ['#394339', '#a6b972', '#dfcf90'], ['#3d3249', '#b09bc6', '#e1caed'],
  ['#4e3730', '#d49b58', '#f0d098'], ['#25474c', '#73bda0', '#d7e6af']
];
const SITE_CANAL_BUFF = ['#a6aba7', '#95a0a2', '#899797', '#b2ac9d', '#8d9087'];
const SITE_CANAL_WAVE = [[0.04, 0.24], [0.22, 0.19], [0.36, 0.26], [0.47, 0.54],
  [0.59, 0.76], [0.77, 0.80], [0.91, 0.65], [0.91, 0.45], [0.81, 0.37], [0.72, 0.50], [0.77, 0.60]];

function drawSiteCanalGraffiti(mesh, panels) {
  const batches = new Map();
  function ink(layer, color) {
    // Batch by color as well as treatment so the exported model retains its paint palette.
    const id = `${layer}_${color.slice(1)}`;
    if (!batches.has(id)) batches.set(id, { color: rgb(color), patches: [], strokes: [] });
    return batches.get(id);
  }
  function paintStroke(points, width, plot, brush, linework, rounded = false) {
    const radius = width / 2;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], dx = b[0] - a[0], dy = b[1] - a[1],
        scale = radius / Math.hypot(dx, dy), nx = -dy * scale, ny = dx * scale,
        corners = [plot(a[0] - nx, a[1] - ny), plot(b[0] - nx, b[1] - ny),
          plot(b[0] + nx, b[1] + ny), plot(a[0] + nx, a[1] + ny)];
      brush.patches.push(corners);
      if (linework) brush.strokes.push([corners[0], corners[1]], [corners[2], corners[3]]);
    }
    // Rounded spray caps and chamfered block paint suggest different cans and hands.
    const sides = rounded ? 6 : 4;
    for (const [x, y] of rounded ? points : points.slice(1, -1)) {
      brush.patches.push(Array.from({ length: sides }, (_, i) => {
        const angle = i * TAU / sides;
        return plot(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
      }));
    }
  }
  for (const { from, to, at, top, bottom, seed } of panels) {
    const length = to - from;
    if (length < 1.15) continue;
    const stations = [from, (from + to) / 2, to],
      low = Math.max(...stations.map(bottom)) + 0.055,
      high = Math.min(...stations.map(top)) - 0.065,
      height = high - low;
    if (!(height >= 0.24)) continue;
    const roll = random(seed), style = roll();
    if (style < 0.10) continue;
    const first = at(from, 0, 0), last = at(to, 0, 0), water = at(from, 0, 1),
      reverse = (first[2] - last[2]) * (water[0] - first[0]) +
        (last[0] - first[0]) * (water[2] - first[2]) < 0,
      map = (x, y, offset) => {
        const station = clamp(x, 0.025, length - 0.025);
        return at(reverse ? to - station : from + station, clamp(y, low - 0.03, high + 0.035), offset);
      },
      word = SITE_CANAL_WORDS[Math.floor(roll() * SITE_CANAL_WORDS.length)],
      [edge, body, accent] = SITE_CANAL_INKS[Math.floor(roll() * SITE_CANAL_INKS.length)],
      buffed = style < 0.32, tag = style > 0.89, bubble = style >= 0.46 && style < 0.69,
      mural = style >= 0.32 && style < 0.43 && height > 1.25 && length > 4.1,
      spacing = bubble ? 0.82 : tag ? 0.76 : 0.91,
      // Tall lettering can fill a deep wall without spilling across the ends of a narrow panel.
      letterHeight = Math.min(tag ? 1.05 : 2.35, height * (tag ? 0.59 : 0.64), length * 0.44),
      letterWidth = Math.min(letterHeight * (tag ? 1.28 : 0.95), length * 0.85 / (word.length * spacing + 0.68)),
      width = letterWidth * (word.length * spacing + 0.46),
      gutter = 0.06 + letterWidth * 0.18,
      left = gutter + (length - width - 2 * gutter) * (0.18 + roll() * 0.64),
      // Leave room for the biggest possible overhang from the shifted outline, joints and underline.
      base = low + 0.25 * letterHeight + (height - 1.54 * letterHeight) * (0.22 + roll() * 0.56),
      tilt = (roll() - 0.37) * (tag ? 0.68 : bubble ? 0.43 : 0.59),
      kind = mural ? 'Site_Canal_Graffiti_Murals' : tag ? 'Site_Canal_Graffiti_Tags' : 'Site_Canal_Graffiti';
    const plot = (offset, ox = 0, oy = 0) => (x, y) =>
      map(left + x * letterWidth + ox, base + y * letterHeight + oy, offset);
    if (!tag && !buffed && height >= 0.8 && length >= 2.5) {
      const point = map(left + width / 2, base + letterHeight * 0.53, 0),
        inward = sub(map(left + width / 2, point[1], 1), point);
      (mesh.canalWallViews ??= []).push({ point, az: Math.atan2(inward[2], inward[0]), height, letterHeight });
    }
    if (mural) {
      // Small waterfront pieces mix abstract wave lettering, spray halos and glints.
      const waves = offset => (u, v) => map(length * (0.09 + u * 0.82), base + letterHeight * v, offset);
      paintStroke(SITE_CANAL_WAVE, 0.22, waves(0.014), ink(kind, edge), true, true);
      paintStroke(SITE_CANAL_WAVE, 0.145, waves(0.023), ink(kind, body), false, true);
      paintStroke([[0.02, 0.10], [0.19, 0.06], [0.34, 0.09], [0.45, 0.17], [0.57, 0.37], [0.72, 0.25], [0.89, 0.29]],
        0.065, waves(0.030), ink(kind, accent), true, true);
      paintStroke([[0.06, 0.71], [0.13, 0.75], [0.22, 0.73]], 0.053, waves(0.031), ink(kind, accent), false, true);
      paintStroke([[0.31, 0.88], [0.35, 0.99]], 0.055, waves(0.033), ink(kind, accent), false, true);
      continue;
    }
    if (!tag && !buffed && style < 0.72) {
      const haze = plot(0.012), middle = width / letterWidth * 0.5;
      paintStroke([[0.03, 0.49], [middle * 0.48, 0.61], [middle, 0.54], [middle * 1.56, 0.68], [middle * 1.90, 0.57]],
        0.56, haze, ink(kind, accent), false, true);
    }
    for (const [i, letter] of Array.from(word).entries()) {
      const wobble = (roll() - 0.5) * (tag ? 0.20 : 0.27), h = 0.89 + roll() * 0.19,
        lean = tilt + (roll() - 0.5) * 0.32, side = 0.88 + roll() * 0.19;
      for (const stroke of SITE_CANAL_LETTERS[letter]) {
        const points = stroke.map(([x, y]) => [i * spacing + x * side + y * lean, y * h + wobble]),
          shadow = plot(0.018, 0.13 * letterWidth, -0.11 * letterHeight),
          outline = bubble ? 0.46 : 0.35, fill = bubble ? 0.32 : 0.22;
        if (!tag) paintStroke(points, outline, shadow, ink(kind, edge), false, bubble);
        paintStroke(points, tag ? 0.105 : outline, plot(0.023), ink(kind, edge), true, tag || bubble);
        if (tag) continue;
        paintStroke(points, fill, plot(0.029), ink(kind, buffed ? SITE_CANAL_BUFF[2] : body), false, bubble);
        // A broken highlight follows the upper edges of some letters and reveals the spray direction.
        if (!buffed && (i + stroke.length) % 3 !== 0) {
          const high = points.findIndex(([, v], j) => j > 0 && v > 0.53 && points[j - 1][1] > 0.53);
          if (high > 0) paintStroke(points.slice(high - 1, high + 1), 0.052,
            plot(0.035, -0.03 * letterWidth, 0.055 * letterHeight), ink(kind, accent), false, true);
        }
      }
    }
    const end = width / letterWidth;
    if (tag) paintStroke([[0.02, -0.12], [end * 0.44, -0.16], [end * 0.76, -0.09], [end, 0.10]],
      0.068, plot(0.037), ink(kind, edge), true, true);
    else if (roll() > 0.26) paintStroke([[0.02, -0.17], [end * 0.53, -0.19], [end - 0.08, -0.075], [end - 0.26, 0.015]],
      0.072, plot(0.036), ink(kind, accent), true, true);
    if (!tag && !buffed && style < 0.68)
      for (const u of [end * 0.22, end * 0.71]) {
        const tail = 0.17 + roll() * 0.20;
        paintStroke([[u, 0.12], [u + 0.035, -tail]], 0.038, plot(0.033), ink(kind, body), false, true);
      }
    if (buffed) {
      // Irregular roller bands leave fragments of the older piece at the edge of the patch.
      const buff = 'Site_Canal_Graffiti_Buff',
        x = left + width * (0.12 + roll() * 0.15), w = Math.min(length - x - 0.07, width * (0.53 + roll() * 0.46)),
        y = Math.max(low, base - letterHeight * 0.14), h = Math.min(high - y, letterHeight * (0.80 + roll() * 0.36)),
        fill = ink(buff, SITE_CANAL_BUFF[Math.floor(roll() * SITE_CANAL_BUFF.length)]),
        band = [[x, y + h * 0.04], [x + w * 0.62, y], [x + w, y + h * 0.025], [x + w * 0.99, y + h * 0.91],
          [x + w * 0.36, y + h], [x + w * 0.02, y + h * 0.94]].map(([u, v]) => map(u, v, 0.041));
      fill.patches.push(band);
      if (roll() > 0.28) {
        const lastPass = ink(buff, SITE_CANAL_BUFF[Math.floor(roll() * SITE_CANAL_BUFF.length)]),
          corner = (u, v) => map(x + w * u, y + h * v, 0.048);
        lastPass.patches.push([corner(0.06, 0.14), corner(0.94, 0.15), corner(0.94, 0.39), corner(0.06, 0.38)]);
      }
      fill.strokes.push([band[2], band[3]], [band[4], band[5]]);
      if (roll() > 0.56) {
        const hand = (u, v) => map(x + w * (0.54 + 0.38 * u), y + h * (0.18 + 0.30 * v), 0.056);
        paintStroke([[0, 0.03], [0.13, 0.83], [0.38, 0.72], [0.26, 0.2], [0.52, 0.50],
          [0.65, 0.26], [0.88, 0.38], [1, 0.52]], 0.075, hand, ink('Site_Canal_Graffiti_Tags', edge), true);
      }
    }
  }
  for (const [layer, { color, patches, strokes }] of batches) {
    mesh.mark(layer, layer.includes('_Buff_') ? 'Canal graffiti · roller overpaint' : 'Canal graffiti · painted tags and pieces');
    for (const polygon of patches)
      for (let i = 1; i + 1 < polygon.length; i++) mesh.tri(polygon[0], polygon[i], polygon[i + 1], color);
    const line = mesh.textureLine ?? mesh.line;
    for (const [a, b] of strokes) line(a, b, color);
  }
}
