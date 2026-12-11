'use strict';

const PRINT_UTF8 = new TextEncoder();
const PRINT_ZIP_CRC = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});

function printZipCRC(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ PRINT_ZIP_CRC[(crc ^ byte) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

// Store the little-endian local records, central directory and end record using
// ZIP32. Exported CAD files are already binary, and the browser needs no codec.
function printStoredZIP(files) {
  const records = files.map(({ name, data }) => {
    const path = PRINT_UTF8.encode(name);
    if (path.byteLength > 0xffff) throw new RangeError('A print export filename is too long.');
    return { path, data: typeof data === 'string' ? PRINT_UTF8.encode(data) : data };
  });
  const centralAt = records.reduce((size, record) => size + 30 + record.path.length + record.data.length, 0),
    centralSize = records.reduce((size, record) => size + 46 + record.path.length, 0),
    total = centralAt + centralSize + 22;
  if (records.length > 0xffff || total > 0xffffffff) throw new RangeError('This export exceeds the ZIP32 size limit.');
  const output = new Uint8Array(total), view = new DataView(output.buffer),
    word = (at, value) => view.setUint16(at, value, true),
    dword = (at, value) => view.setUint32(at, value, true);
  let local = 0, central = centralAt;
  for (const { path, data } of records) {
    const checksum = printZipCRC(data), size = data.length, nameSize = path.length;
    dword(local, 0x04034b50);
    word(local + 4, 20);
    word(local + 6, 0x0800); // UTF-8 names.
    word(local + 12, 33); // 1 January 1980, deterministic ZIP timestamp.
    dword(local + 14, checksum);
    dword(local + 18, size);
    dword(local + 22, size);
    word(local + 26, nameSize);
    output.set(path, local + 30);
    output.set(data, local + 30 + nameSize);
    dword(central, 0x02014b50);
    word(central + 4, 20);
    word(central + 6, 20);
    word(central + 8, 0x0800);
    word(central + 14, 33);
    dword(central + 16, checksum);
    dword(central + 20, size);
    dword(central + 24, size);
    word(central + 28, nameSize);
    dword(central + 42, local);
    output.set(path, central + 46);
    local += 30 + nameSize + size;
    central += 46 + nameSize;
  }
  dword(central, 0x06054b50);
  word(central + 8, records.length);
  word(central + 10, records.length);
  dword(central + 12, centralSize);
  dword(central + 16, centralAt);
  return output;
}

function printFileSlug(value) {
  return String(value).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'part';
}

function printCSVCell(value) {
  const content = String(value ?? '');
  return /[,\r\n"]/.test(content) ? '"' + content.replaceAll('"', '""') + '"' : content;
}

function printXMLText(value) {
  return String(value ?? '').replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
}

function printPartFilename(part) {
  return printFileSlug(part.id) + '.stl';
}

function printPartSTL(part, count = part.triangles?.length) {
  const { triangles } = part;
  if (!Number.isInteger(count) || count <= 0 || count > 0xffffffff)
    throw new RangeError('No exportable triangles for ' + part.label + '.');
  const bytes = new Uint8Array(84 + count * 50), view = new DataView(bytes.buffer);
  bytes.set(PRINT_UTF8.encode('Poly Nation | millimetres | ' + part.id).subarray(0, 80));
  view.setUint32(80, count, true);
  let position = 84;
  for (const [a, b, c] of triangles) {
    if (![a, b, c].every(vertex => vertex?.length === 3 && vertex.every(Number.isFinite)))
      throw new TypeError('Invalid STL coordinates for ' + part.label + '.');
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2],
      vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2],
      nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx,
      length = Math.hypot(nx, ny, nz);
    if (!(length > 0)) throw new RangeError('Degenerate STL triangle for ' + part.label + '.');
    for (const coordinate of [nx / length, ny / length, nz / length, ...a, ...b, ...c]) {
      view.setFloat32(position, coordinate, true);
      position += 4;
    }
    position += 2; // Attribute byte count remains zero.
  }
  if (position !== bytes.length) throw new RangeError('Unexpected STL triangle count for ' + part.label + '.');
  return bytes;
}

const printNumber = value => typeof value === 'number' ? Number(value.toFixed(3)) : value;
const printDimension = size => (Array.isArray(size) ? size : [size]).map(printNumber).join(' × ') + ' mm';
const PRINT_FILAMENTS = {
  ring: { folder: '01-ring', label: 'Ring filament' },
  wood: { folder: '02-wood-atrium', label: 'Wood filament' },
  'silver-silk': { folder: '03-silver-silk', label: 'Silver silk filament' }
};
const printPartPath = part => ['parts', PRINT_FILAMENTS[part.material]?.folder, printPartFilename(part)].filter(Boolean).join('/');

function printPartsCSV(kit) {
  const rows = [[
    'number', 'id', 'group', 'label', 'file', 'quantity', ...(kit.filamentKit ? ['filament'] : []),
    'bed_x_mm', 'bed_y_mm', 'height_mm', 'components', 'steep_overhang_faces',
    'assembly_x_min_mm', 'assembly_y_min_mm', 'assembly_z_min_mm',
    'assembly_x_max_mm', 'assembly_y_max_mm', 'assembly_z_max_mm', 'notes'
  ]];
  for (const [index, part] of kit.parts.entries()) {
    const { id, group, label, size, components, overhangFaces, assemblyBounds } = part,
      bounds = !part.guide && assemblyBounds ? [...assemblyBounds.min, ...assemblyBounds.max] : Array(6).fill(''),
      notes = Array.isArray(part.notes) ? part.notes.join(' / ') : part.notes;
    rows.push([index + 1, id, group, label, printPartPath(part), 1,
      ...(kit.filamentKit ? [PRINT_FILAMENTS[part.material].label] : []), ...size, components, overhangFaces, ...bounds, notes]);
  }
  return rows.map(row => row.map(value => printCSVCell(printNumber(value))).join(',')).join('\r\n') + '\r\n';
}

function printPlacementJSON(kit) {
  return JSON.stringify({
    units: 'mm',
    worldAxes: ['scene X', 'negative scene Z', 'scene Y'],
    transform: 'world = origin + x * bedX + y * bedY + z * height',
    scale: kit.denominator,
    seed: kit.seed,
    ...(kit.filamentKit ? { bed: kit.bed, filaments: PRINT_FILAMENTS } : {}),
    ...(kit.section ? { section: kit.section } : {}),
    parts: kit.parts.filter(part => !part.guide).map(part => ({
      id: part.id, file: printPartPath(part), ...(kit.filamentKit ? { filament: part.material } : {}),
      placement: part.placement, bounds: part.assemblyBounds
    }))
  }, null, 2) + '\n';
}

const PRINT_BED_WIDTH = 256, PRINT_BED_MARGIN = 4, PRINT_PART_GAP = 9;
// The X1C profile reserves an 18 × 28 mm rectangle for its cutter at the front-left corner.
const PRINT_X1C_CORNER = { x: 18 + PRINT_BED_MARGIN, y: 28 + PRINT_BED_MARGIN };
const PRINT_BED_PROFILES = {
  x1c: { name: 'X1 Carbon', width: PRINT_BED_WIDTH, margin: PRINT_BED_MARGIN, gap: PRINT_PART_GAP, corner: PRINT_X1C_CORNER },
  mini: { name: 'Prusa MINI', width: 180, margin: 3, gap: 9, corner: null }
};
const PRINT_PLATE_FAMILIES = [
  ['Fit samples', ['Test pieces']],
  ['Foundations', ['Base']],
  ['Core floors', ['Core']],
  ['Atrium walls', ['Atrium walls']],
  ['Atrium floor and pools', ['Atrium floor']],
  ['Atrium window frames', ['Atrium window frames', 'Atrium window bays']],
  ['Atrium and roof', ['Atrium', 'Atrium heat pipes', 'Atrium stairs', 'Atrium guards', 'Climbing walls']],
  ['Mast and swings', ['Mast', 'Swings']],
  ['Modules and docks', ['Modules', 'Dock supports', 'Gardens']],
  ['Water slide', ['Water slide']],
  ['Gantry and rails', ['Gantry', 'Rail']]
];
const printMastPlate = part => !part.cutFaceOnBed && /^(?:mast-section-|mast-upper-|mast-lower-)/.test(part.id);
const printBedAllowance = part => part.bedClearance ?? (printMastPlate(part) ? 8 : part.group === 'Water slide' ? 4 : 0);

function printPlateBatches(parts) {
  const batches = new Map();
  for (const part of parts) {
    const filament = PRINT_FILAMENTS[part.material], material = filament?.label ?? (part.group === 'Atrium walls' ? 'Wall filament' :
      [part.material ?? part.notes ?? []].flat().some(note => /\bPETG\b/i.test(note)) ? 'PETG' : 'Frame'),
      phase = part.guide ? 'Fit samples' : 'Building pieces',
      order = part.guide ? 0 : PRINT_PLATE_FAMILIES.findIndex(([, groups]) => groups.includes(part.group)),
      family = order > 0 ? PRINT_PLATE_FAMILIES[order][0] : part.guide ? 'Fit samples' : part.group,
      name = family + '/' + material;
    if (!batches.has(name)) batches.set(name, { material, filament, phase, family, order: order < 0 ? PRINT_PLATE_FAMILIES.length : order, parts: [] });
    batches.get(name).parts.push(part);
  }
  return [...batches.values()].sort((a, b) => Number(b.phase === 'Fit samples') - Number(a.phase === 'Fit samples') ||
    (a.filament?.folder ?? '').localeCompare(b.filament?.folder ?? '') || a.order - b.order ||
    a.family.localeCompare(b.family) || a.material.localeCompare(b.material));
}

function printCenterPlate(plate, {width: bedWidth, margin, corner}) {
  const bounds = [Math.min(...plate.items.map(item => item.x)), Math.min(...plate.items.map(item => item.y)),
    Math.max(...plate.items.map(item => item.x + item.width)), Math.max(...plate.items.map(item => item.y + item.depth))],
    dx = (bedWidth - bounds[0] - bounds[2]) / 2, dy = (bedWidth - bounds[1] - bounds[3]) / 2,
    far = bedWidth - margin, epsilon = 1e-7;
  plate.centered = plate.items.every(({ part, x, y, width, depth }) => {
    const pad = printBedAllowance(part), left = x + dx - pad, front = y + dy - pad;
    return left >= margin - epsilon && x + dx + width + pad <= far + epsilon &&
      front >= margin - epsilon && y + dy + depth + pad <= far + epsilon &&
      (!corner || left >= corner.x - epsilon || front >= corner.y - epsilon);
  });
  if (plate.centered) for (const item of plate.items) {
    item.x += dx;
    item.y += dy;
  }
}

// Keep flat and upright print orientations supplied by the part generator.
// Lay out roomy rows by assembly family, with an unshared bed for each upright mast section.
function printPackPlates(parts, bed = 'x1c') {
  const profile = PRINT_BED_PROFILES[bed], {width: bedWidth, margin, gap, corner} = profile,
    plates = [], individual = [], far = bedWidth - margin, epsilon = 1e-7;
  function placeInRow(plate, part, row, turned, newRow = false) {
    const [width, depth] = turned ? [part.size[1], part.size[0]] : part.size,
      pad = printBedAllowance(part), occupiedDepth = depth + pad * 2;
    if (occupiedDepth > row.depth + epsilon || row.y + occupiedDepth > far + epsilon) return false;
    const startX = row.nextX;
    let x = startX, y = row.y;
    if (corner && y < corner.y) x = Math.max(x, corner.x);
    if (corner && newRow && x + width + pad * 2 > far + epsilon) {
      y = Math.max(y, corner.y);
      x = startX;
    }
    if (x + width + pad * 2 > far + epsilon || y + occupiedDepth > far + epsilon) return false;
    plate.items.push({ part, x: x + pad, y: y + pad, width, depth, turn: turned ? 90 : 0 });
    if (newRow) {
      row.y = y;
      row.depth = occupiedDepth;
      plate.rows.push(row);
      plate.nextY = y + occupiedDepth + gap;
    }
    row.nextX = x + width + pad * 2 + gap;
    return true;
  }
  function placeOnPlate(plate, part, ordered) {
    const rows = ordered ? plate.rows.slice(-1) : plate.rows;
    for (const row of rows)
      if (placeInRow(plate, part, row, false) || placeInRow(plate, part, row, true)) return true;
    const row = { y: plate.nextY, nextX: margin, depth: Infinity };
    return placeInRow(plate, part, row, false, true) || placeInRow(plate, part, row, true, true);
  }
  for (const { parts: batch, phase, material, filament, family } of printPlateBatches(parts)) {
    const beds = [], ordered = family === 'Water slide',
      sorted = ordered ? [...batch].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })) :
        [...batch].sort((a, b) => Math.max(b.size[0], b.size[1]) - Math.max(a.size[0], a.size[1]) ||
          b.size[0] * b.size[1] - a.size[0] * a.size[1] || a.id.localeCompare(b.id));
    for (const part of sorted) {
      const dedicated = printMastPlate(part), usable = ordered ? beds.slice(-1) : beds;
      if (!dedicated && usable.some(bed => !bed.dedicated && placeOnPlate(bed, part, ordered))) continue;
      const bed = { phase, material, filament, family, dedicated, rows: [], items: [], nextY: margin };
      if (placeOnPlate(bed, part, ordered)) beds.push(bed);
      else individual.push({ part, material, family });
    }
    for (const bed of beds) {
      printCenterPlate(bed, profile);
      plates.push(bed);
    }
  }
  return { plates, individual };
}

