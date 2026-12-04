'use strict';

// A module occupies a standard dock. Its enclosure can stop short of the end
// of the chassis, leaving the rest of the docking bay as a private terrace.
const MODULE_CASSETTE_DEPTH = 0.18;
const MODULE_SIMILARITY = { rinse: 87, love: 40, fire: 88, day: 15, senior: 10 };
const PROGRAM_MODULE_FORM = {
  rinse: 'vault', love: 'saltbox', fire: 'flat', day: 'gable', senior: 'hip', retail: 'shed', unused: 'bevel'
};
const MODULE_FINISHES = [
  'cedar', 'charred-wood', 'thermo-wood', 'plywood', 'vinyl', 'stucco', 'painted-tin', 'trailer-aluminum',
  'corrugated', 'zinc', 'fiber-cement', 'recycled-composite', 'cork-panel', 'weathering-steel',
  'polycarbonate', 'insulated-panel', 'perforated-aluminum', 'timber-cassettes', 'exposed-clt',
  'board-batten', 'larch-lap', 'reclaimed-boards', 'cedar-shingles', 'metal-shingles', 'tin-shingles'
];
const MODULE_DETAILS = ['shutters', 'screen', 'vents', 'frames', 'frames'];
const MODULE_STRUCTURE_BY_FINISH = {
  'log-siding': ['stacked-timber'], 'exposed-clt': ['clt'],
  'timber-cassettes': ['clt', 'wood-stud', 'glulam'],
  'trailer-aluminum': ['aluminum-truss', 'light-steel'],
  corrugated: ['steel-tube', 'light-steel'], 'insulated-panel': ['steel-frame', 'steel-tube'],
  polycarbonate: ['glulam', 'steel-frame'], 'weathering-steel': ['steel-tube', 'steel-frame']
};
const MODULE_WINDOW_STYLES = ['ribbon', 'punched', 'portholes', 'picture', 'clerestory', 'paired'];
const MODULE_COLOURS = [
  ['#bbc5bc', '#275b54'], ['#eddfc2', '#a4523c'], ['#a2b2bd', '#294d67'], ['#e2dad9', '#684663'],
  ['#d6af68', '#664e41'], ['#ceb0a7', '#7b414a'], ['#5b7565', '#ccb888'], ['#e4decb', '#696d45'],
  ['#9db8b1', '#23575f'], ['#d8cdab', '#964b36'], ['#91744f', '#e4d5b9'], ['#a9a1ad', '#5c6478']
];
const MODULE_PATIO_DOORS = ['hinged', 'half-glazed', 'french', 'sliding', 'solid'];
// Vehicle shells give the reuse study a recognizable origin. Each precedent is
// dimensioned with room for the ring-side connection on the common chassis.
const MODULE_VEHICLE_RETROFITS = [
  { id: 'rail-coach', name: 'Railway coach section', form: 'streamliner', length: 18, shell: 17.0,
    width: 3.02, eave: 2.65, crown: 3.34, finish: 'trailer-aluminum', window: 'ribbon',
    colors: ['#b7c6c5', '#535c57'], pitch: 1.66, glass: 1.24 },
  { id: 'c-train', name: 'CTrain car segment', form: 'bevel', length: 13.5, shell: 12.6,
    width: 2.67, eave: 2.76, crown: 3.26, finish: 'painted-tin', window: 'paired',
    colors: ['#dcd9ca', '#aa5149'], pitch: 1.73, glass: 1.27 },
  { id: 'school-bus', name: 'School bus retrofit', form: 'vault', length: 13.5, shell: 12.3,
    width: 2.53, eave: 2.67, crown: 3.18, finish: 'painted-tin', window: 'ribbon',
    colors: ['#d6a550', '#58564b'], pitch: 1.11, glass: 0.81 },
  { id: 'motorhome', name: 'Motorhome retrofit', form: 'stepped', length: 9, shell: 8.35,
    width: 2.64, eave: 2.70, crown: 3.26, finish: 'vinyl', window: 'picture',
    colors: ['#ddd6bd', '#766b61'], pitch: 1.95, glass: 1.18 },
  { id: 'motorcoach', name: 'Intercity bus retrofit', form: 'bevel', length: 13.5, shell: 12.75,
    width: 2.57, eave: 2.77, crown: 3.43, finish: 'trailer-aluminum', window: 'ribbon',
    colors: ['#a9b6ab', '#415b55'], pitch: 1.72, glass: 1.39 }
];

