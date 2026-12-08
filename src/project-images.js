'use strict';

// Presentation images use the same placed geometry, materials and seasonal scene as Site and Render.
const PROJECT_IMAGE_ASSETS = {
  site: 'assets/rationale/current-site.webp',
  boarding: 'assets/rationale/current-gantry.webp',
  summer: 'assets/rationale/summer-study.webp',
  winter: 'assets/rationale/winter-study.webp',
  urban: 'assets/phase3/urban-reference.webp'
};
let cachedProjectImages;

function clearProjectImages() {
  cachedProjectImages?.releaseScene();
  cachedProjectImages = null;
}

function projectImageSet(model, assignments, site = siteWorkspace.phase3Plan(model)) {
  const conditions = siteWorkspace.renderConditions(), { dockStructure, slabThickness } = buildViewLayers(),
    key = JSON.stringify([siteWorkspace.revision, siteWorkspace.renderRevision, conditions.date, conditions.clock,
      conditions.winter, dockStructure, slabThickness, assignments]);
  if (cachedProjectImages?.model === model && cachedProjectImages.key === key) return cachedProjectImages;
  const images = new Map(), selected = site.model, meshes = new Map();
  const reference = kind => ({
    url: PROJECT_IMAGE_ASSETS[kind], source: 'reference',
    note: 'Reference capture from the supplied variation 609 project, at 104° in Parcel 4.'
  });
  const liveNote = 'Variation ' + model.seed + ' · Parcel 4 bearing ' + site.bearing + '°';

  function get(kind) {
    if (images.has(kind)) return images.get(kind);
    const image = draw(kind);
    images.set(kind, image);
    return image;
  }

  function diagram(figure, note, source = 'live') {
    figure.setAttribute('xmlns', figure.namespaceURI);
    const viewBox = figure.viewBox.baseVal;
    if (!figure.hasAttribute('width')) {
      figure.setAttribute('width', viewBox.width);
      figure.setAttribute('height', viewBox.height);
    }
    return { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(figure)),
      note: liveNote + ' · ' + note, source };
  }

  function drawingSection(kind) {
    const infrastructure = kind === 'dock-section', dock = infrastructure || kind === 'module-frame', frame = kind === 'structure-axo',
      assembled = kind === 'assembly-axo', atrium = kind === 'atrium-section',
      layers = { slabs: true, frame: true, facade: !frame, docks: true, modules: !frame,
      greenhouse: atrium, walls: atrium, swings: atrium, crane: infrastructure, dockStructure, slabThickness,
        moduleInteriors: kind === 'module-frame' },
      view = { ...state, craneStage: 'parked', floors: selected.layers.length },
      assembly = buildAssemblyMesh(selected, layers, 0, { assignments, view, craneSettings: view }),
      bay = dock && (selected.slots.find(q => !q.blocked && q.p !== EMPTY) ?? selected.slots.find(q => !q.blocked));
    if (dock && !bay) {
      const note = 'The current design has no available dock for a section.';
      const svg = studySVG(900, 225, note);
      studyMark(svg, 'text', { x: 40, y: 115, 'font-size': 23, fill: STUDY_INK }, note);
      return diagram(svg, note);
    }
    const mesh = atrium ? siteWorkspace.composeDesign(assembly, model, {
      includeTerrain: true, includeCanalBanks: true, canalGraffiti: false }) : frame || assembled
      ? drawFittedFirehall(assembly, selected, selected.sitePlan, { local: true }) : assembly,
      az = dock ? bay.angle + 0.95 : selected.lobby.angle + Math.PI / 2,
      el = dock || frame || assembled ? 0.48 : 0, basis = orbitBasis({ az, el }),
      sectionNormal = dock ? [-Math.sin(bay.angle), 0, Math.cos(bay.angle)] : basis.back,
      along = dock ? [Math.cos(bay.angle), 0, Math.sin(bay.angle)] : basis.right,
      storey = dock ? buildStorey(selected, bay.f).base : 0,
      clip = frame || assembled ? [] : [{ normal: sectionNormal, offset: 0.45, retainDocks: infrastructure }],
      extent = Math.max(selected.R + (dock ? 0 : MODULE.depth + 5), ...(frame || assembled
        ? studyFloor(selected, 0, 'program').filter(shape => shape.siteAnnex)
          .flatMap(shape => shape.points.map(point => Math.hypot(...point) + 3)) : [])),
      side = (station, y) => [along[0] * station, y, along[2] * station];
    if (dock) clip.push({ normal: along, offset: extent - 4, flip: true },
      { normal: along, offset: extent + MODULE.depth + 1 }, { normal: [0, 1, 0], offset: storey - (infrastructure ? 1.5 : 0.9), flip: true },
      { normal: [0, 1, 0], offset: storey + MODULE.height + 0.48 },
      { normal: sectionNormal, offset: -MODULE.width / 2 - (infrastructure ? 0.85 : 0.34), flip: true });
    if (infrastructure) clip.push({ normal: sectionNormal, offset: MODULE.width / 2 + 0.85 });
    const ridge = selected.feature.ride.roofPitch?.canopyRidgeY ?? modelFloorPitch(selected) * selected.layers.length + 5,
      focus = atrium ? [side(-extent, -6), side(extent, ridge + 3)] : frame || assembled
        ? [side(-extent, -selected.R * 0.36), side(extent, selected.roofPlan.y + selected.R * 0.36)] : undefined,
      geometry = drawingGeometry(mesh, selected, { include: ({ layer }) =>
        !/^Reference|^Crane_(?!Dock_Guides_)|^Site_(Canal_Graffiti|District_Path_Grain)/.test(layer) &&
        (!layer.startsWith('Crane_Dock_Guides_') || infrastructure) }),
      title = frame ? 'Permanent ring, columns and dock supports' : assembled ? 'Ring, enclosure and removable modules'
        : dock ? 'Section through a fitted dock and its permanent supports' : 'Section through the opposed lobby entries and greenhouse',
      rect = { x: 0, y: 0, width: 1080, height: atrium ? 420 : 480 },
      figure = studySVG(rect.width, rect.height, title);
    const keys = atrium ? [
      ['Lobby approach', side(-selected.R + 3, 1.4)], ['Glazed atrium canopy', side(-selected.r * 0.56, ridge - 3.3)],
      ['Swing mast', [0, ridge * 0.57, 0]], ['Opposite lobby', side(selected.R - 3, 1.4)]
    ] : dock ? [
      ['Permanent ring', side(extent - 2.6, storey - 0.12)],
      ['Dock threshold', side(dockFootRadius(selected)-0.26,storey+DOCK_ENTRY.finish)],
      [bay.p === EMPTY && bay.use === 'empty' ? 'Vacant dock' : 'Removable bay', side(extent + MODULE.depth * 0.60, storey + 1.15)]
    ] : [];
    if (infrastructure) {
      const farSide = (point, offset) => point.map((value,i) => value-sectionNormal[i]*offset);
      const railEnd = side(dockFootRadius(selected)+MODULE.depth-0.2,storey-MODULE_CASSETTE_DEPTH-0.18);
      keys.push(['Receiving rails',farSide(railEnd,1.74)]);
      if (dockStructure === 'cable-stayed') {
        const stay = dockStayConnection(selected,buildStorey(selected,bay.f,slabThickness));
        const tag = side(selected.R+stay.pinReach+stay.run*0.26,storey+stay.upper-stay.rise*0.26);
        keys.push(['Cable stay and ring anchor',farSide(tag,stay.cableOffset)]);
      }
    }
    phase3Projection('', title, '', geometry, openDrawingWorkspace.renderPens, {
      az, el, planes: clip, color: true, rect, focus, keys, page: figure, exactFit:infrastructure });
    return diagram(figure, title + '.');
  }

  function draw(kind) {
    if (kind === 'site-plan' || kind === 'gantry-plan' || kind === 'walk-plan' || (kind === 'site' && !site.hasTerrain)) {
      const transfer = kind === 'gantry-plan', walk = kind === 'walk-plan', note = transfer
        ? site.plan?.moduleBerth
          ? 'Fitted module berth' + (site.plan.gantryBoarding ? ' and public boarding.' : '. No public platform fits this layout.')
          : site.hasTerrain ? 'Registered gantry alignment. No module berth is fitted in this placement.'
            : 'Registered gantry alignment. Load terrain to fit the berth and boarding station.'
        : walk ? site.plan?.publicCutThrough ? 'The fitted district route crosses the atrium between the marked lobbies.'
          : 'The plan shows the district paths and the current building approaches.'
          : 'Registered site plan with the Bow River, circulation and current ring placement.';
      return diagram(phase3SitePlan(selected, site, transfer ? 'transfer' : walk ? 'walk' : 'presentation'), note,
        site.hasTerrain ? 'live' : 'plan');
    }
    if (kind === 'programme-area')
      return diagram(programmeAreaFigure(selected), 'Allocated core and module areas with the original studio targets marked.');
    if (kind === 'programme-axo' || kind === 'circulation-axo' || kind === 'circulation-plan') {
      const programme = kind === 'programme-axo', exploded = kind !== 'circulation-plan',
        crossing = !exploded && selected.sitePlan?.publicCutThrough,
        entries = programme ? PROGRAMME_LEGEND : [...circulationStudyLegend(selected),
          ...(!exploded && selected.sitePlan ? [['Canal below floor', '#c0dce2']] : []),
          ...(crossing ? [['Fitted way through', '#855b2e']] : [])],
        svg = studySVG(780, 516 + Math.ceil(entries.length / 3) * 22, programme ? 'Programme allocation' : 'Circulation and public access'),
        drawing = studyModelFigure(selected, programme ? 'program' : 'circulation', exploded ? { exploded } : { floor: 0 });
      drawing.setAttribute('width', '780');
      drawing.setAttribute('height', '510');
      svg.append(drawing);
      studyFigureKey(svg, entries);
      return diagram(svg, programme ? 'Colour identifies each use. Inner plates are fixed and radial modules can change.'
        : exploded ? 'Follow each plum flight from the bridge on one floor to its landing on the floor below.'
        : 'Paths and landings at the current ground floor.');
    }
    if (kind === 'firehall-plan') {
      const svg = studySVG(780, 590, 'Ground floor programme and canal');
      const plan = studyModelFigure(selected, 'program', { floor: 0 });
      plan.setAttribute('width', '780');
      plan.setAttribute('height', '510');
      svg.append(plan);
      studyFigureKey(svg, [...PROGRAMME_LEGEND, ...(selected.sitePlan ? [['Canal water', '#c0dce2']] : [])]);
      return diagram(svg, selected.sitePlan?.boatBay ? 'The fitted canal wing uses the Marine firehall colour.'
        : 'Ground floor. This placement has no fitted Firehall canal wing.');
    }
    if (['atrium-section', 'dock-section', 'structure-axo', 'assembly-axo', 'module-frame'].includes(kind)) return drawingSection(kind);
    if (!site.hasTerrain) return reference(kind);

    const station = site.plan.gantryBoarding, boarding = kind === 'boarding' && station,
      seasonal = kind === 'summer' || kind === 'winter',
      winter = seasonal ? kind === 'winter' : conditions.winter,
      mode = boarding ? 'boarding' : winter ? 'winter' : 'summer';
    let mesh = meshes.get(mode);
    if (!mesh) {
      const layers = { ...Object.fromEntries(Object.keys(BUILD_LAYERS).map(field => [field, true])),
        dockStructure, slabThickness: selected.slabThickness, moduleInteriors: false },
        craneSettings = { ...state, craneStage: boarding ? 'caterpillar' : 'parked',
          craneBearing: boarding ? station.localAngle * 180 / Math.PI : state.craneBearing },
        assembly = buildAssemblyMesh(selected, layers, 0, { assignments, view: { seed: model.seed }, craneSettings });
      ({ mesh } = siteWorkspace.composeSeasonalScene(assembly, model, assignments,
        { forRender: true, staticScene: true, winter }));
      // Keep one full parcel mesh so summer and winter views replace the preceding scene.
      meshes.clear();
      meshes.set(mode, mesh);
    }
    const metric = kind === 'urban', width = metric ? 1668 : 1440, height = metric ? 1056 : 900,
      viewport = { clientWidth: width, clientHeight: height, getBoundingClientRect: () => ({ width, height }),
        parentElement: { querySelectorAll: () => [] } },
      camera = { az: boarding ? station.angle + 0.72 : 2.16,
        el: metric ? 0.62 : 0.55, zoom: 1, pan: 0, panX: 0 },
      canvas = document.createElement('canvas'), renderer = createSoftwareRenderer(canvas);
    siteWorkspace.fitParcel(mesh, model, camera, viewport, { features: site.fitted }, seasonal);
    if (boarding) {
      const [x, z] = station.at(0, station.platformOutside);
      mesh.orbitPivot = [x, station.deck - 1.5, z];
      camera.panX = camera.pan = 0;
      camera.zoom = 34 / baseViewHalf(mesh, camera, width / height);
    } else if (metric) {
      // The image is placed at 1.5 px per printed millimetre. At 1:1000 this is also 1.5 px per model metre.
      camera.zoom = height / (3 * baseViewHalf(mesh, camera, width / height));
    }
    const scene = { ...mesh, siteLighting: seasonal ? siteDaylight(winter ? '2026-01-15' : '2026-07-15', 765) : conditions.light };
    paintSoftware(scene, renderer, camera, viewport, 1);
    const url = canvas.toDataURL('image/webp', 0.89), note = boarding
      ? liveNote + ' · Fitted boarding platform and passenger cars.'
      : kind === 'boarding' ? liveNote + ' · This placement has no fitted gantry boarding platform.'
        : liveNote + ' · ' + (seasonal ? (winter ? 'Winter comparison.' : 'Summer comparison.') : 'Terrain and placed site objects.');
    // The boarding scene has a special crane pose and pivot. Discard it after capture.
    if (boarding) meshes.clear();
    const alt = boarding ? 'The fitted gantry boarding platform and passenger cars in the active project.'
      : 'The active Poly Nation building and its surroundings in Parcel 4.';
    return { url, source: 'live', note, alt };
  }
  cachedProjectImages = { model, key, get, releaseScene: () => meshes.clear() };
  return cachedProjectImages;
}

// Read only figures marked as current. Historic evidence stays associated with the design stage it documents.
function updateProjectFigures(container, images, livePresentation = false) {
  try {
    for (const img of container.querySelectorAll('img[data-project-image]')) {
      if (livePresentation && ['site','boarding','summer','winter'].includes(img.dataset.projectImage)) continue;
      const { url, source, note, alt } = images.get(img.dataset.projectImage);
      if (!url) continue;
      img.src = url;
      img.dataset.projectSource = source;
      const credit = img.closest('figure')?.querySelector('.dr-project-image-source');
      if (credit) credit.textContent = note;
      if (alt) img.alt = alt;
      if (source === 'plan') img.alt = img.dataset.projectImage === 'gantry-plan'
        ? 'Registered plan showing the current gantry location.' : 'Registered Parcel 4 plan showing the building placement and routes.';
    }
  } finally {
    // Keep the finished slide images. Their building and district meshes are only needed during capture.
    images.releaseScene();
  }
}
