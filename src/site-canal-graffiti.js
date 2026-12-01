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
  J: [[[0.12, 1], [0.82, 1]], [[0.68, 1], [0.68, 0.24], [0.49, 0.02], [0.14, 0.06], [0, 0.27]]],
  G: [[[0.84, 0.87], [0.58, 1], [0.17, 0.80], [0, 0.48], [0.17, 0.12], [0.59, 0], [0.82, 0.20], [0.82, 0.45], [0.51, 0.45]]],
  K: [[[0, 0], [0, 1]], [[0.85, 0.99], [0.04, 0.45], [0.84, 0]]],
  L: [[[0, 1], [0, 0], [0.83, 0.07]]],
  M: [[[0, 0], [0, 1], [0.45, 0.38], [0.85, 1], [0.85, 0]]],
  N: [[[0, 0], [0, 1], [0.83, 0], [0.83, 1]]],
  Ñ: [[[0, 0], [0, 1], [0.83, 0], [0.83, 1]],
    [[0.14, 1.16], [0.29, 1.24], [0.54, 1.14], [0.73, 1.22]]],
  O: [[[0.23, 0.03], [0, 0.28], [0.02, 0.73], [0.24, 0.97], [0.62, 1],
    [0.86, 0.71], [0.85, 0.31], [0.58, 0], [0.23, 0.03]]],
  P: [[[0, 0], [0, 1], [0.65, 1], [0.83, 0.74], [0.66, 0.51], [0, 0.52]]],
  Q: [[[0.23, 0.03], [0, 0.28], [0.02, 0.73], [0.24, 0.97], [0.62, 1],
    [0.86, 0.71], [0.85, 0.31], [0.58, 0], [0.23, 0.03]], [[0.50, 0.34], [0.89, -0.04]]],
  R: [[[0, 0], [0, 1], [0.59, 1], [0.83, 0.78], [0.69, 0.55], [0.02, 0.51]], [[0.30, 0.50], [0.86, 0]]],
  S: [[[0.83, 0.90], [0.52, 1], [0.13, 0.89], [0.03, 0.63], [0.72, 0.42], [0.85, 0.19],
    [0.61, 0], [0.14, 0.02], [0, 0.14]]],
  T: [[[0, 1], [0.86, 1]], [[0.45, 1], [0.46, 0]]],
  U: [[[0, 1], [0, 0.25], [0.18, 0.02], [0.56, 0], [0.81, 0.25], [0.83, 1]]],
  V: [[[0, 1], [0.36, 0], [0.86, 1]]],
  W: [[[0, 1], [0.14, 0], [0.44, 0.56], [0.70, 0], [0.87, 1]]],
  X: [[[0, 1], [0.87, 0]], [[0, 0], [0.87, 1]]],
  Y: [[[0, 1], [0.44, 0.54], [0.83, 1]], [[0.44, 0.54], [0.37, 0]]],
  Z: [[[0.04, 0.96], [0.82, 1], [0.05, 0.04], [0.86, 0]]],
  '!': [[[0.40, 1], [0.43, 0.29]], [[0.41, 0.05], [0.43, 0.01]]],
  '?': [[[0.05, 0.79], [0.21, 0.98], [0.58, 1], [0.81, 0.81], [0.79, 0.66],
    [0.44, 0.47], [0.43, 0.27]], [[0.42, 0.04], [0.43, 0.01]]],
  '+': [[[0.07, 0.49], [0.77, 0.49]], [[0.42, 0.18], [0.42, 0.82]]],
  '.': [[[0.38, 0.03], [0.44, 0.02]]]
};
const SITE_CANAL_WORDS = ['WAVE', 'SILT', 'DRIFT', 'EDDY', 'RISE', 'VAST', 'LOST', 'FLO',
  'SPARK', 'MOSS', 'REWILD', 'SPORE', 'WREN', 'ROOTS', 'GLINT', 'RIPPLE', 'TIDE', 'HALO'];
// The language belongs to the project: car-free space, care, play and desire at every age.
const SITE_CANAL_MESSAGES = ['SEX AT ANY AGE', 'HEDONISM', 'DESIRE HAS NO AGE', 'PLEASURE IS PUBLIC',
  'OLD STILL HOT', 'MORE PLEASURE', 'AGE IS NO END', 'STREETS FOR PEOPLE', 'CARE IS PUBLIC',
  'ROOM TO PLAY', 'FOLLOW THE WATER', 'WE BELONG', 'GROW TOGETHER', 'WILD AT HEART',
  'LET THE BOW BEND', 'ROOM TO GROW', 'SHARE THE BANK', 'WALK HOME'];
