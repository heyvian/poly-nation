'use strict';

const RING_LIGHT_SPACING = 3.05;
const RING_LIGHT_REGIONS = new Set(['outer','inner','bridgeAccess','link','stairAccess']);

function ringLightPlacement(model, region, radius, angle, ringBeams) {
  const beamPitch = Math.PI/model.slotN, axis = Math.round(angle/beamPitch)*beamPitch,
    pad = .39/radius, gap = angle-axis;
  // Center the housing between radial members when it fits in this passage.
  if (Math.abs(gap)<pad) {
    const near=axis+Math.sign(gap || 1)*pad, opposite=2*axis-near,
      fits=a=>a>region.start+.25/radius && a<region.end-.25/radius;
    if (fits(near)) angle=near;
    else if (fits(opposite)) angle=opposite;
  }
  const ringBearing=ringBeams.some(r=>Math.abs(radius-r)<.36),
    belowBeam=ringBearing || Math.abs(angle-axis)<pad-1e-6,
    ceiling=buildStorey(model,region.f).soffit-.02-(belowBeam ? buildGirderDepth(model)+.012 : 0);
  return {angle,height:ceiling-.10};
}

// Render applies a qualitative light field to the shared assembly. When
// terrain is available, the scene can include Parcel 4 or the wider district.

// Distribute light pools along occupied circulation, over the lobby seating, and
// in room bays. Store a plan of the pools per storey for interactive rendering.
function makeRenderLighting(model, seed = 0, studioDetail = false) {
  const size = 128,
    levels = model.layers.length,
    extent = model.R + 2,
    pitch = modelFloorPitch(model),
    base = buildStorey(model, 0).base,
    lamps = Array.from({ length: levels }, () => []),
    field = new Uint8Array(size * size * levels),
    top = model.roofPlan.y, frame=buildRingFrame(model),
    ringBeams=[frame.inside,frame.outside,model.crane?.roofInner ?? frame.inside];
  function lamp(f, r, angle, reach, intensity, fixture = 'downlight', details = null) {
    const x=r*Math.cos(angle), z=r*Math.sin(angle);
    if (fixture==='corridor' && lamps[f].some(lamp=>lamp.fixture==='corridor' &&
        (lamp.x-x)**2+(lamp.z-z)**2<1.8**2)) return;
    lamps[f].push({ x,z,reach,intensity,fixture,...details });
  }
  for (const q of [...model.circulation.regions, ...model.rooms]) {
    if (['elevator', 'lobbyDivider'].includes(q.kind) || q.R - q.r < 0.76) continue;
    if (RING_LIGHT_REGIONS.has(q.kind)) {
      const cross = q.kind!=='outer' && q.kind!=='inner',
        lanes = cross ? Math.max(1,Math.round((q.R-q.r)/3.65)) : 1;
      for (let lane=0;lane<lanes;lane++) {
        const r=q.r+(q.R-q.r)*(lane+.5)/lanes,
          count=Math.max(1,Math.round((q.end-q.start)*r/RING_LIGHT_SPACING));
        for (let i=0;i<count;i++) {
          const a=q.start+(q.end-q.start)*(i+.5)/count,
            fit=ringLightPlacement(model,q,r,a,ringBeams);
          lamp(q.f,r,fit.angle,4.25,lanes>1 ? .53 : .63,'corridor',fit);
        }
      }
      continue;
    }
    const radius = (q.r + q.R) / 2,
      span = (q.end - q.start) * radius,
      segments = Math.max(1, Math.round(span / 5.6)),
      reach = q.kind ? 4.7 : Math.max(4.2, (q.R - q.r) / 2);
    for (let i = 0; i < segments; i++)
      lamp(q.f, radius, q.start + (q.end - q.start) * (i + 0.5) / segments, reach, q.kind ? 0.86 : 0.58);
  }
  for (const hub of model.circulation.hubs) {
    if (!hub.layout) continue;
    const canopy = lobbyCanopyPattern(hub, seed, studioDetail);
    for (const side of [-1, 1]) {
      const paper = canopy?.sign === side;
      const [x, , z] = paper ? canopy.center :
        sharedLobbyPoint(hub, 0, side * (hub.layout.passage / 2 + 0.86), 0);
      lamp(hub.f, Math.hypot(x, z), Math.atan2(z, x), 4.2, 0.89, paper ? 'paper' : 'pendant');
    }
  }
  // Downlights at the ground promenade make the glazed atrium legible after dark.
  for (let i = 0; i < 24; i++) lamp(0, model.r - 1.7, i * TAU / 24, 4.3, 0.43,'promenade');
  for (const fixture of lobbyChandeliers(model))
    lamp(0,fixture.radius,fixture.angle,7.2,.83,'chandelier');
  for (const {f,angle} of atriumMastLampStations(model))
    lamp(f-1,model.feature.ride.towerRadius+1.55,angle,2.9,.20,'accent');
  for (const bridge of model.circulation.bridges ?? []) {
    const {heading,offset,width} = bridge, span = Math.sqrt(model.r**2-offset**2);
    for (const along of [-.72,-.34,0,.34,.72]) for (const side of [-1,1]) {
      const across = offset+side*width/2,
        x=across*Math.cos(heading)-along*span*Math.sin(heading),
        z=across*Math.sin(heading)+along*span*Math.cos(heading);
      lamp(bridge.f-1,Math.hypot(x,z),Math.atan2(z,x),4.1,.16,'accent');
    }
  }
  const cell = 2 * extent / size;
  for (const [f, fixtures] of lamps.entries()) {
    for (const { x, z, reach, intensity } of fixtures) {
      const s = (x + extent) / cell, t = (z + extent) / cell, spread = reach / cell;
      for (let row = Math.max(0, Math.floor(t - spread)); row < Math.min(size, t + spread); row++) {
        for (let col = Math.max(0, Math.floor(s - spread)); col < Math.min(size, s + spread); col++) {
          const d = Math.hypot(col + 0.5 - s, row + 0.5 - t) / spread,
            index = (f * size + row) * size + col;
          field[index] = Math.min(255, field[index] + Math.round(255 * intensity * Math.max(0, 1 - d ** 2) ** 2));
        }
      }
    }
  }
  return { size, levels, lamps, field, base, pitch, extent, top, radius: model.r, outer: model.R };
}

