'use strict';

const CASSETTE_LAUNDRY = {
  shirt: { width: 0.75, drop: 0.62, pins: [0.34, 0.66], outline: [
    [0.35, 0.01], [0.43, 0.11], [0.57, 0.11], [0.65, 0.01], [0.79, 0.065],
    [0.99, 0.25], [0.86, 0.46], [0.72, 0.35], [0.71, 0.98], [0.31, 1],
    [0.28, 0.35], [0.14, 0.46], [0.01, 0.24], [0.20, 0.065]
  ] },
  trousers: { width: 0.49, drop: 0.91, pins: [0.12, 0.88], outline: [
    [0.05, 0.01], [0.94, 0], [0.98, 0.26], [0.92, 1], [0.58, 0.98],
    [0.51, 0.40], [0.43, 0.98], [0.09, 1], [0.01, 0.27]
  ] },
  dress: { width: 0.58, drop: 0.86, pins: [0.25, 0.75], outline: [
    [0.18, 0.025], [0.32, 0], [0.43, 0.16], [0.57, 0.16], [0.68, 0], [0.81, 0.025],
    [0.72, 0.39], [0.99, 0.94], [0.74, 1], [0.24, 0.99], [0.01, 0.94], [0.28, 0.39]
  ] },
  socks: { width: 0.40, drop: 0.30, pins: [0.17, 0.67], outline: [
    [0.06, 0.01], [0.22, 0.02], [0.25, 0.55], [0.43, 0.69], [0.42, 0.92],
    [0.30, 1], [0.04, 0.88], [0.02, 0.62]
  ] },
  towel: { width: 0.59, drop: 0.70, pins: [0.10, 0.90] },
  sheet: { width: 1.62, drop: 1.21, pins: [0.08, 0.50, 0.92] },
  quilt: { width: 1.14, drop: 0.94, pins: [0.09, 0.91] }
};

const CASSETTE_FABRIC_COLORS = [
  '#e9dcca', '#c89371', '#789692', '#c6a3a0', '#a9becb', '#968fa6', '#d5b873', '#758696'
].map(rgb);
const CASSETTE_CRAFT_COLORS = ['#eeb46c', '#c87978', '#78a4af', '#a995bc', '#89a37d'].map(rgb);
const CASSETTE_GARMENT_SEAMS = {
  shirt: [
    [[0.40, 0.10], [0.46, 0.143], [0.54, 0.143], [0.60, 0.10]],
    [[0.55, 0.31], [0.55, 0.43], [0.65, 0.43], [0.65, 0.31]],
    [[0.33, 0.95], [0.69, 0.93]]
  ],
  trousers: [
    [[0.09, 0.10], [0.91, 0.092]],
    [[0.50, 0.11], [0.50, 0.32], [0.46, 0.36]],
    [[0.13, 0.33], [0.14, 0.95]], [[0.89, 0.31], [0.87, 0.95]]
  ],
  dress: [[[0.31, 0.40], [0.69, 0.40]], [[0.11, 0.91], [0.89, 0.91]]]
};

