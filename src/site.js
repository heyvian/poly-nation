'use strict';

// The footprint stays in PDF coordinates while the survey landmarks register the sheets to the DEM.
const siteWorkspace = (() => {
  const panel = $('sitePhase'),
    canvas = $('siteCanvas'),
    plan = $('sitePlacementPlan'),
    footprint = $('siteFootprint'),
    condition = $('siteCondition'),
    depth = $('siteCanalDepth'),
    waterToggle = $('siteShowWater'),
    subgradeField = $('siteSubgradeField'), subgradeTarget = $('siteSubgradeTarget'), subgradeHeight = $('siteSubgradeHeight'), subgradeValue = $('siteSubgradeValue'),
    contours = $('siteContours'),
    bearing = $('siteBearing'),
    grade = $('siteGrade'),
    lookout = $('siteCanalLookout'),
    boatCapacity = $('siteBoatCapacity'),
    linkDesign = $('siteLinkDesign'),
    load = $('loadSite'),
    sourcePicker = $('sitePlanSource'),
    status = $('siteStatus'),
    dataStatus = $('siteWaterStatus'),
    registrationStatus = $('siteRegistration'),
    attractionTool = $('siteAttractionTool'), placedObjects = $('sitePlacedObjects'), plazaType = $('sitePlazaType'), animationToggle = $('siteAnimateAttractions'),
    season = $('siteSeason'), weather = $('siteWeather'), weatherPickers = [weather,$('renderWeather'),$('exploreWeather')],
    sunDate = $('siteSunDate'), sunTime = $('siteSunTime'), visitors = $('siteVisitors'),
    landmarkStatus = $('siteLandmarkStatus'),
    landmarkFields = ['siteLandmarkPumpTop', 'siteLandmarkPumpSouth', 'siteLandmarkGreyhound'].map($),
    defaultLandmarks = WEST_VILLAGE_LANDMARKS.map(({ gps }) => gps),
    defaultRegistration = westVillageLandmarkRegistration(defaultLandmarks) ?? WEST_VILLAGE_NOMINAL,
    massingControls = [
      [linkDesign, $('designSiteLink')],
      [bearing, $('designSiteBearing')],
      [grade, $('designSiteGrade')],
      [condition, $('designSiteCondition')],
      [depth, $('designSiteDepth')],
      [lookout, $('designSiteLookout')],
      [boatCapacity, $('designSiteBoatCapacity')]
    ],
    key = 'poly-nation-west-village-v1',
    terrainKey = 'poly-nation-west-village-terrain-v1',
    supportCache = new WeakMap(),
    view = { az: -0.84, el: 0.57, zoom: 1, pan: 0, panX: 0 },
    { frame, limits, defaultPin, parcel, terrainCentre, terrainSize, sources } = WEST_VILLAGE_PLAN;
  let pin = [...defaultPin],
    landmarks = defaultLandmarks,
    registration = defaultRegistration,
    terrain = null,
    surface = null,
    directions = null,
    terrainError = '',
    mode = 'plan',
    revision = 0,
    renderRevision = 0,
    assembly = null,
    assemblyOptions = null,
    scene = null,
    building = null,
    signature = '',
    context = null,
    renderer = null,
    fallback = null,
    design = null,
    lastDesign = null;
  let focusBuilding = false, terrainNeedsFit = true, importedCamera = false, freightPin = null, districtWalk = null;
  let cutStudy = null, subgradeOffset = null, terrainRequest = null;
  const initialAttractions = () => ({ wheel:[350,321],coasters:[],swings:[],docks:[],bumpers:[],forests:[],plazas:[] });
  let attractions = initialAttractions(), placementDraft = [], coasterPins = [], attractionNotice = '',
    selectedObject = '', movingObject = null, attractionCache = null,
    wheelOBJ = null, wheelDrag = null, planPointer = null, suppressAttractionClick = false, attractionMotion = null, attractionTime = 0,
    editorBusy = false, editorRevision = 0, undoObjectEdit = null;

  const compass = $('siteAxoCompass'), northArrow = $('siteNorthArrow'),
    directionsFromNorth = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'],
    compassLabels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    compassButtons = [];
  let compassAzimuth, compassElevation;
  [7, 0, 1, 6, 2, 5, 4, 3].forEach(index => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = compassLabels[index];
    button.setAttribute('aria-label', 'View from ' + directionsFromNorth[index].toLowerCase());
    button.onclick = () => {
      view.az = Math.PI / 2 + index * Math.PI / 4;
      if (view.el < 0.10 || view.el > 1.30) view.el = 0.57;
      present();
    };
    compass.append(button);
    compassButtons[index] = button;
  });

  sourcePicker.value = 'combined';
  plazaType.replaceChildren(...Object.entries(SITE_PLAZA_TYPES).map(([value, title]) => new Option(title, value)));
  const fields = { swing: 'swings', dock: 'docks', bumper: 'bumpers', coaster: 'coasters', juniper: 'forests', plaza: 'plazas' };
  const coasterInversions = $('siteCoasterInversions'), pinKind = $('siteCoasterPinKind'),
    drawingTools = new Set(['coaster','coaster-line','coaster-track','juniper']),
    placementLimits = { wheel:1,freight:1,coaster:5,plaza:18,swing:8,dock:12,bumper:5,juniper:12 };
  const validSitePoint = (point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) &&
    point[0] >= frame[0] && point[0] <= frame[0] + frame[2] && point[1] >= frame[1] && point[1] <= frame[1] + frame[3];
  // Coasters can study the district across a parcel line. The building pin and grove still use Parcel 4.
  const drawingBoundary = tool => tool === 'juniper' ? westVillageInside : validSitePoint;
  function isCoasterLine(tool) {
    if (tool === 'coaster-line') return true;
    if (tool !== 'coaster' || placementDraft.length < 2) return false;
    const ends = [placementDraft[0], placementDraft.at(-1)], tolerance = 3 / westVillageScale(registration);
    return placementDraft.length === 2 ||
      (placementDraft.every(point => canalWalkDistance(point, ends).distance < tolerance) &&
        !siteValidPlacementOutline(placementDraft, drawingBoundary(tool)));
  }
  function validDraft(tool, line) {
    const contains = drawingBoundary(tool);
    if (tool === 'coaster-track') return placementDraft.length >= 3 &&
      placementDraft.every(contains) && placementDraft.reduce((length,point,i) =>
        length+Math.hypot(...sub(point,placementDraft[(i+1)%placementDraft.length])),0)*westVillageScale(registration) >= 45;
    return line ? placementDraft.length >= 2 &&
      placementDraft.slice(1).every((point,i) => sitePlacementSegmentInside(placementDraft[i],point,contains)) :
      siteValidPlacementOutline(placementDraft, contains);
  }

  function syncWeatherControls() {
    const key = siteWeatherKey(weather.value), winter = season.value === 'winter';
    for (const picker of weatherPickers) {
      if (!picker.options.length)
        picker.replaceChildren(...Object.keys(SITE_WEATHER).map(id => new Option(siteWeatherLabel(id,winter),id)));
      picker.options[picker.options.length-1].text = siteWeatherLabel('precipitation',winter);
      picker.value = key;
    }
  }

  syncWeatherControls();
  for (const picker of weatherPickers) picker.onchange = () => {
    weather.value = siteWeatherKey(picker.value);
    syncWeatherControls();
    applyDaylight(false);
    save();
    document.dispatchEvent(new Event('west-village-weather'));
  };

  function applySiteSettings(saved) {
    directions = null;
    pin = validSitePoint(saved.pin) && westVillageInside(saved.pin) ? saved.pin : [...defaultPin];
    if (validSitePoint(saved.pin) && !westVillageInside(saved.pin))
      directions = 'The saved pin was outside Parcel 4. The current pin starts inside Parcel 4.';
    condition.value = saved.condition === 'existing' ? 'existing' : 'proposed';
    season.value = saved.season === 'winter' ? 'winter' : 'summer';
    weather.value = siteWeatherKey(saved.weather);
    syncWeatherControls();
    sunDate.value = /^\d{4}-\d{2}-\d{2}$/.test(saved.sunDate ?? '') ? saved.sunDate : sunDate.defaultValue;
    sunTime.value = Number.isFinite(saved.sunTime) ? clamp(saved.sunTime, 0, 1435) : sunTime.defaultValue;
    animationToggle.checked = saved.motion !== false;
    visitors.value = Number.isFinite(saved.visitors) ? clamp(Math.round(saved.visitors), 0, 160) : visitors.defaultValue;
    sourcePicker.value = Object.hasOwn(sources, saved.plan) ? saved.plan : 'combined';
    depth.value = clamp(Number(saved.depth) || 2, 0.5, 8);
    bearing.value = mod(Number(saved.bearing) || 0, 360);
    grade.value = clamp(Number(saved.grade) || 0, -20, 20);
    lookout.value = ['outdoor', 'both'].includes(saved.lookout) ? saved.lookout : 'atrium';
    boatCapacity.value = Number(saved.boatCapacity) === 6 ? '6' : '3';
    linkDesign.checked = saved.linkDesign !== false;
    contours.checked = saved.contours !== false;
    waterToggle.checked = saved.water !== false;
    mode = ['terrain', 'subgrade'].includes(saved.mode) ? saved.mode : 'plan';
    subgradeTarget.value = saved.subgradeTarget === 'rinse' ? 'rinse' : 'firehall';
    subgradeOffset = Number.isFinite(saved.subgradeOffset) ? saved.subgradeOffset : null;
    if (mode === 'subgrade') Object.assign(view, SITE_SUBGRADE_CAMERA);
    freightPin = validSitePoint(saved.freightPin) ? saved.freightPin : null;
    const placed = saved.attractions;
    if (placed) {
      const points = (items, count) => Array.isArray(items) ? items.filter(validSitePoint).slice(0, count) : [],
        outlines = (items, count) => Array.isArray(items) ? items.filter(Array.isArray)
          .map(outline => points(outline, 50)).filter(outline => outline.length >= 3).slice(0, count) : [],
        coasterEntries = (Array.isArray(placed.coasters) ? placed.coasters : [placed.coaster])
          .map((outline,i)=>({ outline:points(outline,COASTER_SKETCH_LIMIT), design:readCoasterDesign(placed.coasterDesigns?.[i],validSitePoint) }))
          .filter(({outline})=>outline.length >= 3).slice(0,5);
      attractions = {
        wheel: validSitePoint(placed.wheel) ? placed.wheel : null,
        coasters: coasterEntries.map(({outline})=>outline),
        ...(coasterEntries.some(({design})=>design) && { coasterDesigns:coasterEntries.map(({design})=>design) }),
        plazas: Array.isArray(placed.plazas) ? placed.plazas.filter(item => validSitePoint(item?.point))
          .map(({ point, type }) => ({ point, type: Object.hasOwn(SITE_PLAZA_TYPES, type) ? type : 'auto' })).slice(0, 18) : [],
        swings: points(placed.swings, 8),
        docks: points(placed.docks, 12),
        bumpers: points(placed.bumpers, 5),
        forests: outlines(placed.forests, 12)
      };
    } else attractions = initialAttractions();
    const fit = westVillageLandmarkRegistration(saved.landmarks);
    landmarks = fit ? saved.landmarks : defaultLandmarks;
    registration = fit ?? defaultRegistration;
  }

  function readSiteTerrain(sample) {
    if (!sample || ![17, 81].includes(sample.count) || !Number.isFinite(sample.datum) || sample.datum < -500 || sample.datum > 9000 ||
      !Array.isArray(sample.elevations) || sample.elevations.length !== sample.count ** 2 ||
      !sample.elevations.every(height => Number.isFinite(height) && height > -500 && height < 9000)) return null;
    const { count, elevations, datum, provider } = sample;
    return { count, elevations, datum, provider: typeof provider === 'string' ? provider.slice(0,100) : 'Saved terrain',
      location: terrainCentre, size: terrainSize, fromCache: true };
  }

  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved) applySiteSettings(saved);
    else {
      // The former GPS form accepted arbitrary sites. Keep a prior pin if it belongs to this parcel.
      const previous = JSON.parse(localStorage.getItem('poly-nation-site-v1'));
      if (previous) {
        const [latitude, longitude] = (previous.coordinates ?? '').split(',').map(Number);
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          const local = siteCoordinates(terrainCentre).project({ lat: latitude, lon: longitude }),
            migrated = westVillageToPage(local, registration);
          if (westVillageInside(migrated)) pin = migrated;
        }
        contours.checked = previous.contours !== false;
        bearing.value = mod(Number(previous.bearing) || 0, 360);
        grade.value = clamp(Number(previous.grade) || 0, -20, 20);
      }
    }
    terrain = readSiteTerrain(JSON.parse(localStorage.getItem(terrainKey)));
  } catch {
    // Site can also run with browser storage disabled.
  }

  function siteSettings() {
    return { pin, condition: condition.value, plan: sourcePicker.value, mode, landmarks, subgradeOffset, subgradeTarget:subgradeTarget.value,
      depth: depth.value, grade: grade.value, lookout: lookout.value, boatCapacity: Number(boatCapacity.value),
      linkDesign: linkDesign.checked, bearing: bearing.value, contours: contours.checked, water: waterToggle.checked,
      season: season.value, weather: weather.value, sunDate: sunDate.value, sunTime: sunTime.valueAsNumber, motion: animationToggle.checked,
      visitors: visitors.valueAsNumber, freightPin, attractions };
  }

  function terrainSample() {
    if (!terrain) return null;
    const { count, elevations, datum, provider } = terrain;
    return { count, elevations, datum, provider };
  }

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ ...siteSettings(), registration }));
    } catch {
      // Positioning still works when the browser blocks storage.
    }
  }

  function saveTerrain() {
    try {
      localStorage.setItem(terrainKey, JSON.stringify(terrainSample()));
    } catch {
      // Cached live elevations are a convenience for reopening drawings.
    }
  }

  function refreshSurface() {
    surface = terrain
      ? westVillageWaterFromPlan(terrain, registration, condition.value === 'proposed')
      : null;
  }

  function sceneOptions(features = null) {
    return {
      position: westVillageToGround(pin, registration),
      registration,
      grade: clamp(Number(grade.value) || 0, -20, 20),
      bearing: mod(Number(bearing.value) || 0, 360),
      lookout: lookout.value,
      boatCapacity: Number(boatCapacity.value),
      showContours: contours.checked,
      showWater: waterToggle.checked,
      canalDepth: clamp(Number(depth.value) || 2, 0.5, 8),
      water: surface,
      muralCoaster: attractions.coasters[0]?.map(point => westVillageToGround(point, registration)),
      muralSwing: features?.swings.find(Boolean),
      rinseParks: features?.rinseParks ?? [],
      freightHint: freightPin ? westVillageToGround(freightPin, registration) : null
    };
  }

  // Keep one foundation plan per placement so the core, landscape, and drawings share a grade and water datum.
  function supportPlan(model) {
    if (!terrain || !model) return null;
    const options = sceneOptions(), placement = [...options.position, options.grade, options.bearing, options.lookout,
      options.boatCapacity, options.canalDepth, ...(options.freightHint ?? [])].join('/');
    let cached = supportCache.get(model);
    if (cached?.terrain !== terrain || cached.surface !== surface || cached.placement !== placement) {
      const plan = siteFoundationPlan(model, terrain, options);
      cached = { terrain, surface, placement, plan, placed: sitePlacementModel(model, plan) };
      supportCache.set(model, cached);
    }
    return cached.plan;
  }

  function placedModel(model) {
    return supportPlan(model) ? supportCache.get(model).placed : model;
  }

  function subgradeStudy(model, target = 'firehall') {
    const plan = supportPlan(model);
    return plan ? siteSubgradeStudy(model, plan, sceneOptions().canalDepth, target) : null;
  }

  const linked = () => Boolean(terrain && linkDesign.checked);

  // Share the same water extents and module footprint with the foundation study.
  // The fit only needs local measurements. The full site mesh is assembled after allocation.
  function designConstraints() {
    if (!linked()) return null;
    const { position, bearing, grade, canalDepth, boatCapacity, water: districtWater } = sceneOptions(),
      key = [...position, bearing, grade, canalDepth, boatCapacity].join('/');
    if (design?.terrain === terrain && design?.surface === districtWater && design.key === key)
      return design.constraints;
    const angle = bearing * Math.PI / 180,
      cos = Math.cos(angle), sin = Math.sin(angle),
      ground = siteTerrainHeight(terrain, ...position),
      water = siteFoundationWater(districtWater, position, 340),
      level = (districtWater?.level ?? terrain.datum) - terrain.datum,
      point = (x, z) => [position[0] + x * cos - z * sin, position[1] + x * sin + z * cos],
      context = siteDistrictObstacles(registration, terrain, districtWater),
      routes = siteDistrictVectors(registration, WEST_VILLAGE_CIRCULATION),
      fits = new Map();
    const marineStudy = Boolean(districtWater?.proposed?.length);
    const constraints = {
      position, angle, ground, marineStudy,
      marineReserve: marineStudy && canalDepth >= SITE_MIN_FIREBOAT_DEPTH ? siteFirehallReserve(boatCapacity) : 0,
      fitFirehall(building, floor) {
        const bay = siteFirehallBoatBay(building, position, districtWater, terrain,
          building.lobby.angle + angle, boatCapacity, { floor, context: (corners, bottom, top) => context(corners, bottom, top, false) });
        if (!bay) return null;
        const { at, point, ...geometry } = bay;
        return { ...geometry, blockedDocks: siteFirehallDockConflicts(bay, building, position, angle) };
      },
      resolve(R, r, slotN, coreEnvelope) {
        const fitKey = [R, r, slotN, coreEnvelope, state.floors, state.slabThickness, state.craneRunway].join('/');
        if (fits.has(fitKey)) return fits.get(fitKey);
        const core = { R, r, slotN, coreEnvelope },
          cutRadius = (radius, azimuth) => coreBoundaryRadius(core, radius, azimuth),
          local = (radius, azimuth) => {
            const station = cutRadius(radius, azimuth);
            return point(station * Math.cos(azimuth), station * Math.sin(azimuth));
          },
          wetBays = new Set(), waterDocks = new Set(), coreReach = cutRadius(R, Math.PI / slotN),
          reachesWater = water.overlaps(position, R + MODULE.depth + BUILD_SECTION.dockGap + 3),
          cutsCore = reachesWater && water.overlaps(position, coreReach),
          arcCache = new Map(),
          areaCache = new Map();
        const dockFootprints = Array.from({ length: slotN }, (_, j) =>
          siteModuleFootprint(core, { angle: TAU * j / slotN }, position, angle));
        function dryArcs(lo, hi, start, end) {
          if (!cutsCore || !span.raised && lo >= r - 1e-7) return [[start, end]];
          const key = [lo, hi, start, end].join('/');
          if (arcCache.has(key)) return arcCache.get(key);
          const steps = Math.max(1, Math.ceil((end - start) * hi / 1.25)), dry = [];
          for (let i = 0; i < steps; i++) {
            const a = start + (end - start) * i / steps, b = start + (end - start) * (i + 1) / steps,
              corners = [local(lo, a), local(hi, a), local(hi, b), local(lo, b)];
            if (water.overlapsFootprint(corners)) continue;
            if (dry.at(-1)?.[1] === a) dry.at(-1)[1] = b;
            else dry.push([a, b]);
          }
          arcCache.set(key, dry);
          return dry;
        }
        function wetArea(lo, hi, start = 0, end = TAU) {
          if (!cutsCore || !span.raised && lo >= r - 1e-7) return 0;
          const key = [lo, hi, start, end].join('/');
          if (areaCache.has(key)) return areaCache.get(key);
          const strips = Math.max(1, Math.ceil((end - start) * hi / 0.75)), step = (end - start) / strips;
          let area = 0;
          for (let i = 0; i < strips; i++) {
            const azimuth = start + (i + 0.5) * step,
              at = siteLine(position, angle + azimuth);
            for (const [a, b] of water.spans(at, cutRadius(lo, azimuth), cutRadius(hi, azimuth)))
              area += (b ** 2 - a ** 2) * step / 2;
          }
          areaCache.set(key, area);
          return area;
        }
        const anchor = reachesWater && water.anchor(R + 3.15), crosses = Boolean(anchor),
          base = BUILD_SECTION.slabBase + BUILD_SECTION.slabThickness,
          envelope = Math.max(R + 3.15, Math.hypot(R + BUILD_SECTION.dockGap + MODULE.depth + 2.05, MODULE.width / 2 + 0.4)),
          groundSlots = dockFootprints.map((_, j) => ({ f: 0, j, i: j, angle: TAU * j / slotN })),
          gradeFit = reachesWater ? siteGroundStorey({ ...core, slots: groundSlots }, terrain, position, angle, R + 3.15, water) : null,
          gradeFloor = Math.max((gradeFit && crosses ? gradeFit.near + 0.22 : ground + base) + grade,
            gradeFit && crosses ? gradeFit.peak - 2 : (gradeFit?.peak ?? siteTerrainMaximum(terrain, position, envelope)) + 0.24,
            crosses ? level + 0.25 : -Infinity),
          pitch = floorPitch(state.slabThickness),
          channel = crosses ? siteChannelStructure(position, R + 3.15, swingMastRadius(r), water, terrain, angle, anchor) : null,
          span = siteCanalSpan(anchor, channel?.depth ?? 0, level, gradeFloor, pitch, state.slabThickness),
          floor = span.floor,
          floorHigh = state.craneRunway === 'moat' ? Math.max(floor, level + base + 0.65) : floor,
          siteGradePeak = siteTerrainMaximum(terrain, position, craneStagingEnvelope(R).liftOuter + 5),
          contextBays = new Set(), insertionBays = new Set(), terrainLanes = new Map();
        for (const [j, footprint] of dockFootprints.entries()) {
          if (reachesWater && water.overlapsFootprint(footprint.corners)) {
            for (let f = 0; f < state.floors; f++) {
              const bottom = floor + f * pitch - BUILD_SECTION.rootDepth - 0.15;
              if (bottom >= level + SITE_CANAL_MINIMUM_CLEARANCE && (f || !span.raised)) continue;
              waterDocks.add(f * slotN + j);
              if (!f) wetBays.add(j);
            }
          }
          // A visible gap at the dock end is insufficient if the cassette cannot pass through its full insertion lane.
          const swept = siteModuleInsertionFootprint(core, groundSlots[j], position, angle),
            installedObstruction = context(footprint.corners), sweptObstruction = context(swept);
          const cosDock = Math.cos(footprint.angle), sinDock = Math.sin(footprint.angle);
          for (let f = 0; f < state.floors; f++) {
            const y = floor + f * pitch,
              lower = ([x, , z]) => {
                const station = (x - position[0]) * cosDock + (z - position[1]) * sinDock;
                return y - dockTrussDepth(clamp((station - R) / (MODULE.depth + BUILD_SECTION.dockGap), 0, 1)) - 0.15;
              };
            const id = f * slotN + j, upper = floorHigh + f * pitch + MODULE.height + 0.22,
              installed = installedObstruction && context(footprint.corners, lower, upper);
            if (installed) contextBays.add(id);
            else if (sweptObstruction && context(swept, y - MODULE_CASSETTE_DEPTH - 0.13, upper + 0.32)) {
              contextBays.add(id);
              insertionBays.add(id);
            } else if (!waterDocks.has(id) && y < siteGradePeak + MODULE_CASSETTE_DEPTH + 0.20) {
              const lane = siteModuleTerrainLane(core, groundSlots[j], position, angle, terrain, water, context, y);
              if (lane.blocked) {
                contextBays.add(id);
                insertionBays.add(id);
              } else if (lane.lanes.length) terrainLanes.set(id, lane);
            }
          }
        }
        const fit = {
          wetBays, waterDocks, contextBays, insertionBays, terrainLanes, cutRing: wetArea(r, R), cutCourt: wetArea(0, r), dryArcs, wetArea,
          pathHeading: routes.nearest(position, Math.max(10, R * 0.38))?.heading - angle,
          pathAlignment(heading) {
            return [heading, heading + Math.PI].reduce((score, axis) => {
              const absolute = axis + angle, at = siteLine(position, absolute),
                near = routes.nearest(at(R + 5), 15);
              if (!near) return score;
              const turn = Math.min(angDist(absolute, near.heading), angDist(absolute, near.heading + Math.PI));
              return score + Math.max(0, 1 - near.distance / 15) * Math.max(0, 1 - turn / 1.25);
            }, 0);
          },
          clearContext(azimuth, from, to, width, low, high) {
            const left = siteLine(position, angle + azimuth, -width / 2), right = siteLine(position, angle + azimuth, width / 2);
            return !context([left(from), left(to), right(to), right(from)], floor - base + low, floorHigh - base + high);
          },
          clearsPoint(x, z, radius, y) {
            return !context([point(x - radius, z - radius), point(x + radius, z - radius),
              point(x + radius, z + radius), point(x - radius, z + radius)], floor - base + y - radius, floorHigh - base + y + radius);
          },
          dryWalk(azimuth, from, to, width) {
            return !reachesWater || siteDryWalk(water, position, angle + azimuth, from, to, width);
          },
          surfaceBelow(x, z, radius) {
            return Math.max(...[[x, z], [x + radius, z], [x - radius, z], [x, z + radius], [x, z - radius]]
              .map(([dx, dz]) => {
                const at = point(dx, dz);
                return reachesWater && water.overlaps(at) ? level : siteTerrainHeight(terrain, ...at);
              }));
          },
          // The detailed foundation may raise this datum to clear the highest bank.
          floor, gradeFloor, span, foundation: floor - base
        };
        if (fits.size >= 80) fits.clear();
        fits.set(fitKey, fit);
        return fit;
      }
    };
    design = { terrain, surface: districtWater, key, constraints };
    return constraints;
  }

  const cityButton = $('siteCityContext'), districtButton = $('siteFitDistrict');
  districtButton.onclick = ()=>{
    if (!scene || mode !== 'terrain') return;
    const [left,top,right,bottom] = WEST_VILLAGE_PLAN.limits,
      boundary = [[left,top],[right,top],[right,bottom],[left,bottom]].map(point=>westVillageToGround(point,registration)),
      [x,z] = westVillageToGround([(left+right)/2,(top+bottom)/2],registration),
      span = Math.max(...boundary.map(point=>Math.hypot(point[0]-x,point[1]-z))),
      aspect = Math.max(.2,canvas.clientWidth/Math.max(1,canvas.clientHeight));
    scene.orbitPivot = [x,siteTerrainHeight(terrain,x,z),z];
    view.az = -Math.PI/2;
    view.el = 1.33;
    view.pan = view.panX = 0;
    view.zoom = span*1.06*Math.max(1,1/aspect)/baseViewHalf(scene,view,aspect);
    present();
  };
  let showCity = true, citySource = null;
  cityButton.onclick = ()=>{
    showCity = !showCity;
    cityButton.setAttribute('aria-pressed',String(showCity));
    syncCityContext();
    present();
  };

  function syncCityContext() {
    districtButton.hidden = mode !== 'terrain';
    cityButton.hidden = mode !== 'terrain' || !renderer;
    if (!renderer) return;
    if (!showCity || mode !== 'terrain' || !terrain) {
      citySource = null;
      releaseWebGLCity(context, renderer);
      cityButton.removeAttribute('aria-busy');
      return;
    }
    const winter = renderConditions().winter;
    if (citySource?.terrain === terrain && citySource.registration === registration && citySource.winter === winter &&
        citySource.renderer === renderer) return;
    const source = citySource = { terrain,registration,winter,renderer };
    releaseWebGLCity(context, renderer);
    cityButton.setAttribute('aria-busy','true');
    loadCalgaryMassing().then(stock=>{
      if (source !== citySource || source.renderer !== renderer) return;
      uploadWebGLCity(context,renderer,source.terrain,source.registration,winter,stock);
      cityButton.title = 'Mapped Calgary buildings · City of Calgary and OpenStreetMap';
      present();
    }).catch(()=>{
      if (source !== citySource) return;
      citySource = null;
      cityButton.title = 'Calgary context could not load. Toggle to try again.';
    }).finally(()=>{
      if (source === citySource || !citySource) cityButton.removeAttribute('aria-busy');
    });
  }

  function present() {
    if (panel.hidden || mode === 'plan' || !scene) return;
    webSound.listen(mode==='terrain' ? {mesh:scene,placed:placedModel(building),motion:attractionMotion,
      conditions:renderConditions(),district:true} : null,view,canvas);
    if (compassAzimuth !== view.az || compassElevation !== view.el) {
      compassAzimuth = view.az;
      compassElevation = view.el;
      const { right, up } = orbitBasis(view),
        arrowAngle = Math.atan2(right[2], up[2]),
        heading = view.el === Math.PI / 2 ? -1 : mod(Math.round((view.az - Math.PI / 2) / (Math.PI / 4)), 8);
      northArrow.style.transform = `rotate(${arrowAngle}rad)`;
      compassButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === heading)));
    }
    if (renderer) paintWebGL(canvas, context, renderer, view);
    else if (fallback) paintSoftware(scene, fallback, view, canvas, 1);
  }
  registerModelMotion(panel, () => scene && mode === 'terrain' ? { mesh: scene, context, renderer, present, tick: (now) => animateSeasonalScene(now, scene, attractionMotion, context, renderer) } : null);

  function applyDaylight(publish = true) {
    if (!panel.hidden) {
      const { light, clock, minutes } = renderConditions(),
        degrees = radians => Math.round(radians * 180 / Math.PI);
      $('siteSunClock').textContent = clock;
      sunTime.setAttribute('aria-valuetext', clock);
      $('siteSunStatus').textContent = `Sun ${degrees(light.altitude)}° altitude · ${degrees(light.azimuth)}° azimuth from north.`;
      $('siteWinterStatus').hidden = season.value !== 'winter';
      if (scene && mode !== 'subgrade') {
        scene.siteLighting = light;
        poseAtriumFins(scene, light.direction);
        updateModuleLights(scene,minutes,openRenderWorkspace.exportDesign().interior/100);
      }
      present();
    }
    if (publish) {
      if (['shade', 'tracking'].includes(state.atriumFinMode)) massingMeshDirty = true;
      document.dispatchEvent(new Event('west-village-light'));
    }
  }

  function rebuild(fit = false) {
    if (!terrain || !building || mode === 'plan' || panel.hidden) return;
    if (!renderer && !fallback) {
      context = canvas.getContext('webgl', { antialias: true, alpha: false });
      renderer = createWebGLRenderer(context);
      if (!renderer) fallback = createSoftwareRenderer(canvas);
    }
    const plan = supportPlan(building);
    if (mode === 'subgrade') {
      syncCityContext();
      subgradeTarget.querySelector('[value=rinse]').disabled = !plan.rinseWells;
      if (subgradeTarget.value==='rinse' && !plan.rinseWells) subgradeTarget.value = 'firehall';
      if (cutStudy?.plan !== plan || cutStudy.target !== subgradeTarget.value)
        cutStudy = subgradeStudy(building,subgradeTarget.value);
      syncSiteSubgradeHeight(subgradeField, subgradeHeight, subgradeValue, cutStudy, subgradeOffset);
      scene = siteSubgradeCut(cutStudy, subgradeHeight.valueAsNumber);
      if (renderer) uploadWebGLMesh(context, renderer, scene);
      assembly = attractionMotion = null;
      $('siteFocus').hidden = $('siteCanalDetail').hidden = $('siteCirculationStatus').hidden = true;
      if (!importedCamera && (fit || terrainNeedsFit)) fitCurrentView();
      terrainNeedsFit = importedCamera = false;
      present();
      return;
    }
    cutStudy = null;
    $('siteFocus').hidden = false;
    const placed = placedModel(building);
    if (!assembly || assembly.sitePlan !== plan) {
      const { assignments, layers, craneSettings } = assemblyOptions;
      assembly = buildAssemblyMesh(placed, layers, 0, {
        assignments, view: { seed: state.seed }, craneSettings, liveMotion: true, programColors: false, structureView: false, finishJoints: false,
        moduleLighting:true
      });
      assembly.sitePlan = plan;
    }
    ({ mesh: scene, motion: attractionMotion } = composeSeasonalScene(assembly, building, assemblyOptions.assignments, {extent:"district"}));
    $('siteCanalDetail').hidden = !scene.canalWallViews?.length;
    const circulation = scene.districtCirculation, circulationStatus = $('siteCirculationStatus');
    circulationStatus.hidden = !circulation;
    if (circulation) {
      const { bridges, interrupted, steepApproaches } = circulation;
      circulationStatus.textContent = `${bridges} mapped pedestrian ${bridges === 1 ? 'bridge' : 'bridges'}.` +
        (interrupted ? ` ${interrupted} ${interrupted === 1 ? 'crossing is' : 'crossings are'} interrupted by the project footprint.` : '') +
        (steepApproaches ? ` ${steepApproaches} ${steepApproaches === 1 ? 'bridge has an approach' : 'bridges have approaches'} above the 5% study grade.` : '');
    }
    prepareCompanionMotion(scene, placed, context, renderer, Infinity, true);
    syncCityContext();
    if (!importedCamera && (fit || terrainNeedsFit)) fitCurrentView();
    terrainNeedsFit = importedCamera = false;
    applyDaylight();
  }

  // The saved placement and terrain still serve the shared design and the plan editor.
  function releaseTerrainPreview() {
    webSound.listen(null, null, canvas);
    if (renderer || fallback) releaseModelRenderer(canvas, context, renderer, fallback);
    assembly = scene = attractionMotion = cutStudy = context = renderer = fallback = citySource = null;
  }

  function renderConditions(minutes = sunTime.valueAsNumber, look = {}) {
    minutes = look.minute ?? minutes;
    const minute = Math.floor(minutes), winter = (look.season ?? season.value) === 'winter',
      date = look.season ? (winter ? '2026-12-21' : '2026-07-21') : sunDate.value || sunDate.defaultValue,
      weatherKey = look.weather ?? weather.value, light = siteWeatherLight(siteDaylight(date,minutes),weatherKey,winter),
      clock = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')} ${light.zone}`;
    return { light, clock, date, minutes, winter, weather:weatherKey };
  }

  // Retaining walls stop where the quay and ride stairs open to the water.
  function siteBankAccessCuts({ docks, swings, bumpers }) {
    return [...docks, ...swings, ...bumpers].flatMap(ride => ride?.approach.cuts ?? []);
  }

  function districtWalkingStudy(placed, features = null) {
    const plan = placed.sitePlan;
    if (!plan?.surface) return null;
    features ??= fittedSiteAttractions(plan);
    if (districtWalk?.plan !== plan || districtWalk.features !== features) {
      const cuts = siteDistrictWalkCuts(plan.terrain, registration, plan.surface, placed, plan,
        siteBankAccessCuts(features), WEST_VILLAGE_CIRCULATION),
        landscape = siteLandscapeFit(placed, plan, features, registration),
        pathRooms = siteParcelPathRooms(plan, registration, features, attractions.forests, landscape, cuts);
      districtWalk = { plan, features, cuts, landscape, pathRooms, network:null, people:[], model:placed };
    }
    return districtWalk;
  }

  function districtNetwork(placed, features = null) {
    const study = districtWalkingStudy(placed, features);
    if (study) study.network ??= sitePedestrianNetwork(study.plan, study.cuts, [...study.pathRooms,
      ...(study.features.rinseParks ?? []).map(park=>({ ...park,origin:park.landing,
        center:siteLine(park.center,park.angle,-park.width/2+1.35)(0) }))],study.features);
    return study;
  }

  // Site, Render, and export assemble the same placed district. Exports freeze ride motion at a reproducible pose.
  function composeSeasonalScene(assembly, model, assignments, { extent = 'parcel', forRender = false,
    snowOptions, staticScene = false, winter = renderConditions().winter, nativeMotion = false, explorePeople = false } = {}) {
    if (!terrain) return { mesh: assembly, motion: null };
    const plan = supportPlan(model), placed = placedModel(model),
      features = fittedSiteAttractions(plan),
      dispatch = staticScene ? null : siteFirehallDispatch(plan,winter,features),
      attractionCuts = siteBankAccessCuts(features),
      study = districtWalkingStudy(placed, features),
      walking = staticScene ? null : districtNetwork(placed, features),
      contextRadius = extent === 'district' ? null : Math.max(plan.contextReach + 32,
        ...parcel.map(p => Math.hypot(...sub(westVillageToGround(p, registration), plan.position))) + 50),
      mesh = siteAssemblyMesh(assembly, terrain, {
        ...sceneOptions(features), ...(forRender ? { showContours: false, showWater: true, showParcel: false } : {}),
        model, supportPlan: plan, contextRadius, winter, attractionCuts, districtWalkCuts: walking?.cuts,
        iceOpening: winter ? siteIceOpening(features.wheel) : null, liveHall:Boolean(dispatch)
      });
    prepareModuleLights(mesh);
    const { pathRooms = [], landscape: original = siteLandscapeFit(placed, plan, features, registration) } = study ?? {},
      landscape = { ...original, clear: (p,r) => original.clear(p,r) && !pathRooms.some(room=>
        [room.bounds,room.link.outline].some(outline=>siteInsideOutline(p,outline) ||
          outline.some((edge,i)=>canalWalkDistance(p,[edge,outline[(i+1)%outline.length]]).distance<r))) };
    drawSiteSeasonFixtures(mesh, placed, plan, features, landscape, winter, {
      modules: true, roof: true, level: Infinity, ...snowOptions, contextRadius
    });
    drawSiteParcelPathRooms(mesh, plan, pathRooms, winter);
    const misting = study ? (study.misting ??= fitSiteMistingTowers(plan,landscape)) : fitSiteMistingTowers(plan,landscape);
    drawSiteMistingTowers(mesh,plan,misting.filter(({point})=>!contextRadius || Math.hypot(...sub(point,plan.position))<contextRadius),winter);
    if ((mesh.nativeLights || explorePeople) && !winter) drawSiteVergeGrass(mesh,plan,landscape,placed.seed,explorePeople);
    if (mesh.nativeLights && !winter) mesh.studioGrass = fitStudioGrassCover(plan,landscape,placed.seed);
    if (winter || attractions.forests.length) {
      drawSiteGroves(mesh, plan, registration, attractions.forests, landscape, winter);
      if (winter) drawSiteSnow(mesh, placed, plan, landscape, assignments, state.seed, snowOptions);
    }
    if (winter) drawWinterPatioEnclosures(mesh, placed, plan, snowOptions);
    drawSitePublicRealm(mesh, plan, winter, features.plazas.filter(Boolean));
    drawSiteAttractions(mesh, features, terrain, 0, false, null, winter, nativeMotion);
    const canal = study ? (study.canal ??= {})[winter ? 'winter' : 'summer'] ??= fitSiteCanalLife(plan,features,winter) :
      fitSiteCanalLife(plan,features,winter);
    drawSiteIceAccess(mesh,canal.ramps);
    connectGuardEnds(mesh);
    delete mesh.guardPosts;
    const airship = siteCargoFlight(placed, plan, features, registration);
    mesh.siteCargoFlight = airship;
    const motion = { features, airship, terrain, canal:canal.routes, crane:placed.crane, starts: Object.fromEntries(['solid', 'glass', 'lines'].map(kind => [kind, mesh[kind].length])),
      time: 0, phase: staticScene || nativeMotion ? 0 : attractionTime, winter,
      exchange: mesh.craneExchange, dispatch };
    motion.firehallRanges = drawSeasonalAttractionMotion(mesh, motion, nativeMotion);
    if (staticScene) return { mesh, motion: null };
    if (nativeMotion) {
      motion.nativeCanal = districtCanalTravel(motion,160);
      drawSiteCanalLife(mesh,motion.nativeCanal,motion.phase,true);
      drawDistrictRidePassengers(mesh,motion,plan,80,true);
    }
    if (walking) {
      if (explorePeople) mesh.explorePeople = new Map();
      mesh.siteVisitorMotion = { walking, motion, time: 0, winter,
        get people() { return walking.people; },
        visible: ([x,,z]) => !contextRadius || Math.hypot(x-plan.position[0],z-plan.position[1]) < contextRadius };
      syncDistrictPopulation(mesh);
    }
    return { mesh, motion };
  }

  function cachedAttractionFit(plan) {
    return attractionCache?.plan === plan && attractionCache?.attractions === attractions ? attractionCache.fit : null;
  }

  function fittedSiteAttractions(plan) {
    if (!cachedAttractionFit(plan))
      attractionCache = { plan, attractions, fit: planSiteAttractions(attractions, terrain, plan.surface, registration, plan) };
    return attractionCache.fit;
  }

  function updateAttractions(placement = null) {
    renderRevision++;
    if (placement) attractionCache = { ...placement, attractions };
    updateAttractionPlan();
    save();
    if (!scene || mode !== 'terrain') return;
    return rebuild();
  }

  function animateSeasonalScene(now, mesh, motion, gl, gpu, cut = Infinity) {
    if (motion?.firehallCue) return animateFirehallResponse(now,mesh,motion,gl,gpu);
    const fountain = mesh.animatedAtriumWater && now-(mesh.atriumWaterFrame ?? 0)>=(gpu ? 31 : 180);
    if (fountain) mesh.atriumWaterFrame = now;
    const rides = animateAttractions(now, mesh, motion, gl, gpu) || fountain, people = mesh.siteVisitorMotion;
    if (!people || now - people.time < (mesh.explorePeople ? 45 : gpu ? 135 : 470)) return rides;
    const elapsed = people.time ? Math.min(1.2, (now - people.time) / 1000) : 0;
    people.time = now;
    const changed = syncDistrictPopulation(mesh, elapsed);
    syncDistrictCounts(people.count);
    if (!changed) return rides;
    updateScenePopulation(mesh, gl, gpu, cut, !Number.isFinite(cut));
    return true;
  }

  function animateFirehallResponse(now,mesh,motion,gl,gpu) {
    const cue = motion.firehallCue,
      time = cue.start == null ? 0 : Math.min(cue.route.duration,(now-cue.start)/1000);
    if (time === cue.rendered || now-(cue.frame ?? -Infinity)<(gpu ? 50 : 220)) return false;
    const moving = { ...meshBuilder(), exploreDetail:mesh.exploreDetail }, only = cue.rendered == null ? -1 : cue.route.index,
      ranges = drawSiteFirehallDispatch(moving,motion.dispatch,0,false,cue.route,time,only);
    updateFirehallRanges(mesh,motion,gl,gpu,moving,ranges);
    cue.rendered = time;
    cue.frame = now;
    return true;
  }

  function clearFirehallResponse(mesh,motion,gl,gpu) {
    if (!motion?.firehallCue) return;
    motion.firehallCue = null;
    const moving = { ...meshBuilder(), exploreDetail:mesh.exploreDetail }, ranges = drawSiteFirehallDispatch(moving,motion.dispatch,motion.phase);
    updateFirehallRanges(mesh,motion,gl,gpu,moving,ranges);
  }

  function updateFirehallRanges(mesh,motion,gl,gpu,moving,ranges) {
    ranges.forEach((range,index)=>{
      for (const [kind,[start,end]] of Object.entries(range)) {
        const [base,limit] = motion.firehallRanges[index][kind];
        if (end-start !== limit-base) continue;
        const values = moving[kind].slice(start,end);
        for (let i=0;i<values.length;i++) mesh[kind][base+i] = values[i];
        if (gpu && values.length) {
          gl.bindBuffer(gl.ARRAY_BUFFER,gpu.buffers[kind]);
          gl.bufferSubData(gl.ARRAY_BUFFER,base*4,new Float32Array(values));
        }
      }
    });
  }

  function syncDistrictPopulation(mesh, elapsed = 0, shared = null) {
    const activity = shared ?? mesh.siteVisitorMotion, { walking, winter, visible, motion } = activity,
      { network, plan } = walking, count = network.nodes.length ? visitors.valueAsNumber : 0,
      previouslyDrawn = Boolean(mesh.sitePopulation), population = meshBuilder(),
      canal = districtCanalTravel(motion,count);
    mesh.canalSoundRoutes = canal.filter(route => route.kind==='electric');
    population.exploreDetail = mesh.exploreDetail;
    if (mesh.explorePeople) population.exposure = exposurePeopleMesh();
    if (state.showPeople) drawSiteCanalLife(population,canal,motion.phase);
    const riders = state.showPeople ? drawDistrictRidePassengers(population,motion,plan,Math.floor(count/2)) : 0,
      walkingCount = Math.max(0,count-canal.length-riders);
    if (!shared && walking.people.length !== walkingCount)
      walking.people = placeDistrictVisitors(network,walkingCount,state.seed,plan.position,walking.people);
    if (!shared && walkingCount) advanceDistrictVisitors(walking.people,network,elapsed,winter);
    activity.count = count;
    mesh.sitePopulation = count && (state.showPeople || state.showAnimals) ?
      drawDistrictVisitors(walking.people,visible,population,winter,mesh.exploreObserver) : null;
    if (state.showAnimals) {
      const observer = mesh.exploreObserver;
      drawSiteWildlife(population,walking,elapsed,walking.model,observer,visible,!shared,mesh.wildlifeWalker);
      mesh.sitePopulation = population;
    }
    return previouslyDrawn || Boolean(mesh.sitePopulation);
  }

  function mirrorSeasonalPopulation(source, target, motion) {
    if (!source.siteVisitorMotion || !motion) return;
    const { walking, visible } = source.siteVisitorMotion;
    syncDistrictPopulation(target, 0, { walking, visible, motion, winter:motion.winter });
  }

  function syncDistrictCounts(publicCount) {
    const people = occupancy?.people ?? [], building = people.filter(person => person.active).length,
      outside = people.filter(person => person.districtTrip).length;
    $('siteBuildingPeople').textContent = building;
    $('siteDistrictPeople').textContent = publicCount + outside;
  }

  function drawSeasonalAttractionMotion(mesh, { features, terrain, phase, winter, dispatch, exchange, airship }, nativeMotion = false) {
    drawSiteAttractions(mesh, features, terrain, phase, true, wheelOBJ, winter, nativeMotion);
    const firehallRanges = drawSiteFirehallDispatch(mesh, dispatch, phase, nativeMotion);
    if (!exchange?.refs.has('blimp-hull')) drawSiteCargoBlimp(mesh, airship, phase, nativeMotion);
    return firehallRanges;
  }

  function animateAttractions(now, mesh = scene, motion = attractionMotion, gl = context, gpu = renderer) {
    if (!animationToggle.checked || !motion || !mesh || now - motion.time < (gpu ? 100 : 300)) return false;
    const { starts } = motion, elapsed = motion.time ? Math.min(1.75, (now - motion.time) / 1000) : 0;
    motion.time = now;
    attractionTime = (motion.phase += elapsed);
    const moving = { ...meshBuilder(), exploreDetail:mesh.exploreDetail };
    drawSeasonalAttractionMotion(moving, motion);
    for (const kind of ['solid', 'glass', 'lines']) {
      const vertices = mesh[kind], start = starts[kind];
      if (vertices.length - start !== moving[kind].length) continue;
      for (const [i, value] of moving[kind].entries()) vertices[start + i] = value;
      if (gpu && moving[kind].length) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.buffers[kind]);
        gl.bufferSubData(gl.ARRAY_BUFFER, start * 4, new Float32Array(moving[kind]));
      }
    }
    return true;
  }
  visitors.oninput = () => { $('siteVisitorValue').textContent = visitors.value; };
  visitors.onchange = save;
  visitors.oninput();
  animationToggle.onchange = () => {
    if (attractionMotion) attractionMotion.time = 0;
    save();
  };

  function fitCurrentView() {
    if (!scene || !building) return;
    if (mode === 'subgrade') fitModel(scene, view, canvas);
    else fitParcel(scene, building, view, canvas, attractionMotion, focusBuilding);
  }

  function focusCanalWalls() {
    const marks = scene?.canalWallViews, station = supportPlan(building);
    if (!marks?.length || !station || !canvas.clientWidth || !canvas.clientHeight) return;
    const [x, z] = station.position,
      clearing = Math.max(building.R + MODULE.depth, building.crane?.extent ?? 0) + 16;
    // Approach the wall from the water side with the building behind the subject.
    const el = 0.49, sightline = Array.from({ length: 19 }, (_, i) => 2 + i * 2), ranked = marks.map(mark => {
      const { point, height, letterHeight } = mark, az = mark.az + 0.22,
        dx = point[0] - x, dz = point[2] - z, distance = Math.hypot(dx, dz),
        { back } = orbitBasis({ az, el }), outward = (dx * back[0] + dz * back[2]) / Math.max(1, distance),
        blocked = sightline.some(reach => {
          const at = [point[0] + back[0] * reach, point[2] + back[2] * reach],
            underside = point[1] - letterHeight * 0.48 + back[1] * reach;
          return !station.water.overlaps(at) && siteTerrainHeight(station.terrain, ...at) + 0.20 > underside;
        }),
        score = Math.abs(distance - clearing) + 4 * Math.max(0, clearing - distance) +
          450 * Math.max(0, 0.18 - outward) + (blocked ? 350 : 0) - Math.min(height, 6) * 15;
      return { ...mark, az, score };
    });
    const focus = ranked.reduce((best, mark) => mark.score < best.score ? mark : best);
    view.az = focus.az;
    view.el = el;
    const { right, up } = orbitBasis(view), offset = sub(focus.point, modelViewPivot(scene));
    view.panX = dot(offset, right);
    view.pan = dot(offset, up);
    view.zoom = clamp(focus.height * 1.9 + 4, 11, 19) / baseViewHalf(scene, view, canvas.clientWidth / canvas.clientHeight);
    present();
  }

  function fitParcel(mesh, model, camera, canvas, motion, focusBuilding = false, district = false) {
    const plan = supportPlan(model), outline = meshBuilder(), pen = [0, 0, 0],
      radius = Math.max(model.crane?.extent ?? 0, model.R + MODULE.depth);
    outline.mark('Parcel 4 camera bounds');
    const include = (a, b, p, y) => outline.line([a, b, p], [a, y, p], pen);
    const area = district ? [[limits[0], limits[1]], [limits[2], limits[1]],
      [limits[2], limits[3]], [limits[0], limits[3]]] : parcel;
    if (!focusBuilding) for (const p of area) {
      const [x, z] = westVillageToGround(p, registration), grade = siteTerrainHeight(plan.terrain, x, z);
      include(x, grade, z, grade + 0.02);
    }
    for (let i = 0; i < 18; i++) {
      const [x, z] = siteLine(plan.position, i * TAU / 18)(radius);
      include(x, plan.foundation - 1, z, plan.foundation + model.roofPlan.y + 4);
    }
    include(plan.position[0], plan.foundation, plan.position[1], plan.foundation + model.feature.ride.height);
    const wheel = !focusBuilding && motion?.features.wheel;
    if (wheel) {
      const [x, z] = wheel.at(0, wheel.center);
      include(x, wheel.water, z, wheel.y + SITE_WHEEL_RADIUS + 2);
    }
    if (!focusBuilding && mesh.siteCargoFlight) {
      const flight = mesh.siteCargoFlight, samples = Math.ceil(flight.duration/3.5);
      // Keep the moving air delivery visible throughout the whole-parcel framing.
      for (let i = 0; i < samples; i++) {
        const { position: [x,z], heading, cargo } = siteCargoFlightPose(flight, i*flight.duration/samples);
        for (const u of [-35,35]) {
          const [a,b] = siteLine([x,z], heading)(u);
          include(a, cargo, b, cargo + 33.5);
        }
      }
    }
    fitModel({ ...mesh, ...outline }, camera, canvas);
  }

  function planOutline(project = building) {
    const scale = westVillageScale(registration), radius = (project?.R ?? 35) / scale,
      edge = project ? Math.max(project.R + MODULE.depth + 2, project.plaza.outer, project.crane?.extent ?? 0) / scale : radius;
    return { scale, radius, edge, pastParcel: edge > westVillageParcelEdge(pin) };
  }

  function syncStatus() {
    const project = panel.hidden ? model : building,
      position = westVillageToGround(pin, registration), supports = panel.hidden ? null : supportPlan(project),
      elevation = terrain ? terrain.datum + siteTerrainHeight(terrain, ...position) : null,
      floor = supports?.floor ?? (linked() ? project?.siteGeometry?.floor : undefined),
      level = floor === undefined ? '' : ` · ground floor ${(terrain.datum + floor).toFixed(1)} m`,
      summary = elevation === null ? 'The project pin is inside Parcel 4.' : `Ground at pin ${elevation.toFixed(1)} m${level}.`,
      placement = directions ?? (summary + (planOutline(project).pastParcel ? ' The projected project envelope extends past the parcel boundary.' : ''));
    // The shared settings follow the placement even while the Site plan and diagnostics wait.
    for (const [source, mirror] of massingControls) {
      if (!source || !mirror) continue;
      if (source.type === 'checkbox') mirror.checked = source.checked;
      else mirror.value = source.value;
    }
    $('designSiteDepthField').hidden = condition.value !== 'proposed';
    $('designSitePlacement').textContent = terrainError || placement;
    $('designSiteLoad').disabled = load.disabled;
    $('designSiteLoad').textContent = load.disabled ? 'Loading terrain…' : terrain ? 'Reload terrain' : 'Load terrain';
    if (panel.hidden) return;
    const supportStatus = $('siteSupportStatus');
    supportStatus.hidden = !supports;
    $('siteLinkNote').textContent = terrain
      ? linkDesign.checked ? 'The design views use this placement and the surrounding terrain.' : 'The design views use the standalone building.'
      : 'Load terrain to carry this placement into Massing, Materials, Build, Render and Drawings.';
    const placementStatus = $('sitePlacementStatus');
    placementStatus.textContent = placement;
    if (elevation !== null) {
      placementStatus.dataset.elevation = elevation.toFixed(1);
      if (supports) {
        const spans = supports.transfers.length,
          piled = supports.perimeter.runs.length || supports.rows.some((row) => row.landward.length),
          landward = piled ? ' Landward stem walls bear on schematic piles.' : '',
          clearance = spans ? Math.min(...supports.transfers.map(({ depth }) =>
            supports.crossingSoffit - depth - supports.water.level)) : 0,
          structure = spans ? `${supports.canalSpan.raised ? 'The first elevated floor' : 'The level ground floor'} spans the canal with ${clearance.toFixed(1)} m minimum study clearance.` +
            (supports.canalSpan.lift > 0.005 ? ` The core datum rises ${supports.canalSpan.lift.toFixed(2)} m to achieve 3.5 m clear.` : '') + landward
            : piled ? 'Landward stem walls bear on schematic piles.' : 'Footings follow the local grade.',
          atrium = supports.lookouts.filter(({ type }) => type !== 'dock').length,
          openAir = supports.lookouts.some(({ type }) => type === 'dock'),
          lookouts = (atrium === 2 ? ' Two glazed public lookouts open off the first elevated floor inside the atrium.'
            : atrium ? ' A glazed public lookout opens off the first elevated floor inside the atrium.'
              : supports.anchor && lookout.value !== 'outdoor' ? ' No clear public landing overlooks the canal inside the atrium at this placement.' : '') +
            (openAir ? ' An open-air lookout uses a public dock on the first elevated floor.'
              : lookout.value !== 'atrium' ? ' This placement needs an available upper dock overlooking the canal for the open-air lookout.' : ''),
          arrivals = supports.accesses.filter((route) => route.arrival).length,
          alignedWalks = supports.accesses.filter(route => route.districtTie?.joined).length,
          pathNote = supports.reroute ? ' A mapped route has been realigned through both lobbies and the atrium.' :
            supports.publicCutThrough ? ' Two district paths connect through the ground-floor atrium.' : alignedWalks ? ` ${alignedWalks === 2 ? 'Both lobby approaches meet' : 'One lobby approach meets'} mapped walking and cycling routes.` : '',
          forecourts = building.plaza.arrivals?.length && arrivals < building.plaza.arrivals.length
            ? ` ${arrivals ? 'One walk reaches' : 'An approach needs dry ground to reach'} beyond the elevated track.` : '',
          access = supports.accesses.length === 2 ? ' Both lobbies have step-free walks from grade.' : supports.accesses.length === 1
            ? ' One lobby has a step-free walk from grade. The other needs a different alignment.'
            : ' The lobby approaches need a different alignment to meet dry grade.',
          dryArea = supports.lowerRooms.reduce((total, room) => total + room.area, 0),
          dry = dryArea > 0 ? ` ${Math.round(dryArea)} m² of additional lower-level programme.` : '',
          boat = supports.boatBay ? ` The ${supports.boatBay.capacity}-boat Firehall opens to the ${supports.boatBay.southBank ? 'main canal from its south bank' : supports.boatBay.primaryCanal ? 'main canal' : 'fitted branch'}.` +
              (siteFirehallQuayAccess(supports.boatBay) ? ' A switchback stair and service lift link the workshop to the lower quay.' : '')
            : condition.value !== 'proposed' ? '' : sceneOptions().canalDepth < SITE_MIN_FIREBOAT_DEPTH
              ? ` The fireboat hall needs at least ${SITE_MIN_FIREBOAT_DEPTH.toFixed(2)} m of modeled water for draft and under-keel clearance.`
              : !linked() ? ' Link the site to the design to fit the Firehall and its core connection.'
                : ` The ${boatCapacity.value}-boat hall needs a usable canal bank beside the core. Permanent Firehall space can fit in the ring.`,
          clearBays = supports.omitted.size ? ` ${supports.omitted.size} dock positions reserved for local water or terrain clearance.` : '',
          contextDocks = building.siteGeometry?.contextBays?.size ?? 0,
          insertionDocks = building.siteGeometry?.insertionBays?.size ?? 0,
          contextNote = contextDocks ? ` ${contextDocks} dock positions are unavailable at mapped paths, bridges or buildings.` +
            (insertionDocks ? ` ${insertionDocks} of those installations have a blocked slide-in and withdrawal path.` : '') : '',
          moat = supports.moat?.connected ? ' The moat shares the district water level.' : '',
          runwayPlan = supports.runway ?? supports.moat?.runway,
          runway = runwayPlan?.longSpans.length ?
            ' Runway spans of ' + runwayPlan.longSpans.map(({ length }) => length.toFixed(1) + ' m').join(' and ') +
              ` exceed the ${SITE_RUNWAY_STUDY_SPAN} m limit used to lay out the supports in this study.` :
            runwayPlan?.unresolved ? ' The runway supports or clearance need a separate study.' : '',
          freight = supports.moduleBerth ? ' A canal transfer float fits below the gantry.' : '',
          boarding = supports.gantryBoarding ? ' The gantry ride boards from a public ground approach.' : '',
          realm = (supports.publicZones?.length ? ` ${supports.publicZones.length} dry outdoor spaces connect to public paths.` : '') +
            (supports.climbingPlaza ? ' A short public path reaches the climbing wall.' : ''),
          theatreDistance = westVillagePumphouseDistance(position, registration),
          theatre = theatreDistance < building.R + 0.35 ? ' The core overlaps Pumphouse Theatre at this pin.'
            : theatreDistance < (building.crane?.extent ?? building.R + MODULE.depth)
              ? ' The project envelope reaches the existing Pumphouse Theatre at this pin.' : '';
        supportStatus.textContent = (supports.unresolved ? 'The footprint crosses water beyond the available bank supports.' : structure) +
          lookouts + access + pathNote + forecourts + clearBays + contextNote + dry + boat + moat + runway + freight + boarding + realm + theatre;
      }
    } else delete placementStatus.dataset.elevation;
    registrationStatus.textContent = registration.method === 'landmarks'
      ? `Three GPS landmarks register the plan. The control points differ from the fitted plan by ${registration.rms.toFixed(2)} m RMS.`
      : 'The studio plan is shown at its nominal scale. Enter the landmark coordinates to register it to the terrain.';
    if (terrain) {
      const { elevations, provider, fromCache } = terrain,
        relief = Math.max(...elevations) - Math.min(...elevations);
      if (!load.disabled && !terrainError)
        status.textContent = `${provider} · ${relief.toFixed(1)} m of relief${fromCache ? ' · cached elevations' : ''}.`;
      const method = registration.method === 'landmarks'
        ? 'Registered to the three GPS landmarks.'
        : 'Approximate plan registration.';
      dataStatus.textContent = `Bow River study level ${surface.level.toFixed(1)} m. ${method}`;
    } else {
      dataStatus.textContent = '';
      if (!load.disabled) status.textContent = 'Live elevations are loaded on request.';
    }
    if (!load.disabled) {
      load.textContent = terrain ? 'Reload live terrain' : 'Load live terrain';
      if (terrainError) status.textContent = terrainError;
    }
  }

  function updatePlan() {
    if (panel.hidden || mode !== 'plan') return;
    if (!planInitialized) initializePlan();
    const source = sources[sourcePicker.value] ?? sources.combined,
      proposed = condition.value === 'proposed',
      existing = !proposed && source.existing ? sources[source.existing] : null,
      showOverlays = Boolean(existing) || !source.proposedWater;
    $('sitePlanImage').setAttribute('href', (existing ?? source).image);
    $('siteSheetName').textContent = source.title + (existing ? ' · Existing ground' : showOverlays ? '' : ' · Full proposal');
    $('sitePlanRiver').style.display = showOverlays ? '' : 'none';
    $('sitePlanCanals').style.display =
      showOverlays && proposed ? '' : 'none';
    $('sitePlanCanalCoping').style.display = proposed ? '' : 'none';
    const pathKey = $('sitePathKey');
    $('siteWaterKey').hidden = false;
    if (pathKey) pathKey.hidden = false;
    drawPlanRoutes();
    $('siteProposedKey').hidden = condition.value !== 'proposed';
    $('siteDepthField').hidden = condition.value !== 'proposed';
    const { scale, radius, edge, pastParcel } = planOutline(),
      conflicts =
        westVillageOverlaps(pin, edge, WEST_VILLAGE_WATER.river) ||
        (proposed &&
          westVillageOverlaps(pin, edge, WEST_VILLAGE_WATER.canals));
    footprint.setAttribute('transform', `translate(${pin.join(' ')})`);
    footprint.dataset.water = String(conflicts);
    footprint.dataset.pastParcel = String(pastParcel);
    $('siteFootprintCore').setAttribute('r', radius);
    $('siteFootprintExtent').setAttribute('r', edge);
    $('siteFootprintAxis').setAttribute(
      'd',
      `M0 ${-radius} V${-radius * 0.45} M0 ${radius} V${radius * 0.45}`
    );
    const adjustment = (Math.atan2(-registration.b, -registration.a) * 180) / Math.PI;
    $('siteFootprintAxis').setAttribute(
      'transform',
      `rotate(${sceneOptions().bearing - adjustment})`
    );
    $('sitePlanHelp').textContent = [
      pastParcel && 'The projected project envelope extends past the parcel boundary.',
      westVillagePumphouseDistance(westVillageToGround(pin, registration), registration) < edge * scale &&
        'The project envelope reaches the existing Pumphouse Theatre.',
      conflicts && (terrain ? 'Open 3D terrain to inspect the water crossing.'
        : 'Load terrain to study the water crossing.')
    ].filter(Boolean).join(' ');
    updateAttractionPlan();
  }

  // Show mapped routes and proposed lobby connections while objects are still being placed from above.
  function drawPlanRoutes() {
    const overlay = $('sitePlanCirculation'), ns = 'http://www.w3.org/2000/svg',
      support = supportPlan(building), reroute = support?.reroute,
      vectors = siteDistrictReroutedVectors(siteDistrictVectors(registration, WEST_VILLAGE_CIRCULATION), reroute),
      scale = westVillageScale(registration);
    overlay.replaceChildren();
    function line(points, width, color, label) {
      const item = document.createElementNS(ns, 'polyline');
      item.setAttribute('points', points.map(p => westVillageToPage(p, registration).join(',')).join(' '));
      item.setAttribute('stroke', color);
      item.setAttribute('stroke-width', Math.max(1.15, width / scale));
      item.setAttribute('stroke-linecap', 'round');
      item.setAttribute('stroke-linejoin', 'round');
      item.setAttribute('fill', 'none');
      if (label) {
        const title = document.createElementNS(ns, 'title');
        title.textContent = label;
        item.append(title);
      }
      overlay.append(item);
    }
    for (const path of vectors.paths) line(path.points, path.width, '#c19059');
    if (support) {
      for (const access of support.accesses) for (const route of [access.innerWalk,access].filter(Boolean))
        line(route.nodes.map(([station])=>route.at(station)),route.width,'#9a724a');
      const climb = support.climbingPlaza;
      if (climb) line(climb.nodes.map(([station])=>climb.at(station)),climb.width,'#9a724a');
      const ties = [...support.accesses.map(access=>access.districtTie),climb?.tie,...support.publicZones.map(zone=>zone.link)]
        .filter(tie => tie?.a);
      for (const tie of ties) line([tie.a, tie.b], tie.width, '#9a724a');
      if (support.publicCutThrough) line(support.publicCutThrough.map(([x,,z])=>[x,z]), 2.3, '#9a724a');
      if (support.boatBay) {
        const bay = support.boatBay;
        for (const outline of [...siteFirehallFootprints(bay),bay.connection.outline])
          line([...outline,outline[0]], 0.64, '#804f45', 'Marine Firehall');
        for (const offset of bay.slipCenters)
          line([bay.point(bay.rim-2.0,offset),bay.point(bay.end+1.7,offset)], 0.48, '#5d7e80', 'Boat launch');
      }
    }
    if (building) {
      const placed = support ? placedModel(building) : building, atrium = planAtriumClimbing(placed),
        exterior = placed.feature.climbing, { position, bearing } = sceneOptions(),
        facing = bearing * Math.PI / 180;
      for (const [r, angle, half, label] of [
        ...(exterior ? [[exterior.face, exterior.angle, exterior.half, 'Outdoor climbing wall']] : []),
        ...(atrium ? [[atrium.rows[0].radius, atrium.pad.angle, atrium.rows[0].width / (2 * atrium.rows[0].radius), 'Atrium climbing wall']] : [])
      ]) line(Array.from({ length: 9 }, (_, i) => siteLine(position, angle + facing + (i / 4 - 1) * half)(r)),
        0.8, '#5d7068', label);
    }
  }

  function siteObjects() {
    return [
      ...(attractions.wheel ? [{ kind: 'wheel', index: 0, point: attractions.wheel }] : []),
      ...Object.entries(fields).flatMap(([kind, field]) => attractions[field].map((value, index) => ({
        kind, index, ...(drawingTools.has(kind) ? { outline: value } : kind === 'plaza' ? value : { point: value })
      }))),
      ...(freightPin ? [{ kind: 'freight', index: 0, point: freightPin }] : [])
    ].map(object => {
      const {kind,index,type} = object, field = fields[kind],
        label = kind === 'plaza' && type !== 'auto' ? SITE_PLAZA_TYPES[type] : SITE_ATTRACTION_NAMES[kind],
        code = {wheel:'W',swing:'S',dock:'D',bumper:'H',coaster:'C',juniper:'J',plaza:'P',freight:'T'}[kind];
      return { ...object, key: kind + ':' + index, label:label + (field ? ' ' + (index + 1) : ''),
        badge:code + (field ? index + 1 : '') };
    });
  }

  function placedFit(object, fit, support) {
    if (object.kind === 'juniper') return undefined;
    if (object.kind === 'freight') return support?.moduleBerth ?? null;
    return fields[object.kind] ? fit?.[fields[object.kind]]?.[object.index] : fit?.wheel;
  }

  function fittedMapPoint(object, fit, support) {
    const placed = placedFit(object,fit,support), point = placed?.landing ?? placed?.center;
    const location = Array.isArray(point) ? point : object.kind === 'freight' ? placed?.point : placed?.origin;
    return location ? westVillageToPage(location,registration) : object.point;
  }

  function updateAttractionPlan() {
    if (panel.hidden || mode !== 'plan') return;
    const tool = attractionTool.value, overlay = $('siteAttractionOverlay'), ns = 'http://www.w3.org/2000/svg',
      objects = siteObjects(), selected = objects.find(object => object.key === selectedObject),
      support = terrain ? supportPlan(building) : null,
      fit = cachedAttractionFit(support), adding = !['select','building'].includes(tool),
      drawing = drawingTools.has(tool), line = isCoasterLine(tool), track = tool === 'coaster-track',
      editing = tool === 'coaster-elements', draftReady = drawing && validDraft(tool,line),
      selectedCoaster = selected?.kind === 'coaster',
      inks = { wheel:'#9f6149', swing:'#4e6477', dock:'#356e66', plaza:'#856133',
        juniper:'#396b43', bumper:'#99614b', coaster:'#704981', 'coaster-line':'#704981',
        'coaster-track':'#704981', freight:'#895f25' },
      statusFor = object => object.kind === 'juniper' ? 'Outline saved' : !terrain ? 'Terrain needed' :
        object.kind !== 'freight' && !fit ? 'Fit pending' : placedFit(object,fit,support) ? 'Fitted' : 'Needs a new location',
      markerUnits = 1 / (plan.getScreenCTM()?.a || 1);
    overlay.dataset.tool = tool;
    plan.dataset.tool = tool;
    overlay.replaceChildren();
    function element(name, attrs, parent = overlay) {
      const node = document.createElementNS(ns,name);
      for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
      parent.append(node);
      return node;
    }
    function label(text, parent) {
      element('title', {}, parent).textContent = text;
    }
    function outline(points, color, fill, key, close = true) {
      return element(close && points.length > 2 ? 'polygon' : 'polyline', {
        points: points.map(p=>p.join(',')).join(' '), fill: fill || 'none', stroke: color,
        'stroke-width': key && key === selectedObject ? 3 : 1.7, 'stroke-dasharray': '6 4',
        'vector-effect':'non-scaling-stroke',
        ...(key && tool === 'select' ? { 'data-site-object': key } : { 'pointer-events':'none' })
      });
    }
    function marker(point, object, active, missing) {
      const group = element('g', { transform:`translate(${point.join(' ')})`,
        'data-site-object':object.key, ...(object.kind === 'wheel' ? {'data-site-wheel':''} : {}) });
      label(object.label + ' · ' + statusFor(object),group);
      element('circle',{ r:13*markerUnits,fill:'transparent' },group);
      element('circle',{ r:(active ? 10.5 : 8.8)*markerUnits, fill:missing ? '#fffaf0' : inks[object.kind],
        stroke:active || missing ? inks[object.kind] : '#fffdf5', 'stroke-width':active ? 3.4 : 1.4,
        'vector-effect':'non-scaling-stroke', ...(active ? {'data-selected-marker':''} : {}) },group);
      const text = element('text',{ y:3.1*markerUnits,'font-size':9.7*markerUnits,'font-weight':750,
        'text-anchor':'middle',fill:missing ? inks[object.kind] : '#fffdf5','pointer-events':'none' },group);
      text.textContent = object.badge;
    }
    if (fit && support) {
      const rooms = districtWalkingStudy(placedModel(building),fit)?.pathRooms ?? [];
      for (const room of rooms) {
        const points = room.bounds.map(p=>westVillageToPage(p,registration));
        element('polygon',{points:points.map(p=>p.join(',')).join(' '), fill:'#92a48695',stroke:'#596b55',
          'stroke-width':0.85,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
      }
      for (const park of fit.rinseParks ?? []) {
        const winter = renderConditions().winter;
        label(winter ? 'Infinite Rinse winter play court' : 'Infinite Rinse splash park',
          outline(park.bounds.map(p=>westVillageToPage(p,registration)),'#796281',winter ? '#b9cfd5b5' : '#87abb295',null));
      }
      const monuments = support.rinseMonuments;
      if (monuments) {
        const page = ([x,,z])=>westVillageToPage([x,z],registration),
          arrow = siteRinseFlowArrow(monuments.feed,12);
        label('Incoming Infinite Rinse pipe toward Poly Nation',
          outline(monuments.feed.map(page),SITE_RINSE_BANK_FEED,null,null,false));
        if (arrow.length) outline(arrow.map(p=>westVillageToPage(p,registration)),SITE_RINSE_BANK_FEED,null,null,false);
        for (const {point,radius,color} of monuments.towers) {
          const [cx,cy] = westVillageToPage(point,registration);
          label('North-bank cattail in-pipe',element('circle',{cx,cy,r:Math.max(1.55,radius/westVillageScale(registration)),
            fill:color,stroke:'#fffaf1','stroke-width':.55,'pointer-events':'none','data-rinse-tower':''}));
        }
      }
    }
    // Draw areas first and markers last, so overlapping areas never swallow a point selection.
    for (const object of objects.filter(object=>object.outline)) {
      const { outline:points, index, key, kind } = object, color = inks[kind];
      label(object.label,outline(points,color,kind === 'coaster' ? '#875d922b' : '#4e7b543b',key));
      const ride = kind === 'coaster' && fit?.coasters[index];
      const sketch = kind === 'coaster' && object === selected && !adding && attractions.coasterDesigns?.[index]?.sketch;
      if (sketch) outline(sketch,'#a380a7',null,null);
      if (ride) element('polyline',{ points:[...ride.track,ride.track[0]].map(([x,,z])=>westVillageToPage([x,z],registration).join(',')).join(' '),
        fill:'none',stroke:color,'stroke-width':editing && object === selected ? 2.5 : 1.35,
        'vector-effect':'non-scaling-stroke','pointer-events':'none' });
    }
    const berth = support?.moduleBerth;
    if (berth && !freightPin) {
      const [x,y] = westVillageToPage(berth.point,registration);
      label('Automatic module transfer berth',element('rect',{ x:x-3,y:y-3,width:6,height:6,rx:0.7,fill:'#b99252',
        stroke:'#fffcf4','stroke-width':1.15,'pointer-events':'none' }));
    }
    for (const object of [...objects.filter(object=>object !== selected),...(selected ? [selected] : [])]) {
      const point = object.outline ? siteOutlineCenter(object.outline) :
        (object.kind === 'wheel' && wheelDrag) || fittedMapPoint(object,fit,support);
      if (point) marker(point,object,object === selected,statusFor(object) === 'Needs a new location');
    }
    if (selectedCoaster && (editing || !adding)) {
      const pins = editing ? coasterPins : attractions.coasterDesigns?.[selected.index]?.pins ?? [];
      for (const [index,{kind,point:[x,y]}] of pins.entries()) {
        const group = element('g',{ transform:`translate(${x} ${y})`,
          ...(editing ? {'data-site-coaster-pin':index} : {'pointer-events':'none'}) });
        label(kind === 'loop' ? 'Loop pin' : 'Corkscrew pin',group);
        element('circle',{ r:8*markerUnits,fill:'#fff8e9',stroke:inks.coaster,'stroke-width':1.4,
          'vector-effect':'non-scaling-stroke' },group);
        element('text',{ y:3*markerUnits,fill:inks.coaster,'font-size':9*markerUnits,'text-anchor':'middle',
          'font-weight':750,'pointer-events':'none' },group).textContent = kind === 'loop' ? 'L' : 'C';
      }
    }
    if (placementDraft.length) {
      outline(placementDraft,inks[tool],!line && !track && draftReady ? '#7b68912b' : null,null,false);
      if (!line && placementDraft.length > 2)
        outline([placementDraft.at(-1),placementDraft[0]],inks[tool],null,null,false);
      for (const [i,[x,y]] of placementDraft.entries()) element('circle',{cx:x,cy:y,r:(i ? 3.5 : 5)*markerUnits,
        fill:i ? inks[tool] : '#fffaf0',stroke:inks[tool],'stroke-width':1.5,
        'vector-effect':'non-scaling-stroke', ...(i === 0 && !line && !track ? {'data-site-close-outline':''} : {'pointer-events':'none'}) });
    }
    const options = objects.map(object=>[object.kind,object.key,`${object.badge} · ${object.label}${statusFor(object) === 'Needs a new location' ? ' · Needs refit' : ''}`]),
      stamp = JSON.stringify(options);
    if (placedObjects.dataset.layout !== stamp) {
      const groups = new Map();
      for (const [kind,key,title] of options) {
        if (!groups.has(kind)) {
          const group = document.createElement('optgroup');
          group.label = SITE_ATTRACTION_NAMES[kind];
          groups.set(kind,group);
        }
        groups.get(kind).append(new Option(title,key));
      }
      placedObjects.replaceChildren(new Option(objects.length ? 'Choose a placed object' : 'No placed objects',''),...groups.values());
      placedObjects.dataset.layout = stamp;
    }
    placedObjects.value = selected?.key ?? '';
    placedObjects.disabled = editorBusy || !objects.length;
    attractionTool.disabled = editorBusy;
    $('siteObjectCount').textContent = objects.length ? `(${objects.length})` : '';
    $('sitePlazaTypeField').hidden = tool !== 'plaza';
    plazaType.disabled = editorBusy;
    $('siteWheelOBJField').hidden = (tool !== 'wheel' && selected?.kind !== 'wheel');
    $('siteLocateAttraction').disabled = !selected || editorBusy;
    $('siteMoveAttraction').disabled = $('siteRemoveAttraction').disabled = !selected || tool !== 'select' || editorBusy;
    $('siteMoveAttraction').textContent = selected?.outline ? 'Redraw' : 'Move';
    $('siteRemoveAttraction').textContent = selected?.kind === 'freight' ? 'Use automatic' : 'Delete';
    $('siteUndoAttraction').hidden = !undoObjectEdit || adding;
    $('siteUndoAttraction').disabled = editorBusy;
    $('siteAddAnother').hidden = tool !== 'select' || !selected || !fields[selected.kind];
    $('siteAddAnother').disabled = editorBusy || attractions[fields[selected?.kind]]?.length >= placementLimits[selected?.kind];
    $('siteCancelPlacement').hidden = !adding;
    $('siteCancelPlacement').disabled = editorBusy;
    $('siteEditCoaster').hidden = $('siteRedrawTrack').hidden = !selectedCoaster || adding;
    $('siteEditCoaster').disabled = editorBusy || !terrain;
    $('siteRedrawTrack').disabled = editorBusy;
    $('siteCoasterInversionsField').hidden = !editing && !(drawing && tool.startsWith('coaster'));
    $('siteCoasterInversionsLabel').textContent = editing ? 'Other inversions' : 'Inversions';
    $('siteCoasterPinField').hidden = !editing;
    coasterInversions.disabled = pinKind.disabled = editorBusy;
    $('siteUndoPoint').hidden = $('siteCloseCoaster').hidden = !drawing && !editing;
    $('siteUndoPoint').textContent = editing ? 'Undo pin' : 'Undo point';
    $('siteUndoPoint').disabled = editorBusy || !(editing ? coasterPins.length : placementDraft.length);
    $('siteCloseCoaster').textContent = editing ? 'Apply track elements' : tool === 'juniper' ? 'Plant grove' : 'Generate coaster';
    $('siteCloseCoaster').disabled = editorBusy || !(editing ? movingObject : draftReady) || (tool !== 'juniper' && !terrain);
    $('siteReviewFits').hidden = !terrain || Boolean(fit) || adding || !objects.some(object=>!['freight','juniper'].includes(object.kind));
    $('siteReviewFits').disabled = editorBusy;
    const prompts = {
      building:'Click inside Parcel 4 to move the building. Use the arrow keys for 5 m steps.',
      select:selected ? `${selected.label} · ${statusFor(selected)}` : 'Select a marker or choose an object from the list.',
      wheel:'Click near the south bank of the Bow River. To reposition the wheel, you can also drag its marker.',
      coaster:line ? 'Choose Generate coaster to use the line. Keep clicking to outline an area.' :
        'Click around an area or draw a line, then choose Generate coaster.',
      'coaster-line':'Drag a line or click points along it, then choose Generate coaster. Shift-drag pans the map.',
      'coaster-track':'Trace one full circuit and cross earlier runs for overpasses. Leave a long straight for boarding. Generate coaster closes the circuit.',
      'coaster-elements':'Click a run to pin the selected element. Click a pin to remove it, then apply your changes.',
      swing:'Click near a canal to fit the swing boat and its shore access.',
      bumper:'Click near a canal bank to fit the hovercraft launch dock.',
      dock:'Click near a canal to fit a dock and shore access.',
      plaza:'Choose a plaza type and click near a walking route.',
      freight:'Click a canal reach under the gantry to set a transfer berth.',
      juniper:'Click around the grove. Click the first point to close it, or choose Plant grove.'
    };
    const requiresTerrain = adding && !terrain && tool !== 'juniper',
      action = movingObject ? `${movingObject.outline ? 'Redraw' : 'Move'} ${movingObject.label}. ` : '',
      points = drawing ? ` ${placementDraft.length} ${placementDraft.length === 1 ? 'point' : 'points'}.` :
        editing ? ` ${coasterPins.length} of ${COASTER_PIN_LIMIT} pins.` : '',
      invalid = drawing && placementDraft.length >= (line ? 2 : 3) && !draftReady,
      invalidHint = line ? 'Keep the line on the mapped site.' : tool === 'juniper' ?
        'Keep the whole outline inside Parcel 4 with no crossed edges. Undo a point to fix it.' :
        'Add another corner or undo a point. The closed outline must stay on the mapped site with no crossed edges.',
      notice = attractionNotice || action + (requiresTerrain ? 'Load terrain to fit this object.' :
        (invalid ? invalidHint : prompts[tool]) + points),
      live = $('siteAttractionStatus');
    if (live.textContent !== notice) live.textContent = notice;
  }

  // A failed location or outline leaves all saved objects intact.
  function editPending(label, work) {
    if (editorBusy) return;
    const requested = editorRevision;
    editorBusy = true;
    attractionNotice = label;
    updateAttractionPlan();
    return appWork.run(label,() => requested === editorRevision ? work() : null).catch(error => {
      console.error(error);
      if (requested === editorRevision) attractionNotice = 'The placement could not be checked. Try again.';
    }).finally(() => {
      if (requested !== editorRevision) return;
      editorBusy = false;
      updateAttractionPlan();
    });
  }

  function selectObject(key, notice = '') {
    selectedObject = key;
    movingObject = null;
    placementDraft = [];
    coasterPins = [];
    attractionNotice = notice;
    attractionTool.value = 'select';
    updateAttractionPlan();
  }

  function beginPlacement(kind, selected = null) {
    movingObject = selected;
    selectedObject = selected?.key ?? '';
    placementDraft = [];
    const saved = selected?.kind === 'coaster' ? attractions.coasterDesigns?.[selected.index] : null;
    coasterPins = kind === 'coaster-elements' ? (saved?.pins ?? []).slice() : [];
    coasterInversions.value = saved?.other ?? (kind === 'coaster-track' ? 'none' : 'auto');
    attractionNotice = '';
    attractionTool.value = kind;
    if (kind === 'plaza' && selected) plazaType.value = selected.type;
    updatePlan();
  }

  function rememberObjectEdit() {
    const plan = supportPlan(building);
    undoObjectEdit = { attractions,freightPin,selection:selectedObject,plan,fit:cachedAttractionFit(plan) };
  }

  function fitAttractionPlacement(kind, point, { areas = null, design = null } = {}) {
    if (!terrain || !building) {
      attractionNotice = 'Load terrain to fit this object.';
      return updateAttractionPlan();
    }
    if (['swing','bumper','dock','freight'].includes(kind) && condition.value !== 'proposed') {
      attractionNotice = 'Choose Proposed canals in the terrain study to fit this object.';
      return updateAttractionPlan();
    }
    if (!drawingTools.has(kind) && !validSitePoint(point)) return;
    const field = fields[kind], index = field ? movingObject?.index ?? attractions[field].length : 0;
    if (index >= placementLimits[kind]) {
      attractionNotice = 'Remove an existing object of this type before adding another.';
      return updateAttractionPlan();
    }
    return editPending(kind === 'coaster' ? 'Fitting coaster track and supports…' : `Fitting ${SITE_ATTRACTION_NAMES[kind].toLowerCase()}…`, () => {
      const support = supportPlan(building),
        trialPlan = kind === 'freight' ? siteFoundationPlan(building,terrain,{
          ...sceneOptions(),freightHint:westVillageToGround(point,registration)
        }) : support,
        next = field ? { ...attractions, [field]:attractions[field].slice() } :
          kind === 'wheel' ? { ...attractions,wheel:point } : attractions;
      if (kind === 'freight' && !trialPlan.moduleBerth) {
        attractionNotice = 'The gantry needs more clear water here for the transfer float and its approach.';
        return;
      }
      if (field) next[field][index] = kind === 'plaza' ? {point,type:plazaType.value} : point;
      if (kind === 'coaster' && (design || next.coasterDesigns)) {
        next.coasterDesigns = next.coasters.map((_,i)=>i === index ? design : attractions.coasterDesigns?.[i] ?? null);
      }
      const fit = planSiteAttractions(next, terrain, trialPlan.surface, registration, trialPlan,
          areas && { index, areas }),
        placed = placedFit({kind,index},fit,trialPlan);
      if (!placed) {
        attractionNotice = {
          coaster:design?.pins.length ? 'The pinned elements could not fit together near those runs. Try a straighter section away from the station, lift or crossover.' :
            design?.sketch ? 'The sketched track could not fit. Leave a longer dry boarding straight, round the tight corners or give the crossing ramps more room.' :
            areas ? 'No supported circuit fits along this line. Try a longer line with room beside it for the return track and supports.' :
            'No circuit passed the fit checks. Try widening a tight part of the outline or leaving a longer dry edge for the station and supports.',
          bumper:'This reach needs a usable bank landing and room to launch the fleet.',
          plaza:'This location needs a dry, level pocket near a path.'
        }[kind] ?? 'There is no clear bank and shore access near this point.';
        return;
      }
      const prior = fittedSiteAttractions(support),
        displaced = siteObjects().find(object => object.key !== kind + ':' + index &&
        placedFit(object,prior,support) && !placedFit(object,fit,trialPlan));
      if (displaced) {
        attractionNotice = `This placement would displace ${displaced.label}. Try another location.`;
        return;
      }
      rememberObjectEdit();
      if (areas) next[field][index] = placed.pageOutline;
      attractions = next;
      if (kind === 'freight') freightPin = point;
      const notice = kind === 'coaster' ? [
        `${Math.round(placed.metrics.length)} m of track`, `${Math.round(placed.metrics.height)} m high`,
        `${placed.inversions} ${placed.inversions === 1 ? 'inversion' : 'inversions'}` + (placed.corkscrews ?
          ` (${placed.corkscrews} ${placed.corkscrews === 1 ? 'corkscrew' : 'corkscrews'})` : ''),
        ...(placed.crossings.length ? [`${placed.crossings.length} ${placed.crossings.length === 1 ? 'overpass' : 'overpasses'}`] : []),
        `${placed.cars} cars`
      ].join(' · ') : SITE_ATTRACTION_NAMES[kind] + (movingObject ? ' moved.' : ' fitted.');
      selectObject(kind + ':' + index,notice);
      if (kind === 'freight') return queueChange();
      // Preserve the clicked location and reuse the accepted fit on the plan and in 3D.
      updateAttractions({ plan:support,fit });
    });
  }

  function changed({ refreshWater = false, fit = false } = {}) {
    if (refreshWater) refreshSurface();
    revision++;
    const activeDesign = designConstraints();
    if (lastDesign !== activeDesign && model) update({ preserveAllocation: true, notifyViews: false });
    building = model ?? building;
    lastDesign = activeDesign;
    updatePlan();
    syncStatus();
    if (panel.hidden || mode === 'plan') terrainNeedsFit ||= fit;
    else rebuild(fit);
    save();
    document.dispatchEvent(new CustomEvent('west-village-change', { detail: { model } }));
  }

  let queuedChange;
  function queueChange({ refreshWater = false, fit = false } = {}) {
    if (!terrain) return changed({ refreshWater, fit });
    if (queuedChange) {
      queuedChange.refreshWater ||= refreshWater;
      queuedChange.fit ||= fit;
      return;
    }
    queuedChange = { refreshWater, fit };
    return appWork.run('Updating the site and building…', () => {
      const options = queuedChange;
      queuedChange = null;
      changed(options);
    });
  }

  function setMode(value, draw = true) {
    if (mode !== value && [mode, value].includes('subgrade')) {
      stopModelMotion();
      scene = attractionMotion = null;
      terrainNeedsFit = true;
      Object.assign(view, value === 'subgrade' ? SITE_SUBGRADE_CAMERA : { az: -0.84, el: 0.57 });
    }
    if (mode !== value && attractionMotion) attractionMotion.time = 0;
    mode = value;
    save();
    if (panel.hidden) return;
    const showPlan = mode === 'plan';
    $('sitePlaceMode').setAttribute('aria-pressed', String(showPlan));
    $('siteTerrainMode').setAttribute('aria-pressed', String(mode === 'terrain'));
    $('siteSubgradeMode').setAttribute('aria-pressed', String(mode === 'subgrade'));
    subgradeTarget.closest('label').hidden = mode !== 'subgrade' || !terrain;
    subgradeField.hidden = mode !== 'subgrade' || !terrain;
    $('sitePlanPanel').hidden = $('sitePlanField').hidden = $('sitePlanExtentField').hidden = !showPlan;
    $('siteTerrainPanel').hidden = showPlan;
    if (showPlan || !scene) $('siteCirculationStatus').hidden = true;
    $('siteTerrainEmpty').hidden = Boolean(terrain);
    $('siteViewport').hidden = !terrain;
    if (showPlan) {
      stopModelMotion();
      releaseTerrainPreview();
      updatePlan();
    } else {
      $('sitePlanImage').removeAttribute('href');
      if (draw && terrain && !scene) appWork.run('Preparing the site view…', () => {
        if (mode === value && !scene) rebuild();
      });
    }
  }

  load.onclick = async () => {
    if (load.disabled) return;
    load.disabled = true;
    $('designSiteLoad').disabled = true;
    $('designSiteLoad').textContent = 'Loading terrain…';
    if (!panel.hidden) status.textContent = 'Loading live terrain…';
    const controller = terrainRequest = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 26000);
    try {
      await appWork.run('Loading terrain and updating the building…', async () => {
        if (terrainRequest !== controller) return;
        const loaded = await loadWestVillageTerrain(controller.signal);
        if (terrainRequest !== controller) return;
        controller.signal.throwIfAborted();
        terrain = loaded;
        saveTerrain();
        directions = null;
        refreshSurface();
        terrainError = '';
        const placing = !panel.hidden && mode === 'plan' && !['select','building'].includes(attractionTool.value);
        setMode(placing || mode === 'subgrade' ? mode : 'terrain', false);
        changed({ fit: true });
      });
    } catch {
      if (terrainRequest === controller)
        terrainError = terrain
          ? 'Live refresh was unavailable. The previous elevation surface is still shown.'
          : 'Live elevation providers are unavailable. You can continue placing the building on the plan.';
    } finally {
      clearTimeout(timeout);
      if (terrainRequest === controller) {
        terrainRequest = null;
        load.disabled = false;
        syncStatus();
      }
    }
  };

  function place(point) {
    if (!westVillageInside(point)) {
      directions = 'Choose a point inside Parcel 4.';
      syncStatus();
      return;
    }
    directions = null;
    pin = point;
    // Returning from the plan should follow the moved building when its close-up is active.
    if (focusBuilding) terrainNeedsFit = true;
    return queueChange();
  }

  const parcelBounds = [Math.min(...parcel.map(p => p[0])) - 44, Math.min(...parcel.map(p => p[1])) - 38,
      Math.max(...parcel.map(p => p[0])) + 44, Math.max(...parcel.map(p => p[1])) + 18],
    extentControl = $('sitePlanExtent');
  let planInitialized = false, planBox;
  function basePlanBox() {
    const [x,y,right,bottom] = parcelBounds;
    return extentControl.value === 'district' ? frame : [x,y,right-x,bottom-y];
  }
  function setPlanBox([x,y,w,h], redraw = true) {
    const [left,top,width,height] = basePlanBox(), margin = Math.min(width,height)*0.09;
    planBox = [clamp(x,left-margin,left+width-w+margin),clamp(y,top-margin,top+height-h+margin),w,h];
    plan.setAttribute('viewBox',planBox.join(' '));
    $('siteMapZoomOut').disabled = w >= width * 0.999;
    $('siteMapZoomIn').disabled = w <= width * 0.131;
    if (redraw && planInitialized) updateAttractionPlan();
  }
  function setPlanExtent() {
    setPlanBox(basePlanBox());
  }
  function zoomPlan(factor, anchor) {
    const [x,y,w,h] = planBox, [, , fullWidth] = basePlanBox(),
      scale = clamp(w*factor/fullWidth,0.13,1)*fullWidth/w,
      [a,b] = anchor ?? [x+w/2,y+h/2];
    setPlanBox([a+(x-a)*scale,b+(y-b)*scale,w*scale,h*scale]);
  }
  extentControl.onchange = setPlanExtent;
  $('siteMapZoomIn').onclick = () => zoomPlan(0.75);
  $('siteMapZoomOut').onclick = () => zoomPlan(1.34);
  $('siteMapFit').onclick = setPlanExtent;
  plan.addEventListener('wheel',event => {
    const point = eventOnPlan(event);
    if (!point || editorBusy) return;
    event.preventDefault();
    zoomPlan(Math.exp(clamp(event.deltaY,-170,170)*0.0022),point);
  },{passive:false});
  new ResizeObserver(()=>{ if (planInitialized) updateAttractionPlan(); }).observe(plan);
  function initializePlan() {
    const [left, top, width, height] = frame, [west, north, east, south] = limits;
    if (!planBox) setPlanExtent();
    $('sitePumphouseFootprint').setAttribute('points', WEST_VILLAGE_PUMPHOUSE.footprint.map(point => point.join(',')).join(' '));
    $('siteParcelBoundary')?.setAttribute('points', parcel.map((point) => point.join(',')).join(' '));
    $('siteParcelLabel')?.setAttribute('x', '329');
    $('siteParcelLabel')?.setAttribute('y', '492');
    for (const [id, x, y, w, h] of [
      ['sitePlanImage', left, top, width, height],
      ['siteStudyLimits', west, north, east - west, south - north]
    ]) {
      const element = $(id);
      for (const [name, value] of Object.entries({ x, y, width: w, height: h }))
        element.setAttribute(name, value);
    }
    const svgTriangles = (triangles) =>
      triangles.map(([x, y, u, v, p, q]) => `M${x} ${y}L${u} ${v} ${p} ${q}Z`).join('');
    $('sitePlanRiver').setAttribute('d', svgTriangles(WEST_VILLAGE_WATER.river));
    $('sitePlanCanals').setAttribute('d', svgTriangles(WEST_VILLAGE_WATER.canals));
    $('sitePlanCanalCoping').setAttribute('d', westVillagePlanCanalBanks().map(([a, b]) => `M${a.join(' ')}L${b.join(' ')}`).join(''));
    planInitialized = true;
  }
  function eventOnPlan(event) {
    const screen = plan.getScreenCTM();
    if (!screen) return null;
    // An SVG can show more of the map than its viewBox on a wide or tall screen.
    const { left, top, right, bottom } = plan.getBoundingClientRect(), { clientX, clientY } = event;
    if (clientX < left || clientX > right || clientY < top || clientY > bottom) return null;
    const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(screen.inverse());
    return [x,y];
  }
  plan.onclick = (event) => {
    if (suppressAttractionClick || editorBusy) return;
    const point = eventOnPlan(event), tool = attractionTool.value;
    if (!point) return;
    const key = event.target.closest('[data-site-object]')?.dataset.siteObject;
    if (tool === 'select') return selectObject(key ?? '');
    if (tool === 'building') return key ? selectObject(key) : place(point);
    if (tool === 'coaster-elements') {
      const pin = event.target.closest('[data-site-coaster-pin]');
      if (pin) {
        coasterPins.splice(Number(pin.dataset.siteCoasterPin),1);
        attractionNotice = '';
        return updateAttractionPlan();
      }
      if (coasterPins.length >= COASTER_PIN_LIMIT)
        attractionNotice = 'Remove a pin before adding another.';
      else {
        const ride = fittedSiteAttractions(supportPlan(building))?.coasters[movingObject?.index];
        const snapped = ride && coasterPinOnTrack(ride.track.map(([x,,z])=>westVillageToPage([x,z],registration)),
          point,14/(plan.getScreenCTM()?.a || 1));
        if (snapped) {
          coasterPins.push({ kind:pinKind.value,point:snapped.point,heading:snapped.heading });
          attractionNotice = '';
        } else attractionNotice = 'Click close to the selected coaster rail. At a crossing, click a little along the run you want.';
      }
      return updateAttractionPlan();
    }
    if (drawingTools.has(tool)) {
      attractionNotice = '';
      if (event.target.closest('[data-site-close-outline]') && placementDraft.length > 2)
        return finishPlacementDrawing();
      if (!drawingBoundary(tool)(point)) attractionNotice = tool === 'juniper' ? 'Keep the drawing inside Parcel 4.' :
        'Keep the drawing on the mapped site.';
      else if (placementDraft.length >= (tool === 'coaster-track' ? COASTER_SKETCH_LIMIT : 50))
        attractionNotice = 'The drawing reached its point limit. Undo a point or finish the circuit.';
      else if (!placementDraft.length || Math.hypot(...sub(point,placementDraft.at(-1))) > 0.9) placementDraft.push(point);
      return updateAttractionPlan();
    }
    fitAttractionPlacement(tool,point);
  };

  // Start a coaster with a continuous sketch or with clicks. Shift-drag keeps map navigation available.
  plan.onpointerdown = event => {
    if (editorBusy || event.button !== 0 || planPointer) return;
    suppressAttractionClick = false;
    const tool = attractionTool.value, trace = tool === 'coaster-line' || (['coaster','coaster-track'].includes(tool) && !placementDraft.length);
    planPointer = { id:event.pointerId, x:event.clientX, y:event.clientY, box:[...planBox], tool,
      guideStart: trace && !event.shiftKey ? eventOnPlan(event) : null,
      scale:plan.getScreenCTM()?.a || 1, wheel:attractionTool.value === 'wheel' && event.target.closest('[data-site-wheel]') };
  };
  function sampleCoasterGuide(event) {
    const point = eventOnPlan(event);
    if (!validSitePoint(point) || Math.hypot(...sub(point,placementDraft.at(-1))) < 0.9) return;
    const limit = attractionTool.value === 'coaster-track' ? COASTER_SKETCH_LIMIT : 50;
    if (placementDraft.length < limit) placementDraft.push(point);
    else if (attractionTool.value === 'coaster-track') {
      // Keep tracing after the draft cap by reclaiming the sample on the straightest part.
      let redundant = 1, error = Infinity;
      for (let i=1;i<placementDraft.length-1;i++) {
        const { distance } = canalWalkDistance(placementDraft[i],[placementDraft[i-1],placementDraft[i+1]]);
        if (distance >= error) continue;
        error = distance;
        redundant = i;
      }
      placementDraft.splice(redundant,1);
      placementDraft.push(point);
    } else placementDraft[limit-1] = point;
  }
  plan.onpointermove = event => {
    const start = planPointer;
    if (start?.id !== event.pointerId) return;
    const dx = event.clientX-start.x, dy = event.clientY-start.y;
    if (!start.dragging) {
      if (Math.hypot(dx,dy) < 5) return;
      start.dragging = true;
      plan.setPointerCapture(event.pointerId);
      if (start.guideStart) {
        start.previousDraft = placementDraft;
        placementDraft = [start.guideStart];
        attractionNotice = '';
        attractionTool.value = start.tool === 'coaster-track' ? start.tool : 'coaster-line';
      } else if (!start.wheel) plan.dataset.panning = '';
    }
    if (start.guideStart) {
      sampleCoasterGuide(event);
      updateAttractionPlan();
    } else if (start.wheel) {
      wheelDrag = eventOnPlan(event) ?? wheelDrag;
      if (wheelDrag) plan.querySelector('[data-site-wheel]')?.setAttribute('transform',`translate(${wheelDrag.join(' ')})`);
    } else {
      const [x,y,w,h] = start.box;
      setPlanBox([x-dx/start.scale,y-dy/start.scale,w,h],false);
    }
  };
  function endPointer(event, cancel) {
    const start = planPointer;
    if (start?.id !== event.pointerId) return;
    planPointer = null;
    delete plan.dataset.panning;
    if (!start.dragging) return;
    suppressAttractionClick = true;
    if (start.guideStart) {
      if (cancel) {
        placementDraft = start.previousDraft;
        attractionTool.value = start.tool;
      } else sampleCoasterGuide(event);
    }
    const point = start.wheel && !cancel ? eventOnPlan(event) : null;
    wheelDrag = null;
    if (point) fitAttractionPlacement('wheel',point);
    else updateAttractionPlan();
    // Touch can deliver the synthetic click after pointerup.
    setTimeout(() => { suppressAttractionClick = false; },350);
  }
  plan.onpointerup = event => endPointer(event,false);
  plan.onpointercancel = event => endPointer(event,true);
  plan.onpointerleave = event => {
    if (!planPointer?.dragging) endPointer(event,true);
  };

  attractionTool.onchange = () => beginPlacement(attractionTool.value);
  placedObjects.onchange = () => selectObject(placedObjects.value);
  $('siteMoveAttraction').onclick = () => {
    const selected = siteObjects().find(object=>object.key===selectedObject);
    if (selected) beginPlacement(selected.kind,selected);
  };
  $('siteRedrawTrack').onclick = () => {
    const selected = siteObjects().find(object=>object.key===selectedObject && object.kind === 'coaster');
    if (selected) beginPlacement('coaster-track',selected);
  };
  $('siteEditCoaster').onclick = () => {
    const selected = siteObjects().find(object=>object.key===selectedObject && object.kind === 'coaster');
    if (!selected || editorBusy) return;
    const support = supportPlan(building);
    if (cachedAttractionFit(support)?.coasters[selected.index]) return beginPlacement('coaster-elements',selected);
    return editPending('Checking the selected track…',() => {
      if (fittedSiteAttractions(support)?.coasters[selected.index]) beginPlacement('coaster-elements',selected);
      else attractionNotice = 'Fit the selected coaster before placing elements.';
    });
  };
  coasterInversions.onchange = () => { attractionNotice = ''; updateAttractionPlan(); };
  $('siteAddAnother').onclick = () => {
    const selected = siteObjects().find(object=>object.key===selectedObject);
    if (!selected) return;
    if (selected.kind === 'plaza') plazaType.value = selected.type;
    beginPlacement(selected.kind);
  };
  $('siteLocateAttraction').onclick = () => {
    const object = siteObjects().find(candidate=>candidate.key===selectedObject);
    if (!object) return;
    const support = supportPlan(building), fit = cachedAttractionFit(support),
      point = object.outline ? siteOutlineCenter(object.outline) : fittedMapPoint(object,fit,support),
      size = object.outline ? Math.max(...object.outline.map(p=>Math.hypot(...sub(p,point)))) : 18;
    const [x,y,w,h] = basePlanBox();
    if (point[0]<x || point[0]>x+w || point[1]<y || point[1]>y+h) extentControl.value = 'district';
    const [, , width,height] = basePlanBox(), scale = clamp((2*size+22)/Math.min(width,height),0.18,1);
    setPlanBox([point[0]-width*scale/2,point[1]-height*scale/2,width*scale,height*scale]);
  };

  function finishPlacementDrawing() {
    const kind = attractionTool.value;
    if (editorBusy) return;
    const other = coasterInversions.value;
    if (kind === 'coaster-elements') {
      const index = movingObject?.index, ride = fittedSiteAttractions(supportPlan(building))?.coasters[index];
      if (!ride) return;
      const rail = ride.track.map(([x,,z])=>westVillageToPage([x,z],registration));
      if (coasterPins.some(({ point,heading })=>{
        const snapped = coasterPinOnTrack(rail,point,Infinity,heading);
        return ride.sections[snapped?.segment] === 'station';
      })) {
        attractionNotice = 'The pinned elements could not fit on the boarding straight. Move the pin beyond the station.';
        return updateAttractionPlan();
      }
      const design = { ...attractions.coasterDesigns?.[index], other, pins:coasterPins.slice(),
        alignment:ride.alignment.map(([x,,z])=>westVillageToPage([x,z],registration)),
        area:ride.area, station:ride.stationIndex, compact:ride.compact };
      return fitAttractionPlacement('coaster',movingObject.outline,{ design });
    }
    if (!drawingTools.has(kind)) return;
    const line = isCoasterLine(kind);
    if (!validDraft(kind,line)) {
      attractionNotice = kind === 'coaster-track' ? 'Draw one complete circuit with at least three points and room for a boarding straight.' :
        line ? 'Draw a line with at least two points on the mapped site.' :
        'Draw a complete area with no crossing edges.';
      return updateAttractionPlan();
    }
    const design = other === 'auto' ? null : { other, pins:[] };
    if (kind === 'coaster-track') {
      const areas = siteCoasterSketchAreas(placementDraft,registration,frame);
      if (areas.length) return fitAttractionPlacement('coaster',areas[0],{ areas, design:{ other, pins:[], sketch:placementDraft.slice() } });
      attractionNotice = 'Give the circuit enough width for its turns and supports.';
      return updateAttractionPlan();
    }
    if (line) {
      const areas = siteCoasterGuideAreas(placementDraft, registration, drawingBoundary(kind));
      if (areas.length) return fitAttractionPlacement('coaster',areas[0],{ areas,design });
      attractionNotice = 'Give the line more room for the return track and turns.';
      return updateAttractionPlan();
    }
    if (kind === 'coaster') return fitAttractionPlacement(kind,placementDraft,{ design });
    const index = movingObject?.index ?? attractions.forests.length;
    if (index >= placementLimits.juniper) {
      attractionNotice = 'Remove an existing grove before adding another.';
      return updateAttractionPlan();
    }
    const forests = attractions.forests.slice(), nextOutline = placementDraft;
    return editPending('Checking the grove outline…', () => {
      if (terrain && building && !groveHasRoom(nextOutline)) {
        attractionNotice = 'The grove needs some dry planting space clear of paths and structures.';
        return;
      }
      const plan = supportPlan(building), fit = cachedAttractionFit(plan);
      rememberObjectEdit();
      forests[index] = nextOutline;
      attractions = { ...attractions,forests };
      selectObject(kind + ':' + index,'Juniper grove outline saved.');
      updateAttractions(fit ? { plan,fit } : null);
    });
  }

  // The planting generator is allowed to leave paths through a grove, but an entirely blocked outline has no visible result.
  function groveHasRoom(outline) {
    const support = supportPlan(building), layout = siteLandscapeFit(placedModel(building),support,
      fittedSiteAttractions(support),registration), polygon = outline.map(p=>westVillageToGround(p,registration)),
      bounds = [0,1].map(axis=>[Math.min(...polygon.map(p=>p[axis])),Math.max(...polygon.map(p=>p[axis]))]);
    for (const [x,z] of [siteOutlineCenter(polygon),...Array.from({length:100},(_,i)=>
      [(i%10+0.5)/10,(Math.floor(i/10)+0.5)/10].map((t,j)=>bounds[j][0]+(bounds[j][1]-bounds[j][0])*t))]) {
      if (siteInsideOutline([x,z],polygon) && layout.clear([x,z],0.72)) return true;
    }
    return false;
  }

  function undoDraftPoint() {
    (attractionTool.value === 'coaster-elements' ? coasterPins : placementDraft).pop();
    attractionNotice = '';
    updateAttractionPlan();
  }
  function cancelPlacement() {
    selectObject(movingObject?.key ?? '','Placement cancelled.');
  }
  $('siteCloseCoaster').onclick = finishPlacementDrawing;
  $('siteUndoPoint').onclick = undoDraftPoint;
  $('siteCancelPlacement').onclick = cancelPlacement;
  $('siteReviewFits').onclick = () => editPending('Checking saved site objects…', () => {
    fittedSiteAttractions(supportPlan(building));
    attractionNotice = '';
  });
  $('siteRemoveAttraction').onclick = () => {
    const selected = siteObjects().find(object=>object.key===selectedObject);
    if (!selected || editorBusy || attractionTool.value !== 'select') return;
    const { kind,index,label } = selected, field = fields[kind];
    if (kind === 'freight') {
      rememberObjectEdit();
      freightPin = null;
      selectObject('','Transfer berth set to automatic.');
      return queueChange();
    }
    const next = field ? { ...attractions,[field]:attractions[field].filter((_,i)=>i!==index) } : { ...attractions,wheel:null },
      plan = supportPlan(building), fit = cachedAttractionFit(plan);
    if (kind === 'coaster' && next.coasterDesigns) {
      next.coasterDesigns = next.coasterDesigns.filter((_,i)=>i!==index);
      if (!next.coasterDesigns.some(Boolean)) delete next.coasterDesigns;
    }
    const commit = (updated) => {
      rememberObjectEdit();
      attractions = next;
      selectObject('',label + ' deleted.');
      updateAttractions(updated ? { plan,fit:updated } : null);
    };
    if (fit && kind !== 'juniper') return editPending('Updating site fits…', () => {
      commit(planSiteAttractions(next,terrain,plan.surface,registration,plan));
    });
    commit(fit);
  };
  $('siteUndoAttraction').onclick = () => {
    if (!undoObjectEdit || editorBusy) return;
    const previous = undoObjectEdit, changedFreight = freightPin !== previous.freightPin;
    undoObjectEdit = null;
    ({ attractions,freightPin } = previous);
    selectObject(previous.selection,'The previous site object edit was undone.');
    if (changedFreight) return queueChange();
    updateAttractions(previous.fit && previous.plan === supportPlan(building) ? { plan:previous.plan,fit:previous.fit } : null);
  };
  $('siteWheelOBJ').onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (!/\.obj$/i.test(file.name) || file.size > 12 * 1024 * 1024) throw Error('Choose an OBJ under 12 MB.');
      wheelOBJ = readSiteWheelOBJ(await file.text());
      attractionNotice = 'Wheel geometry loaded for this session.';
      updateAttractions();
    } catch (error) {
      attractionNotice = error.message;
    }
    updateAttractionPlan();
  };
  plan.onkeydown = (event) => {
    if (editorBusy) return;
    const tool = attractionTool.value;
    if (event.key === 'Escape' && tool !== 'select') {
      event.preventDefault();
      return cancelPlacement();
    }
    if ((drawingTools.has(tool) || tool === 'coaster-elements') && ['Backspace','Enter'].includes(event.key)) {
      event.preventDefault();
      return event.key === 'Enter' ? finishPlacementDrawing() : undoDraftPoint();
    }
    if (attractionTool.value !== 'building') return;
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = offsets[event.key];
    if (!move) return;
    event.preventDefault();
    const step = (event.shiftKey ? 20 : 5) / westVillageScale(registration);
    place(pin.map((coordinate, index) => coordinate + step * move[index]));
  };
  $('sitePlanPanel').addEventListener('keydown',event => {
    if (!event.defaultPrevented && !editorBusy && event.key === 'Escape' && attractionTool.value !== 'select') {
      event.preventDefault();
      cancelPlacement();
    }
  });

  $('sitePlaceMode').onclick = () => { if (!editorBusy) setMode('plan'); };
  $('siteTerrainMode').onclick = () => { if (!editorBusy) setMode('terrain'); };
  $('siteSubgradeMode').onclick = () => { if (!editorBusy) setMode('subgrade'); };
  subgradeTarget.onchange = () => {
    subgradeOffset = null;
    rebuild(true);
    save();
  };
  subgradeHeight.oninput = () => {
    subgradeOffset = subgradeHeight.valueAsNumber;
    syncSiteSubgradeHeight(subgradeField, subgradeHeight, subgradeValue, cutStudy, subgradeOffset);
  };
  subgradeHeight.onchange = () => { rebuild(); save(); };
  $('siteFocus').onclick = () => {
    focusBuilding = true;
    fitCurrentView();
    present();
  };
  $('siteCanalDetail').onclick = focusCanalWalls;
  sourcePicker.onchange = () => {
    updatePlan();
    save();
  };
  function syncLandmarkFields() {
    landmarkFields.forEach((field, i) => {
      if (field) field.value = landmarks[i].join(', ');
    });
  }
  function setLandmarks(coordinates, message) {
    const fit = westVillageLandmarkRegistration(coordinates);
    if (!fit) {
      landmarkStatus.textContent = 'Enter three distinct Calgary latitude and longitude pairs in the order shown.';
      return;
    }
    landmarks = coordinates;
    registration = fit;
    directions = null;
    landmarkStatus.textContent = message;
    syncLandmarkFields();
    queueChange({ refreshWater: true, fit: true });
  }
  const applyLandmarks = $('siteApplyLandmarks'), resetLandmarks = $('siteResetLandmarks');
  if (applyLandmarks && resetLandmarks && landmarkFields.every(Boolean)) {
    applyLandmarks.onclick = () => setLandmarks(landmarkFields.map((field) => {
      const values = field.value.trim().replace(/^@\s*/, '').replace(/−/g, '-').split(/[\s,]+/);
      return values.length === 2 && values.every(Boolean) ? values.map(Number) : null;
    }), 'GPS registration updated.');
    resetLandmarks.onclick = () => setLandmarks(defaultLandmarks, 'Supplied landmark coordinates restored.');
    syncLandmarkFields();
  }
  condition.onchange = () => queueChange({ refreshWater: true });
  sunDate.onchange = sunTime.onchange = () => { applyDaylight(); save(); };
  sunTime.oninput = () => applyDaylight();
  season.onchange = () => {
    renderRevision++;
    if (craneLogisticsStage(state.craneStage)) {
      assembly = null;
      massingMeshDirty = true;
      craneAnimation.elapsed = 0;
      craneAnimation.last = 0;
      craneAnimation.paused = false;
      if (building) refreshCraneControls(building);
    }
    sunDate.value = sunDate.value.slice(0, 4) + (season.value === 'winter' ? '-01-15' : '-07-21');
    syncWeatherControls();
    applyDaylight();
    save();
    if (!panel.hidden && mode === 'terrain') appWork.run('Updating the seasonal site…', () => rebuild());
  };
  $('siteSunPresets').onclick = event => {
    const preset = event.target.dataset.sun;
    if (!preset || !sunDate.value) return;
    sunTime.value = siteSolarPreset(sunDate.value, preset);
    sunTime.onchange();
  };
  lookout.onchange = boatCapacity.onchange = linkDesign.onchange = () => queueChange();
  depth.onchange =
    bearing.onchange =
    grade.onchange =
      () => {
        depth.value = sceneOptions().canalDepth;
        bearing.value = sceneOptions().bearing;
        grade.value = sceneOptions().grade;
        queueChange();
      };
  contours.onchange = waterToggle.onchange = () => queueChange();
  for (const [source, mirror] of massingControls) {
    if (!source || !mirror) continue;
    mirror.onchange = () => {
      if (source.type === 'checkbox') source.checked = mirror.checked;
      else source.value = mirror.value;
      source.dispatchEvent(new Event('change'));
    };
  }
  for (const [direction, dx, dz] of [['North', 0, 5], ['West', 5, 0], ['South', 0, -5], ['East', -5, 0]]) {
    $('designSiteMove' + direction).onclick = () => {
      const [x, z] = westVillageToGround(pin, registration);
      place(westVillageToPage([x + dx, z + dz], registration));
    };
  }
  $('designSiteOpen').onclick = () => {
    setMode('plan');
    $('openSite').click();
  };
  $('designSiteLoad').onclick = () => load.click();

  bindModelCamera({
    canvas,
    getCamera: () => view,
    getMesh: () => scene,
    onChange: present,
    panLimit: terrainSize,
    minimumFrameHeight: 1.45,
    zoomToPointer: true,
    buttons: { axo: 'siteAxo', plan: 'sitePlan' }
  });
  $('siteFit').onclick = () => {
    focusBuilding = false;
    fitCurrentView();
    present();
  };
  new ResizeObserver(present).observe(canvas);
  refreshSurface();
  lastDesign = designConstraints();
  syncStatus();

  return {
    designConstraints,
    renderConditions,
    composeSeasonalScene,
    districtNetwork,
    animateSeasonalScene, clearFirehallResponse, mirrorSeasonalPopulation,
    fitParcel,
    get renderRevision() {
      return renderRevision;
    },
    designStudyKey() {
      if (!linked()) return null;
      return [condition.value, lookout.value, grade.value, depth.value, boatCapacity.value,
        terrain.provider, surface?.level].join('/');
    },
    get hasTerrain() {
      return Boolean(terrain);
    },
    get linked() {
      return linked();
    },
    get revision() {
      return revision;
    },
    get drawingBearing() {
      return sceneOptions().bearing;
    },
    get registration() {
      return registration;
    },
    placedModel,
    subgradeStudy,
    // Reuse the current registration and fitted site objects on the Phase 3 site sheet.
    phase3Plan(model) {
      const { position, bearing } = sceneOptions(), plan = supportPlan(model);
      return { registration, position, bearing, condition: condition.value, winter:renderConditions().winter, hasTerrain: Boolean(plan), plan,
        model: plan ? supportCache.get(model).placed : model, attractions,
        fitted: plan ? fittedSiteAttractions(plan) : null };
    },
    exportDesign() {
      return {
        ...siteSettings(), terrain: terrainSample(), ...(wheelOBJ && { wheelModel: wheelOBJ }),
        view: {
          camera: { ...view }, focusBuilding, extent: extentControl.value, planBox: planBox ?? basePlanBox(),
          tool: attractionTool.value, plazaType: plazaType.value, selection: selectedObject,
          moving: movingObject?.key ?? null, draft: placementDraft, coasterPins,
          coasterInversions:coasterInversions.value, coasterPinKind:pinKind.value
        }
      };
    },
    restoreDesign(saved, replaceTerrain = false) {
      if (!saved || !validSitePoint(saved.pin)) return;
      if (terrainRequest) {
        terrainRequest.abort();
        terrainRequest = null;
        load.disabled = false;
      }
      editorRevision++;
      editorBusy = false;
      applySiteSettings(saved);
      const sample = readSiteTerrain(saved.terrain);
      if (sample || replaceTerrain) {
        terrain = sample;
        saveTerrain();
      }
      const wheel = saved.wheelModel;
      wheelOBJ = wheel && Array.isArray(wheel.points) && wheel.points.length <= 100000 &&
        wheel.points.every(p => Array.isArray(p) && p.length === 3 && p.every(value => Number.isFinite(value) && Math.abs(value) < 1000)) &&
        Array.isArray(wheel.faces) && wheel.faces.length > 0 && wheel.faces.length <= 45000 &&
        wheel.faces.every(f => Array.isArray(f) && f.length === 3 && f.every(i => Number.isInteger(i) && wheel.points[i])) ? wheel : null;
      releaseTerrainPreview();
      const pose = saved.view;
      placementDraft = Array.isArray(pose?.draft) ?
        pose.draft.filter(validSitePoint).slice(0,pose.tool === 'coaster-track' ? COASTER_SKETCH_LIMIT : 50) : [];
      coasterPins = readCoasterPins(pose?.coasterPins,validSitePoint);
      const objects = siteObjects(), selection = objects.find(object => object.key === pose?.selection);
      selectedObject = selection?.key ?? '';
      movingObject = objects.find(object => object.key === pose?.moving) ?? null;
      attractionNotice = '';
      attractionCache = districtWalk = undoObjectEdit = null;
      focusBuilding = pose?.focusBuilding === true;
      importedCamera = restoreProjectCamera(view, pose?.camera);
      terrainNeedsFit = !importedCamera;
      attractionTime = 0;
      attractionTool.value = 'select';
      restoreProjectSelect(attractionTool, pose?.tool);
      if (attractionTool.value === 'coaster-elements' && movingObject?.kind !== 'coaster') attractionTool.value = 'select';
      coasterInversions.value = attractionTool.value === 'coaster-track' ? 'none' : 'auto';
      restoreProjectSelect(coasterInversions,pose?.coasterInversions);
      pinKind.value = 'loop';
      restoreProjectSelect(pinKind,pose?.coasterPinKind);
      if (pose) {
        extentControl.value = 'parcel';
        restoreProjectSelect(extentControl, pose.extent);
        plazaType.value = 'auto';
        restoreProjectSelect(plazaType, pose.plazaType);
      }
      const [,, fullWidth, fullHeight] = basePlanBox(), box = pose?.planBox;
      if (Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) &&
          box[2] >= fullWidth * 0.129 && box[2] <= fullWidth * 1.001 &&
          box[3] >= fullHeight * 0.129 && box[3] <= fullHeight * 1.001) setPlanBox(box, false);
      else setPlanBox(basePlanBox(), false);
      terrainError = '';
      refreshSurface();
      lastDesign = designConstraints();
      revision++;
      renderRevision++;
      syncLandmarkFields();
      visitors.oninput();
      setMode(mode, false);
      syncStatus();
    },
    designModel(model) {
      return linked() ? placedModel(model) : model;
    },
    composeDesign(mesh, model, { includeTerrain = true, includeCanalBanks = false, canalWallDetail, canalGraffiti } = {}) {
      if (!linked()) return mesh;
      const support = supportPlan(model),
        contextRadius = includeTerrain ? Math.max(support.gradeReach, support.contextReach) + 25 : support.radius + 8,
        features = includeTerrain || (canalGraffiti !== false && includeCanalBanks) ? fittedSiteAttractions(support) : null;
      return siteAssemblyMesh(mesh, terrain, { ...sceneOptions(features), model, supportPlan: support,
        buildingCoordinates: true, includeTerrain, includeDistrictPaths: false, includeCanalBanks,
        canalWallDetail, canalGraffiti, contextRadius, winter:renderConditions().winter,
        attractionCuts: features ? siteBankAccessCuts(features) : [] });
    },
    composeDrawing(mesh, model, includeTerrain = true, extent = 'building', poses, { separateContext = false } = {}) {
      if (!terrain) return mesh;
      const support = supportPlan(model), features = includeTerrain ? fittedSiteAttractions(support) : null,
        { winter } = renderConditions(),
        pathRooms = features ? districtWalkingStudy(placedModel(model),features)?.pathRooms ?? [] : [],
        closeRadius = Math.max(support.gradeReach,support.contextReach)+25;
      const wider = features && extent !== 'building', contextParts = [], kinds = ['solid','glass','lines'];
      let context = wider ? meshBuilder() : null, contextBounds = null;
      function finishContextPart() {
        // Convert completed batches before the next landscape generator runs.
        // Keep double precision and release the growable JS backing arrays.
        for (const kind of kinds) {
          const vertices = context[kind];
          context[kind] = Float64Array.from(vertices);
          vertices.length = 0;
        }
        contextParts.push(context);
        context = meshBuilder();
      }
      if (context) {
        const placed = placedModel(model), [a,b,c,d] = limits,
          limitsOnPage = extent === 'district' ? [[a,b],[c,b],[c,d],[a,d]] : parcel,
          landscape = siteLandscapeFit(placed,support,features,registration);
        drawSiteAttractions(context,features,support.terrain,0,false,null,winter);
        if (separateContext) finishContextPart();
        drawSiteAttractions(context,features,support.terrain,0,true,wheelOBJ,winter,false,poses);
        if (separateContext) finishContextPart();
        drawSitePublicRealm(context,support,winter,features.plazas.filter(Boolean));
        if (separateContext) finishContextPart();
        drawSiteGroves(context,support,registration,attractions.forests,landscape,winter);
        if (separateContext) context.guardEnds = [...contextParts.flatMap(part => part.guardEnds ?? []), ...(context.guardEnds ?? [])];
        connectGuardEnds(context);
        if (separateContext) finishContextPart();
        else contextParts.push(context);
        const points = limitsOnPage.map(p=>westVillageToGround(p,registration));
        let minX = Math.min(...points.map(p=>p[0])), maxX = Math.max(...points.map(p=>p[0])),
          minZ = Math.min(...points.map(p=>p[1])), maxZ = Math.max(...points.map(p=>p[1]));
        for (const part of contextParts) for (const kind of kinds) for (let i=0;i<part[kind].length;i+=10) {
          const x = part[kind][i], z = part[kind][i+2];
          minX = Math.min(minX,x); maxX = Math.max(maxX,x);
          minZ = Math.min(minZ,z); maxZ = Math.max(maxZ,z);
        }
        const padding = 15, [x,z] = support.position;
        minX = Math.min(minX-padding,x-closeRadius); maxX = Math.max(maxX+padding,x+closeRadius);
        minZ = Math.min(minZ-padding,z-closeRadius); maxZ = Math.max(maxZ+padding,z+closeRadius);
        contextBounds = siteDistrictRegion([[minX,minZ],[maxX,minZ],[maxX,maxZ],[minX,maxZ]]);
      }
      const drawing = siteAssemblyMesh(mesh, terrain, { ...sceneOptions(features), relativeToBuilding: true, includeTerrain,
        model, supportPlan: support, contextBounds, winter,
        contextRadius: wider ? null : closeRadius, pathRooms,
        attractionCuts: features ? siteBankAccessCuts(features) : [] });
      drawing.drawingSitePose = { angle:support.angle, position:support.position, foundation:support.foundation,
        features:wider && features, terrain:support.terrain, wheelOBJ, winter };
      if (includeTerrain) drawing.drawingGroundGrade = {
        position: support.position, original: support.originalTerrain ?? terrain, finished: support.terrain
      };
      const placement = { ...support, angle:0 };
      for (const part of contextParts) {
        for (const kind of kinds) placeMotionVertices(part[kind],0,part[kind].length,placement,true);
        if (separateContext) continue;
        for (const group of part.groups) drawing.groups.push({ ...group,
          ...Object.fromEntries(kinds.map(kind=>[kind,group[kind]+drawing[kind].length])) });
        for (const kind of kinds) for (const value of part[kind]) drawing[kind].push(value);
      }
      if (separateContext) drawing.drawingParts = contextParts;
      return drawing;
    },
    composeExport(mesh, model, assignments) {
      return composeSeasonalScene(mesh, model, assignments, { forRender: true, staticScene: true }).mesh;
    },
    sectionStudy(model, assignments) {
      const plan = supportPlan(model);
      if (!plan) return null;
      const placed = placedModel(model), features = fittedSiteAttractions(plan),
        attractionCuts = siteBankAccessCuts(features), { dockStructure, slabThickness } = buildViewLayers(),
        layers = { dockStructure, slabThickness, slabs: true, frame: true, facade: true,
          docks: true, modules: true, crane: Boolean(plan.crane), swings: true, moduleInteriors: false },
        view = { ...state, craneStage: 'parked',
          craneBearing: plan.moat ? model.lobby.angle * 180 / Math.PI + 90 : state.craneBearing },
        building = buildAssemblyMesh(placed, layers, Math.min(2, model.layers.length),
          { assignments, view, craneSettings: view, sectionInteriors: true }),
        placement = { ...sceneOptions(features), relativeToBuilding: true, includeTerrain: false, model, supportPlan: plan },
        mesh = siteAssemblyMesh(building, terrain, { ...placement, registration, includeDistrictPaths: true,
          includeContextBuildings: false, includeCanalBanks: true, includeCanalBed: true, attractionCuts }),
        frame = buildAssemblyMesh(placed, { ...layers, facade: false, modules: false }, 0,
          { assignments, view, craneSettings: view }),
        structure = siteAssemblyMesh(frame, terrain, { ...placement, includeCanalBanks: true,
          includeCanalBed: true, canalGraffiti: false, contextRadius: plan.contextReach + 24, attractionCuts }),
        overview = buildMesh(placed, false, { ...view, floors: model.layers.length, inspect: 0, grid: false,
          xray: false, programEditing: false, showRooms: false, showFacade: true, showModules: true,
          roof: true, showRoofDeck: true, supports: false }),
        context = siteAssemblyMesh(overview, terrain, { ...placement, includeContextBuildings: true }),
        // Keep projected site features in a separate mesh so their line strength can be set independently.
        district = siteDistrictCut(plan, plan.surface, registration), districtContext = meshBuilder();
      const rinseTower = siteRinseFeedTower(plan.rinseMonuments);
      if (rinseTower) {
        const kinds = ['solid', 'glass', 'lines'], starts = kinds.map(kind => structure[kind].length),
          placement = { position: plan.position, foundation: plan.foundation, angle: 0 };
        drawSiteRinseMonuments(structure, plan.rinseMonuments, tower => tower === rinseTower);
        for (const [index, kind] of kinds.entries()) {
          const vertices = structure[kind], start = starts[index];
          placeMotionVertices(vertices, start, vertices.length - start, placement, true);
        }
      }
      if (district) {
        const { winter } = renderConditions(),
          landscape = siteLandscapeFit(placed, plan, features, registration),
          [x, z] = plan.position;
        drawSitePumphouse(districtContext, plan.terrain, registration);
        drawSiteGroves(districtContext, plan, registration, attractions.forests, landscape, winter);
        drawSitePublicRealm(districtContext, plan, winter, features.plazas.filter(Boolean));
        drawSiteRinseMonuments(districtContext,plan.rinseMonuments);
        drawSiteRinseParks(districtContext,plan,features.rinseParks ?? [],winter);
        drawSiteParcelPathRooms(districtContext,plan,districtWalkingStudy(placed,features)?.pathRooms ?? [],winter);
        drawSiteAttractions(districtContext, features, terrain, 0, false, null, winter);
        drawSiteAttractions(districtContext, features, terrain, 0, true, wheelOBJ, winter);
        connectGuardEnds(districtContext);
        // Match the study mesh coordinates while keeping the off-cut objects at their modeled elevations.
        for (const vertices of [districtContext.solid, districtContext.glass, districtContext.lines]) {
          for (let i = 0; i < vertices.length; i += 10) {
            vertices[i] -= x;
            vertices[i + 1] -= plan.foundation;
            vertices[i + 2] -= z;
          }
        }
      }
      return { plan, mesh, structure, context, district, districtContext, dockStructure, registration, attractionCuts,
        surface: plan.surface, canalDepth: placement.canalDepth };
    },
    open(model, assignments) {
      if (panel.hidden) return;
      const modelChanged = building !== model;
      building = model;
      // Site shows the finished project, using the selected system and slab from Build.
      const { dockStructure, slabThickness } = buildViewLayers(),
        layers = {
          dockStructure,
          slabThickness,
          ...Object.fromEntries(Object.keys(BUILD_LAYERS).map((layer) => [layer, true])),
          moduleInteriors: false
        },
        craneSettings = { craneStage: state.craneStage, craneBearing: state.craneBearing, craneFloor: state.craneFloor },
        next = JSON.stringify([assignments, layers, craneSettings, atriumFinClock(model)]);
      if (modelChanged || signature !== next) {
        signature = next;
        assemblyOptions = { assignments, layers, craneSettings };
        assembly = null;
        scene = null;
        terrainNeedsFit = true;
      }
      $('sitePumphouseHeight').textContent = `${WEST_VILLAGE_PUMPHOUSE.name} uses the mapped footprint and an estimated ${WEST_VILLAGE_PUMPHOUSE.height} m height.`;
      syncStatus();
      applyDaylight();
      setMode(mode);
    },
    close() {
      releaseTerrainPreview();
      $('sitePlanImage').removeAttribute('href');
    }
  };
})();
