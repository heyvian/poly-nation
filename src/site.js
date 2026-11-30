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
    season = $('siteSeason'), sunDate = $('siteSunDate'), sunTime = $('siteSunTime'), visitors = $('siteVisitors'),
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
  let focusBuilding = false, freightPin = null, publicWalkClock = 0;
  let attractions = { wheel: [350, 321], coasters: [], swings: [], docks: [], bumpers: [], forests: [], plazas: [] }, outlineDraft = [], attractionNotice = '',
    selectedObject = '', movingObject = null, attractionCache = null,
    wheelOBJ = null, wheelDrag = null, suppressAttractionClick = false, attractionMotion = null, attractionTime = 0;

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
  const validSitePoint = (point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) &&
    point[0] >= frame[0] && point[0] <= frame[0] + frame[2] && point[1] >= frame[1] && point[1] <= frame[1] + frame[3];

  function applySiteSettings(saved) {
    directions = null;
    pin = validSitePoint(saved.pin) && westVillageInside(saved.pin) ? saved.pin : [...defaultPin];
    if (validSitePoint(saved.pin) && !westVillageInside(saved.pin))
      directions = 'The saved pin was outside Parcel 4. The current pin starts inside Parcel 4.';
    condition.value = saved.condition === 'existing' ? 'existing' : 'proposed';
    season.value = saved.season === 'winter' ? 'winter' : 'summer';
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
    mode = saved.mode === 'terrain' ? 'terrain' : 'plan';
    freightPin = validSitePoint(saved.freightPin) ? saved.freightPin : null;
    const placed = saved.attractions;
    if (placed) {
      const points = (items, count) => Array.isArray(items) ? items.filter(validSitePoint).slice(0, count) : [],
        outlines = (items, count) => Array.isArray(items) ? items.filter(Array.isArray)
          .map(outline => points(outline, 50)).filter(outline => outline.length >= 3).slice(0, count) : [];
      attractions = {
        wheel: validSitePoint(placed.wheel) ? placed.wheel : null,
        coasters: outlines(placed.coasters ?? [placed.coaster], 5),
        plazas: Array.isArray(placed.plazas) ? placed.plazas.filter(item => validSitePoint(item?.point))
          .map(({ point, type }) => ({ point, type: Object.hasOwn(SITE_PLAZA_TYPES, type) ? type : 'auto' })).slice(0, 18) : [],
        swings: points(placed.swings, 8),
        docks: points(placed.docks, 12),
        bumpers: points(placed.bumpers, 5),
        forests: outlines(placed.forests, 12)
      };
    }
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
    return { pin, condition: condition.value, plan: sourcePicker.value, mode, landmarks,
      depth: depth.value, grade: grade.value, lookout: lookout.value, boatCapacity: Number(boatCapacity.value),
      linkDesign: linkDesign.checked, bearing: bearing.value, contours: contours.checked, water: waterToggle.checked,
      season: season.value, sunDate: sunDate.value, sunTime: sunTime.valueAsNumber, motion: animationToggle.checked,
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

  function sceneOptions() {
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

  function present() {
    if (panel.hidden || mode !== 'terrain' || !scene) return;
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

  function applyDaylight() {
    if (!panel.hidden) {
      const { light, clock } = renderConditions(),
        degrees = radians => Math.round(radians * 180 / Math.PI);
      $('siteSunClock').textContent = clock;
      sunTime.setAttribute('aria-valuetext', clock);
      $('siteSunStatus').textContent = `Sun ${degrees(light.altitude)}° altitude · ${degrees(light.azimuth)}° azimuth from north.`;
      $('siteWinterStatus').hidden = season.value !== 'winter';
      if (scene) scene.siteLighting = light;
      present();
    }
    document.dispatchEvent(new Event('west-village-light'));
  }

  function rebuild(fit = false) {
    if (!terrain || !building || mode !== 'terrain' || panel.hidden) return;
    const plan = supportPlan(building), placed = placedModel(building);
    if (!assembly || assembly.sitePlan !== plan) {
      const { assignments, layers, craneSettings } = assemblyOptions;
      assembly = buildAssemblyMesh(placed, layers, 0, {
        assignments, view: { seed: state.seed }, craneSettings, liveMotion: true, programColors: false, structureView: false, finishJoints: false
      });
      assembly.sitePlan = plan;
    }
    if (!renderer && !fallback) {
      context = canvas.getContext('webgl', { antialias: true, alpha: false });
      renderer = createWebGLRenderer(context);
      if (!renderer) fallback = createSoftwareRenderer(canvas);
    }
    ({ mesh: scene, motion: attractionMotion } = composeSeasonalScene(assembly, building, assemblyOptions.assignments));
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
    if (fit) fitCurrentView();
    applyDaylight();
  }

  function renderConditions() {
    const minutes = sunTime.valueAsNumber, date = sunDate.value || sunDate.defaultValue,
      light = siteDaylight(date, minutes),
      clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} ${light.zone}`;
    return { light, clock, date, winter: season.value === 'winter' };
  }

  // Retaining walls stop where the quay and ride stairs open to the water.
  function siteBankAccessCuts({ docks, swings, bumpers }) {
    return [...docks, ...swings, ...bumpers].flatMap(ride => ride?.approach.cuts ?? []);
  }

  // Site, Render, and export assemble the same placed district. Exports freeze ride motion at a reproducible pose.
  function composeSeasonalScene(assembly, model, assignments, { extent = 'parcel', forRender = false,
    snowOptions, staticScene = false, winter = renderConditions().winter } = {}) {
    if (!terrain) return { mesh: assembly, motion: null };
    const plan = supportPlan(model), placed = placedModel(model),
      features = fittedSiteAttractions(plan),
      attractionCuts = siteBankAccessCuts(features),
      contextRadius = extent === 'district' ? null : Math.max(plan.contextReach + 32,
        ...parcel.map(p => Math.hypot(...sub(westVillageToGround(p, registration), plan.position))) + 50),
      mesh = siteAssemblyMesh(assembly, terrain, {
        ...sceneOptions(), ...(forRender ? { showContours: false, showWater: true, showParcel: false } : {}),
        model, supportPlan: plan, contextRadius, winter, attractionCuts, animateDistrict: !staticScene,
        iceOpening: winter ? siteIceOpening(features.wheel) : null
      });
    const landscape = siteLandscapeFit(placed, plan, features, registration);
    drawSiteSeasonFixtures(mesh, placed, plan, features, landscape, winter, {
      modules: true, roof: true, level: Infinity, ...snowOptions, contextRadius
    });
    if (winter || attractions.forests.length) {
      drawSiteGroves(mesh, plan, registration, attractions.forests, landscape, winter);
      if (winter) drawSiteSnow(mesh, placed, plan, landscape, assignments, state.seed, snowOptions);
    }
    if (winter) drawWinterPatioEnclosures(mesh, placed, plan, snowOptions);
    drawSitePublicRealm(mesh, plan, winter, features.plazas.filter(Boolean));
    drawSiteAttractions(mesh, features, terrain, 0, false, null, winter);
    const motion = { features, starts: Object.fromEntries(['solid', 'glass', 'lines'].map(kind => [kind, mesh[kind].length])),
      time: 0, phase: staticScene ? 0 : attractionTime, winter };
    drawSiteAttractions(mesh, features, terrain, motion.phase, true, wheelOBJ, winter);
    if (staticScene) return { mesh, motion: null };
    // District pedestrians have their own population control alongside the building's occupancy simulation.
    mesh.siteVisitorMotion = { publicCount: state.showPeople ? visitors.valueAsNumber : 0, time: 0, winter };
    mesh.siteVisitorMotion.people = placeDistrictVisitors(mesh.siteTrails, mesh.siteVisitorMotion.publicCount, state.seed);
    mesh.sitePopulation = drawDistrictVisitors(mesh.siteVisitorMotion.people, publicWalkClock, winter);
    return { mesh, motion };
  }

  function fittedSiteAttractions(plan) {
    if (attractionCache?.plan !== plan || attractionCache?.revision !== renderRevision)
      attractionCache = { plan, revision: renderRevision, fit: planSiteAttractions(attractions, terrain, plan.surface, registration, plan) };
    return attractionCache.fit;
  }

  function updateAttractions(placement = null) {
    renderRevision++;
    if (placement) attractionCache = { ...placement, revision: renderRevision };
    updateAttractionPlan();
    save();
    if (!scene || mode !== 'terrain') return;
    return rebuild();
  }

  function animateSeasonalScene(now, mesh, motion, gl, gpu, cut = Infinity) {
    const rides = animateAttractions(now, mesh, motion, gl, gpu), people = mesh.siteVisitorMotion;
    if (!people || now - people.time < (gpu ? 135 : 470)) return rides;
    const count = state.showPeople ? visitors.valueAsNumber : 0,
      elapsed = people.time ? Math.min(1.2, (now - people.time) / 1000) : 0;
    people.time = now;
    if (people.publicCount === 0 && count === 0) return rides;
    if (people.publicCount !== count) {
      people.publicCount = count;
      people.people = placeDistrictVisitors(mesh.siteTrails, count, state.seed);
    }
    publicWalkClock += elapsed;
    mesh.sitePopulation = drawDistrictVisitors(people.people, publicWalkClock, people.winter);
    updateScenePopulation(mesh, gl, gpu, cut, !Number.isFinite(cut));
    return true;
  }

  function animateAttractions(now, mesh = scene, motion = attractionMotion, gl = context, gpu = renderer) {
    if (!animationToggle.checked || !motion || !mesh || now - motion.time < (gpu ? 100 : 300)) return false;
    const { features, starts } = motion,
      elapsed = motion.time ? Math.min(1.75, (now - motion.time) / 1000) : 0;
    motion.time = now;
    if (!features.wheel && !features.coaster && !features.swings.some(Boolean) && !features.bumpers.some(Boolean)) return false;
    attractionTime = (motion.phase += elapsed);
    const moving = meshBuilder();
    drawSiteAttractions(moving, features, terrain, motion.phase, true, wheelOBJ, motion.winter);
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
    fitParcel(scene, building, view, canvas, attractionMotion, focusBuilding);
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
          boat = supports.boatBay ? ` The core extends along the canal to house the ${supports.boatBay.capacity}-boat Firehall.`
            : condition.value !== 'proposed' ? '' : sceneOptions().canalDepth < SITE_MIN_FIREBOAT_DEPTH
              ? ` The fireboat hall needs at least ${SITE_MIN_FIREBOAT_DEPTH.toFixed(2)} m of modeled water for draft and under-keel clearance.`
              : !linked() ? ' Link the site to the design to fit the Firehall and its core connection.'
                : ` The ${boatCapacity.value}-boat Firehall needs a usable canal bank beside the core.`,
          clearBays = supports.omitted.size ? ` ${supports.omitted.size} dock positions reserved for local water or terrain clearance.` : '',
          contextDocks = building.siteGeometry?.contextBays?.size ?? 0,
          insertionDocks = building.siteGeometry?.insertionBays?.size ?? 0,
          contextNote = contextDocks ? ` ${contextDocks} dock positions are unavailable at mapped paths, bridges or buildings.` +
            (insertionDocks ? ` ${insertionDocks} of those installations have a blocked slide-in and withdrawal path.` : '') : '',
          moat = supports.moat?.connected ? ' The moat shares the district water level.' : '',
          runway = (supports.runway ?? supports.moat?.runway)?.unresolved ? ' Long runway crossings need a separate span study.' : '',
          freight = supports.moduleBerth ? ' A canal transfer float fits below the gantry.' : '',
          boarding = supports.gantryBoarding ? ' The gantry ride boards from a public ground approach.' : '',
          realm = (supports.publicZones?.length ? ` ${supports.publicZones.length} outdoor programme areas fit on dry land.` : '') +
            (supports.climbingPlaza ? ' The climbing wall has a public approach from the ring walk.' : ''),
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
      attractionTool.value === 'building' ? 'Click inside Parcel 4 to place the building. Arrow keys move it 5 m.' : '',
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
    function line(points, width, color) {
      const item = document.createElementNS(ns, 'polyline');
      item.setAttribute('points', points.map(p => westVillageToPage(p, registration).join(',')).join(' '));
      item.setAttribute('stroke', color);
      item.setAttribute('stroke-width', Math.max(1.15, width / scale));
      item.setAttribute('stroke-linecap', 'round');
      item.setAttribute('stroke-linejoin', 'round');
      item.setAttribute('fill', 'none');
      overlay.append(item);
    }
    for (const path of vectors.paths) line(path.points, path.width, '#c19059');
    if (support) {
      const ties = support.accesses.map(access => access.districtTie).filter(tie => tie?.a);
      for (const tie of ties) line([tie.a, tie.b], tie.width, '#9a724a');
      if (support.publicCutThrough) line(support.publicCutThrough.map(([x,,z])=>[x,z]), 2.3, '#9a724a');
    }
  }

  function siteObjects() {
    return [
      ...(attractions.wheel ? [{ kind: 'wheel', index: 0, point: attractions.wheel }] : []),
      ...Object.entries(fields).flatMap(([kind, field]) => attractions[field].map((value, index) => ({
        kind, index, ...(kind === 'coaster' || kind === 'juniper' ? { outline: value } :
          kind === 'plaza' ? value : { point: value })
      }))),
      ...(freightPin ? [{ kind: 'freight', index: 0, point: freightPin }] : [])
    ].map(object => ({ ...object, key: object.kind + ':' + object.index,
      label: (object.kind === 'plaza' && object.type !== 'auto' ? SITE_PLAZA_TYPES[object.type] : SITE_ATTRACTION_NAMES[object.kind]) +
        (['wheel', 'freight'].includes(object.kind) ? '' : ' ' + (object.index + 1)) }));
  }

  function selectObject(key, switchTool = true) {
    selectedObject = key;
    movingObject = null;
    outlineDraft = [];
    attractionNotice = '';
    if (switchTool) attractionTool.value = 'select';
    updateAttractionPlan();
  }

  function updateAttractionPlan() {
    if (panel.hidden || mode !== 'plan') return;
    const tool = attractionTool.value, overlay = $('siteAttractionOverlay'), ns = 'http://www.w3.org/2000/svg',
      objects = siteObjects(), selected = objects.find(object => object.key === selectedObject),
      support = supportPlan(building), fit = support && fittedSiteAttractions(support);
    overlay.dataset.tool = tool;
    overlay.replaceChildren();
    function element(name, attrs) {
      const node = document.createElementNS(ns, name);
      for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
      overlay.append(node);
    }
    function outline(points, color, fill, key) {
      element(fill ? 'polygon' : 'polyline', {
        points: points.map(p=>p.join(',')).join(' '), fill: fill || 'none', stroke: color,
        'stroke-width': key === selectedObject ? 3.3 : 1.9, 'stroke-dasharray': '5 3',
        ...(key && tool === 'select' ? { 'data-site-object': key } : { 'pointer-events': 'none' })
      });
    }
    const ink = { wheel:'#9f6149', swing:'#546877', dock:'#457973', plaza:'#9d794f',
      juniper:'#487750', bumper:'#9c624b', coaster:'#764e86', freight:'#af874d' };
    for (const object of objects) {
      const { kind,key,index } = object, color = ink[kind];
      if (object.outline) {
        outline(object.outline, color, kind === 'coaster' ? '#875d922b' : '#4e7b543b', key);
        const ride = kind === 'coaster' && fit?.coasters[index];
        if (ride) element('polyline', { points: [...ride.track, ride.track[0]].map(([x,,z])=>westVillageToPage([x,z],registration).join(',')).join(' '),
          fill:'none', stroke: color, 'stroke-width': 1.65, 'pointer-events':'none' });
      } else {
        const point = kind === 'wheel' && wheelDrag ? wheelDrag : object.point;
        element('circle', { cx:point[0], cy:point[1], r:key === selectedObject ? 5.5 : 4.3, fill:color,
          stroke:'#fffdf5', 'stroke-width':key === selectedObject ? 2 : 1.2,
          'data-site-object':key, ...(kind === 'wheel' ? { 'data-site-wheel':'' } : {}) });
      }
    }
    if (outlineDraft.length) outline(outlineDraft, ink[tool], null);
    const berth = support?.moduleBerth;
    if (berth) {
      const [x,y] = westVillageToPage(berth.point, registration);
      element('rect', { x:x-3, y:y-3, width:6, height:6, rx:0.7, fill:'#b99252', stroke:'#fffcf4',
        'stroke-width':1.15, 'pointer-events':'none' });
    }
    const options = [['','Select an object'], ...objects.map(({key,label})=>[key,label])], stamp = JSON.stringify(options);
    if (placedObjects.dataset.layout !== stamp) {
      placedObjects.replaceChildren(...options.map(([value,label])=>new Option(label,value)));
      placedObjects.dataset.layout = stamp;
    }
    placedObjects.value = selected?.key ?? '';
    $('sitePlazaTypeField').hidden = tool !== 'plaza';
    $('siteWheelOBJField').hidden = tool !== 'wheel';
    $('siteMoveAttraction').disabled = $('siteRemoveAttraction').disabled = !selected;
    $('siteCloseCoaster').hidden = $('siteCancelPlacement').hidden = !['coaster','juniper'].includes(tool);
    $('siteCloseCoaster').textContent = tool === 'juniper' ? 'Plant junipers' : 'Generate coaster';
    $('siteCloseCoaster').disabled = outlineDraft.length < 3;
    $('siteCancelPlacement').disabled = !outlineDraft.length && !movingObject;
    const help = {
      building:'Click in Parcel 4 to move the building.',
      select:selected ? selected.label : 'Choose an object from the list or click it on the plan.',
      wheel:'Click near the Bow River’s south bank. Drag the marker to move the wheel.',
      coaster:'Click the corners of the area, then choose Generate coaster.',
      swing:'Click near a canal to fit a swing boat.',
      bumper:'Click near a canal bank to fit the hovercraft launch dock.',
      dock:'Click near a canal to fit a dock and shore access.',
      plaza:'Pick a plaza type, then click near a walking route.',
      freight:'Click a canal reach to locate a floating transfer berth.',
      juniper:'Click the corners of the grove, then choose Plant junipers.'
    };
    $('siteAttractionStatus').textContent = attractionNotice || (terrain ? help[tool] : 'Load terrain to fit site objects.');
  }

  // Rehearse the new placement against the current site objects before saving its coordinates.
  function fitAttractionPlacement(kind, point) {
    if (!terrain || !building) {
      attractionNotice = 'Load terrain to fit the object to the site.';
      return updateAttractionPlan();
    }
    const field = fields[kind], limits = { coasters:5, plazas:18, swings:8, docks:12, bumpers:5 },
      index = field ? movingObject?.kind === kind ? movingObject.index : attractions[field].length : 0,
      next = { ...attractions };
    if (field) {
      if (index >= limits[field]) {
        attractionNotice = 'Delete an existing object before adding another of this type.';
        return updateAttractionPlan();
      }
      next[field] = attractions[field].slice();
      next[field][index] = kind === 'plaza' ? { point, type:plazaType.value } : point;
    } else next[kind] = point;
    const support = supportPlan(building), settings = planSiteAttractions(next, terrain, support.surface, registration, support),
      fit = field ? settings[field][index] : settings[kind];
    if (!fit) {
      attractionNotice = kind === 'coaster' ? 'No supported circuit fits this outline. Give the station, turns and dry foundations more room.' :
        kind === 'bumper' ? 'This reach needs a usable bank landing and room to launch the fleet.' :
        kind === 'plaza' ? 'This location needs a dry, level pocket near a path.' : 'There is no clear bank and shore access at that location.';
      return updateAttractionPlan();
    }
    if (fit.origin) {
      const snapped = westVillageToPage(fit.origin, registration);
      if (kind === 'plaza') next[field][index].point = snapped;
      else if (field) next[field][index] = snapped;
      else next[kind] = snapped;
    }
    attractions = next;
    selectedObject = kind + ':' + index;
    movingObject = null;
    outlineDraft = [];
    attractionTool.value = 'select';
    attractionNotice = kind === 'coaster' ? `${Math.round(fit.metrics.length)} m of track · ${Math.round(fit.metrics.height)} m high · ${fit.inversions} ${fit.inversions === 1 ? 'inversion' : 'inversions'} · ${fit.cars} cars` :
      SITE_ATTRACTION_NAMES[kind] + ' placed.';
    // A coaster keeps its submitted outline, so reuse the exact placement that just passed the fit.
    updateAttractions(kind === 'coaster' ? { plan: support, fit: settings } : null);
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
    if (panel.hidden || mode !== 'terrain') {
      if (fit) scene = null;
    } else rebuild(fit);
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
    if (mode !== value && attractionMotion) attractionMotion.time = 0;
    mode = value;
    save();
    if (panel.hidden) return;
    const showPlan = mode === 'plan';
    $('sitePlaceMode').setAttribute('aria-pressed', String(showPlan));
    $('siteTerrainMode').setAttribute('aria-pressed', String(!showPlan));
    $('sitePlanPanel').hidden = $('sitePlanField').hidden = $('sitePlanExtentField').hidden = !showPlan;
    $('siteTerrainPanel').hidden = showPlan;
    $('siteCirculationStatus').hidden = true;
    $('siteTerrainEmpty').hidden = Boolean(terrain);
    $('siteViewport').hidden = !terrain;
    if (showPlan) updatePlan();
    else if (draw && terrain) appWork.run('Preparing the site view…', () => {
      if (mode === value) rebuild(!scene);
    });
  }

  load.onclick = async () => {
    if (load.disabled) return;
    load.disabled = true;
    $('designSiteLoad').disabled = true;
    $('designSiteLoad').textContent = 'Loading terrain…';
    if (!panel.hidden) status.textContent = 'Loading live terrain…';
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 26000);
    try {
      await appWork.run('Loading terrain and updating the building…', async () => {
        terrain = await loadWestVillageTerrain(controller.signal);
        saveTerrain();
        directions = null;
        refreshSurface();
        terrainError = '';
        setMode('terrain', false);
        changed({ fit: true });
      });
    } catch {
      terrainError = terrain
        ? 'Live refresh was unavailable. The previous elevation surface is still shown.'
        : 'Live elevation providers are unavailable. You can continue placing the building on the plan.';
    } finally {
      clearTimeout(timeout);
      load.disabled = false;
      syncStatus();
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
    if (focusBuilding) scene = null;
    return queueChange();
  }

  const parcelBounds = [Math.min(...parcel.map(p => p[0])) - 44, Math.min(...parcel.map(p => p[1])) - 38,
      Math.max(...parcel.map(p => p[0])) + 44, Math.max(...parcel.map(p => p[1])) + 18],
    extentControl = $('sitePlanExtent');
  let planInitialized = false;
  function setPlanExtent() {
    const [x, y, right, bottom] = parcelBounds;
    plan.setAttribute('viewBox', (extentControl.value === 'district' ? frame : [x, y, right - x, bottom - y]).join(' '));
  }
  extentControl.onchange = setPlanExtent;
  function initializePlan() {
    const [left, top, width, height] = frame, [west, north, east, south] = limits;
    setPlanExtent();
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
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(screen.inverse());
    return [x, y];
  }
  plan.onclick = (event) => {
    if (suppressAttractionClick) { suppressAttractionClick = false; return; }
    const point = eventOnPlan(event), tool = attractionTool.value;
    if (!point) return;
    const key = event.target.getAttribute('data-site-object');
    if (tool === 'select') return key ? selectObject(key, false) : null;
    if (tool === 'building') return key ? selectObject(key) : place(point);
    if (tool === 'freight') {
      freightPin = point;
      selectedObject = 'freight:0';
      movingObject = null;
      attractionTool.value = 'select';
      attractionNotice = supportPlan(building)?.moduleBerth ? 'Module transfer berth fitted.' :
        'That reach needs more clear water for the transfer float and its approach.';
      return queueChange();
    }
    attractionNotice = '';
    if (tool === 'coaster' || tool === 'juniper') {
      if (!westVillageInside(point)) attractionNotice = 'Keep the outline inside Parcel 4.';
      else if (outlineDraft.length < 50 && (!outlineDraft.length || Math.hypot(...sub(point, outlineDraft.at(-1))) > 0.9)) outlineDraft.push(point);
      return updateAttractionPlan();
    }
    fitAttractionPlacement(tool, point);
  };
  plan.onpointerdown = event => {
    if (attractionTool.value !== 'wheel' || !event.target.hasAttribute('data-site-wheel')) return;
    wheelDrag = eventOnPlan(event);
    plan.setPointerCapture(event.pointerId);
  };
  plan.onpointermove = event => {
    if (!wheelDrag) return;
    wheelDrag = eventOnPlan(event);
    updateAttractionPlan();
  };
  plan.onpointerup = event => {
    if (!wheelDrag) return;
    wheelDrag = null;
    suppressAttractionClick = true;
    setTimeout(() => { suppressAttractionClick = false; }, 0);
    const point = eventOnPlan(event);
    if (point) fitAttractionPlacement('wheel', point);
  };
  plan.onpointercancel = () => {
    wheelDrag = null;
    updateAttractionPlan();
  };
  attractionTool.onchange = () => {
    outlineDraft = [];
    movingObject = null;
    attractionNotice = '';
    if (attractionTool.value !== 'building') setMode('plan');
    else updatePlan();
  };
  placedObjects.onchange = () => selectObject(placedObjects.value);
  $('siteMoveAttraction').onclick = () => {
    const selected = siteObjects().find(object=>object.key===selectedObject);
    if (!selected) return;
    movingObject = selected;
    attractionTool.value = selected.kind;
    if (selected.kind === 'plaza') plazaType.value = selected.type;
    attractionNotice = selected.outline ? 'Draw the replacement outline, then generate it.' : 'Click the new location on the plan.';
    setMode('plan');
  };
  $('siteCloseCoaster').onclick = () => {
    if (outlineDraft.length < 3) return;
    if (attractionTool.value === 'coaster') {
      const outline = outlineDraft;
      return appWork.run('Fitting coaster track and supports…', () => {
        if (!panel.hidden && mode === 'plan' && attractionTool.value === 'coaster' && outline === outlineDraft)
          return fitAttractionPlacement('coaster', outline);
      });
    }
    const index = movingObject?.kind === 'juniper' ? movingObject.index : attractions.forests.length;
    if (index >= 12) {
      attractionNotice = 'Delete a grove before adding another.';
      return updateAttractionPlan();
    }
    attractions.forests[index] = outlineDraft;
    selectedObject = 'juniper:' + index;
    movingObject = null;
    outlineDraft = [];
    attractionTool.value = 'select';
    attractionNotice = `${attractions.forests.length} juniper ${attractions.forests.length === 1 ? 'grove' : 'groves'} marked.`;
    updateAttractions();
  };
  $('siteCancelPlacement').onclick = () => {
    outlineDraft = [];
    movingObject = null;
    attractionNotice = '';
    updateAttractionPlan();
  };
  $('siteRemoveAttraction').onclick = () => {
    const selected = siteObjects().find(object=>object.key===selectedObject);
    if (!selected) return;
    const { kind,index,label } = selected;
    selectedObject = '';
    movingObject = null;
    attractionNotice = label + ' deleted.';
    if (kind === 'freight') { freightPin = null; return queueChange(); }
    if (kind === 'wheel') attractions.wheel = null;
    else attractions[fields[kind]].splice(index,1);
    updateAttractions();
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
    if (attractionTool.value !== 'building') return;
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = offsets[event.key];
    if (!move) return;
    event.preventDefault();
    const step = (event.shiftKey ? 20 : 5) / westVillageScale(registration);
    place(pin.map((coordinate, index) => coordinate + step * move[index]));
  };

  $('sitePlaceMode').onclick = () => setMode('plan');
  $('siteTerrainMode').onclick = () => setMode('terrain');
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
  sunTime.oninput = applyDaylight;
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
  $('designSiteOpen').onclick = () => $('openSite').click();
  $('designSiteLoad').onclick = () => load.click();

  bindModelCamera({
    canvas,
    getCamera: () => view,
    getMesh: () => scene,
    onChange: present,
    panLimit: terrainSize,
    minimumZoom: 0.018,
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
    animateSeasonalScene,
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
    // Reuse the current registration and fitted site objects on the Phase 3 site sheet.
    phase3Plan(model) {
      const { position, bearing } = sceneOptions(), plan = supportPlan(model);
      return { registration, position, bearing, condition: condition.value, hasTerrain: Boolean(plan), plan,
        model: plan ? supportCache.get(model).placed : model, attractions,
        fitted: plan ? fittedSiteAttractions(plan) : null };
    },
    exportDesign() {
      return { ...siteSettings(), terrain: terrainSample(), ...(wheelOBJ && { wheelModel: wheelOBJ }) };
    },
    restoreDesign(saved) {
      if (!saved || !validSitePoint(saved.pin)) return;
      applySiteSettings(saved);
      const sample = readSiteTerrain(saved.terrain);
      if (sample) {
        terrain = sample;
        saveTerrain();
      }
      const wheel = saved.wheelModel;
      wheelOBJ = wheel && Array.isArray(wheel.points) && wheel.points.length <= 100000 &&
        wheel.points.every(p => Array.isArray(p) && p.length === 3 && p.every(value => Number.isFinite(value) && Math.abs(value) < 1000)) &&
        Array.isArray(wheel.faces) && wheel.faces.length > 0 && wheel.faces.length <= 45000 &&
        wheel.faces.every(f => Array.isArray(f) && f.length === 3 && f.every(i => Number.isInteger(i) && wheel.points[i])) ? wheel : null;
      outlineDraft = [];
      selectedObject = attractionNotice = '';
      movingObject = attractionCache = assembly = scene = null;
      focusBuilding = false;
      attractionTime = 0;
      attractionTool.value = 'building';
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
        contextRadius = includeTerrain ? Math.max(support.gradeReach, support.contextReach) + 25 : support.radius + 8;
      return siteAssemblyMesh(mesh, terrain, { ...sceneOptions(), model, supportPlan: support,
        buildingCoordinates: true, includeTerrain, includeDistrictPaths: false, includeCanalBanks,
        canalWallDetail, canalGraffiti, contextRadius });
    },
    composeDrawing(mesh, model, includeTerrain = true) {
      if (!terrain) return mesh;
      const support = supportPlan(model);
      return siteAssemblyMesh(mesh, terrain, { ...sceneOptions(), relativeToBuilding: true, includeTerrain,
        model, supportPlan: support, contextRadius: Math.max(support.gradeReach, support.contextReach) + 25 });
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
          { assignments, view, craneSettings: view }),
        placement = { ...sceneOptions(), relativeToBuilding: true, includeTerrain: false, model, supportPlan: plan },
        mesh = siteAssemblyMesh(building, terrain, { ...placement, registration, includeDistrictPaths: true,
          includeContextBuildings: false, includeCanalBanks: true, attractionCuts }),
        frame = buildAssemblyMesh(placed, { ...layers, facade: false, modules: false }, 0,
          { assignments, view, craneSettings: view }),
        structure = siteAssemblyMesh(frame, terrain, { ...placement, includeCanalBanks: true,
          canalGraffiti: false, contextRadius: plan.contextReach + 24, attractionCuts }),
        overview = buildMesh(placed, false, { ...view, floors: model.layers.length, inspect: 0, grid: false,
          xray: false, programEditing: false, showRooms: false, showFacade: true, showModules: true,
          roof: true, showRoofDeck: true, supports: false }),
        context = siteAssemblyMesh(overview, terrain, { ...placement, includeContextBuildings: true }),
        // Keep projected site features in a separate mesh so their line strength can be set independently.
        district = siteDistrictCut(plan, plan.surface, registration), districtContext = meshBuilder();
      if (district) {
        const { winter } = renderConditions(),
          landscape = siteLandscapeFit(placed, plan, features, registration),
          [x, z] = plan.position;
        drawSitePumphouse(districtContext, plan.terrain, registration);
        drawSiteGroves(districtContext, plan, registration, attractions.forests, landscape, winter);
        drawSitePublicRealm(districtContext, plan, winter, features.plazas.filter(Boolean));
        drawSiteAttractions(districtContext, features, terrain, 0, false, null, winter);
        drawSiteAttractions(districtContext, features, terrain, 0, true, wheelOBJ, winter);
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
        next = JSON.stringify([assignments, layers, craneSettings, climateFinStamp(model)]);
      if (modelChanged || signature !== next) {
        signature = next;
        assemblyOptions = { assignments, layers, craneSettings };
        assembly = null;
        scene = null;
      }
      $('sitePumphouseHeight').textContent = `${WEST_VILLAGE_PUMPHOUSE.name} uses the mapped footprint and an estimated ${WEST_VILLAGE_PUMPHOUSE.height} m height.`;
      syncStatus();
      applyDaylight();
      setMode(mode);
    }
  };
})();