function moduleSimilarity(assignments, program) {
  const value = assignments?.moduleDesign?.similarity?.[program];
  return Number.isFinite(value) ? clamp(value, 0, 100) : MODULE_SIMILARITY[program] ?? 60;
}

function dockDesignSeed(seed, slot) {
  return (seed ^ Math.imul(slot.f + 1, 0x1b873593) ^ Math.imul(slot.j + 1, 0x85ebca6b)) >>> 0;
}

// Let a programme share size and silhouette before finish and glazing converge.
// Lower similarity leaves room for the choices of individual owners and builders.
function moduleMaterialSelection(model, slot, assignments, seed) {
  const retail = slot.p === EMPTY,
    scope = retail ? 'commercial' : 'module',
    key = materialSlotKey(model, slot),
    assigned = new Set(),
    values = materialValues(assignments, scope, retail ? null : slot.p, retail ? null : key, assigned),
    program = retail ? 'retail' : P[slot.p].id,
    settings = assignments.moduleDesign,
    unique = settings?.enabled === true,
    localSeed = dockDesignSeed(seed, slot),
    similarity = moduleSimilarity(assignments, program) / 100,
    commonSeed = (seed ^ Math.imul(slot.p + 3, 0x7feb352d)) >>> 0,
    roll = random(localSeed ^ 0x5aeb1e73),
    formAgreement = 1 - (1 - Math.min(similarity / 0.68, 1)) ** 1.55,
    finishAgreement = similarity ** 2.65,
    followsForm = roll() < formAgreement,
    followsFinish = roll() < finishAgreement,
    choose = (list, sample) => list[Math.floor(sample() * list.length)],
    localForm = choose(MODULE_FORM_KINDS, roll),
    salvage = random(localSeed ^ 0x7f7ac021),
    retrofit = unique && !followsForm && settings?.retrofits !== false && salvage() < 0.35
      ? choose(MODULE_VEHICLE_RETROFITS, salvage) : null,
    kind = retrofit?.form ?? (!unique ? 'flat' : followsForm ? PROGRAM_MODULE_FORM[program] : localForm),
    formSample = random((followsForm || !unique ? commonSeed : localSeed) ^ 0x71023be3),
    amount = formSample(),
    length = retrofit?.length ?? (!unique || followsForm && ['rinse', 'fire', 'retail', 'unused'].includes(program)
      ? MODULE.depth : amount < 0.29 ? 9 : amount < 0.60 ? 13.5 : MODULE.depth),
    roofHand = random(localSeed ^ 0xc12c3703)() < 0.5 ? -1 : 1,
    form = moduleEnvelope(kind, length, formSample, unique, roofHand, retrofit),
    style = random((followsFinish || !unique ? commonSeed : localSeed) ^ 0x4d69fe61),
    materialRoll = style(),
    generatedFinish = kind === 'cabin' ? 'log-siding' : kind === 'streamliner' && materialRoll < 0.82
      ? choose(['trailer-aluminum', 'trailer-aluminum', 'painted-tin', 'zinc'], style)
      : choose(MODULE_FINISHES, style),
    broad = formSample(),
    detail = unique ? choose(MODULE_DETAILS, style) : 'frames',
    windowStyle = !unique || kind === 'cabin' ? 'punched' : choose(MODULE_WINDOW_STYLES, style),
    palette = choose(MODULE_COLOURS, style),
    tint = unique && !followsFinish ? 0.91 + style() * 0.19 : 1,
    paintIndex = unique ? Math.floor(style() * 31) : slot.j + 2 * slot.f + seed,
    shade = unique && style() < 0.52 && kind !== 'streamliner'
      ? choose(['awning', 'visor', 'louvers'], style) : null,
    patioDoor = !unique ? 'sliding' : kind === 'cabin' ? choose(['half-glazed', 'solid'], style) : choose(MODULE_PATIO_DOORS, style),
    skylight = unique && !retrofit && style() < 0.38 ? moduleSkylight(form, style) : null,
    fittedSkylight = settings?.skylights === false ? null : skylight,
    sun = random(localSeed ^ 0x291e758c),
    solar = unique && settings?.solar !== false && sun() < 0.67 ? moduleSolarFit(form, fittedSkylight, slot, model, sun) : [];
  // Preserve individual overrides. The shared finish inherits the current
  // palette assignment, with the remaining units exploring lightweight skins.
  if (unique && (!followsFinish || retrofit) && !assignments['module:' + key]?.facade) values.facade = retrofit?.finish ?? generatedFinish;
  if (unique && !followsFinish && !assigned.has('structure')) {
    const timber = EXTERIOR_FINISHES[values.facade].group === 'Timber and plant-based';
    values.structure = choose(MODULE_STRUCTURE_BY_FINISH[values.facade] ?? (timber
      ? ['wood-stud', 'wood-stud', 'lvl-box', 'glulam', 'clt'] : ['wood-stud', 'light-steel', 'steel-frame']), style);
  }
  if (retrofit && !assigned.has('structure')) values.structure = 'steel-tube';
  return {
    values, program, unique, form, length, broad, detail, windowStyle: retrofit?.window ?? windowStyle,
    palette: retrofit?.colors ?? palette, tint, paintIndex, patioDoor, retrofit,
    shade: settings?.windowShades === false || retrofit ? null : shade,
    skylight: fittedSkylight, solar,
    finishSeed: unique && followsFinish ? commonSeed : localSeed
  };
}