const SITE_CANAL_TAGS = ['FLO', 'VAST', 'RIP', 'YES', 'KISS', 'REED', 'EDDY', 'SALT', 'BEND',
  'BUZZ', 'FERN', 'WING', 'POLLEN', 'GLOW', 'INLET', 'BOW', 'LARK'];
const SITE_CANAL_SHORT_MESSAGES = ['GO SLOW', 'WALK HOME', 'MAKE ROOM', 'PLAY ON', 'TAKE THE PATH',
  'SLOW STREETS', 'STAY CURIOUS', 'LET IT GROW'];
const SITE_ANTI_CAR_FREQUENCY = 1 / 3;
const SITE_CANAL_INKS = [
  ['#283d46', '#72b9c1', '#e0d28e'], ['#533641', '#d48491', '#f1c7ae'],
  ['#394339', '#a6b972', '#dfcf90'], ['#3d3249', '#b09bc6', '#e1caed'],
  ['#4e3730', '#d49b58', '#f0d098'], ['#25474c', '#73bda0', '#d7e6af'],
  ['#374465', '#7999ca', '#d5dbef'], ['#67423d', '#c37a63', '#f4c49f'],
  ['#484752', '#bfaa62', '#f0d8a2']
];
const SITE_CANAL_BUFF = ['#a6aba7', '#95a0a2', '#899797', '#b2ac9d', '#8d9087'];
const SITE_CANAL_WAVE = [[0.04, 0.24], [0.22, 0.19], [0.36, 0.26], [0.47, 0.54],
  [0.59, 0.76], [0.77, 0.80], [0.91, 0.65], [0.91, 0.45], [0.81, 0.37], [0.72, 0.50], [0.77, 0.60]];

// Specific messages stay inside the registered design parcel. The two housing pieces get first pick of banks near the core.
const SITE_PARCEL_CANAL_ART = [
  { title: 'Housing on the bridge now!', lines: ['HOUSING ON THE', 'BRIDGE NOW!'], width: 12.6, ink: 0, style: 'piece', priority: true },
  { title: 'Take over Crowchild.', lines: ['TAKE OVER', 'CROWCHILD.'], width: 10.6, ink: 4, style: 'throwup', priority: true },
  { title: 'Our food deserves kindness too!', lines: ['OUR FOOD DESERVES', 'KINDNESS TOO!'], width: 13.2, ink: 2, style: 'piece' },
  { title: 'No creosote', lines: ['CREOSOTE'], width: 10.8, ink: 1, style: 'piece', crossed: true },
  { title: 'No more creosote', lines: ['NO MORE CREOSOTE'], width: 11.0, ink: 0, style: 'hand' },
  { title: 'Billionaires out', lines: ['BILLIONAIRES OUT'], width: 10.8, ink: 0, style: 'hand' },
  { title: 'No landlords', lines: ['NO LANDLORDS'], width: 9.5, ink: 1, style: 'throwup' },
  { title: 'Sex is joy', lines: ['SEX IS JOY'], width: 9.2, ink: 3, style: 'piece' },
  { title: 'Erotic joy belongs here', lines: ['EROTIC JOY', 'BELONGS HERE'], width: 10.2, ink: 1, style: 'hand' },
  { title: 'Play is for everyone', lines: ['PLAY IS FOR EVERYONE'], width: 11.8, ink: 4, style: 'throwup' },
  { title: 'Love the outdoors', lines: ['LOVE THE OUTDOORS'], width: 11.1, ink: 2, style: 'hand' },
  { title: 'Blimps bring the next room', lines: ['BLIMPS BRING', 'THE NEXT ROOM'], width: 11.4, ink: 5, style: 'piece' }
];

function siteCanalPaintFace({ run, from, to, top, bottom }) {
  const slope = edge => (edge(to) - edge(from)) / (to - from), upper = slope(top), lower = slope(bottom);
  return { run, from, to, top, bottom, faces: [
    { x: -1, y: 0, z: 0, level: -from },
    { x: 1, y: 0, z: 0, level: to },
    { x: -upper, y: 1, z: 0, level: top(from) - upper * from - 0.025 },
    { x: lower, y: -1, z: 0, level: lower * from - bottom(from) - 0.012 }
  ] };
}