// Match the GPU's roof-exposure and lamp falloff in browsers using the canvas fallback.
function renderSurfaceLight(study, x, y, z) {
  const { size, levels, pitch, extent, base, top, field, radius, outer, daylight, interior, siteLit,
      roofTransmission = 1, placement } = study;
  if (placement) {
    const dx = x - placement.origin[0], dz = z - placement.origin[2];
    x = dx * placement.cos + dz * placement.sin;
    z = -dx * placement.sin + dz * placement.cos;
    y -= placement.origin[1];
  }
  const
    r = Math.hypot(x, z),
    floor = Math.floor((y - base + 0.045) / pitch),
    depth = clamp((y - base) / (top - base), 0, 1),
    rim = clamp((r - radius + 1) / 9, 0, 1),
    sky = y < base - 0.12 || y > top - 0.03 || r > outer + 0.06 ? 1 :
      (0.44 + 0.49 * depth) * (1 - 0.86 * rim) * roofTransmission,
    row = Math.floor((z / extent + 1) * size / 2),
    col = Math.floor((x / extent + 1) * size / 2),
    pool = floor >= 0 && floor < levels && row >= 0 && row < size && col >= 0 && col < size
      ? field[(floor * size + row) * size + col] / 255 : 0,
    warm = r < outer + 0.06 && y < top - 0.05 ? pool * interior : 0,
    ambient = 0.14 + 0.11 * daylight,
    natural = siteLit ? (sky === 1 ? 1 : 0.62 + 0.38 * sky * daylight) :
      ambient + (0.89 + 0.19 * depth) * sky * daylight;
  return [natural + 0.86 * warm, natural + 0.58 * warm, natural + 0.32 * warm];
}

