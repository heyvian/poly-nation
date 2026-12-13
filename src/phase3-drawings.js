'use strict';

// ARCH 606 names, quantities and scales follow the Phase 3 assignment, including revised earlier work.
const PHASE3_PAPER = { width: 1189 / 25.4, height: 841 / 25.4 };
const PHASE3_EVIDENCE = {
  artefact: ['1A2', '3D study artefact'],
  massing: ['2C1', 'Updated 1:500 massing model'],
  materials: ['3A1', 'At least three 1:200 material study models'],
  building: ['3B1', '1:200 building model'],
  process: ['3C', 'Progress and process']
};
const PHASE3_ARCHIVE = 'Poly Nation Phase 3 Complete Design Package';
const PHASE3_INK = '#29473e', PHASE3_MUTED = '#526b61', PHASE3_LINE = '#b9c8bf';
const PHASE3_FRAME = { x: 38, y: 99, width: 1112, height: 704 };

function phase3Text(page, x, y, text, size = 12, attributes = {}) {
  return studyMark(page, 'text', { x, y, fill: PHASE3_INK, 'font-size': size, ...attributes }, text);
}

function phase3Rule(page, x1, y1, x2, y2, stroke = PHASE3_LINE, extra = {}) {
  return studyMark(page, 'line', { x1, y1, x2, y2, stroke, 'stroke-width': 0.65, ...extra });
}

function phase3Sheet(code, title, note) {
  const page = studySVG(1189, 841, title);
  page.classList.add('phase3-sheet');
  page.dataset.phase3Code = code;
  page.setAttribute('width', '1189mm');
  page.setAttribute('height', '841mm');
  page.setAttribute('font-family', 'system-ui, sans-serif');
  studyMark(page, 'rect', { width: 1189, height: 841, fill: '#ffffff' });
  studyMark(page, 'rect', { x: 38, y: 18, width: 1112, height: 2, fill: PHASE3_INK });
  phase3Text(page, 38, 33, 'POLY NATION   /   THE INFINITE RINSE', 10, { 'letter-spacing': 1.8, 'font-weight': 700 });
  phase3Text(page, 1150, 33, code, 10, { 'text-anchor': 'end', 'font-weight': 700 });
  phase3Text(page, 38, 65, title, 29, { 'font-weight': 700 });
  phase3Text(page, 38, 86, note, 11, { fill: PHASE3_MUTED });
  phase3Rule(page, 38, 808, 1150, 808);
  phase3Text(page, 38, 825, 'ARCH 606   /   PHASE 3   /   Vian Esterhuizen', 9, { fill: PHASE3_MUTED });
  return page;
}

function phase3Lines(page, x, y, lines, size = 13, spacing = 21) {
  lines.forEach((line, i) => phase3Text(page, x, y + i * spacing, line, size));
}

function phase3ScaleBar(page, denominator, metres, x = 38, y = 788) {
  const width = metres * 1000 / denominator;
  studyMark(page, 'rect', { x: x - 5, y: y - 13, width: width + 34, height: 28, fill: '#fff' });
  for (let i = 0; i < 4; i++)
    studyMark(page, 'rect', { x: x + i * width / 4, y, width: width / 4, height: 2,
      fill: i % 2 ? '#fff' : PHASE3_INK, stroke: PHASE3_INK, 'stroke-width': 0.3 });
  phase3Text(page, x, y + 11, '0', 7);
  phase3Text(page, x + width, y + 11, metres + ' m', 7, { 'text-anchor': 'end' });
  phase3Text(page, x, y - 4, '1:' + denominator + ' at A0 actual size', 8, { 'data-scale-ratio': denominator });
}

function phase3Inset(page, figure, { x, y, width, height } = PHASE3_FRAME) {
  for (const [key, value] of Object.entries({ x, y, width, height })) figure.setAttribute(key, value);
  page.append(figure);
}

async function phase3Image(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

async function phase3ReadPhoto(file) {
  const url = URL.createObjectURL(file), canvas = document.createElement('canvas');
  try {
    const image = await phase3Image(url);
    const fit = Math.min(1, 3000 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * fit));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * fit));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return { url: canvas.toDataURL('image/webp', 0.9), name: file.name };
  } finally {
    canvas.width = canvas.height = 1;
    URL.revokeObjectURL(url);
  }
}

async function phase3ArchiveSheet(code, title, note, number, source = 'study') {
  const page = phase3Sheet(code, title, note), url = 'assets/phase3/' + source + '-' + number + '.webp',
    image = await phase3Image(url);
  // The asset contains the original evidence only. The current sheet supplies its one title and frame.
  const aspect = image.naturalWidth / image.naturalHeight,
    width = Math.min(source === 'reflection' ? 745 : 1090, 655 * aspect), height = width / aspect;
  studyMark(page, 'image', { x: (1189 - width) / 2, y: 106 + (source === 'reflection' ? 18 : (655 - height) * 0.26),
    width, height, href: url, 'data-phase3-evidence': source + '-' + number });
  phase3Text(page, 38, 790, (source === 'study' ? PHASE3_ARCHIVE : 'Phase 3 self-reflection') + ' · source page ' + number, 10);
  return page;
}

function phase3Index(model, site, photos) {
  const page = phase3Sheet('INDEX', 'Phase 3 · Final design and presentation',
    'ARCH 606 Intermediate Architectural Design Studio · University of Calgary · Final review December 15, 2026');
  phase3Text(page, 38, 128, 'Drawing and study register', 20, { 'font-weight': 700 });
  const rows = [
    ['1A1', 'Conceptual collage', 'Earlier concept plate'],
    ['1A2', '3D study model or artefact', 'Study proposal and photo appendix'],
    ['1B1', 'Two urban site-analysis graphics', 'Historical geology and water / soil risks'],
    ['2A', 'Orthographic site plan · 1:500', 'Current placement and public network'],
    ['2B1 / 2B2', 'Programme diagrams, uses and axonometric', 'Current core and removable modules'],
    ['2C1', 'Updated physical massing model · 1:500', 'Earlier model photos and photo appendix'],
    ['2D1 / 2D2', 'Building plans and sections · 1:200', site.plan?.boatBay ? 'Includes a separate Firehall quay plan' : 'Current building drawings'],
    ['3A1', 'Urban 1:1000, building 1:200, tectonic 1:25', 'Material axonometrics, earlier earth account and models'],
    ['3A2 / 3A3', 'Structural and circulation axonometrics', 'Current assembly and movement diagrams'],
    ['3B1', 'Building physical model · 1:200', 'Assembly study and photo appendix'],
    ['3B2', 'Two exterior and two interior perspectives', 'Current exterior and interior views'],
    ['3B3', 'Four building elevations · 1:200', 'Current north, east, south and west'],
    ['3C', 'Presentation panel, slides and progress appendix', 'Current panel, Design Rationale, reflection and photographs']
  ];
  rows.forEach(([code, title, source], i) => {
    const y = 158 + i * 32;
    phase3Text(page, 38, y, code, 11, { 'font-weight': 700 });
    phase3Text(page, 136, y, title, 12);
    phase3Text(page, 665, y, source, 11, { fill: PHASE3_MUTED });
    phase3Rule(page, 38, y + 10, 1150, y + 10);
  });
  phase3Text(page, 38, 592, 'Physical evidence attached to this packet', 18, { 'font-weight': 700 });
  Object.entries(PHASE3_EVIDENCE).forEach(([key, [code, name]], i) => {
    const count = photos[key]?.length ?? 0;
    phase3Text(page, 38, 621 + i * 24, code + '  ' + name, 12);
    phase3Text(page, 556, 621 + i * 24, count ? count + (count === 1 ? ' attached photo' : ' attached photos') : 'Awaiting photographs', 11);
  });
  phase3Lines(page, 38, 764, [
    'Use the Design Rationale for the digital presentation and bring a printed panel and the updated physical models to the review.',
    'Current drawings use variation ' + model.seed + ' at a site bearing of ' + site.bearing + '° and a ' +
      (site.hasTerrain ? 'terrain-fitted' : 'plan-based') + ' Parcel 4 study.'
  ], 10, 18);
  return page;
}

