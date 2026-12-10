'use strict';

// A programme can occupy several rooms or cassettes. Each recipe gives one
// enclosure a job within that larger programme, with services near the dock.
const MODULE_PROGRAMME = {
  love: [
    ['Play suite', 'play-suite', [['dressing', 1.50], ['bath', 2.10], ['bed', 2.85], ['play-bench', 0]]],
    ['Sling suite', 'sling-suite', [['dressing', 1.50], ['bath', 2.10], ['bed', 2.70], ['sling', 0]]],
    ['Salon suite', 'salon-suite', [['bath', 2.20], ['play-salon', 3.65], ['bed', 0]]],
    ['Hotel suite', 'hotel-suite', [['dressing', 1.50], ['bath', 2.25], ['lounge', 3.40], ['bed', 0]]]
  ],
  senior: [
    ['One-bedroom home', 'one-bedroom', [['kitchen', 3.20], ['bath', 2.45], ['living', 3.15], ['bed', 0]]],
    ['Companion home', 'companion-home', [['kitchen', 3.20], ['living', 3.50], ['bath', 2.55], ['bed', 2.95], ['wc', 1.20], ['bed', 0]]],
    ['Garden apartment', 'garden-home', [['kitchen', 3.20], ['bath', 2.38], ['bed', 2.85], ['garden-living', 0]]],
    ['Studio apartment', 'studio-home', [['kitchen', 2.48], ['bath', 2.28], ['studio', 0]]]
  ],
  day: [
    ['Main playroom', 'playroom', [['cubbies', 1.68], ['bath', 1.85], ['play', 0]]],
    ['Nap and sensory room', 'nap-room', [['cubbies', 1.58], ['quiet-nook', 2.35], ['nap', 0]]],
    ['Art and messy play', 'art-room', [['cubbies', 1.64], ['rinse', 2.15], ['art', 0]]],
    ['Movement room', 'movement-room', [['storage', 1.40], ['movement', 0]]],
    ['Family and feeding room', 'family-room', [['bath', 1.64], ['family', 0]]]
  ],
  fire: [
    ['Crew bunkhouse', 'bunkhouse', [['locker', 1.50], ['bath', 2.05], ['bunk', 0]]],
    ['Watch office and crew kitchen', 'watch-house', [['office', 2.70], ['crew', 0]]],
    ['Response and kit preparation', 'response', [['locker', 1.55], ['gear', 0]]],
    ['Training and briefing', 'briefing', [['office', 2.45], ['meeting', 0]]],
    ['Crew recovery', 'recovery', [['bath', 1.75], ['crew', 0]]]
  ],
  rinse: [
    ['Water sampling laboratory', 'sample-lab', [['locker', 1.55], ['lab', 0]]],
    ['Field classroom', 'field-classroom', [['cubbies', 1.45], ['classroom', 0]]],
    ['Propagation greenhouse', 'propagation', [['rinse', 1.85], ['grow', 0]]],
    ['Heat-recovery sauna', 'rinse-sauna', [['sauna', 0]]],
    ['Water play laboratory', 'water-play', [['bath', 1.68], ['water-play', 0]]],
    ['Filter media workshop', 'filter-workshop', [['storage', 1.45], ['filters', 0]]],
    ['Heat-recovery steam room', 'rinse-steam', [['steam', 0]]],
    ['Pump and heat recovery', 'pump-room', [['locker', 1.45], ['pumps', 0]]],
    ['Canal interpretation gallery', 'interpretation', [['storage', 1.40], ['exhibit', 0]]],
    ['Upcycling and repair', 'repair-shop', [['storage', 1.45], ['repair', 0]]]
  ],
  retail: [['Retail unit', 'retail', [['counter', 2.32], ['shop', 0]]]],
  unused: [['Flexible cassette', 'flex', [['storage', 2.42], ['flex', 0]]]]
};

const cassetteProgrammeCache = new WeakMap();

function cassetteProgrammes(model) {
  if (cassetteProgrammeCache.has(model)) return cassetteProgrammeCache.get(model);
  const result = new Map();
  for (const [p, { id }] of P.entries()) {
    const slots = model.slots.filter(slot => slot.p === p && !slot.blocked && !slot.siteCanalLookout),
      hall = model.marineHall?.connection;
    slots.sort((a, b) => a.f - b.f || (hall && id === 'fire'
      ? angDist(a.angle, hall.angle) - angDist(b.angle, hall.angle) : a.j - b.j));
    if (id === 'fire' && hall && slots.length > 1 && slots[0].f === 0)
      result.set(slots.shift().i, MODULE_PROGRAMME.fire[2]);
    slots.forEach((slot, index) => {
      const choices = MODULE_PROGRAMME[id],
        // Keep senior residences useful on their own and make the first daycare
        // module an anchor with cubbies and a washroom for smaller groups.
        phase = id === 'senior' || id === 'love'
          ? (model.seed ?? 606) % choices.length : 0;
      result.set(slot.i, choices[(index + phase) % choices.length]);
    });
  }
  cassetteProgrammeCache.set(model, result);
  return result;
}