// Rank usable roof facets by their site bearing and capacity. The panel rows
// share the roof with skylights and stay within the removable module envelope.
function moduleSolarFit(form, skylight, slot, model, rng) {
  const heading = slot.angle + (model.sitePlan?.angle ?? model.siteGeometry?.angle ?? 0),
    southern = -Math.sin(heading), band = rng() < 0.42 ? 0.48 : 0.62,
    from = form.kind === 'hip' ? 1.32 : 0.72,
    to = Math.min(form.length - Math.max(0.55, form.nose), form.kind === 'stepped' ? form.length * 0.54 : form.length - 1.48),
    facets = form.profile.slice(1).flatMap(([b,h], i) => {
      const [a,y] = form.profile[i], width = (b-a)*form.half, tilt = Math.atan2(Math.abs(h-y),width);
      if (width < (form.kind === 'streamliner' ? 0.37 : 0.62) || tilt > 0.92) return [];
      const left = a + (b-a)*0.10, right = a + (b-a)*(width > 2.5 ? 0.75 : 0.92),
        height = u => y + (h-y) * (u-a)/(b-a),
        horizontalNormal = Math.sign(y-h),
        azimuth = heading + (horizontalNormal < 0 ? Math.PI : 0),
        southing = -Math.cos(azimuth), orientation = 0.78 + Math.sin(tilt)*southing*0.42,
        rooms = Math.max(1,Math.floor((to-from)*band / 1.53)),
        candidates = Array.from({length:rooms+3}, (_,j) => {
          const start = from+j*1.51, end = start+1.42;
          if (end > to || skylight?.facet === i && end > skylight.start-0.13 && start < skylight.end+0.13) return null;
          const high = Math.max(...[left,right].flatMap(u => [start,end].map(at => moduleRoofAt(form,height(u),at))));
          return high + 0.022 <= MODULE.height + 1e-6 ?
            {left,right,start,end,tilt,azimuth,edge:[height(left),height(right)],
              area:(end-start)*(right-left)*form.half / Math.cos(tilt)} : null;
        }).filter(Boolean).slice(0,rooms);
      const score = orientation + 0.08*southern + 0.035*Math.min(6,candidates.reduce((sum,p)=>sum+p.area,0));
      return candidates.length ? [{score,candidates}] : [];
    });
  return facets.sort((a,b)=>b.score-a.score)[0]?.candidates ?? [];
}

function moduleSkylight(form, sample) {
  if (!['flat', 'gable', 'shed', 'saltbox', 'cabin', 'butterfly'].includes(form.kind)) return null;
  const facets = [];
  for (let i = 0; i < form.profile.length - 1; i++) {
    const [a] = form.profile[i], [b] = form.profile[i + 1];
    if (b - a < 0.58) continue;
    const half = Math.min(0.23, (b - a) * 0.27), center = (a + b) / 2;
    facets.push({ facet: i, left: center - half, right: center + half });
  }
  if (!facets.length) return null;
  const opening = facets[Math.floor(sample() * facets.length)], { facet, left, right } = opening,
    [[a, y], [b, h]] = form.profile.slice(facet, facet + 2),
    rise = [left, right].map((u) => y + (h - y) * (u - a) / (b - a)),
    lift = Math.min(0.055, MODULE.height - Math.max(...rise));
  const start = (0.39 + sample() * 0.18) * form.length;
  return { ...opening, start, end: start + 1.26, lift };
}