// Keep the 1:500 plan registered in metres, including the current building rotation and the fitted public approaches.
function phase3SitePlan(model, { registration, position, bearing, condition, winter, plan, attractions, fitted },
  view = 'sheet', waterHatch) {
  const sheet = view === 'sheet',
    page = sheet ? phase3Sheet('2A', 'Parcel 4 · Orthographic site plan',
      'Bow River and West Village public routes · 1:500 at A0 · Parcel 4, the civic ring and adjacent district connections.')
      : studySVG(1112, 704, view === 'transfer' ? 'Freight and public access at the gantry' : view === 'walk' ? 'District routes and atrium entrances' : 'Registered Parcel 4 site plan');
  const detail = view === 'transfer' || view === 'walk',
    keyHeight = detail ? 0 : 42, rect = { ...PHASE3_FRAME, height: PHASE3_FRAME.height - keyHeight };
  if (!sheet) page.setAttribute('viewBox', '38 99 1112 704');
  const parcel = westVillageParcel(registration),
    bounds = [0, 1].map(axis => {
      const coordinates = parcel.map(point => point[axis]);
      return [Math.min(...coordinates), Math.max(...coordinates)];
    }),
    [west, north] = bounds.map(([low, high]) => (low + high) / 2),
    sideways = 2 * (bounds[1][1] - bounds[1][0]) > rect.height - 70;
  // Rotate the long parcel on the page when needed to keep its full boundary at 1:500.
  const project = ([x, z]) => sideways
    ? [594.5 + 2 * (z - north), 451 - 2 * (x - west)]
    : [594.5 - 2 * (x - west), 451 - 2 * (z - north)];
  const ground = point => westVillageToGround(point, registration), angle = bearing * Math.PI / 180,
    cos = Math.cos(angle), sin = Math.sin(angle);
  const located = ([x, z]) => [position[0] + x * cos - z * sin, position[1] + x * sin + z * cos];
  const layer = studyMark(page, 'svg', { ...rect,
    viewBox: [rect.x, rect.y, rect.width, rect.height].join(' '), overflow: 'hidden' });
  studyMark(layer, 'rect', { ...rect, fill: '#eff1e9' });
  const points = vertices => vertices.map(point => project(point).map(n => n.toFixed(2)).join(',')).join(' ');
  const polygon = (vertices, fill, attrs = {}) => studyMark(layer, 'polygon', { points: points(vertices), fill, ...attrs });
  const route = (vertices, width, stroke, attrs = {}) => studyMark(layer, 'polyline', {
    points: points(vertices), fill: 'none', stroke, 'stroke-width': width,
    'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...attrs
  });
  const mapLabel = (point, name, priority = 0, color = PHASE3_INK) => {
    const [x, y] = project(point);
    labels.push({ x, y, name, color, priority });
  };
  const labels = [], styles = {
    river: '#82aab8', canal: '#b9dce0', paths: '#c9b492', building: '#bdcabe', parcel: '#506b49',
    through: '#855b2e', leisure: '#805c54', gantry: '#52685e'
  };
  polygon(parcel, '#e1e7d9');
  const waterLayer = waterHatch ? studyMark(layer, 'g', { 'data-layer': 'Water hatch' }) : layer,
    waterPattern = waterHatch?.(waterLayer);
  function water(triangles, fill) {
    const d = triangles.map(([ax, ay, bx, by, cx, cy]) =>
      'M' + [[ax, ay], [bx, by], [cx, cy]].map(point => project(ground(point)).join(',')).join('L') + 'Z').join('');
    studyMark(waterLayer, 'path', { d, fill: waterPattern ?? fill });
  }
  water(WEST_VILLAGE_WATER.river, styles.river);
  if (condition === 'proposed') {
    water(WEST_VILLAGE_WATER.canals, styles.canal);
    for (const bank of westVillagePlanCanalBanks()) route(bank.map(ground), 1.0, '#818a86');
  }
  const network = siteDistrictReroutedVectors(siteDistrictVectors(registration, WEST_VILLAGE_CIRCULATION), plan?.reroute);
  for (const path of network.paths) route(path.points, path.width * 2, styles.paths);
  for (const access of plan?.accesses ?? []) {
    for (const walk of [access.innerWalk,access].filter(Boolean))
      route(walk.nodes.map(([station])=>walk.at(station)),walk.width*2,'#b49b74');
    const tie = access.districtTie;
    if (tie?.a) route([tie.a, tie.b], tie.width * 2, '#b49b74');
  }
  for (const tie of [plan?.climbingPlaza?.tie,...(plan?.publicZones ?? []).map(zone=>zone.link)])
    if (tie?.a) route([tie.a,tie.b],tie.width*2,'#b49b74');
  for (const zone of [...(plan?.publicZones ?? []), ...[plan?.climbingPlaza].filter(Boolean)])
    polygon(zone.bounds, '#c8c3a5');
  for (const park of fitted?.rinseParks ?? []) {
    const {link} = park;
    route([link.a,link.b],link.width*2,'#b49b74');
    polygon(park.bounds,winter ? '#c7d9dc' : '#9cbcbe',{stroke:'#715c7c','stroke-width':1.05,'data-rinse-park':park.kind});
    mapLabel(park.center,park.kind==='splash' ? (winter ? 'Practice ice and warming shelter' : 'Infinite Rinse splash park')
      : winter ? 'Snow play court' : 'Neighbourhood splash park',5,'#55425e');
  }
  const monuments = plan?.rinseMonuments;
  if (monuments) {
    const feed = monuments.feed.slice(0,2).map(([x,,z])=>[x,z]),
      arrow = siteRinseFlowArrow(monuments.feed);
    if (feed.length) route(feed,.65,SITE_RINSE_BANK_FEED);
    if (arrow.length) route(arrow,.75,SITE_RINSE_BANK_FEED);
    for (const {point,radius,color} of monuments.towers) {
      const [cx,cy] = project(point);
      studyMark(layer,'circle',{cx,cy,r:Math.max(1.7,radius*2),fill:color,stroke:'#51435d','stroke-width':.65,'data-rinse-tower':''});
    }
    const near = monuments.towers.reduce((a,b)=>Math.hypot(...sub(a.point,position)) < Math.hypot(...sub(b.point,position)) ? a : b);
    mapLabel(near.point,'North-bank cattail in-pipes',5,'#55425e');
  }
  for (const forest of attractions.forests ?? [])
    polygon(forest.map(ground), '#c2d6b9', { stroke: '#6d8f66', 'stroke-width': 0.7, 'stroke-dasharray': '3 2' });
  polygon(westVillagePumphouse(registration), '#ad9b84', { stroke: '#746c58', 'stroke-width': 0.8 });
  const theatre = westVillagePumphouse(registration);
  mapLabel(theatre[0], 'Pumphouse Theatre', 3);
  polygon(parcel, 'none', { stroke: styles.parcel, 'stroke-width': 2, 'stroke-dasharray': '6 4' });
  const [cx, cy] = project(position);
  // An overhead structure projects to plan in broken line so it does not read as a ground path.
  for (const [r, color] of [[model.crane?.tower, styles.gantry], [model.R, '#41594c'], [model.r, '#7d9d90']])
    if (r) studyMark(layer, 'circle', { cx, cy, r: r * 2, fill: r === model.crane?.tower ? 'none' : styles.building,
      stroke: color, 'stroke-width': 1.45, ...(r === model.crane?.tower ? {'stroke-dasharray':'5 4'} : {}) });
  for (const shape of studyFloor(model, 0, 'program').filter(shape => !shape.base))
    polygon(shape.points.map(located), shape.siteAnnex ? shape.color : shape.role === 'module' ? '#d6dfd2' : styles.building,
      { stroke: '#6c8175', 'stroke-width': 0.5, ...(shape.siteAnnex ? { 'data-firehall': shape.role } : {}) });
  if (plan?.boatBay) mapLabel(plan.boatBay.at((plan.boatBay.rim + plan.boatBay.back) / 2), 'Marine firehall', 8);
  if (plan?.publicCutThrough) {
    const connection = plan.publicCutThrough.map(([x, , z]) => [x, z]);
    route(connection, 7.3, '#fffaf1');
    route(connection, 4, styles.through);
  }
  if (view !== 'transfer') mapLabel(position, 'Poly Nation', 7);
  if (view === 'walk') for (const [i, access] of (plan?.accesses ?? []).entries()) {
    const tie = access.districtTie;
    if (plan.publicCutThrough && tie?.joined) {
      const trace = access.nodes.map(([station])=>access.at(station));
      if (tie.b) trace.push(tie.b);
      route(trace, 4, styles.through);
    }
    const a = model.lobby.angle + i * Math.PI, door = located([model.R * Math.cos(a), model.R * Math.sin(a)]);
    const [x, y] = project(door);
    studyMark(layer, 'circle', { cx: x, cy: y, r: 4.4, fill: '#fffaf2', stroke: styles.through, 'stroke-width': 2 });
    mapLabel(door, 'Lobby ' + (i + 1), 9);
  }
  for (const [i, region] of (attractions.coasters ?? []).entries()) {
    const fit = fitted?.coasters[i];
    if (fit) {
      route([...fit.track, fit.track[0]].map(([x, , z]) => [x, z]), 2.3, styles.leisure);
      mapLabel(fit.station, 'Roller coaster', 2);
    }
    else if (!fitted) polygon(region.map(ground), 'none', { stroke: '#805c54', 'stroke-width': 1.1, 'stroke-dasharray': '5 4' });
  }
  const atRide = ride => ride?.at(0, ride.center ?? (ride.from + ride.to) / 2),
    locatedPoints = fitted ? [
      ['Ferris wheel', atRide(fitted.wheel)], ...fitted.swings.map(ride => ['Boat ride', atRide(ride)]),
      ...fitted.docks.map(dock => ['Dock', dock?.at(0, dock.from + 1.05)]),
      ...fitted.bumpers.map(ride=>['Bumper hovercraft',ride?.landing]),
      ...fitted.plazas.map(plaza => ['Plaza', plaza?.center])
    ] : [
      ['Ferris wheel', attractions.wheel], ...(attractions.swings ?? []).map(p => ['Boat ride', p]),
      ...(attractions.docks ?? []).map(p => ['Dock', p]), ...(attractions.bumpers ?? []).map(p => ['Bumper hovercraft',p]), ...(attractions.plazas ?? []).map(p => ['Plaza', p.point])
    ].map(([name, point]) => [name, point && ground(point)]);
  for (const [name, where] of locatedPoints) {
    if (!where) continue;
    const [x, y] = project(where);
    studyMark(layer, 'circle', { cx: x, cy: y, r: 2.8, fill: '#79594f', stroke: '#fff', 'stroke-width': 0.7 });
    if (view !== 'transfer' && view !== 'walk') mapLabel(where, name, name === 'Ferris wheel' ? 2 : 0);
  }
  let window = rect;
  if (detail) {
    const reach = view === 'transfer' ? (model.crane?.tower ?? model.R) * 2 + 28 : (model.R + MODULE.depth + 20) * 2,
      minimumX = Math.max(rect.x, cx - reach), minimumY = Math.max(rect.y, cy - reach * 0.72),
      maximumX = Math.min(rect.x + rect.width, cx + reach), maximumY = Math.min(rect.y + rect.height, cy + reach * 0.72);
    if (maximumX > minimumX && maximumY > minimumY)
      window = { x: minimumX, y: minimumY, width: maximumX - minimumX, height: maximumY - minimumY };
    page.setAttribute('viewBox', [window.x, window.y, window.width, window.height].join(' '));
    page.setAttribute('width', '900');
    page.setAttribute('height', Math.round(900 * window.height / window.width));
    if (view === 'transfer') {
      const berth = plan?.moduleBerth, boarding = plan?.gantryBoarding;
      for (const [point, name, color] of [
        [berth?.point, 'Module transfer berth', '#873d4d'],
        [boarding?.at(0, boarding.platformOutside), 'Gantry passenger boarding', '#3d4f80']
      ]) {
        if (!point) continue;
        const [x, y] = project(point);
        studyMark(layer, 'circle', { cx: x, cy: y, r: 5.2, fill: color, stroke: 'white', 'stroke-width': 1.6 });
        mapLabel(point, name, 10, color);
      }
    }
  } else {
    const edge = [...parcel].sort((a, b) => project(a)[1] - project(b)[1])[0];
    mapLabel(edge, 'Parcel 4 boundary', 5);
    const entries = [['Bow River', styles.river], ...(condition === 'proposed' ? [['Proposed canals', styles.canal]] : []),
      ['Public paths', styles.paths, 'line'], ['Project footprint', styles.building], ['Parcel boundary', styles.parcel, 'dash'],
      ...(model.crane?.tower ? [['Gantry overhead', styles.gantry, 'dash']] : []),
      ...(plan?.publicCutThrough ? [['Through the atrium', styles.through, 'line']] : []), ['Site destination', styles.leisure, 'point']];
    phase3Legend(page, entries, 779);
    if (sheet) phase3ScaleBar(page, 500, 50, 50, 733);
    phase3Text(page, 1140, 795, plan ? 'Destinations shown where they fit the active site' :
      'Placement markers show saved locations before terrain fitting', 10, { 'text-anchor': 'end' });
  }
  const northX = window.x + window.width - 43, northY = window.y + 48,
    occupied = [[northX - 22, northY - 24, northX + 30, northY + 21]], seen = new Set(), font = detail ? 10.5 : 13;
  // Keep labels next to the feature where possible, moving them off nearby labels and sheet edges.
  for (const { x, y, name, color, priority } of labels.sort((a, b) => b.priority - a.priority)) {
    if (seen.has(name) || x < window.x || x > window.x + window.width || y < window.y || y > window.y + window.height) continue;
    const width = name.length * font * 0.57;
    for (const [px, py] of [[x + 8, y - 6], [x - width - 8, y - 6], [x + 8, y + 15], [x - width - 8, y + 15]]) {
      const box = [px - 2, py - font - 3, px + width + 2, py + 4];
      if (box[0] < window.x + 4 || box[1] < window.y + 4 || box[2] > window.x + window.width - 4 ||
        box[3] > window.y + window.height - 4 || occupied.some(([a, b, c, d]) => a < box[2] && b < box[3] && c > box[0] && d > box[1])) continue;
      phase3Text(layer, px, py, name, font, { fill: color, stroke: '#fff', 'stroke-width': 2.5,
        'paint-order': 'stroke', ...(priority >= 5 ? { 'font-weight': 700 } : {}) });
      occupied.push(box);
      seen.add(name);
      break;
    }
  }
  phase3NorthArrow(page, northX, northY, sideways ? 90 : 0);
  return page;
}