function printOnPlate({ part, x, y, turn }, [a, b, c]) {
  return turn ? [x + part.size[1] - b, y + a, c] : [x + a, y + b, c];
}

function* printPlateTriangles(items) {
  for (const item of items)
    for (const triangle of item.part.triangles) yield triangle.map(point => printOnPlate(item, point));
}

function printPlateId(plate, number) {
  return 'plate-' + String(number).padStart(3, '0') + '-' + printFileSlug(plate.material);
}

function printPlateSTL(plate, number) {
  const id = printPlateId(plate, number),
    count = plate.items.reduce((sum, { part }) => sum + part.triangles.length, 0);
  return printPartSTL({ id, label: id, triangles: printPlateTriangles(plate.items) }, count);
}

function printPlates(kit) {
  const { plates, individual } = kit.plateLayout ?? printPackPlates(kit.parts, kit.bed), files = [],
    rows = [['plate', 'file', 'material', 'part_id', 'x_min_mm', 'y_min_mm', 'x_max_mm', 'y_max_mm',
      'rotation_degrees', 'phase', 'placement_note', 'assembly_group', 'extra_clearance_mm']];
  for (const [i, plate] of plates.entries()) {
    const { phase, material, filament, items, centered, family } = plate, number = i + 1,
      name = ['plates', filament?.folder, printPlateId(plate, number) + '.stl'].filter(Boolean).join('/');
    for (const { part, x, y, width, depth, turn } of items) {
      rows.push([number, name, material, part.id, x, y, x + width, y + depth, turn, phase,
        kit.bed === 'mini' ? 'Centered on Prusa MINI bed' :
          centered ? 'Centered or original X1C bed position' : 'Keep original X1C bed position', family, printBedAllowance(part)]);
    }
    files.push({ name, data: printPlateSTL(plate, number) });
  }
  for (const { part, material, family } of individual)
    rows.push(['', printPartPath(part), material, part.id, '', '', '', '', '', 'Individual placement',
      'Plan the footprint, brim and cutter clearance in your slicer', family, printBedAllowance(part)]);
  return { files, count: plates.length, individual,
    csv: rows.map(row => row.map(value => printCSVCell(printNumber(value))).join(',')).join('\r\n') + '\r\n' };
}