function siteParcelCanalArt(panels, { registration, position, radius, coaster, swing }) {
  const banks = new Map(), result = [], reserved = new Map(), scale = westVillageScale(registration);
  for (const face of panels) {
    if (!banks.has(face.run.key)) banks.set(face.run.key, []);
    banks.get(face.run.key).push(face);
  }
  for (const sections of banks.values()) sections.sort((a,b) => a.from-b.from);
  const muralBanks = siteMuralBanks(banks), anchors = siteMuralAnchors(registration,coaster,swing),
    ordinaryBanks = [...banks.values()], sizes = [1, 0.80, 0.64, 0.51];
  // Commissioned paintings get first pick. Other pieces still stay inside the project parcel.
  for (const spec of [...SITE_CANAL_MURALS,...SITE_PARCEL_CANAL_ART]) {
    const mural = Boolean(spec.id), anchor = anchors[spec.id], atBoat = spec.id === 'mountains' && Boolean(swing);
    let best;
    for (const size of mural ? [...sizes,0.40] : sizes) {
      const width = spec.width * size, height = (mural ? spec.rise*0.54 : spec.priority ? 1.30 : 1.15) * size,
        artworkHeight = mural ? spec.rise * size : height * (spec.crossed ? 2.40 : 1.22 + (spec.lines.length - 1) * 1.44);
      for (const sections of mural ? muralBanks : ordinaryBanks) {
        const { run } = sections[0], { at, level, length } = run;
        for (let center = width / 2 + 0.24; center <= length - width / 2 - 0.24; center += mural ? 0.85 : 1.4) {
          const left = center - width / 2, right = center + width / 2, point = at(center,level),
            distance = Math.hypot(...sub([point[0],point[2]],anchor ?? position));
          if (mural && distance > spec.reach) continue;
          const inward = sub(at(center,level,1),point), bank = { point, inward };
          const waterSide = dot(inward,sub(point,[position[0],level,position[1]]))/Math.max(distance,1),
            clearOfModules = radius + MODULE.depth + 3, target = spec.priority ? clearOfModules : radius+34+(spec.ink%4)*11,
            foreground = spec.priority ? 4*Math.max(0,clearOfModules-2-distance)+18*Math.max(0,0.12-waterSide) : 0,
            // The coaster painting reads from across the water. Favor the bank that faces the river.
            riverView = spec.id === 'coaster' ? 20*Math.max(0,0.56-inward[2]) : 0,
            boatView = atBoat ? 15*Math.max(0,0.45-dot(inward,sub([anchor[0],level,anchor[1]],point))/Math.max(distance,1)) : 0,
            score = mural ? distance+(1-size)*(atBoat ? 18 : 43)+riverView+boatView
              : Math.abs(target-distance)+foreground+(1-size)*(spec.priority ? 19 : 60);
          if (best && score >= best.score) continue;
          let top = Infinity, bottom = -Infinity, end = left;
          const extent = [];
          for (const face of sections) {
            if (face.to <= end || face.from > end + 0.025) continue;
            const a = end, b = Math.min(face.to,right), id = (face.segment ?? run).key, shift = face.shift ?? 0;
            if (reserved.get(id)?.some(([lo,hi]) => a-shift < hi+0.48 && b-shift > lo-0.48)) break;
            top = Math.min(top,face.top(a),face.top(b));
            bottom = Math.max(bottom,face.bottom(a),face.bottom(b));
            extent.push({ id, from:a-shift, to:b-shift });
            end = b;
            if (end >= right) break;
          }
          if (end < right || top - bottom < artworkHeight + (mural ? 0.08 : 0.24)) continue;
          const samples = Math.ceil(width / 0.55);
          if (spec.id !== 'wien' && !Array.from({length:samples+1}, (_,i) => {
            const [u,,v] = at(left+width*i/samples,level,0.06), p = westVillageToPage([u,v],registration);
            return westVillageInside(p) && westVillageParcelEdge(p)*scale > 0.33;
          }).every(Boolean)) continue;
          const base = spec.align === 'water' ? bottom+0.015 :
            Math.max(bottom+(mural ? 0.034 : spec.crossed ? 0.47*height : 0.27),
              (bottom+top-artworkHeight)/2+(mural ? 0 : 0.18));
          best = { spec, run, center, width, height, score, base, artworkHeight, bank, extent };
        }
      }
    }
    if (!best) continue;
    for (const {id,from,to} of best.extent) {
      if (!reserved.has(id)) reserved.set(id,[]);
      reserved.get(id).push([from,to]);
    }
    result.push(best);
  }
  return result;
}

