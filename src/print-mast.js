'use strict';

// The four inset triangles in each bay are open through the wall. Every strut
// and collar shares its edges with the next face, so a tube is one solid mesh.
function printMastLattice({ start, end, shaft, bore, spigot, socket, insertion, clearance, minWall, next }) {
  const stations = 10, inset = minWall * .78, radialWall = minWall * 1.45,
    inside = shaft - radialWall, shoulder = shaft - spigot + .14,
    top = end - (next ? insertion + clearance + 2 * minWall : 2 * minWall),
    bottom = start + shoulder + 2 * minWall,
    width = 2 * shaft * Math.sin(Math.PI / stations), run = top - bottom,
    bays = Math.max(1, Math.round(run / (width * 1.66))),
    step = run / bays,
    ring = radius => printAtriumCircle(radius, stations),
    outsideRing = ring(shaft), insideRing = ring(inside),
    // Ease the foot into the socket and leave most of it parallel for a positive seat.
    foot = ring(spigot - clearance * .6), key = ring(spigot),
    lower = printAtriumSleeve([[start - insertion, foot], [start - insertion + clearance, key],
      [start, key], [start + shoulder, outsideRing], [bottom, outsideRing]],
      [[start - insertion, ring(bore)], [start + shoulder, ring(bore)], [bottom, insideRing]], { top: false }),
    topInside = [[top, insideRing]],
    outer = [[top, outsideRing], [end, outsideRing]];
  if (next) topInside.push([end - insertion - clearance, ring(socket)], [end, ring(socket)]);
  else topInside.push([end, insideRing]);
  const upper = printAtriumSleeve(outer, topInside, { bottom: false }), faces = [...lower, ...upper],
    quad = (a, b, c, d) => faces.push([a, b, c], [a, c, d]);
  if (!(run > 4 * minWall)) throw Error('The upper mast needs more height between its print joints.');

  for (let i = 0; i < stations; i++) {
    const j = (i + 1) % stations,
      // Linear interpolation on one facet keeps the struts and window reveals planar.
      place = (profile, [x, z]) => [...profile[i].map((value, axis) =>
        value + (profile[j][axis] - value) * x / width), z];
    for (let bay = 0; bay < bays; bay++) {
      const low = bottom + bay * step, high = bay === bays - 1 ? top : bottom + (bay + 1) * step,
        centre = [width / 2, (low + high) / 2],
        corners = [[0, low], [width, low], [width, high], [0, high]];
      for (let k = 0; k < 4; k++) {
        const panel = [corners[k], corners[(k + 1) % 4], centre],
          lengths = panel.map((_, v) => Math.hypot(...sub(panel[(v + 1) % 3], panel[(v + 2) % 3]))),
          perimeter = lengths.reduce((sum, length) => sum + length, 0),
          r = width * (high - low) / (2 * perimeter),
          core = [0, 1].map(axis => panel.reduce((sum, p, v) => sum + p[axis] * lengths[v], 0) / perimeter),
          gap = 1 - inset / r;
        if (!(gap > .16)) throw Error('The upper mast lattice is too fine at this scale.');
        const hole = panel.map(p => p.map((value, axis) => core[axis] + (value - core[axis]) * gap)),
          back = panel.map(p => place(insideRing, p)), front = panel.map(p => place(outsideRing, p)),
          holeBack = hole.map(p => place(insideRing, p)), holeFront = hole.map(p => place(outsideRing, p));
        for (let v = 0; v < 3; v++) {
          const w = (v + 1) % 3;
          quad(front[v], front[w], holeFront[w], holeFront[v]);
          quad(back[w], back[v], holeBack[v], holeBack[w]);
          quad(holeFront[v], holeFront[w], holeBack[w], holeBack[v]);
        }
      }
    }
  }
  return faces;
}

function printUpperMast(ctx, from, height, shaft, bore, spigot, socket, insertion) {
  const { add, instructions, minWall, clearance, limit } = ctx,
    count = Math.ceil((height - from) / (limit - insertion - 2));
  for (let i = 0; i < count; i++) {
    const start = from + (height - from) * i / count, end = from + (height - from) * (i + 1) / count,
      id = String(i + 1).padStart(2, '0');
    add(`mast-section-upper-${id}`, 'Mast', `Upper mast truss tube ${i + 1} of ${count}`,
      printMastLattice({ start, end, shaft, bore, spigot, socket, insertion, clearance, minWall, next: i < count - 1 }), {
        keepWhole: true, material: 'silver-silk', notes: ['Print upright with an 8 mm brim as supplied. Start with the lowest tube.',
          'The steep diagonal struts rise into short rail bridges. Keep support out of the lattice windows if your bridge test passes.',
          'Dry-fit the chamfered foot into the round socket. Rotate the tubes to line up the facets before joining.']
      });
  }
  instructions.push('Place the first complete metal truss tube into the wood mast socket at the atrium roof. Join the upper tubes in numerical order.');
}