function downloadPrintPlates(kit, filename) {
  const plates = printPlates(kit);
  const files = [
    { name: 'README.txt', data: printPackageREADME(kit, plates, true) },
    { name: 'plates.csv', data: plates.csv },
    { name: 'parts.csv', data: printPartsCSV(kit) },
    ...plates.files,
    ...plates.individual.map(({ part }) => ({ name: printPartPath(part), data: printPartSTL(part) }))
  ];
  downloadBlob(printStoredZIP(files), 'application/zip', filename);
}

const PRINT_GROUP_COLORS = ['#426957', '#93705a', '#4e7797', '#9072a0', '#aa8143', '#507e82', '#775f58'];

function printHull(points) {
  const unique = [...new Map(points.map(point => [point.join(','), point])).values()]
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (unique.length < 3) return unique;
  const half = sequence => {
    const edge = [];
    for (const p of sequence) {
      while (edge.length > 1) {
        const [a, b] = edge.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
        edge.pop();
      }
      edge.push(p);
    }
    return edge.slice(0, -1);
  };
  return [...half(unique), ...half(unique.reverse())];
}

function printProjectedHull(part, first, second) {
  const { origin, x, y, z } = part.placement,
    transform = ([a, b, c], axis) => origin[axis] + a * x[axis] + b * y[axis] + c * z[axis];
  return printHull(part.triangles.flatMap(triangle =>
    triangle.map(point => [transform(point, first), transform(point, second)])));
}