function cassetteProgramme(model, slot, program, seed, width, depth, retrofitted) {
  const recipes = MODULE_PROGRAMME[program], picked = cassetteProgrammes(model).get(slot.i),
    recipe = recipes.includes(picked) ? picked : recipes[dockDesignSeed(seed, slot) % recipes.length],
    [name, id, zones] = recipe;
  if (id === 'sample-lab' && width >= 1.25 && depth >= 7.3)
    return { name:'Water sampling and pilot treatment',id,zones:[['locker',1.55],['lab',3.25],['pilot-plant',0]] };
  if (program === 'senior' && (depth < 10 || retrofitted)) {
    const studio = id === 'studio-home' || depth < 5.4;
    return { name:studio ? 'Compact studio apartment' : 'Compact one-bedroom home',
      id:studio ? 'compact-studio' : 'compact-home',
      zones:studio ? [['bath',1.78],['studio',0]] : [['bath',1.78],['bed',2.40],['living',0]] };
  }
  if (id === 'companion-home' && depth < 14.9)
    return { name, id, zones:depth < 12.6
      ? [['kitchen',2.80],['bath',2.00],['bed',2.52],['bed',0]]
      : [['kitchen',2.55],['bath',2.18],['bed',2.54],['living',2.45],['bed',0]] };
  if (program === 'love' && depth < 8.8)
    return { name:id === 'hotel-suite' ? 'Compact hotel suite' : 'Compact play suite',
      id:id === 'hotel-suite' ? 'compact-hotel-suite' : 'compact-play-suite',
      zones:[['bath',1.80],['bed',2.40],[id === 'hotel-suite' ? 'lounge' : 'play-bench',0]] };
  if (id === 'sling-suite' && width < 1.65)
    return { name: 'Compact play suite', id: 'compact-play-suite',
      zones: [...zones.slice(0, -1), ['play-bench', 0]] };
  if (id === 'bunkhouse' && depth > 10.2) {
    const cabins = depth > 13.6 ? 3 : 2;
    return { name, id, zones:[...zones.slice(0,-1),...Array.from({length:cabins},()=>['bunk',2.30]),['breakout',0]] };
  }
  if (id === 'rinse-sauna' || id === 'rinse-steam') {
    if (width < 1.2 || depth < 5.3) {
      const [name,id,zones] = MODULE_PROGRAMME.rinse[1];
      return { name,id,zones };
    }
    const use=zones[0][0], forecourt=[['locker',1.47],['bath',1.64]];
    return { name,id,zones: depth > 8.8 ? [...forecourt,[use,4.2],['lounge',0]] : [...forecourt,[use,0]] };
  }
  return { name, id, zones };
}

// The core holds the services and shared rooms that benefit from permanence.
// These are uses of fitted rooms, with the existing threshold and area.
const CORE_PROGRAMME = {
  love: [
    ['Hotel laundry and linen', 'laundry', 'linen'],
    ['Reception and guest lounge', 'reception', 'lounge'],
    ['Housekeeping and linen store', 'linen', 'laundry'],
    ['Guest dressing salon', 'dressing', 'lounge'],
    ['Private guest lounge', 'lounge', 'dressing']
  ],
  senior: [
    ['Communal kitchen and dining', 'kitchen', 'dining'],
    ['Resident living room', 'lounge', 'dining'],
    ['Care and consultation', 'consult', 'reception'],
    ['Activities and reading room', 'library', 'art'],
    ['Resident laundry', 'laundry', 'linen']
  ],
  day: [
    ['Daycare common room', 'play', 'family'],
    ['Family arrival and cubbies', 'cubbies', 'reception'],
    ['Food preparation and snack room', 'kitchen', 'dining'],
    ['Art and activity room', 'art', 'play'],
    ['Quiet and sensory room', 'nap', 'library']
  ],
  fire: [
    ['Watch office and dispatch', 'dispatch', 'meeting'],
    ['Equipment and gear preparation', 'gear', 'repair'],
    ['Crew kitchen and ready room', 'kitchen', 'lounge'],
    ['Training and briefing room', 'classroom', 'meeting']
  ],
  rinse: [
    ['Water treatment and filtration', 'filters', 'pumps'],
    ['Sampling and monitoring lab', 'lab', 'lab'],
    ['Public water classroom', 'classroom', 'exhibit'],
    ['Propagation and seed bank', 'grow', 'lab'],
    ['Heat recovery plant', 'pumps', 'gear'],
    ['Canal interpretation gallery', 'exhibit', 'library'],
    ['Materials and repair workshop', 'repair', 'storage'],
    ['Hands-on water play', 'water-play', 'family'],
    ['Hydrology and mapping studio', 'dispatch', 'classroom']
  ]
};

const coreProgrammeCache = new WeakMap();

