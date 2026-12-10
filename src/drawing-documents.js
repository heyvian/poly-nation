'use strict';

const DRAWING_DOCUMENTS = ['programme', 'circulation', 'lobbies', 'module-plans', 'structure', 'cranes', 'site-sections', 'site-subgrade', 'phase3'];
const PROGRAMME_DRAWING_PAPER = { width: 17, height: 11 };
const SITE_SECTION_PAPER = { width: 17, height: 11 };
const LOBBY_DRAWING_SCALES = [25, 50, 75, 100, 125, 150, 200, 250, 500];
const CRANE_DRAWING_PAPER = { width: 17, height: 11 };
const CRANE_STUDY_GUIDE = {
  elevated: 'The outboard tower rolls on twin steel ring girders. Spaced piers leave crossings below the runway.',
  moat: 'The tower rolls over a continuous moat. At each lobby, a 10 m clear drawbridge lifts for gantry travel.',
  cantilever: 'The outer roof rail takes compression. Captured rollers engage the inner rail against uplift.'
};
const CRANE_STUDY_STAGES = [
  ['pickup', 'Ground pickup', 'Four independent lift heads pin into the cassette chassis.'],
  ['hoist', 'Hoist outside the stack', 'The 5.9 m cable spread clears the sides of the 4.5 m cassette.'],
  ['transfer', 'Engage the permanent guides', 'The trolley feeds the nose onto fixed rollers while all four lines carry the load.'],
  ['insert', 'Feed the cassette into the dock', 'The dock rollers take the nose while the outboard lines support the tail.']
];
const CIRCULATION_COLOURS = {
  corridor: '#aac9bb',
  lobby: '#e5b363',
  lift: '#948eac',
  bridge: '#438f92',
  stair: '#784361',
  firehall: '#aa6656',
  module: '#eef0eb'
};
const STUDY_INK = '#3c564d';
const CIRCULATION_LEGEND = [
  ['Ring corridors and links', CIRCULATION_COLOURS.corridor],
  ['Primary and shared lobbies', CIRCULATION_COLOURS.lobby],
  ['Lifts', CIRCULATION_COLOURS.lift],
  ['Atrium bridges', CIRCULATION_COLOURS.bridge],
  ['Bridge-end stairs', CIRCULATION_COLOURS.stair],
  ['Modules', CIRCULATION_COLOURS.module]
];

const PROGRAMME_LEGEND = [
  ...PROGRAMS.map(({name,color}) => [name,color]),
  ['Retail', '#ad91c7'], ['Public lobbies', CIRCULATION_COLOURS.lobby]
];

function circulationStudyLegend(model) {
  return model.sitePlan?.boatBay ? [...CIRCULATION_LEGEND, ['Firehall crew route and quay', CIRCULATION_COLOURS.firehall]] : CIRCULATION_LEGEND;
}

function firehallScheduleNote(model) {
  const hall = model.sitePlan?.boatBay ?? model.marineHall;
  if (!hall) return '';
  const drop = hall.serviceFloor - hall.deck,
    location = hall.southBank ? 'south bank of the primary canal' : hall.primaryCanal ? 'primary canal' : 'fitted canal branch';
  return `Marine firehall · ${fmt(hall.area)} m² included in permanent programme · ${hall.capacity} rescue-boat berths · ${location}. ` +
    `The crew hallway leads from the ground-floor ring to the marine workshop${drop > 1.5 ? `, with a stair and service lift to the quay ${drop.toFixed(1)} m below` : ' and the service quay'}.` +
    (hall.roofModules?.length ? ` The workshop stair reaches ${hall.roofModules.map(pod=>pod.programme.toLowerCase()).join(' and ')} on the roof, adding ${fmt(hall.roofModuleArea)} m².` : '');
}

// Compare the studio brief with the occupied floor area without counting the same module twice.
function programmeStudyRows(model) {
  return PROGRAMS.map(({ name, color, goal }, id) => ({
    name, color, goal, permanent: model.core[id],
    modules: model.slots.filter(slot => !slot.blocked && slot.p === id).length * MODULE.area,
    marine: id === FIREHALL ? (model.sitePlan?.boatBay ?? model.marineHall)?.area : null
  }));
}

function programmeAreaFigure(model) {
  const rows = programmeStudyRows(model), width = 870, height = 365,
    figure = studySVG(width, height, 'Studio area targets and allocated programme area'),
    x = 200, max = Math.ceil(Math.max(...rows.map(r => Math.max(r.goal, r.permanent + r.modules))) / 2000) * 2000,
    at = metres => x + metres * 580 / max;
  figure.setAttribute('font-family', 'system-ui, sans-serif');
  studyFigureKey(figure, [['Permanent rooms', '#566c62'], ['Removable modules', '#abbab2']], { x: 28, y: 33, width: 585 });
  studyMark(figure, 'line', { x1: 421, x2: 421, y1: 19, y2: 33, stroke: '#374c42', 'stroke-width': 2 });
  studyMark(figure, 'text', { x: 432, y: 32, fill: STUDY_INK, 'font-size': 13 }, 'Studio brief target');
  for (let value = 0; value <= max; value += max / 4) {
    const u = at(value);
    studyMark(figure, 'line', { x1: u, x2: u, y1: 59, y2: 329, stroke: '#d6ded5' });
    studyMark(figure, 'text', { x: u, y: 350, fill: STUDY_INK, 'font-size': 12, 'text-anchor': 'middle' }, fmt(value) + ' m²');
  }
  rows.forEach(({ name, color, goal, permanent, modules, marine }, i) => {
    const y = 83 + i * 53;
    studyMark(figure, 'text', { x: 28, y, fill: STUDY_INK, 'font-size': 17, 'font-weight': 650 }, name);
    studyMark(figure, 'rect', { x, y: y - 14, width: at(permanent) - x, height: 16, fill: color });
    studyMark(figure, 'rect', { x: at(permanent), y: y - 14, width: at(modules) - x, height: 16, fill: color, opacity: 0.46 });
    studyMark(figure, 'line', { x1: at(goal), x2: at(goal), y1: y - 18, y2: y + 6,
      stroke: '#374c42', 'stroke-width': 2.2, 'stroke-dasharray': '4 2' });
    studyMark(figure, 'text', { x, y: y + 19, fill: STUDY_INK, 'font-size': 15 },
      fmt(permanent) + ' m² permanent' + (marine ? ' incl. canal hall' : '') + ' + ' + fmt(modules) + ' m² modular · ' + fmt(goal) + ' m² target');
  });
  return figure;
}

function studyFigureKey(svg, entries, { x = 44, y = 528, width = 690, columns = 3 } = {}) {
  for (const [i, [name, color]] of entries.entries()) {
    const u = x + i % columns * width / columns, v = y + Math.floor(i / columns) * 22;
    studyMark(svg, 'rect', { x: u, y: v - 11, width: 12, height: 11, fill: color, stroke: '#829185', 'stroke-width': 0.4 });
    studyMark(svg, 'text', { x: u + 18, y: v - 1, fill: STUDY_INK, 'font-size': 13 }, name);
  }
}

function craneStudyUpperBay(model, bay) {
  return model.slots.some((slot) => slot.f === bay.f + 1 && slot.j === bay.j &&
    !slot.blocked && (slot.p !== EMPTY || slot.use === 'retail'));
}

// Try to use the same clear docking bay when comparing different runway arrangements.
function craneStudyModels(model, support, view) {
  const options = (support === 'all' ? Object.keys(CRANE_RUNWAYS) : [support]).flatMap((runway) => {
    const crane = planModuleCrane(model, runway);
    if (!crane) return [];
    const { R, lobby, slots, feature } = model;
    return [{ ...model, crane, plaza: designPlaza(R, lobby, slots, feature.climbing, crane, view.seed) }];
  });
  const bearing = (view.craneBearing ?? 316) * Math.PI / 180,
    floor = clamp((view.craneFloor ?? 2) - 1, 0, model.layers.length - 1),
    clear = (slot) => options.every((option) => craneDockClear(model, option.crane, slot)),
    selected = model.slots.filter((slot) => slot.f === floor && clear(slot))
      .sort((a, b) => angDist(a.angle, bearing) - angDist(b.angle, bearing)),
    common = selected.find((slot) => craneStudyUpperBay(model, slot)) ?? selected[0];
  return options.map((option) => {
    const settings = {
      ...view,
      craneFloor: floor + 1,
      craneBearing: common ? common.angle * 180 / Math.PI : view.craneBearing,
      craneStage: 'hoist'
    };
    const pose = moduleCranePose(option, option.crane, settings);
    return { model: option, settings, heading: pose.angle, bay: pose.slot };
  });
}

function craneStudyGeometry(model, view, detail, assignments = {}) {
  const mesh = detail
    ? buildAssemblyMesh(model, {
      slabs: true, facade: true, docks: true, modules: true, crane: true,
      moduleInteriors: false, dockStructure: buildViewLayers().dockStructure
    }, 0, { assignments, view, craneSettings: view })
    : buildMesh(model, false, {
      ...view, floors: model.layers.length, inspect: 0, grid: false, xray: false, programEditing: false,
      showRooms: false, showFacade: true, showModules: true, showRoofDeck: true, roof: true, supports: false
    });
  return drawingGeometry(mesh, model, {
    include: ({ layer }) => /^Crane_/.test(layer) || (detail
      ? /^(Assembly_(Floor_|Roof_Deck|Exterior_Walls|Module_(Chassis|Skin|Roof|Entry|Dock_Collar)|Dock_)|Dock_Closure_)/.test(layer)
      : /^(Core_(Foundation|L\d+_Slab)|Facade_|Modules_L|Roof_(Public_Deck|Lift_|Commercial_Retail)|Atrium_(Glass|Roof_Ridge)|Swing_Tower|Public_Plaza_(Paving|Promenade)|(?:Entrance|Opposite_Lobby)_Plaza_(?:Elevated_Walk|(?:Inner|Outer)_Court)|Infinite_Rinse_Water_Slide)/.test(layer)),
    component: craneStudyComponent
  });
}