function printAssemblyView(entries, vertical, title, left, top, width, height) {
  const first = 0, second = vertical ? 2 : 1,
    minimum = axis => entries.reduce((low, { part }) => Math.min(low, part.assemblyBounds.min[axis]), Infinity),
    maximum = axis => entries.reduce((high, { part }) => Math.max(high, part.assemblyBounds.max[axis]), -Infinity),
    startX = minimum(first), startY = minimum(second),
    spanX = maximum(first) - startX, spanY = maximum(second) - startY,
    box = `<rect x="${left}" y="${top}" width="${width}" height="${height}" rx="7" fill="#f7f8f3" stroke="#d8dfd7"/>
      <text x="${left + 15}" y="${top + 25}" class="head">${title}</text>`;
  if (!entries.length)
    return box + `<text x="${left + 15}" y="${top + 60}" class="body">Assembly pieces appear here when included in the kit.</text>`;
  const scale = Math.min((width - 60) / Math.max(1, spanX), (height - 83) / Math.max(1, spanY)),
    x = value => left + (width - spanX * scale) / 2 + (value - startX) * scale,
    y = value => top + 22 + (height - spanY * scale) / 2 + (spanY - value + startY) * scale,
    depth = vertical ? 1 : 2,
    sorted = [...entries].sort((a, b) => a.part.assemblyBounds.min[depth] - b.part.assemblyBounds.min[depth]),
    markers = [], marked = [];
  const outlines = sorted.map(({ part, number, color }) => {
    const hull = printProjectedHull(part, first, second), { min, max } = part.assemblyBounds,
      midX = x((min[first] + max[first]) / 2), midY = y((min[second] + max[second]) / 2),
      hint = `<title>${number} · ${printXMLText(part.label)} · ${printXMLText(part.id)}</title>`;
    if (marked.every(point => Math.hypot(point[0] - midX, point[1] - midY) >= 24)) {
      marked.push([midX, midY]);
      markers.push(`<g>${hint}<circle cx="${printNumber(midX)}" cy="${printNumber(midY)}" r="9" fill="#fffefa" stroke="${color}"/>
        <text x="${printNumber(midX)}" y="${printNumber(midY + 3.3)}" class="marker">${number}</text></g>`);
    }
    const points = hull.map(([u, v]) => printNumber(x(u)) + ',' + printNumber(y(v))).join(' ');
    return `<polygon points="${points}" fill="${color}" fill-opacity="0.15" stroke="${color}" stroke-opacity="0.63" stroke-width="0.8">${hint}</polygon>`;
  });
  return box + outlines.join('') + markers.join('') +
    `<text x="${left + width - 14}" y="${top + height - 13}" text-anchor="end" class="note">${printDimension([spanX, spanY])} extent</text>`;
}

