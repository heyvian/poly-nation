'use strict';

// Use the PDF standard fonts and ASCII content so this export works offline.
function printGuideText(value) {
  return String(value).normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-').replace(/[·•]/g, '/').replace(/×/g, 'x').replace(/…/g, '...')
    .replace(/[^\x20-\x7e]/g, ' ');
}

function printGuideDocument(pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  const kids = pages.map(commands => {
    const page = objects.length + 1, stream = commands.join('\n') + '\n';
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${page + 1} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}endstream`
    );
    return `${page} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  return new TextEncoder().encode(pdf + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`);
}

function printAssemblyGuidePDF(kit) {
  const entries = printAssemblyParts(kit), pages = [], ink = '0.13 0.22 0.18',
    muted = '0.30 0.39 0.35', rule = '0.77 0.83 0.79', paper = '0.95 0.96 0.94',
    spec = `1:${kit.denominator}  /  Variation ${kit.seed}  /  ${kit.detail} detail` +
      (kit.section ? '  /  ' + kit.section.title : '');
  let commands, cursor, section;
  const text = (value, x, y, size = 10, bold = false, color = ink) => {
    const escaped = printGuideText(value).replace(/[\\()]/g, '\\$&');
    commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg ${x} ${y} Td (${escaped}) Tj ET`);
  };
  const block = (x, y, width, height, color) =>
    commands.push(`${color} rg ${x} ${y} ${width} ${height} re f`);
  const horizontal = y => commands.push(`${rule} RG 0.6 w 42 ${y} m 570 ${y} l S`);
  function page(title) {
    commands = [];
    pages.push(commands);
    section = title;
    text('POLY NATION  /  3D PRINT KIT', 42, 749, 10, true, muted);
    text(title, 42, 709, 28, true);
    text(spec, 42, 687, 11, false, muted);
    horizontal(671);
    horizontal(49);
    text('POLY NATION  /  PHYSICAL MODEL', 42, 33, 8, true, muted);
    text(String(pages.length), 554, 33, 9, true, muted);
    cursor = 650;
  }
  function note(title, value) {
    // Leave room for the widest letters in these short workshop instructions.
    const lines = printGuideText(value).match(/.{1,82}(?:\s+|$)|\S+\s*/g) ?? [];
    if (cursor - 14 * lines.length < 73)
      page(section.endsWith(' (continued)') ? section : section + ' (continued)');
    if (title) {
      text(title, 42, cursor, 12, true);
      cursor -= 17;
    }
    for (const line of lines) {
      text(line.trim(), 42, cursor, 10.5);
      cursor -= 14;
    }
    cursor -= 12;
  }

  function diagram(title, second, y) {
    const width = 528, height = 219, x = 42;
    block(x, y, width, height, paper);
    text(title, 54, y + height - 21, 12, true);
    if (!entries.length) return;
    const bounds = [0, second].map(axis => {
      const low = Math.min(...entries.map(({ part }) => part.assemblyBounds.min[axis]));
      return [low, Math.max(...entries.map(({ part }) => part.assemblyBounds.max[axis])) - low];
    });
    const [[u, w], [v, h]] = bounds,
      zoom = Math.min((width - 30) / Math.max(1, w), (height - 54) / Math.max(1, h)),
      map = ([a, b]) => [x + (width - w * zoom) / 2 + (a - u) * zoom, y + (height - h * zoom) / 2 - 8 + (b - v) * zoom],
      depth = second === 1 ? 2 : 1,
      sorted = [...entries].sort((a, b) => a.part.assemblyBounds.min[depth] - b.part.assemblyBounds.min[depth]),
      marks = [];
    for (const { part, number, color } of sorted) {
      const hull = printProjectedHull(part, 0, second).map(map), { min, max } = part.assemblyBounds,
        centre = map([(min[0] + max[0]) / 2, (min[second] + max[second]) / 2]),
        stroke = rgb(color).map(printNumber).join(' ');
      if (hull.length > 2) {
        const fill = rgb(color).map(channel => printNumber(channel * .17 + .83)).join(' ');
        commands.push(`${stroke} RG ${fill} rg 0.55 w ${hull.map((p, i) =>
          `${p.map(printNumber).join(' ')} ${i ? 'l' : 'm'}`).join(' ')} h B`);
      }
      if (marks.every(mark => Math.hypot(mark.centre[0] - centre[0], mark.centre[1] - centre[1]) > 25))
        marks.push({ centre, number });
    }
    for (const { centre: [mx, my], number } of marks) {
      block(mx - 7, my - 4, 14, 10, '1 1 1');
      text(String(number), printNumber(mx - String(number).length * 1.9), printNumber(my - 2), 7, true);
    }
  }

  page('Assembly guide');
  const dimensions = kit.dimensions.map(value => printNumber(value)).join(' x '),
    bed = PRINT_BED_PROFILES[kit.bed ?? 'x1c'],
    upperOnly = kit.parts.every(part=>part.id.startsWith('mast-section-upper-'));
  note('Kit at a glance', `${kit.parts.length} STLs / ${dimensions} mm assembled / ${kit.siteLinked ? 'Linked West Village' : 'Standalone building'}. ${kit.inserts?.length ?? 0} clear-sheet inserts.`);
  note('1. Prepare the print beds',
    `Import each supplied plate as one object in millimetres at 100% using the ${bed.name} profile. Plates are grouped by assembly and filament. ` +
    (kit.filamentKit ? 'Keep floor pieces flat with their walls pointing up. Print the mast tubes upright on their keyed ends with a brim.' :
      'Check the cutter exclusion and use plates.csv to verify brims and supports.'));
  note('2. Check the fit before printing the set',
    `Use the fit samples or print one small mating pair. The model uses a ${printNumber(kit.minWall)} mm minimum wall and nominal ${printNumber(kit.clearance)} mm joint clearance. Check the fit after cooling.` +
    (kit.filamentKit ? '' : ' Use PETG for spring shoes when listed in plates.csv.'));
  if (upperOnly) note('3. Join the complete tubes',
    'Seat the lowest silver tube on the keyed wood mast at the atrium roof, then fit the second tube. Clear brim residue from the plug and let the parts cool before testing the joints.');
  else {
    if (kit.filamentKit) note('Print the three filament groups',
      'Use ring filament for the floors, outer walls and dock cassettes. Use wood for the atrium floor, wall liners, bridges, pools and lower mast. Use silver silk for the upper truss, gantry, tracks and glazing frames.');
    note('3. Register the base and core',
      'Lay the numbered base tiles on a flat surface. Dry-fit each core level by its sector seams and align the floor stack. Leave the mast receiver accessible. Use assembly.svg and parts.csv to identify each piece.' +
        (kit.parts.some(part=>part.group==='Atrium walls') ?
          ' Fit the atrium walls to the inner edges of their numbered floors before stacking.' : ''));
    note('4. Fit the docks, modules and atrium',
      (kit.detail === 'assembly' ? 'Slide each integrated dock and module cassette into its matching numbered facade bay. ' :
        'Match the modules or trays by level and bay. ') +
      (kit.filamentKit ? 'Align the wood floor to the canal opening and seat the labeled pools on their matching floor stations. ' : '') +
      (kit.inserts?.length ? 'Fit the selected clear panes while their seats are accessible. ' : '') +
      'Dry-fit the mast and roof parts before fastening the tiers together.');
    note('5. Check the overhead parts',
      kit.filamentKit ? 'Fit the rail supports and both tracks. Join the gantry truss panels and set the assembly on the fitted track position. Join the silver mast tubes upright above the wood mast.' :
        'Fit rails and their supports where supplied. Run the test shoe across the joints before mounting the gantry. Keep adhesive clear of all running surfaces and removable parts.');
  }
  note('Before committing to the kit',
    'Inspect the sliced supports, isolated islands and mating surfaces. Confirm clearance with a physical sample on your printer before making the complete model.');

  page('Part locations');
  diagram('Assembled plan', 1, 431);
  diagram('Assembled elevation', 2, 196);
  cursor = 174;
  note(null, 'Numbers correspond to the part index in assembly.svg. The drawn outlines show projected part extents. Use placement.json for exact placement and rotation.');
  const counts = new Map();
  for (const { part } of entries) counts.set(part.group, (counts.get(part.group) ?? 0) + 1);
  note(null, [...counts].map(([name, count]) => `${name} ${count}`).join('  /  '));

  if (kit.inserts?.length) {
    page('Laser-cut glazing');
    const thickness = [...new Set(kit.inserts.map(insert => insert.thickness))].sort((a, b) => a - b);
    note('Clear acrylic', `${kit.inserts.length} inserts / sheet thickness in this kit: ${thickness.join(', ')} mm. Use inserts.csv to match each numbered pane to its receiving STL.`);
    const titles = ['1. Match the inserts', '2. Load a cut-only file', '3. Check the reference at actual size',
      '4. Cut one sample', '5. Fit the panes'];
    printAcrylicSteps().forEach((step, i) => note(titles[i], step));
  }

  if (kit.instructions?.length || kit.warnings?.length) {
    page('Kit-specific fitting notes');
    for (const [i, instruction] of (kit.instructions ?? []).entries()) note(`Fit note ${i + 1}`, instruction);
    for (const warning of kit.warnings ?? []) note('Check on your model', warning);
  }
  return printGuideDocument(pages);
}