function craneStudyComponent(layer) {
  if (layer === 'Crane_Demonstration_Module') return 'modules';
  if (layer === 'Crane_Moat_Water') return 'circulation';
  if (/^(?:Site_)?(?:Entrance|Opposite_Lobby)_Plaza_/.test(layer)) return 'circulation';
  if (layer === 'Crane_Caterpillar_Cars') return 'rides';
  if (layer === 'Crane_Hoist_Lines' || layer === 'Crane_Lifting_Jaws') return 'rides';
  if (/^(Crane_|Assembly_Dock_)/.test(layer)) return 'docks';
  return 'core';
}

function craneStudyFocus(angle, inner, outer, bottom, top, halfWidth = 3.5) {
  const { point } = craneFrame(null, angle);
  return [inner, outer].flatMap((r) => [-halfWidth, halfWidth].flatMap((t) => [bottom, top].map((y) => point(r, t, y))));
}

// Use the installed furnishings and a small window of the actual floor plan around them.
function lobbyDrawingGeometry(model, hub, seed, includeContext, includePeople = false) {
  const mesh = meshBuilder(),
    labels = [];
  if (includeContext) {
    const apron = Math.min(model.circulation.width, 2),
      radialMin = Math.max(model.r, hub.r - apron),
      radialMax = Math.min(model.R, hub.R + apron),
      start = hub.start - apron / hub.layout.radius,
      end = hub.end + apron / hub.layout.radius;
    function contextSector(region, color, top, circulation, label = '') {
      const r = Math.max(radialMin, region.r),
        R = Math.min(radialMax, region.R);
      if (R - r < 0.02) return;
      // Normalize neighbouring sectors to the side of the seam used by this lobby.
      const wrap = TAU * Math.round((hub.layout.heading - (region.start + region.end) / 2) / TAU);
      for (const shift of [wrap - TAU, wrap, wrap + TAU]) {
        const a = Math.max(start, region.start + shift),
          z = Math.min(end, region.end + shift);
        if ((z - a) * R < 0.02) continue;
        mesh.sector(r, R, a, z, -0.08, top + 0.08, color);
        drawInteriorFloorPattern(mesh, { r, R, start: a, end: z }, top, color, circulation, {
          ...region,
          start: region.start + shift,
          end: region.end + shift
        });
        if (label && ((z - a) * (R ** 2 - r ** 2)) / 2 >= 2)
          labels.push({ label, point: mesh.ringPoint((r + R) / 2, (a + z) / 2, top) });
      }
    }
    mesh.mark('Circulation_Lobby_Context');
    for (const region of model.circulation.regions) {
      if (region.f !== hub.f || region.kind === 'lobbyDivider') continue;
      const label =
        hub.lobbyId != null &&
        region.lobbyRouteId === hub.lobbyId &&
        region.route === 'outerLanding'
          ? 'Corridor'
          : '';
      contextSector(region, CIRCULATION_FLOOR_FINISH, 0, true, label);
    }
    mesh.mark('Core_Lobby_Context');
    for (const room of model.rooms) {
      if (room.f !== hub.f) continue;
      const neighbour = hub.lobbyId != null && room.sharedLobby?.id === hub.lobbyId,
        program = P[room.id],
        color = rgb(program?.color ?? '#dce2da');
      // Keep the edges of the cutaway shallow so every compass direction sees the furniture.
      contextSector(
        room,
        ROOM_FLOOR_FINISH.map((part, i) => part + (color[i] - part) * (neighbour ? 0.56 : 0.32)),
        0.085,
        false,
        neighbour ? program?.short : ''
      );
    }
  }
  mesh.mark(`Circulation_L${hub.f + 1}_Shared_Lobby`);
  drawSharedLobbyFloor(mesh, hub, 0);
  drawSharedLobby(mesh, hub, 0, seed, true,
    includePeople ? (furniture) => drawLobbyDrawingActivity(mesh, hub, seed, furniture) : undefined);
  return { geometry: drawingGeometry(mesh), labels };
}

// Heights are relative to the floor for the walker and to the seat for seated figures.
// Each pair describes height and distance forward from the hip.
const LOBBY_FIGURE_POSES = {
  walk: {
    hip: [0.82, 0], shoulder: [1.37, 0.045], head: [1.43, 0.06],
    knees: [[0.44, 0.20], [0.41, -0.19]], feet: [[0, 0.29], [0.13, -0.32]],
    elbows: [[1.10, -0.16], [1.11, 0.23]], hands: [[0.91, -0.24], [0.96, 0.31]]
  },
  sit: {
    hip: [0.085, 0], shoulder: [0.60, 0.14], head: [0.66, 0.18],
    knees: [[0.075, 0.39], [0.075, 0.42]], feet: [[-0.49, 0.48], [-0.49, 0.51]],
    elbows: [[0.29, 0.23], [0.35, 0.34]], hands: [[0.16, 0.36], [0.29, 0.61]]
  },
  recline: {
    hip: [0.10, 0], shoulder: [0.18, -0.34], head: [0.19, -0.52],
    knees: [[0.28, 0.28], [0.23, 0.32]], feet: [[0.02, 0.48], [0.04, 0.50]],
    elbows: [[0.14, -0.11], [0.16, -0.13]], hands: [[0.35, -0.02], [0.35, -0.02]]
  }
};

function drawLobbyDrawingFigure(mesh, origin, facing, pose, colours, index) {
  const { hip, shoulder, head, knees, feet, elbows, hands } = LOBBY_FIGURE_POSES[pose],
    [coat, skin, hair] = colours.map(rgb), trousers = rgb('#46545e'), shoes = rgb('#37403e'),
    angle = Math.atan2(facing[2], facing[0]), side = [-facing[2], 0, facing[0]],
    at = (across, [y, forward]) => [
      origin[0] + across * side[0] + forward * facing[0], origin[1] + y,
      origin[2] + across * side[2] + forward * facing[2]
    ],
    appearance = {...visitorAppearance(index,{},pose!=='walk'),cloth:colours[0],skin:colours[1],hair:colours[2]},
    frame = (u,y,v)=>at(v,[y,u]),
    joint = (v,[y,u])=>[u,y,v],
    limb = (a,b,top,tip,color)=>figureLimb(mesh,frame,a,b,top,tip,color);
  if (pose==='walk') {
    lowPolyPerson(mesh,...origin,angle,{...appearance,h:Math.max(1.6,appearance.h),travel:0.19});
    return at;
  }
  if (pose==='recline') limb(joint(0,hip),joint(0,shoulder),.31,.35,coat);
  else figureShell(mesh,frame,[[hip[1],hip[0],0,.22,.29],[(hip[1]+shoulder[1])/2,(hip[0]+shoulder[0])/2,0,.23,.34],
    [shoulder[1],shoulder[0],0,.18,.31]],coat);
  figureHead(mesh,frame,[head[1],head[0]+.105,0],.215,appearance);
  for (const [i, sign] of [-1, 1].entries()) {
    const knee = joint(sign*.10,knees[i]), ankle = joint(sign*.10,[feet[i][0]+.06,feet[i][1]]),
      elbow = joint(sign*.21,elbows[i]), hand=joint(sign*.16,hands[i]);
    limb(joint(sign*.10,hip),knee,.128,.106,trousers);
    limb(knee,ankle,.104,.076,trousers);
    figureVolume(mesh,frame,[ankle[0]+.045,ankle[1]-.019,ankle[2]],[.21,.075,.094],shoes);
    limb(joint(sign*.16,shoulder),elbow,.105,.085,coat);
    limb(elbow,hand,.085,.059,coat);
    figureVolume(mesh,frame,[hand[0]+.038,hand[1],hand[2]],[.10,.065,.059],skin);
  }
  return at;
}