function printAssemblyParts(kit) {
  const groups = [...new Set(kit.parts.filter(part => !part.guide).map(part => part.group))];
  return kit.parts.flatMap((part, i) => part.guide ? [] : [{
    part, number: i + 1, color: PRINT_GROUP_COLORS[groups.indexOf(part.group) % PRINT_GROUP_COLORS.length]
  }]);
}

// Index the pieces in assembled plan and elevation so a part can be identified after printing.
function printAssemblySVG(kit) {
  const width = 1120, viewTop = 103, viewHeight = 420, viewWidth = 526,
    entries = printAssemblyParts(kit),
    column = 358, row = 37, indexTop = 591,
    height = indexTop + row * Math.ceil(entries.length / 3) + 40,
    source = kit.siteLinked ? 'Linked site geometry' : 'Standalone building',
    subheading = `1:${kit.denominator} · ${source}${kit.floors ? ` · ${kit.floors} levels` : ''}${kit.slotCount ? ` · ${kit.slotCount} perimeter positions` : ''}`,
    levelString = (part) => printNumber(part.assemblyBounds.min[2]) + ' to ' + printNumber(part.assemblyBounds.max[2]) + ' mm high in assembly',
    trim = (text, limit) => text.length > limit ? text.slice(0, limit - 1) + '…' : text;
  const index = entries.map(({ part, number, color }, i) => {
    const left = 24 + i % 3 * column, top = indexTop + Math.floor(i / 3) * row;
    return `<g id="${printXMLText(part.id)}"><title>${printXMLText(part.label)}</title>
      <rect x="${left}" y="${top + 1}" width="21" height="21" rx="3" fill="${color}"/>
      <text x="${left + 10.5}" y="${top + 15}" class="index-number">${number}</text>
      <text x="${left + 30}" y="${top + 10}" class="body">${printXMLText(trim(part.label, 43))}</text>
      <text x="${left + 30}" y="${top + 25}" class="note">${printXMLText(trim(part.id + ' · ' + levelString(part), 55))}</text></g>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <title>Poly Nation 3D Print Kit · Assembly sketch</title>
  <desc>Plan and elevation of projected part extents, plus a numbered list. See placement.json for exact transforms.</desc>
  <style>
    text{font-family:Arial,sans-serif;fill:#263b32}.title{font-size:28px;font-weight:bold}.head{font-size:15px;font-weight:bold}
    .body{font-size:13px}.note{font-size:11px;fill:#566b60}.marker,.index-number{font-size:10px;text-anchor:middle;font-weight:bold}
    .index-number{fill:#fff}
  </style>
  <rect width="100%" height="100%" fill="#fffefa"/>
  <text x="24" y="40" class="title">Poly Nation · Assembly sketch</text>
  <text x="24" y="63" class="body">${printXMLText(subheading)}</text>
  <text x="24" y="84" class="note">Coloured outlines show projected part extents. Overlapping pieces may share a marker position.</text>
  ${printAssemblyView(entries, false, 'Plan · XY', 24, viewTop, viewWidth, viewHeight)}
  ${printAssemblyView(entries, true, 'Elevation · XZ', 570, viewTop, viewWidth, viewHeight)}
  <text x="24" y="557" class="head">Part index</text>
  <text x="24" y="575" class="note">Match each identifier to its STL filename and the exact placement in placement.json.</text>
  ${index.join('\n')}
</svg>\n`;
}

function printAcrylicSteps() {
  return [
    'Find the receiving part and sheet thickness in acrylic/inserts.csv. Measure the sheet with calipers. Keep the insert number with each piece as it comes off the sheet.',
    'Import cut-paths.svg or cut-paths.dxf into the cutter in millimetres at 100%. Both contain the same closed profiles. Check a known insert dimension against inserts.csv before sending the job.',
    'Use print-reference.svg to locate the numbered profiles or make a paper pattern. Print it at 100% and measure the 20 mm check bar. Tile at actual size if the sheet is tall.',
    'Select a single closed profile as a fit sample. Use shop-approved clear acrylic and the shop settings for its measured thickness. Check the cooled piece in its printed seat, then adjust the outside kerf offset if needed before cutting the rest.',
    'Dry-fit each pane in its rebate. Match roof sectors and courses before mounting them, and fit module glazing while its face is accessible. Apply a small amount of tested acrylic-compatible adhesive only at the seat if needed.'
  ];
}

// Pair actual-size clear-sheet templates with a labeled placement guide.
function printInsertSheets(inserts) {
  const margins = 7, gap = 6, records = inserts.map((insert, i) => {
    const { shape } = insert;
    if (!Array.isArray(shape) || shape.length < 3 || !shape.every(p => p.length === 2 && p.every(Number.isFinite)))
      throw new TypeError('Invalid acrylic outline for ' + insert.label + '.');
    const minX = Math.min(...shape.map(p => p[0])), minY = Math.min(...shape.map(p => p[1]));
    return { insert, number: i + 1, minX, minY, labelHeight: 5,
      width: Math.max(...shape.map(p => p[0])) - minX, height: Math.max(...shape.map(p => p[1])) - minY };
  });
  const width = Math.max(192, ...records.map(r => r.width + 2 * margins)),
    patterns = [], annotations = [], profiles = [];
  let left = margins, top = 18, rowHeight = 0;
  for (const { insert, number, minX, minY, labelHeight, width: w, height: h } of records) {
    const cellWidth = Math.max(w, 11);
    if (left > margins && left + cellWidth + margins > width) {
      left = margins;
      top += rowHeight + gap;
      rowHeight = 0;
    }
    const points = insert.shape.map(([x, y]) => [left + x - minX, top + y - minY]);
    const outline = points.map(([x, y], i) => (i ? 'L' : 'M') +
      printNumber(x) + ' ' + printNumber(y)).join(' ') + ' Z';
    patterns.push(`<path id="${printXMLText(insert.id)}" d="${outline}"/>`);
    profiles.push(points);
    annotations.push(`<text x="${printNumber(left)}" y="${printNumber(top + h + 4)}">${number}</text>`);
    left += cellWidth + gap;
    rowHeight = Math.max(rowHeight, h + labelHeight);
  }
  const height = printNumber(top + rowHeight + margins), plotWidth = printNumber(width),
    header = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${plotWidth}mm" height="${height}mm" viewBox="0 0 ${plotWidth} ${height}">`,
    cuts = `<g id="cut-paths" fill="none" stroke="#000" stroke-width="0.10">${patterns.join('\n')}</g>`;
  const cutFile = `${header}
<title>Poly Nation acrylic insert outlines · millimetres</title>
${cuts}
</svg>\n`;
  const referenceFile = `${header}
<title>Poly Nation acrylic insert print reference · 1 to 1</title>
${cuts}
<g id="reference" fill="#344b40" font-family="Arial,sans-serif" font-size="2.9">
  <text x="7" y="6.5" font-weight="bold">Poly Nation · Acrylic inserts</text>
  <text x="7" y="11">Print at 100%. Match each number to inserts.csv.</text>
  <path d="M${plotWidth - 27} 13 v-2 h20 v2" fill="none" stroke="#344b40" stroke-width="0.25"/>
  <text x="${plotWidth - 17}" y="9.2" text-anchor="middle">20 mm check</text>
  ${annotations.join('\n')}
</g>
</svg>\n`;
  const rows = [['number', 'id', 'label', 'receiving_part_id', 'material_thickness_mm', 'width_mm', 'height_mm', 'notes']];
  for (const { insert, number, width: w, height: h } of records)
    rows.push([number, insert.id, insert.label, insert.partId, insert.thickness, w, h, insert.notes]);
  const csv = rows.map(row => row.map(value => printCSVCell(printNumber(value))).join(',')).join('\r\n') + '\r\n';
  return [
    { name: 'acrylic/cut-paths.svg', data: cutFile },
    { name: 'acrylic/cut-paths.dxf', data: printInsertDXF(profiles, height) },
    { name: 'acrylic/print-reference.svg', data: referenceFile },
    { name: 'acrylic/inserts.csv', data: csv },
    { name: 'acrylic/README.txt', data: 'Poly Nation acrylic inserts\n\n' +
      printAcrylicSteps().map((step, i) => `${i + 1}. ${step}`).join('\n\n') + '\n' }
  ];
}

function printInsertDXF(profiles, height) {
  // AutoCAD 2000, model space in millimetres. The SVG sheet has its Y axis pointing down.
  const header = [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015',
    9, '$INSUNITS', 70, 4, 9, '$MEASUREMENT', 70, 1, 0, 'ENDSEC'];
  const layers = [0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 5, '1', 330, '0',
    100, 'AcDbSymbolTable', 70, 1, 0, 'LAYER', 5, '2', 330, '1', 100, 'AcDbSymbolTableRecord',
    100, 'AcDbLayerTableRecord', 2, 'CUT', 70, 0, 62, 1, 6, 'CONTINUOUS', 0, 'ENDTAB', 0, 'ENDSEC'];
  const paths = profiles.flatMap(points => [0, 'LWPOLYLINE', 100, 'AcDbEntity', 8, 'CUT',
    100, 'AcDbPolyline', 90, points.length, 70, 1,
    ...points.flatMap(([x, y]) => [10, printNumber(x), 20, printNumber(height - y)])]);
  return [...header, ...layers, 0, 'SECTION', 2, 'ENTITIES', ...paths, 0, 'ENDSEC', 0, 'EOF'].join('\r\n') + '\r\n';
}

function printPackageREADME(kit, plates, platesOnly = false) {
  const quantities = new Map();
  for (const part of kit.parts) quantities.set(part.group, (quantities.get(part.group) ?? 0) + 1);
  const groups = [...quantities].map(([group, count]) => '  ' + group + ' — ' + count).join('\n'),
    bed = PRINT_BED_PROFILES[kit.bed ?? 'x1c'], dimensions = printDimension([bed.width, bed.width, bed.width]),
    filamentNotes = kit.filamentKit ? `\nFilaments\n01-ring covers the core floors, room partitions, facade and integrated dock-and-module cassettes.\n02-wood-atrium covers the internal walls, lower mast, bridges, canal floor and pools where supplied.\n03-silver-silk covers the open truss mast, gantry, tracks and glazing frames where supplied.\n` : '',
    draftNotes = kit.filamentKit && kit.bed === 'mini' ? `
Printing order and tested draft settings
• Start with the dock fit coupons in your ring filament. They took about six minutes together at 0.25 mm layers on a 0.4 mm nozzle in PrusaSlicer. Keep supports out of the grooves.
• Print the base below the canal side and the first core level next. Dry-fit the floor tiles, pools and lower mast before stacking. Print the matching small silver window frames as you work through the floors.
• On broad ring segments and basin floor pieces, the 0.6 mm nozzle draft profile used 0.30 mm layers, two perimeters and 7% rectilinear infill. Check that the complete slot roofs, wall lines and basin edges appear in your slicer. Use your filament's allowed extrusion and temperature range.
• For the large terrain relief, the tested 0.6 mm draft used 0.35 mm layers, two perimeters and 8% support-cubic infill with supports off. A representative tile sliced at about 4 h 37 min, versus 6 h 29 min at 0.4 mm and 0.25 mm layers.
• Use 0.4 mm for the small window frames and the upright silver lattice. The mast sections sliced at about 2 h 22 min each at 0.25 mm layers, with an 8 mm brim and supports off. Check the lattice preview and use a flow limit appropriate to your silk filament.
• The estimates use a stock Prusa MINI motion profile. A representative core sector took about 1 h 07 min with the 0.6 mm draft versus 2 h 24 min at 0.4 mm and 0.20 mm layers. Actual fit and print time depend on the printer and filament.
` : '',
    bedPlacement = bed.corner ? ' Keep the cutter exclusion clear. For plates marked “Keep original X1C bed position,” center the bounding box at the midpoint of the full bed coordinates in plates.csv.' : ' Keep the plates centered on the Prusa MINI bed.',
    guide = kit.parts.find(part => part.guide),
    site = kit.siteLinked ? 'Linked West Village placement' : 'Standalone building',
    structure = kit.runway ? 'Gantry support ' + kit.runway + '\n' : '',
    levels = kit.floors ? kit.floors + ' levels\n' : '',
    slots = kit.slotCount ? kit.slotCount + ' perimeter positions\n' : '',
    insertFiles = kit.inserts?.length ? 'acrylic/  1:1 cut outlines, printable reference and the insert-to-part schedule\n' : '',
    warnings = Array.isArray(kit.warnings) && kit.warnings.length ? '\nReview before slicing\n' +
      kit.warnings.map(warning => '• ' + warning).join('\n') + '\n' : '',
    instructions = [kit.instructions ?? []].flat().filter(Boolean).map(line => '• ' + line).join('\n'),
    title = platesOnly ? '3D PRINT PLATES' : '3D PRINT KIT',
    contents = platesOnly
      ? `plates/          ${plates.count} pre-arranged STL beds, in print order
plates.csv       Bed numbers, assembly groups, materials, positions, rotations and added clearance
${plates.individual.length ? 'parts/           Individual STLs for pieces requiring manual arrangement\n' : ''}`
      : `parts/           ${kit.parts.length} binary STL files in print orientation, one per numbered piece
plates/          ${plates.count} pre-arranged STL beds, in print order, each as a separate import
plates.csv       Bed numbers, assembly groups, materials, positions, rotations and added clearance
parts.csv        Quantity, print dimensions, assembly extents and overhang review counts
assembly.svg     Plan and elevation with a numbered part index
assembly-guide.pdf  Print setup, assembly sequence, numbered views and clear-sheet instructions
placement.json   Exact transforms from slicer coordinates to assembled model coordinates
${insertFiles}`;
  return `POLY NATION · ${title}
Scale 1:${kit.denominator} · Design seed ${kit.seed} · ${kit.detail} detail
${site}${kit.section ? ' · ' + kit.section.title : ''}
${levels}${slots}${structure}
Contents
${contents}
${groups}
${filamentNotes}

Slicing and fit
1. Open each arranged plate STL separately as one object, or import individual parts to arrange your own beds. Import in millimetres at 100% using the ${bed.name} profile for a nominal ${dimensions} build volume. The individual part envelope is ${printDimension([kit.limit, kit.limit, kit.limit])}.
2. Fit samples come first, followed by beds grouped by assembly and material. The layouts leave a ${bed.margin} mm margin and at least ${bed.gap} mm between parts. Upright mast sections have an 8 mm brim allowance. Slide sections get 4 mm of extra room on each side.${kit.parts.some(part => part.bedClearance === 3) ? ' Curved track runs have room for a 3 mm brim.' : ''}${bedPlacement}${plates.individual.length ? ' Arrange the ' + plates.individual.length + ' items marked “Individual placement” in your slicer.' : ''}
3. ${kit.filamentKit ? 'Keep the floors on their undersides, with the walls pointing up. Print the complete mast tubes upright with a brim. Preserve the supplied orientations in the slicer.' : 'Use the material named in plates.csv for PETG spring shoes and your chosen frame material for the Frame batches. Keep the supplied orientations for the initial pass.'} Check the first layer, overhangs, unsupported spans, separate islands and mating faces in the slice preview.
4. The geometry uses ${printNumber(kit.minWall)} mm as the study minimum thickness and ${printNumber(kit.clearance)} mm as the joint clearance setting. Some architectural features are thickened or omitted to suit the output scale. Verify the result with your extrusion width, material and slicer.
5. ${guide ? 'Start with the Fit samples plates to check the joints and rails. For individual imports, use the sample pieces listed in parts.csv.' : 'Print one small mating pair before committing to the full kit.'} Check the fit after the pieces cool. Adjust your slicer’s horizontal compensation if needed and check another sample before printing the final pieces.
${draftNotes}

${platesOnly ? `Assembly
Use the assembly guide and part index from the full kit ZIP to place the printed pieces.
${warnings}` : `Assembly
Match the printed STL names to parts.csv and assembly.svg. Dry-fit mating faces as you go. For a digital assembly, apply the coordinate transforms in placement.json to the original STL vertices.
${instructions ? '\nDesign-specific assembly notes\n' + instructions + '\n' : ''}${warnings}${kit.inserts?.length ? `
Acrylic inserts
Follow acrylic/README.txt. Choose cut-paths.svg or cut-paths.dxf for the cutter and use inserts.csv to match each outline to its receiving part.
` : ''}`}
`;
}

// Bundle the meshes, cut templates and assembly locations so the model can be made offline.
function buildPrintPackage(kit) {
  if (!kit.parts.length) throw new RangeError('Choose at least one part for the print package.');
  const plates = printPlates(kit), files = [
    { name: 'README.txt', data: printPackageREADME(kit, plates) },
    { name: 'parts.csv', data: printPartsCSV(kit) },
    { name: 'plates.csv', data: plates.csv },
    { name: 'assembly-guide.pdf', data: printAssemblyGuidePDF(kit) },
    { name: 'assembly.svg', data: printAssemblySVG(kit) },
    { name: 'placement.json', data: printPlacementJSON(kit) },
    ...kit.parts.map(part => ({ name: printPartPath(part), data: printPartSTL(part) })),
    ...plates.files,
    ...(kit.inserts?.length ? printInsertSheets(kit.inserts) : [])
  ];
  const suffix = kit.section ? '-' + kit.section.id : '',
    filename = 'poly-nation-3d-print-1-' + kit.denominator + '-' + printFileSlug(kit.seed) + suffix + '.zip';
  return { bytes: printStoredZIP(files), filename, files };
}

function downloadPrintPackage(kit) {
  const { bytes, filename } = buildPrintPackage(kit);
  downloadBlob(bytes, 'application/zip', filename);
}