function phase3Legend(page, entries, y = 772) {
  entries.forEach(([name, color, kind], i) => {
    const x = 49 + (entries.length < 3 ? 207 : 1090 / entries.length) * i;
    if (kind === 'dash' || kind === 'line') phase3Rule(page, x, y - 4, x + 14, y - 4, color,
      { 'stroke-width': 2.2, ...(kind === 'dash' ? { 'stroke-dasharray': '4 2' } : {}) });
    else if (kind === 'point') studyMark(page, 'circle', { cx: x + 6.5, cy: y - 4, r: 3.7, fill: color });
    else studyMark(page, 'rect', { x, y: y - 9, width: 13, height: 10, fill: color, stroke: '#9aa79f', 'stroke-width': 0.35 });
    phase3Text(page, x + 20, y, name, 12);
  });
}

function phase3Programme(model) {
  const page = phase3Sheet('2B1', 'Programme · Permanent rooms and removable modules',
    'Floor area in square metres. The permanent ring and the cassette stock offer different ways for uses to change.');
  phase3Inset(page, programmeAreaFigure(model), { x: 45, y: 145, width: 1095, height: 505 });
  phase3Lines(page, 54, 720, [
    fmt(model.total) + ' m² total enclosed area in the project schedule. The diagram compares the five assigned programmes.',
    'Shared circulation, service and retail are accounted for separately from these five programme groups.',
    ...(model.sitePlan?.boatBay ? firehallScheduleNote(model).split('. ').map((sentence,i) => i === 0 ? sentence + '.' : sentence) : [])
  ], 12);
  return page;
}