// A line fits between neighboring shells or on edge posts at two adjoining
// terraces. Keep the window openings and the crane's exchange bays clear.
function studioCassetteHangingSpans(model, cassettes, dockStructure, seed) {
  const moving = new Set((model.sitePlan?.craneExchange?.candidates ?? []).map(({ slot }) => slot.i)),
    spans = [];
  let decoratedGaps = 0, daycareSecondLines = 0;
  for (const [id, { slot, plan, storey }] of cassettes) {
    if (moving.has(id)) continue;
    const nextId = slot.f * model.slotN + mod(slot.j + 1, model.slotN), other = cassettes.get(nextId);
    if (!other || nextId === id || moving.has(nextId)) continue;
    const programs = [plan.program, other.plan.program], daycare = programs.includes('day'),
      housing = programs.includes('senior') || programs.includes('love');
    if (!daycare && !housing) continue;
    const roll = random((seed ^ Math.imul(id + 1, 0x27d4eb2d)) >>> 0);
    if (!daycare && roll() < 0.12) continue;
    const start = moduleTipPoint(model, slot, storey.base), end = moduleTipPoint(model, other.slot, other.storey.base),
      wallHeight = Math.min(2.72, plan.ceiling - 0.12, other.plan.ceiling - 0.12),
      back = Math.min(...[plan, other.plan].map(shell => shell.length - Math.max(shell.form.nose, shell.wall) - 0.46)),
      stay = dockStructure === 'cable-stayed' ? dockStayConnection(model, storey) : null,
      windows = [...plan.sideWindows[1], ...other.plan.sideWindows[0]],
      positions = [], wantsSecond = daycare || roll() < 0.76,
      stations = [0.86, 0.72, 0.91, 0.61, 0.53, 0.44, 0.34].map(fraction => ({ along: back * fraction, deck: false }));
    if (daycare && plan.patio && other.plan.patio) {
      const firstClear = Math.max(plan.length, other.plan.length) + 1.1;
      for (const along of [MODULE.depth - 1.1, MODULE.depth - 3.3])
        if (along > firstClear) stations.push({ along, deck: true });
    }
    for (const { along, deck } of stations) {
      const height = deck ? 2.44 : wallHeight;
      if (positions.some(at => Math.abs(along - at) < 1.36) || !deck &&
          windows.some(({ center, width, top, bottom }) => Math.abs(along - center) < width / 2 + 0.17 &&
            height > bottom - 0.11 && height < top + 0.23)) continue;
      const depth = along - MODULE.depth, a = start(deck ? 2.16 : moduleHalfAt(plan.form, along), depth, height),
        b = end(deck ? -2.16 : -moduleHalfAt(other.plan.form, along), depth, height),
        width = Math.hypot(b[0] - a[0], b[2] - a[2]);
      // Lower spans cross the adjacent stay plane, so keep the hangings above
      // the cable along the whole cloth fold, including its inboard edge.
      const cableY = stay ? stay.upper - stay.rise * (BUILD_SECTION.dockGap + along - 0.28 - stay.pinReach) / stay.run : -Infinity;
      const drop = Math.min(1.32, height - cableY - 0.37, height - 0.63);
      if (width < 0.58 || drop < 0.43) continue;
      let kind = 'laundry';
      if (daycare && positions.length === 0) {
        kind = 'bunting';
        if (width >= 0.95) {
          if (decoratedGaps % 3 === 0) kind = 'birthday';
          decoratedGaps++;
        }
      } else if (daycare) {
        if (!housing || daycareSecondLines % 2 === 0) kind = 'artwork';
        daycareSecondLines++;
      }
      spans.push({ a, b, width, drop, kind, slot, neighbor: other.slot, along, postHeight: deck ? height : 0,
        seed: Math.floor(roll() * 4294967296) });
      positions.push(along);
      if (!wantsSecond || positions.length === 2) break;
    }
  }
  return spans;
}

function cassetteClothesline({ a, b, width }) {
  const axis = sub(b, a).map(value => value / width), normal = [axis[2], 0, -axis[0]],
    sag = Math.min(0.22, 0.078 * width);
  return (x, down = 0, out = 0) => {
    const t = x / width;
    return [a[0] + x * axis[0] + out * normal[0], a[1] - 4 * sag * t * (1 - t) - down,
      a[2] + x * axis[2] + out * normal[2]];
  };
}

function drawCassetteClothesline(mesh, at, width, postHeight) {
  const cord = rgb('#b4a188'), fitting = rgb('#73817a'),
    points = Array.from({ length: 9 }, (_, i) => at(width * i / 8));
  drawAtriumServiceTube(mesh, points, 0.014, cord, 6);
  for (const x of [0, width]) {
    const inner = x === 0 ? 0.085 : width - 0.085;
    if (postHeight) {
      drawAssemblyMember(mesh, at(x, postHeight), at(x, -0.032), 0.054, fitting);
    } else {
      drawAssemblyMember(mesh, at(x, -0.055), at(x, 0.055), 0.072, fitting, 0.045);
    }
    drawAssemblyMember(mesh, at(x), at(inner), 0.032, fitting);
  }
}

function drawCassettePegs(mesh, at, from, width, pins, paint = rgb('#cbb18a')) {
  for (const t of pins) {
    const x = from + t * width;
    drawAssemblyMember(mesh, at(x, -0.043, -0.004), at(x + 0.013, 0.047, 0.012), 0.026, paint, 0.039);
  }
}

// Subdivide the pattern before draping it so sleeves and trouser legs flex
// with the same creases as the body. A single two-sided cloth surface avoids
// drawing coincident fabric faces.
function drawCassetteGarment(mesh, outline, at, paint) {
  for (const face of extrudePolygon(outline, 0, 1)) {
    if (!face.every(point => point[2] === 1)) continue;
    const [a, b, c] = face, rows = 4,
      point = (i, j) => at(a[0] + (b[0] - a[0]) * i / rows + (c[0] - a[0]) * j / rows,
        a[1] + (b[1] - a[1]) * i / rows + (c[1] - a[1]) * j / rows);
    for (let i = 0; i < rows; i++) for (let j = 0; j < rows - i; j++) {
      mesh.tri(point(i, j), point(i + 1, j), point(i, j + 1), paint);
      if (i + j < rows - 1) mesh.tri(point(i + 1, j), point(i + 1, j + 1), point(i, j + 1), paint);
    }
  }
}