function paintParcelCanalPiece({ spec, run, base, width, height: h }, { lettering, stroke }) {
  const y = base-run.level, inks = SITE_CANAL_INKS[spec.ink], role = 'Parcel_Motifs',
    text = (line, at, low, height, limit, paints = inks, style = spec.style) =>
      lettering(line, at, low, height, limit, 0.068, paints, style);
  const rise = (spec.lines.length-1)*h*1.44;
  for (const [i,line] of spec.lines.entries())
    text(line, spec.lines.length > 1 ? (i ? 0.045 : -0.024)*width : 0, y+rise-i*h*1.44, h, width*0.79);
  if (spec.crossed) {
    const ring = Array.from({length:25}, (_,i) => [Math.cos(i*TAU/24)*h*1.0, y+h*(0.62+Math.sin(i*TAU/24)*0.91)]);
    stroke(ring, h*0.17, 0.081, '#a73742', role);
    stroke([ring[9],ring[21]], h*0.19, 0.084, '#a73742', role);
  }
}

const siteCanalInk = (options, roll) => options[Math.floor(roll() * options.length)];
const siteCanalAged = (color, mix) => '#' + rgb(color).map((v, i) =>
  Math.round(255 * (v * (1 - mix) + [0.60, 0.62, 0.60][i] * mix)).toString(16).padStart(2, '0')).join('');