function phase3ProgrammeInteriors(model, assignments) {
  const page = phase3Sheet('2B1 / USES', 'Programme · Core rooms and module interiors',
    'Room and cassette types fitted to this variation. A shared commons occupies one room in the area schedule.');
  phase3Text(page, 275, 133, 'Permanent rooms', 15, { 'font-weight': 700 });
  phase3Text(page, 727, 133, 'Module interiors', 15, { 'font-weight': 700 });
  for (const [i, { program, rooms, cassettes }] of programmeInteriorSchedule(model, assignments).entries()) {
    const y = 157 + 126 * i;
    phase3Rule(page, 53, y - 4, 1136, y - 4, '#c5d0c6');
    studyMark(page, 'circle', { cx: 60, cy: y + 17, r: 4.8, fill: program.color });
    phase3Text(page, 74, y + 21, program.name, 15, { 'font-weight': 700 });
    const columns = values => values.length
      ? [values.slice(0, Math.ceil(values.length / 2)), values.slice(Math.ceil(values.length / 2))]
      : [['—'], []];
    for (const [j, [a,b]] of [columns(rooms), columns(cassettes)].entries()) {
      const x = j === 0 ? 275 : 727;
      phase3Lines(page, x, y + 20, a, 11, 16);
      phase3Lines(page, x + 216, y + 20, b, 11, 16);
    }
  }
  return page;
}

function phase3Axonometric(code, title, note, model, kind, legend) {
  const page = phase3Sheet(code, title, note);
  phase3Inset(page, studyModelFigure(model, kind, { exploded: true }),
    { x: 74, y: 95, width: 1041, height: 650 });
  phase3Legend(page, legend);
  return page;
}

function phase3NorthArrow(page, x, y, rotation = 0) {
  const arrow = studyMark(page, 'g', { transform: 'translate(' + x + ' ' + y + ') rotate(' + rotation + ')' });
  phase3Rule(arrow, 0, 12, 0, -10, PHASE3_INK, { 'stroke-width': 1.1 });
  studyMark(arrow, 'path', { d: 'M-3 -5L0 -13L3 -5Z', fill: PHASE3_INK });
  const label = rotation ? [x + 22, y + 4] : [x, y - 19];
  phase3Text(page, ...label, 'N', 11, { 'text-anchor': 'middle', 'font-weight': 700 });
}

function phase3SectionLines(graphic, frame, lines) {
  const { basis, scale, originX, originY } = frame, ink = '#784e3b',
    project = ([x, z]) => [originX + dot([x, 0, z], basis.right) * scale, originY - dot([x, 0, z], basis.up) * scale],
    linework = studyMark(graphic, 'g', { 'data-section-locators': '' });
  for (const { name, az, span } of lines) {
    const points = [-1, 1].map(sign => project([sign * span * -Math.sin(az), sign * span * Math.cos(az)])),
      [cx, cy] = project([0, 0]), [ax, ay] = project([-Math.cos(az), -Math.sin(az)]),
      length = Math.hypot(ax - cx, ay - cy), dx = (ax - cx) / length, dy = (ay - cy) / length;
    if (points.some(([x, y]) => x < 32 || y < 32 || x > frame.width - 32 || y > frame.height - 32)) continue;
    const [[x, y], [u, v]] = points;
    phase3Rule(linework, x, y, u, v, ink, { 'stroke-width': 2, 'stroke-dasharray': '13 8 2 8' });
    for (const [x, y] of points) {
      const tip = [x + dx * 18, y + dy * 18], label = [x + dx * 34, y + dy * 34];
      studyMark(linework, 'polygon', { points: [[x - dy * 5, y + dx * 5], tip, [x + dy * 5, y - dx * 5]]
        .map(pair => pair.join(',')).join(' '), fill: ink });
      phase3Text(linework, label[0], label[1] + 5, name, 18,
        { fill: ink, 'font-weight': 700, 'text-anchor': 'middle', stroke: '#fff', 'paint-order': 'stroke', 'stroke-width': 4 });
    }
  }
}