function drawCassetteFabricPanel(mesh, at, columns, rows, paint) {
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    const left = i / columns, right = (i + 1) / columns, top = j / rows, bottom = (j + 1) / rows;
    mesh.quad(at(left, top), at(right, top), at(right, bottom), at(left, bottom), paint(i, j));
  }
}

function drawCassetteLaundry(mesh, at, { width, drop }, roll) {
  const available = width - 0.29, pieces = [], palette = CASSETTE_FABRIC_COLORS,
    patterns = Object.entries(CASSETTE_LAUNDRY);
  let used = 0;
  while (available - used >= 0.30) {
    const choices = patterns.filter(([kind, item]) =>
      item.width <= available - used && item.drop * 0.78 <= drop && !pieces.some(piece => piece.kind === kind));
    if (!choices.length) break;
    const [kind, piece] = choices[Math.floor(roll() * choices.length)];
    pieces.push({ ...piece, kind });
    used += piece.width + 0.10;
  }
  if (!pieces.length) pieces.push({ ...CASSETTE_LAUNDRY.towel, kind: 'towel', width: Math.min(0.59, available) });
  let from = (width - pieces.reduce((total, piece) => total + piece.width + 0.10, -0.10)) / 2;
  for (const { kind, width: w, drop: original, outline, pins } of pieces) {
    const color = kind === 'sheet' ? rgb('#e7dfd1') : kind === 'trousers' ? rgb('#566a7c')
      : palette[Math.floor(roll() * palette.length)],
      hem = Math.min(drop, original * (0.90 + 0.10 * roll())), phase = roll() * TAU, start = from,
      fabric = (u, v, face = 0) => at(start + w * (u + 0.034 * v * Math.sin(phase)),
        v * (hem - 0.036 * Math.cos(u * TAU + phase)),
        v * (0.052 * Math.sin(u * TAU * 2.6 + phase) + 0.040 * Math.sin(v * 3 + phase)) + face);
    if (kind === 'socks') {
      drawCassetteGarment(mesh, outline, fabric, color);
      drawCassetteGarment(mesh, outline.map(([u, v]) => [u + 0.49, v * 0.92]), fabric, color);
    } else if (outline) {
      drawCassetteGarment(mesh, outline, fabric, color);
      const stitch = materialTint(color, 0.73);
      for (const seam of CASSETTE_GARMENT_SEAMS[kind] ?? [])
        drawCassettePrint(mesh, (x, y) => fabric(x, y, 0.009), seam, 0.007, stitch);
    } else {
      const columns = kind === 'sheet' ? 12 : 8, rows = 8,
        squares = ['#968caa', '#c08b72', '#abac85', '#e2c794', '#8dabb3'].map(rgb);
      drawCassetteFabricPanel(mesh, fabric, columns, rows, (i, j) => {
        if (kind === 'quilt') return squares[(Math.floor(i / 2) + 3 * Math.floor(j / 2)) % squares.length];
        return materialTint(color, j === rows - 2 ? 0.83 : 1);
      });
    }
    drawCassettePegs(mesh, at, from, w, pins);
    from += w + 0.10;
  }
}

// Printed strokes sit just off the rippled fabric or paper so the artwork
// follows its support without a coplanar layer.
function drawCassettePrint(mesh, at, points, weight, color) {
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [u, v] = points[i], length = Math.hypot(u - x, v - y);
    if (length < 1e-5) continue;
    const a = (v - y) * weight / length, b = (x - u) * weight / length;
    mesh.quad(at(x - a, y - b), at(u - a, v - b), at(u + a, v + b), at(x + a, y + b), color);
  }
}

function drawCassetteBirthday(mesh, at, { width, drop }) {
  const w = Math.min(2.50, width - 0.22), from = (width - w) / 2,
    height = Math.min(0.68, drop), ink = rgb('#8c4c59'), background = rgb('#f4e5c6'),
    banner = (x, y, face = 0) => at(from + (1 - x) * w, y * height,
      0.037 * y * Math.sin(x * TAU * 1.8) + face);
  drawCassetteFabricPanel(mesh, banner, 12, 8, (_, j) => j === 0 || j === 7 ? rgb('#ca816e') : background);
  for (const [row, word] of ['HAPPY', 'BIRTHDAY'].entries()) {
    const advance = 0.83 / word.length, left = (1 - word.length * advance) / 2;
    for (const [index, letter] of [...word].entries()) for (const stroke of SITE_CANAL_LETTERS[letter]) {
      const points = stroke.map(([x, y]) => [left + (index + x) * advance, 0.40 + row * 0.34 - y * 0.245]);
      drawCassettePrint(mesh, (u, v) => banner(u, v, 0.006), points, 0.009, ink);
    }
  }
  drawCassettePegs(mesh, at, from, w, [0.05, 0.32, 0.67, 0.95]);
  return from;
}