// Stage a visitor passing through and others using the seating to show how the lobby is occupied.
function drawLobbyDrawingActivity(mesh, hub, seed, { shelves, seatTop, canopy }) {
  const { arch, passage, tableRadius, couchInner } = hub.layout, edge = passage / 2,
    point = (along, across, y) => sharedLobbyPoint(hub, along, across, y),
    onArc = (sign, radius, angle, y) => point(radius * Math.cos(angle), sign * (edge + radius * Math.sin(angle)), y),
    heading = unit(sub(point(1, 0, 0), point(0, 0, 0))),
    facingIn = (sign, angle) => unit(sub(onArc(sign, 0, angle, 0), onArc(sign, 1, angle, 0))),
    mark = (name, entourage = true) => mesh.mark(`Circulation_L${hub.f + 1}_Shared_Lobby_Activity`,name,{entourage}),
    gameSide = canopy ? -canopy.sign : 1,
    direction = sharedLobbySeed(hub, seed) & 1 ? 1 : -1;
  mark('Walking through the lobby');
  drawLobbyDrawingFigure(mesh, point(direction * arch * 0.31, 0, 0.031),
    heading.map((part) => part * direction), 'walk', ['#b76a48', '#a46747', '#46342c'],19);

  // The lounge pose uses a continuous sofa and a low cabinet bay, with room behind the head.
  const seats = shelves.flatMap((bays, side) => bays.map((bay, index) => {
    const angle = (bay.start + bay.end) / 2;
    return { nook: bay.nook, type: bay.type, angle, index, sign: side ? 1 : -1,
      depth: Math.min(bay.outer(angle - 0.09), bay.outer(angle), bay.outer(angle + 0.09)) - couchInner };
  }));
  const reader = seats.find((seat) => seat.nook && seat.depth >= 1.14) ??
    seats.find((seat) => seat.type === 'seat' && seat.depth >= 1.14);
  if (reader) {
    const { sign, angle } = reader, facing = facingIn(sign, angle);
    mark('Reclining with a book in the reading nook');
    const at = drawLobbyDrawingFigure(mesh, onArc(sign, couchInner + 0.49, angle, seatTop), facing,
      'recline', ['#9c6879', '#b87f5f', '#574038'],42);
    mesh.quad(at(-0.15, [0.44, -0.16]), at(0, [0.40, -0.20]), at(0, [0.38, -0.01]),
      at(-0.15, [0.42, 0.04]), rgb('#e6ce9f'));
    mesh.quad(at(0, [0.40, -0.20]), at(0.15, [0.44, -0.16]), at(0.15, [0.42, 0.04]),
      at(0, [0.38, -0.01]), rgb('#f1e5ca'));
  }
  function sitter(sign, preferredBay, colours) {
    const index = reader?.sign === sign && reader.index === preferredBay ? preferredBay + 1 : preferredBay,
      angle = (index + 0.5) * Math.PI / 8;
    return drawLobbyDrawingFigure(mesh, onArc(sign, couchInner + 0.35, angle, seatTop), facingIn(sign, angle), 'sit', colours,index+56);
  }
  mark('Playing a board game');
  sitter(gameSide, 2, ['#6c82a2', '#d3a276', '#755545']);
  mark('Playing opposite');
  sitter(gameSide, 5, ['#c09552', '#714e3c', '#42352f']);
  mark('Board and pieces',false);
  const table = 0.766, board = (along, inset, y) => point(along, gameSide * (edge + inset), y),
    boardCentre = tableRadius * 0.65, yaw = Math.atan2(heading[2], heading[0]);
  mesh.box(...board(0, boardCentre, table), 0.42, 0.026, 0.42, yaw, rgb('#69493b'));
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 4; col++)
      mesh.box(...board((col - 1.5) * 0.096, boardCentre + (row - 1.5) * 0.096, table + 0.025),
        0.096, 0.008, 0.096, yaw, rgb((row + col) % 2 ? '#c29358' : '#ebd8a9'));
  for (const [row, col, colour] of [[-1.5, -0.5, '#783c41'], [-0.5, 0.5, '#783c41'], [1.5, 0.5, '#4c745f'], [0.5, -1.5, '#4c745f']])
    mesh.box(...board(col * 0.096, boardCentre + row * 0.096, table + 0.033), 0.049, 0.041, 0.049, yaw, rgb(colour));

  mark('Having coffee');
  const coffee = sitter(-gameSide, 4, ['#9f7951', '#dfb186', '#65493c']),
    cup = coffee(0.15, [0.30, 0.625]);
  mesh.box(...cup, 0.09, 0.105, 0.09, yaw, rgb('#e8ddd0'));
  mesh.box(cup[0], cup[1] + 0.104, cup[2], 0.072, 0.006, 0.072, yaw, rgb('#725342'));
}

function studySVG(width, height, name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', name);
  return svg;
}

function studyMark(svg, type, attributes, text) {
  const element = document.createElementNS(svg.namespaceURI, type);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  svg.append(element);
  return element;
}