function coreProgrammePlans(model) {
  if (coreProgrammeCache.has(model)) return coreProgrammeCache.get(model);
  const details = new Map(), center = room => (room.start + room.end) / 2,
    care = [DAYCARE, SENIOR_CARE];
  // Neighbouring care rooms can share a staffed commons when they meet the
  // same stretch of corridor or an existing shared lobby. The owner stays in
  // the area schedule and either programme keeps a route from the public ring.
  if (!model.separateCareProgrammes) {
    const pairs = model.rooms.filter(room => room.id === DAYCARE).flatMap(day =>
      model.rooms.filter(senior => senior.id === SENIOR_CARE && senior.f === day.f).flatMap(senior => {
        const near = angDist(center(day), center(senior)) * (day.r + day.R) / 2,
          lobby = day.sharedLobby && senior.sharedLobby &&
            day.sharedLobby.id != null && day.sharedLobby.id === senior.sharedLobby.id;
        const commonCorridor = day.band === senior.band &&
          Boolean(day.facadeFacing) === Boolean(senior.facadeFacing);
        return lobby || near <= 15 && commonCorridor ? [{ day, near }] : [];
      }));
    // A module can share the commons when the room can open directly onto its corridor.
    // Keep the existing side door if Senior Care also has a lobby with another programme.
    const besideDock = model.rooms.filter(room => care.includes(room.id) && !room.facadeFacing &&
      room.band === model.bandN - 1).flatMap(room => model.slots.flatMap(slot => {
        if (slot.blocked || slot.siteCanalLookout || !care.includes(slot.p) || slot.p === room.id || slot.f !== room.f) return [];
        const angle = center(room), distance = angDist(slot.angle, angle) * (room.R + model.R) / 2, half = 0.64 / room.R,
          publicApproach = distance < 12 && model.circulation.regions.some(q => q.f === room.f && q.kind === 'outer' &&
            Math.abs(q.r - room.R) < 1e-5 && q.R - q.r >= 1.2 &&
            [angle, angle - TAU, angle + TAU].some(a => a - half >= q.start && a + half <= q.end));
        return publicApproach ? [{ room, distance }] : [];
      }));
    const byDock = besideDock.sort((a,b) => a.distance - b.distance)[0]?.room,
      commons = pairs.sort((a,b) => a.near - b.near)[0]?.day ?? byDock;
    if (commons) details.set(commons,
      { name: 'Daycare and Senior Care commons', use: 'commons', secondary: 'dining', serves: care,
        directEntry: commons === byDock && Boolean(commons.sharedLobby) });
  }
  for (const [p, {id}] of PROGRAMS.entries()) {
    const rooms = model.rooms.filter(room => room.id === p && !details.has(room)).sort((a,b) => a.f - b.f || center(a) - center(b));
    let index = 0;
    // Keep the first treatment room and the slide landings. Assign sealed
    // recovery rooms to fitted spaces near the atrium's warm service routes.
    if (id==='rinse') {
      const study=rooms.filter(q=>!q.slideLanding).slice(2).filter(q=>q.R-q.r>3.45 && (q.end-q.start)*q.r>4.0)
        .sort((a,b)=>a.r-b.r || a.f-b.f),
        uses=[['Heat-recovery sauna','sauna'],['Heat-recovery steam room','steam']];
      for(const [i,[name,use]] of uses.entries()) if (study[i])
        details.set(study[i],{name,use,secondary:use});
    }
    for (const room of rooms) {
      if (details.has(room)) continue;
      if (room.slideLanding && id === 'rinse') {
        const upper = model.feature.slide?.startFloor === room.f;
        details.set(room, {name: upper ? 'Waterslide launch room' : 'Waterslide receiving pool', use: upper ? 'slide-launch' : 'slide-pool'});
        continue;
      }
      const [name, use, secondary] = CORE_PROGRAMME[id][index++ % CORE_PROGRAMME[id].length];
      details.set(room, { name, use, secondary });
    }
  }
  coreProgrammeCache.set(model, details);
  return details;
}

function additionalProgrammeDoors(model) {
  return [...coreProgrammePlans(model)].flatMap(([room, detail]) => {
    if (!detail.directEntry) return [];
    const { r, angle, width } = coreRoomCorridorDoor(room);
    return [{ f: room.f, r, angle, program: room.id, kind: 'separate', width }];
  });
}

// A canal wing, laundry or suite in the schedule refers to a fitted space
// in this project variation. Count shared rooms only in their owning programme.
function programmeInteriorSchedule(model, assignments) {
  const core = coreProgrammePlans(model), seed = model.seed ?? 606;
  return PROGRAMS.map((program, p) => {
    const rooms = [...core].flatMap(([room, detail]) => room.id === p || detail.serves?.includes(p) ? [detail.name] : []),
      cassettes = model.slots.flatMap(slot => !slot.blocked && !slot.siteCanalLookout && slot.p === p
        ? [furnishedModulePlan(model, slot, assignments, seed).roomName] : []);
    if (program.id === 'rinse') {
      if (rinsePathrooms(model).size) rooms.unshift('Public all-gender washrooms');
      if (model.greenhouse) rooms.unshift('Biofiltration atrium');
    }
    if (program.id === 'fire' && model.marineHall) rooms.unshift('Canal slips, quay and workshop');
    return { program, rooms: [...new Set(rooms)], cassettes: [...new Set(cassettes)] };
  });
}