function drawCassetteCrafts(mesh, at, { kind, width, drop }, roll) {
  const bunting = kind === 'bunting', count = clamp(Math.floor((width - 0.16) / (bunting ? 0.34 : 0.48)), 2, 9),
    pitch = (width - 0.16) / count, height = Math.min(drop, bunting ? 0.29 : 0.37);
  for (let i = 0; i < count; i++) {
    const w = Math.min(pitch * 0.80, 0.36), from = 0.08 + (i + 0.5) * pitch - w / 2, tilt = (roll() - 0.5) * 0.11,
      paper = (u, v, extra = 0) => at(from + (u + v * tilt) * w, v * height,
        v * (0.055 * Math.sin(u * 2.8 + i) + extra) + extra),
      color = CASSETTE_CRAFT_COLORS[i % CASSETTE_CRAFT_COLORS.length];
    if (bunting) {
      mesh.tri(paper(0, 0), paper(1, 0), paper(0.5, 1), color);
    } else {
      drawCassetteFabricPanel(mesh, paper, 3, 4, () => rgb('#ede0c4'));
      // Little crayon rainbows and flowers share the line with the nap blankets.
      if (i % 2 === 0) {
        for (let band = 0; band < 3; band++) {
          const r = 0.35 - band * 0.086,
            arc = Array.from({ length: 9 }, (_, j) => [0.5 - r * Math.cos(j * Math.PI / 8), 0.72 - r * Math.sin(j * Math.PI / 8)]);
          drawCassettePrint(mesh, (x, y) => paper(x, y, 0.003), arc, 0.028, CASSETTE_CRAFT_COLORS[band]);
        }
      } else {
        const petals = Array.from({ length: 19 }, (_, j) => {
          const angle = j * TAU / 18, r = 0.16 + 0.079 * Math.cos(5 * angle);
          return [0.50 + r * Math.cos(angle), 0.43 + r * Math.sin(angle)];
        });
        const stroke = (x, y) => paper(x, y, 0.003);
        drawCassettePrint(mesh, stroke, [[0.49, 0.85], [0.54, 0.63]], 0.023, CASSETTE_CRAFT_COLORS[4]);
        drawCassettePrint(mesh, stroke, petals, 0.025, color);
      }
    }
    drawCassettePegs(mesh, at, from, w, bunting ? [0.18, 0.82] : [0.5]);
  }
}

function drawStudioCassetteHangings(mesh, model, cassettes, dockStructure, seed) {
  for (const span of studioCassetteHangingSpans(model, cassettes, dockStructure, seed)) {
    const { width, kind, slot, neighbor } = span, at = cassetteClothesline(span),
      label = `Level ${slot.f + 1} · Bays ${slot.j + 1} / ${neighbor.j + 1}`, roll = random(span.seed);
    mesh.mark('Studio_Cassette_Line_Fittings', label);
    drawCassetteClothesline(mesh, at, width, span.postHeight);
    if (kind === 'laundry') {
      mesh.mark('Studio_Cassette_Cloth', label);
      drawCassetteLaundry(mesh, at, span, roll);
    } else if (kind === 'birthday') {
      mesh.mark('Studio_Cassette_Banner', `Happy Birthday · ${label}`);
      const sideRoom = drawCassetteBirthday(mesh, at, span) - 0.20;
      if (sideRoom >= 0.52) {
        mesh.mark('Studio_Cassette_Paper', `Party bunting · ${label}`);
        const flags = { kind: 'bunting', width: Math.min(1.75, sideRoom), drop: span.drop };
        for (const shift of [sideRoom - flags.width, width - sideRoom])
          drawCassetteCrafts(mesh, (x, down, out) => at(x + shift, down, out), flags, roll);
      }
    } else {
      mesh.mark('Studio_Cassette_Paper', `${kind === 'artwork' ? 'Daycare art' : 'Daycare bunting'} · ${label}`);
      drawCassetteCrafts(mesh, at, span, roll);
    }
  }
}
