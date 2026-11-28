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
    vegetation = $('siteVegetation'),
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
    attractionTool = $('siteAttractionTool'), animationToggle = $('siteAnimateAttractions'),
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
    mapped = null,
    mapLookup = null,
    natural = null,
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
  let attractions = { wheel: [350, 321], coaster: null, swings: [], docks: [], forests: [] }, outlineDraft = [], attractionNotice = '',
    wheelOBJ = null, wheelDrag = null, suppressAttractionClick = false, attractionMotion = null, attractionTime = 0;

  sourcePicker.value = 'combined';
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved) {
      if (Array.isArray(saved.pin)) {
        if (westVillageInside(saved.pin)) pin = saved.pin;
        else directions = 'The saved pin was outside Parcel 4. The current pin starts inside Parcel 4.';
      }
      condition.value = saved.condition === 'existing' ? 'existing' : 'proposed';
      season.value = saved.season === 'winter' ? 'winter' : 'summer';
      if (/^\d{4}-\d{2}-\d{2}$/.test(saved.sunDate ?? '')) sunDate.value = saved.sunDate;
      if (Number.isFinite(saved.sunTime)) sunTime.value = saved.sunTime;
      animationToggle.checked = saved.motion !== false;
      if (Number.isFinite(saved.visitors)) visitors.value = clamp(Math.round(saved.visitors), 0, 160);
      sourcePicker.value = Object.hasOwn(sources, saved.plan) ? saved.plan : 'combined';
      depth.value = clamp(Number(saved.depth) || 2, 0.5, 8);
      bearing.value = mod(Number(saved.bearing) || 0, 360);
      grade.value = clamp(Number(saved.grade) || 0, -20, 20);
      lookout.value = ['outdoor', 'both'].includes(saved.lookout) ? saved.lookout : 'atrium';
      boatCapacity.value = Number(saved.boatCapacity) === 6 ? '6' : '3';
      linkDesign.checked = saved.linkDesign !== false;
      contours.checked = saved.contours !== false;
      waterToggle.checked = saved.water !== false;
      vegetation.checked = saved.vegetation === true;
      mode = saved.mode === 'terrain' ? 'terrain' : 'plan';
      const validPair = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
      freightPin = validPair(saved.freightPin) ? saved.freightPin : null;
      const savedAttractions = saved.attractions;
      if (savedAttractions) attractions = {
        wheel: validPair(savedAttractions.wheel) ? savedAttractions.wheel : null,
        coaster: Array.isArray(savedAttractions.coaster) ? savedAttractions.coaster.filter(validPair).slice(0, 50) : null,
        swings: Array.isArray(savedAttractions.swings) ? savedAttractions.swings.filter(validPair).slice(0, 8) : [],
        docks: Array.isArray(savedAttractions.docks) ? savedAttractions.docks.filter(validPair).slice(0, 12) : [],
        forests: Array.isArray(savedAttractions.forests) ? savedAttractions.forests.filter(Array.isArray)
          .map(points => points.filter(validPair).slice(0,50)).filter(points => points.length >= 3).slice(0,12) : []
      };
      const match = westVillageLandmarkRegistration(saved.landmarks);
      if (match) {
        landmarks = saved.landmarks;
        registration = match;
      }
    } else {
      // Keep a prior point if it belongs to the new study. The former GPS form accepted
      // arbitrary sites, so points outside Parcel 4 leave the starter pin in place.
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
    const cached = JSON.parse(localStorage.getItem(terrainKey));
    if (
      cached &&
      [17, 81].includes(cached.count) &&
      Number.isFinite(cached.datum) &&
      cached.elevations?.length === cached.count ** 2 &&
      cached.elevations.every((height) => Number.isFinite(height) && height > -500 && height < 9000)
    )
      terrain = { ...cached, location: terrainCentre, size: terrainSize, fromCache: true };
  } catch {
    // Site can also run with browser storage disabled.
  }

  function save() {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          pin,
          condition: condition.value,
          plan: sourcePicker.value,
          mode,
          registration,
          landmarks,
          depth: depth.value,
          grade: grade.value,
          lookout: lookout.value,
          boatCapacity: Number(boatCapacity.value),
          linkDesign: linkDesign.checked,
          bearing: bearing.value,
          contours: contours.checked,
          water: waterToggle.checked,
          vegetation: vegetation.checked,
          season: season.value,
          sunDate: sunDate.value,
          sunTime: sunTime.valueAsNumber,
          motion: animationToggle.checked,
          visitors: visitors.valueAsNumber,
          freightPin,
          attractions
        })
      );
    } catch {
      // Positioning still works when the browser blocks storage.
    }
  }

  function saveTerrain() {
    try {
      const { count, elevations, datum, provider } = terrain;
      localStorage.setItem(terrainKey, JSON.stringify({ count, elevations, datum, provider }));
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
      natural: vegetation.checked ? natural : null,
      freightHint: freightPin ? westVillageToGround(freightPin, registration) : null
    };
  }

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
    if (renderer) paintWebGL(canvas, context, renderer, view);
    else if (fallback) paintSoftware(scene, fallback, view, canvas, 1);
  }
  registerModelMotion(panel, () => scene && mode === 'terrain' ? { mesh: scene, context, renderer, present, tick: (now) => animateSeasonalScene(now, scene, attractionMotion, context, renderer) } : null);

  function applyDaylight() {
    const { light, clock } = renderConditions(),
      degrees = radians => Math.round(radians * 180 / Math.PI);
    $('siteSunClock').textContent = clock;
    sunTime.setAttribute('aria-valuetext', clock);
    $('siteSunStatus').textContent = `Sun ${degrees(light.altitude)}° altitude · ${degrees(light.azimuth)}° azimuth from north.`;
    $('siteWinterStatus').hidden = season.value !== 'winter';
    if (scene) scene.siteLighting = light;
    document.dispatchEvent(new Event('west-village-light'));
    present();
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

  function composeSeasonalScene(assembly, model, assignments, extent = 'parcel', forRender = false, snowOptions) {
    if (!terrain) return { mesh: assembly, motion: null };
    const plan = supportPlan(model), placed = placedModel(model), { winter } = renderConditions(),
      features = planSiteAttractions(attractions, terrain, plan.surface, registration, plan),
      attractionCuts = [...features.docks, ...features.swings].flatMap(ride => ride?.approach.cuts ?? []),
      contextRadius = extent === 'district' ? null : Math.max(plan.contextReach + 32,
        ...parcel.map(p => Math.hypot(...sub(westVillageToGround(p, registration), plan.position))) + 50),
      mesh = siteAssemblyMesh(assembly, terrain, {
        ...sceneOptions(), ...(forRender ? { showContours: false, showWater: true, showParcel: false } : {}),
        model, supportPlan: plan, contextRadius, winter, attractionCuts, animateDistrict: true,
        iceOpening: winter ? siteIceOpening(features.wheel) : null
      });
    const landscape = siteLandscapeFit(placed, plan, features, registration);
    drawSiteSeasonFixtures(mesh, placed, plan, features, landscape, winter, snowOptions);
    if (winter || attractions.forests.length) {
      drawSiteGroves(mesh, plan, registration, attractions.forests, landscape, winter);
      if (winter) drawSiteSnow(mesh, placed, plan, landscape, assignments, state.seed, snowOptions);
    }
    drawSiteAttractions(mesh, features, terrain, 0, false, null, winter);
    const motion = { features, starts: Object.fromEntries(['solid', 'glass', 'lines'].map(kind => [kind, mesh[kind].length])),
      time: 0, phase: attractionTime };
    drawSiteAttractions(mesh, features, terrain, motion.phase, true, wheelOBJ);
    mesh.siteVisitorMotion = { publicCount: state.showPeople ? visitors.valueAsNumber : 0, time: 0, winter };
    mesh.siteVisitorMotion.people = placeDistrictVisitors(mesh.siteTrails, mesh.siteVisitorMotion.publicCount, state.seed);
    mesh.sitePopulation = drawDistrictVisitors(mesh.siteVisitorMotion.people, publicWalkClock, winter);
    return { mesh, motion };
  }

  function updateAttractions() {
    renderRevision++;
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
    if (!features.wheel && !features.coaster && !features.swings.some(Boolean)) return false;
    attractionTime = (motion.phase += elapsed);
    const moving = meshBuilder();
    drawSiteAttractions(moving, features, terrain, motion.phase, true, wheelOBJ);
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

  function syncStatus() {
    const position = westVillageToGround(pin, registration);
    const supports = supportPlan(building), supportStatus = $('siteSupportStatus');
    supportStatus.hidden = !supports;
    $('siteLinkNote').textContent = terrain
      ? linkDesign.checked ? 'The design views use this placement and the surrounding terrain.' : 'The design views use the standalone building.'
      : 'Load terrain to carry this placement into Massing, Materials, Build, Render and Drawings.';
    if (terrain) {
      const elevation = terrain.datum + siteTerrainHeight(terrain, ...position);
      $('sitePlacementStatus').dataset.elevation = elevation.toFixed(1);
      $('sitePlacementStatus').textContent = supports
        ? `Ground at pin ${elevation.toFixed(1)} m · ground floor ${(terrain.datum + supports.floor).toFixed(1)} m.`
        : `Ground at pin ${elevation.toFixed(1)} m.`;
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
          pathNote = supports.reroute ? ' A mapped route has been realigned through both lobbies and the atrium.' : alignedWalks ? ` ${alignedWalks === 2 ? 'Both lobby approaches meet' : 'One lobby approach meets'} mapped walking and cycling routes.` : '',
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
    } else {
      delete $('sitePlacementStatus').dataset.elevation;
      $('sitePlacementStatus').textContent = 'The project pin is inside Parcel 4.';
    }
    if (directions) $('sitePlacementStatus').textContent = directions;
    else if (footprint.dataset.pastParcel === 'true')
      $('sitePlacementStatus').textContent += ' The projected project envelope extends past the parcel boundary.';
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
      const trees = vegetation.checked
        ? natural?.count
          ? ' Mapped vegetation is shown.'
          : mapLookup
            ? ' Looking up mapped vegetation…'
            : ' Mapped vegetation is unavailable.'
        : '';
      dataStatus.textContent = `Bow River study level ${surface.level.toFixed(1)} m. ${method}${trees}`;
    }
    for (const [source, mirror] of massingControls) {
      if (!source || !mirror) continue;
      if (source.type === 'checkbox') mirror.checked = source.checked;
      else mirror.value = source.value;
    }
    $('designSiteDepthField').hidden = condition.value !== 'proposed';
    $('designSitePlacement').textContent = terrainError || $('sitePlacementStatus').textContent;
    $('designSiteLoad').disabled = load.disabled;
    $('designSiteLoad').textContent = load.disabled ? 'Loading terrain…' : terrain ? 'Reload terrain' : 'Load terrain';
  }

  function updatePlan() {
    const source = sources[sourcePicker.value] ?? sources.combined,
      proposed = condition.value === 'proposed',
      existing = !proposed && source.existing ? sources[source.existing] : null,
      showOverlays = Boolean(existing) || !source.proposedWater;
    $('sitePlanImage').setAttribute('href', (existing ?? source).image);
    $('siteSheetName').textContent = source.title + (existing ? ' · Existing ground' : showOverlays ? '' : ' · Full proposal');
    $('sitePlanRiver').style.display = showOverlays ? '' : 'none';
    $('sitePlanCanals').style.display =
      showOverlays && proposed ? '' : 'none';
    const withPaths = sourcePicker.value === 'combined' || sourcePicker.value === 'circulation',
      pathKey = $('sitePathKey');
    $('siteWaterKey').hidden = !showOverlays && !withPaths;
    if (pathKey) pathKey.hidden = !withPaths;
    $('siteProposedKey').hidden = condition.value !== 'proposed';
    $('siteDepthField').hidden = condition.value !== 'proposed';
    const scale = westVillageScale(registration),
      radius = (building?.R ?? 35) / scale,
      edge = building
        ? Math.max(building.R + MODULE.depth + 2, building.plaza.outer, building.crane?.extent ?? 0) / scale
        : radius,
      conflicts =
        westVillageOverlaps(pin, edge, WEST_VILLAGE_WATER.river) ||
        (proposed &&
          westVillageOverlaps(pin, edge, WEST_VILLAGE_WATER.canals));
    footprint.setAttribute('transform', `translate(${pin.join(' ')})`);
    footprint.dataset.water = String(conflicts);
    const pastParcel = edge > westVillageParcelEdge(pin);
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

  function updateAttractionPlan() {
    const mode = attractionTool.value, overlay = $('siteAttractionOverlay'), namespace = 'http://www.w3.org/2000/svg';
    const element = (name, attrs) => {
      const node = document.createElementNS(namespace, name);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      overlay.append(node);
    };
    overlay.replaceChildren();
    const polygon = (points, closed, grove = false) => element(closed ? 'polygon' : 'polyline', {
      points: points.map(p => p.join(',')).join(' '), fill: !closed ? 'none' : grove ? '#4e7b5449' : '#875d9246',
      stroke: grove ? '#416b47' : '#764e86', 'stroke-width': 2, 'stroke-dasharray': '5 3', 'pointer-events': 'none'
    });
    if (attractions.coaster?.length) polygon(attractions.coaster, true);
    for (const forest of attractions.forests) polygon(forest, true, true);
    if (outlineDraft.length) polygon(outlineDraft, false, mode === 'juniper');
    for (const [kind, points] of Object.entries({ wheel: wheelDrag ? [wheelDrag] : attractions.wheel ? [attractions.wheel] : [],
      swing: attractions.swings, dock: attractions.docks })) {
      for (const [x, y] of points) {
        const color = { wheel: '#9f6149', swing: '#546877', dock: '#457973' }[kind];
        element('circle', { cx: x, cy: y, r: kind === 'wheel' ? 5.4 : 3.8, fill: color,
          stroke: '#fffcf4', 'stroke-width': 1.2, ...(kind === 'wheel' ? { 'data-site-wheel': '' } : { 'pointer-events': 'none' }) });
      }
    }
    const berth = supportPlan(building)?.moduleBerth, berthPin = berth ? westVillageToPage(berth.point, registration) : freightPin;
    if (berthPin) element('circle', { cx: berthPin[0], cy: berthPin[1], r: 4.6, fill: berth ? '#b99252' : 'none',
      stroke: berth ? '#fffcf4' : '#9e7649', 'stroke-width': 1.25, 'pointer-events': 'none' });
    $('siteWheelOBJField').hidden = mode !== 'wheel';
    $('siteCloseCoaster').hidden = $('siteCancelPlacement').hidden = !['coaster','juniper'].includes(mode);
    $('siteCloseCoaster').textContent = mode === 'juniper' ? 'Plant junipers' : 'Generate coaster';
    $('siteCloseCoaster').disabled = outlineDraft.length < 3;
    $('siteCancelPlacement').disabled = !outlineDraft.length;
    const selected = mode === 'swing' ? attractions.swings.length : mode === 'dock' ? attractions.docks.length :
      mode === 'juniper' ? attractions.forests.length : mode === 'freight' ? freightPin : attractions[mode];
    $('siteRemoveAttraction').disabled = !selected;
    const help = {
      building: 'Choose a plan tool to place an attraction.',
      wheel: 'Click near the Bow River’s south bank in Parcel 4. Drag the marker to move the wheel.',
      coaster: 'Outline an area in Parcel 4. Allow room for a dry station and supports on each side of obstacles.',
      swing: 'Click near a proposed canal. The ride will fit to a nearby bank.',
      dock: 'Click near a proposed canal. The dock will snap to a suitable bank.',
      freight: berth ? 'A marked canal berth fits beneath the gantry. Cycle the load from the Module crane controls.' :
        'Click a nearby canal reach to fit a floating pickup and return berth beneath the gantry.',
      juniper: 'Click the corners of a grove and choose Plant junipers. Repeat to add another grove.'
    };
    $('siteAttractionStatus').textContent = attractionNotice || (terrain ? help[mode] : 'Load terrain to fit attractions to the site.');
  }

  function fitAttractionPlacement(kind, point) {
    if (!terrain || !building) {
      attractionNotice = 'Load terrain to fit the attraction to the site.';
      return updateAttractionPlan();
    }
    const field = kind === 'swing' ? 'swings' : kind === 'dock' ? 'docks' : kind,
      multiple = kind === 'swing' || kind === 'dock', limit = kind === 'swing' ? 8 : 12,
      next = { ...attractions, [field]: multiple ? [...attractions[field].slice(-(limit - 1)), point] : point },
      support = supportPlan(building), settings = planSiteAttractions(next, terrain, support.surface, registration, support),
      fit = multiple ? settings[field].at(-1) : settings[field];
    if (!fit) {
      attractionNotice = kind === 'coaster' ? 'A route could not fit with a dry boarding station and clear supports. Try a wider outline around the crossing.' :
        `No nearby bank fits the ${SITE_ATTRACTION_NAMES[kind].toLowerCase()} with dry supports and a clear boarding approach.`;
      return updateAttractionPlan();
    }
    if (fit.origin) {
      const snapped = westVillageToPage(fit.origin, registration);
      if (multiple) next[field][next[field].length - 1] = snapped;
      else next[field] = snapped;
    }
    attractions = next;
    if (kind === 'coaster') outlineDraft = [];
    attractionNotice = kind === 'coaster' ? `Roller coaster placed with ${fit.inversions} ${fit.inversions === 1 ? 'inversion' : 'inversions'}.` :
      `${SITE_ATTRACTION_NAMES[kind]} fitted to the bank.`;
    updateAttractions();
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
    rebuild(fit);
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
    const showPlan = mode === 'plan';
    $('sitePlaceMode').setAttribute('aria-pressed', String(showPlan));
    $('siteTerrainMode').setAttribute('aria-pressed', String(!showPlan));
    $('sitePlanPanel').hidden = $('sitePlanField').hidden = $('sitePlanExtentField').hidden = !showPlan;
    $('siteTerrainPanel').hidden = showPlan;
    $('siteCirculationStatus').hidden = true;
    $('siteTerrainEmpty').hidden = Boolean(terrain);
    $('siteViewport').hidden = !terrain;
    if (draw && !showPlan && terrain) appWork.run('Preparing the site view…', () => {
      if (mode === value) rebuild(!scene);
    });
    save();
  }

  async function lookupMap() {
    if (mapLookup) return mapLookup;
    if (!vegetation.checked || mapped) return null;
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 23000);
    mapLookup = (async () => {
      try {
        mapped = await fetchSiteNaturalFeatures(
          terrainCentre,
          terrainSize,
          false,
          controller.signal
        );
        function applyMap() {
          if (!vegetation.checked) return;
          natural = siteNaturalOverlay(mapped, terrain);
          changed();
        }
        if (terrain && vegetation.checked) await appWork.run('Updating mapped vegetation…', applyMap);
      } catch {
        // The registered studio sheets still supply the district and waterway geometry.
      } finally {
        clearTimeout(timeout);
        mapLookup = null;
        if (terrain) syncStatus();
      }
    })();
    return mapLookup;
  }

  load.onclick = async () => {
    if (load.disabled) return;
    load.disabled = true;
    $('designSiteLoad').disabled = true;
    $('designSiteLoad').textContent = 'Loading terrain…';
    status.textContent = 'Loading live terrain…';
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 26000);
    // Optional vegetation loads separately from the elevations and GPS registration.
    lookupMap();
    try {
      await appWork.run('Loading terrain and updating the building…', async () => {
        terrain = await loadWestVillageTerrain(controller.signal);
        natural = mapped && vegetation.checked ? siteNaturalOverlay(mapped, terrain) : null;
        saveTerrain();
        directions = null;
        refreshSurface();
        terrainError = '';
        setMode('terrain', false);
        changed({ fit: true });
        load.textContent = 'Reload live terrain';
      });
    } catch {
      terrainError = terrain
        ? 'Live refresh was unavailable. The previous elevation surface is still shown.'
        : 'Live elevation providers are unavailable. You can continue placing the building on the plan.';
      status.textContent = terrainError;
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

  const [left, top, width, height] = frame,
    [west, north, east, south] = limits;
  const parcelBounds = [Math.min(...parcel.map(p => p[0])) - 44, Math.min(...parcel.map(p => p[1])) - 38,
      Math.max(...parcel.map(p => p[0])) + 44, Math.max(...parcel.map(p => p[1])) + 18],
    extentControl = $('sitePlanExtent');
  function setPlanExtent() {
    const [x, y, right, bottom] = parcelBounds;
    plan.setAttribute('viewBox', (extentControl.value === 'district' ? frame : [x, y, right - x, bottom - y]).join(' '));
  }
  extentControl.onchange = setPlanExtent;
  setPlanExtent();
  $('sitePumphouseFootprint').setAttribute('points', WEST_VILLAGE_PUMPHOUSE.footprint.map(point => point.join(',')).join(' '));
  $('sitePumphouseHeight').textContent = `${WEST_VILLAGE_PUMPHOUSE.name} uses the mapped footprint and an estimated ${WEST_VILLAGE_PUMPHOUSE.height} m height.`;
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
    if (tool === 'building') return place(point);
    if (tool === 'freight') {
      freightPin = point;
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
    if (!event.target.hasAttribute('data-site-wheel')) return;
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
    attractionNotice = '';
    if (attractionTool.value !== 'building') setMode('plan');
    updatePlan();
  };
  $('siteCloseCoaster').onclick = () => {
    if (attractionTool.value === 'coaster') return fitAttractionPlacement('coaster', outlineDraft);
    if (outlineDraft.length < 3) return;
    if (attractions.forests.length >= 12) {
      attractionNotice = 'Remove a grove before adding another.';
      return updateAttractionPlan();
    }
    attractions.forests.push(outlineDraft);
    outlineDraft = [];
    attractionNotice = `${attractions.forests.length} juniper ${attractions.forests.length === 1 ? 'grove' : 'groves'} marked.`;
    updateAttractions();
  };
  $('siteCancelPlacement').onclick = () => { outlineDraft = []; attractionNotice = ''; updateAttractionPlan(); };
  $('siteRemoveAttraction').onclick = () => {
    const mode = attractionTool.value;
    if (mode === 'wheel' || mode === 'coaster') attractions[mode] = null;
    else if (mode === 'swing' || mode === 'dock') attractions[mode === 'swing' ? 'swings' : 'docks'].pop();
    else if (mode === 'juniper') attractions.forests.pop();
    else if (mode === 'freight') { freightPin = null; attractionNotice = ''; return queueChange(); }
    attractionNotice = '';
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
    if (mode === 'terrain') appWork.run('Updating the seasonal site…', () => rebuild());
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
  vegetation.onchange = () => {
    if (vegetation.checked && terrain) {
      if (mapped) natural = siteNaturalOverlay(mapped, terrain);
      else lookupMap();
    }
    queueChange();
  };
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
  updatePlan();
  syncStatus();
  if (terrain) load.textContent = 'Reload live terrain';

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
    designModel(model) {
      return linked() ? placedModel(model) : model;
    },
    composeDesign(mesh, model, includeTerrain = true) {
      if (!linked()) return mesh;
      const support = supportPlan(model);
      return siteAssemblyMesh(mesh, terrain, { ...sceneOptions(), model, supportPlan: support,
        buildingCoordinates: true, includeTerrain, includeDistrictPaths: false,
        contextRadius: Math.max(support.gradeReach, support.contextReach) + 25 });
    },
    composeDrawing(mesh, model, includeTerrain = true) {
      if (!terrain) return mesh;
      const support = supportPlan(model);
      return siteAssemblyMesh(mesh, terrain, { ...sceneOptions(), relativeToBuilding: true, includeTerrain,
        model, supportPlan: support, contextRadius: Math.max(support.gradeReach, support.contextReach) + 25 });
    },
    sectionStudy(model, assignments) {
      const plan = supportPlan(model);
      if (!plan) return null;
      const placed = placedModel(model), { dockStructure, slabThickness } = buildViewLayers(),
        layers = { dockStructure, slabThickness, slabs: true, frame: true, facade: true,
          docks: true, modules: true, crane: Boolean(plan.crane), swings: true, moduleInteriors: false },
        view = { ...state, craneStage: 'parked',
          craneBearing: plan.moat ? model.lobby.angle * 180 / Math.PI + 90 : state.craneBearing },
        building = buildAssemblyMesh(placed, layers, Math.min(2, model.layers.length),
          { assignments, view, craneSettings: view }),
        placement = { ...sceneOptions(), relativeToBuilding: true, includeTerrain: false, model, supportPlan: plan },
        mesh = siteAssemblyMesh(building, terrain, { ...placement, registration, includeDistrictPaths: true }),
        frame = buildAssemblyMesh(placed, { ...layers, facade: false, modules: false }, 0,
          { assignments, view, craneSettings: view }),
        structure = siteAssemblyMesh(frame, terrain, placement),
        overview = buildMesh(placed, false, { ...view, floors: model.layers.length, inspect: 0, grid: false,
          xray: false, programEditing: false, showRooms: false, showFacade: true, showModules: true,
          roof: true, showRoofDeck: true, supports: false }),
        context = siteAssemblyMesh(overview, terrain, { ...placement, includeContextBuildings: true }),
        district = siteDistrictCut(plan, plan.surface, registration);
      return { plan, mesh, structure, context, district, dockStructure, registration,
        surface: plan.surface, canalDepth: placement.canalDepth };
    },
    open(model, assignments) {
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
      updatePlan();
      syncStatus();
      applyDaylight();
      setMode(mode);
      if (terrain && vegetation.checked && !mapped) lookupMap();
    }
  };
})();