function drawRenderFixtures(mesh, model, lighting, visibleLevels) {
  const color = rgb('#fff0bf'),
    stem = rgb('#5d6057'),
    limit = visibleLevels ? visibleLevels - 1 : lighting.levels;
  mesh.mark('Render_Downlights');
  for (let f = 0; f < limit; f++) {
    const ceiling = buildStorey(model, f).soffit - 0.032;
    for (const { x, z, fixture, intensity, angle, height } of lighting.lamps[f]) {
      // The paper pendant is already part of the assembly. Ground uplights are recessed.
      if (['paper','chandelier','promenade','accent'].includes(fixture) || intensity < 0.36) continue;
      if (fixture==='corridor') {
        mesh.box(x,height+.026,z,.42,.054,.32,angle,stem);
        mesh.box(x,height+.006,z,.38,.024,.28,angle,rgb('#faf1df'));
        continue;
      }
      const pendant = fixture === 'pendant',
        drop = pendant ? 0.31 : 0.07, width = pendant ? 0.31 : 0.17;
      mesh.box(x, ceiling - drop, z, 0.045, drop, 0.045, 0, stem);
      mesh.box(x, ceiling - drop - 0.05, z, width, 0.049, width, 0, color);
    }
  }
}

// Orbit studies and first-person visits use the same seasonal assembly and surface finishes.
function buildRenderScene(source, assignments, { visible = 0, extent = 'parcel', modules = true,
  moduleInteriors = false, moduleCutPlans = false, walkthrough = false, gpu = true, nativeLighting = false, nativeMotion = false,
  presentationExchange = false, presentationStudy = false, conditions = siteWorkspace.renderConditions() } = {}) {
  const district = siteWorkspace.hasTerrain && extent !== 'building',
    placed = district ? siteWorkspace.placedModel(source) : siteWorkspace.designModel(source),
    lighting = makeRenderLighting(placed, source.seed, nativeMotion),
    layers = {
      ...buildViewLayers(),
      frame: true, walls: true, slabs: true, facade: true,
      docks: modules, modules, moduleInteriors: moduleInteriors || !district || visible > 0, moduleRoofs: true,
      slide: true, climbing: true, swings: true, crane: true, roofRetail: true
    };
  const mesh = buildAssemblyMesh(placed, layers, visible, {
    assignments, view: { seed: state.seed }, craneSettings: state, liveMotion: true, walkthrough, renderDetail: true,
    finishJoints: gpu && (moduleInteriors || !district || visible > 0), moduleCutPlans, nativeMotion,
    craneCycle: !nativeLighting || nativeMotion, presentationExchange, presentationStudy, moduleLighting:true
  });
  if (nativeLighting) mesh.nativeLights = [];
  drawRenderFixtures(mesh, placed, lighting, visible);
  if (nativeMotion) for (const group of mesh.groups)
    if (/^(Assembly_|Core_|Circulation_|Atrium_|Infinite_Rinse_|Climbing_|Slide_|Swing_Tower$)/.test(group.layer))
      group.studioSection = true;
  if (!district) drawSiteCoreWallLights(mesh, placed, { position: [0,0], angle: 0, foundation: 0 });
  const localCanal = placed.sitePlan?.anchor && placed.sitePlan.surface?.proposed?.length,
    result = district ? siteWorkspace.composeSeasonalScene(mesh, source, assignments, {
      extent, forRender: true, winter:conditions.winter, nativeMotion, explorePeople: walkthrough && !nativeMotion,
      snowOptions: { modules, roof: !visible, level: visible || Infinity,
        cutModuleFloor: moduleCutPlans && visible ? visible - 1 : null, presentationCassettes:nativeMotion || presentationStudy }
    }) : { mesh: localCanal ? siteWorkspace.composeDesign(mesh, source, { includeTerrain: false, includeCanalBanks: true }) : mesh,
      motion: null },
    plan = district ? placed.sitePlan : null,
    angle = placed.sitePlan?.angle ?? siteWorkspace.drawingBearing * Math.PI / 180;
  lighting.placement = plan ? { origin: [plan.position[0], plan.foundation, plan.position[1]],
    cos: Math.cos(angle), sin: Math.sin(angle) } : null;
  lighting.siteLit = true;
  if (mesh.nativeLights && !result.mesh.nativeLights) result.mesh.nativeLights = mesh.nativeLights;
  result.mesh.renderBearing = district ? undefined : angle;
  result.mesh.daycareWinter = conditions.winter;
  result.mesh.renderLighting = lighting;
  result.mesh.renderShadowRadius = Math.max(district ? 168 : 55, placed.R + MODULE.depth + (district ? 114 : 13));
  if (!result.mesh.moduleLights) prepareModuleLights(result.mesh);
  prepareRenderSurfaces(result.mesh, placed, assignments, conditions.winter, !nativeLighting);
  const cut = visible ? (plan?.foundation ?? 0) + buildStorey(placed, visible - 1, layers.slabThickness).soffit : Infinity;
  return { ...result, placed, conditions, cut, district };
}