// The same hand-drawn stroke geometry projects onto the built wall and its drawing elevation.
function siteCanalPainter(run, surfaces, center, roll, emit) {
  const { level, reverse } = run;
  // Work on a flat canvas in bank coordinates, then cut the strokes to each actual face.
  function paint(points, offset, color, role) {
    const polygon = points.map(([x, y]) => [center + (reverse ? -x : x), level + y, 0]),
      xs = polygon.map(([x]) => x), left = Math.min(...xs), right = Math.max(...xs);
    for (const surface of surfaces) {
      const { from, to, faces } = surface;
      if (left >= to || right <= from) continue;
      const cut = faces.reduce((shape, plane) => clipDrawingPolygon(shape, plane), polygon);
      if (cut.length >= 3) emit(cut, offset, color, role, surface);
    }
  }
  function fill(points, offset, color, role) {
    // Triangulate concave shapes like suit symbols before trimming them to the concrete.
    for (const face of extrudePolygon(points,0,1))
      if (face.every(point => point[2] === 1)) paint(face,offset,color,role);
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
    const [outline, fill, glint] = inks, thin = style === 'hand', caption = style === 'mural',
      step = caption ? 1.17 : style === 'throwup' ? 0.78 : 0.95,
      w = Math.min(h * (thin ? 0.91 : 1.02), limit / (word.length * step)),
      lean = (roll() - 0.39) * (caption ? 0.22 : thin ? 0.98 : 0.62),
      role = thin ? 'Tags' : style === 'throwup' ? 'Throwups' : 'Pieces';
    x -= w * word.length * step / 2;
    for (const [j, letter] of Array.from(word).entries()) {
      const jitter = (roll() - 0.5) * h * (caption ? 0.09 : thin ? 0.29 : 0.35),
        rise = caption ? 0.94 + roll() * 0.12 : 0.83 + roll() * 0.29;
      for (const path of SITE_CANAL_LETTERS[letter] ?? []) {
        const points = path.map(([u, v]) => [x + (j * step + u + lean * v) * w, y + v * h * rise + jitter]);
        if (!thin && style === 'piece')
          stroke(points.map(([a, b]) => [a + 0.14 * w, b - 0.13 * h]), h * 0.29, offset, outline, role);
        stroke(points, h * (caption ? 0.18 : thin ? 0.081 : style === 'throwup' ? 0.40 : 0.30),
          offset + 0.002, outline, role);
        if (!thin) stroke(points, h * (caption ? 0.092 : style === 'throwup' ? 0.26 : 0.17), offset + 0.004, fill, role);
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
    const roller = siteCanalInk(SITE_CANAL_BUFF, roll), rough = roll() * 0.17 + 0.03;
    paint([[x, y + h * rough], [x + w * 0.33, y], [x + w * 0.79, y + h * 0.024], [x + w, y + h * 0.13],
      [x + w * 0.96, y + h * 0.85], [x + w * 0.74, y + h * 0.94], [x + w * 0.28, y + h],
      [x - w * 0.04, y + h * 0.90]], offset, roller, 'Buff');
    stroke([[x + w * 0.07, y + h * 0.33], [x + w * 0.88, y + h * 0.38]],
      h * 0.16, offset + 0.001, siteCanalAged(roller, 0.44), 'Buff');
  }
  return { fill, stroke, lettering, buff };
}

function drawSiteCanalGraffiti(mesh, panels, authored = []) {
  const batches = new Map(), banks = new Map(), visible = new Map(), reserved = new Map(), spacing = 11.8;
  for (const panel of panels) {
    const { run } = panel, face = siteCanalPaintFace(panel);
    if (!banks.has(run)) banks.set(run, []);
    if (!visible.has(run.key)) visible.set(run.key, []);
    banks.get(run).push(face);
    visible.get(run.key).push(face);
  }
  // Leave room around the designer's paintings. Discard whole nearby tags or buffs that would touch
  // the reserved length so the clean concrete does not read as a rectangular painted panel.
  for (const { extent } of authored) for (const { id,from,to } of extent) {
    if (!reserved.has(id)) reserved.set(id,[]);
    reserved.get(id).push([from-0.55,to+0.55]);
  }
  function batchPaint(cut, offset, color, role, at) {
    const id = 'Site_Canal_Graffiti_' + role + '_' + color.slice(1);
    if (!batches.has(id)) batches.set(id, { color: rgb(color), polygons: [] });
    batches.get(id).polygons.push(cut.map(([x, y]) => at(x, y, offset)));
  }
  const pick = siteCanalInk, aged = siteCanalAged;

  for (const [run, sections] of banks) {
    const { at, grade, level, length, reverse, seed } = run, protectedBank = reserved.get(run.key);
    // Artist positions are seeded in metres along the bank, independent of concrete formwork.
    const anchors = new Map();
    for (const section of sections)
      for (let i = Math.max(0, Math.floor(section.from / spacing) - 1);
        i <= Math.min(Math.ceil(length / spacing) - 1, Math.floor(section.to / spacing) + 1); i++) {
        if (!anchors.has(i)) anchors.set(i, []);
        anchors.get(i).push(section);
      }
    for (const [i, surfaces] of anchors) {
      const anchorSeed = (seed ^ Math.imul(i + 1, 0x27d4eb2d)) >>> 0,
        roll = random(anchorSeed), choices = random((anchorSeed ^ 0x497c5f23) >>> 0),
        cellEnd = Math.min(length, (i + 1) * spacing), cellWidth = cellEnd - i * spacing,
        center = i * spacing + cellWidth * (0.27 + roll() * 0.48),
        height = Math.min(4.7, grade(center) - level - 0.14);
      if (cellWidth < 1.65 || height < 0.30 || roll() < (cellWidth < 4 ? 0.59 : 0.09)) continue;

      const staged = protectedBank ? [] : null;
      let touchesMural = false;
      const painter = siteCanalPainter(run, surfaces, center, roll, (cut, offset, color, role) => {
        if (!staged) return batchPaint(cut, offset, color, role, at);
        if (touchesMural) return;
        const stations = cut.map(([station]) => station), low = Math.min(...stations), high = Math.max(...stations);
        touchesMural = protectedBank.some(([from,to]) => high >= from && low <= to);
        if (!touchesMural) staged.push([cut,offset,color,role]);
      });
      const { stroke, lettering, buff } = painter,
        old = pick(SITE_CANAL_INKS, roll), fresh = pick(SITE_CANAL_INKS, roll),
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
      const keepAntiCar = choices() < SITE_ANTI_CAR_FREQUENCY,
        illustrated = contrast >= 0.36 && contrast <= 0.84 && cellWidth >= 7.2 && height >= 1.35 && choices() < 0.39;
      let markWidth, markHeight, markY, markX;
      if (illustrated) {
        markWidth = w * (1.15 + choices() * 0.28);
        markHeight = height * 0.88;
        markY = height * 0.055;
        markX = variation * 0.29;
        paintCanalStreetMural(painter, choices, markX, markY, markWidth, markHeight);
      } else {
        // Thin the older campaign in both its full-size and small-tag positions.
        // The former full-size chance combined a direct 39% roll and one of eight fallback slogans.
        const slogan = contrast < 0.36 && w > 4,
          message = slogan
            ? roll() < 0.39 + 0.61 / 8 && keepAntiCar ? 'FUCK CARS' : pick(SITE_CANAL_MESSAGES, roll)
            : pick(SITE_CANAL_WORDS, roll);
        markHeight = Math.min(h * (0.68 + roll() * 0.32), message.length > 10 ? w * 0.13 : h);
        markY = baseline + h * (roll() * 0.46 - 0.08);
        markX = variation;
        markWidth = lettering(message, markX, markY, markHeight, w, 0.030, fresh,
          contrast < 0.35 ? 'hand' : contrast < 0.63 ? 'piece' : 'throwup');
        if (contrast > 0.54 && contrast < 0.89) buff(variation - w * 0.21, markY - h * 0.19,
          w * (0.22 + roll() * 0.31), h * 0.62, 0.041);
        const tag = contrast > 0.84 && w > 4
          ? keepAntiCar ? 'FUCK CARS' : pick(SITE_CANAL_SHORT_MESSAGES, roll)
          : pick(SITE_CANAL_TAGS, roll);
        lettering(tag, variation + w * (0.12 + roll() * 0.20), baseline + h * (0.26 + roll() * 0.44), h * 0.42,
          w * 0.57, 0.050, [pick(['#eee8d7', '#302a31', '#6b3344', '#e8ba71', '#315d65'], roll)], 'hand');
        if (contrast < 0.53) lettering(pick(SITE_CANAL_TAGS, roll), variation - w * 0.31, baseline * 0.69,
          h * 0.27, w * 0.37, 0.056, [fresh[0]], 'hand');
      }

      if (touchesMural) continue;
      if (staged) for (const [cut,offset,color,role] of staged) batchPaint(cut, offset, color, role, at);
      const focus = center + (reverse ? -markX : markX);
      if (markWidth > 1.4 && height > 0.6 && surfaces.some(({ from, to }) => focus > from && focus < to)) {
        const point = at(focus, level + markY + markHeight * 0.53, 0), inward = sub(at(focus, point[1], 1), point);
        (mesh.canalWallViews ??= []).push({ point, az: Math.atan2(inward[2], inward[0]), height, letterHeight: markHeight });
      }
    }
  }
  for (const piece of authored) {
    const { run, center, spec, height, artworkHeight } = piece, art = [],
      sources = run.chain ? run.chain.flatMap(part => (visible.get(part.run.key) ?? [])
        .filter(face => face.to > part.from+0.005 && face.from < part.to-0.005)
        .map(face => siteShiftPaintFace(face,run,part.shift))) : visible.get(run.key);
    if (!sources?.length) continue;
    const layer = spec.id ? 'Mural_'+spec.id : 'Parcel_Lettering',
      painter = siteCanalPainter(run, sources, center, random(spec.ink + 408), (cut, offset, color, _, surface) => {
        const at = surface.segment ? (x,y,d) => surface.segment.at(x-surface.shift,y,d) : run.at;
        batchPaint(cut, offset, color, layer, at);
        art.push({ points: cut.map(([x,y]) => [x,y]), color, offset });
      });
    if (spec.id) paintSiteCanalMural({ ...piece, surfaces:sources },painter);
    else paintParcelCanalPiece(piece,painter);
    if (!art.length) continue;
    (mesh.parcelCanalArt ??= []).push({ ...piece, art: art.sort((a,b) => a.offset-b.offset), surfaces:sources });
    const point = run.at(center, piece.base + height * 0.68, 0), inward = sub(run.at(center, point[1], 1), point);
    (mesh.canalWallViews ??= []).push({ point, az: Math.atan2(inward[2], inward[0]), height:artworkHeight, letterHeight:height });
  }
  for (const [layer, { color, polygons }] of batches) {
    mesh.mark(layer, layer.includes('_Buff_') ? 'Canal graffiti · roller overpaint' : 'Canal graffiti · painted tags and pieces');
    for (const polygon of polygons)
      for (let i = 1; i + 1 < polygon.length; i++) mesh.tri(polygon[0], polygon[i], polygon[i + 1], color);
  }
}