// Numbered leaders tie each key to a model-space position in the cut or assembly.
function phase3DrawingKeys(graphic, frame, keys) {
  const { basis, scale, originX, originY, width, height } = frame, ink = '#314d46',
    group = studyMark(graphic, 'g', { 'data-drawing-keys': '' }),
    usable = keys.map(([label, point]) => ({
      label, x: originX + dot(point, basis.right) * scale, y: originY - dot(point, basis.up) * scale
    })).filter(({ x, y }) => x > 12 && x < width - 12 && y > 12 && y < height - 50);
  if (!usable.length) return;
  const band = height - 45;
  studyMark(group, 'rect', { x: 8, y: band, rx: 4, width: width - 16, height: 40, fill: '#f5f7f2', stroke: '#d5ded5' });
  usable.forEach(({ label, x, y }, i) => {
    const number = i + 1, u = Math.max(18, Math.min(width - 18, x + (i % 2 ? -32 : 33))),
      v = Math.max(18, Math.min(band - 14, y - 28 - i % 3 * 7));
    phase3Rule(group, x, y, u, v, 'white', { 'stroke-width': 4 });
    phase3Rule(group, x, y, u, v, ink, { 'stroke-width': 1.3 });
    studyMark(group, 'circle', { cx: u, cy: v, r: 11, fill: ink, stroke: 'white', 'stroke-width': 1.3 });
    phase3Text(group, u, v + 4.7, String(number), 14, { 'text-anchor': 'middle', fill: 'white', 'font-weight': 700 });
    const entryX = 24 + (width - 40) / usable.length * i;
    phase3Text(group, entryX, band + 25, number + '  ' + label, 15, { fill: ink, 'font-weight': 650 });
  });
}

// All scaled projections use the same metric sheet frame. The lighter preview raster affects colour only.
function phase3Projection(code, title, note, geometry, renderPens, { az, el = 0, planes = [],
  denominator, color = false, perspective = false, north = false, focus, rect = PHASE3_FRAME, page, sectionLines, keys,
  exactFit = false, groundFill, waterFill, mastHatch, detailSettings } = {}) {
  page ??= phase3Sheet(code, title, note);
  const pixelsPerMillimetre = 1.5, width = Math.round(rect.width * pixelsPerMillimetre),
    height = Math.round(rect.height * pixelsPerMillimetre), camera = { az, el }, placement = { x: 0, y: 0 },
    pens = drawingPens({ widths: [0.18, 0.29, 0.47], colors: ['#6d8178', '#43594f', '#233d34'] }),
    back = perspective === true && orbitBasis(camera).back,
    lens = perspective === true ? { millimetres: 29,
      cutDepth: geometry.points.reduce((front, point) => Math.max(front, dot(point, back)), 0) }
      : perspective || null;
  const frame = renderDrawing(geometry, camera, planes, PHASE3_PAPER, denominator ?? 'auto', false, placement, color, pens,
    { region: { width, height }, pixelsPerMillimetre, focus, sectionLens: lens, cutFill: planes.length > 0 && !perspective,
      groundFill, waterFill, mastHatch, detailSettings, scales: exactFit ? [] : DRAWING_SCALES });
  const graphic = studySVG(width, height, title);
  phase3Inset(page, graphic, rect);
  const ink = studyMark(graphic, 'g', {});
  renderPens(ink, frame);
  if (sectionLines) phase3SectionLines(graphic, frame, sectionLines);
  if (keys) phase3DrawingKeys(graphic, frame, keys);
  if (denominator) phase3ScaleBar(page, denominator, denominator === 25 ? 2 : 10,
    rect.x + 7, keys?.length ? rect.y + 24 : rect.y + rect.height - 16);
  if (frame.cropped && denominator)
    phase3Text(page, rect.x + rect.width - 7, rect.y + rect.height - 12, 'Extent clipped at the stated scale', 9, { 'text-anchor': 'end' });
  if (north) phase3NorthArrow(page, rect.x + rect.width - 22, rect.y + 44);
  return page;
}

function phase3PhotoSheets(photos) {
  return Object.entries(PHASE3_EVIDENCE).flatMap(([key, [code, title]]) => {
    const files = photos[key] ?? [], pages = [];
    for (let i = 0; i < files.length; i += 4) {
      const page = phase3Sheet(code + ' / PHOTOS', title,
        'Project photographs supplied for this packet · identify the model or design stage in each filename.');
      files.slice(i, i + 4).forEach(({ url, name }, cell) => {
        const x = 55 + 553 * (cell % 2), y = 108 + 337 * Math.floor(cell / 2);
        studyMark(page, 'image', { href: url, x, y, width: 525, height: 298 });
        phase3Text(page, x, y + 318, name.length > 76 ? name.slice(0, 73) + '…' : name, 11);
      });
      pages.push(page);
    }
    return pages;
  });
}

// Carry the authored presentation into the packet and fit it independently of the app's slide navigation.
async function phase3PresentationSheet(slide, index, total, images) {
  const copy = slide.cloneNode(true);
  for (const line of copy.querySelectorAll('h2 br')) line.replaceWith(' ');
  const heading = copy.querySelector('h2'), title = heading.textContent.trim();
  const sheet = phase3Sheet('3C / SLIDES ' + (index + 1), title,
    'Design Rationale · Digital presentation · Slide ' + (index + 1) + ' of ' + total);
  heading.remove();
  copy.removeAttribute('id');
  copy.classList.remove('dr-slide');
  for (const control of copy.querySelectorAll('button')) control.remove();
  namespaceDrawingIds(copy, 'phase3-slide-' + (index + 1) + '-');
  updateProjectFigures(copy, images);
  await Promise.all([...copy.querySelectorAll('img')].map(async image => {
    image.loading = 'eager';
    await image.decode();
  }));
  const body = document.createElement('div');
  body.className = 'rationale phase3-slide-body';
  body.style.width = '1112px';
  body.append(copy);
  const measurement = document.createElement('div');
  measurement.className = 'phase3-slide-measurement';
  measurement.append(body);
  document.body.append(measurement);
  const height = Math.max(420, body.scrollHeight + 16);
  measurement.remove();
  const figure = studySVG(1112, height, title);
  figure.setAttribute('preserveAspectRatio', 'xMidYMin meet');
  phase3Inset(sheet, figure);
  studyMark(figure, 'foreignObject', { width: 1112, height }).append(body);
  return sheet;
}

