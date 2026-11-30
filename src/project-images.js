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

function projectImageSet(model, assignments, site = siteWorkspace.phase3Plan(model)) {
  const conditions = siteWorkspace.renderConditions(), dockStructure = buildViewLayers().dockStructure,
    key = JSON.stringify([siteWorkspace.revision, siteWorkspace.renderRevision, conditions.date, conditions.clock,
      conditions.winter, dockStructure, assignments]);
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

  function draw(kind) {
    if (!site.hasTerrain) {
      if (kind !== 'site') return reference(kind);
      const plan = phase3SitePlan(selected, site);
      plan.setAttribute('xmlns', plan.namespaceURI);
      const data = new XMLSerializer().serializeToString(plan);
      return { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data), source: 'plan',
        note: liveNote + ' · Registered site plan. Load terrain for the placed 3D view.' };
    }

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
  cachedProjectImages = { model, key, get };
  return cachedProjectImages;
}

// Read only figures marked as current. Original sketches, redlines and earlier alternatives stay as authored.
function updateProjectFigures(container, images) {
  for (const img of container.querySelectorAll('img[data-project-image]')) {
    const { url, source, note, alt } = images.get(img.dataset.projectImage);
    if (!url) continue;
    img.src = url;
    img.dataset.projectSource = source;
    const credit = img.closest('figure')?.querySelector('.dr-project-image-source');
    if (credit) credit.textContent = note;
    if (alt) img.alt = alt;
    if (source === 'plan') img.alt = 'Registered Parcel 4 plan showing the active building placement and site routes.';
  }
}