// A common threshold and side aisle organize very different interiors. Place
// compact services near the ring and give the remaining span to the main use.
function furnishedModulePlan(model, slot, assignments, seed, tipBalcony = false, fixedShell = null) {
  const inherited = moduleMaterialSelection(model, slot, assignments, seed),
    design = fixedShell ? { ...inherited, ...fixedShell, values:{...inherited.values,...fixedShell.values},
      retrofit:null,skylight:null,solar:[],shade:null,windowStyle:'paired',detail:'frames',
      form:moduleEnvelope(fixedShell.roof,fixedShell.length,random(dockDesignSeed(seed,slot)),true,1) } : inherited,
    { program, length, form, unique, broad, windowStyle, retrofit } = design,
    doorWidth = DOCK_ENTRY.width + 2 * DOCK_ENTRY.jamb,
    doorHeight = DOCK_ENTRY.finish + DOCK_ENTRY.height + DOCK_ENTRY.header,
    wall = design.values.structure === 'stacked-timber' ? 0.23 : form.kind === 'streamliner' ? 0.15 : form.kind === 'hip' ? 0.26 : 0.18,
    endOfRooms = length - Math.max(wall + 0.06, form.nose + 0.12),
    // Narrow reused shells still keep one continuous aisle from the common threshold.
    inside = moduleHalfAt(form, endOfRooms) - wall,
    aisleEdge = -inside + (retrofit ? 0.86 : 1.18),
    entry = Math.max(DOCK_ENTRY.landing, retrofit ? length - retrofit.shell + 0.48 : 0),
    interior = fixedShell?.interior ?? cassetteProgramme(model, slot, program, seed,
      inside - aisleEdge - 0.18, endOfRooms - entry, retrofit);
  let start = entry;
  const fixedSpan = interior.zones.reduce((total,[,size]) => total+size,0),
    scale = fixedSpan ? Math.min(1,Math.max(0.12,(endOfRooms-entry-1.64)/fixedSpan)) : 1,
    zones = interior.zones.map(([use, size]) => {
    const end = size ? start + size*scale : endOfRooms;
    const zone = { use, start, end, label:MODULE_ROOM_LABELS[use] ?? use };
    start = end;
    return zone;
  });
  const privateZones = ['bath', 'wc', 'bed', 'bunk', 'office', 'meeting', 'quiet', 'quiet-nook', 'nap', 'treatment', 'storage', 'sauna', 'steam'];
  for (const [i, zone] of zones.entries()) {
    zone.partition = privateZones.includes(zone.use);
    zone.closeStart = zone.partition && !zones[i - 1]?.partition;
    zone.closeEnd = zone.partition && i < zones.length - 1;
    if (zone.partition) {
      const depth = zone.end-zone.start, width = Math.min(0.91,depth-0.16),
        opening = Math.max(0, Math.min(0.67,depth*0.46));
      zone.door = { along:zone.start+opening,width,
        sliding:['bed','bunk','wc','nap','storage','quiet-nook'].includes(zone.use) || inside-aisleEdge < 1.65 };
    }
  }
  const patio = !fixedShell && length < MODULE.depth;
  const sideWindows = (side) => {
    if (design.retrofit) {
      const { id, pitch, glass, shell } = design.retrofit, start = length - shell + 0.68,
        end = length - Math.max(0.73, form.nose + 0.17), count = Math.max(2, Math.floor((end - start) / pitch));
      return Array.from({ length: count }, (_, i) => {
        const center = start + (i + 0.5) * (end - start) / count,
          zone = zones.find(({ start, end }) => center >= start && center <= end),
          privateRoom = program === 'love' || ['bath', 'wc', 'locker', 'bed', 'nap', 'sauna', 'steam'].includes(zone?.use),
          top = Math.min(form.eave - 0.12, id === 'school-bus' ? 2.39 : 2.47);
        return { center, width: privateRoom ? glass * 0.52 : glass, top, private: privateRoom,
          bottom: top - (privateRoom ? 0.48 : id === 'school-bus' ? 0.74 : 1.13),
          shape: id === 'school-bus' || id === 'c-train' ? 'square' : 'rounded', mullion: id === 'c-train' };
      });
    }
    // A fully matched facade family retains its window rhythm as the room uses change.
    const glazingZones = unique && moduleSimilarity(assignments, program) < 100 ? zones : Array.from({ length: 4 }, (_, i) => ({
      start:entry + i * (endOfRooms - entry) / 4, end:entry + (i + 1) * (endOfRooms - entry) / 4,
      use: i === 0 ? 'bath' : 'living'
    }));
    return glazingZones.flatMap((zone, i) => {
      // Keep glazing in front of the furnishings it serves and out of the
      // curved tail. A private room still gets a raised sill.
      if (side < 0 && zone.partition && (i + Number(broad > 0.5)) % 2 === 0 && windowStyle !== 'portholes') return [];
      const end = Math.min(zone.end, length - Math.max(wall + 0.05, form.nose)), distance = end - zone.start;
      if (distance < 0.72) return [];
      const privateRoom = program === 'love' || ['bath', 'wc', 'locker', 'bed', 'nap', 'sauna', 'steam'].includes(zone.use),
        high = privateRoom || windowStyle === 'clerestory',
        publicRoom = !zone.partition,
        spacing = { ribbon: 3.65, punched: 2.35, portholes: 1.70, picture: 4.2, clerestory: 2.70, paired: 2.2 },
        count = Math.max(1, Math.floor(distance / spacing[windowStyle])),
        styleWidth = { ribbon: 2.68, punched: 1.25, portholes: 0.91, picture: 2.36, clerestory: 1.74, paired: 1.48 },
        width = Math.min(distance / count - 0.42, styleWidth[windowStyle] * (high ? 0.62 : publicRoom ? 1 : 0.84)),
        top = Math.min(form.eave - 0.14, high ? 2.39 : windowStyle === 'picture' ? 2.54 : 2.44),
        shape = windowStyle === 'portholes' ? 'round' : form.kind === 'streamliner' || windowStyle === 'ribbon' ? 'rounded' : 'square',
        bottom = top - (high ? 0.42 : shape === 'round' ? Math.min(0.88, width) : windowStyle === 'ribbon' ? 0.72 : publicRoom ? 1.36 : 1.08);
      return Array.from({ length: count }, (_, j) => ({
        center: zone.start + (j + 0.5) * distance / count, width,
        bottom, top, shape, private: privateRoom, mullion: windowStyle === 'paired' || windowStyle === 'picture' || width > 2.05
      }));
    });
  };
  const balcony = !fixedShell && !patio && (tipBalcony || unique && ['day', 'love', 'senior'].includes(program) && broad < 0.27);
  const endHalf = moduleHalfAt(form, length),
    door = Math.min(doorHeight, form.eave - 0.07),
    patioWidth = design.patioDoor === 'sliding' && unique ? 1.65 : design.patioDoor === 'french' ? 1.40 : 1.15,
    endWindow = { center: 0, width: Math.min(2.35, 1.44 * endHalf), bottom: 0.85,
      top: Math.min(form.eave - 0.135, 2.44), private: program === 'love', shape: form.kind === 'streamliner' ? 'rounded' : 'square' };
  return {
    ...design, wall, inside, aisleEdge, patio, balcony, doorWidth, doorHeight, zones, entry,
    use: interior.id, roomName: interior.name,
    roof: form.kind, ceiling: form.eave,
    sideWindows: [-1, 1].map(sideWindows),
    endOpening: patio || balcony
      ? { center: Math.max(-endHalf + patioWidth / 2 + 0.045, patio ? -1.05 : -0.85), width: patioWidth,
        bottom: 0, top: door, door: true, private: program === 'love', doorStyle: design.patioDoor }
      : endWindow
  };
}

// Report what gets enclosed and what becomes terrace against the nominal bay allowance.
function realizedModuleEnclosure(model, assignments, seed) {
  let enclosed = 0, terraces = 0, short = 0, nominal = 0;
  for (const slot of model.slots) {
    if (slot.blocked || slot.p === EMPTY && slot.use !== 'retail') continue;
    const { length, form } = moduleMaterialSelection(model, slot, assignments, seed);
    enclosed += form.area;
    nominal += MODULE.area;
    terraces += (MODULE.depth - length) * MODULE.width;
    if (length < MODULE.depth) short++;
  }
  return { enclosed, terraces, short, unenclosed: nominal - enclosed };
}