function lightRenderScene(mesh, conditions, exposure, interior, cycling = false) {
  const { light, date, clock } = conditions, [x, y, z] = light.direction, angle = mesh.renderBearing;
  poseAtriumFins(mesh, light.direction);
  mesh.renderLighting.daylight = exposure * light.direct / 0.43;
  mesh.renderLighting.interior = interior;
  updateModuleLights(mesh,conditions.minutes,interior);
  // Warm fixtures mark occupied routes within the darker seasonal landscape.
  mesh.siteLighting = { ...light, ambient: light.ambient * (1 - light.darkness * 0.34),
    direction: angle === undefined ? light.direction :
      [x * Math.cos(angle) + z * Math.sin(angle), y, -x * Math.sin(angle) + z * Math.cos(angle)] };
  const stamp = cycling ? date + '/live/' + Math.floor(performance.now()/1000) + (y < 0.075 ? '/dark' : '') : date + clock;
  if (mesh.sunMapStamp !== stamp) {
    mesh.sunMapStamp = stamp;
    mesh.renderSunMap = makeRenderSunMap(mesh, mesh.siteLighting.direction, mesh.renderShadowRadius, cycling ? 384 : 768);
  }
}

function renderRoofTransmission(envelope, light) {
  const glazing = CLIMATE_GLAZING.triple,
    reference = climateRoofSun({ ...envelope, opaqueFraction: 0, finMode: 'none', deckGlazedArea: 0 }, light, glazing).daylight;
  return reference > 0 ? climateRoofSun(envelope, light, glazing).daylight / reference : 1 - envelope.opaqueFraction;
}

function captureRenderImage(canvas, {winter,date}, belowGrade = false) {
  const status = $('renderSnapshotStatus'), subject = belowGrade ? 'below-grade' : winter ? 'winter' : 'summer';
  canvas.toBlob(image => {
    if (!image) {
      status.textContent = 'The browser could not capture this view.';
      return;
    }
    downloadBlob(image,`poly-nation-${subject}-${date}.png`);
    status.textContent = 'Snapshot downloaded.';
  });
}