async function buildPhase3DrawingSet(model, site, assignments, photos, renderPens, current, onSheet, drawingStyle = {}) {
  const sheets = [], design = site.model, images = projectImageSet(model, assignments, site);
  // The parcel scenes use dense terrain and landscape meshes. Keep their stills before
  // building the section and elevation geometry for the packet.
  if (site.hasTerrain) {
    for (const kind of ['urban','site','boarding','summer','winter']) {
      await new Promise(resolve => setTimeout(resolve,0));
      if (!current()) break;
      images.get(kind);
    }
    images.releaseScene();
    if (!current()) return [];
  }
  const bearing = site.bearing * Math.PI / 180,
    view = { ...state, floors: design.layers.length, inspect: 0, grid: false, xray: false, showRooms: true,
      programEditing: false, supports: true, showFacade: true, showModules: true, showRoofDeck: true, roof: true, craneStage: 'parked' },
    preview = { assignments, view, craneSettings: view, programColors: false, finishJoints: false, planSymbols: true, drawingDetail: true },
    layers = { ...Object.fromEntries(Object.keys(BUILD_LAYERS).map(key => [key, true])),
      dockStructure: buildViewLayers().dockStructure, slabThickness: design.slabThickness },
    massing = buildMesh(design, false, view, preview),
    architecture = ({ layer }) => !/^(Reference|Site_(?!(?:Canal_Lookout|Firehall)_))/.test(layer),
    building = ({ layer }) => architecture({ layer }) && !/Plaza|^Crane_(Ground|Runway|Boarding)/.test(layer),
    geometry = drawingGeometry(drawFittedFirehall(massing, design, site.plan, { local: true }), design, { include: architecture }),
    project = (code, title, note, settings, source = geometry) =>
      phase3Projection(code, title, note, source, renderPens, { ...drawingStyle, ...settings }),
    archive = (...args) => () => phase3ArchiveSheet(...args),
    section = (viewAngle, offset = 0) => [{ normal: [Math.cos(viewAngle), 0, Math.sin(viewAngle)], offset }],
    planCamera = -Math.PI / 2 - bearing, axo = -Math.PI / 4 - bearing;
  let materials, groundedSections;
  function sectionGeometry() {
    if (!site.plan || (drawingStyle.groundFill === 'none' && drawingStyle.waterFill === 'none')) return geometry;
    return groundedSections ??= drawingGeometry(siteWorkspace.composeDesign(buildMesh(design, false, view, preview),
      model, { canalGraffiti: false, canalWallDetail: false }), design, {
      include: ({ layer }) => architecture({ layer }) || /^Site_(?:Foundation|Transfer)/.test(layer)
    });
  }
  function materialGeometry() {
    // Show the fabric of the core and docks independent of the full height of the ride mast.
    return materials ??= drawingGeometry(drawFittedFirehall(buildAssemblyMesh(design, { ...layers, swings: false, crane: false }, 0, preview),
      design, site.plan, { local: true }),
      design, { include: building });
  }
  function interior(code, title, note, az, eyeLevel, reach) {
    // Place the eye inside the ring and look across the atrium from a human-height landing.
    const { right } = orbitBasis({ az, el: 0 }), focalDistance = 7, front = design.r * reach - focalDistance,
      focus = [-8.5, 8.5].map(x => [right[0] * x, eyeLevel + x * 0.55, right[2] * x]);
    return project(code, title, note, { az, planes: section(az, front), color: true,
      perspective: { cutDepth: front, eyeLevel, focalDistance }, focus });
  }
  const material = key => {
    const { structure, facade } = materialValues(assignments, key);
    return [STRUCTURAL_SYSTEMS[structure].name, EXTERIOR_FINISHES[facade].name].join(' and ');
  };
  const archiveReference = 'Earlier project study retained from the design package.';
  const jobs = [
    () => phase3Index(model, site, photos),
    archive('1A1', 'Conceptual collage', 'The earliest visual argument for a district that supports care, pleasure, refuge and exchange.', 7),
    () => {
      const page = phase3Sheet('1A2', '3D study artefact · Permanent ring and removable bay',
        'Current model reference for the study artefact. Photographs of the physical piece appear in the appendix when supplied.');
      const detail = images.get('module-frame');
      studyMark(page, 'image', { href: detail.url, x: 42, y: 134, width: 772, height: 554 });
      phase3Text(page, 848, 244, 'Model parts', 20, { 'font-weight': 700 });
      phase3Lines(page, 848, 277, [
        '1  Permanent ring and floor plate',
        '2  Dock frame and fixed threshold',
        '3  Removable cassette',
        '',
        'The frame stays in place as',
        'a room leaves or returns.',
        'The open bay can take another',
        'cassette or stay in public use.'
      ], 13, 24);
      return page;
    },
    archive('1B1 / 01', 'Urban site analysis · History and geology', archiveReference, 9),
    archive('1B1 / 02', 'Urban site analysis · Water and soil risks', archiveReference, 10),
    () => phase3SitePlan(design, site, 'sheet', drawingStyle.waterHatch),
    () => phase3Programme(design),
    () => phase3ProgrammeInteriors(design, assignments),
    () => phase3Axonometric('2B2', 'Programme · Exploded axonometric', 'Programme colours stay consistent across floors and docked modules.',
      design, 'program', PROGRAMME_LEGEND),
    archive('2C1', 'Physical massing model · 1:500', 'Photographs from the earlier massing study. The updated model can be documented in the photo appendix.', 30)
  ];
  const lobbyCut = design.lobby.angle + Math.PI / 2,
    sections = [{ name: 'A', az: lobbyCut, span: design.R + MODULE.depth + 5 },
      { name: 'B', az: lobbyCut + Math.PI / 2, span: design.R + MODULE.depth + 5 }];
  const floors = [...new Set([0, Math.floor(design.layers.length / 2)])];
  for (const floor of floors) jobs.push(() => {
    const level = buildStorey(design, floor), bay = floor === 0 && site.plan?.boatBay;
    let keys;
    if (bay) {
      const [x, z] = bay.at((bay.serviceBack + bay.quayBack) / 2), [px, pz] = site.plan.position,
        cos = Math.cos(bearing), sin = Math.sin(bearing);
      keys = [['Marine firehall', [(x - px) * cos + (z - pz) * sin, level.base, (z - pz) * cos - (x - px) * sin]]];
    }
    return project('2D1 / ' + (floor === 0 ? '01' : '02'), studyFloorName(floor, design) + ' · Building plan',
      floor === 0 ? 'The arrows locate sections AA and BB. The heavy line marks the cut 1.2 m above the floor.' +
        (site.plan?.boatBay ? ' The Firehall quay also has its own sheet.' : '')
        : 'Plan cut 1.2 m above the finished floor. The heavy line marks cut construction.',
      { az: planCamera, el: Math.PI / 2, denominator: 200, north: true, color: true, sectionLines: floor === 0 ? sections : null, keys,
        planes: [{ normal: [0, 1, 0], offset: level.base + 1.2 },
          { normal: [0, 1, 0], offset: level.underside - 0.03, flip: true }] }, materialGeometry());
  });
  if (site.plan?.boatBay) jobs.push(() => {
    const cut = siteWorkspace.subgradeStudy(model), bay = site.plan.boatBay,
      scene = drawingGeometry(siteSubgradeCut(cut, cut.initial), design, {
        include: ({ layer }) => !/Ripples|Concrete_Details/.test(layer)
      }),
      point = ([x, z]) => [x, site.plan.floor + cut.initial, z],
      crew = bay.connection.outline.reduce(([x,z], [u,v], _, all) => [x + u/all.length, z + v/all.length], [0,0]);
    return project('2D1 / FH', 'Marine firehall · Below-grade quay plan',
      `Cut ${siteSubgradeHeightLabel(cut.initial)} relative to the ground floor. The launch opens to the fitted canal.`,
      { ...SITE_SUBGRADE_CAMERA, denominator: 100, north: true, color: true, keys: [
        ['Rescue boat berths', point(bay.at((bay.rim + bay.back) / 2))],
        [cut.initial < 0 ? 'Crew hallway above' : 'Crew hallway', point(crew)],
        [siteFirehallQuayAccess(bay) ? 'Quay and stairs' : 'Service quay', point(bay.at((bay.quayBack + bay.back) / 2))],
        ['Canal launch', point(bay.at(bay.end))]
      ] }, scene);
  });
  const onAxis = (a, r, y) => [r * Math.cos(a), y, r * Math.sin(a)],
    atriumFloor = design.roofPlan.y,
    atriumCanopy = design.feature.ride.roofPitch?.canopyRidgeY ?? atriumFloor;
  jobs.push(
    () => project('2D2 / AA', 'Section AA · Opposed lobby entries',
      'Follow cut A–A on the ground plan. The heavy cut passes through the two public thresholds.',
      { az: lobbyCut, planes: section(lobbyCut), denominator: 200, focus: geometry.points, keys: [
        ['Lobby threshold', onAxis(design.lobby.angle, design.R - 2.5, 1.1)],
        ['Glazed canopy', onAxis(design.lobby.angle, design.r * 0.54, atriumCanopy - 2.3)],
        ['Swing mast', [0, atriumCanopy + 24, 0]],
        ['Opposite threshold', onAxis(design.lobby.angle, -design.R + 2.5, 1.1)]
      ] }, sectionGeometry()),
    () => project('2D2 / BB', 'Section BB · Ring and cassette bays',
      'Follow cut B–B on the ground plan. It crosses the permanent ring perpendicular to the lobby axis.',
      { az: lobbyCut + Math.PI / 2, planes: section(lobbyCut + Math.PI / 2), denominator: 200, focus: geometry.points, keys: [
        ['Permanent floor plates', onAxis(lobbyCut, (design.R + design.r) / 2, atriumFloor * 0.46)],
        ['Public roof deck', onAxis(lobbyCut, -(design.R + design.r) / 2, atriumFloor)],
        ['Central atrium', [0, atriumFloor * 0.43, 0]]
      ] }, sectionGeometry()),
    async () => {
      const { url, note, source } = images.get('urban'), page = phase3Sheet('3A1 / URBAN', 'Urban materials · 1:1000 axonometric', note);
      await phase3Image(url);
      studyMark(page, 'image', { ...PHASE3_FRAME, href: url, 'data-project-source': source });
      phase3ScaleBar(page, 1000, 100);
      return page;
    },
    archive('3A1 / EARTH', 'Earth balance · Cleaning, banking and phasing', 'Earlier scenario quantities and construction timeline. Soil volumes remain study assumptions.', 19),
    () => {
      const page = project('3A1 / BUILDING', 'Building materials · Assembly axonometric',
        'Current core frame and finish palette · ' + material('core'),
        { az: axo, el: 0.56, denominator: 200, color: true }, materialGeometry());
      phase3Lines(page, 708, 751, ['The core and dock frames stay in place as uses change.',
        'Modules can be fitted off site, floated to the berth and lifted into place by the gantry.',
        'Maintenance and reuse depend on access to the chassis, services and bolted dock interfaces.'], 9, 17);
      return page;
    },
    () => {
      const slot = design.slots.find(({ p, blocked }) => !blocked && p !== EMPTY) ??
        design.slots.find(({ blocked }) => !blocked);
      if (!slot) return phase3Sheet('3A1 / TECTONIC', 'Dock connection · Sectional axonometric',
        'The current layout has no available docking bay for this cut.');
      const { angle, f } = slot, along = [Math.cos(angle), 0, Math.sin(angle)],
        across = [-along[2], 0, along[0]], vertical = [0, 1, 0], { base } = buildStorey(design, f),
        planes = [{ normal: along, offset: design.R - 5.5, flip: true }, { normal: along, offset: design.R + 8.5 },
          { normal: across, offset: -2.9, flip: true }, { normal: across, offset: 0.65 },
          { normal: vertical, offset: base - 1.35, flip: true }, { normal: vertical, offset: base + 4.15 }];
      return project('3A1 / TECTONIC', 'Dock connection · Sectional axonometric',
        'A short cut through the permanent ring, dock and removable cassette. Connection geometry is schematic.',
        { az: angle + 1.02, el: 0.52, planes, denominator: 25, color: true, keys: [
          ['Core structure', onAxis(angle, design.R - 2.8, base + 1.15)],
          ['Threshold', onAxis(angle, design.R + 0.24, base + 0.38)],
          [slot.p === EMPTY && slot.use === 'empty' ? 'Vacant dock' : 'Docked cassette', onAxis(angle, design.R + 5.7, base + 1.30)]
        ] }, materialGeometry());
    },
    () => project('3A1 / MODELS', 'Material study models · 1:200 assembly reference',
      'Use the current ring, frame, and material divisions as the reference for the physical studies recorded in the photo appendix.',
      { az: axo + Math.PI / 2, el: 0.58, denominator: 200, color: true }, materialGeometry()),
    () => {
      const frameLayers = { ...layers, walls: false, facade: false, modules: false, moduleRoofs: false,
        moduleInteriors: false, slide: false, roofRetail: false };
      const frameMesh = buildAssemblyMesh(design, frameLayers, 0, preview);
      const structure = drawingGeometry(site.plan ? siteWorkspace.composeDesign(frameMesh, model, { includeTerrain: false }) : frameMesh, design,
        { include: ({ layer }) => /^(Assembly_|Crane_|Swing_(Tower|Crown|Boarding)|Site_(?:Foundation_|Transfer_Girders|Core_Transfer_Crossheads|Mast_))/.test(layer) });
      const page = phase3Sheet('3A2', 'Structure · Gravity paths and support grid',
        'The axonometric shows the frame. The section and plan locate the bearings and transfers.');
      project('3A2', 'Structural axonometric', '', { az: axo, el: 0.55, color: true, page,
        rect: { x: 43, y: 104, width: 690, height: 692 } }, structure);
      const plan = design.sitePlan, cut = plan && (siteStructuralCut(plan, frameLayers.dockStructure, true) ??
        siteStructuralCut(plan, frameLayers.dockStructure)), sectionRect = { x: 743, y: 137, width: 401, height: 258 };
      if (cut) {
        const a = cut.angle - plan.angle, along = [Math.cos(a), 0, Math.sin(a)], normal = [-along[2], 0, along[0]],
          focus = [cut.from,cut.to].flatMap(station => [plan.floor - plan.foundation - 10, cut.crown - plan.foundation]
            .map(height => [along[0]*station,height,along[2]*station]));
        phase3Text(page, 750, 129, 'A–A  Fitted radial column section', 11, { 'font-weight': 700 });
        project('3A2', 'Fitted radial column section', '', { az: a + Math.PI / 2, color: true, page, rect: sectionRect, focus,
          planes: [{ normal, offset: 0 }, { normal, offset: -3.8, flip: true },
            { normal: along, offset: cut.from, flip: true }, { normal: along, offset: cut.to }]
        }, structure);
      } else phase3Inset(page, structuralStudyFigure(design, frameLayers, true), sectionRect);
      phase3Inset(page, plan ? structuralFoundationFigure(design, cut) : structuralStudyFigure(design, frameLayers, false),
        { x: 743, y: 416, width: 401, height: 258 });
      phase3Lines(page, 750, 700, ['Ring beams carry the floor and dock reactions into the column stacks.',
        plan ? 'Canal transfers carry the interrupted stacks to the dry-bank piles.' : 'Lobby transfers carry the roof runway across the entrances.',
        'The load paths and supports are shown schematically.'], 9, 17);
      return page;
    },
    () => phase3Axonometric('3A3', 'Circulation · Exploded axonometric',
      'Amber lobbies and plum bridge-end stairs connect the public route.' +
      (site.plan?.boatBay ? ' Rust marks the crew hallway and lower quay.' : ' Docked modules appear in pale outline.'),
      design, 'circulation', circulationStudyLegend(design)),
    () => project('3B1', 'Building model · 1:200 assembly reference',
      'Current core, docks and skin as a reference for the physical model recorded in the photo appendix.',
      { az: axo + Math.PI, el: 0.55, denominator: 200, color: true }, materialGeometry()),
    () => {
      const page = project('3B2 / EX 01', 'Exterior perspective · District arrival',
        'The civic ring, docked rooms and gantry alongside the current Parcel 4 placement.',
        { az: axo, el: 0.16, color: true, perspective: true, rect: { x: 38, y: 99, width: 746, height: 704 } });
      const { url } = images.get('walk-plan');
      studyMark(page, 'image', { x: 806, y: 462, width: 342, height: 247, href: url });
      phase3Text(page, 806, 727, 'Approach plan · Related drawing 2A', 12);
      phase3Text(page, 806, 742, site.plan?.publicCutThrough ? 'The brown line follows the fitted route through the atrium.'
        : 'The pale routes show the mapped district paths.', 10);
      return page;
    },
    () => project('3B2 / EX 02', 'Exterior perspective · Roof and mast',
      'Current model study looking into the public roof and glazed atrium.', { az: axo + Math.PI * 0.86, el: 0.37, color: true, perspective: true }),
    () => interior('3B2 / INT 01', 'Interior section perspective · Atrium from the lobby',
      'The public atrium, higher crossings and central swing mast viewed from the lobby side. Exposed services on adjoining Infinite Rinse walls show how recovered heat could temper the atrium.', design.lobby.angle, 1.65, 0.94),
    () => interior('3B2 / INT 02', 'Interior section perspective · Upper gallery',
      'The upper circulation and inhabited edge looking back across the central atrium.', design.lobby.angle + Math.PI * 0.78,
      buildStorey(design, Math.min(1, design.layers.length - 1)).base + 1.65, 0.82)
  );
  ['North', 'East', 'South', 'West'].forEach((name, i) => jobs.push(() =>
    project('3B3 / 0' + (i + 1), name + ' elevation', 'Current building envelopes and the permanent ring and mast structure.',
      { az: Math.PI / 2 + i * Math.PI / 2 - bearing, denominator: 200 })));
  jobs.push(() => {
    const page = phase3Sheet('3C / PANEL', 'A place for care, play and change',
      'Poly Nation · West Village, Calgary · Phase 3 review panel');
    const image = images.get('site');
    studyMark(page, 'image', { x: 38, y: 106, width: 738, height: 653, href: image.url, 'data-project-source': image.source });
    phase3Text(page, 38, 789, image.note, 9);
    phase3Text(page, 790, 156, 'A permanent civic ring', 18, { 'font-weight': 700 });
    phase3Lines(page, 790, 187, ['Five programmes share an atrium, bridges and a public roof.',
      site.plan?.publicCutThrough ? 'The district path threads the building between its two lobbies.' : 'Two lobbies connect the civic ring to the district.',
      'The atrium is semi-conditioned. Enclosed rooms have their own comfort settings.'], 9.7, 18);
    phase3Text(page, 790, 280, 'A building that can change hands', 18, { 'font-weight': 700 });
    phase3Lines(page, 790, 311, ['Modules arrive and leave by canal. The gantry transfers them to open docks.',
      'The fixed structure carries public routes and supports replaceable rooms.',
      'Between transfers, the gantry can serve as a public ride.'], 9.7, 18);
    phase3Text(page, 790, 405, 'A public landscape through the year', 18, { 'font-weight': 700 });
    phase3Lines(page, 790, 436, ['Canal walks, planted plazas and play make room for neighbours and visitors.',
      'Winter changes the water, roofs, planting and sheltered outdoor rooms.',
      'Pollination studies explore where people and other species might meet.'], 9.7, 18);
    studyMark(page, 'image', { x: 790, y: 495, width: 360, height: 283, href: images.get('walk-plan').url });
    phase3Text(page, 790, 792, 'District paths and the building approaches', 11);
    return page;
  });
  const slides = [...$('designRationale').querySelectorAll('.dr-hero, article.dr-section:not(#drEvolution)')];
  slides.forEach((slide, i) => jobs.push(() => phase3PresentationSheet(slide, i, slides.length, images)));
  for (let i = 1; i <= 3; i++)
    jobs.push(archive('3C / REFLECTION', 'Phase 3 self-reflection', 'The project reflection and proposed design revisions.', i, 'reflection'));

  for (const job of jobs) {
    // Yield between sheets so leaving Drawings cancels the rest of the packet.
    await new Promise(resolve => setTimeout(resolve, 0));
    if (!current()) return [];
    const page = await job();
    if (!current()) return [];
    sheets.push(page);
    onSheet(sheets.length, jobs.length);
  }
  sheets.push(...phase3PhotoSheets(photos));
  sheets.forEach((page, i) => phase3Text(page, 1150, 825, (i + 1) + ' / ' + sheets.length, 9,
    { 'text-anchor': 'end', fill: PHASE3_MUTED }));
  return sheets;
}