// Combined sheets share a document. Keep clipping, hatch patterns and arrowheads local to each copy.
function namespaceDrawingIds(root, prefix) {
  const ids = new Set([...root.querySelectorAll('[id]')].map(node => {
    const old = node.id;
    node.id = prefix + old;
    return old;
  }));
  for (const name of ['clip-path', 'fill', 'stroke', 'marker-start', 'marker-mid', 'marker-end', 'mask', 'filter', 'href']) {
    for (const node of root.querySelectorAll('[' + name + ']')) {
      const value = node.getAttribute(name), match = value.match(/^url\(#([^)]*)\)$/) ?? value.match(/^#(.+)$/);
      if (match && ids.has(match[1])) node.setAttribute(name, value.replace('#' + match[1], '#' + prefix + match[1]));
    }
  }
}

function studyArc(r, R, start = 0, end = TAU, outline = null) {
  const angles = coreBoundaryAngles(outline, start, end);
  const at = (radius, angle) => {
    if (!outline) return [radius * Math.cos(angle), radius * Math.sin(angle)];
    const [x, , z] = outline.point(radius, angle, 0);
    return [x, z];
  };
  const outer = angles.map((angle) => at(R, angle));
  if (r === 0 && end - start >= TAU - 1e-7) return outer;
  return [...outer, ...angles.reverse().map((angle) => at(r, angle))];
}

function studyRectangle(angle, radius, width, depth, offset = 0) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  return [
    [-depth / 2, -width / 2],
    [depth / 2, -width / 2],
    [depth / 2, width / 2],
    [-depth / 2, width / 2]
  ].map(([along, across]) => [
    (radius + along) * cos - (across + offset) * sin,
    (radius + along) * sin + (across + offset) * cos
  ]);
}

function studyFloorName(floor, model) {
  return floor === model.layers.length
    ? 'Roof'
    : floor === 0
      ? 'Ground floor'
      : 'Level ' + (floor + 1);
}

// Build both programme and circulation diagrams from the same floor, rooms and module positions.
const PROGRAMME_CUT_HEIGHT = 1.5;
const PROGRAMME_OPEN_DECK = 0.17;

function studyFloor(model, floor, kind, assignments = materialWorkspace.assignments()) {
  const shapes = [],
    rooms = model.rooms.filter((room) => room.f === floor),
    outline = coreOutline(model),
    coreArc = (r, R, start, end) => studyArc(r, R, start, end, outline),
    roof = floor === model.layers.length,
    programme = kind === 'program';
  function put(points, color, height = 0, code = '', base = false, role = '') {
    shapes.push({ points, color, height, code, base, role });
  }
  for (const [start, end] of openArcs(roof || floor === 0 ? [] : lobbyHoles(model.lobby, floor)))
    put(coreArc(model.r, model.R, start, end), '#e7ede5', 0, '', true);

  if (roof) {
    if (!programme) put(coreArc(model.r + 0.25, model.r + 1.9), CIRCULATION_COLOURS.corridor);
    for (const q of model.roofPlan.pavilions ?? [])
      put(
        coreArc(q.r, q.R, q.start, q.end),
        programme ? '#ad91c7' : '#d7ddd4',
        programme ? PROGRAMME_CUT_HEIGHT : q.upper ? 3.2 : 1.55,
        programme ? 'RT' : ''
      );
    return shapes;
  }

  if (floor === 0 && model.greenhouse) {
    const { ringRadius, width } = model.greenhouse;
    put(studyArc(0, model.r), programme ? '#d2e2ce' : '#e2e9dc', 0, '', true);
    if (programme) {
      const {cells,pool}=atriumFilterLayout(model,atriumFilterMode());
      for (const [i,{outline,satellite,seating}] of cells.entries()) {
        const water = i%3===1 && !satellite ? '#a3c1ac' : '#91b9bd';
        if (seating) {
          put(outline,'#a28c72',.51);
          put(atriumPoolRimInset(outline,.55),water,.49);
        } else put(outline,water,.49);
      }
      if (pool) put(pool.boundary,'#91b9bd',.63);
    } else {
      const { approaches } = model.greenhouse;
      if (ringRadius)
        put(
          studyArc(Math.max(0, ringRadius - width / 2), ringRadius + width / 2),
          CIRCULATION_COLOURS.corridor
        );
      for (const [a, b] of approaches ?? []) {
        const dx = b[0] - a[0],
          dz = b[1] - a[1],
          angle = Math.atan2(dz, dx),
          length = Math.hypot(dx, dz);
        const points = studyRectangle(angle, 0, width, length).map(([x, z]) => [
          x + (a[0] + b[0]) / 2,
          z + (a[1] + b[1]) / 2
        ]);
        put(points, CIRCULATION_COLOURS.corridor);
      }
    }
  }
  for (const [start, half] of lobbyHoles(model.lobby, 0)) {
    if (floor !== 0 && !(floor === 1 && model.lobby.gallery)) continue;
    put(
      coreArc(floor === 0 ? model.r : model.lobby.gallery, model.R, start - half, start + half),
      CIRCULATION_COLOURS.lobby,
      0,
      floor === 0 ? 'LOBBY' : '', false, 'lobby'
    );
  }
  for (const room of rooms) {
    const program = P[room.id] ?? P[UNUSED];
    put(
      coreArc(room.r, room.R, room.start, room.end),
      programme ? program.color : '#e1e5dc',
      programme ? PROGRAMME_CUT_HEIGHT : 0,
      programme ? program.short : ''
    );
  }
  if (!programme) {
    for (const q of [...model.circulation.regions, ...model.circulation.hubs]) {
      if (q.f !== floor) continue;
      if (q.kind === 'lobbyDivider') {
        put(coreArc(q.r, q.R, q.start, q.end), '#536157');
        continue;
      }
      const key = q.kind === 'elevator' ? 'lift' : q.kind === 'hub' ? 'lobby' : 'corridor';
      put(
        coreArc(q.r, q.R, q.start, q.end),
        CIRCULATION_COLOURS[key],
        key === 'lift' ? 1.4 : 0.04, '', false, key
      );
      for (const { radius, start, end } of q.layout?.corridorScreens ?? [])
        put(studyArc(radius - 0.08, radius + 0.08, start, end), '#536157');
    }
    for (const bridge of model.circulation.bridges.filter(q => q.f === floor)) {
      // Run the deck to the circular wall along the same chords as the built bridge.
      const { offset, width, heading } = bridge, cos = Math.cos(heading), sin = Math.sin(heading),
        edge = (across, sign) => {
          const along = sign * Math.sqrt(model.r ** 2 - across ** 2);
          return [across * cos - along * sin, across * sin + along * cos];
        },
        rim = sign => Array.from({ length: 9 }, (_, i) => edge(offset + sign * (i / 8 - 0.5) * width, sign));
      put([...rim(1), ...rim(-1)], CIRCULATION_COLOURS.bridge, 0.18, '', false, 'bridge');
    }
  }
  for (const slot of model.slots) {
    if (slot.f !== floor || slot.blocked || (slot.p === EMPTY && slot.use === 'empty')) continue;
    const primary = PROGRAMS[slot.p],
      retail = slot.use === 'retail',
      color = primary?.color ?? (retail ? '#ad91c7' : '#dce7d8'),
      code = primary?.short ?? (retail ? 'RT' : '');
    if (programme && (primary || retail) && !slot.siteCanalLookout) {
      const plan = furnishedModulePlan(model,slot,assignments,model.seed), foot = dockFootRadius(model),
        c = Math.cos(slot.angle), s = Math.sin(slot.angle),
        at = (along,across)=>[(foot+along)*c-across*s,(foot+along)*s+across*c],
        starboard = plan.form.stations.map(along=>at(along,moduleHalfAt(plan.form,along))),
        port = plan.form.stations.map(along=>at(along,-moduleHalfAt(plan.form,along)));
      put([...port,...starboard.reverse()],color,PROGRAMME_CUT_HEIGHT,code,false,'module');
      if (plan.patio) put(studyRectangle(slot.angle,foot+(plan.length+MODULE.depth)/2,MODULE.width,MODULE.depth-plan.length),
        '#dce7d8',PROGRAMME_OPEN_DECK,'',false,'terrace');
      if (plan.balcony) {
        const radius = plan.unique ? 1.53+plan.broad*.43 : 1.65, exponent = plan.unique && plan.broad>.53 ? .73 : 1,
          arc = Array.from({length:17},(_,i)=>{
            const a = Math.PI*(.5-i/16);
            return at(MODULE.depth+radius*Math.cos(a)**exponent,radius*Math.sin(a));
          });
        put(arc,'#dce7d8',PROGRAMME_OPEN_DECK,'',false,'balcony');
      }
      continue;
    }
    put(
      studyRectangle(
        slot.angle,
        model.R + BUILD_SECTION.dockGap + MODULE.depth / 2,
        MODULE.width,
        MODULE.depth
      ),
      programme ? color : CIRCULATION_COLOURS.module,
      programme ? PROGRAMME_OPEN_DECK : 0,
      programme ? code : '', false, 'module'
    );
  }
  const site = model.sitePlan, bay = site?.boatBay;
  if ((floor === 0 || floor === 1 && bay?.roofModules?.length) && bay?.connection) {
    const [sx, sz] = site.position, c = Math.cos(site.angle), s = Math.sin(site.angle),
      local = ([x, z]) => [(x - sx) * c + (z - sz) * s, (z - sz) * c - (x - sx) * s],
      out = (points, color, low, high, role, code = '') => shapes.push({ points: points.map(local), color,
        height: high - low, baseY: low - site.floor - floor*modelFloorPitch(model), code, base: false, siteAnnex: true, role }),
      color = programme ? PROGRAMS[FIREHALL].color : '#e9d8d0', crew = programme ? color : CIRCULATION_COLOURS.firehall,
      quad = (from, to, left, right) => [bay.point(from,left), bay.point(to,left), bay.point(to,right), bay.point(from,right)];
    if (floor === 1) {
      const stair = bay.roofStair, roof = bay.roofLevel;
      for (const pod of bay.roofModules) out(pod.outline,color,roof+.31,
        roof+.31+(programme ? PROGRAMME_CUT_HEIGHT : .08),'firehall-roof-module',programme ? 'FH' : '');
      if (!programme) {
        out(quad(stair.station-.8,stair.station+1.1,-bay.halfWidth+.65,bay.halfWidth-.65),crew,roof,roof+.10,'firehall-roof-deck');
        out(quad(stair.station-.8,stair.station+.8,stair.end-2,stair.end),CIRCULATION_COLOURS.stair,
          roof-.22,roof+.11,'firehall-stair');
      }
      return shapes;
    }
    out(bay.outline, color, bay.deck, bay.deck + (programme ? PROGRAMME_CUT_HEIGHT : 0.10), 'firehall', 'Firehall');
    if (bay.workshop) out(bay.workshop.outline, color, bay.serviceFloor,
      bay.serviceFloor + (programme ? PROGRAMME_CUT_HEIGHT : 0.10), 'firehall-workshop');
    out(bay.connection.outline, crew, bay.serviceFloor, bay.serviceFloor + (programme ? PROGRAMME_CUT_HEIGHT : 0.11), 'firehall-connection');
    if (!programme) {
      out(quad(bay.quayBack, bay.back, -bay.halfWidth, bay.halfWidth), crew, bay.deck, bay.deck + 0.14, 'firehall-quay');
      out(quad(bay.serviceBack, bay.quayBack, -bay.halfWidth, bay.halfWidth), '#deb6a8',
        bay.serviceFloor, bay.serviceFloor + 0.10, 'firehall-workshop-floor');
      for (const stations of siteFirehallCrewDecks(bay))
        out(quad(...stations), crew, bay.serviceFloor, bay.serviceFloor + 0.11, 'firehall-crew-gallery');
      const access = siteFirehallQuayAccess(bay);
      for (const flight of access?.flights ?? []) {
        // The two real flights resolve the level change from the crew hallway to the quay.
        const count = flight.risers, w = access.width / 2;
        for (let j = 0; j < count; j++) {
          const a = flight.from + (flight.to - flight.from) * j / count,
            b = flight.from + (flight.to - flight.from) * (j + 1) / count,
            y = flight.upper + (flight.lower - flight.upper) * j / count;
          out(quad(flight.station - w, flight.station + w, a, b), crew, y, y + 0.03, 'firehall-stair');
        }
      }
    }
  }
  return shapes;
}

let studyCanalClipID = 0;

// Register the water to the building plan so the ground opening reads against the occupied ring.
function studyCanalPlan(svg, model, project, radius) {
  const site = model.sitePlan;
  if (!site?.surface) return svg;
  const { angle, position: [px, pz], surface } = site, c = Math.cos(angle), s = Math.sin(angle),
    edge = radius + 2, square = [
      { x: 1, y: 0, z: 0, level: edge }, { x: -1, y: 0, z: 0, level: edge },
      { x: 0, y: 0, z: 1, level: edge }, { x: 0, y: 0, z: -1, level: edge }
    ], wet = [...(surface.existing ?? []), ...(surface.proposed ?? []), ...(surface.garage ?? [])]
      .map((source) => source.map(([x, z]) => [(x - px) * c + (z - pz) * s, 0, (z - pz) * c - (x - px) * s]))
      .map((polygon) => trimDrawingFace(polygon, square)).filter((polygon) => polygon.length >= 3);
  if (!wet.length) return svg;
  const points = (polygon) => polygon.map(([x, , z]) => project([x, z], 0)
    .map((value) => value.toFixed(2)).join(',')).join(' ');
  for (const polygon of wet) studyMark(svg, 'polygon', { points: points(polygon), fill: '#c0dce2', 'data-site-water': '' });
  const limits = wet.flatMap((polygon) => {
    const winding = Math.sign(polygon.reduce((sum, [x, , z], i) => {
      const [u, , v] = polygon[(i + 1) % polygon.length];
      return sum + x * v - z * u;
    }, 0));
    if (!winding) return [];
    return [polygon.map(([x, , z], i) => {
      const [u, , v] = polygon[(i + 1) % polygon.length], nx = (v - z) * winding, nz = (x - u) * winding;
      return { x: nx, y: 0, z: nz, level: x * nx + z * nz };
    }).filter(({ x, z }) => Math.abs(x) + Math.abs(z) > 1e-7)];
  });
  const land = terrainOutsideSiteWater([[-edge, 0, -edge], [-edge, 0, edge], [edge, 0, edge], [edge, 0, -edge]], limits),
    id = `study-dry-ground-${++studyCanalClipID}`, defs = studyMark(svg, 'defs', {}), clip = studyMark(defs, 'clipPath', { id });
  for (const polygon of land) studyMark(clip, 'polygon', { points: points(polygon) });
  return studyMark(svg, 'g', { 'clip-path': `url(#${id})`, 'data-site-footprint': '' });
}

// The document figures use analytical volumes. All footprints and floor assignments come from the plan.
function studyModelFigure(model, kind, { floor, azimuth = -Math.PI / 4, exploded = false, planRadius, range } = {}) {
  const top = model.layers.length;
  if (exploded && !range && top >= 6) {
    // A shared floor gives tall stacks a waypoint between the two views.
    const figure = studySVG(780, 510, 'Lower and upper ' + (kind === 'program' ? 'programme' : kind) + ' stacks'),
      middle = Math.ceil(top / 2);
    for (const [i, start, end] of [[0, 0, middle], [1, middle, top]]) {
      const part = studyModelFigure(model, kind, { azimuth, exploded, range: [start, end, middle] });
      part.setAttribute('x', i * 391);
      part.setAttribute('width', '388');
      part.setAttribute('height', '510');
      figure.append(part);
      studyMark(figure, 'text', { x: i * 391 + 18, y: 20, fill: STUDY_INK, 'font-size': 13,
        'font-weight': 650 }, i ? 'Upper levels' : 'Lower levels');
    }
    studyMark(figure, 'line', { x1: 390, x2: 390, y1: 31, y2: 484, stroke: '#d6dfd7' });
    studyMark(figure, 'text', { x: 390, y: 501, 'text-anchor': 'middle', fill: STUDY_INK, 'font-size': 10 },
      studyFloorName(middle, model) + ' appears in both stacks');
    return figure;
  }
  const plan = floor !== undefined,
    width = range ? 388 : planRadius ? 610 : 780,
    height = planRadius ? 610 : 510,
    svg = studySVG(
      width,
      height,
      plan
        ? studyFloorName(floor, model) + ' ' + kind + ' plan'
        : (exploded ? 'Exploded ' : '') + kind + ' axonometric'
    ),
    angle = model.sitePlan?.angle ?? 0, cos = Math.cos(angle), sin = Math.sin(angle),
    basis = orbitBasis({ az: azimuth - angle, el: 0.59 }),
    stack = exploded ? Math.max(15, model.R * (kind === 'circulation' ? 0.82 : 0.9)) : modelFloorPitch(model),
    [low, high, capacity] = range ?? [0, top, top],
    floors = plan ? [floor] : Array.from({ length: high - low + 1 }, (_, i) => low + i),
    assignments = kind==='program' ? materialWorkspace.assignments() : null,
    plates = floors.map((level) => ({ level, shapes: studyFloor(model, level, kind, assignments) }));
  const raw = ([x, z], y) =>
    plan ? [-x * cos + z * sin, -x * sin - z * cos] : [dot([x, y, z], basis.right), -dot([x, y, z], basis.up)];
  let minX = planRadius ? -planRadius : Infinity,
    maxX = planRadius ?? -Infinity,
    minY = minX,
    maxY = maxX;
  if (!planRadius) {
    for (const { level, shapes } of plates)
      for (const shape of shapes)
        for (const vertex of shape.points) {
          const local = shape.baseY ?? 0;
          for (const elevation of [local, local + shape.height]) {
            const [x, y] = raw(vertex, level * stack + elevation);
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
  }
  const scale = Math.min(
      (range ? width - 101 : planRadius ? width - 44 : 648) / (maxX - minX || 1),
      (planRadius ? height - 44 : 426) / (maxY - minY + (capacity - (high - low)) * stack * basis.up[1] || 1)
    ),
    project = (vertex, y) => {
      const [x, z] = raw(vertex, y);
      return [width / 2 + (x - (minX + maxX) / 2) * scale, height / 2 + (z - (minY + maxY) / 2) * scale];
    };
  const building = floor === 0 ? studyCanalPlan(svg, model, project, planRadius ?? Math.max(Math.abs(minX), Math.abs(maxX),
    Math.abs(minY), Math.abs(maxY))) : svg;
  function polygon(points, fill, target = building, role = '') {
    studyMark(target, 'polygon', {
      points: points.map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' '),
      fill,
      stroke: kind === 'circulation' && role === 'module' ? '#c7cec6'
        : kind === 'circulation' && role === 'lobby' ? '#986429' : '#526a5d',
      'stroke-width': kind === 'circulation' && role === 'module' ? 0.48 : plan ? 0.65 : 0.8,
      ...(kind === 'circulation' && role ? { 'data-circulation-role': role } : {}),
      ...(role.startsWith('firehall') ? { 'data-firehall': role } : {}),
      'stroke-linejoin': 'round'
    });
  }
  if (exploded) {
    const [x1, y1] = project([0, 0], low * stack),
      [x2, y2] = project([0, 0], floors.at(-1) * stack);
    studyMark(svg, 'line', {
      x1,
      y1,
      x2,
      y2,
      stroke: '#728679',
      'stroke-width': 1.35,
      'stroke-dasharray': '5 5'
    });
  }
  for (const { level, shapes } of plates) {
    const y = level * stack,
      midpoint = (shape) =>
        shape.points.reduce((sum, [x, z]) => sum + x * basis.back[0] + z * basis.back[2], 0) /
        shape.points.length;
    const order = plan
      ? shapes
      : [...shapes].sort((a, b) => Number(b.base) - Number(a.base) ||
        (kind === 'circulation' ? Number(Boolean(a.siteAnnex)) - Number(Boolean(b.siteAnnex)) ||
          (a.siteAnnex ? a.baseY - b.baseY : 0) : 0) || midpoint(a) - midpoint(b));
    for (const shape of order) {
      const lower = y + (shape.baseY ?? 0), roofHeight = lower + shape.height;
      if (!plan && shape.height > 0.1) {
        const winding = Math.sign(shape.points.reduce((area,[x,z],i)=>{
          const [u,v]=shape.points[(i+1)%shape.points.length];
          return area+x*v-z*u;
        },0)), shade = rgb(shape.color).map((channel) => Math.round(channel * 210));
        for (let i = 0; i < shape.points.length; i++) {
          const a = shape.points[i],
            b = shape.points[(i + 1) % shape.points.length],
            side = [project(a, lower), project(b, lower), project(b, roofHeight), project(a, roofHeight)];
          const facing = winding*((b[1]-a[1])*basis.back[0]-(b[0]-a[0])*basis.back[2]);
          if (facing > 1e-7)
            polygon(side, `rgb(${shade.join(',')})`, shape.siteAnnex ? svg : building, shape.role);
        }
      }
      const points = shape.points.map((point) => project(point, roofHeight));
      const target = shape.siteAnnex ? svg : building;
      polygon(points, shape.color, target, shape.role);
      if ((plan || exploded && shape.role === 'firehall') && shape.code) {
        const [x, y] = points
          .reduce(([sx, sy], [px, py]) => [sx + px, sy + py], [0, 0])
          .map((sum) => sum / points.length);
        if (shape.points.length === 4 || points.some(([px]) => Math.abs(px - x) > 12))
          studyMark(
            target,
            'text',
            {
              x,
              y: y + 2.2,
              'text-anchor': 'middle',
              'font-size': shape.siteAnnex ? 10 : planRadius ? 8 : 7,
              'font-weight': 650,
              fill: '#273b34',
              ...(shape.siteAnnex ? { 'paint-order': 'stroke', stroke: '#fffdf7', 'stroke-width': '2.4' } : {})
            },
            shape.code
          );
      }
    }
    if (kind === 'circulation') {
      for (const stair of (model.circulation.stairs ?? []).filter(q => (q.f === level && (!range || level > low)) || (plan && q.f === level + 1))) {
        const { start, end } = atriumStairAngles(stair), group = studyMark(svg, 'g', { 'data-bridge-stair': stair.f }),
          inner = model.r - stair.width - 0.06, outer = model.r - 0.06,
          below = stair.f === level, color = CIRCULATION_COLOURS.stair,
          upper = plan ? y : stair.f * stack + 0.24, lower = plan ? y : (stair.f - 1) * stack + 0.24,
          landing = (angle, elevation, radius = (inner + outer) / 2) =>
            project([Math.cos(angle) * radius, Math.sin(angle) * radius], elevation);
        studyMark(group, 'title', {}, 'Bridge-end stair from ' + studyFloorName(stair.f, model) +
          ' to ' + studyFloorName(stair.f - 1, model));
        if (!plan || below) {
          const count = stair.risers - 1,
            trace = Array.from({ length: count + 1 }, (_, i) =>
              landing(start + (end - start) * i / count, upper + (lower - upper) * i / count));
          studyMark(group, 'polyline', { points: trace.map(q => q.join(',')).join(' '), fill: 'none',
            stroke: color, 'stroke-width': plan ? 1.7 : 2.3, 'stroke-linejoin': 'round' });
          // In the exploded view the treads follow the fitted flight between the separated floor plates.
          for (let i = 0; i < count; i++) {
            const a = i / count, b = (i + 1) / count, angle = start + (end - start) * a,
              next = start + (end - start) * b, elevation = upper + (lower - upper) * (a + b) / 2;
            polygon([landing(angle, elevation, inner), landing(angle, elevation, outer), landing(next, elevation, outer),
              landing(next, elevation, inner)], i % 2 ? '#b88ba7' : '#925c80', group, 'stair');
          }
        }
        for (const [angle, elevation] of plan ? [below ? [stair.top, upper] : [stair.bottom, lower]]
          : [[stair.top, upper], [stair.bottom, lower]]) {
          const points = studyArc(inner, outer + 0.075, angle - stair.half, angle + stair.half)
            .map(([x, z]) => project([x, z], elevation));
          polygon(points, color, group, 'stair');
          const [cx, cy] = landing(angle, elevation);
          studyMark(group, 'circle', { cx, cy, r: plan ? 2.1 : 2.5, fill: '#fffbf8', stroke: color, 'stroke-width': 1.3 });
        }
      }
    }
    if (exploded) {
      const [, labelY] = project([0, 0], y);
      studyMark(
        svg,
        'text',
        { x: range ? 17 : 31, y: labelY + 4, fill: STUDY_INK, 'font-size': range ? 11 : 12, 'font-weight': 650 },
        studyFloorName(level, model)
      );
    }
  }
  if (plan && floor === 0 && kind === 'circulation' && model.sitePlan?.publicCutThrough) {
    const { position: [px, pz], publicCutThrough } = model.sitePlan,
      trace = publicCutThrough.map(([x, , z]) => project([(x - px) * cos + (z - pz) * sin, (z - pz) * cos - (x - px) * sin], 0)),
      coordinates = trace.map(point => point.join(',')).join(' ');
    studyMark(svg, 'polyline', { points: coordinates, fill: 'none', stroke: 'white', 'stroke-width': 7,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    studyMark(svg, 'polyline', { points: coordinates, fill: 'none', stroke: '#855b2e', 'stroke-width': 3.8,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-ground-crossing': '' });
  }
  if (plan) {
    const x = width - 53;
    studyMark(svg, 'path', {
      d: `M${x} 69V37L${x - 6} 48M${x} 37L${x + 6} 48`,
      fill: 'none',
      stroke: STUDY_INK,
      'stroke-width': 1.7
    });
    studyMark(
      svg,
      'text',
      { x, y: 30, 'text-anchor': 'middle', fill: STUDY_INK, 'font-size': 12 },
      'N'
    );
  }
  return svg;
}

// Locate the actual bearing centres, girders and section cut on the placed site.
function structuralFoundationFigure(model, cut = null) {
  const { sitePlan: plan } = model, svg = studySVG(780, 420, 'Foundation and transfer plan'),
    [cx, cz] = plan.position, runway = plan.runway ?? plan.moat?.runway,
    reach = Math.max(model.R + MODULE.depth + 8, ...(runway?.radii ?? []).map(radius => radius + 7),
      ...plan.transfers.flatMap(({ row, from, to }) => [row.at(from), row.at(to)].map(([x,z]) =>
        Math.max(Math.abs(x-cx),Math.abs(z-cz)) + 7))),
    scale = 183 / reach,
    project = ([x,z]) => [220 - (x - cx) * scale, 207 - (z - cz) * scale],
    map = studyMark(svg, 'svg', { x: 0, y: 0, width: 440, height: 420, 'data-foundation-plan': '' }),
    pts = (points) => points.map(point => project(point).map(value => value.toFixed(2)).join(',')).join(' '),
    ink = '#23403b', land = '#526d5d', transfer = '#275d74', runwayInk = '#887256', attention = '#a4543f',
    line = (points, stroke, width, extra = {}) => studyMark(map, 'polyline',
      { points: pts(points), fill: 'none', stroke, 'stroke-width': width, ...extra }),
    arc = (at, from, to) => {
      const steps = Math.max(4, Math.ceil((to - from) / Math.PI * 60));
      return Array.from({ length: steps + 1 }, (_, i) => at(from + (to - from) * i / steps));
    },
    ring = (radius) => (angle) => siteLine(plan.position, angle)(radius),
    label = (x, y, copy, extra = {}) => studyMark(svg, 'text',
      { x, y, fill: ink, 'font-size': 15, ...extra }, copy),
    dot = (point, color, solid, attrs = {}) => {
      const [x, y] = project(point);
      return studyMark(map, 'rect', { x: x - 2.5, y: y - 2.5, width: 5, height: 5, rx: 0.6,
        fill: solid ? color : '#fff', stroke: color, 'stroke-width': 1.2, ...attrs });
    };
  studyMark(map, 'rect', { x: 0, y: 0, width: 440, height: 420, fill: '#f4f5ef' });
  for (const surface of [plan.surface?.existing, plan.surface?.proposed, plan.moat?.triangles]) {
    const d = (surface ?? []).filter(triangle => {
      const x = triangle.map(point => point[0]), z = triangle.map(point => point[1]);
      return Math.min(...x) < cx + reach * 1.22 && Math.max(...x) > cx - reach * 1.22 &&
        Math.min(...z) < cz + reach * 1.18 && Math.max(...z) > cz - reach * 1.18;
    }).map(triangle => 'M' + project(triangle[0]).join(',') + triangle.slice(1)
      .map(point => 'L' + project(point).join(',')).join('') + 'Z').join('');
    if (d) studyMark(map, 'path', { d, fill: '#c5dde2' });
  }
  line(arc(ring(model.R), 0, TAU), '#98a69b', 1.1, { 'stroke-dasharray': '4 4' });
  for (const { at, runs } of plan.foundationRings)
    for (const { from, to } of runs) {
      const pieces = Math.ceil(to - from);
      line(Array.from({ length: pieces + 1 }, (_, i) => at(from + (to - from) * i / pieces)), land, 1.9);
    }
  for (const { row, from, to } of plan.transfers) {
    line([row.at(from), row.at(to)], transfer, 2.1, { 'data-canal-transfer': '' });
    for (const station of [from, to]) dot(row.at(station), transfer, true);
  }
  for (const column of [...plan.columns, ...plan.lateralBays.flatMap(bay => bay.ends)]) {
    if (column.transfer) line([column.at, column.transfer.at], transfer, 1.6);
    dot(column.at, column.transfer ? transfer : column.wet ? attention : land, !column.wet,
      { 'data-bearing': column.key });
  }
  if (plan.mastRadius) {
    const [x, y] = project(plan.position);
    studyMark(map, 'circle', { cx: x, cy: y, r: Math.max(4, (plan.mastRadius + 1.25) * scale),
      stroke: plan.mastCrossing ? transfer : land, fill: 'none', 'stroke-width': 1.6 });
  }
  if (runway) {
    for (const radius of runway.radii) {
      line(arc(ring(radius), 0, TAU), runwayInk, 1.05);
      for (const { from, to } of runway.longSpans)
        line(arc(ring(radius), from, to), attention, 2, { 'data-runway-span-review': '' });
      for (const angle of runway.poles) dot(ring(radius)(angle), runwayInk, true);
    }
  }
  if (cut) {
    const from = cut.at(Math.max(cut.from, -reach)), to = cut.at(Math.min(cut.to, reach));
    line([from, to], ink, 1.2, { 'stroke-dasharray': '7 4', 'data-structural-section-line': '' });
    for (const point of [from, to]) {
      const [x,y] = project(point);
      studyMark(map, 'text', { x, y: y - 6, 'text-anchor': 'middle', 'font-size': 12, fill: ink }, 'A');
    }
  }
  label(462, 34, 'Fitted foundation and transfer plan', { 'font-weight': 700, 'font-size': 16 });
  const legend = [
    [land, 'Direct bearings and piled grade beams'],
    [transfer, 'Crossheads and dry-bank transfer girders'],
    ...(plan.mastRadius ? [[plan.mastCrossing ? transfer : land, plan.mastCrossing ? 'Mast transfer grillage' : 'Independent mast cap']] : []),
    ...(runway ? [[runwayInk, 'Outboard runway and pier pairs']] : []),
    ...(runway?.longSpans.length ? [[attention, 'Runway spans that need a separate study']] : [])
  ];
  legend.forEach(([color, copy], i) => {
    const y = 77 + i * 28;
    studyMark(svg, 'line', { x1: 462, x2: 478, y1: y - 4, y2: y - 4, stroke: color, 'stroke-width': 2.5 });
    label(487, y, copy, { 'font-size': 13 });
  });
  if (cut) label(462, 249, 'A–A  Radial column section');
  if (runway?.longSpans.length) {
    const lengths = runway.longSpans.map(({ length }) => length.toFixed(1) + ' m');
    label(462, 282, lengths.join('  ·  '));
    label(462, 304, `Above the ${SITE_RUNWAY_STUDY_SPAN} m fit limit used in this study.`, { 'font-size': 13 });
  }
  // North is +z in registered district coordinates.
  studyMark(svg, 'path', { d: 'M414 53V25m-4 6 4-6 4 6', fill: 'none', stroke: ink });
  label(414, 20, 'N', { 'font-size': 12, 'text-anchor': 'middle' });
  studyMark(svg, 'line', { x1: 26, x2: 26 + 20 * scale, y1: 399, y2: 399, stroke: ink, 'stroke-width': 2 });
  label(26, 391, '20 m', { 'font-size': 11 });
  return svg;
}

// Pair the typical gravity diagram with the support grid or the registered foundation plan.
function structuralStudyFigure(model, layers, section) {
  if (!section && model.sitePlan) return structuralFoundationFigure(model,
    siteStructuralCut(model.sitePlan, layers.dockStructure, true) ?? siteStructuralCut(model.sitePlan, layers.dockStructure));
  const svg = studySVG(
    780,
    420,
    section ? 'Schematic gravity path through a typical dock' : 'Plan of the radial support grid and roof transfers'
  );
  const green = '#3f6f62',
    red = '#a25541';
  function line(x1, y1, x2, y2, stroke = STUDY_INK, width = 1, dash = 'none') {
    studyMark(svg, 'line', {
      x1,
      y1,
      x2,
      y2,
      stroke,
      'stroke-width': width,
      'stroke-dasharray': dash
    });
  }
  function box(x, y, width, height, fill) {
    studyMark(svg, 'rect', { x, y, width, height, fill, stroke: STUDY_INK, 'stroke-width': 1 });
  }
  function label(x, y, text, weight = 500) {
    studyMark(svg, 'text', { x, y, fill: STUDY_INK, 'font-size': 13, 'font-weight': weight }, text);
  }
  function arrow(x1, y1, x2, y2, color = red) {
    line(x1, y1, x2, y2, color, 2.2);
    const angle = Math.atan2(y2 - y1, x2 - x1),
      a = [x2 - 9 * Math.cos(angle - 0.43), y2 - 9 * Math.sin(angle - 0.43)],
      b = [x2 - 9 * Math.cos(angle + 0.43), y2 - 9 * Math.sin(angle + 0.43)];
    studyMark(svg, 'polygon', { points: `${x2},${y2} ${a.join(',')} ${b.join(',')}`, fill: color });
  }
  const thickness = layers.slabThickness,
    structure = layers.dockStructure,
    floors = model.layers.length,
    grid = buildSupportGrid(model), { inner, outer } = grid,
    radialSpan = outer - inner,
    dockLength = BUILD_SECTION.dockGap + MODULE.depth;
  if (section) {
    const floorSpace = Math.min(59, 242 / floors),
      bottom = 326,
      top = bottom - floors * floorSpace,
      deck = bottom - floorSpace * Math.min(1, floors - 1),
      xInner = 194,
      xOuter = 446,
      xTip = 695;
    label(37, 48, 'ATRIUM', 650);
    label(239, 48, 'PERMANENT CORE', 650);
    label(526, 48, 'DOCK + MODULE', 650);
    // The vertical lines reflect the typical stacking grid. Lobby and slide openings interrupt it locally.
    for (const x of [xInner, xOuter]) {
      box(x - 5, top, 10, bottom - top, '#b1c4b8');
      box(x - 25, bottom, 50, 13, '#d9d8c9');
      arrow(x, bottom - 25, x, bottom + 8);
    }
    for (let f = 0; f <= floors; f++) {
      const y = bottom - f * floorSpace;
      box(
        xInner - 14,
        y - 2,
        xOuter - xInner + 28,
        Math.max(3, (thickness / modelFloorPitch(model)) * floorSpace),
        '#cbd0c6'
      );
      if (f !== 0 && f !== floors)
        box(
          xOuter - 12,
          y + 2,
          24,
          Math.max(5, (buildGirderDepth(model) / modelFloorPitch(model)) * floorSpace),
          '#91aba0'
        );
    }
    if (model.crane) {
      for (const x of [xInner, xOuter]) {
        const holdDown = x === xInner && model.crane.runway === 'cantilever';
        line(x, top - 28, x, top, green, 4);
        line(x - 20, top - 28, x + 20, top - 28, green, 4);
        if (holdDown) arrow(x, top + 4, x, top - 19, green);
        else arrow(x, top - 50, x, top - 19);
      }
    }
    arrow(xOuter - 14, top + 32, xInner + 9, top + 32, green);
    box(xOuter + 9, deck - 30, xTip - xOuter - 8, 30, '#e2e7da');
    [xOuter + 44, xOuter + 111, xOuter + 180].forEach((x) => arrow(x, deck - 49, x, deck - 3));
    line(xOuter, deck + 4, xTip, deck + 4, green, 5);
    if (structure === 'cable-stayed') {
      const y = deck - floorSpace + 5;
      line(xOuter, y, xTip, deck + 4, green, 3);
      arrow(xTip - 60, deck - 8, xOuter + 22, y + 5, green);
      arrow(xOuter - 5, y, xInner + 9, y, green);
    } else if (structure === 'roof-hung') {
      line(xOuter, top - 9, xTip, top - 9, green, 5);
      line(xTip, top - 9, xTip, deck + 4, green, 3);
      line(xOuter, top - 9, xOuter, top + 11, green, 4);
      arrow(xOuter, top + 11, xInner + 7, top + 11, green);
      arrow(xTip, deck - 6, xTip, top + 5, green);
    } else if (structure === 'columns') {
      line(xTip, deck + 4, xTip, bottom, green, 5);
      box(xTip - 15, bottom, 30, 13, '#d9d8c9');
      arrow(xTip, bottom - 25, xTip, bottom + 8);
    } else {
      line(xOuter, deck + 13, xTip, deck + 6, green, structure === 'box-floor' ? 4 : 3);
      if (structure === 'side-truss') line(xOuter, deck + 13, xOuter + 72, deck + 4, green, 2);
      if (structure === 'side-portal')
        line(xOuter + 64, deck + 11, xOuter + 64, deck + 4, green, 2.5);
    }
    arrow(xOuter + 78, deck + 4, xOuter + 2, deck + 4, green);
    // The water load is drawn at a core strip so its load path remains explicit.
    const wetBayY = bottom - floorSpace * Math.max(0, Math.min(2, floors - 1));
    box(xInner + 65, wetBayY - 20, 96, 17, '#b7d9d8');
    arrow(xInner + 113, wetBayY - 35, xInner + 113, wetBayY - 2);
    arrow(xInner + 63, wetBayY + 7, xInner + 8, wetBayY + 7, green);
    label(27, 367, 'Applied gravity', 650);
    line(120, 362, 146, 362, red, 2.2);
    label(181, 367, 'Transfer through the frame', 650);
    line(383, 362, 409, 362, green, 2.2);
    label(
      27,
      392,
      `${Math.round(thickness * 1000)} mm reference concrete slab · ${DOCK_STRUCTURES[structure].name}`
    );
  } else {
    const scale = Math.min(152 / model.R, 242 / (model.R + dockLength)),
      centre = [224, 208],
      at = (r, a) => [centre[0] - r * scale * Math.cos(a), centre[1] - r * scale * Math.sin(a)];
    const outline = coreOutline(model);
    studyMark(svg, 'circle', { cx: centre[0], cy: centre[1], r: model.r * scale,
      fill: 'none', stroke: STUDY_INK });
    studyMark(svg, 'polygon', { points: coreBoundaryAngles(outline, 0, TAU)
      .map((angle) => at(coreBoundaryRadius(model, model.R, angle), angle).join(',')).join(' '),
      fill: 'none', stroke: STUDY_INK, 'stroke-width': 1.8 });
    const roofBents = model.crane ? runwayRoofBents(model.crane, model) : [];
    for (const axis of grid.axes) {
      const [x1, y1] = at(inner, axis.angle), [x2, y2] = at(outer, axis.angle),
        [sx, sy] = at(grid.inside, axis.angle + grid.pitch / 2), [ex, ey] = at(outer, axis.angle + grid.pitch / 2),
        bent = roofBents.find(({ j }) => j === axis.j);
      line(sx, sy, ex, ey, '#c4cec4', 0.55);
      const continuous = axis.active.inner && axis.active.outer;
      line(x1, y1, x2, y2, continuous ? green : '#a5aea4', continuous ? 1.1 : 0.75, continuous ? 'none' : '3 2');
      for (const [side, x, y] of [['inner', x1, y1], ['outer', x2, y2]])
        if (axis.active[side]) studyMark(svg, 'circle', { cx: x, cy: y, r: bent?.[side] ? 3.6 : 2.1, fill: bent?.[side] ? red : green });
    }
    for (const { from, to, side } of model.crane?.roofTransfers ?? []) {
      const radius = side === 'inner' ? model.crane.roofInner : model.crane.roofOuter,
        vertices = Array.from({ length: 17 }, (_, i) => at(radius, from + (to - from) * i / 16));
      studyMark(svg, 'polyline', { points: vertices.map(p => p.join(',')).join(' '), fill: 'none', stroke: '#9b7645',
        'stroke-width': 2.3, 'data-roof-transfer': side });
    }
    const a = grid.axes.find((axis) => axis.active.inner && axis.active.outer)?.angle ?? Math.PI,
      [aX, aY] = at(inner, a),
      [bX, bY] = at(outer, a),
      [cX, cY] = at(coreBoundaryRadius(model, model.R, a), a),
      [dX, dY] = at(model.R + dockLength, a);
    line(aX, aY, bX, bY, green, 3);
    line(cX, cY, dX, dY, red, 3, '5 3');
    label(470, 91, 'Radial bays and roof transfers', 650);
    label(470, 120, 'Green dots mark the column stacks.');
    label(470, 155, `${radialSpan.toFixed(2)} m radial beam between ring supports`);
    label(
      470,
      182,
      `${((Math.PI * model.R) / model.slotN).toFixed(2)} m outer slab strip between radial beams`
    );
    line(470, 228, 487, 228, red, 2.5, '5 3');
    label(495, 232, `${dockLength.toFixed(2)} m dock projection`);
    if (model.crane) {
      studyMark(svg, 'circle', { cx: 478, cy: 259, r: 3.3, fill: red });
      label(495, 263, 'Column supporting a roof rail.');
      line(470, 289, 487, 289, '#9b7645', 2.3);
      label(495, 293, 'Roof rail transfer span.');
    }
    line(470, 320, 487, 320, '#a5aea4', 1.3, '3 2');
    label(495, 324, 'Interrupted radial axis.');
  }
  return svg;
}

// Use consistent legends in the plans and axonometrics so readers can follow a programme or route across levels.
function drawingSetPages(name, model, assignments) {
  const pages = [];
  function add(title, note) {
    const page = document.createElement('article');
    page.className = 'study-page';
    const heading = document.createElement('h3'),
      paragraph = document.createElement('p');
    heading.textContent = title;
    paragraph.textContent = note;
    page.append(heading, paragraph);
    pages.push(page);
    return page;
  }
  const programmes = [
    ...P.map((p) => [p === UNASSIGNED ? p.name : `${p.short} · ${p.name}`, p.color]),
    ['Retail', '#ad91c7'],
    ['Lobby atriums', CIRCULATION_COLOURS.lobby]
  ];
  const routes = circulationStudyLegend(model);
  function legend(entries) {
    const list = document.createElement('ul');
    list.className = 'study-legend';
    for (const [name, color] of entries) {
      const item = document.createElement('li'),
        dot = document.createElement('i');
      dot.className = 'dot';
      dot.style.backgroundColor = color;
      item.append(dot, name);
      list.append(item);
    }
    return list;
  }
  function captionedStudy(label, svg) {
    const figure = document.createElement('figure'), caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(caption, svg);
    return figure;
  }
  if (name === 'programme') {
    const page = add(
      'Poly Nation · Programme schedule',
      `${fmt(model.total)} m² enclosed area · ${model.count} primary modules · ${model.layers.length} occupied floor levels plus roof`
    );
    // Reuse the displayed area schedule so the document carries the same numbers as the dashboard.
    syncMassingSchedule(model);
    const wrapper = document.createElement('div'),
      table = $('schedule').closest('table').cloneNode(true),
      units = document.createElement('p');
    wrapper.className = 'study-table';
    units.textContent = 'Areas are in m². Pods marked with an asterisk are enclosed retail docks.';
    for (const node of table.querySelectorAll('[id]')) node.removeAttribute('id');
    wrapper.append(table);
    page.append(wrapper, units, legend(programmes));
    if (model.sitePlan) {
      const note = document.createElement('p'), site = model.sitePlan,
        dry = (site.lowerRooms ?? []).reduce((sum, room) => sum + room.area, 0);
      note.textContent = `West Village · ${(site.terrain.datum + site.floor).toFixed(2)} m ground floor elevation` +
        `${model.siteGeometry?.canalArea ? ` · ${fmt(model.siteGeometry.canalArea)} m² of ground plate open at the water` : ''}` +
        '.' +
        (dry ? ` The separate site area schedule records ${fmt(dry)} m² of dry lower-level space.` : '');
      page.append(note);
    }
    const marine = firehallScheduleNote(model);
    if (marine) {
      const note = document.createElement('p');
      note.dataset.firehallSchedule = '';
      note.textContent = marine;
      page.append(note);
    }
    const interiors = add('Programme · Core rooms and module interiors',
      'Uses fitted to the current floor plates and cassettes. A shared commons occupies one room in the area schedule.');
    const tableWrap = document.createElement('div'), useTable = document.createElement('table'),
      headers = useTable.createTHead().insertRow(), body = useTable.createTBody();
    tableWrap.className = 'study-table';
    for (const title of ['Programme', 'Permanent rooms', 'Module interiors']) {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = title;
      headers.append(cell);
    }
    for (const { program, rooms, cassettes } of programmeInteriorSchedule(model, assignments)) {
      const line = body.insertRow();
      for (const value of [program.name, rooms.join(' · '), cassettes.join(' · ')])
        line.insertCell().textContent = value || '—';
    }
    tableWrap.append(useTable);
    interiors.append(tableWrap);
    const exploded = add(
      'Programme · Exploded axonometric',
      'The separated floor plates show the internal room layouts and external programme modules.'
    );
    exploded.classList.add('study-programme-exploded');
    exploded.append(studyModelFigure(model, 'program', { exploded: true }), legend(programmes));

    // Fit every plan to the full module envelope so paired levels and the roof share a scale.
    const planRadius = Math.max(Math.hypot(model.R + BUILD_SECTION.dockGap + MODULE.depth, MODULE.width / 2),
      ...studyFloor(model, 0, 'program').filter(shape => shape.siteAnnex)
        .flatMap(shape => shape.points.map(point => Math.hypot(...point))));
    for (let first = 0; first <= model.layers.length; first += 2) {
      const roofOnly = first === model.layers.length,
        last = Math.min(first + 1, model.layers.length), pair = document.createElement('div'),
        plans = add(roofOnly ? 'Programme · Roof plan' : 'Programme · Floor plans',
          roofOnly ? 'Rooftop pavilions at the same scale as the floor plans.'
            : 'Core rooms and exterior docks at a common scale across the document.');
      pair.className = 'study-grid study-plan-pair';
      for (let floor = first; floor <= last; floor++)
        pair.append(captionedStudy(studyFloorName(floor, model), studyModelFigure(model, 'program', { floor, planRadius })));
      plans.append(pair, legend(first === 0 && model.sitePlan?.surface
        ? [...programmes, ['Canal below floor', '#c0dce2']] : programmes));
    }

    const views = add(
        'Programme axonometrics',
        'Four views around the ring show how the programmes occupy the exterior docks and core.'
      ),
      grid = document.createElement('div');
    grid.className = 'study-grid study-programme-axos';
    for (const [label, azimuth] of [
      ['NE', (3 * Math.PI) / 4],
      ['SE', (5 * Math.PI) / 4],
      ['SW', (7 * Math.PI) / 4],
      ['NW', Math.PI / 4]
    ]) grid.append(captionedStudy(label, studyModelFigure(model, 'program', { azimuth })));
    views.append(grid, legend(programmes));
  } else if (name === 'circulation') {
    add(
      'Circulation · Exploded axonometric',
      'Follow the amber lobbies and the plum stairs from atrium bridge landings to the level below. Modules appear as pale outlines.' +
      (model.sitePlan?.boatBay ? ' The rust route connects the ground-floor ring to the Firehall quay.' : '')
    ).append(studyModelFigure(model, 'circulation', { exploded: true }), legend(routes));
    for (let floor = 0; floor <= model.layers.length; floor++) {
      const canal = floor === 0 && model.sitePlan?.surface, crossing = floor === 0 && model.sitePlan?.publicCutThrough,
        description = crossing ? 'Trace the ochre path through the atrium between its two public lobbies.'
          : canal ? 'The canal opening shows the water below the ground-floor plate.'
          : floor === 0 ? 'Opposing lobbies lead through the biofiltration atrium.'
          : floor === model.layers.length ? 'The public walk follows the open roof ring.'
          : 'Shared lobbies, corridors, lifts, bridges and stair landings at this level.';
      add(`${studyFloorName(floor, model)} · Circulation plan`, description).append(
        studyModelFigure(model, 'circulation', { floor }), legend([...(floor === 0 ? routes : CIRCULATION_LEGEND),
          ...(canal ? [['Canal below floor', '#c0dce2']] : []),
          ...(crossing ? [['Fitted way through', '#855b2e']] : [])]));
    }
  } else {
    const layers = buildViewLayers();
    const demand = dockSupportDemand(
      model,
      assignments,
      layers.dockStructure,
      layers.slabThickness
    ), { governing, span, slabSpan, slabMoment, dryLoad } = demand;
    const waterDepth = clamp(Number($('buildWaterDepth').value) || 0, 0, 10);
    const water = 9.81 * waterDepth,
      wetMoment = slabMoment + (water * slabSpan ** 2) / 8;
    const section = add(
      'Structure · Radial load-path section',
      'Runway and dock reactions enter the same stacked frame. The floor diaphragms bring lateral loads to the paired lift bays.'
    );
    const dockNote = document.createElement('p');
    dockNote.textContent = `Across the ${span.toFixed(2)} m dock, the ${governing.label.toLowerCase()} case gives ${Math.round(governing.shear)} kN total service gravity load and ${(governing.rootMoment / 1000).toFixed(1)} MN·m about the core face before crediting tip supports.`;
    section.append(structuralStudyFigure(model, layers, true), dockNote);
    const page = add(
      'Structure · Support grid and spans',
      model.sitePlan ? 'Pier pairs and canal transfers are located from the fitted site geometry.' :
        'The active support grid and its local openings. Straight radial beams connect the two primary rings.'
    );
    page.append(structuralStudyFigure(model, layers, false));
    const note = document.createElement('p');
    note.textContent = `The ${Math.round(layers.slabThickness * 1000)} mm concrete strip at the ${slabSpan.toFixed(2)} m span carries ${dryLoad.toFixed(1)} kPa dry and ${(dryLoad + water).toFixed(1)} kPa with ${waterDepth.toFixed(2)} m of water. The corresponding service moments are ${slabMoment.toFixed(1)} and ${wetMoment.toFixed(1)} kN·m/m. Reinforcement, concentrated loads, connections and foundations require separate checks.`;
    page.append(note);
    const structure = layers.dockStructure,
      summary = connectionDemandCopy('support', structure, demand),
      hardware = add('Structure · Dock fittings', `${DOCK_STRUCTURES[structure].name} · Exterior elevations`),
      elevations = studySVG(880, 172, 'Exterior elevations of the selected dock fittings'),
      demandNote = document.createElement('p'),
      sources = document.createElement('p');
    drawFittingPanels(elevations, fittingPanels('support', structure, demand), { x: 8, y: 8, width: 864 }, {
      ink: STUDY_INK, paper: '#fafbf7', thin: 0.75, thick: 1.55, emit: studyMark
    });
    demandNote.textContent = `${summary.value} in the unfactored ${governing.label.toLowerCase()} case. ${summary.check}`;
    sources.textContent = 'Catalog ratings and final connection design require verification. See the 1:25 connection presets for the assembly view and scaled fitting elevations.';
    hardware.append(elevations, demandNote, sources);
  }
  return pages;
}