const openRenderWorkspace = (() => {
  const panel = $('renderPhase'),
    modules = $('renderModules'),
    canvas = $('renderCanvas'),
    level = $('renderLevel'),
    moduleCuts = $('renderModuleCutPlans'),
    extent = $('renderExtent'),
    daylight = $('renderDaylight'),
    interior = $('renderInterior'),
    subgradeField = $('renderSubgradeField'), subgradeHeight = $('renderSubgradeHeight'), subgradeValue = $('renderSubgradeValue'),
    camera = { az: -0.8, el: 0.63, zoom: 1, pan: 0, panX: 0 };
  let assembly, envelope, source, signature, assignments, context, renderer, fallback, motion;
  let conditions, lightStamp, districtView;
  let cut = Infinity, importedCamera = false, retainedLevel = 0, audioScene;
  let cutStudy, cutStudySource, subgradeOffset = null, cutStudyRevision;
  const belowGrade = () => level.value === '-1';
  const present = limitWebPaint(paintRender);
  registerModelMotion(panel, () => assembly && !belowGrade() ? { mesh: assembly, context, renderer, cut, present,
    tick: (now) => siteWorkspace.animateSeasonalScene(now, assembly, motion, context, renderer, cut) } : null);
  function paintRender() {
    if (!assembly || panel.hidden) return;
    if (!belowGrade()) lightRenderScene(assembly, conditions, Number(daylight.value) / 100, Number(interior.value) / 100);
    webSound.listen(belowGrade() ? null : {...audioScene,conditions},camera,canvas);
    $('renderDaylightValue').textContent = daylight.value + '%';
    $('renderInteriorValue').textContent = interior.value + '%';
    if (renderer) paintWebGL(canvas, context, renderer, camera);
    else if (fallback) paintSoftware(assembly, fallback, camera);
  }
  // Site supplies the date, local clock and season. Use its sun to estimate
  // the glazed roof's daylight transmission and set the scene lighting.
  function syncConditions() {
    conditions = siteWorkspace.renderConditions();
    const { light, clock, date, winter } = conditions, next = date + clock;
    if (envelope && lightStamp !== next) {
      assembly.renderLighting.roofTransmission = renderRoofTransmission(envelope, light);
      lightStamp = next;
    }
    $('renderConditions').textContent = belowGrade() ? 'Below-grade cutaway · Study daylight' :
      `${winter ? 'Winter' : 'Summer'} · ${date} · ${clock} · ${Math.round(light.altitude * 180 / Math.PI)}° sun altitude`;
    $('renderLoadTerrain').hidden = siteWorkspace.hasTerrain;
    extent.disabled = !siteWorkspace.hasTerrain;
    for (const control of [extent, modules]) control.closest('label').hidden = belowGrade();
  }

  function fitView() {
    if (!assembly) return;
    if (motion) siteWorkspace.fitParcel(assembly, source, camera, canvas, motion, false, extent.value === 'district');
    else fitModel(assembly, camera, canvas);
  }

  function rebuild(fit = false) {
    moduleCuts.disabled = Number(level.value) <= 0 || !modules.checked;
    moduleCuts.checked = state.moduleCutPlans;
    if (belowGrade()) {
      webSound.listen(null, null, canvas);
      audioScene = null;
      const revision = siteWorkspace.revision;
      if (!cutStudy || cutStudySource !== source || cutStudyRevision !== revision) {
        cutStudy = siteWorkspace.subgradeStudy(source);
        cutStudySource = source;
        cutStudyRevision = revision;
      }
      syncSiteSubgradeHeight(subgradeField, subgradeHeight, subgradeValue, cutStudy, subgradeOffset);
      assembly = siteSubgradeCut(cutStudy, subgradeHeight.valueAsNumber);
      // The section uses the same concrete and water surfaces, lit for legibility at any saved time of day.
      prepareRenderSurfaces(assembly, source, assignments, false);
      if (renderer) uploadWebGLMesh(context, renderer, assembly);
      motion = envelope = null;
      syncConditions();
      if (fit) fitView();
      present();
      return;
    }
    cutStudy = null;
    subgradeField.hidden = true;
    const scene = buildRenderScene(source, assignments, {
      visible: Number(level.value), extent: extent.value, modules: modules.checked,
      moduleCutPlans: state.moduleCutPlans, gpu: Boolean(renderer)
    });
    ({ mesh: assembly, motion, cut, district: districtView } = scene);
    audioScene = scene;
    envelope = climateEnvelope(scene.placed, scene.conditions.winter);
    lightStamp = null;
    syncConditions();
    prepareCompanionMotion(assembly, scene.placed, context, renderer, cut, districtView);
    if (fit) fitView();
    present();
  }
  bindModelCamera({
    canvas, getCamera: () => camera, getMesh: () => assembly, onChange: present,
    minimumFrameHeight: 0.55, zoomToPointer: true, panLimit: WEST_VILLAGE_PLAN.terrainSize,
    buttons: { axo: 'renderAxo', plan: 'renderPlan', side: 'renderSide' }
  });
  new ResizeObserver(present).observe(canvas);
  document.addEventListener('west-village-change', (event) => {
    if (panel.hidden || !source) return;
    openRenderWorkspace(event.detail?.model ?? source, assignments, false);
  });
  document.addEventListener('west-village-light', () => {
    if (panel.hidden || !source) return;
    openRenderWorkspace(source, assignments, false);
  });
  document.addEventListener('west-village-weather', () => {
    if (panel.hidden || !source || !assembly) return;
    syncConditions();
    present();
  });
  $('renderFit').onclick = () => { fitView(); present(); };
  $('renderLoadTerrain').onclick = () => { $('loadSite').click(); };
  function snapshot() {
    if (!assembly) return;
    present();
    captureRenderImage(fallback?.canvas ?? canvas,conditions,belowGrade());
  }
  extent.onchange = () => rebuild(true);
  for (const control of [daylight, interior]) control.oninput = present;
  level.onchange = () => {
    const wasBelowGrade = retainedLevel === -1;
    retainedLevel = Number(level.value);
    if (belowGrade() || wasBelowGrade) {
      stopModelMotion();
      Object.assign(camera, belowGrade() ? SITE_SUBGRADE_CAMERA : { az: -0.8, el: 0.63 });
    }
    rebuild(true);
  };
  subgradeHeight.oninput = () => {
    subgradeOffset = subgradeHeight.valueAsNumber;
    syncSiteSubgradeHeight(subgradeField, subgradeHeight, subgradeValue, cutStudy, subgradeOffset);
  };
  subgradeHeight.onchange = () => { if (belowGrade()) rebuild(); };
  modules.onchange = () => rebuild();
  moduleCuts.onchange = () => {
    saveModuleCutPlanView(moduleCuts.checked);
    rebuild();
  };
  function open(model, materials, fit = true) {
    if (!renderer && !fallback) {
      context = canvas.getContext('webgl', { antialias: true, alpha: false });
      renderer = createWebGLRenderer(context);
      if (!renderer) fallback = createSoftwareRenderer(canvas);
    }
    const next = JSON.stringify([materials, siteWorkspace.revision, buildViewLayers().dockStructure,
      state.craneStage, state.craneBearing, state.craneFloor, state.moduleCutPlans, siteWorkspace.renderRevision]);
    if (assembly && model === source && next === signature) { syncConditions(); return present(); }
    const changed = source !== model;
    source = model;
    assignments = materials;
    signature = next;
    const hasTerrain = siteWorkspace.hasTerrain;
    const wasBelowGrade = belowGrade();
    if (changed || !level.options.length || hasTerrain !== Boolean(level.querySelector('option[value="-1"]'))) {
      level.replaceChildren(
        new Option('Whole building', '0'),
        ...model.layers.map((_, i) => new Option(
          i === 0 ? 'Ground floor cutaway' : 'Cutaway through level ' + (i + 1), String(i + 1))),
        ...(hasTerrain ? [new Option('Below-grade cutaway', '-1')] : [])
      );
      level.value = String(retainedLevel < 0 && !hasTerrain ? 0 : Math.min(retainedLevel, model.layers.length));
    }
    if (!importedCamera && belowGrade() && !wasBelowGrade) Object.assign(camera, SITE_SUBGRADE_CAMERA);
    const reframe = belowGrade() ? !wasBelowGrade || changed : changed && fit || wasBelowGrade || districtView !== (hasTerrain && extent.value !== 'building');
    rebuild(!importedCamera && reframe);
    importedCamera = false;
  }
  open.exportDesign = () => ({
    extent: extent.value, level: retainedLevel, daylight: daylight.valueAsNumber, interior: interior.valueAsNumber,
    modules: modules.checked, camera: { ...camera }, subgradeOffset
  });
  open.restoreDesign = (saved) => {
    restoreProjectSelect(extent, saved.extent);
    retainedLevel = Number.isInteger(saved.level) ? clamp(saved.level, -1, 10) : 0;
    subgradeOffset = Number.isFinite(saved.subgradeOffset) ? saved.subgradeOffset : null;
    // The saved view may have changed while the same project model is still active.
    signature = null;
    level.replaceChildren();
    for (const [control, value] of [[daylight, saved.daylight], [interior, saved.interior]])
      if (Number.isFinite(value)) control.value = clamp(value, Number(control.min), Number(control.max));
    if (typeof saved.modules === 'boolean') modules.checked = saved.modules;
    importedCamera = restoreProjectCamera(camera, saved.camera);
  };
  open.close = () => {
    webSound.listen(null, null, canvas);
    if (renderer || fallback) releaseModelRenderer(canvas, context, renderer, fallback);
    assembly = motion = envelope = audioScene = cutStudy = cutStudySource = context = renderer = fallback = null;
  };
  open.snapshot = snapshot;
  return open;
})();
