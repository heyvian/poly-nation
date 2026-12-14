'use strict';

// Drawing settings and clipping belong to this sheet, independently of the 3D workspaces.
const openDrawingWorkspace = (() => {
  const panel = $('drawingsPhase'),
    sheet = $('drawingSheet'),
    paperFrame = $('drawingPaperFrame'),
    status = $('drawingStatus'),
    exportButton = $('exportDrawing'),
    printButton = $('printDrawing'),
    orbitButton = $('orbitDrawing'), orbitCanvas = $('drawingOrbitCanvas'), orbitCancel = $('cancelDrawingOrbit'),
    posesTab = $('drawingPosesTab'), poseCanvas = $('drawingPoseCanvas'), finishPoses = $('finishDrawingPoses'),
    generatePhase3Button = $('generatePhase3Packet'),
    moduleExport = $('exportModuleDrawing'),
    inspectorToggle = $('drawingInspectorToggle'),
    inspectorTabs = $('drawingInspectorTabs'),
    tabs = [...inspectorTabs.querySelectorAll('[role="tab"]')],
    subgradeField = $('drawingSubgradeField'), subgradeHeight = $('drawingSubgradeHeight'), subgradeValue = $('drawingSubgradeValue'),
    storageKey = 'poly-nation-drawings-v1',
    preparationKey = 'poly-nation-drawing-preparation',
    recoveryKey = 'poly-nation-drawing-recovery-attempted',
    svgNS = 'http://www.w3.org/2000/svg',
    layerNS = 'http://www.inkscape.org/namespaces/inkscape',
    clip = document.createElementNS(svgNS, 'clipPath'),
    clipRect = document.createElementNS(svgNS, 'rect'),
    drawingArea = document.createElementNS(svgNS, 'g'),
    planeOverlay = document.createElementNS(svgNS, 'g'),
    content = document.createElementNS(svgNS, 'g'),
    floorTiles = document.createElementNS(svgNS, 'g'),
    paperLayer = document.createElementNS(svgNS, 'g'),
    sheetArtwork = document.createElementNS(svgNS, 'g'),
    footer = document.createElementNS(svgNS, 'g'),
    footerRule = document.createElementNS(svgNS, 'line'),
    footerTitle = document.createElementNS(svgNS, 'text'),
    footerScale = document.createElementNS(svgNS, 'g'),
    pageStyle = document.createElement('style'),
    paperSizes = {
      letter: ['Letter', 8.5, 11], legal: ['Legal', 8.5, 14], tabloid: ['Tabloid', 11, 17],
      'arch-a': ['ARCH A', 9, 12], 'arch-b': ['ARCH B', 12, 18], 'arch-c': ['ARCH C', 18, 24],
      'arch-d': ['ARCH D', 24, 36], 'arch-e': ['ARCH E', 36, 48], 'arch-e1': ['ARCH E1', 30, 42],
      a5: ['A5', 148, 210, 'mm'], a4: ['A4', 210, 297, 'mm'], a3: ['A3', 297, 420, 'mm'],
      a2: ['A2', 420, 594, 'mm'], a1: ['A1', 594, 841, 'mm'], a0: ['A0', 841, 1189, 'mm']
    },
    compassPoints = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    compassNames = [
      'north',
      'northeast',
      'east',
      'southeast',
      'south',
      'southwest',
      'west',
      'northwest'
    ],
    viewNames = ['axo', 'plan', 'elevation', 'aligned'],
    siteScales = [50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 5000],
    selectableScales = [...new Set([10,20,...DRAWING_SCALES,...siteScales])].sort((a,b)=>a-b);
  const centeredPlacement = () => ({ x: 0, y: 0, ground: false, modelUnits: true });
  const moduleFloorMargin = Math.round(10*DRAWING_PIXELS_PER_INCH/25.4),
    moduleFloorTop = moduleFloorMargin+56,
    moduleFloorGap = 12;
  const documentDefaultPaper = { programme:'tabloid', circulation:'letter', structure:'letter',
    cranes:'tabloid','site-sections':'tabloid','site-subgrade':'tabloid',phase3:'a0' };
  const ridePoseFields = {
    tower: ['drawingSwingHeight',100,'%'], ocean: ['drawingOceanAngle',0,'°'],
    coaster: ['drawingCoasterPosition',0,'%'], wheel: ['drawingWheelAngle',0,'°']
  };
  const drawingRidePoses = saved => Object.fromEntries(Object.entries(ridePoseFields).map(([ride,[id,fallback]]) => [
    ride, Number.isFinite(saved?.[ride]) ? clamp(Math.round(saved[ride]),Number($(id).min),Number($(id).max)) : fallback
  ]));
  const drawingLineStyles = saved => Object.fromEntries(['site','building'].map(group => {
    const style = saved?.[group];
    return [group, { weight:Number.isFinite(style?.weight) ? clamp(Math.round(style.weight),0,200) : 100,
      override:style?.override === true, color:paintHex(style?.color) || '#263c35' }];
  }));
  const floorSetPlacement = () => settings.placement.planCenter || settings.placement.mastCenter
    ? { ...settings.placement, ground:false,
        planCenter:settings.placement.mastCenter ? {x:0,y:0} : settings.placement.planCenter }
    : centeredPlacement();
  const siteDrawingDocument = () => ['site-sections', 'site-subgrade'].includes(settings.document);
  footer.setAttribute('fill', '#243c30');
  footer.setAttribute('font-family', 'system-ui, sans-serif');
  footer.setAttribute('font-size', '11');
  footerRule.setAttribute('stroke', '#8ba095');
  footer.append(footerRule, footerTitle, footerScale);
  clip.id = 'drawingSheetClip';
  clip.append(clipRect);
  drawingArea.setAttribute('clip-path', 'url(#drawingSheetClip)');
  planeOverlay.id = 'drawingPlaneOverlay';
  planeOverlay.setAttribute('clip-path', 'url(#drawingSheetClip)');
  planeOverlay.setAttribute('hidden', '');
  markSvgLayer(paperLayer, 'Paper');
  markSvgLayer(content, 'Artwork');
  markSvgLayer(floorTiles, 'Floor plans');
  markSvgLayer(footer, 'Title and scale');
  content.append(sheetArtwork, floorTiles);
  drawingArea.append(content);
  sheet.append(clip, paperLayer, drawingArea, planeOverlay, footer);
  document.head.append(pageStyle);
  for (const scale of selectableScales)
    $('drawingScale').add(new Option(`1:${scale}`, String(scale)));
  const paperGroups = Object.fromEntries(['Office', 'Architectural', 'ISO A series'].map(label => {
    const group = document.createElement('optgroup');
    group.label = label;
    $('drawingPaper').append(group);
    return [label, group];
  }));
  for (const [key, [label, short, long, unit = 'in']] of Object.entries(paperSizes)) {
    const group = key.startsWith('arch-') ? 'Architectural' : unit === 'mm' ? 'ISO A series' : 'Office';
    paperGroups[group].append(new Option(`${label} · ${short} × ${long} ${unit}`, key));
  }
  $('drawingPaper').add(new Option('Custom', 'custom'));
  $('drawingTilePaper').replaceChildren(...Object.values(paperGroups).map(group => group.cloneNode(true)));

  function showInspectorTab(tab) {
    if (tab.hidden) return;
    if (tab.getAttribute('aria-selected') === 'true') return;
    for (const button of tabs) {
      const selected = button === tab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      $(button.getAttribute('aria-controls')).hidden = !selected;
    }
    $('drawingInspector').querySelector('.drawing-inspector-scroll').scrollTop = 0;
    if (tab === posesTab) {
      if (endPlaneEditor()) queueDrawing();
      else {
        if (placing) stopPlacing();
        startDrawingPoses();
      }
    } else if (closeDrawingPoses()) queueDrawing();
  }
  for (const tab of tabs) tab.onclick = () => showInspectorTab(tab);
  function toggleMobileInspector(open) {
    panel.classList.toggle('drawing-inspector-open', open);
    inspectorToggle.setAttribute('aria-expanded', String(open));
  }
  inspectorToggle.onclick = () => toggleMobileInspector(!panel.classList.contains('drawing-inspector-open'));
  function openInspectorTab(tab) {
    toggleMobileInspector(true);
    showInspectorTab(tab);
    tab.focus({ preventScroll: true });
  }
  $('openDrawingSections').onclick = () => openInspectorTab($('drawingCutsTab'));
  for (const id of ['openDrawingSheetSettings', 'openDrawingDocumentSheetSettings'])
    $(id).onclick = () => openInspectorTab($('drawingSheetTab'));
  inspectorTabs.onkeydown = (event) => {
    const visible = tabs.filter(tab => !tab.hidden), index = visible.indexOf(event.target);
    if (index < 0) return;
    const target = {
      ArrowLeft: (index + visible.length - 1) % visible.length,
      ArrowRight: (index + 1) % visible.length,
      Home: 0, End: visible.length - 1
    }[event.key];
    if (!Number.isInteger(target)) return;
    event.preventDefault();
    showInspectorTab(visible[target]);
    visible[target].focus();
  };

  const interiorPochePrograms = { modules: [...P, VACANCY.find(program => program.id === 'retail')], core: P };
  const interiorPocheModes = { off: 'Off', all: 'One style for all programs', program: 'By program' };
  const interiorPochePatterns = { solid: 'Solid fill', hatch: 'Diagonal lines', cross: 'Crosshatch',
    stipple: 'Stipple', none: 'None' };

  function readInteriorPoche(saved) {
    function readStyle(style, fill, opacity) {
      return {
        pattern: Object.hasOwn(interiorPochePatterns, style?.pattern) ? style.pattern : 'solid',
        fill: paintHex(style?.fill) || fill,
        fillOpacity: Number.isFinite(style?.fillOpacity) ? drawingOpacity(style.fillOpacity) : opacity,
        color: paintHex(style?.color) || '#000000',
        lineOpacity: drawingOpacity(style?.lineOpacity),
        width: Number.isFinite(style?.width) ? clamp(style.width, 0, 2) : 0.13
      };
    }
    return Object.fromEntries(['modules', 'core'].map(key => {
      const group = saved?.[key];
      return [key, {
        mode: Object.hasOwn(interiorPocheModes, group?.mode) ? group.mode : 'off',
        style: readStyle(group?.style, '#c9c1b5', 40),
        programs: Object.fromEntries(interiorPochePrograms[key].map(({ id, color }) =>
          [id, readStyle(group?.programs?.[id], color, 30)]))
      }];
    }));
  }

  const defaultDrawingStyles = () => ({
    lobbyRender: 'colour',
    lobbyContext: true,
    perspectiveFade: 55,
    cutFill: true,
    mastHatch: true,
    mastFill: 'service-dash',
    groundFill: '',
    waterFill: 'none',
    hatchStyle: drawingHatchSettings(),
    groundCutLine: { width: null, color: '#000000', opacity: 100 },
    cutPoche: { color: '#000000', opacity: 100 },
    interiorPoche: readInteriorPoche(),
    siteContextStrength: 100,
    glazing: false,
    mode: 'linework',
    materialIntensity: 100,
    lineStyles: drawingLineStyles(),
    buildingLineOpacity: 100,
    buildingFillOpacity: 100,
    drawingDetails: drawingDetailSettings(),
    weightScale: 100,
    pens: drawingPens()
  });
  const defaultSettings = () => ({
    ...defaultDrawingStyles(),
    view: 'axo',
    detail: '',
    document: '',
    lobbyDirection: 'centre',
    lobbyAzimuth: 5,
    lobbyViews: 'both',
    azimuth: 5,
    elevation: 225,
    sectionProjection: 'orthographic',
    sectionLens: 35,
    planeGumball: false,
    source: 'massing',
    craneRunway: 'design',
    craneBearing: null,
    ridePoses: drawingRidePoses(),
    craneSetSupport: 'all',
    siteTerrain: null,
    siteExtent: 'building',
    subgradeOffset: null,
    planSheet: 'single',
    modulePlans: false,
    modulePlanLayout: 'single',
    modulePlanFloor: 0,
    modulePlanBay: null,
    modulePlanScale: 'auto',
    selected: null,
    planes: [],
    paper: 'letter',
    orientation: 'landscape',
    customPaper: null,
    tilePrint: readTilePrint(),
    documentFormats: {},
    savedViews: [],
    savedViewName: '',
    scale: 'auto',
    placement: centeredPlacement()
  });
  let settings = defaultSettings(),
    sourceModel = null,
    sourceAssignments = {},
    lobbyPages = [],
    modulePage = null,
    moduleFloorSet = null,
    sitePages = [],
    cranePages = [],
    phase3Pages = [],
    phase3Photos = {},
    printTitle = null,
    drawingRevision = 0,
    nativeDrawing = null,
    materialSignature = '',
    geometry = null,
    renderedGeometryMode = null,
    rendered = null,
    timer = 0,
    finishDrawing,
    printPreparation = null,
    placing = false,
    planeEditor = null,
    drag = null,
    planeDrag = null,
    orbitSession = null,
    poseSession = null,
    drawingPoseSource = null,
    previewZoom = 1,
    interrupted = false,
    retryAttempted = false,
    hasLocalSheet = false;
  try {
    interrupted = sessionStorage.getItem(preparationKey) !== null;
    retryAttempted = sessionStorage.getItem(recoveryKey) !== null;
  } catch {
    // A blocked session store still allows drawings to render.
  }

  function trackPreparation(revision) {
    const token = String(revision);
    try {
      sessionStorage.setItem(preparationKey, token);
    } catch {
      // The reload check is optional.
    }
    return () => {
      try {
        if (sessionStorage.getItem(preparationKey) === token) {
          sessionStorage.removeItem(preparationKey);
          sessionStorage.removeItem(recoveryKey);
          retryAttempted = false;
        }
      } catch {
        // The reload check is optional.
      }
    };
  }
  function readDrawingSettings(saved) {
    if (Array.isArray(saved?.planes)) {
      const previousElevation = ['front', 'side'].includes(saved.view),
        documentName = saved.document === 'program-diagrams' ? 'programme' : saved.document;
      settings = {
        ...defaultSettings(),
        view: previousElevation ? 'elevation' : viewNames.includes(saved.view) ? saved.view : 'axo',
        detail: Object.hasOwn(CONNECTION_DETAIL_TITLES, saved.detail) ? saved.detail : '',
        document: DRAWING_DOCUMENTS.includes(documentName) ? documentName : '',
        lobbyDirection: saved.lobbyDirection === 'compass' ? 'compass' : 'centre',
        lobbyAzimuth:
          Number.isInteger(saved.lobbyAzimuth) && compassPoints[saved.lobbyAzimuth] ? saved.lobbyAzimuth : 5,
        lobbyRender: ['colour', 'hybrid', 'linework'].includes(saved.lobbyRender) ? saved.lobbyRender : 'colour',
        lobbyViews: ['axo', 'plan'].includes(saved.lobbyViews) ? saved.lobbyViews : 'both',
        lobbyContext: saved.lobbyContext !== false,
        elevation: Number.isFinite(saved.elevation)
          ? mod(saved.elevation, 360)
          : saved.view === 'side'
            ? 315
            : 225,
        orbitCamera: Number.isFinite(saved.orbitCamera?.az) && Number.isFinite(saved.orbitCamera?.el)
          ? { az:mod(saved.orbitCamera.az,TAU), el:clamp(saved.orbitCamera.el,-Math.PI/2,Math.PI/2) } : null,
        source: saved.source === 'build' ? 'build' : 'massing',
        craneRunway: Object.hasOwn(CRANE_RUNWAYS, saved.craneRunway) ? saved.craneRunway : 'design',
        craneBearing: Number.isFinite(saved.craneBearing) ? clamp(Math.round(saved.craneBearing), 0, 359) : null,
        ridePoses: drawingRidePoses(saved.ridePoses),
        craneSetSupport: Object.hasOwn(CRANE_RUNWAYS, saved.craneSetSupport) ? saved.craneSetSupport : 'all',
        sectionProjection: saved.sectionProjection === 'perspective' ? 'perspective' : 'orthographic',
        sectionLens: clamp(Number(saved.sectionLens) || 35, 8, 200),
        perspectiveFade: Number.isFinite(saved.perspectiveFade) ? clamp(saved.perspectiveFade, 0, 100) : 55,
        cutFill: saved.cutFill !== false,
        planeGumball: saved.planeGumball === true,
        mastHatch: saved.mastHatch !== false,
        mastFill: Object.hasOwn(DRAWING_HATCHES.mast.styles, saved.mastFill) ? saved.mastFill : 'service-dash',
        groundFill: saved.groundFill === 'earth' ? 'solid' :
          Object.hasOwn(DRAWING_HATCHES.ground.styles, saved.groundFill) ? saved.groundFill : '',
        waterFill: Object.hasOwn(DRAWING_HATCHES.water.styles, saved.waterFill) ? saved.waterFill : 'none',
        hatchStyle: drawingHatchSettings(saved.hatchStyle),
        groundCutLine: {
          width: Number.isFinite(saved.groundCutLine?.width) ? clamp(saved.groundCutLine.width, 0, 2) : null,
          color: paintHex(saved.groundCutLine?.color) || '#000000',
          opacity: drawingOpacity(saved.groundCutLine?.opacity)
        },
        cutPoche: { color: paintHex(saved.cutPoche?.color) || '#000000', opacity: drawingOpacity(saved.cutPoche?.opacity) },
        interiorPoche: readInteriorPoche(saved.interiorPoche),
        siteTerrain: typeof saved.siteTerrain === 'boolean' ? saved.siteTerrain : saved.showSite === true ? true : null,
        siteExtent: ['parcel','district'].includes(saved.siteExtent) ? saved.siteExtent : 'building',
        siteContextStrength: drawingOpacity(saved.siteContextStrength),
        subgradeOffset: Number.isFinite(saved.subgradeOffset) ? saved.subgradeOffset : null,
        planSheet: saved.planSheet === 'floors' ? 'floors' : 'single',
        modulePlans: saved.modulePlans === true,
        modulePlanLayout: saved.modulePlanLayout === 'floor' ? 'floor' : 'single',
        modulePlanFloor: Number.isInteger(saved.modulePlanFloor) ? saved.modulePlanFloor : 0,
        modulePlanBay: Number.isInteger(saved.modulePlanBay) ? saved.modulePlanBay : null,
        modulePlanScale: selectableScales.includes(Number(saved.modulePlanScale)) ? String(saved.modulePlanScale) : 'auto',
        azimuth:
          Number.isInteger(saved.azimuth) && compassPoints[saved.azimuth] ? saved.azimuth : 5,
        ...readPaperFormat(saved),
        tilePrint: readTilePrint(saved.tilePrint),
        documentFormats: Object.fromEntries(DRAWING_DOCUMENTS.flatMap(name => {
          const format = saved.documentFormats?.[name];
          return format && (Object.hasOwn(paperSizes, format.paper) || format.paper === 'custom')
            ? [[name, readPaperFormat(format)]] : [];
        })),
        savedViews: Array.isArray(saved.savedViews) ? saved.savedViews.filter(view =>
          typeof view?.name === 'string' && view.name.trim() && Array.isArray(view.view?.planes)) : [],
        savedViewName: typeof saved.savedViewName === 'string' ? saved.savedViewName : '',
        scale: Number.isInteger(Number(saved.scale)) && Number(saved.scale) >= 10 && Number(saved.scale) <= 5000
          ? String(saved.scale) : 'auto',
        mode: ['linework', 'program', 'material', 'combined'].includes(saved.mode)
          ? saved.mode
          : 'linework',
        materialIntensity: Number.isFinite(saved.materialIntensity) ? clamp(Math.round(saved.materialIntensity), 0, 100) : 100,
        buildingLineOpacity: drawingOpacity(saved.buildingLineOpacity),
        lineStyles: drawingLineStyles(saved.lineStyles),
        buildingFillOpacity: drawingOpacity(saved.buildingFillOpacity),
        drawingDetails: drawingDetailSettings(saved.drawingDetails),
        weightScale: Number.isFinite(saved.weightScale) ? clamp(saved.weightScale, 25, 200) : 100,
        placement: {
          x: Number.isFinite(saved.placement?.x) ? saved.placement.x : 0,
          y: Number.isFinite(saved.placement?.y) ? saved.placement.y : 0,
          ground: saved.placement?.ground === true,
          ...(saved.placement?.mastCenter === true && {mastCenter:true}),
          modelUnits: saved.placement?.modelUnits === true,
          ...(Array.isArray(saved.placement?.frameCenter) && saved.placement.frameCenter.length === 4 &&
            saved.placement.frameCenter.every(Number.isFinite) && { frameCenter:saved.placement.frameCenter.slice() }),
          ...(Array.isArray(saved.placement?.modelAnchor) && saved.placement.modelAnchor.length === 3 && saved.placement.modelAnchor.every(Number.isFinite) &&
            { modelAnchor:saved.placement.modelAnchor.slice() }),
          ...(Number.isFinite(saved.placement?.planCenter?.x) && Number.isFinite(saved.placement?.planCenter?.y) &&
            {planCenter:{x:saved.placement.planCenter.x,y:saved.placement.planCenter.y}})
        },
        glazing: saved.glazing === true,
        pens: drawingPens(saved.pens),
        selected: saved.selected,
        planes: saved.planes.filter(
          (plane) =>
            plane &&
            Number.isFinite(plane.id) &&
            Number.isFinite(plane.offset) &&
            Number.isFinite(plane.angle) &&
            ['horizontal', 'vertical'].includes(plane.axis)
        )
      };
    }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    hasLocalSheet = Array.isArray(saved?.planes);
    readDrawingSettings(saved);
  } catch {
    // Drawing controls remain available when the browser blocks local storage.
  }

  const currentPlane = () => settings.planes.find((plane) => plane.id === settings.selected);
  const modelPenDrawing = () => ['', 'module-plans', 'lobbies'].includes(settings.document);
  function readPaperFormat(saved) {
    const custom = saved.customPaper, unit = custom?.unit === 'in' ? 'in' : 'mm',
      valid = [custom?.width, custom?.height].every(size => Number.isFinite(size) && size >= 50.8 && size <= 5080);
    return {
      paper: saved.paper === 'custom' && valid ? 'custom' : Object.hasOwn(paperSizes, saved.paper) ? saved.paper : 'letter',
      orientation: saved.orientation === 'portrait' ? 'portrait' : 'landscape',
      customPaper: valid ? { width: custom.width, height: custom.height, unit } : null
    };
  }
  function selectedFormat() {
    const { document, paper, orientation, customPaper, documentFormats, modulePlanLayout } = settings,
      preset = document === 'module-plans' && modulePlanLayout === 'floor' ? 'tabloid' : documentDefaultPaper[document];
    return documentFormats[document] ?? (preset ? { paper: preset, orientation: 'landscape' } : { paper, orientation, customPaper });
  }
  function paperDimensions({ paper, orientation, customPaper } = selectedFormat()) {
    if (paper === 'custom') return { width: customPaper.width / 25.4, height: customPaper.height / 25.4 };
    const [, short, long, unit] = paperSizes[paper], units = unit === 'mm' ? 25.4 : 1;
    return orientation === 'portrait'
      ? { width: short / units, height: long / units }
      : { width: long / units, height: short / units };
  }
  const paperUnitFactor = unit => unit === 'in' ? 25.4 : 1;
  function syncCustomPaperFields({ width, height, unit }) {
    const factor = paperUnitFactor(unit);
    $('drawingPaperUnits').value = unit;
    for (const [id, size] of [['drawingCustomPaperWidth', width], ['drawingCustomPaperHeight', height]]) {
      const field = $(id);
      field.min = 50.8 / factor;
      field.max = 5080 / factor;
      field.value = Number((size / factor).toFixed(5));
    }
  }
  function readTilePrint(saved) {
    return {
      enabled: saved?.enabled === true,
      paper: Object.hasOwn(paperSizes, saved?.paper) ? saved.paper : 'tabloid',
      orientation: ['portrait', 'landscape'].includes(saved?.orientation) ? saved.orientation : 'auto',
      overlap: Number.isFinite(saved?.overlap) ? clamp(saved.overlap, 0, 25) : 10,
      margin: Number.isFinite(saved?.margin) ? clamp(saved.margin, 3, 20) : 6,
      guides: ['lines', 'none'].includes(saved?.guides) ? saved.guides : 'edges'
    };
  }
  function tileSpans(length, available, overlap) {
    const count = Math.max(1, Math.ceil((length - overlap) / (available - overlap) - 1e-9)),
      span = (length + (count - 1) * overlap) / count;
    return Array.from({ length: count }, (_, index) => {
      const from = index * (span - overlap);
      return { from, span, low: index === 0 ? 0 : overlap / 2, high: index === count - 1 ? span : span - overlap / 2 };
    });
  }
  const tileLabelHeight = 5, tileGuideInset = 3;
  function drawingTileLayout(master, options) {
    const { paper, overlap, margin } = options,
      orientations = options.orientation === 'auto' ? ['landscape', 'portrait'] : [options.orientation],
      inset = margin + tileGuideInset;
    return orientations.map(orientation => {
      const format = paperDimensions({ paper, orientation }),
        width = format.width * 25.4, height = format.height * 25.4,
        columns = tileSpans(master.width * 25.4, width - 2 * inset, overlap),
        rows = tileSpans(master.height * 25.4, height - 2 * inset - tileLabelHeight, overlap);
      return { format, orientation, width, height, columns, rows, count: columns.length * rows.length };
    }).sort((a, b) => a.count - b.count || a.rows.length - b.rows.length)[0];
  }
  const tileId = (row, column) => String.fromCharCode(65 + row) + (column + 1);
  function syncTilePrint() {
    const options = settings.tilePrint, master = paperDimensions(),
      { width, height, columns, rows, count, orientation } = drawingTileLayout(master, options),
      map = $('drawingTileMap');
    $('drawingTilePrint').checked = options.enabled;
    $('drawingTileOptions').hidden = !options.enabled;
    $('drawingTilePaper').value = options.paper;
    $('drawingTileOrientation').value = options.orientation;
    $('drawingTileOverlap').value = options.overlap;
    $('drawingTileMargin').value = options.margin;
    $('drawingTileGuides').value = options.guides;
    printButton.textContent = options.enabled ? 'Print tiles / PDF' : 'Print / PDF';
    $('printFloorSet').textContent = options.enabled ? 'Print floor tiles' : 'Print floor set';
    $('printDocument').textContent = options.enabled ? 'Print / save tiled PDF'
      : settings.document === 'phase3' ? 'Print / save Phase 3 PDF' : 'Print / save PDF';
    $('drawingTileHint').textContent = options.guides === 'none'
      ? 'Print at 100%. Use the tile labels and shared image area to align the sheets.'
      : 'Print at 100%. Trim each tile to the guides and join the tiles in the order shown.';
    if (!options.enabled) return;
    const w = master.width * 25.4, h = master.height * 25.4;
    map.setAttribute('viewBox', `0 0 ${w} ${h}`);
    map.style.width = '100%';
    map.style.maxHeight = '140px';
    map.replaceChildren();
    for (const [r, y] of rows.entries()) for (const [c, x] of columns.entries()) {
      const l = x.from + x.low, t = y.from + y.low, a = x.high - x.low, b = y.high - y.low;
      studyMark(map, 'rect', { x: l, y: t, width: a, height: b, fill: (r + c) % 2 ? '#f1f4ed' : '#e5eee4',
        stroke: '#62796d', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' });
      studyMark(map, 'text', { x: l + a / 2, y: t + b / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        'font-size': Math.min(a * 0.24, b * 0.24, w / 15, h / 8, width / 6, height / 6), fill: '#234337' }, tileId(r, c));
    }
    $('drawingTileSummary').textContent = `${columns.length} across × ${rows.length} down · ${count} ${orientation} ${count === 1 ? 'tile' : 'tiles'} per drawing`;
  }
  for (const [id, key] of Object.entries({
    drawingTilePrint: 'enabled', drawingTilePaper: 'paper', drawingTileOrientation: 'orientation',
    drawingTileOverlap: 'overlap', drawingTileMargin: 'margin', drawingTileGuides: 'guides'
  })) $(id).onchange = ({ target }) => {
    const value = target.type === 'checkbox' ? target.checked : target.type === 'number' ? target.valueAsNumber : target.value;
    settings.tilePrint = readTilePrint({ ...settings.tilePrint, [key]: value });
    syncTilePrint();
    saveDrawing();
  };
  const paperViewBox = ({ width, height }) => `0 0 ${width * DRAWING_PIXELS_PER_INCH} ${height * DRAWING_PIXELS_PER_INCH}`;
  const selectedPaperLabel = () => {
    const { paper, orientation, customPaper } = selectedFormat();
    if (paper === 'custom') {
      const { width, height, unit } = customPaper, factor = paperUnitFactor(unit);
      return `Custom · ${Number((width / factor).toFixed(4))} × ${Number((height / factor).toFixed(4))} ${unit}`;
    }
    const [name, short, long, unit = 'in'] = paperSizes[paper],
      [width, height] = orientation === 'portrait' ? [short, long] : [long, short];
    return `${name} · ${width} × ${height} ${unit}`;
  };
  function drawingFileName(parts, denominator, seed = state.seed) {
    return ['poly-nation',seed,...parts,settings.savedViewName,denominator ? '1-'+String(denominator).replace('.','p') : '']
      .filter(part=>part != null && part !== '').join('-').normalize('NFKD').replace(/\p{Mark}/gu,'').toLowerCase()
      .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  }
  function drawingTimestamp() {
    const now = new Date(), pad = value => String(value).padStart(2,'0');
    return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  }
  function downloadDrawingSVG(drawing, filename) {
    downloadBlob(new XMLSerializer().serializeToString(drawing),'image/svg+xml',`${filename}_${drawingTimestamp()}.svg`);
  }
  const fileCoordinate = value => (value < -0.005 ? 'm' : '')+Math.abs(value).toFixed(2).replace('.', 'p');
  function sheetScale(sheets) {
    const scales = new Set(sheets.flatMap(page=>[...page.querySelectorAll('[data-scale-ratio]')]
      .map(label=>label.dataset.scaleRatio)));
    return scales.size === 1 ? [...scales][0] : null;
  }
  function singleDrawingFileName() {
    const lobby = focusedLobbyPlan(), plane = currentPlane(),
      orientation = compassPoints[settings.azimuth], detail = CONNECTION_DETAIL_TITLES[settings.detail];
    let parts;
    if (detail) parts = ['detail',detail];
    else if (settings.view === 'axo') parts = ['axo',settings.orbitCamera ? 'orbit' : orientation];
    else if (settings.view === 'elevation') {
      parts = ['elevation',compassPoints[Math.round(settings.elevation/45)%8],
        settings.elevation%45 ? settings.elevation+'deg' : ''];
    } else if (settings.view === 'aligned' && plane?.axis === 'vertical') {
      const bearing = Math.round(mod(planeAngle(plane)+(plane.flip ? 180 : 0)-90,360))%360;
      parts = [sectionOptics() ? 'section-perspective' : 'section',compassPoints[Math.round(bearing/45)%8],
        bearing+'deg','offset-'+fileCoordinate(plane.offset)];
    } else {
      const point = rendered.planCenter ?? centreOfPlan(rendered);
      parts = [lobby ? 'lobby-plan' : allPlans() ? 'floor-plans' : settings.view === 'aligned' ? 'plan-section' : 'plan'];
      if (lobby) parts.push('level-'+(lobby.f+1),lobby.pair.map(program=>P[program].short).join('-'));
      else if (plane?.axis === 'horizontal' && !allPlans())
        parts.push(plane.floor == null ? 'cut-'+fileCoordinate(plane.offset) : 'level-'+(plane.floor+1));
      if (settings.placement.planCenter && Number.isFinite(point.x) && Number.isFinite(point.y))
        parts.push('x'+fileCoordinate(point.x),'y'+fileCoordinate(point.y));
    }
    if (siteTerrainVisible() && !detail && settings.siteExtent !== 'building')
      parts.push(settings.siteExtent === 'parcel' ? 'parcel-4' : 'west-village');
    if (settings.craneRunway !== 'design' && !detail) parts.push(settings.craneRunway);
    return drawingFileName(parts,rendered.denominator);
  }
  // Preserve a composed study's layout on other stock. The scale bar shrinks
  // with the artwork, and its numerical ratio follows the new print size.
  function fitStudyPaper(svg, source, paper) {
    if (Math.abs(source.width-paper.width) < 1e-6 && Math.abs(source.height-paper.height) < 1e-6) return svg;
    const factor = Math.min(paper.width/source.width,paper.height/source.height),
      [x,y,width,height] = svg.getAttribute('viewBox').split(/\s+/).map(Number),
      w = width*paper.width/(source.width*factor), h = height*paper.height/(source.height*factor),
      left = x+(width-w)/2, top = y+(height-h)/2;
    svg.setAttribute('viewBox',`${left} ${top} ${w} ${h}`);
    svg.setAttribute('width',paper.width+'in');
    svg.setAttribute('height',paper.height+'in');
    svg.prepend(svgElement('rect',{x:left,y:top,width:w,height:h,fill:'#fff'}));
    for (const ratio of svg.querySelectorAll('[data-scale-ratio]')) {
      const adjusted = Number((Number(ratio.dataset.scaleRatio)/factor).toFixed(1));
      ratio.dataset.scaleRatio = adjusted;
      ratio.textContent = `1:${adjusted}`;
    }
    return svg;
  }

  function schematicStudySheets(pages,paper) {
    const source = settings.document === 'programme' ? PROGRAMME_DRAWING_PAPER : {width:11,height:8.5},
      width = source.width*96, measurement = document.createElement('div');
    measurement.className = 'study-sheet-measurement';
    measurement.style.width = width+'px';
    measurement.append(...pages);
    document.body.append(measurement);
    const sheets = pages.map(page => {
      const height = Math.max(source.height*96,Math.ceil(page.getBoundingClientRect().height)+2),
        svg = studySVG(width,height,page.querySelector('h3').textContent);
      svg.setAttribute('width',source.width+'in');
      svg.setAttribute('height',height/96+'in');
      svg.classList.add('drawing-sheet','study-composed-sheet');
      studyMark(svg,'foreignObject',{width,height}).append(page);
      return fitStudyPaper(svg,{width:source.width,height:height/96},paper);
    });
    measurement.remove();
    return sheets;
  }
  function rankedProjectPens() {
    return settings.pens.widths.map((_, index) => index).sort((a, b) => settings.pens.widths[a] - settings.pens.widths[b]);
  }
  function projectPenIndices(pens) {
    if (pens === settings.pens) return pens.widths.map((_, i) => i);
    const indices = rankedProjectPens();
    const ranks = [...new Set(pens.widths)].sort((a, b) => a - b);
    return pens.widths.map(width => indices[Math.round(ranks.indexOf(width) * (indices.length - 1) / Math.max(1, ranks.length - 1))]);
  }
  function projectPenWidths(pens, denominator) {
    const widths = printedDrawingPenWidths(settings.pens, denominator).map(width => width * settings.weightScale / 100);
    return projectPenIndices(pens).map(index => widths[index]);
  }
  function styleStudyVectors(svg) {
    // Authored diagrams use their own viewBoxes and scales. Vary their stroke classes
    // proportionally, and leave type, embedded evidence and model pens alone.
    const strokes = [...svg.querySelectorAll(':is(line, polyline, polygon, path, rect, circle, ellipse)[stroke]')]
      .filter(node => node.getAttribute('stroke') !== 'none' && !node.closest('[data-printed-pens], foreignObject, defs'))
      .map(node => ({ node, width: Number(node.getAttribute('stroke-width') ?? 1) }))
      .filter(({ width }) => width > 0);
    const ranks = [...new Set(strokes.map(({ width }) => width))].sort((a, b) => a - b),
      widths = projectPenWidths(settings.pens, DRAWING_PEN_REFERENCE_SCALE),
      indices = rankedProjectPens(),
      reference = [...DRAWING_PEN_PRESETS[3]].reverse();
    for (const { node, width } of strokes) {
      const portion = ranks.length === 1 ? 0.5 : ranks.indexOf(width) / (ranks.length - 1),
        index = indices[Math.round(portion * (indices.length - 1))],
        factor = widths[index] / reference[Math.round(portion * 2)];
      if (factor !== 1) node.setAttribute('stroke-width', Number((width * factor).toFixed(4)));
      node.setAttribute('stroke', settings.pens.colors[index]);
      const opacity = Number(node.getAttribute('stroke-opacity') ?? 1) * settings.pens.opacities[index] / 100;
      if (opacity !== 1) node.setAttribute('stroke-opacity', opacity);
    }
  }
  function resizePaperPreview() {
    const { width, height } = paperDimensions(),
      previewScale = Math.min((paperFrame.clientWidth - 16) / width, (paperFrame.clientHeight - 16) / height);
    if (previewScale > 0) {
      sheet.style.width = width * previewScale * previewZoom + 'px';
      sheet.style.height = height * previewScale * previewZoom + 'px';
    }
    sheet.style.setProperty('--drawing-paper-width', width + 'in');
    sheet.style.setProperty('--drawing-paper-height', height + 'in');
    if (orbitSession) resizeDrawingOrbit(orbitSession);
    if (poseSession && !poseCanvas.hidden) sizeDrawingCanvas(poseCanvas,poseSession.frame);
    drawPlaneGumball();
  }
  function setPreviewZoom(zoom) {
    const viewportCentre = (scroll, extent, visible) => (scroll + visible / 2) / Math.max(1, extent),
      x = viewportCentre(paperFrame.scrollLeft, paperFrame.scrollWidth, paperFrame.clientWidth),
      y = viewportCentre(paperFrame.scrollTop, paperFrame.scrollHeight, paperFrame.clientHeight);
    previewZoom = clamp(Math.round(zoom * 1000) / 1000, 1, 4);
    paperFrame.classList.toggle('drawing-preview-enlarged', previewZoom > 1);
    $('zoomDrawingOut').disabled = previewZoom === 1;
    $('zoomDrawingIn').disabled = previewZoom === 4;
    $('zoomDrawingFit').textContent = previewZoom === 1 ? 'Fit view' : Math.round(previewZoom * 100) + '%';
    resizePaperPreview();
    paperFrame.scrollLeft = x * paperFrame.scrollWidth - paperFrame.clientWidth / 2;
    paperFrame.scrollTop = y * paperFrame.scrollHeight - paperFrame.clientHeight / 2;
  }
  $('zoomDrawingOut').disabled = true;
  $('zoomDrawingIn').onclick = () => setPreviewZoom(previewZoom * Math.SQRT2);
  $('zoomDrawingOut').onclick = () => setPreviewZoom(previewZoom / Math.SQRT2);
  $('zoomDrawingFit').onclick = () => setPreviewZoom(1);
  function saveDrawing() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch {
      // Export is independent of local storage.
    }
  }
  function syncSavedViews(name = settings.savedViewName) {
    const picker = $('drawingSavedView'), found = settings.savedViews.some(view=>view.name === name);
    picker.replaceChildren(new Option('Choose a view',''),...settings.savedViews.map(view=>new Option(view.name,view.name)));
    picker.value = found ? name : '';
    $('loadDrawingView').disabled = $('removeDrawingView').disabled = !found;
    $('drawingSavedViewName').value = found ? name : '';
  }
  $('drawingSavedView').onchange = event => syncSavedViews(event.target.value);
  $('saveDrawingView').onsubmit = event => {
    event.preventDefault();
    const name = $('drawingSavedViewName').value.trim();
    if (!name) return;
    const {savedViews,savedViewName,pens,weightScale,materialIntensity,...view} = settings,
      saved = {name,view:structuredClone(view)}, existing = savedViews.findIndex(item=>item.name === name);
    if (existing < 0) savedViews.push(saved);
    else savedViews[existing] = saved;
    settings.savedViewName = name;
    saveDrawing();
    syncSavedViews();
    $('drawingSavedViewStatus').textContent = 'Saved '+name;
  };
  $('loadDrawingView').onclick = () => {
    const name = $('drawingSavedView').value,
      {savedViews,pens,weightScale,materialIntensity} = settings, saved = savedViews.find(view=>view.name === name);
    if (!saved) return;
    discardStyleUndo();
    endPlaneEditor();
    readDrawingSettings({...structuredClone(saved.view),savedViews,savedViewName:name,pens,weightScale,materialIntensity});
    if (sourceModel) for (const plane of settings.planes)
      if (Number.isInteger(plane.floor)) plane.floor = clamp(plane.floor, 0, sourceModel.layers.length);
    stopPlacing();
    syncSettings();
    showInspectorTab(defaultInspectorTab());
    $('drawingSavedViews').open = false;
    queueDrawing();
  };
  $('removeDrawingView').onclick = () => {
    const name = $('drawingSavedView').value;
    settings.savedViews = settings.savedViews.filter(view=>view.name !== name);
    if (settings.savedViewName === name) settings.savedViewName = '';
    syncSavedViews();
    saveDrawing();
    $('drawingSavedViewStatus').textContent = 'Removed '+name;
  };
  const lobbyKey = (hub) => [hub.f, hub.band, hub.start.toFixed(5), ...hub.pair].join('/');
  const selectedLobby = (plane) =>
    plane?.lobbyKey &&
    sourceModel?.circulation.hubs.find((hub) => hub.layout && lobbyKey(hub) === plane.lobbyKey);
  const focusedLobbyPlan = (plane = currentPlane()) =>
    settings.view === 'aligned' && plane?.axis === 'horizontal' ? selectedLobby(plane) : null;
  function lobbyPlanFrame(hub, includeSite) {
    const bearing = includeSite ? (siteWorkspace.drawingBearing * Math.PI) / 180 : 0,
      cos = Math.cos(bearing),
      sin = Math.sin(bearing),
      apron = 2 / hub.layout.radius;
    // Fit the lobby's actual room edges and a short length of both approaches.
    return [hub.r - 2, hub.R + 2].flatMap((radius) =>
      [hub.start - apron, hub.layout.heading, hub.end + apron].map((angle) => {
        const x = radius * Math.cos(angle),
          z = radius * Math.sin(angle);
        return [x * cos - z * sin, 0, x * sin + z * cos];
      })
    );
  }
  const siteTerrainVisible = () => siteWorkspace.hasTerrain && (settings.siteTerrain ?? siteWorkspace.linked);
  const sitePlacementVisible = () => siteWorkspace.linked || siteTerrainVisible();
  function planeAngle(plane) {
    const hub = selectedLobby(plane);
    if (!hub) return plane.angle;
    const bearing = sitePlacementVisible() ? siteWorkspace.drawingBearing : 0;
    return mod((hub.layout.heading * 180) / Math.PI + 90 + bearing, 360);
  }
  function normalFor(plane) {
    if (plane.axis === 'horizontal') return [0, 1, 0];
    const angle = (planeAngle(plane) * Math.PI) / 180;
    return [Math.cos(angle), 0, Math.sin(angle)];
  }

  const floorDatum = (plane) =>
    plane.axis === 'horizontal' && Number.isInteger(plane.floor)
      ? plane.floor === sourceModel.layers.length ? sourceModel.roofPlan.y : buildStorey(sourceModel,plane.floor).base
      : 0;
  const planeHeight = (plane) => floorDatum(plane) + plane.offset;
  const allPlans = () =>
    !planeEditor && !settings.detail && settings.view === 'plan' && settings.planSheet === 'floors';
  function offsetLimits(plane) {
    const reach = Math.ceil(sourceModel.plaza.outer + 2), horizontal = plane.axis === 'horizontal',
      datum = floorDatum(plane), site = sitePlacementVisible();
    let min = horizontal ? -(site ? Math.max(12, SITE_PILE_DISPLAY_LENGTH + 4) : 3) : -reach,
      max = horizontal ? Math.ceil(sourceModel.feature.ride.height) : reach;
    if (site && geometry?.points.length) {
      if (!geometry.cutBounds) {
        const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
        for (const point of geometry.points) for (let axis = 0; axis < 3; axis++) {
          low[axis] = Math.min(low[axis], point[axis]);
          high[axis] = Math.max(high[axis], point[axis]);
        }
        geometry.cutBounds = { low, high };
      }
      const { low, high } = geometry.cutBounds, normal = normalFor(plane),
        lowest = low.map((value, axis) => normal[axis] < 0 ? high[axis] : value),
        highest = high.map((value, axis) => normal[axis] < 0 ? value : low[axis]);
      min = Math.min(min, Math.floor(dot(normal, lowest)) - 2);
      max = Math.max(max, Math.ceil(dot(normal, highest)) + 2);
    }
    return [Math.min(min - datum, plane.offset), Math.max(max - datum, plane.offset)];
  }
  function viewCamera() {
    const top = Math.PI / 2, view = planeEditor ?? settings.view;
    if (view === 'plan') return { az: -Math.PI / 2, el: top };
    if (view === 'elevation')
      return { az: Math.PI / 2 + (settings.elevation * Math.PI) / 180, el: 0 };
    const plane = currentPlane();
    if (view === 'aligned' && plane) {
      if (plane.axis === 'horizontal') return { az: -Math.PI / 2, el: plane.flip ? -top : top };
      return { az: (planeAngle(plane) * Math.PI) / 180 + (plane.flip ? Math.PI : 0), el: 0 };
    }
    if (view === 'axo' && settings.orbitCamera) return settings.orbitCamera;
    // Plan north is world +Z. Moving clockwise on the compass follows the plan axes.
    return { az: Math.PI / 2 + (settings.azimuth * Math.PI) / 4, el: 0.57 };
  }
  const compass = $('drawingCompass'),
    lobbyCompass = $('drawingLobbyCompass');
  function addCompassButtons(group, label, select) {
    for (const index of [7, 0, 1, 6, 2, 5, 4, 3]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = compassPoints[index];
      button.setAttribute('aria-label', label + compassNames[index]);
      button.dataset.azimuth = index;
      button.onclick = () => {
        select(index);
        queueDrawing();
      };
      group.append(button);
    }
  }
  addCompassButtons(compass, 'View from ', (index) => {
    if (settings.view === 'elevation') settings.elevation = index * 45;
    else {
      settings.azimuth = index;
      settings.orbitCamera = null;
    }
    syncCompass();
  });
  addCompassButtons(lobbyCompass, 'Lobby view from ', (index) => {
    settings.lobbyAzimuth = index;
    syncLobbyControls();
  });
  function syncLobbyControls() {
    $('lobbyDrawingControls').hidden = settings.document !== 'lobbies';
    const showCompass = settings.lobbyDirection === 'compass';
    $('drawingLobbyDirection').value = settings.lobbyDirection;
    $('drawingLobbyRender').value = settings.lobbyRender;
    $('drawingLobbyViews').value = settings.lobbyViews;
    $('drawingLobbyContext').checked = settings.lobbyContext;
    lobbyCompass.hidden = $('drawingLobbyCompassNote').hidden = !showCompass;
    for (const button of lobbyCompass.children)
      button.setAttribute(
        'aria-pressed',
        String(Number(button.dataset.azimuth) === settings.lobbyAzimuth)
      );
  }
  function syncCompass() {
    const elevation = !settings.detail && settings.view === 'elevation';
    compass.hidden = Boolean(settings.detail) || (settings.view !== 'axo' && !elevation);
    $('drawingOrbitField').hidden = !elevation;
    $('drawingOrbit').value = settings.elevation;
    $('drawingOrbitAngle').textContent = settings.elevation + '°';
    for (const button of compass.children)
      button.setAttribute(
        'aria-pressed',
        String(
          Number(button.dataset.azimuth) ===
            (elevation ? settings.elevation / 45 : settings.orbitCamera ? -1 : settings.azimuth)
        )
      );
    $('drawingPlanSheetField').hidden = $('printFloorSet').hidden =
      Boolean(settings.detail) || settings.view !== 'plan';
    sheet.classList.toggle('planset', allPlans());
    $('placeDrawingPlane').disabled = allPlans();
    $('centerDrawing').disabled = Boolean(settings.detail);
    $('centerDrawing').title = settings.view === 'aligned' && selectedLobby(currentPlane())
      ? 'Centre the shared lobby at the current scale' : 'Centre on the mast at the current scale';
    const siteSections = settings.document === 'site-sections';
    $('drawingCutFillField').hidden = Boolean(settings.document) && !siteSections;
    $('drawingCutFill').disabled = !siteSections && !settings.detail && !currentPlane() && !allPlans();
    $('drawingCutFill').checked = settings.cutFill;
    syncSectionView();
  }

  const lensPosition = (mm) => Math.round((1000 * Math.log(mm / 8)) / Math.log(200 / 8));
  const lensMillimetres = (position) => Math.round(8 * (200 / 8) ** (position / 1000));
  $('drawingLensTicks').replaceChildren(
    ...SECTION_LENS_STOPS.map((mm) => new Option(`${mm} mm`, lensPosition(mm)))
  );
  function syncSectionView() {
    const plane = currentPlane(),
      plan = focusedLobbyPlan(plane),
      aligned = !settings.detail && settings.view === 'aligned';
    $('drawingLobbyCut').value =
      aligned && plane?.axis === 'vertical' && selectedLobby(plane) ? plane.lobbyKey : '';
    $('drawingLobbyPlan').value = aligned && plan ? plane.lobbyKey : '';
    $('drawingSectionView').hidden = !(aligned && (plane?.axis === 'vertical' || plan));
    $('drawingProjectionTitle').textContent = plan ? 'Plan projection' : 'Section projection';
    $('drawingSectionProjection').options[1].text = plan ? 'Plan perspective' : 'Section perspective';
    $('drawingSectionProjection').value = settings.sectionProjection;
    $('drawingSectionLensField').hidden = settings.sectionProjection !== 'perspective';
    $('drawingSectionLensNumber').value = settings.sectionLens;
    const slider = $('drawingSectionLens');
    slider.value = lensPosition(settings.sectionLens);
    slider.setAttribute('aria-valuetext', settings.sectionLens + ' millimetres');
    syncPerspectiveFade();
  }
  const perspectiveOpacity = () => (100 - settings.perspectiveFade) / 100;
  function syncPerspectiveFade() {
    const value = `${settings.perspectiveFade}%`;
    $('drawingPerspectiveFade').value = settings.perspectiveFade;
    $('drawingPerspectiveFade').setAttribute('aria-valuetext', value);
    $('drawingPerspectiveFadeValue').value = value;
  }
  function sectionOptics() {
    const plane = currentPlane();
    if (
      settings.view !== 'aligned' ||
      !plane ||
      (plane.axis === 'horizontal' && !focusedLobbyPlan(plane)) ||
      settings.sectionProjection !== 'perspective'
    )
      return null;
    const hub = selectedLobby(plane);
    return {
      cutDepth: planeHeight(plane) * (plane.flip ? -1 : 1),
      millimetres: settings.sectionLens,
      eyeLevel:
        plane.axis === 'vertical' ? (hub ? hub.f * modelFloorPitch(sourceModel) : 0) + 1.65 : null
    };
  }

  function floorPlans() {
    const selected = currentPlane();
    const base =
      selected?.axis === 'horizontal'
        ? selected
        : settings.planes.find((plane) => plane.axis === 'horizontal');
    const pitch = modelFloorPitch(sourceModel);
    const cut = base ? (base.floor != null ? base.offset : mod(base.offset, pitch))
      : settings.modulePlans ? modulePlanCutHeight(buildStorey(sourceModel, 0).base) : 1.2;
    // Each plan has its own height cut. Vertical sections can still crop the full set.
    const otherPlanes = settings.planes.filter((plane) => plane.axis === 'vertical');
    return sourceModel.layers.map((_, floor) => ({
      label:
        (floor === 0 ? 'Ground floor' : 'Level ' + (floor + 1)) +
        ' · Cut ' +
        planeHeight({axis:'horizontal',floor,offset:cut}).toFixed(2) +
        ' m',
      planes: drawingClips([...otherPlanes, { axis: 'horizontal', offset: cut, floor }])
    }));
  }

  function svgElement(name, attributes) {
    const element = document.createElementNS(svgNS, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  // Layer metadata exposes ordinary SVG groups as editable layers in Inkscape.
  function markSvgLayer(group, name) {
    group.setAttributeNS(layerNS, 'inkscape:groupmode', 'layer');
    group.setAttributeNS(layerNS, 'inkscape:label', name);
    group.setAttribute('data-layer', name);
    return group;
  }
  function sheetInk(paper) {
    return dot(rgb(paper), [0.21, 0.72, 0.07]) < 0.45 ? '#ebeee8' : '#243c30';
  }
  function sectionPoche() {
    return { fill: settings.cutFill ? settings.cutPoche.color : 'none', 'fill-opacity': settings.cutPoche.opacity / 100 };
  }
  function interiorPocheOptions() {
    return Object.fromEntries(Object.entries(settings.interiorPoche).map(([kind, { mode, style, programs }]) => [kind,
      mode === 'program' ? Object.fromEntries(Object.entries(programs).map(([key, paint]) => [key, paint.pattern !== 'none']))
        : mode === 'all' && style.pattern !== 'none'
    ]));
  }

  // Relate the 1:25 dock section to its service routes, fitting studies and reference loads.
  function renderConnectionSheet(paper) {
    const denominator = 25,
      width = paper.width * DRAWING_PIXELS_PER_INCH,
      height = paper.height * DRAWING_PIXELS_PER_INCH,
      margin = (10 * DRAWING_PIXELS_PER_INCH) / 25.4,
      drawingHeight = height - margin * 3.2,
      millimetres = DRAWING_PIXELS_PER_INCH / 25.4,
      scale = (1000 * millimetres) / denominator,
      origin = [width / 2, margin + 76 + 1.27 * scale],
      ink = sheetInk(settings.pens.paper),
      layers = buildViewLayers(),
      structure = layers.dockStructure,
      detail = settings.detail,
      penWidths = projectPenWidths(settings.pens, denominator),
      thin = Math.min(...penWidths) * millimetres,
      thick = Math.max(...penWidths) * millimetres;
    const cutMaterial = markSvgLayer(svgElement('g', sectionPoche()), 'Cut materials'),
      connections = markSvgLayer(svgElement('g', {}), 'Connection linework'),
      services = markSvgLayer(svgElement('g', {}), 'Service routes'),
      fittings = markSvgLayer(svgElement('g', {}), 'Fitting elevations'),
      labels = markSvgLayer(
        svgElement('g', { fill: ink, 'font-family': 'system-ui, sans-serif' }),
        'Dimensions and notes'
      );
    function emit(group, kind, attributes, text) {
      const element = svgElement(kind, attributes);
      if (text !== undefined) element.textContent = text;
      group.append(element);
      return element;
    }
    const style = { ink, paper: settings.pens.paper, thin, thick, emit },
      pen = svgConnectionPen(connections, { ...style, origin, scale }),
      { px, py } = pen;
    function text(x, y, words, size = 11, align = 'start', weight = 450) {
      emit(labels, 'text', { x, y, 'font-size': size, 'text-anchor': align, 'font-weight': weight }, words);
    }
    function label(x, y, words) {
      text(px(x), py(y), words, 9, 'start', 600);
    }
    function leader(x1, y1, x2, y2) {
      emit(labels, 'line', { x1: px(x1), y1: py(y1), x2: px(x2), y2: py(y2),
        stroke: ink, 'stroke-width': thin });
    }
    function callout(words, x, y, targetX, targetY, extension = 0.50) {
      const elbow = x + (x < 0 ? extension : -extension);
      leader(x, y - 0.04, elbow, y - 0.04);
      leader(elbow, y - 0.04, targetX, targetY);
      emit(labels, 'circle', { cx: px(targetX), cy: py(targetY), r: 1.55, fill: ink });
      text(px(x), py(y), words, 10.5, x < 0 ? 'start' : 'end');
    }
    function dim(x, bottom, top, value) {
      leader(x, bottom, x, top);
      for (const y of [bottom, top]) leader(x - 0.035, y - 0.025, x + 0.035, y + 0.025);
      text(px(x + (x < 0 ? -0.07 : 0.07)), py((top + bottom) / 2 - 0.03),
        value, 10, x < 0 ? 'end' : 'start');
    }
    function cut(x, y, w, h, material) {
      emit(cutMaterial, 'rect', { x: px(x), y: py(y), width: w * scale, height: h * scale,
        'data-cut-material': material, stroke: ink, 'stroke-width': thick });
    }
    function service(points, kind) {
      const serviceInk = { power: '#b57847', water: '#43848c', drain: '#536c86' };
      emit(services, 'polyline', { points: points.map(([x, y]) => `${px(x)},${py(y)}`).join(' '),
        fill: 'none', stroke: serviceInk[kind], 'stroke-width': thick });
    }
    const demand = dockSupportDemand(sourceModel, sourceAssignments, structure, layers.slabThickness),
      summary = connectionDemandCopy(detail, structure, demand);
    text(margin + 1, margin + 13, 'CONNECTION STUDY', 9, 'start', 650);
    text(margin + 1, margin + 36, CONNECTION_DETAIL_TITLES[detail], 22, 'start', 650);
    text(margin + 1, margin + 53, DOCK_STRUCTURES[structure].name + ' · Local detail', 11);
    text(width - margin - 1, margin + 14, 'REFERENCE SERVICE DEMAND', 9, 'end', 650);
    text(width - margin - 1, margin + 34, summary.value, 14, 'end', 650);
    text(width - margin - 1, margin + 51, demand.governing.label + ' · unfactored', 10, 'end');
    drawConnectionContext(detail, sourceModel, layers, demand, { ...pen, cut, callout, dim, label, service });

    const fitY = margin + 76 + 2.51 * scale + 14;
    drawFittingPanels(fittings, fittingPanels(detail, structure, demand),
      { x: margin + 1, y: fitY, width: width - 2 * margin - 2, printScale: true }, style);
    text(margin + 1, fitY + 171, summary.check, 10);
    const limits = detail === 'support' && structure === 'cable-stayed'
      ? 'Schematic bolt layout. Check combined bolt tension and shear, prying, welds and shared reactions at the perimeter ring.'
      : 'Exterior fitting profiles are schematic. Confirm manufacturer ratings and the complete connection before specification.';
    text(margin + 1, fitY + 185, limits, 9.5);
    sheetArtwork.replaceChildren(
      ...[cutMaterial, services, connections, fittings, labels].filter((group) => group.childElementCount)
    );
    return { width, height, margin, drawingHeight, denominator, populated: true };
  }

  function drawingDirectionArrow({ right, up }, x, y, ink, south) {
    // General drawings point to world north. Lobby sheets point back to the building centre.
    const direction = south ?? [0, 0, 1],
      across = dot(direction, right),
      rise = dot(direction, up),
      projected = Math.hypot(across, rise),
      directionX = across / projected,
      directionY = -rise / projected,
      angle = (Math.atan2(directionX, -directionY) * 180) / Math.PI;
    const arrow = svgElement('g', south
      ? { 'aria-label': 'Local south toward the building centre', 'data-local-south-arrow': '' }
      : { 'aria-label': 'North arrow', 'data-north-arrow': '' });
    const ring = svgElement('g', { transform: `translate(${x} ${y}) rotate(${angle})` });
    // A narrow ring and three dock tabs echo the massing. The fourth tab points north.
    ring.append(
      svgElement('circle', { r: 6, fill: 'none', stroke: ink, 'stroke-width': 0.85 }),
      svgElement('path', {
        d: 'M-8 0h2 M6 0h2 M0 6v2',
        fill: 'none',
        stroke: ink,
        'stroke-width': 0.85
      }),
      svgElement('path', { d: 'M0 -13l3.2 8.5L0 -6.5l-3.2 2Z', fill: ink })
    );
    const bearing = svgElement('text', {
      x: x + directionX * 18,
      y: y + directionY * 18 + 2.7,
      'text-anchor': 'middle',
      'font-size': 8,
      'font-weight': 650
    });
    bearing.textContent = south ? 'S' : 'N';
    arrow.append(ring, bearing);
    return arrow;
  }

  function drawScaleIndicator(indicator, denominator, end, baseline, ink, mapBasis) {
    // Pick a readable ground distance on the 1–2–5 series and keep the bar under 26 mm on paper.
    const capacity = (denominator * 26) / 1000,
      magnitude = 10 ** Math.floor(Math.log10(capacity)),
      metres = [5, 2, 1].map((step) => step * magnitude).find((length) => length <= capacity),
      barLength = (metres * 1000 * DRAWING_PIXELS_PER_INCH) / (denominator * 25.4),
      right = end - 53,
      left = right - barLength,
      y = baseline - 1;
    const bar = svgElement('line', {
      x1: left,
      x2: right,
      y1: y,
      y2: y,
      stroke: ink,
      'data-scale-metres': metres
    });
    const ticks = svgElement('path', {
      d: `M${left} ${y - 2}v4 M${right} ${y - 2}v4`,
      stroke: ink,
      fill: 'none'
    });
    const startLabel = svgElement('text', { x: left, y: y - 5, 'font-size': 8 });
    startLabel.textContent = '0';
    const endLabel = svgElement('text', {
      x: right,
      y: y - 5,
      'font-size': 8,
      'text-anchor': 'end'
    });
    endLabel.textContent = `${metres} m`;
    const ratio = svgElement('text', {
      x: end,
      y: baseline,
      'text-anchor': 'end',
      'data-scale-ratio': denominator
    });
    ratio.textContent = `1:${denominator}`;
    indicator.replaceChildren(bar, ticks, startLabel, endLabel, ratio);
    if (mapBasis) indicator.prepend(drawingDirectionArrow(mapBasis, end - 178, baseline - 4, ink));
  }

  const drawingGreys = [
    ['Black', '#000000'], ['Charcoal', '#2b2b2b'], ['Dark grey', '#555555'],
    ['Grey', '#808080'], ['Light grey', '#aaaaaa'], ['Pale grey', '#d5d5d5'], ['White', '#ffffff']
  ];
  const drawingStyleInputId = label => 'drawing-style-' +
    label.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().match(/[a-z0-9]+/g).join('-');
  let drawingColourPanelId = 0, closeDrawingColourPanel;
  function drawingOpacityInput(label, getValue, setValue) {
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', min: 0, max: 100, step: 1 });
    input.id = drawingStyleInputId(label);
    input.setAttribute('aria-label', label);
    const sync = () => { input.value = getValue(); };
    input.onchange = () => {
      if (Number.isFinite(input.valueAsNumber)) setValue(clamp(Math.round(input.valueAsNumber), 0, 100));
      sync();
    };
    sync();
    return { input, sync };
  }

  function drawingColourPicker(label, { getColor, setColor, getOpacity, setOpacity, opacityLabel }) {
    const control = document.createElement('div'), swatch = document.createElement('input'),
      toggle = document.createElement('button'), panel = document.createElement('div'),
      fields = document.createElement('div'), hexLabel = document.createElement('label'),
      hex = document.createElement('input'), presets = document.createElement('div');
    control.className = 'drawing-colour-picker';
    panel.className = 'drawing-colour-panel';
    fields.className = 'drawing-colour-fields';
    presets.className = 'drawing-colour-presets';
    panel.id = `drawingColourPanel${++drawingColourPanelId}`;
    panel.hidden = true;
    swatch.type = 'color';
    swatch.id = drawingStyleInputId(label);
    swatch.setAttribute('aria-label', label);
    toggle.type = 'button';
    toggle.textContent = '⌄';
    toggle.setAttribute('aria-label', label + ' options');
    toggle.setAttribute('aria-controls', panel.id);
    toggle.setAttribute('aria-expanded', 'false');
    hexLabel.className = 'drawing-view-field';
    hexLabel.textContent = 'HEX';
    hex.type = 'text';
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.autocomplete = 'off';
    hex.id = drawingStyleInputId(label + ' hex');
    hex.setAttribute('aria-label', label + ' hex');
    presets.setAttribute('role', 'group');
    presets.setAttribute('aria-label', label + ' grayscale presets');
    hexLabel.append(hex);
    fields.append(hexLabel);
    const opacity = getOpacity && drawingOpacityInput(opacityLabel ?? label + ' opacity (%)', getOpacity, setOpacity);
    if (opacity) {
      const field = document.createElement('label');
      field.className = 'drawing-view-field';
      field.textContent = 'Opacity (%)';
      field.append(opacity.input);
      fields.append(field);
    }
    function sync() {
      swatch.value = getColor();
      hex.value = swatch.value.toUpperCase();
      hex.setCustomValidity('');
      opacity?.sync();
      for (const preset of presets.children)
        preset.setAttribute('aria-pressed', String(preset.dataset.drawingSwatch === swatch.value));
    }
    function update(color) {
      setColor(color);
      sync();
    }
    function close() {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      if (closeDrawingColourPanel === close) closeDrawingColourPanel = null;
    }
    toggle.onclick = () => {
      if (!panel.hidden) return close();
      closeDrawingColourPanel?.();
      closeDrawingColourPanel = close;
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
    };
    panel.onkeydown = event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
      toggle.focus();
    };
    hex.oninput = () => hex.setCustomValidity('');
    hex.onchange = () => {
      const digits = hex.value.trim().replace(/^#/, '');
      if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(digits)) {
        hex.setCustomValidity('Enter a three- or six-digit hex colour.');
        hex.reportValidity();
        return;
      }
      const full = digits.length === 3 ? Array.from(digits, digit => digit + digit).join('') : digits;
      update('#' + full.toLowerCase());
    };
    hex.onkeydown = event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        hex.onchange();
      }
    };
    swatch.onchange = () => update(swatch.value);
    for (const [name, color] of drawingGreys) {
      const preset = document.createElement('button');
      preset.type = 'button';
      preset.dataset.drawingSwatch = color;
      preset.style.setProperty('--drawing-swatch', color);
      preset.title = name;
      preset.setAttribute('aria-label', `${label} ${name}`);
      preset.onclick = () => update(color);
      presets.append(preset);
    }
    control.append(swatch, toggle);
    panel.append(fields, presets);
    sync();
    return { control, panel, swatch, sync, close };
  }

  // Keep wash, textures, cut fills and pen weights editable as distinct SVG groups.
  let hatchCount = 0;
  const detailToggles = {
    fitOut: $('drawingDetailFitOut'),
    finishes: $('drawingDetailFinishes'),
    entourage: $('drawingDetailEntourage')
  };
  for (const [key, checkbox] of Object.entries(detailToggles)) checkbox.onchange = () => {
    settings.drawingDetails[key] = checkbox.checked;
    queueDrawing();
  };
  const graffitiOpacity = $('drawingGraffitiOpacity'), graffitiValue = $('drawingGraffitiOpacityValue');
  function syncGraffitiOpacity() {
    graffitiValue.value = graffitiOpacity.value + '%';
    graffitiOpacity.setAttribute('aria-valuetext', graffitiValue.value);
  }
  graffitiOpacity.oninput = syncGraffitiOpacity;
  graffitiOpacity.onchange = () => {
    settings.drawingDetails.graffitiOpacity = graffitiOpacity.valueAsNumber;
    queueDrawing();
  };
  const siteContrast = { full: [100, 100], focus: [25, 35], hidden: [0, 0] },
    contrastButtons = [...$('drawingContrastControls').querySelectorAll('[data-drawing-context-preset]')],
    contextStyle = () => settings.drawingDetails.pens.context,
    detailTargets = { context: 'drawingSiteContextPen', facade: 'drawingFacadePen', interior: 'drawingInteriorPen' };
  function contrastRange(id, get, set) {
    const input = $(id), output = $(id + 'Value');
    const readout = () => {
      output.value = input.value + '%';
      input.setAttribute('aria-valuetext', output.value);
    };
    input.oninput = readout;
    // Update the readouts during a drag and prepare the sheet when the value commits.
    input.onchange = () => {
      set(input.valueAsNumber);
      syncDrawingDetails();
      queueDrawing();
    };
    return () => {
      input.value = get();
      readout();
    };
  }
  const contrastRanges = [
    contrastRange('drawingSiteLineStrength', () => contextStyle().lineOpacity, value => { contextStyle().lineOpacity = value; }),
    contrastRange('drawingSiteFillStrength', () => contextStyle().fillOpacity, value => { contextStyle().fillOpacity = value; }),
    contrastRange('drawingBuildingLineStrength', () => settings.buildingLineOpacity, value => { settings.buildingLineOpacity = value; }),
    contrastRange('drawingBuildingFillStrength', () => settings.buildingFillOpacity, value => { settings.buildingFillOpacity = value; })
  ];
  function applyLineStyle(stroke, group) {
    const style = settings.lineStyles[group];
    stroke.setAttribute('stroke-width',Number(stroke.dataset.baseLineWidth)*style.weight/100);
    stroke.setAttribute('stroke',style.override ? style.color : stroke.dataset.baseLineColour);
    return stroke;
  }
  function styleDrawingStroke(stroke, group) {
    stroke.dataset.drawingLineGroup = group;
    stroke.dataset.baseLineWidth = stroke.getAttribute('stroke-width');
    stroke.dataset.baseLineColour = stroke.getAttribute('stroke');
    return applyLineStyle(stroke,group);
  }
  const syncLineStyles = ['site','building'].map(group => {
    const prefix = 'drawing' + (group === 'site' ? 'Site' : 'Building'), weight = $(prefix + 'LineWeight'),
      output = $(weight.id + 'Value'), override = $(prefix + 'LineColourOverride'), color = $(prefix + 'LineColour');
    const readout = () => {
      output.value = weight.value + '%';
      weight.setAttribute('aria-valuetext',output.value);
    };
    const update = () => {
      Object.assign(settings.lineStyles[group],{weight:weight.valueAsNumber,override:override.checked,color:color.value});
      readout();
      color.disabled = !override.checked;
      for (const stroke of panel.querySelectorAll(`[data-drawing-line-group="${group}"]`)) applyLineStyle(stroke,group);
      saveDrawing();
    };
    // The geometry and line visibility stay cached while the physical stroke width changes.
    weight.oninput = weight.onchange = color.oninput = color.onchange = override.onchange = update;
    return () => {
      const style = settings.lineStyles[group];
      weight.value = style.weight;
      override.checked = style.override;
      color.value = style.color;
      color.disabled = !style.override;
      readout();
    };
  });
  const resetDrawingStyles = $('drawingResetStyles');
  let stylesBeforeReset;
  resetDrawingStyles.onclick = () => {
    const defaults = defaultDrawingStyles();
    if (stylesBeforeReset) {
      Object.assign(settings, stylesBeforeReset);
      stylesBeforeReset = undefined;
    } else {
      stylesBeforeReset = structuredClone(Object.fromEntries(Object.keys(defaults).map(key => [key, settings[key]])));
      Object.assign(settings, defaults);
    }
    syncSettings();
    queueDrawing();
    resetDrawingStyles.textContent = stylesBeforeReset ? 'Undo reset' : 'Reset styles';
  };
  function discardStyleUndo() {
    stylesBeforeReset = undefined;
    resetDrawingStyles.textContent = 'Reset styles';
  }
  panel.addEventListener('input', event => {
    if (stylesBeforeReset && event.target.closest('#drawingLayersPanel, #drawingStylePanel, #drawingPaperColor, #drawingRenderingControls'))
      discardStyleUndo();
  });
  for (const button of contrastButtons) button.onclick = () => {
    const [lineOpacity, fillOpacity] = siteContrast[button.dataset.drawingContextPreset];
    Object.assign(contextStyle(), { lineOpacity, fillOpacity });
    syncDrawingDetails();
    queueDrawing();
  };
  const detailFields = Object.fromEntries(Object.entries(DRAWING_DETAIL_PENS).map(([role, pen]) => {
    const group = document.createElement('fieldset'), heading = document.createElement('legend'),
      controls = document.createElement('div'), widthLabel = document.createElement('label'),
      colorCell = document.createElement('div'), fillLabel = document.createElement('label'),
      width = document.createElement('input'), current = () => settings.drawingDetails.pens[role];
    group.className = 'drawing-detail-role';
    heading.textContent = pen.label;
    controls.className = 'drawing-detail-pen';
    widthLabel.className = colorCell.className = fillLabel.className = 'drawing-view-field';
    widthLabel.textContent = 'Width (mm)';
    colorCell.textContent = 'Line colour';
    fillLabel.textContent = 'Fill opacity (%)';
    width.type = 'number';
    width.min = 0;
    width.max = 2;
    width.step = 0.01;
    width.placeholder = 'Project';
    width.setAttribute('aria-label', pen.label + ' (mm)');
    width.title = 'Enter 0 to hide lines or clear the width to use project pens';
    width.onchange = () => {
      if (width.validity.badInput) return;
      current().width = Number.isFinite(width.valueAsNumber)
        ? clamp(width.valueAsNumber, 0, 2) : null;
      syncDrawingDetails();
      queueDrawing();
    };
    const color = drawingColourPicker(pen.label + ' colour', {
      getColor: () => current().color,
      setColor: value => {
        current().color = value;
        current().width ??= pen.width;
        width.value = current().width;
        queueDrawing();
      },
      getOpacity: () => current().lineOpacity,
      setOpacity: value => {
        current().lineOpacity = value;
        syncContrastControls();
        queueDrawing();
      },
      opacityLabel: pen.label + ' line opacity (%)'
    });
    const fill = drawingOpacityInput(pen.label + ' fill opacity (%)', () => current().fillOpacity, value => {
      current().fillOpacity = value;
      syncContrastControls();
      queueDrawing();
    });
    widthLabel.append(width);
    colorCell.append(color.control);
    fillLabel.append(fill.input);
    controls.append(widthLabel, colorCell, fillLabel, color.panel);
    group.append(heading, controls);
    $(detailTargets[role]).append(group);
    return [role, { width, color, fill }];
  }));
  function syncContrastControls() {
    const { lineOpacity, fillOpacity, width } = contextStyle(), siteSections = settings.document === 'site-sections',
      hasModelWash = settings.document === 'lobbies' ? settings.lobbyRender !== 'linework'
        : !siteSections && settings.mode !== 'linework',
      isSection = siteSections || settings.planes.length > 0 || settings.document === 'module-plans';
    for (const sync of contrastRanges) sync();
    for (const sync of syncLineStyles) sync();
    for (const button of contrastButtons) {
      const [line, fill] = siteContrast[button.dataset.drawingContextPreset];
      button.setAttribute('aria-pressed', String(line === lineOpacity && fill === fillOpacity));
    }
    $('drawingContrastNote').textContent = width === 0 && lineOpacity > 0
      ? 'The site pen width is 0 mm. Clear it in Site details to use the project pens.'
      : hasModelWash && settings.materialIntensity < 100
        ? `Overall colour and texture is at ${settings.materialIntensity}%, fading both groups.`
        : !hasModelWash && !isSection
          ? 'Choose a colour rendering in Drawing colour and paper to show material fills.'
          : 'At 100%, both use full material colours and your chosen pens. Set both sliders for a group to 0% to hide it.';
  }
  function syncDrawingDetails() {
    for (const [key, checkbox] of Object.entries(detailToggles)) checkbox.checked = settings.drawingDetails[key];
    graffitiOpacity.value = settings.drawingDetails.graffitiOpacity;
    syncGraffitiOpacity();
    for (const [role, { width, color, fill }] of Object.entries(detailFields)) {
      width.value = settings.drawingDetails.pens[role].width ?? '';
      color.sync();
      fill.sync();
    }
    syncContrastControls();
  }

  const allDrawingInk = drawingColourPicker('Set all pen colours', {
    getColor: () => settings.pens.colors[0],
    setColor: value => {
      settings.pens.colors.fill(value);
      syncPenControls();
      queueDrawing();
    },
    getOpacity: () => settings.pens.opacities[0],
    setOpacity: value => {
      settings.pens.opacities.fill(value);
      syncPenControls();
      queueDrawing();
    },
    opacityLabel: 'Set all pen opacities (%)'
  });
  allDrawingInk.swatch.id = 'drawingInkColor';
  $('drawingInkPicker').append(allDrawingInk.control, allDrawingInk.panel);

  function cutColourPicker(label, setting) {
    return drawingColourPicker(label + ' colour', {
      getColor: () => settings[setting].color,
      setColor: value => {
        settings[setting].color = value;
        queueDrawing();
      },
      getOpacity: () => settings[setting].opacity,
      setOpacity: value => {
        settings[setting].opacity = value;
        queueDrawing();
      },
      opacityLabel: label + ' opacity (%)'
    });
  }
  const groundCutWidth = $('drawingGroundCutWidth'), groundCutInk = cutColourPicker('Ground cut line', 'groundCutLine'),
    pochePicker = cutColourPicker('Section poché', 'cutPoche');
  $('drawingGroundCutInk').append(groundCutInk.control);
  $('drawingGroundCutLineControls').append(groundCutInk.panel);
  $('drawingCutPoche').append(pochePicker.control, pochePicker.panel);
  groundCutWidth.onchange = () => {
    if (groundCutWidth.validity.badInput) return;
    settings.groundCutLine.width = Number.isFinite(groundCutWidth.valueAsNumber)
      ? clamp(groundCutWidth.valueAsNumber, 0, 2) : null;
    groundCutWidth.value = settings.groundCutLine.width ?? '';
    queueDrawing();
  };

  function renderProjectDrawing(geometry, camera, planes, paper, scale, glazing, placement, hybrid, pens, options) {
    return renderDrawing(geometry, camera, planes, paper, scale, glazing, placement, hybrid, pens,
      { detailSettings: settings.drawingDetails, waterFill: settings.waterFill, mastHatch: settings.mastHatch,
        buildingLineOpacity: settings.buildingLineOpacity, buildingFillOpacity: settings.buildingFillOpacity,
        washLightness: 0, retainDepth: false, ...options });
  }

  function drawingSelectField(id, label, options) {
    const select = document.createElement('select'), caption = document.createElement('label');
    select.id = id;
    caption.className = 'drawing-view-field';
    caption.textContent = label;
    caption.append(select);
    for (const [value, name] of Object.entries(options)) select.add(new Option(name, value));
    return { caption, select };
  }

  function drawingHatchAppearance(label, current) {
    const styles = document.createElement('div'), appearance = document.createElement('details'),
      summary = document.createElement('summary'), weight = document.createElement('input'),
      weightLabel = document.createElement('label');
    styles.className = 'drawing-hatch-appearance';
    appearance.className = 'drawing-hatch-options';
    summary.textContent = label + ' hatch appearance';
    const pickers = [['fill', 'Fill colour', 'fillOpacity'], ['color', 'Hatch colour', 'lineOpacity']]
      .map(([key, name, opacityKey]) => {
        const cell = document.createElement('div');
        cell.className = 'drawing-view-field';
        cell.textContent = name;
        const picker = drawingColourPicker(`${label} ${name.toLowerCase()}`, {
          getColor: () => current()[key],
          setColor: value => {
            current()[key] = value;
            queueDrawing();
          },
          getOpacity: () => current()[opacityKey],
          setOpacity: value => {
            current()[opacityKey] = value;
            queueDrawing();
          }
        });
        cell.append(picker.control);
        styles.append(cell);
        return { key, cell, picker };
      });
    Object.assign(weight, { type: 'number', min: 0, max: 2, step: 0.01 });
    weight.setAttribute('aria-label', label + ' hatch line weight (mm)');
    weightLabel.className = 'drawing-view-field';
    weightLabel.textContent = 'Weight (mm)';
    weightLabel.append(weight);
    weight.onchange = () => {
      if (Number.isFinite(weight.valueAsNumber)) {
        current().width = clamp(weight.valueAsNumber, 0, 2);
        queueDrawing();
      }
      weight.value = current().width;
    };
    styles.append(weightLabel, ...pickers.map(({ picker }) => picker.panel));
    appearance.append(summary, styles);
    function sync(pattern, disabled) {
      appearance.hidden = disabled || pattern === 'none';
      weightLabel.hidden = pattern === 'solid';
      weight.value = current().width;
      for (const { key, cell, picker } of pickers) {
        cell.hidden = pattern === 'solid' && key !== 'fill';
        if (cell.hidden || appearance.hidden) picker.close();
        picker.sync();
      }
    }
    return { appearance, sync, close: () => pickers.forEach(({ picker }) => picker.close()) };
  }

  const hatchFields = Object.entries(DRAWING_HATCHES).map(([kind, spec]) => {
    const field = document.createElement('div'), material = kind[0].toUpperCase() + kind.slice(1),
      { caption, select } = drawingSelectField('drawing' + material + 'Fill', spec.label, spec.styles),
      hatch = drawingHatchAppearance(material, () => settings.hatchStyle[kind]);
    select.onchange = () => {
      settings[kind + 'Fill'] = select.value;
      sync();
      queueDrawing();
    };
    field.append(caption, hatch.appearance);
    if (kind === 'ground') field.append($('drawingGroundCutLine'));
    if (kind === 'mast') field.prepend($('drawingMastHatchField'));
    $('drawingHatchStyles').append(field);
    function sync() {
      select.value = settings[kind + 'Fill'];
      select.disabled = kind === 'mast' && !settings.mastHatch;
      hatch.sync(select.value, select.disabled);
    }
    return sync;
  });

  const interiorPocheFields = [
    ['modules', 'Modules', 'Module interior', 'Module interiors'],
    ['core', 'Core', 'Core room interior', 'Core room interiors']
  ].map(([role, suffix, label, name]) => {
    const id = 'drawingInteriorPoche' + suffix, field = document.createElement('div'),
      editor = document.createElement('div'), mode = drawingSelectField(id, name, interiorPocheModes),
      program = drawingSelectField(id + 'Program', 'Program',
        Object.fromEntries(interiorPochePrograms[role].map(({ id, name }) => [id, name]))),
      pattern = drawingSelectField(id + 'Pattern', 'Pattern', interiorPochePatterns),
      current = () => settings.interiorPoche[role],
      currentStyle = () => current().mode === 'program' ? current().programs[program.select.value] : current().style,
      hatch = drawingHatchAppearance(label, currentStyle);
    field.className = 'drawing-control-group';
    editor.className = 'drawing-interior-poche-editor';
    mode.select.setAttribute('aria-describedby', 'drawingInteriorPocheHint');
    program.select.setAttribute('aria-label', label + ' program');
    pattern.select.setAttribute('aria-label', label + ' pattern');
    mode.select.onchange = () => {
      current().mode = mode.select.value;
      hatch.close();
      sync();
      queueDrawing();
    };
    program.select.onchange = () => {
      hatch.close();
      sync();
    };
    pattern.select.onchange = () => {
      currentStyle().pattern = pattern.select.value;
      sync();
      queueDrawing();
    };
    editor.append(program.caption, pattern.caption, hatch.appearance);
    field.append(mode.caption, editor);
    $('drawingInteriorPocheStyles').append(field);

    function sync() {
      mode.select.value = current().mode;
      editor.hidden = current().mode === 'off';
      program.caption.hidden = current().mode !== 'program';
      pattern.select.value = currentStyle().pattern;
      hatch.sync(pattern.select.value, editor.hidden);
    }
    return sync;
  });

  function syncHatchFields() {
    groundCutWidth.value = settings.groundCutLine.width ?? '';
    groundCutInk.sync();
    pochePicker.sync();
    for (const sync of hatchFields) sync();
    for (const sync of interiorPocheFields) sync();
  }
  $('openDrawingCutStyles').onclick = () => {
    openInspectorTab($('drawingStyleTab'));
    $('drawingSectionStyles').open = true;
    $('drawingGroundFill').focus();
  };

  const hatchPatterns = {
    'earth-pattern': [3.5, 'M.08 .31l.23 -.23 M.08 .48l.4 -.4 M.25 .48l.23 -.23 M.56 .56l.25 .25 M.56 .70l.25 .25 M.71 .56l.25 .25'],
    'service-dash': [3.5, 'M.5 .15V.8', 'rotate(45)'],
    hatch: [2, 'M.5 0V1', 'rotate(35)'],
    cross: [2.4, 'M.5 0V1 M0 .5H1', 'rotate(45)'],
    stipple: [3.5, 'M.22 .2h.012 M.74 .47h.012 M.34 .79h.012'],
    horizontal: [3.2, 'M0 .24H1 M.08 .59h.3 M.58 .83h.32'],
    waves: [4.2, 'M0 .32Q.25 .08 .5 .32T1 .32 M0 .78Q.25 .54 .5 .78T1 .78']
  };
  function contextLineOpacity(context) {
    return context.width === 0 ? 0 : context.lineOpacity / 100;
  }
  function sectionSurfacePen(kind, defaultWidth = 0.16) {
    if (kind === 'ground') {
      const { width, color, opacity } = settings.groundCutLine;
      return { width: width ?? defaultWidth, color, opacity: opacity / 100 };
    }
    const water = settings.hatchStyle.water;
    return { width: defaultWidth, color: water.color, opacity: water.lineOpacity / 100 };
  }
  function hatchFill(layer, kind, style, pixelsPerMillimetre, site = kind === 'ground', project = true) {
    if (style === 'none') return 'none';
    const { fillOpacity, lineOpacity } = contextStyle(),
      fillStrength = site ? fillOpacity : settings.buildingFillOpacity,
      lineStrength = site ? lineOpacity : settings.buildingLineOpacity,
      { fill, 'fill-opacity': opacity = 1 } = drawingHatchPaint(layer, kind, style, pixelsPerMillimetre,
        settings.hatchStyle[kind], fillStrength / 100, lineStrength / 100, project ? site ? 'site' : 'building' : null);
    return opacity === 1 ? fill : fill + Math.round(opacity * 255).toString(16).padStart(2, '0');
  }
  function drawingHatchPaint(layer, kind, style, pixelsPerMillimetre, appearance, fillStrength = 1, lineStrength = 1, lineGroup) {
    const { fill, color, width, lineOpacity, fillOpacity } = appearance,
      wash = fillOpacity * fillStrength / 100,
      ink = lineOpacity * lineStrength / 100;
    if (style === 'solid' || style === 'earth' || width === 0) return { fill, 'fill-opacity': wash };
    const [pitch, d, patternTransform] = hatchPatterns[style || 'earth-pattern'],
      id = `drawing-${kind}-hatch-${++hatchCount}`, defs = svgElement('defs', {}),
      spacing = pitch * pixelsPerMillimetre,
      pattern = svgElement('pattern', { id, width: spacing, height: spacing, patternUnits: 'userSpaceOnUse', viewBox: '0 0 1 1',
        'data-hatch-style': style || 'earth-pattern', 'data-weight-mm': width, ...(patternTransform && { patternTransform }) });
    const stroke = svgElement('path', { d, fill: 'none', stroke: color, 'stroke-width': width / pitch,
      'stroke-opacity': ink, 'stroke-linecap': 'round' });
    pattern.append(svgElement('rect', { width: 1, height: 1, fill, 'fill-opacity': wash }),
      lineGroup ? styleDrawingStroke(stroke,lineGroup) : stroke);
    defs.append(pattern);
    layer.append(defs);
    return { fill: `url(#${id})` };
  }

  function applyMaterialIntensity(root) {
    const opacity = settings.materialIntensity / 100;
    for (const layer of root.querySelectorAll('[data-drawing-material]')) layer.setAttribute('opacity', opacity);
    return root;
  }
  function drawingFillPath({ fill, opacity, d }, id) {
    // A 0.05 mm opaque print trap closes antialias seams between abutting
    // vector patches in SVG and PDF viewers. Technical ink is painted above it.
    const paint = opacity < 1 ? { 'fill-opacity': opacity } : {
      stroke: fill, 'stroke-width': .18, 'stroke-linejoin': 'round', 'paint-order': 'stroke fill'
    };
    return svgElement('path', { fill, d, 'fill-rule': 'nonzero', ...paint, ...(id && { id }) });
  }
  function renderInteriorPoche(frame) {
    const layers = [];
    for (const [kind, label] of [['modules', 'Module interior poché'], ['core', 'Core room poché']]) {
      const regions = frame.interiorFills?.[kind];
      if (!regions) continue;
      const { mode, style, programs } = settings.interiorPoche[kind],
        layer = markSvgLayer(svgElement('g', { 'data-interior-poche': kind, opacity: frame.buildingFillOpacity }), label),
        paints = new Map(), cutout = [], marks = [];
      for (const [program, paths] of Object.entries(regions)) {
        if (!paths.length) continue;
        const key = mode === 'program' ? program : '', appearance = programs[key] ?? style;
        if (appearance.pattern === 'none') continue;
        if (!paints.has(key))
          paints.set(key, drawingHatchPaint(layer, `${kind}-interior`, appearance.pattern, frame.pixelsPerMillimetre, appearance, 1, 1, 'building'));
        for (const d of paths) {
          cutout.push(svgElement('path', { d, fill: frame.pens.paper, 'fill-rule': 'nonzero', 'data-interior-cutout': '' }));
          marks.push(svgElement('path', { d, ...paints.get(key), 'fill-rule': 'nonzero', 'data-program': program }));
        }
      }
      if (marks.length) {
        // Screen projected room contents with paper under the tint or hatch. Structure cut
        // at the plane is added above this layer with the same pens used in the rest of the section.
        layer.append(...cutout, ...marks);
        layers.push(layer);
      }
    }
    return layers;
  }
  function renderPens(target, frame, identified = false, colourOnly = false, project = true) {
    const { pens, ink, perspective, construction, heaviest, denominator } = frame;
    const strokes = perspective
      ? [
          [frame, false],
          [perspective, true]
        ]
      : [[frame, false]];
    const widths = project ? projectPenWidths(pens, denominator) : printedDrawingPenWidths(pens, denominator),
      guideScale = drawingPenScale(pens, denominator) * (project ? settings.weightScale / 100 : 1),
      indices = project ? projectPenIndices(pens) : pens.widths.map((_, index) => index),
      activePens = project ? settings.pens : pens,
      lineColors = indices.map(index => activePens.colors[index]),
      lineOpacities = indices.map(index => (activePens.opacities?.[index] ?? 100) / 100),
      buildingInk = frame.buildingLineOpacity ?? 1, buildingFill = frame.buildingFillOpacity ?? 1,
      site = contextStyle(), siteInk = site.lineOpacity / 100, siteFill = site.fillOpacity / 100;
    target.dataset.printedPens = '';
    const material = project ? { 'data-drawing-material': '', opacity: settings.materialIntensity / 100 } : {};
    const colorLayer = markSvgLayer(svgElement('g', material), 'Colour wash'),
      foregroundColour = markSvgLayer(svgElement('g', material), 'Dock members in front of the cut · colour');
    for (const fill of frame.colourFills) colorLayer.append(drawingFillPath(fill));
    if (frame.foregroundFills.length) {
      const fills = svgElement('g', { opacity: 0.28 });
      for (const fill of frame.foregroundFills) fills.append(drawingFillPath(fill));
      foregroundColour.append(fills);
    }
    const washes = foregroundColour.hasChildNodes() ? [colorLayer, foregroundColour] : [colorLayer];
    if (colourOnly) {
      target.replaceChildren(...washes);
      return;
    }
    const textureLayer = markSvgLayer(svgElement('g', material), 'Surface texture');
    const layout = markSvgLayer(svgElement('g', {}), 'Construction lines');
    const guide = markSvgLayer(svgElement('g', {}), 'Pencil marks');
    function path(d, width, stroke, recedes = false, opacity = 1, group = 'building') {
      const outline = svgElement('path', {
        d,
        fill: 'none',
        stroke,
        'stroke-width': width * frame.pixelsPerMillimetre,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'stroke-opacity': opacity * (recedes ? perspectiveOpacity() : 1)
      });
      if (recedes) {
        outline.dataset.perspectiveStroke = '';
        outline.dataset.baseOpacity = opacity;
      }
      return project ? styleDrawingStroke(outline,group) : outline;
    }
    const graphite = lineColors[heaviest], graphiteOpacity = lineOpacities[heaviest] * buildingInk;
    if (construction) {
      const axes = path(construction, 0.16 * guideScale, graphite, false, graphiteOpacity);
      axes.setAttribute('opacity', '0.50');
      axes.setAttribute('stroke-dasharray', '12 4 2 4');
      layout.append(axes);
    }
    for (const [lines, recedes] of strokes) {
      for (const [d, width, opacity] of [
        [lines.pencilEcho, 0.12, 0.43],
        [lines.pencil, 0.19, 0.73]
      ]) {
        if (!d) continue;
        const stroke = path(d, width * guideScale, graphite, recedes, graphiteOpacity);
        stroke.setAttribute('opacity', opacity);
        guide.append(stroke);
      }
    }
    const ground = markSvgLayer(svgElement('g', {}), 'Cut ground');
    if (frame.groundFills?.length) {
      const fill = hatchFill(ground, 'ground', frame.groundFill, frame.pixelsPerMillimetre, true, project);
      for (const d of frame.groundFills) ground.append(svgElement('path',{d,fill,'fill-rule':'nonzero'}));
    }
    const water = markSvgLayer(svgElement('g', {}), 'Water hatch');
    for (const [site, fills] of (frame.waterFillGroups ?? [frame.waterFills ?? []]).entries()) {
      if (!fills.length) continue;
      const fill = hatchFill(water, 'water', frame.waterFill, frame.pixelsPerMillimetre, Boolean(site), project);
      for (const d of fills) water.append(svgElement('path', { d, fill, 'fill-rule': 'nonzero' }));
    }
    const service = markSvgLayer(svgElement('g', {}), 'Mast service zone');
    if (frame.mastFills?.length) {
      const fill = hatchFill(service, 'mast', settings.mastFill, frame.pixelsPerMillimetre, false, project);
      for (const d of frame.mastFills) service.append(svgElement('path', { d, fill, 'fill-rule': 'nonzero' }));
    }
    const layers = [...washes, ...[ground, water].filter(layer => layer.hasChildNodes())],
      basePoche = sectionPoche(), poche = { ...basePoche, 'fill-opacity': basePoche['fill-opacity'] * buildingFill },
      interiors = buildingFill > 0 ? renderInteriorPoche(frame) : [],
      cutOutline = interiors.length ? markSvgLayer(svgElement('g', {}), 'Section cut outlines') : null;
    if (frame.concreteFills?.length && (siteFill || siteInk)) {
      const concrete = markSvgLayer(svgElement('g', { ...basePoche, 'fill-opacity': basePoche['fill-opacity'] * siteFill,
        stroke: site.width == null ? lineColors[heaviest] : site.color,
        'stroke-opacity': siteInk * (site.width == null ? lineOpacities[heaviest] : 1),
        'stroke-width': (site.width ?? widths[heaviest]) * frame.pixelsPerMillimetre,
        'stroke-linejoin': 'round' }),
          'Concrete canal lining');
      for (const d of frame.concreteFills) concrete.append(svgElement('path', { d, 'fill-rule': 'nonzero' }));
      if (project) styleDrawingStroke(concrete,'site');
      layers.push(concrete);
    }
    const [interiorWater, siteWater] = frame.waterlines ?? [frame.waterline];
    for (const [d, label, kind] of [
      [frame.groundline, 'Exposed ground edge', 'ground'],
      [interiorWater, 'Water surface', 'water'],
      [siteWater, 'Site water surface', 'water']
    ]) {
      if (!d) continue;
      const { width, color, opacity } = sectionSurfacePen(kind, kind === 'ground' ? widths[heaviest] : undefined);
      const strength = label === 'Water surface' ? buildingInk : siteInk;
      if (!width || !opacity || !strength) continue;
      const edge = markSvgLayer(svgElement('g', {}), label);
      edge.append(path(d, width, color, false, opacity * strength, label === 'Water surface' ? 'building' : 'site'));
      layers.push(edge);
    }
    layers.push(layout, guide, textureLayer);
    for (const [role, pen] of Object.entries(frame.detailPens ?? {})) {
      if (!pen.width) continue;
      const group = role === 'context' || role === 'graffiti' ? 'site' : 'building';
      const layer = markSvgLayer(svgElement('g', { 'data-detail-role': role, 'data-weight-mm': pen.width }),
        DRAWING_DETAIL_PENS[role]?.label ?? DRAWING_GRAFFITI_LABEL);
      for (const [lines, recedes] of strokes) {
        const opacity = (pen.lineOpacity ?? 100) / 100;
        if (lines.details[role]) layer.append(path(lines.details[role], pen.width, pen.color, recedes, opacity, group));
        if (lines.detailTextures[role]) {
          const detail = path(lines.detailTextures[role], pen.width, pen.color, recedes, opacity, group);
          for (const [key, value] of Object.entries(material)) detail.setAttribute(key, value);
          layer.append(detail);
        }
      }
      if (layer.hasChildNodes()) layers.push(layer);
    }
    const inheritedRoles = new Set(strokes.flatMap(([lines]) => Object.keys(lines.inheritedDetails ?? {})));
    for (const role of inheritedRoles) {
      const group = role === 'context' || role === 'graffiti' ? 'site' : 'building';
      const layer = markSvgLayer(svgElement('g', { 'data-detail-role': role, 'data-project-pen-widths': '' }),
        DRAWING_DETAIL_PENS[role].label);
      for (const [lines, recedes] of strokes) {
        for (const [set, texture] of [[lines.inheritedDetails, false], [lines.inheritedDetailTextures, true]]) {
          const inherited = set?.[role];
          if (!inherited?.opacity) continue;
          inherited.paths.forEach((d, i) => {
            if (!d) return;
            const stroke = path(d, widths[i], lineColors[i], recedes, lineOpacities[i] * inherited.opacity, group);
            if (texture) for (const [key, value] of Object.entries(material)) stroke.setAttribute(key, value);
            layer.append(stroke);
          });
        }
      }
      if (layer.hasChildNodes()) layers.push(layer);
    }
    if (frame.foregroundInk) {
      const foreground = markSvgLayer(svgElement('g', {}), 'Dock members in front of the cut'),
        dashed = path(frame.foregroundInk,0.22,lineColors[heaviest],false,lineOpacities[heaviest] * buildingInk);
      dashed.setAttribute('stroke-dasharray','5 3');
      dashed.setAttribute('opacity','0.63');
      foreground.append(dashed);
      layers.push(foreground);
    }
    const firstInk = ink.findIndex(
      (pen, i) => pen.some(Boolean) || perspective?.ink[i].some(Boolean)
    );
    const order = pens.widths.map((_, i) => i).sort((a, b) => pens.widths[a] - pens.widths[b]);
    for (const i of order) {
      const width = widths[i],
        stroke = lineColors[i], opacity = lineOpacities[i] * buildingInk;
      for (const [lines, recedes] of strokes)
        if (lines.texture[i]) textureLayer.append(path(lines.texture[i], width, stroke, recedes, opacity));
      const layer = markSvgLayer(
        svgElement('g', { 'data-weight-mm': Number(width.toFixed(4)) }),
        `Pen ${i + 1} · ${width.toFixed(2)} mm`
      );
      // Pressure varies slightly within a pen layer. Standard linework and section cuts use
      // the full printed width reported on the sheet, as do most sketch marks.
      let needsLineworkId = identified && i === firstInk;
      for (const [lines, recedes] of strokes) {
        for (const [pressure, multiplier] of [
          [1, 0.94],
          [0, 1],
          [2, 1.06]
        ]) {
          if (!lines.ink[i][pressure]) continue;
          const linework = path(lines.ink[i][pressure], width * multiplier, stroke, recedes, opacity);
          if (needsLineworkId) linework.id = 'drawingLinework';
          needsLineworkId = false;
          layer.append(linework);
        }
      }
      if (i === heaviest) {
        const cutLayer = cutOutline ?? layer;
        if (perspective?.section) cutLayer.append(path(perspective.section, width, stroke, true, opacity));
        const cut = path(frame.section, width, stroke, false, opacity);
        if (identified) cut.id = 'drawingSections';
        cutLayer.append(cut);
      }
      layers.push(layer);
    }
    for (const [name, key] of [
      ['Component outlines', 'componentInk'],
      ['Overall silhouette', 'silhouetteInk']
    ]) {
      const layer = markSvgLayer(svgElement('g', {}), name);
      for (const [lines, recedes] of strokes)
        if (lines[key])
          layer.append(path(lines[key], widths[heaviest], lineColors[heaviest], recedes, lineOpacities[heaviest] * buildingInk));
      if (layer.hasChildNodes()) layers.push(layer);
    }
    if (interiors.length) layers.push(...interiors, cutOutline);
    if (frame.liftWallFills?.length && buildingFill > 0) {
      const layer = markSvgLayer(svgElement('g', { opacity: poche['fill-opacity'] }), 'Lift shaft wall hatch'),
        paint = drawingHatchPaint(layer, 'lift-shaft', 'hatch', frame.pixelsPerMillimetre,
          { fill: frame.pens.paper, fillOpacity: 100, color: poche.fill, lineOpacity: 28, width: 0.13 }, 1, 1, project ? 'building' : null);
      for (const d of frame.liftWallFills) layer.append(svgElement('path', { d, ...paint, 'fill-rule': 'nonzero' }));
      layers.push(layer);
    }
    if (frame.cutFills.length && buildingFill > 0) {
      const fill = markSvgLayer(svgElement('g', poche), 'Cut fill');
      for (const d of frame.cutFills) fill.append(svgElement('path', { d, 'fill-rule': 'nonzero' }));
      layers.push(fill);
    }
    for (const [role, paths] of Object.entries(frame.detailCutFills ?? {})) {
      if (!paths.length) continue;
      const opacity = basePoche['fill-opacity'] * (frame.detailCutOpacity?.[role] ?? 1);
      const fill = markSvgLayer(svgElement('g', { ...poche, 'fill-opacity': opacity }),
        (DRAWING_DETAIL_PENS[role]?.label ?? DRAWING_GRAFFITI_LABEL) + ' cut fill');
      for (const d of paths) fill.append(svgElement('path', { d, 'fill-rule': 'nonzero' }));
      layers.push(fill);
    }
    if (service.hasChildNodes()) layers.push(service);
    target.replaceChildren(...layers);
  }

  // Each view uses the same physical drawing units. The tile bounds crop its own wash and strokes.
  function floorView(frame, label, x = 0, y = 0, print = false, { colourOnly, mapBasis = frame.basis } = {}) {
    const { width, height, margin, drawingHeight, denominator } = frame;
    const tile = svgElement('svg', { x, y, width, height, viewBox: `0 0 ${width} ${height}` });
    const area = svgElement('svg', {
      x: margin,
      y: margin,
      width: width - margin * 2,
      height: drawingHeight,
      viewBox: `${margin} ${margin} ${width - margin * 2} ${drawingHeight}`,
      overflow: 'hidden'
    });
    renderPens(area, frame, false, colourOnly);
    const ink = sheetInk(frame.pens.paper),
      baseline = height - (print ? margin : Math.min(12, margin));
    const name = svgElement('text', {
      x: margin,
      y: baseline,
      fill: ink,
      'font-family': 'system-ui, sans-serif',
      'font-size': 11
    });
    name.textContent = print ? label : `${label} · 1:${denominator}`;
    if (print) tile.append(svgElement('rect', { width, height, fill: frame.pens.paper }));
    tile.append(area, name);
    if (print) {
      const indicator = svgElement('g', {
        fill: ink,
        'font-family': 'system-ui, sans-serif',
        'font-size': 11
      });
      drawScaleIndicator(indicator, denominator, width - margin, baseline, ink, mapBasis);
      tile.append(indicator);
    }
    return tile;
  }

  function renderFloorSheet(paper, camera) {
    const width = paper.width * DRAWING_PIXELS_PER_INCH,
      height = paper.height * DRAWING_PIXELS_PER_INCH,
      margin = (10 * DRAWING_PIXELS_PER_INCH) / 25.4,
      drawingHeight = height - margin * 3.2;
    const plans = floorPlans(),
      drawingWidth = width - 2 * margin;
    // Choose the grid that leaves the most room for each circular plan and its label.
    let columns = 1,
      bestSize = 0;
    for (let count = 1; count <= plans.length; count++) {
      const cellSize = Math.min(
        drawingWidth / count - 2 * DRAWING_TILE_MARGIN,
        drawingHeight / Math.ceil(plans.length / count) - DRAWING_TILE_RESERVED_HEIGHT
      );
      if (cellSize <= bestSize) continue;
      bestSize = cellSize;
      columns = count;
    }
    const rows = Math.ceil(plans.length / columns),
      region = {
        width: Math.floor(drawingWidth / columns),
        height: Math.floor(drawingHeight / rows)
      };
    let denominator = settings.scale;
    let cropped = false,
      populated = false, planCenter;
    const regionFills = [];
    const placement = floorSetPlacement();
    const tiles = plans.map(({ planes, label }, i) => {
      const frame = renderProjectDrawing(
        geometry,
        camera,
        planes,
        paper,
        denominator,
        settings.glazing,
        placement,
        settings.mode !== 'linework',
        settings.pens,
        { region, floorSet: true, cutFill: settings.cutFill, groundFill:settings.groundFill }
      );
      denominator = String(frame.denominator);
      planCenter ??= centreOfPlan(frame);
      cropped ||= frame.cropped;
      populated ||= frame.populated;
      regionFills.push(frame.exportFills);
      return floorView(
        frame,
        label,
        margin + (i % columns) * region.width,
        margin + Math.floor(i / columns) * region.height
      );
    });
    floorTiles.replaceChildren(...tiles);
    return {
      width,
      height,
      margin,
      drawingHeight,
      denominator,
      cropped,
      populated,
      regionFills,
      planCenter
    };
  }

  const moduleProgrammeName = slot => P[slot.p]?.name ?? 'Commercial';
  const moduleSheetFloor = slot => slot.pod ? -1 : slot.f;
  const moduleFloorName = (floor,model) => floor === -1 ? 'Firehall roof' : studyFloorName(floor,model);
  function modulePlanSlots(model) {
    const installed = model.slots.filter(slot =>
      !slot.blocked && !slot.siteCanalLookout && (slot.p !== EMPTY || slot.use === 'retail'));
    installed.sort((a,b)=>a.f-b.f || a.j-b.j);
    return installed.concat((model.marineHall?.roofModules ?? []).map((pod,index)=>({
      j:index,i:model.slotN*(model.layers.length+1)+index,f:1,p:FIREHALL,angle:0,pod
    })));
  }

  function renderModulePage(model,paper) {
    const slots = modulePlanSlots(model), floors = [...new Set(slots.map(moduleSheetFloor))],
      floor = $('drawingModulePlanFloor'), bay = $('drawingModulePlanBay'),
      floorSheet = settings.modulePlanLayout === 'floor';
    const selectedFloor = floors.includes(settings.modulePlanFloor) ? settings.modulePlanFloor : floors[0],
      candidates = slots.filter(slot=>moduleSheetFloor(slot)===selectedFloor),
      selected = candidates.find((slot) => slot.j === settings.modulePlanBay) ?? candidates[0];
    floor.replaceChildren(...floors.map(f=>new Option(moduleFloorName(f,model),String(f))));
    bay.replaceChildren(...candidates.map((slot)=>new Option(slot.pod?.programme ?? `Bay ${slot.j+1} · ${moduleProgrammeName(slot)}`,String(slot.j))));
    floor.disabled = !selected;
    bay.closest('label').hidden = floorSheet;
    bay.disabled = floorSheet || !selected;
    if (!selected) return null;
    floor.value = String(selectedFloor);
    bay.value = String(selected.j);
    const { balconies } = moduleExteriorDetails(model,model.seed),
      floorSet = floorSheet ? prepareModuleFloorSet(model,slots,balconies,paper) : null,
      plan = floorSet ? renderModuleFloorSheet(model,floorSet,floorSet.floors.get(selectedFloor))
        : renderModulePlan(model,selected,paper,balconies),
      { tile,vector,filename,denominator } = plan;
    const page = document.createElement('figure');
    page.className = 'lobby-axo-page';
    page.append(tile);
    return { preview:page,vector,filename,paper,floorSet,denominator };
  }

  function modulePlanGeometry(model,selected,balconies) {
    const firehall = Boolean(selected.pod), mesh = meshBuilder(),
      foot = firehall ? 0 : dockFootRadius(model), { angle,f } = selected,
      shell = firehall ? firehallRoofModuleShell(selected.pod,selected.j) : null,
      plan = furnishedModulePlan(model,selected,sourceAssignments,model.seed,balconies.has(selected.i),shell),
      materialColour = settings.mode === 'material' || settings.mode === 'combined',
      preview = {
        assignments: sourceAssignments,
        programColors: settings.mode === 'program' || settings.mode === 'combined',
        finishJoints: materialColour
      };
    drawFittedModule(mesh, selected, foot * Math.cos(angle), 0, foot * Math.sin(angle), preview, plan,
      { assembly:true, enclosure:true, interiors:true, planSymbols:true, chassisDepth:shell?.length,
        entryClosed:dockSealMode(model)!=='summer' });
    if (plan.balcony) drawModuleBalcony(mesh, model, selected, 0, null, false, plan);
    const camera = { az:angle+Math.PI/2,el:Math.PI/2 },
      title = firehall ? 'Marine firehall · Roof cassette' : `${studyFloorName(f,model)} · Bay ${selected.j+1} · ${moduleProgrammeName(selected)}`;
    const anchor = [foot*Math.cos(angle),0,foot*Math.sin(angle)];
    return { plan,foot,firehall,chassis:shell?.length ?? MODULE.depth,camera,title,anchor,
      geometry:drawingGeometry(mesh,model) };
  }

  function renderModulePlanFrame(drawing,paper,denominator,region,planCenter,previewWash = true) {
    return renderProjectDrawing(drawing.geometry,drawing.camera,[{ normal:[0,1,0],offset:modulePlanCutHeight() }],
      paper,denominator,false,{ ...centeredPlacement(),planCenter },settings.mode!=='linework',settings.pens,
      { cutFill:settings.cutFill,scales:LOBBY_DRAWING_SCALES,region,previewWash });
  }

  function renderModulePlan(model,selected,paper,balconies) {
    const drawing = modulePlanGeometry(model,selected,balconies),
      { plan,foot,firehall,chassis,title } = drawing, { angle,f } = selected,
      frame = renderModulePlanFrame(drawing,paper,settings.modulePlanScale),
      subtitle = `${plan.roomName} · Cut +${MODULE_PLAN_CUT_HEIGHT.toFixed(2)} m above finished floor`,
      tile = floorView(frame,title,0,0,true,{ mapBasis:null }),
      header = svgElement('text',{
        x:frame.margin,y:frame.margin-9,fill:sheetInk(frame.pens.paper),
        'font-family':'system-ui, sans-serif','font-size':11
      });
    header.textContent = subtitle;
    tile.children[1].append(modulePlanAnnotations(frame,plan,foot,angle,chassis,firehall));
    tile.append(header);
    tile.classList.add('drawing-sheet');
    tile.setAttribute('width', paper.width + 'in');
    tile.setAttribute('height', paper.height + 'in');
    tile.setAttribute('viewBox', paperViewBox(paper));
    tile.setAttribute('role', 'img');
    tile.setAttribute('aria-label', title + ' · ' + subtitle);
    return { tile,denominator:frame.denominator,vector:()=>vectorFloorPage(paper,frame,title+' · '+subtitle,tile),
      filename:()=>drawingFileName(['module-plan',firehall ? 'firehall-roof' : 'level-'+(f+1),
        'bay-'+(selected.j+1)],frame.denominator,model.seed) };
  }

  function prepareModuleFloorSet(model,slots,balconies,paper) {
    let measured = moduleFloorSet?.measured;
    if (!measured || measured.model !== model || measured.materialSignature !== materialSignature || measured.mode !== settings.mode) {
      const floors = new Map();
      let left = Infinity, rightEdge = -Infinity, near = Infinity, far = -Infinity;
      for (const slot of slots) {
        const floor = moduleSheetFloor(slot), drawing = modulePlanGeometry(model,slot,balconies),
          { right,up } = orbitBasis(drawing.camera);
        for (const point of drawing.geometry.points) {
          const offset = sub(point,drawing.anchor), x = dot(offset,right), y = dot(offset,up);
          left = Math.min(left,x);
          rightEdge = Math.max(rightEdge,x);
          near = Math.min(near,y);
          far = Math.max(far,y);
        }
        if (!floors.has(floor)) floors.set(floor,[]);
        floors.get(floor).push(slot);
      }
      const capacity = Math.max(...[...floors.values()].map(floor=>floor.length));
      // Keep the inventory and common fit, so other floors can build their meshes on demand.
      measured = {model,materialSignature,mode:settings.mode,floors,capacity,balconies,
        length:rightEdge-left,breadth:far-near,centre:[(left+rightEdge)/2,(near+far)/2]};
    }
    const {floors,capacity,length,breadth,centre} = measured,
      width = paper.width*DRAWING_PIXELS_PER_INCH, height = paper.height*DRAWING_PIXELS_PER_INCH,
      availableWidth = width-2*moduleFloorMargin,
      availableHeight = height-moduleFloorTop-moduleFloorMargin-28, gap = moduleFloorGap;
    let grid;
    for (const upright of [false,true]) {
      const [planWidth,planHeight] = upright ? [breadth,length] : [length,breadth];
      for (let columns=1;columns<=Math.min(capacity,Math.floor(availableWidth/54));columns++) {
        const rows = Math.ceil(capacity/columns), region = {
          width:Math.floor((availableWidth-(columns-1)*gap)/columns),
          height:Math.floor((availableHeight-(rows-1)*gap)/rows)
        };
        const scale = Math.min((region.width-2*DRAWING_TILE_MARGIN-4)/planWidth,
          (region.height-DRAWING_TILE_RESERVED_HEIGHT-4)/planHeight);
        if (!grid || scale>grid.scale) grid = {columns,rows,region,scale,upright};
      }
    }
    const fit = Math.ceil(1000*DRAWING_PIXELS_PER_INCH/(25.4*grid.scale)),
      denominator = settings.modulePlanScale === 'auto' ? fit : Math.max(fit,Number(settings.modulePlanScale));
    return moduleFloorSet = {model,measured,floors,paper,width,height,centre,grid,fit,denominator};
  }

  function renderModuleFloorSheet(model,set,members) {
    const { paper,width,height,grid,centre,denominator } = set,
      { columns,rows,region,upright } = grid,
      margin = moduleFloorMargin, top = moduleFloorTop, gap = moduleFloorGap,
      floor = moduleSheetFloor(members[0]), title = `${moduleFloorName(floor,model)} · Module cut plans`,
      ink = sheetInk(settings.pens.paper),
      annotations = markSvgLayer(svgElement('g',{fill:ink,'font-family':'system-ui, sans-serif'}),'Title and scale');
    function printLabel(group,value,x,y,size,weight=400) {
      const node = svgElement('text',{x,y,'font-size':size,'font-weight':weight});
      node.textContent = value;
      group.append(node);
    }
    printLabel(annotations,'Poly Nation',margin,margin,13,650);
    printLabel(annotations,title,margin,margin+25,22,650);
    printLabel(annotations,`${members.length} ${members.length===1 ? 'cassette' : 'cassettes'} · Cut +${MODULE_PLAN_CUT_HEIGHT.toFixed(2)} m above finished floor`,
      margin,margin+44,11);
    for (const y of [top-3,height-margin-16])
      annotations.append(svgElement('line',{ x1:margin,x2:width-margin,y1:y,y2:y,stroke:ink,'stroke-width':.55,opacity:.46 }));
    printLabel(annotations,`${floor===-1 ? 'Roof landing' : 'Dock entry'} at ${upright ? 'bottom' : 'left'}`,margin,height-margin,10);
    const scaleBar = svgElement('g',{'font-size':11});
    drawScaleIndicator(scaleBar,denominator,width-margin,height-margin,ink,null);
    annotations.append(scaleBar);

    const regions = members.map((slot,i)=>{
      const drawing = modulePlanGeometry(model,slot,set.measured.balconies),
        { right,up } = orbitBasis(drawing.camera),
        [cx,,cz] = drawing.anchor.map((coordinate,axis)=>coordinate+right[axis]*centre[0]+up[axis]*centre[1]),
        view = upright ? { ...drawing,camera:{ ...drawing.camera,az:drawing.camera.az+Math.PI/2 } } : drawing,
        frame = renderModulePlanFrame(view,paper,denominator,region,{x:cx,y:cz},false),
        area = svgElement('g',{}), column = i%columns, row = Math.floor(i/columns),
        x = margin+column*(region.width+gap), y = top+row*(region.height+gap),
        label = svgElement('g',{fill:ink,'font-family':'system-ui, sans-serif','data-module-bay':slot.j+1});
      renderPens(area,frame,false);
      const heading = slot.pod ? slot.pod.programme : `Bay ${slot.j+1} · ${moduleProgrammeName(slot)}`,
        labelX = frame.margin, labelY = region.height-18,
        labelSize = value=>Math.min(12,(region.width-labelX-frame.margin)/(value.length*.57));
      printLabel(label,heading,labelX,labelY,labelSize(heading),650);
      if (!slot.pod)
        printLabel(label,drawing.plan.roomName,labelX,labelY+14,Math.min(10,labelSize(drawing.plan.roomName)));
      const fills = frame.exportFills?.();
      return { source:area, makeFills:() => fills, label, placement:`translate(${x} ${y})`,
        crop:svgElement('rect',{x:frame.margin,y:frame.margin,width:region.width-2*frame.margin,height:frame.drawingHeight}) };
    });
    const tile = vectorPage(paper,{width,height,denominator},title,settings.pens.paper,annotations,regions);
    tile.dataset.moduleGrid = `${columns} × ${rows}`;
    tile.dataset.moduleOrientation = upright ? 'upright' : 'horizontal';
    tile.classList.add('drawing-sheet');
    tile.setAttribute('role','img');
    tile.setAttribute('aria-label',title);
    return {tile,denominator,vector:()=>tile.cloneNode(true),
      filename:()=>drawingFileName(['module-plans',moduleFloorName(floor,model)],denominator,model.seed) };
  }

  function modulePlanAnnotations(frame,plan,foot,angle,chassis,firehall) {
    const ink = sheetInk(frame.pens.paper),
      layer = markSvgLayer(svgElement('g',{'font-family':'system-ui, sans-serif'}),'Module dimensions and room key'),
      world = (across,along) => [(foot+along)*Math.cos(angle)-across*Math.sin(angle),0,
        (foot+along)*Math.sin(angle)+across*Math.cos(angle)],
      at = (across,along) => {
        const p = world(across,along);
        return [frame.originX+dot(p,frame.basis.right)*frame.scale,frame.originY-dot(p,frame.basis.up)*frame.scale];
      },
      [x0,y0] = at(-MODULE.width/2,0), [x1,y1] = at(MODULE.width/2,chassis);
    const label = (x,y,value,size=10,align='middle') => {
      const node = svgElement('text',{x,y,fill:ink,'font-size':size,'text-anchor':align});
      node.textContent = value;
      layer.append(node);
    };
    const line = (x,y,u,v) => layer.append(svgElement('line',{x1:x,y1:y,x2:u,y2:v,stroke:ink,'stroke-width':.65}));
    const datum = y0-34;
    line(x0,datum,x1,datum);
    for (const x of [x0,x1]) { line(x,datum-3,x,datum+9); line(x-2,datum+2,x+2,datum-2); }
    label((x0+x1)/2,datum-6,`${chassis.toFixed(2)} m chassis  ×  ${MODULE.width.toFixed(2)} m nominal width`);
    if (plan.retrofit) label((x0+x1)/2,y0-17,`${(plan.form.half*2).toFixed(2)} m reused shell`,9);
    if (plan.patio) label(at(0,plan.length+(chassis-plan.length)/2)[0],y0-17,'Outdoor terrace',9);

    for (const [i,{start,end}] of plan.zones.entries()) {
      const [x] = at(0,(start+end)/2), y = y1+16;
      line(x,y1+2,x,y-6);
      layer.append(svgElement('circle',{cx:x,cy:y,r:6.4,fill:frame.pens.paper,stroke:ink,'stroke-width':.65}));
      label(x,y+3.1,String(i+1),8);
    }
    label(x0,y1+40,firehall ? 'From roof landing' : 'From core corridor',9,'start');
    const left = Math.max(frame.margin+14,x0), roomWidth = frame.width-2*left,
      columns = roomWidth>=520 ? 3 : 2;
    for (const [i,zone] of plan.zones.entries())
      label(left+i%columns*roomWidth/columns,y1+58+Math.floor(i/columns)*15,
        `${i+1}   ${zone.label}   ·   ${(zone.end-zone.start).toFixed(2)} m`,9.5,'start');
    return layer;
  }

  function renderLobbyPages(paper) {
    const hubs = sourceModel.circulation.hubs
      .filter((hub) => hub.layout)
      .sort((a, b) => a.f - b.f || a.start - b.start);
    const views = settings.lobbyViews === 'both' ? ['axo', 'plan'] : [settings.lobbyViews],
      direction = settings.lobbyDirection === 'centre' ? 4 : settings.lobbyAzimuth,
      caption = compassPoints[direction],
      colourOnly = settings.lobbyRender === 'colour',
      hybrid = settings.lobbyRender !== 'linework';
    return hubs.flatMap((hub, index) => {
      const origin = hub.layout.origin,
        // The axis to the building centre defines south for this lobby.
        heading = origin ? Math.atan2(origin[1], origin[0]) : hub.layout.heading,
        az = heading + (direction * Math.PI) / 4,
        south = [-Math.cos(heading), 0, -Math.sin(heading)],
        level = studyFloorName(hub.f, sourceModel),
        names = hub.pair.map((program) => P[program].name).join(' + ');
      return views.map((view) => {
        const isPlan = view === 'plan',
          { geometry, labels } = lobbyDrawingGeometry(sourceModel, hub, state.seed, settings.lobbyContext, !isPlan),
          projection = isPlan
            ? `Plan · Local ${caption} at bottom`
            : `Axonometric · From local ${caption}`,
          title = `Lobby ${index + 1} · ${names}`,
          label = `${level} · ${projection}`,
          frame = renderProjectDrawing(
            geometry,
            { az, el: isPlan ? Math.PI / 2 : 0.7 },
            [],
            paper,
            'auto',
            false,
            centeredPlacement(),
            hybrid,
            settings.pens,
            { scales: LOBBY_DRAWING_SCALES, retainDepth: true }
          ),
          tile = floorView(frame, title, 0, 0, true, { colourOnly, mapBasis: null }),
          [, area, , indicator] = tile.children;
        tile.classList.add('drawing-sheet');
        tile.setAttribute('width', paper.width + 'in');
        tile.setAttribute('height', paper.height + 'in');
        tile.setAttribute('viewBox', paperViewBox(paper));
        tile.setAttribute('role', 'img');
        tile.setAttribute('aria-label', `${title} · ${label}`);
        tile.dataset.lobbyView = view;
        tile.dataset.lobbyDirection = caption;
        tile.dataset.lobbyAzimuth = az;
        const { width, height, margin, denominator } = frame,
          ink = sheetInk(frame.pens.paper),
          header = svgElement('text', {
            x: margin,
            y: margin - 9,
            fill: ink,
            'font-family': 'system-ui, sans-serif',
            'font-size': 11
          });
        indicator.prepend(
          drawingDirectionArrow(frame.basis, width - margin - 178, height - margin - 4, ink, south)
        );
        header.textContent = label;
        const roomLabels = markSvgLayer(
          svgElement('g', {
            fill: '#283e34',
            stroke: '#fffefa',
            'stroke-width': 2,
            'paint-order': 'stroke',
            'text-anchor': 'middle',
            'font-family': 'system-ui, sans-serif',
            'font-size': 10,
            'font-weight': 650
          }),
          'Programme labels'
        );
        for (const { point, label } of labels) {
          const x = frame.originX + dot(point, frame.basis.right) * frame.scale,
            y = frame.originY - dot(point, frame.basis.up) * frame.scale,
            depth = frame.depthAt(x, y);
          // Suppress a label if the other side of the lounge hides that patch of floor in an axo.
          if (depth - dot(point, frame.basis.back) > 0.08) continue;
          const note = svgElement('text', { x, y });
          note.textContent = label;
          roomLabels.append(note);
        }
        frame.depth = null;
        if (roomLabels.hasChildNodes()) area.append(roomLabels);
        tile.append(header);
        const filename = () => drawingFileName(['lobby-'+view,caption,'level-'+(hub.f+1),index+1],denominator);
        function vector() {
          return vectorFloorPage(paper, frame, title + ' · ' + label, tile);
        }
        const preview = document.createElement('figure'),
          button = document.createElement('button');
        preview.className = 'lobby-axo-page';
        button.type = 'button';
        button.textContent = 'Export SVG';
        button.setAttribute(
          'aria-label',
          `Export lobby ${index + 1} ${isPlan ? 'plan' : 'axonometric'} as SVG`
        );
        button.onclick = () =>
          downloadDrawingSVG(vector(),filename());
        preview.append(button, tile);
        return { preview, vector };
      });
    });
  }

  // Export the same section artwork used in the preview, including its current context opacity.
  function siteDrawingPreview(svg, title, index) {
    styleStudyVectors(svg);
    fitStudyPaper(svg,SITE_SECTION_PAPER,paperDimensions());
    const preview = document.createElement('figure'), button = document.createElement('button'), vector = () => svg.cloneNode(true);
    preview.className = 'lobby-axo-page';
    button.type = 'button';
    button.textContent = 'Export SVG';
    button.setAttribute('aria-label', `Export ${title} as SVG`);
    button.onclick = () => downloadDrawingSVG(vector(),drawingFileName(['site',title.split(' · ')[0],index+1],sheetScale([svg])));
    preview.append(button, svg);
    return { preview, vector };
  }

  // Give the wet floor its own drawing so the slips can be read as a plan beside the Firehall sections.
  function renderSiteSubgradePlan(study, index, offset = study.initial) {
    const { plan } = study, rinse = study.target === 'rinse' ? plan.rinseWells : null,
      bay = rinse ? null : plan.boatBay, paper = SITE_SECTION_PAPER,
      w = paper.width * DRAWING_PIXELS_PER_INCH, h = paper.height * DRAWING_PIXELS_PER_INCH,
      margin = 48, top = 142, ink = '#223b35', rule = '#9aaea1',
      title = rinse ? 'Infinite Rinse groundwater network' : bay ? 'Firehall · Below-grade plan' : 'Below-grade site plan',
      svg = studySVG(w, h, title),
      mesh = siteSubgradeCut(study, offset),
      geometry = drawingGeometry(mesh, sourceModel, {
        include: ({ layer }) => !/Ripples|Concrete_Details|Overhead_Crew_Connection/.test(layer)
      }),
      pens = drawingPens({ widths: [0.16], colors: ['#657971'] }),
      frame = renderProjectDrawing(geometry, SITE_SUBGRADE_CAMERA, [], paper, 'auto', false, centeredPlacement(), true, pens,
        { region: { width: w - 2 * margin, height: h - top - 91 }, scales: siteScales, previewWash: false }),
      tile = floorView(frame, '', margin, top), [area] = tile.children,
      colours = area.querySelector('[data-layer="Colour wash"]');
    colours.replaceChildren(...frame.exportFills().map(fill => drawingFillPath(fill)));
    markSvgLayer(colours, 'Colour fills');
    tile.replaceChildren(area);
    svg.classList.add('drawing-sheet');
    svg.setAttribute('width', paper.width + 'in');
    svg.setAttribute('height', paper.height + 'in');
    svg.setAttribute('font-family', 'system-ui, sans-serif');
    svg.dataset.siteSection = rinse ? 'groundwater-plan' : 'subgrade-plan';
    svg.dataset.siteParcel = '4';
    studyMark(svg, 'rect', { width: w, height: h, fill: '#ffffff' });
    svg.append(tile);
    const text = (x, y, content, size, options = {}) => studyMark(svg, 'text', { x, y, fill: ink, 'font-size': size, ...options }, content);
    text(margin, 40, 'POLY NATION  /  WEST VILLAGE  /  PARCEL 4', 15, { 'font-weight': 700, 'letter-spacing': 1.4 });
    text(w - margin, 40, 'PN–SI–' + String(index + 1).padStart(2, '0'), 16, { 'text-anchor': 'end' });
    text(margin, 78, title, 32, { 'font-weight': 680 });
    text(margin, 106, `Horizontal cut at ${siteSubgradeHeightLabel(offset)} relative to the ground floor.`, 15);
    for (const y of [125, h - 76]) studyMark(svg, 'line', { x1: margin, y1: y, x2: w - margin, y2: y, stroke: rule });
    const project = ([x, z]) => [frame.originX + dot([x, 0, z], frame.basis.right) * frame.scale,
      frame.originY - dot([x, 0, z], frame.basis.up) * frame.scale];
    if (rinse) {
      const annotation = points => points.map(project).map(point=>point.join(',')).join(' '),
        mark = (point,n) => {
          const [cx,cy] = project(point);
          studyMark(area,'circle',{cx,cy,r:10,fill:'#fff',stroke:ink,'stroke-width':1.1});
          studyMark(area,'text',{x:cx,y:cy+4,fill:ink,'font-size':11,'font-weight':700,'text-anchor':'middle'},String(n));
        },
        header = rinse.wellheads[Math.floor(rinse.wellheads.length/2)],
        service = [rinse.combine[0],rinse.combine[2]],
        rim = Array.from({length:97},(_,i)=>siteLine(plan.position,i*TAU/96)(sourceModel.R));
      studyMark(area,'polyline',{points:annotation(rim),fill:'none',stroke:'#bac2b7','stroke-width':1.2,'stroke-dasharray':'4 4'});
      studyMark(area,'polyline',{points:annotation([...rinse.wellheads]),fill:'none',stroke:'#467b83','stroke-width':2.6});
      studyMark(area,'polyline',{points:annotation([header,service]),fill:'none',stroke:'#467b83','stroke-width':2.6,'stroke-dasharray':'7 4'});
      const [tx,tz] = rinse.takeoff, [x,,z] = rinse.endpoint;
      studyMark(area,'polyline',{points:annotation([[tx,tz],service,[x,z]]),fill:'none',stroke:'#af785b','stroke-width':2.6});
      const keys = [[header,'North injection wells'],[service,'Lower-core recovery manifold'],[[x,z],'Riser to Infinite Rinse rooms']],
        monuments = plan.rinseMonuments;
      if (monuments?.feed.length) {
        const toPlan = path => path.map(([x,,z])=>[x,z]),
          chart = (points,style)=>studyMark(area,'polyline',{points:annotation(points),fill:'none',
            stroke:SITE_RINSE_BANK_FEED,'stroke-width':2.2,...style});
        chart(toPlan(monuments.header),{});
        chart(toPlan(monuments.feed.slice(0,2)),{'stroke-dasharray':'6 3'});
        const arrow = siteRinseFlowArrow(monuments.feed,21);
        if (arrow.length) chart(arrow,{});
        keys.push([toPlan(monuments.feed)[0],'North-bank in-pipes to the core']);
      }
      for (const [index,[point,label]] of keys.entries()) {
        mark(point,index+1);
        text(margin+index*285,h-49,String(index+1)+'   '+label,13);
      }
      text(margin,h-28,'Teal · treated-water injection   /   Indigo · river-side inflow   /   Terracotta · groundwater recovery   /   Dashed ring · core above',12);
    }
    if (bay && offset < 0) studyMark(area, 'polygon', { points: bay.connection.outline.map(project).join(' '),
      fill: 'none', stroke: ink, 'stroke-width': 1.5, 'stroke-dasharray': '4 3' });
    if (bay && plan.floor + offset > bay.deck) {
      const centerLane = bay.slipCenters[Math.floor(bay.slipCenters.length / 2)],
        labels = [
          [bay.point(bay.rim - bay.boat.length * 0.73, centerLane), 'Rescue boat slips'],
          [bay.point((bay.back + bay.quayBack) / 2, 0), bay.serviceFloor > bay.deck + 0.45 ? 'Quay stairs to crew level' : 'Service quay'],
          [bay.point(bay.end + 1.0, centerLane), bay.primaryCanal ? 'Launch into primary canal' : 'Launch into canal'],
          [bay.connection.outline.reduce(([atX, atZ], [x, z], _, points) => [atX + x / points.length, atZ + z / points.length], [0, 0]),
            offset < 0 ? 'Dashed outline · crew hallway above' : 'Ground-floor crew hallway']
        ];
      const marks = studyMark(area, 'g', { 'aria-label': 'Firehall plan locations' });
      markSvgLayer(marks, 'Firehall plan locations');
      for (const [i, [point, label]] of labels.entries()) {
        const [px, py] = project(point);
        studyMark(marks, 'circle', { cx: px, cy: py, r: 10, fill: '#fff', stroke: ink, 'stroke-width': 1.1 });
        studyMark(marks, 'text', { x: px, y: py + 4, fill: ink, 'font-size': 11, 'font-weight': 700, 'text-anchor': 'middle' }, String(i + 1));
        text(margin + (i % 2) * 277, h - 50 + Math.floor(i / 2) * 23, `${i + 1}   ${label}`, 13);
      }
    }
    if (bay) {
      // Locate the enlarged cut in the actual relationship between ring, crew hallway and canal.
      const insetSize = 252, left = w - margin - insetSize, insetTop = top + 33,
        [cx, cz] = plan.position, footprint = [...bay.outline, ...bay.clearance, ...(bay.workshop?.outline ?? [])],
        radius = Math.max(plan.radius, ...footprint.map(([x, z]) => Math.max(Math.abs(x - cx), Math.abs(z - cz)))) + 8,
        scale = insetSize / (2 * radius), centre = insetSize / 2,
        mapPoint = ([x, z]) => [centre - (x - cx) * scale, centre - (z - cz) * scale],
        path = points => 'M' + points.map(point => mapPoint(point).map(value => value.toFixed(1)).join(',')).join('L') + 'Z',
        locator = studyMark(svg, 'svg', { x: left, y: insetTop, width: insetSize, height: insetSize, overflow: 'hidden', 'data-site-locator': 'firehall' }),
        canal = plan.surface.proposed.filter(triangle => [[0, cx], [1, cz]].every(([axis, origin]) =>
          triangle.some(p => p[axis] <= origin + radius) && triangle.some(p => p[axis] >= origin - radius))),
        ring = [sourceModel.R, sourceModel.r].map(r => Array.from({ length: 96 }, (_, i) => {
          const angle = i * TAU / 96, reach = r === sourceModel.R ? coreBoundaryRadius(sourceModel, r, angle - plan.angle) : r;
          return [cx + reach * Math.cos(angle), cz + reach * Math.sin(angle)];
        }));
      text(left, insetTop - 12, 'Firehall and permanent ring', 14, { 'font-weight': 650 });
      studyMark(locator, 'rect', { width: insetSize, height: insetSize, fill: '#f4f5ef', stroke: rule });
      studyMark(locator, 'path', { d: canal.map(path).join(''), fill: '#b5d0d5' });
      studyMark(locator, 'path', { d: ring.map(path).join(''), fill: '#d6dfd5', 'fill-rule': 'evenodd', stroke: '#758b80' });
      studyMark(locator, 'path', { d: [bay.outline, bay.connection.outline, bay.workshop?.outline].filter(Boolean).map(path).join(''),
        fill: '#647e72', stroke: ink, 'stroke-width': 0.8 });
    }
    const indicator = studyMark(svg, 'g', { fill: ink, 'font-size': 13 });
    drawScaleIndicator(indicator, frame.denominator, w - margin, h - 37, ink, frame.basis);
    return siteDrawingPreview(svg, title, index);
  }

  // Put the north–south section line back on its mapped parcel for orientation.
  function renderSiteParcelLocator(svg, cut, left, top) {
    const width = 238, height = 150, padding = 16, parcel = cut.polygon,
      eastWest = parcel.map(([x]) => x), northSouth = parcel.map(([, z]) => z),
      minX = Math.min(...eastWest), maxX = Math.max(...eastWest),
      minZ = Math.min(...northSouth), maxZ = Math.max(...northSouth),
      scale = Math.min((width - 62) / (maxX - minX), (height - 55) / (maxZ - minZ)),
      x = value => left + width / 2 + ((minX + maxX) / 2 - value) * scale,
      y = value => top + 35 + (maxZ - value) * scale,
      group = studyMark(svg, 'g', { 'data-site-parcel-locator': '4', fill: '#223b35', 'font-size': 12 });
    studyMark(group, 'rect', { x: left, y: top, width, height, fill: '#fffdf8', stroke: '#a9b9b3' });
    studyMark(group, 'text', { x: left + padding, y: top + 20, 'font-weight': 650 }, 'Parcel 4 · Section locator');
    studyMark(group, 'polygon', {
      points: parcel.map(([a, b]) => `${x(a).toFixed(2)},${y(b).toFixed(2)}`).join(' '),
      fill: '#e8eee5', stroke: '#668074', 'stroke-width': 1
    });
    const north = left + width - padding, cutX = x(cut.cutX);
    studyMark(group, 'path', { d: `M${cutX} ${top + 29}V${top + height - 13}`, fill: 'none',
      stroke: '#223b35', 'stroke-width': 1.4, 'stroke-dasharray': '4 2' });
    studyMark(group, 'path', { d: `M${north} ${top + 69}v-20m-4 5 4-5 4 5`, fill: 'none', stroke: '#223b35' });
    studyMark(group, 'text', { x: north, y: top + 43, 'text-anchor': 'middle' }, 'N');
    studyMark(group, 'text', { x: cutX + 5, y: top + height - 5 }, 'Section');
  }

  // Show the foundation cutaway beside a small view of the building above it.
  function renderSiteFoundationAxo(study, context, scales, pale, index) {
    const paper = SITE_SECTION_PAPER, { plan, surface, canalDepth, registration, attractionCuts } = study,
      w = paper.width * DRAWING_PIXELS_PER_INCH, h = paper.height * DRAWING_PIXELS_PER_INCH,
      margin = 48, right = 1070, ink = '#223b35', rule = '#a9b9b3', top = 143,
      { mesh, reach } = siteFoundationAxo(sourceModel, plan, surface, canalDepth, registration, attractionCuts),
      layers = drawingGeometry(mesh, sourceModel, {
        include: ({ layer }) => !/^(Site_Foundation_Platform|Site_Atrium_)/.test(layer)
      }),
      crossing = plan.rows.find((row) => row.transfers.length),
      camera = { az: (crossing?.angle ?? plan.accessAngle) + 0.92, el: 0.46 },
      planes = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map((normal) => ({ normal, offset: reach })),
      pens = drawingPens({ mode: 'component', widths: [0.20, 0.16, 0.13], colors: ['#475851', '#526861', '#8b9489'],
        components: { core: 0, circulation: 1, docks: 0, modules: 1, rides: 1, site: 2 } }),
      frame = renderProjectDrawing(layers, camera, planes, paper, 'auto', false, centeredPlacement(), true, pens,
        { region: { width: right - margin - 24, height: h - 229 }, scales, previewWash: false }),
      overview = renderProjectDrawing(context, camera, [], paper, 'auto', false, centeredPlacement(), false, pale,
        { region: { width: w - right - margin, height: 350 }, scales }),
      main = floorView(frame, '', margin, top + 20), key = floorView(overview, '', right, top + 56),
      [area] = main.children, colours = area.querySelector('[data-layer="Colour wash"]'),
      title = 'Hybrid foundations · Cutaway axonometric', svg = studySVG(w, h, title);
    colours.replaceChildren(...frame.exportFills().map(fill => drawingFillPath(fill)));
    markSvgLayer(colours, 'Colour fills');
    main.replaceChildren(area);
    key.replaceChildren(key.children[0]);
    key.dataset.siteContext = 'inset';
    svg.classList.add('drawing-sheet');
    svg.setAttribute('width', paper.width + 'in');
    svg.setAttribute('height', paper.height + 'in');
    svg.setAttribute('font-family', 'system-ui, sans-serif');
    svg.dataset.siteSection = 'axo';
    svg.dataset.siteParcel = '4';
    studyMark(svg, 'rect', { width: w, height: h, fill: '#ffffff' });
    svg.append(main, key);
    const text = (x, y, content, size, options = {}) => studyMark(svg, 'text', {
        x, y, fill: ink, 'font-size': size, ...options
      }, content),
      scale = (view, end, baseline, north) => {
        const indicator = studyMark(svg, 'g', { fill: ink, 'font-size': 13 });
        drawScaleIndicator(indicator, view.denominator, end, baseline, ink, north ? view.basis : null);
      };
    text(margin, 40, 'POLY NATION  /  WEST VILLAGE  /  PARCEL 4', 15, { 'font-weight': 700, 'letter-spacing': 1.4 });
    text(margin, 78, title, 32, { 'font-weight': 680 });
    text(margin, 106, 'The ground and deck are cut away to expose the supporting walls, girders and piles.', 15);
    text(w - margin, 40, 'PN–SI–' + String(index + 1).padStart(2, '0'), 16, { 'text-anchor': 'end' });
    for (const y of [125, h - 65]) studyMark(svg, 'line', { x1: margin, y1: y, x2: w - margin, y2: y, stroke: rule });
    studyMark(svg, 'line', { x1: right - 12, y1: 142, x2: right - 12, y2: h - 86, stroke: rule });
    text(right + 8, top + 26, 'Building context', 16, { 'font-weight': 680 });
    scale(overview, w - margin, top + 394);
    const hasGradeLines = plan.foundationRings.some((ring) => ring.runs.length),
      legend = [
        ...(hasGradeLines || plan.perimeter.runs.length ? [['#b3b1a1', 'Concrete stem walls and piles']] : []),
        ...(mesh.groups.some(({ layer }) => layer === 'Site_Canal_Concrete_Walls') ? [['#b9bbb4', 'Concrete canal lining']] : []),
        ...(crossing ? [['#546e65', 'Canal transfer girders']] : []),
        ...(plan.mastRadius && !plan.mastCrossing ? [['#7f9185', 'Independent mast cap and piles']] : []),
        ...(plan.accesses.length ? [['#afb5a5', 'Step-free lobby walks']] : []),
        ...(plan.lowerRooms.length ? [['#ac8d6f', 'Dry lower-level programme']] : []),
        ...(plan.boatBay ? [['#c9c8bf', 'Firehall wing']] : []),
        ...(mesh.groups.some(({ layer }) => layer === 'Site_District_Paths') ? [['#afb5a5', 'Walking and cycling routes']] : []),
        ...(mesh.groups.some(({ layer }) => layer === 'Site_District_Pedestrian_Bridge_Decks') ? [['#edbc87', 'Pedestrian bridge deck']] : []),
        ...(mesh.groups.some(({ layer }) => layer === 'Site Bow River water') ? [['#4a939e', 'Modeled water']] : [])
      ];
    for (const [i, [fill, label]] of legend.entries()) {
      const y = top + 447 + i * 32;
      studyMark(svg, 'rect', { x: right + 8, y: y - 13, width: 16, height: 15, fill });
      text(right + 34, y, label, 15);
    }
    if (hasGradeLines) text(right + 8, top + 459 + legend.length * 32, 'Dashed lines mark local grade.', 14);
    text(margin, h - 38, `Ground floor ${(plan.floor + plan.terrain.datum).toFixed(2)} m  ·  Schematic foundation geometry`, 14);
    scale(frame, w - margin, h - 37, true);
    return siteDrawingPreview(svg, title, index);
  }

  // Unfold the actual retaining faces so the two site-specific messages stay legible at architectural drawing scale.
  function renderCanalLettering(study, index) {
    const pieces = study.mesh.parcelCanalArt?.filter(({ spec }) => spec.priority);
    if (!pieces?.length) return null;
    const paper = SITE_SECTION_PAPER, w = paper.width * DRAWING_PIXELS_PER_INCH,
      h = paper.height * DRAWING_PIXELS_PER_INCH, ink = '#223b35', rule = '#9aaea1', margin = 48,
      title = 'Canal bank elevations · Housing and Crowchild',
      svg = studySVG(w, h, title), denominator = 75, metre = DRAWING_PIXELS_PER_INCH / 0.0254 / denominator,
      text = (x, y, value, size, extra = {}) =>
        studyMark(svg, 'text', { x,y,fill:ink,'font-size':size, ...extra }, value);
    svg.classList.add('drawing-sheet');
    svg.setAttribute('width', paper.width + 'in');
    svg.setAttribute('height', paper.height + 'in');
    svg.dataset.siteSection = 'canal-lettering';
    svg.dataset.siteParcel = '4';
    studyMark(svg, 'rect', { width:w, height:h, fill:'#fff' });
    text(margin, 40, 'POLY NATION  /  WEST VILLAGE  /  PARCEL 4', 15, { 'font-weight':700, 'letter-spacing':1.4 });
    text(margin, 78, title, 32, { 'font-weight':680 });
    text(w-margin, 40, 'PN–SI–' + String(index+1).padStart(2,'0'), 16, { 'text-anchor':'end' });
    text(margin, 106, 'Painted canal faces near the core, viewed from the water.', 15);
    for (const y of [125,h-65]) studyMark(svg,'line',{ x1:margin,x2:w-margin,y1:y,y2:y,stroke:rule });
    const { finishes, graffitiOpacity, pens } = settings.drawingDetails,
      paintOpacity = finishes ? graffitiOpacity * pens.context.fillOpacity / 10000 : 0;

    for (const [i, piece] of pieces.entries()) {
      const { spec, run, center, width, art, surfaces } = piece, y = 443+i*409,
        left = center-width/2, right = center+width/2, horizontal = run.reverse ? -1 : 1,
        upper = Math.max(...art.flatMap(({ points }) => points.map(([,height]) => height))) + 0.44,
        toPaper = ([s,height]) => [margin+423 + horizontal*(s-center)*metre, y-(height-run.level)*metre],
        outline = points => points.map(p => toPaper(p).map(value => value.toFixed(2)).join(',')).join(' '),
        group = studyMark(svg,'g',{ 'data-canal-lettering':spec.title }),
        faces = surfaces.filter(face => face.to > left && face.from < right);
      for (const face of faces) {
        const a = Math.max(left,face.from), b = Math.min(right,face.to),
          top = s => Math.min(upper,face.top(s));
        studyMark(group,'polygon',{ points:outline([[a,run.level],[b,run.level],[b,top(b)],[a,top(a)]]),fill:'#b9bfbd' });
        studyMark(group,'polyline',{ points:outline([[a,run.level],[a,top(a)],[b,top(b)]]),fill:'none',stroke:'#7c8985','stroke-width':0.85 });
      }
      const paint = markSvgLayer(studyMark(group, 'g', { 'data-canal-graffiti': '', opacity: paintOpacity }), DRAWING_GRAFFITI_LABEL);
      for (const { points, color } of art) studyMark(paint, 'polygon', { points:outline(points), fill:color });
      studyMark(group,'polyline',{ points:outline([[left,run.level],[right,run.level]]),fill:'none',stroke:'#727f7b' });
      text(margin, y+34, (i+1) + '  ' + spec.title, 17, { 'font-weight':650 });
    }

    const parcel = westVillageParcel(study.registration), [x,z] = study.plan.position,
      positions = pieces.map(({ run, center }) => run.at(center,run.level)),
      minX = Math.min(x,...positions.map(([a])=>a))-52, maxX = Math.max(x,...positions.map(([a])=>a))+52,
      minZ = Math.min(z,...positions.map(([, ,b])=>b))-52, maxZ = Math.max(z,...positions.map(([, ,b])=>b))+52,
      mapLeft = w-520, mapTop = 206, mapSize = 445,
      scale = mapSize/Math.max(maxX-minX,maxZ-minZ),
      locator = ([a,b]) => [mapLeft+mapSize/2+((minX+maxX)/2-a)*scale,mapTop+mapSize/2+((minZ+maxZ)/2-b)*scale],
      planPoints = polygon => polygon.map(p => locator(p).map(v=>v.toFixed(2)).join(',')).join(' '),
      defs = studyMark(svg,'defs',{}), clip = studyMark(defs,'clipPath',{id:'canal-lettering-plan-crop'}),
      map = studyMark(svg,'g',{ 'clip-path':'url(#canal-lettering-plan-crop)' });
    studyMark(clip,'rect',{x:mapLeft,y:mapTop,width:mapSize,height:mapSize});
    studyMark(map,'rect',{x:mapLeft,y:mapTop,width:mapSize,height:mapSize,fill:'#f6f5ee'});
    studyMark(map,'polygon',{points:planPoints(parcel),fill:'#e6ebe0',stroke:'#7a8d81','stroke-dasharray':'5 4'});
    for (const triangle of study.plan.surface.proposed ?? [])
      studyMark(map,'polygon',{points:planPoints(triangle),fill:'#a6c7cd'});
    const [cx,cz] = locator([x,z]);
    studyMark(map,'circle',{cx,cy:cz,r:sourceModel.R*scale,fill:'#e7dbc4',stroke:'#536c60','stroke-width':1.6});
    for (const [i,[u,,v]] of positions.entries()) {
      const [a,b] = locator([u,v]);
      studyMark(map,'circle',{cx:a,cy:b,r:11,fill:ink});
      studyMark(map,'text',{x:a,y:b+4.5,fill:'#fff','font-size':13,'text-anchor':'middle','font-weight':700},String(i+1));
    }
    text(mapLeft,mapTop-15,'Plan locator',18,{'font-weight':650});
    const north = mapLeft+mapSize-35;
    studyMark(map,'path',{d:`M${north} ${mapTop+58}v-24m-4 6l4 -6l4 6`,fill:'none',stroke:ink});
    text(north,mapTop+27,'N',13,{'text-anchor':'middle'});
    drawScaleIndicator(studyMark(svg,'g',{ fill:ink,'font-size':13 }),denominator,w-margin,h-37,ink);
    return siteDrawingPreview(svg,title,index);
  }

  function renderSiteSections() {
    const study = siteWorkspace.sectionStudy(sourceModel, sourceAssignments);
    if (!study) return [];
    const contextLayers = /^(Core_L\d+_Slab|Facade_|Modules_L|Module_Balconies|Roof_(Public_Deck|Lift_|Commercial_Retail)|Atrium_(Glass|Roof_Ridge)|Swing_(Tower|Crown|Boarding)|Crane_(Traveling_Gantry|Roof_|Elevated_Runway|Moat_Runway)|Infinite_Rinse_Water_Slide|Site_District_Pumphouse_Theatre|Site_Firehall_(?:Roof_(?:Deck|Module_Assembly_Module_Skin|Module_Assembly_Module_Roof)|Boat_(?:Garage|Structure|Core_Joint|Floor_Plate)))/,
      bedLayer = /^Site (?:canal|moat) bed$/,
      { plan, mesh, structure, context, district, districtContext, canalDepth, dockStructure } = study, paper = SITE_SECTION_PAPER,
      geometry = drawingGeometry(mesh, sourceModel),
      marineGeometry = plan.boatBay && drawingGeometry(mesh, sourceModel, {
        include: ({ layer }) => layer.startsWith('Site_Firehall_') || layer.startsWith('Site_Canal_Concrete_') || bedLayer.test(layer)
      }),
      structureGeometry = drawingGeometry(structure, sourceModel, {
        include: ({ layer }) => bedLayer.test(layer) || !/^(?:Crane_Traveling_|Swing_Crown|Site terrain|Site (?:Bow|canal|moat|water))/.test(layer)
      }),
      contextGeometry = drawingGeometry(context, sourceModel, {
        include: ({ layer }) => contextLayers.test(layer)
      }),
      landmarkGeometry = district && drawingGeometry(districtContext, sourceModel),
      districtBuilding = district && drawingGeometry(context, sourceModel, {
        include: ({ layer }) => !layer.startsWith('Site_District_') && contextLayers.test(layer)
      }),
      cuts = siteSectionCuts(plan, dockStructure),
      contextTop = plan.foundation + contextGeometry.points.reduce((peak, point) => Math.max(peak, point[1]), 0),
      w = paper.width * DRAWING_PIXELS_PER_INCH, h = paper.height * DRAWING_PIXELS_PER_INCH,
      margin = 48, ink = '#223b35', rule = '#9aaea1', water = '#83afb8',
      scales = siteScales,
      pens = drawingPens({ mode: 'component', widths: [0.31, 0.20, 0.13], colors: ['#3b5c51', '#54574e', '#8a9790'],
        components: { core: 0, circulation: 0, docks: 1, modules: 2, rides: 2, site: 2 } }),
      pale = drawingPens({ widths: [0.14], colors: ['#abb2af'] }),
      landmarkPen = drawingPens({ widths: [0.16], colors: ['#58685e'] });
    if (district) {
      for (const [, , z] of landmarkGeometry.points) {
        district.from = Math.min(district.from, z - 10);
        district.to = Math.max(district.to, z + 10);
      }
      cuts.unshift(district);
    }
    // A shared camera and station datum align the building, terrain profile and water on each sheet.
    const sections = cuts.map((cut, index) => {
      const { title, note, at, angle, from, to, kind } = cut, [cx, cz] = plan.position,
        loadPath = kind === 'structural-axis' || kind === 'structural-transfer', mast = kind === 'mast-foundation',
        marine = kind === 'boat-garage' || kind === 'boat-hall-cross', rinse = kind.startsWith('rinse-'),
        detail = ['canal-detail', 'canal-lookout', 'canal-lookout-open-air', 'canal-envelope', 'piled-detail', 'approach', 'boat-garage', 'boat-hall-cross', 'boat-core-joint', 'lower-programme'].includes(kind) || mast || rinse,
        district = kind === 'district',
        point = (station, height) => { const [x, z] = at(station); return [x - cx, height - plan.foundation, z - cz]; },
        along = [Math.cos(angle), 0, Math.sin(angle)], normal = [-along[2], 0, along[0]],
        stationOrigin = point(0, 0), offset = dot(stationOrigin, normal), plane = { normal, offset },
        longitudinalOffset = dot(stationOrigin, along),
        camera = { az: angle + Math.PI / 2, el: 0 },
        { profile, surfaces } = siteSectionGround(plan, cut, canalDepth),
        bottom = Math.min(...profile.map(([, y]) => y), plan.floor - 1.5, cut.bottom ?? Infinity) - (cut.belowGrade ?? 2.2),
        upper = cut.crown ?? plan.floor + Math.min(kind === 'canal-detail' ? 1.55 : 6.4,
          modelFloorPitch(sourceModel) * sourceModel.layers.length),
        landmarkTop = district ? landmarkGeometry.points.reduce((peak, [, y]) => Math.max(peak, y + plan.foundation), contextTop) : contextTop,
        focus = [from, to].flatMap((station) => [bottom, detail || loadPath ? upper : Math.max(upper, landmarkTop + 3)].map((y) => point(station, y))),
        drawingY = detail ? 414 : 142,
        region = { width: w - 2 * margin - (cut.notes ? 315 : cut.labels ? 280 : 0), height: h - drawingY - 65 },
        frame = renderProjectDrawing(marine ? marineGeometry : loadPath || mast || rinse || cut.elevatedArrival ? structureGeometry : geometry, camera, [
          plane, { normal, offset: offset - (cut.recede ?? (mast ? 2.5 : loadPath ? 3.8 : 5)), flip: true },
          { normal: along, offset: longitudinalOffset + to }, { normal: along, offset: longitudinalOffset + from, flip: true },
          { normal: [0, 1, 0], offset: upper - plan.foundation }
        ], paper, 'auto', false, centeredPlacement(), false, pens, {
          region, focus, cutFill: settings.cutFill, groundFill: 'none', waterFill: 'none', waterline: false, groundline: false,
          mastHatch: settings.mastHatch && !mast && !loadPath, buriedServices: rinse, interiorPoche: interiorPocheOptions(), scales
        }),
        tile = floorView(frame, '', margin, drawingY), area = tile.children[0],
        svg = studySVG(w, h, title), sheetNumber = 'PN–SI–' + String(index + 1).padStart(2, '0');
      tile.replaceChildren(area);
      svg.classList.add('drawing-sheet');
      svg.setAttribute('width', paper.width + 'in');
      svg.setAttribute('height', paper.height + 'in');
      svg.setAttribute('font-family', 'system-ui, sans-serif');
      svg.dataset.siteSection = cut.kind;
      svg.dataset.siteParcel = '4';
      studyMark(svg, 'rect', { width: w, height: h, fill: '#ffffff' });

      function project(view, station, height) {
        const xyz = point(station, height);
        return [view.originX + dot(xyz, view.basis.right) * view.scale, view.originY - dot(xyz, view.basis.up) * view.scale];
      }
      const coordinates = (pairs) => pairs.map(([station, y]) => project(frame, station, y)
          .map((value) => value.toFixed(2)).join(',')).join(' '),
        ground = studyMark(area, 'g', { 'data-printed-pens': '' }),
        contextFill = contextStyle().fillOpacity / 100,
        contextInk = contextStyle().lineOpacity / 100,
        soil = markSvgLayer(studyMark(ground, 'g', {}), 'Cut ground'),
        fill = hatchFill(soil, 'ground', settings.groundFill, frame.pixelsPerMillimetre);
      if (fill !== 'none')
        studyMark(soil, 'polygon', { points: coordinates([...profile, [to, bottom], [from, bottom]]), fill });
      if (surfaces.length) {
        const plain = settings.waterFill === 'none',
          waterLayer = markSvgLayer(studyMark(ground, 'g', {}), plain ? 'Water' : 'Water hatch'),
          fill = plain ? water : hatchFill(waterLayer, 'water', settings.waterFill, frame.pixelsPerMillimetre, true),
          pen = sectionSurfacePen('water');
        for (const surface of surfaces) studyMark(waterLayer, 'polygon', { points: coordinates(surface), fill,
          'fill-opacity': plain ? contextFill * settings.hatchStyle.water.fillOpacity / 100 : 1 });
        const surfacePath = drawingWaterlinePath(surfaces.map(surface =>
          surface.slice(0, 2).map(([station, y]) => project(frame, station, y))), frame.pixelsPerMillimetre);
        styleDrawingStroke(studyMark(waterLayer, 'path', { d: surfacePath, 'data-water-surface': '', fill: 'none', stroke: pen.color,
          'stroke-width': pen.width * frame.pixelsPerMillimetre, 'stroke-opacity': pen.opacity * contextInk }),'site');
      }
      const exposed = [], formed = [];
      for (let i = 1; i < profile.length; i++) {
        const a = profile[i - 1], b = profile[i], station = (a[0] + b[0]) / 2, [x, z] = at(station),
          wet = surfaces.some(([from, to]) => station >= from[0] && station <= to[0]),
          finished = siteTerrainHeight(plan.terrain, x, z),
          natural = siteTerrainHeight(plan.originalTerrain ?? plan.terrain, x, z),
          undisturbed = !wet && Math.hypot(x - cx, z - cz) > plan.radius + 0.6 && Math.abs(natural - finished) < 0.08,
          segment = [a, b].map(([at, y]) => project(frame, at, y));
        (undisturbed ? exposed : formed).push(segment);
      }
      const gradeEdge = markSvgLayer(studyMark(ground, 'g', {}), 'Grade edge'),
        exposedPath = drawingGroundlinePath(exposed, frame.pixelsPerMillimetre),
        groundPen = sectionSurfacePen('ground', projectPenWidths(frame.pens, frame.denominator)[frame.heaviest]),
        gradeStyle = { fill: 'none', stroke: groundPen.color,
          'stroke-width': groundPen.width * frame.pixelsPerMillimetre, 'stroke-opacity': groundPen.opacity * contextInk };
      if (exposedPath) styleDrawingStroke(studyMark(gradeEdge, 'path', { d: exposedPath, ...gradeStyle, 'data-exposed-ground': '' }),'site');
      const formedPath = (exposedPath ? formed : [...formed, ...exposed]).map(([a, b]) => `M${a.join(' ')}L${b.join(' ')}`).join('');
      if (formedPath) styleDrawingStroke(studyMark(gradeEdge, 'path', { d: formedPath, ...gradeStyle }),'site');

      if (district && cut.avenue !== null)
        studyMark(ground, 'polyline', { points: coordinates([cut.avenue - 6, cut.avenue, cut.avenue + 6].map((station) =>
          [station, siteTerrainHeight(plan.terrain, ...at(station)) + 0.05])), fill: 'none',
          stroke: settings.drawingDetails.pens.context.color,
          'stroke-width': (settings.drawingDetails.pens.context.width ?? 0.16) * frame.pixelsPerMillimetre,
          'stroke-opacity': contextLineOpacity(settings.drawingDetails.pens.context) });

      const text = (x, y, content, size, options = {}) => studyMark(svg, 'text', {
        x, y, fill: ink, 'font-size': size, ...options
      }, content);
      // Use an inset to locate the enlarged section in the full building.
      if (detail) {
        const overviewY = 134, overviewRegion = { width: w - 2 * margin - (cut.notes ? 315 : 0), height: drawingY - overviewY - 6 },
          overview = renderProjectDrawing(contextGeometry, camera, [], paper, 'auto', false, centeredPlacement(), false, pale,
            { region: overviewRegion, scales, ...(marine ? { focus: [...contextGeometry.points, ...focus] } : {}) }),
          view = floorView(overview, '', margin, overviewY), contextArea = view.children[0];
        view.replaceChildren(contextArea);
        view.dataset.siteContext = 'inset';
        svg.append(view);
        text(margin + 10, overviewY + 26, 'Building context · Dashed line marks the detail extent', 13, { 'font-weight': 650 });
        const indicator = studyMark(svg, 'g', { fill: ink, 'font-size': 12 });
        drawScaleIndicator(indicator, overview.denominator, margin + overviewRegion.width, drawingY - 27, ink);
        studyMark(svg, 'line', { x1: margin, y1: drawingY, x2: margin + overviewRegion.width, y2: drawingY, stroke: rule });
        const [a, y] = project(overview, from, plan.floor), [b] = project(overview, to, plan.floor),
          section = [a, b].sort((x, z) => x - z).map((x) => clamp(x, overview.margin, overview.width - overview.margin));
        studyMark(contextArea, 'line', { x1: section[0], x2: section[1], y1: y, y2: y,
          stroke: '#517970', 'stroke-width': 1.5, 'stroke-dasharray': '5 3' });
      } else {
        const visiblePlane = Math.abs(offset) > sourceModel.R + MODULE.depth ? [] : [plane],
          overview = renderProjectDrawing(district ? districtBuilding : contextGeometry, camera, visiblePlane, paper, frame.denominator, false,
            centeredPlacement(), false, pale, { region, focus }),
          contextLayer = floorView(overview, '').children[0];
        contextLayer.dataset.siteContext = 'overlay';
        area.prepend(contextLayer);
        // Keep projected site objects on their own adjustable layer behind the primary cut linework.
        if (district && landmarkGeometry.points.length) {
          const projected = renderProjectDrawing(landmarkGeometry, camera, [], paper, frame.denominator, false,
            centeredPlacement(), false, landmarkPen, { region, focus, buriedServices: false }),
            projectedLayer = floorView(projected, '').children[0];
          markSvgLayer(projectedLayer, 'Projected site context');
          projectedLayer.dataset.siteLandmarks = '';
          projectedLayer.setAttribute('opacity', settings.siteContextStrength / 100);
          area.prepend(projectedLayer);
        }
      }
      area.prepend(ground);
      svg.append(tile);
      if (cut.notes) {
        const panelX = w - margin - 285, gravity = '#98503b', lateral = '#336666';
        studyMark(svg, 'line', { x1: panelX - 15, y1: 153, x2: panelX - 15, y2: h - 90, stroke: rule });
        let noteY = 197;
        if (cut.keys?.length) {
          const legend = studyMark(svg, 'g', { 'data-section-key-legend': '' });
          studyMark(legend, 'text', { x: panelX, y: noteY, fill: ink, 'font-size': 15, 'font-weight': 650 }, 'Section key');
          for (const [i, [, , label]] of cut.keys.entries()) {
            noteY += 19;
            studyMark(legend, 'text', { x: panelX, y: noteY, fill: ink, 'font-size': 13 }, `${i + 1}  ${label}`);
          }
          noteY += 34;
        }
        for (const [heading, ...lines] of cut.notes) {
          text(panelX, noteY, heading, rinse ? 15 : 17, { 'font-weight': 650 });
          for (const [j, line] of lines.entries())
            text(panelX, noteY + (rinse ? 21 + 18 * j : 27 + 22 * j), line, rinse ? 13 : 14);
          noteY += rinse ? 24 + 18 * lines.length : 137;
        }
        if (cut.sources?.length) {
          text(panelX, noteY + 3, 'Sources', 14, { 'font-weight': 650 });
          for (const [i, [name, href]] of cut.sources.entries())
            studyMark(studyMark(svg, 'a', { href: new URL(href, document.baseURI).href }), 'text',
              { x: panelX, y: noteY + 25 + i * 20, fill: '#31584d', 'font-size': 12, 'text-decoration': 'underline' }, name);
        }
        for (const [i, [label, color]] of (cut.arrows?.length ? [['Gravity', gravity], ['Lateral force or uplift', lateral]] : []).entries()) {
          const y = h - 193 + i * 34;
          studyMark(svg, 'line', { x1: panelX, y1: y - 4, x2: panelX + 23, y2: y - 4, stroke: color, 'stroke-width': 2.5 });
          text(panelX + 32, y, label, 14);
        }
        const forceMarks = cut.arrows?.length && studyMark(area, 'g', { 'data-load-path': '' });
        for (const [a, b, type] of cut.arrows ?? []) {
          const [x1, y1] = project(frame, ...a), [x2, y2] = project(frame, ...b),
            angle = Math.atan2(y2 - y1, x2 - x1), fill = type === 'gravity' ? gravity : lateral,
            tip = [x2, y2], back = (angle) => [x2 - 9 * Math.cos(angle), y2 - 9 * Math.sin(angle)];
          studyMark(forceMarks, 'line', { x1, y1, x2, y2, stroke: fill, 'stroke-width': 2.1 });
          studyMark(forceMarks, 'polygon', { points: [tip, back(angle - 0.47), back(angle + 0.47)].map((p) => p.join(',')).join(' '), fill });
        }
      }
      if (cut.keys?.length) {
        const targets = studyMark(svg, 'g', { 'data-section-keys': '' });
        for (const [i, [station, height, label]] of cut.keys.entries()) {
          const [x, y] = project(frame, station, height), px = x + margin, py = y + drawingY,
            badgeY = py - 15, marker = studyMark(targets, 'g', { 'aria-label': label, role: 'img' });
          studyMark(marker, 'title', {}, label);
          studyMark(marker, 'line', { x1: px, y1: badgeY + 9, x2: px, y2: py, stroke: ink, 'stroke-width': 1 });
          studyMark(marker, 'circle', { cx: px, cy: badgeY, r: 9, fill: '#f8f8f0', stroke: ink, 'stroke-width': 1.25 });
          studyMark(marker, 'text', { x: px, y: badgeY + 4, fill: ink, 'font-size': 11, 'font-weight': 700,
            'text-anchor': 'middle' }, String(i + 1));
        }
      }
      for (const [station, height, label, dy = 0] of cut.labels ?? []) {
        const [x, y] = project(frame, station, height), py = y + drawingY, start = x + margin,
          end = Math.max(start + 40, w * 0.73);
        studyMark(svg, 'path', { d: `M${start} ${py}H${start + 10}L${start + 31} ${py + dy}H${end}`, fill: 'none', stroke: rule });
        text(end + 8, py + dy + 4, label, 13);
      }
      if (cut.clearance) {
        const { station, underside, height } = cut.clearance,
          [x, y] = project(frame, station, underside), [, base] = project(frame, station, plan.water.level),
          px = x + margin, top = y + drawingY, lower = base + drawingY;
        studyMark(svg, 'path', { d: `M${px} ${top}V${lower}M${px - 5} ${top}h10M${px - 5} ${lower}h10`,
          fill: 'none', stroke: ink, 'stroke-width': 1.25 });
        text(px + 9, (top + lower) / 2 + 5, `${height.toFixed(1)} m clear`, 15, { 'font-weight': 650 });
      }
      if (district) {
        const south = cut.avenue ?? cut.south,
          markers = [
            [south, siteTerrainHeight(plan.terrain, ...at(south)), cut.avenue === null ? 'S · Parcel 4 boundary' : 'S · 10 Avenue SW', 'start'],
            [cut.river, plan.water.level, 'Bow River · N', 'end']
          ];
        for (const [station, height, label, align] of markers) {
          const [x, y] = project(frame, station, height), px = x + margin, py = y + drawingY;
          studyMark(svg, 'line', { x1: px, y1: py - 3, x2: px, y2: py - 26, stroke: rule });
          text(px, py - 33, label, 14, { 'text-anchor': align, 'font-weight': 650 });
        }
        const parcelAxis = studyMark(svg, 'g', { 'data-site-parcel-span': '4' }),
          longest = cut.parcel.reduce((widest, span) => span[1] - span[0] > widest[1] - widest[0] ? span : widest);
        for (const span of cut.parcel) {
          const [a, y] = project(frame, span[0], bottom), [b] = project(frame, span[1], bottom),
            left = margin + Math.min(a, b), right = margin + Math.max(a, b), py = drawingY + y + 13;
          studyMark(parcelAxis, 'path', { d: `M${left} ${py - 6}v6H${right}v-6`,
            fill: 'none', stroke: '#547468', 'stroke-width': 1.3 });
          if (span === longest)
            studyMark(parcelAxis, 'text', { x: (left + right) / 2, y: py + 17, fill: ink, 'font-size': 13,
              'font-weight': 650, 'text-anchor': 'middle' }, `Parcel 4 · ${Math.round(span[1] - span[0])} m along cut`);
        }
        renderSiteParcelLocator(svg, cut, w - margin - 238, 149);
      }
      text(margin, 40, 'POLY NATION  /  WEST VILLAGE  /  PARCEL 4', 15, { 'font-weight': 700, 'letter-spacing': 1.4 });
      text(margin, 78, title, 32, { 'font-weight': 680 });
      text(margin, 106, note, 15);
      if (district) text(margin, 165, 'Site features beyond the cut are shown in projection.', 13);
      if (district && cut.avenue === null)
        text(margin, 145, 'The mapped 10 Avenue SW alignment lies outside this section line.', 13);
      text(w - margin, 40, sheetNumber, 16, { 'text-anchor': 'end' });
      for (const y of [125, h - 65]) studyMark(svg, 'line', { x1: margin, y1: y, x2: w - margin, y2: y, stroke: rule });
      const elevations = (marine ? `Crew quay ${(plan.boatBay.deck + plan.terrain.datum).toFixed(2)} m` :
        `Ground floor ${(plan.floor + plan.terrain.datum).toFixed(2)} m`) +
        (surfaces.length ? `  ·  District study water level ${(plan.water.level + plan.terrain.datum).toFixed(2)} m` : '');
      const key = [['Heavy line', '#3b5c51', 'Cut construction'], ['Fine line', '#797f79', 'Projection behind the cut'],
        ...(surfaces.length ? [['Fill', water, 'Water']] : []),
        ...(frame.concreteFills.length ? [[settings.cutFill ? 'Fill' : 'Fine line', settings.cutPoche.color,
          'Concrete lining · schematic invert', settings.cutPoche.opacity / 100]] : [])];
      for (const [i, [kind, color, label, fillOpacity = 1]] of key.entries()) {
        const x = margin + i * 195, y = h - 53;
        if (kind === 'Fill') studyMark(svg, 'rect', { x, y: y - 7, width: 16, height: 8, fill: color, 'fill-opacity': fillOpacity });
        else studyMark(svg, 'line', { x1: x, x2: x + 16, y1: y - 2, y2: y - 2,
          stroke: color, 'stroke-width': kind === 'Heavy line' ? 2.5 : 1 });
        text(x + 22, y, label, 11.5);
      }
      text(margin, h - 38, `${elevations}  ·  Schematic site grades`, 14);
      const indicator = studyMark(svg, 'g', { fill: ink, 'font-size': 13 });
      drawScaleIndicator(indicator, frame.denominator, w - margin, h - 37, ink);

      return siteDrawingPreview(svg, title, index);
    });
    const foundationTitle = 'Foundation and transfer plan',
      foundationSheet = studySVG(w, h, foundationTitle),
      foundationCut = cuts.find(cut => cut.kind === 'structural-transfer') ?? cuts.find(cut => cut.kind === 'structural-axis'),
      figure = structuralFoundationFigure({ ...sourceModel, sitePlan: plan }, foundationCut);
    foundationSheet.classList.add('drawing-sheet');
    foundationSheet.setAttribute('width', paper.width + 'in');
    foundationSheet.setAttribute('height', paper.height + 'in');
    foundationSheet.setAttribute('font-family', 'system-ui, sans-serif');
    foundationSheet.dataset.siteSection = 'foundation-plan';
    studyMark(foundationSheet, 'rect', { width: w, height: h, fill: '#fff' });
    studyMark(foundationSheet, 'text', { x: margin, y: 78, fill: ink, 'font-size': 32, 'font-weight': 680 }, foundationTitle);
    studyMark(foundationSheet, 'text', { x: margin, y: 108, fill: ink, 'font-size': 15 },
      'Parcel 4 · Fitted bearing centres, canal transfers and outboard runway supports');
    for (const [key,value] of Object.entries({ x: margin, y: 133, width: w - 2 * margin, height: h - 185 }))
      figure.setAttribute(key, value);
    foundationSheet.append(figure);
    sections.push(siteDrawingPreview(foundationSheet, foundationTitle, sections.length));
    sections.push(renderSiteSubgradePlan(siteWorkspace.subgradeStudy(sourceModel), sections.length));
    if (plan.rinseWells) sections.push(renderSiteSubgradePlan(siteWorkspace.subgradeStudy(sourceModel,'rinse'),sections.length));
    sections.push(renderSiteFoundationAxo(study, contextGeometry, scales, pale, sections.length));
    const lettering = renderCanalLettering(study, sections.length);
    if (lettering) sections.push(lettering);
    return sections;
  }

  // Generate the runway and handling sheets in stages so the document can update between views.
  async function renderCraneDocument(revision) {
    const target = $('documentPages'), feedback = $('craneSetStatus'),
      paper = CRANE_DRAWING_PAPER, outputPaper = paperDimensions(),
      width = paper.width * DRAWING_PIXELS_PER_INCH, height = paper.height * DRAWING_PIXELS_PER_INCH,
      margin = 48, ink = '#203a35', muted = '#4d655d', rule = '#a9b9b3',
      pens = drawingPens({
        mode: 'component', widths: [0.30, 0.28, 0.14, 0.18, 0.26],
        colors: ['#20564f', '#985324', '#899692', '#5792a3', '#254b76'],
        components: { docks: 0, modules: 1, core: 2, circulation: 3, rides: 4, site: 2 }
      }),
      view = { ...state, craneBearing: settings.craneBearing ?? state.craneBearing },
      current = () => revision === drawingRevision && !panel.hidden,
      step = () => new Promise((resolve) => setTimeout(resolve, 0));
    cranePages = [];
    target.replaceChildren();
    feedback.textContent = 'Preparing crane sheets…';
    const text = (svg, x, y, content, size, options = {}) => studyMark(svg, 'text', {
      x, y, fill: ink, 'font-size': size, ...options
    }, content);
    function sheet(title, subtitle, support, kind) {
      const number = `PN–CR–${String(cranePages.length + 1).padStart(2, '0')}`,
        svg = studySVG(width, height, `${title} · ${subtitle}`);
      svg.classList.add('drawing-sheet');
      svg.setAttribute('width', '17in');
      svg.setAttribute('height', '11in');
      svg.setAttribute('font-family', 'system-ui, sans-serif');
      svg.dataset.craneSupport = support;
      svg.dataset.craneView = kind;
      studyMark(svg, 'title', {}, `${number} · ${title}`);
      studyMark(svg, 'rect', { width, height, fill: '#ffffff' });
      text(svg, margin, 40, 'POLY NATION  /  MODULE HANDLING STUDIES', 15, { 'font-weight': 690, 'letter-spacing': 1.4 });
      text(svg, margin, 78, title, 32, { 'font-weight': 690 });
      text(svg, margin, 106, subtitle, 15, { fill: muted });
      text(svg, width - margin, 40, number, 16, { 'text-anchor': 'end', 'font-weight': 650 });
      studyMark(svg, 'line', { x1: margin, x2: width - margin, y1: 125, y2: 125, stroke: rule });
      studyMark(svg, 'line', { x1: margin, x2: width - margin, y1: 901, y2: 901, stroke: rule });
      text(svg, margin, 929, `Design variation ${view.seed}  ·  ${sourceModel.layers.length} levels`, 14, { fill: muted });
      text(svg, width - margin, 929, 'Print at actual size', 14, { fill: muted, 'text-anchor': 'end' });
      return { svg, number, title };
    }
    function tile(svg, geometry, camera, { title, note, x, y, w, h, planes = [], focus, compass = false, scales }) {
      const frame = renderProjectDrawing(geometry, camera, planes, paper, 'auto', false, centeredPlacement(), false, pens,
        { region: { width: w, height: h - 65 }, focus, scales });
      const drawing = floorView(frame, '', x, y + 20), area = drawing.children[0];
      drawing.replaceChildren(area);
      studyMark(svg, 'rect', { x, y, width: w, height: h, fill: 'none', stroke: '#dce5df' });
      svg.append(drawing);
      text(svg, x + 13, y + 25, title, 17, { 'font-weight': 650 });
      const noteWidth = Math.floor((w - 180) / 6.4), rows = [''];
      for (const word of note.split(' ')) {
        const i = rows.length - 1, joined = rows[i] ? rows[i] + ' ' + word : word;
        if (joined.length > noteWidth && rows[i]) rows.push(word);
        else rows[i] = joined;
      }
      rows.forEach((row, i) => text(svg, x + 13, y + h - 18 - (rows.length - 1 - i) * 15, row, 13, { fill: muted }));
      const indicator = studyMark(svg, 'g', { fill: ink, 'font-size': 13 });
      drawScaleIndicator(indicator, frame.denominator, x + w - 14, y + h - 17, ink, compass ? frame.basis : null);
      if (!frame.populated) text(svg, x + 13, y + 52, 'No geometry in this view', 13, { fill: muted });
      return frame;
    }
    function cableCallout(svg, frame, bounds, point, label, detail, align) {
      const { x, y, w } = bounds, { originX, originY, basis, scale } = frame,
        px = x + originX + dot(point, basis.right) * scale,
        py = y + 20 + originY - dot(point, basis.up) * scale,
        left = align === 'start', textX = x + (left ? 13 : w - 13), from = x + (left ? 145 : w - 145),
        colour = pens.colors[4];
      studyMark(svg, 'line', { x1: from, x2: px, y1: py, y2: py, stroke: colour });
      studyMark(svg, 'circle', { cx: px, cy: py, r: 2.5, fill: '#ffffff', stroke: colour });
      text(svg, textX, py - 3, label, 13, { fill: colour, 'text-anchor': align, 'font-weight': 690 });
      text(svg, textX, py + 14, detail, 12, { fill: muted, 'text-anchor': align });
    }
    function add({ svg, number, title }) {
      styleStudyVectors(svg);
      fitStudyPaper(svg,paper,outputPaper);
      const preview = document.createElement('figure'), button = document.createElement('button'),
        vector = () => svg.cloneNode(true);
      preview.className = 'lobby-axo-page';
      button.type = 'button';
      button.textContent = 'Export SVG';
      button.setAttribute('aria-label', `Export ${number} as SVG`);
      button.onclick = () => downloadDrawingSVG(vector(),drawingFileName([number,svg.dataset.craneView,title],sheetScale([svg]),view.seed));
      preview.append(button, svg);
      cranePages.push({ vector });
      target.append(preview);
      feedback.textContent = `Preparing crane sheets… ${cranePages.length} ready`;
    }
    const columns = 2, gap = 18, panelWidth = (width - margin * 2 - gap) / columns, panelHeight = 358;
    const sequenceTile = (index) => ({
      x: margin + index % columns * (panelWidth + gap),
      y: 143 + Math.floor(index / columns) * (panelHeight + gap), w: panelWidth, h: panelHeight
    });
    try {
      const models = craneStudyModels(sourceModel, settings.craneSetSupport, view);
      for (const { model, settings: poseSettings, heading } of models) {
        const crane = model.crane, support = crane.runway, label = CRANE_RUNWAYS[support];
        await step();
        if (!current()) return;
        const overview = craneStudyGeometry(model, { ...poseSettings, craneStage: 'parked' }, false),
          bearing = craneDegrees(heading), elevation = { az: heading + Math.PI / 2, el: 0 };
        const views = [
          ['axo', 'Project axonometric', { az: heading + 1.08, el: 0.60 }],
          ['elevation', 'Project elevation', elevation]
        ];
        for (const [kind, title, camera] of views) {
          await step();
          if (!current()) return;
          const page = sheet(label, CRANE_STUDY_GUIDE[support], support, kind);
          tile(page.svg, overview, camera, {
            title, note: `Gantry parked at ${bearing}°  ·  Green shows the crane and runway`,
            x: margin, y: 143, w: width - 2 * margin, h: 736, compass: kind === 'axo',
            scales: [250, 500, 750, 1000, 1250, 2000, 2500, 5000]
          });
          add(page);
        }
        if (support === 'elevated') {
          const gate = model.plaza.arrivals[0]?.angle ?? crane.gateAngles[0], rideHeading = gate - 14.8 / crane.tower,
            trainScene = meshBuilder(), paint = rgb(cranePaint(sourceAssignments)),
            page = sheet('Caterpillar ride / Elevated runway', 'The traveling gantry pushes coupled cars above the public walk.', support, 'caterpillar');
          drawElevatedCraneRunway(trainScene, crane, paint, Infinity);
          drawElevatedArrivals(trainScene, model);
          drawCraneGantry(trainScene, crane, { angle: rideHeading, stage: 'caterpillar' }, paint);
          const geometry = drawingGeometry(trainScene, model, { component: craneStudyComponent }),
            train = craneStudyFocus(gate, crane.tower - 7, crane.tower + 7, -0.4, crane.groundRail + 6, 19),
            approach = craneStudyFocus(gate, Math.max(model.R, crane.tower - 21), model.plaza.arrivals[0]?.end ?? crane.tower + 18,
              -0.4, crane.groundRail + 6, 13);
          tile(page.svg, geometry, { az: gate + 0.24, el: 0.13 }, { ...sequenceTile(0), focus: train,
            title: 'Rise and dip above level rails', note: 'Articulated supports move the cabins above the bogies.' });
          tile(page.svg, geometry, { az: gate, el: Math.PI / 2 }, { ...sequenceTile(1), focus: train,
            title: 'Side-to-side motion', note: 'Cabins overhang the track as the bogies follow the twin rails.' });
          tile(page.svg, geometry, { az: gate + 0.8, el: 0.44 }, { ...sequenceTile(2), w: width - 2 * margin, focus: approach,
            title: 'Forecourt and entrance portal', note: 'The lobby axis continues from the outer court under the elevated track.' });
          add(page);
        }
      }
      const installation = models.find(({ bay }) => bay);
      if (installation) {
        const { model, settings: poseSettings, heading, bay } = installation, crane = model.crane,
          above = craneStudyUpperBay(model, bay), bearing = craneDegrees(heading),
          page = sheet('Module docking / Shared installation sequence',
            `All three crane options use this sequence  ·  Level ${bay.f + 1}, Bay ${bay.j + 1} at ${bearing}°  ·  ${above ? 'Occupied bay above' : 'Clear installation lane'}`,
            'shared', 'installation'),
          normal = [-Math.sin(heading), 0, Math.cos(heading)],
          planes = [{ normal, offset: 3.55 }, { normal, offset: -3.55, flip: true }],
          nearBay = { normal: [Math.cos(heading), 0, Math.sin(heading)], offset: model.R - 2.2, flip: true },
          elevation = { az: heading + Math.PI / 2, el: 0 };
        for (const [i, [stage, title, note]] of CRANE_STUDY_STAGES.entries()) {
          await step();
          if (!current()) return;
          const options = { ...poseSettings, craneStage: stage }, pose = moduleCranePose(model, crane, options),
            geometry = craneStudyGeometry(model, options, true, sourceAssignments), bounds = sequenceTile(i),
            showBoom = stage === 'insert',
            focus = craneStudyFocus(heading, model.R - 1.8, crane.tower + 0.8,
              Math.max(-1.3, pose.payloadY - (showBoom ? 1.6 : 4.5)),
              showBoom ? craneBoomCrown(crane) + 0.25 : pose.payloadY + 9.2),
            camera = showBoom ? { az: heading + 1.14, el: 0.16 }
              : i ? elevation : { az: heading + 1.08, el: 0.35 },
            frame = tile(page.svg, geometry, camera, { ...bounds, title: `${i + 1}. ${title}`, note, focus,
              planes: showBoom ? [...planes, nearBay] : planes,
              scales: showBoom ? [250, 500, 750, 1000, 1250, 2000] : undefined });
          if (showBoom) {
            const [inboard, outboard] = craneHoistStations(crane, pose), { jawHalfWidth } = craneCassetteRig(),
              { point } = craneFrame(null, heading);
            cableCallout(page.svg, frame, bounds, point(inboard.radius, jawHalfWidth, inboard.pinY),
              'Inboard pair', 'Reeled up to trolley', 'start');
            cableCallout(page.svg, frame, bounds,
              point(outboard.radius, -jawHalfWidth, (outboard.pinY + outboard.boomY) * 0.5),
              'Outboard pair', 'Still pinned to chassis', 'end');
          }
        }
        add(page);
      }
      const moat = models.find(({ model }) => model.crane.runway === 'moat');
      if (moat) {
        const { model, heading } = moat, crane = model.crane;
        const page = sheet('Moat drawbridge / Operating sequence',
          'The 10 m clear bascule closes to pedestrians before lifting. The gantry passes on the twin rails above the water.', 'moat', 'drawbridge'),
          axis = crane.gateAngles.reduce((nearest, angle) => angDist(angle, heading) < angDist(nearest, heading) ? angle : nearest),
          { inner, outer } = craneMoatBounds(crane), full = moatLiftFullyOpenAt(crane),
          focus = craneStudyFocus(axis, inner - 2.8, outer + 2.9, -1.2, 10.3, 5.8),
          stages = [
            [full + 24, 'Pedestrian crossing open', 'Leaf seated, approach barriers up.'],
            [full + 13, 'Approach barriers close', 'The leaf stays seated while pedestrian access closes.'],
            [full + 5, 'Counterweighted leaf rises', 'The 10 m deck rotates around its inner-bank hinge.'],
            [0, 'Gantry passes', 'The raised leaf leaves both rails clear.']
          ];
        for (const [i, [distance, title, note]] of stages.entries()) {
          await step();
          if (!current()) return;
          const mesh = meshBuilder(), angle = axis + distance / inner, paint = rgb(cranePaint(sourceAssignments));
          drawCraneMoat(mesh, model, crane, paint, angle, false);
          if (i === stages.length - 1) drawCraneGantry(mesh, crane, { angle, stage: 'parked' }, paint);
          const across = [-Math.sin(axis), 0, Math.cos(axis)], along = [Math.cos(axis), 0, Math.sin(axis)],
            planes = [{ normal: across, offset: 11 }, { normal: across, offset: -11, flip: true },
              { normal: along, offset: inner - 6, flip: true }, { normal: along, offset: outer + 6 },
              { normal: [0, 1, 0], offset: 10.3 }];
          const geometry = drawingGeometry(mesh, model, { component: craneStudyComponent });
          tile(page.svg, geometry, { az: axis + 0.91, el: 0.46 }, {
            ...sequenceTile(i), title: `${i + 1}. ${title}`, note, focus, planes
          });
        }
        add(page);
      }
      if (!current()) return;
      const available = settings.craneSetSupport === 'all' ? 3 : 1;
      feedback.textContent = !models.length ? 'The selected crane has no clear runway in this design.' :
        `${cranePages.length} sheets ready.` + (models.length < available ? ' Some crane options do not fit the current ring.' : '') +
        (!installation ? ' The installation sheet requires a clear dock on the selected level.' : '');
      $('printDocument').disabled = !cranePages.length;
    } catch (error) {
      console.error('Crane set render failed', error);
      if (current()) feedback.textContent = 'The crane set could not be prepared.';
    }
  }

  async function renderPhase3() {
    if (!sourceModel || generatePhase3Button.disabled) return;
    const revision = ++drawingRevision;
    const clearPreparation = trackPreparation(revision);
    const feedback = $('phase3DrawingStatus'), stage = $('drawingDocumentStage');
    const current = () => revision === drawingRevision && !panel.hidden && settings.document === 'phase3';
    generatePhase3Button.disabled = $('printDocument').disabled = true;
    phase3Pages = [];
    stage.scrollTop = 0;
    $('documentPages').replaceChildren();
    feedback.textContent = 'Preparing the Phase 3 packet…';
    try {
      // Give the toolbar time to show progress before fitting the site and building the sheets.
      await new Promise(resolve => setTimeout(resolve, 45));
      if (!current()) return;
      const site = siteWorkspace.phase3Plan(sourceModel);
      const pages = await buildPhase3DrawingSet(sourceModel, site, sourceAssignments, phase3Photos, renderPens, current,
        (ready, total) => { feedback.textContent = `Preparing the Phase 3 packet · ${ready} of ${total} sheets`; },
        { groundFill: settings.groundFill, waterFill: settings.waterFill, mastHatch: settings.mastHatch, detailSettings: settings.drawingDetails,
          waterHatch: settings.waterFill === 'none' ? null : layer => hatchFill(layer, 'water', settings.waterFill, 1) });
      if (!current()) return;
      phase3Pages = pages;
      pages.forEach(styleStudyVectors);
      showPhase3Paper();
      $('printDocument').disabled = $('phase3EvidenceFiles').disabled;
    } catch (error) {
      if (!current()) return;
      console.error('Phase 3 deliverables could not be prepared', error);
      feedback.textContent = 'The Phase 3 packet could not be prepared. Try generating it again.';
    } finally {
      clearPreparation();
      if (current()) generatePhase3Button.disabled = $('phase3EvidenceFiles').disabled;
    }
  }

  const phase3Output = paper => phase3Pages.map(page=>fitStudyPaper(applyMaterialIntensity(page.cloneNode(true)),PHASE3_PAPER,paper));
  function showPhase3Paper() {
    $('documentPages').replaceChildren(...phase3Output(paperDimensions()));
    $('phase3DrawingStatus').textContent = `${phase3Pages.length} sheets · ${selectedPaperLabel()}`;
  }

  async function render(revision, nativeSignal) {
    timer = 0;
    if (!sourceModel || panel.hidden) return;
    // Release superseded frames before allocating the buffers for the new sheet.
    rendered = null;
    sheetArtwork.replaceChildren();
    floorTiles.replaceChildren();
    lobbyPages = sitePages = cranePages = phase3Pages = [];
    $('documentPages').replaceChildren();
    modulePage = null;
    if (settings.document !== 'module-plans' || settings.modulePlanLayout !== 'floor') moduleFloorSet = null;
    if (settings.document || settings.detail) geometry = null;
    if (settings.document === 'cranes') {
      $('drawingDocumentStage').scrollTop = 0;
      return renderCraneDocument(revision);
    }
    const paper = paperDimensions();
    try {
      if (settings.document) {
        lobbyPages = settings.document === 'lobbies' ? renderLobbyPages(paper) : [];
        if (settings.document === 'module-plans') modulePage = renderModulePage(siteWorkspace.designModel(sourceModel), paper);
        const subgrade = settings.document === 'site-subgrade' ? siteWorkspace.subgradeStudy(sourceModel) : null;
        syncSiteSubgradeHeight(subgradeField, subgradeHeight, subgradeValue, subgrade, settings.subgradeOffset);
        sitePages = subgrade ? [renderSiteSubgradePlan(subgrade, 0, subgradeHeight.valueAsNumber)] :
          settings.document === 'site-sections' ? renderSiteSections() : [];
        let pages = settings.document === 'lobbies'
          ? lobbyPages.map(({ preview }) => preview)
          : settings.document === 'module-plans' ? (modulePage ? [modulePage.preview] : [])
            : siteDrawingDocument() ? sitePages.map(({ preview }) => preview)
              : drawingSetPages(settings.document, siteWorkspace.designModel(sourceModel), sourceAssignments);
        if (!modelPenDrawing() && !siteDrawingDocument()) {
          for (const page of pages) page.querySelectorAll('svg').forEach(styleStudyVectors);
          pages = schematicStudySheets(pages,paper);
        }
        $('printDocument').disabled = !pages.length;
        $('printModuleSet').disabled = !modulePage;
        moduleExport.disabled = !modulePage;
        if (modulePage) {
          const set = modulePage.floorSet, scale = ` · 1:${modulePage.denominator}${set ? ' across floors' : ''}`;
          $('drawingDocumentMeta').textContent =
            `${$('drawingModulePlanFloor').selectedOptions[0].text} · ${selectedPaperLabel()}${scale}`;
          if (set && settings.modulePlanScale !== 'auto' && set.denominator !== Number(settings.modulePlanScale))
            $('modulePrintStatus').textContent = `1:${settings.modulePlanScale} needs larger paper. The entire set fits at 1:${set.denominator}.`;
        }
        if (!pages.length) {
          const message = document.createElement('p');
          message.className = 'hint';
          message.textContent = settings.document === 'module-plans' ? 'This design has no installed enclosed modules.'
            : siteDrawingDocument() ? 'Load live terrain in Site to generate drawings for the current placement.'
              : 'No shared lobbies in this design. Set an Attract relationship in Massing to generate one where space allows.';
          pages.push(message);
        }
        $('documentPages').replaceChildren(...pages);
        $('drawingDocumentStage').scrollTop = 0;
        return;
      }
      const includeSite = sitePlacementVisible(), includeTerrain = siteTerrainVisible(),
        { winter } = siteWorkspace.renderConditions(),
        runway = settings.craneRunway === 'design' ? sourceModel.crane?.runway : settings.craneRunway,
        { ridePoses, drawingDetails } = settings, caterpillar = runway === 'elevated' && craneRideStage(state.craneStage),
        craneBearing = settings.craneBearing ?? (caterpillar ? craneTravelPreview().craneBearing : state.craneBearing),
        mode = `${settings.source}/${settings.mode}/${settings.modulePlans}/${settings.craneRunway}/${craneBearing}/${caterpillar}/${Object.values(ridePoses).join('/')}/${includeSite ? siteWorkspace.revision : 'building'}/${includeTerrain}/${settings.siteExtent}/${winter}/${drawingDetails.fitOut}/${drawingDetails.finishes}/${drawingDetails.entourage}`;
      if (!settings.detail && (!geometry || renderedGeometryMode !== mode)) {
        geometry = null;
        const view = {
          ...state,
          inspect: 0,
          grid: false,
          xray: false,
          showRooms: true,
          programEditing: false,
          supports: true,
          showFacade: true,
          showModules: true,
          showRoofDeck: true,
          roof: true,
          craneStage: caterpillar ? 'caterpillar' : 'parked',
          craneBearing
        };
        const preview = {
          assignments: sourceAssignments,
          view,
          structureView: false,
          planSymbols: true,
          drawingDetail: true,
          swingHeight: ridePoses.tower,
          furnishedModules: settings.modulePlans,
          craneSettings: view,
          programColors: settings.mode === 'combined' || settings.mode === 'program',
          atriumDetailed: settings.mode === 'material' || settings.mode === 'combined',
          finishJoints: settings.mode === 'material' || settings.mode === 'combined'
        };
        let model = sourceModel;
        if (settings.craneRunway !== 'design' && settings.craneRunway !== sourceModel.crane?.runway) {
          const { R, lobby, slots, feature } = sourceModel, crane = planModuleCrane(sourceModel, settings.craneRunway);
          model = { ...sourceModel, crane, plaza: designPlaza(R, lobby, slots, feature.climbing, crane) };
        }
        const placed = includeSite ? siteWorkspace.placedModel(model) : model,
          build = settings.source === 'build', layers = buildViewLayers();
        if (settings.modulePlans) layers.modules = true;
        let mesh = build
          ? buildAssemblyMesh(placed, layers, 0, preview)
          : buildMesh(placed, false, view, preview);
        if (winter) {
          // The drawing's building mesh is local. Site placement rotates and translates its snow along with the roofs.
          const snow = meshBuilder();
          drawSiteRoofSnow(snow, placed, { position: [0, 0], foundation: 0, angle: 0 }, sourceAssignments, view.seed, {
            modules: !build || (layers.modules && layers.moduleRoofs && (layers.facade || settings.modulePlans)),
            roof: !build || layers.slabs
          });
          for (const group of snow.groups) mesh.groups.push({ ...group, solid: mesh.solid.length + group.solid,
            lines: mesh.lines.length, glass: mesh.glass.length });
          for (const value of snow.solid) mesh.solid.push(value);
        }
        if (includeSite) mesh = siteWorkspace.composeDrawing(mesh, model, includeTerrain, settings.siteExtent, ridePoses, { separateContext: true });
        drawingPoseSource = {model:placed, stage:view.craneStage, paint:rgb(cranePaint(sourceAssignments)),
          site:mesh.drawingSitePose, bearing:craneBearing, poses:{...ridePoses}};
        geometry = drawingGeometry(mesh, sourceModel, { posePart: drawingPosePart, detailSettings: drawingDetails, consumeMesh: true });
        renderedGeometryMode = mode;
      }
      const camera = settings.detail ? null : viewCamera(),
        optics = !planeEditor && camera && sectionOptics(), lobby = !planeEditor && camera && focusedLobbyPlan(),
        clips = planeEditor ? [] : drawingClips(settings.planes);
      $('groundDrawing').disabled = Boolean(planeEditor) || !camera || Math.abs(Math.cos(camera.el)) <= 0.01;
      if (!allPlans()) floorTiles.replaceChildren();
      const nextFrame = settings.detail
        ? renderConnectionSheet(paper)
        : allPlans()
          ? renderFloorSheet(paper, camera)
          : renderProjectDrawing(
              geometry,
              camera,
              clips,
              paper,
              planeEditor ? 'auto' : settings.scale,
              settings.glazing,
              planeEditor ? centeredPlacement() : drawingPlacement(clips),
              !planeEditor && settings.mode !== 'linework',
              settings.pens,
              planeEditor ? { groundFill: 'none', waterFill: 'none', mastHatch: false, retainDepth: true }
                : { sectionLens: optics, focus: lobby ? lobbyPlanFrame(lobby, includeSite) : null,
                    cutFill: settings.cutFill, groundFill: settings.groundFill, buriedServices: !settings.planes.some(plane => plane.axis === 'vertical'),
                    interiorPoche: interiorPocheOptions(), retainDepth: true, nativeSignal }
            );
      const frame = nextFrame instanceof Promise ? await nextFrame : nextFrame;
      if (revision !== drawingRevision || panel.hidden) return;
      rendered = frame;
      // Older sheets store their pan in paper millimetres. Convert at the saved scale so
      // subsequent scale changes preserve the current crop.
      if (!planeEditor && rendered.scale && !settings.placement.modelUnits) {
        const metresPerMillimetre = DRAWING_PIXELS_PER_INCH / (25.4 * rendered.scale);
        settings.placement.x *= metresPerMillimetre;
        settings.placement.y *= metresPerMillimetre;
        settings.placement.modelUnits = true;
        saveDrawing();
      }
      const lobbyTitle = lobby && `Shared lobby plan · Level ${lobby.f + 1}`,
        { width, height, margin, denominator } = rendered,
        ruleY = height - margin * 1.8,
        textY = height - margin,
        viewLabel = planeEditor ? `Position cut in ${planeEditor}`
          : lobbyTitle ? lobbyTitle + (optics ? ` · ${optics.millimetres} mm` : '') : settings.detail
          ? CONNECTION_DETAIL_TITLES[settings.detail]
          : allPlans()
            ? 'Floor plans'
            : settings.view === 'aligned'
              ? optics ? `Section perspective · ${optics.millimetres} mm` : currentPlane()?.axis === 'vertical'
                ? 'Section'
                : 'Plan section'
              : $('drawingView').selectedOptions[0].text;
      sheet.setAttribute('viewBox', paperViewBox(paper));
      if (optics) sheet.dataset.sectionLens = optics.millimetres;
      else delete sheet.dataset.sectionLens;
      clipRect.setAttribute('x', margin);
      clipRect.setAttribute('y', margin);
      clipRect.setAttribute('width', width - margin * 2);
      clipRect.setAttribute('height', rendered.drawingHeight);
      content.removeAttribute('transform');
      paperLayer.replaceChildren(svgElement('rect', { width: '100%', height: '100%', fill: settings.pens.paper }));
      if (allPlans()) sheetArtwork.replaceChildren();
      else if (!settings.detail) renderPens(sheetArtwork, rendered, true);
      if (currentPlane()) syncOffset(currentPlane());
      syncPlanCoordinates(camera);
      footerRule.setAttribute('x1', margin);
      const sheetText = sheetInk(settings.pens.paper);
      footer.setAttribute('fill', sheetText);
      footerRule.setAttribute('x2', width - margin);
      footerRule.setAttribute('y1', ruleY);
      footerRule.setAttribute('y2', ruleY);
      footerTitle.setAttribute('x', margin);
      footerTitle.setAttribute('y', textY);
      const runwayLabel = !settings.detail && settings.craneRunway !== 'design'
        ? ` · ${CRANE_RUNWAYS[settings.craneRunway]}` : '';
      const siteLabel = includeTerrain && !settings.detail && settings.siteExtent !== 'building'
        ? settings.siteExtent === 'district' ? ' · West Village' : ' · Parcel 4' : '';
      footerTitle.textContent = 'Poly Nation · ' + viewLabel + siteLabel + runwayLabel;
      $('drawingPreviewTitle').textContent = viewLabel + siteLabel + runwayLabel;
      $('drawingPreviewMeta').textContent = planeEditor ? 'Uncut positioning view' : `${selectedPaperLabel()} · 1:${denominator}`;
      // Elevations and upright sections have an edge-on plan. Their footer only needs the scale.
      const mapBasis = camera && Math.abs(camera.el) > 0.01 ? orbitBasis(camera) : null;
      drawScaleIndicator(footerScale, denominator, width - margin, textY, sheetText, mapBasis);
      if (!planeEditor) syncPenScaleNote(denominator);
      exportButton.disabled = printButton.disabled = Boolean(planeEditor) || !rendered.populated;
      orbitButton.disabled = !drawingCanOrbit();
      $('printFloorSet').disabled = Boolean(planeEditor);
      resizePaperPreview();
      showStatus();
      if (posesTab.getAttribute('aria-selected') === 'true' && !posesTab.hidden) startDrawingPoses();
    } catch (error) {
      if (nativeSignal?.aborted || revision !== drawingRevision) return;
      console.error('Drawing render failed', error);
      status.textContent = 'The drawing could not be rendered.';
      if (settings.document) {
        lobbyPages = [];
        modulePage = null;
        $('printDocument').disabled = true;
        $('documentPages').textContent = 'The document could not be rendered.';
      }
    }
  }
  function showStatus() {
    status.textContent = interrupted
      ? 'Use Retry drawing to reopen the current sheet at its saved position.'
      : settings.detail
      ? '1:25 connection detail with enlarged exterior fittings. Uses the current Build dock structure and slab.'
      : placing
      ? 'Click the drawing to place the selected plane.'
      : planeEditor
      ? ''
      : rendered?.cropped && !rendered.populated && !allPlans()
        ? 'This crop is empty. Use Centre to keep the scale, or Fit to show the full drawing.'
      : rendered?.cropped
        ? allPlans()
          ? 'Some plans extend past their panels. Use Fit to scale the set.'
          : 'Drawing extends past the sheet. Drag to choose the part to export.'
        : exportButton.disabled
          ? 'The planes clip all the visible geometry.'
          : allPlans()
            ? 'Floor plans share a drawing scale.'
            : 'Drag to reposition. Double-click to orbit.';
  }
  // Defer rendering so a sequence of drawing control changes can share one redraw.
  function queueDrawing() {
    if (panel.hidden) return;
    closeDrawingOrbit();
    closeDrawingPoses();
    orbitButton.disabled = true;
    interrupted = false;
    $('drawingInterrupted').hidden = $('retryDrawing').hidden = true;
    saveDrawing();
    drawingRevision++;
    nativeDrawing?.abort();
    resetPrintPreparation();
    // A cancelled print may leave its SVGs mounted if the browser skips afterprint.
    clearPrintOutput();
    exportButton.disabled = printButton.disabled = true;
    $('printDocument').disabled = true;
    $('printModuleSet').disabled = true;
    moduleExport.disabled = true;
    $('modulePrintStatus').textContent = '';
    $('printFloorSet').disabled = true;
    clearTimeout(timer);
    timer = 0;
    // An A0 packet is an explicit snapshot of the design. Opening Drawings, restoring
    // a project, and editing the inputs only invalidate it, so they never build sheets.
    if (settings.document === 'phase3') {
      finishDrawing?.();
      finishDrawing = null;
      $('phase3DrawingStatus').textContent = phase3Pages.length
        ? 'Generate the packet again to include your changes.' : 'Generate the packet to preview or print the sheets.';
      rendered = geometry = null;
      modulePage = moduleFloorSet = null;
      lobbyPages = sitePages = cranePages = phase3Pages = [];
      sheetArtwork.replaceChildren();
      floorTiles.replaceChildren();
      $('documentPages').replaceChildren();
      generatePhase3Button.disabled = !sourceModel || $('phase3EvidenceFiles').disabled;
      return;
    }
    finishDrawing ??= appWork.begin('Preparing drawings…', () => {
      if (!settings.document) return sheet.getBoundingClientRect().height ? sheet : paperFrame;
      const stage = $('drawingDocumentStage');
      const visible = [...$('documentPages').querySelectorAll('.drawing-sheet')].find(page => {
        const bounds = page.getBoundingClientRect(), viewport = stage.getBoundingClientRect();
        return bounds.bottom > viewport.top && bounds.top < viewport.bottom;
      });
      return visible ?? stage;
    });
    timer = setTimeout(renderPending, 45);
  }
  async function renderPending() {
    const revision = drawingRevision, clearPreparation = trackPreparation(revision);
    const request = window.polyNationNativeDrawing ? new AbortController() : null;
    nativeDrawing?.abort();
    nativeDrawing = request;
    try {
      await render(revision, request?.signal);
    } finally {
      if (nativeDrawing === request) nativeDrawing = null;
      clearPreparation();
      if (revision === drawingRevision) {
        finishDrawing?.();
        finishDrawing = null;
      }
    }
  }
  $('retryDrawing').onclick = queueDrawing;
  const paperObserver = new ResizeObserver(() => {
    if (!panel.hidden) resizePaperPreview();
  });

  function close() {
    closeDrawingOrbit();
    closeDrawingPoses();
    // Cancel pending sheets and release preview vectors. Drawing choices and attached evidence stay in the tab.
    drawingRevision++;
    nativeDrawing?.abort();
    clearTimeout(timer);
    timer = 0;
    finishDrawing?.();
    finishDrawing = null;
    resetPrintPreparation();
    clearPrintOutput();
    paperObserver.disconnect();
    endPlaneEditor();
    stopPlacing();
    finishPlaneDrag(false);
    planeOverlay.setAttribute('hidden', '');
    planeControls.removeAttribute('transform');
    drag = null;
    sourceModel = geometry = rendered = drawingPoseSource = null;
    modulePage = moduleFloorSet = null;
    lobbyPages = sitePages = cranePages = phase3Pages = [];
    for (const output of [sheetArtwork, floorTiles, footerScale, $('documentPages')]) output.replaceChildren();
    clearProjectImages();
  }

  function syncOffset(plane) {
    const [min, max] = offsetLimits(plane);
    for (const input of [$('drawingPlaneOffset'), $('drawingPlaneMove')]) {
      input.min = min;
      input.max = max;
      input.value = plane.offset;
    }
    const elevation = $('drawingCutElevation');
    elevation.hidden = plane.axis !== 'horizontal';
    const height = planeHeight(plane), site = plane.axis === 'horizontal' && sitePlacementVisible() &&
      siteWorkspace.designModel(sourceModel).sitePlan;
    elevation.value = `${height.toFixed(2)} m from project datum` +
      (site ? ` · ${(site.terrain.datum+site.foundation+height).toFixed(2)} m elevation` : '');
    const location = $('drawingPlanes').querySelector(`[data-plane-location="${plane.id}"]`);
    if (location) location.textContent = drawingPlaneLocation(plane);
  }
  function drawingClips(planes) {
    return planes.map((plane) => ({
      normal: normalFor(plane),
      flip: plane.flip,
      offset: planeHeight(plane)
    }));
  }
  function drawingPlacement(clips) {
    if (!settings.placement.mastCenter) return settings.placement;
    const height = sourceModel.feature.ride.height;
    let low = 0, high = height;
    for (const {normal,offset,flip} of clips) {
      if (normal[1] !== 1) continue;
      if (flip) low = Math.max(low,offset);
      else high = Math.min(high,offset);
    }
    const y = low <= high ? (low+high)/2 : clamp(high,0,height);
    return {...settings.placement, modelAnchor:[0,y,0]};
  }
  function stopPlacing() {
    placing = false;
    $('placeDrawingPlane').setAttribute('aria-pressed', 'false');
    sheet.dataset.placing = 'false';
    drawPlaneGumball();
  }
  function syncPenScaleNote(denominator) {
    const pens = settings.pens;
    const widths = projectPenWidths(pens, denominator).map((width) => width.toFixed(2));
    $('drawingPenScaleNote').textContent = pens.adaptToScale
      ? `Your settings apply at 1:${DRAWING_PEN_REFERENCE_SCALE}. At 1:${denominator} the pens print at ${widths.join(' / ')} mm.`
      : 'Widths stay fixed on paper at every scale.';
  }

  // Rebuild the paired controls only when the pen set or assignment scheme changes.
  function syncPenControls() {
    const pens = settings.pens, modelPens = modelPenDrawing();
    for (const group of $('drawingStylePanel').querySelectorAll('[data-model-pens]')) group.hidden = !modelPens;
    $('drawingPenScopeNote').textContent = modelPens
      ? 'Shared across drawings. Section cuts use the heaviest pen.'
      : 'Pen settings apply to technical lines and vector diagrams.';
    $('drawingWeightScale').value = settings.weightScale;
    $('drawingWeightScaleValue').value = settings.weightScale + '%';
    $('drawingPenMode').value = pens.mode;
    $('drawingPenStyle').value = pens.style;
    $('drawingPaperColor').value = pens.paper;
    allDrawingInk.sync();
    $('drawingPenCount').value = pens.widths.length;
    $('drawingAdaptWeights').checked = pens.adaptToScale;
    $('drawingSilhouette').checked = pens.silhouette;
    $('drawingComponentOutlines').checked = pens.componentOutlines;
    const components = $('drawingPenComponents');
    components.hidden = !modelPens || pens.mode !== 'component';
    components.replaceChildren(
      ...Object.entries(DRAWING_COMPONENTS).map(([key, [name]]) => {
        const label = document.createElement('label'),
          select = document.createElement('select');
        label.className = 'drawing-view-field';
        select.setAttribute('aria-label', name);
        label.append(name, select);
        for (const [i, width] of pens.widths.entries())
          select.add(new Option(`Pen ${i + 1} · ${width.toFixed(2)} mm`, i));
        select.value = pens.components[key];
        select.onchange = () => {
          pens.components[key] = Number(select.value);
          queueDrawing();
        };
        return label;
      })
    );
    $('drawingPenWidths').replaceChildren(
      ...pens.widths.map((width, i) => {
        const row = document.createElement('div'),
          name = document.createElement('span'),
          number = document.createElement('input'),
          sample = document.createElement('span'),
          syncSample = () => {
            sample.style.color = pens.colors[i];
            sample.style.opacity = pens.opacities[i] / 100;
            sample.style.height = `${pens.widths[i] * 6}px`;
          },
          opacity = drawingOpacityInput(`Pen ${i + 1} opacity (%)`, () => pens.opacities[i], value => {
            pens.opacities[i] = value;
            syncSample();
            queueDrawing();
          });
        row.className = 'drawing-pen-row';
        name.className = 'drawing-pen-name';
        sample.className = 'drawing-pen-sample';
        sample.setAttribute('aria-hidden', 'true');
        name.append(`Pen ${i + 1}`, sample);
        syncSample();
        const color = drawingColourPicker(`Pen ${i + 1} colour`, {
          getColor: () => pens.colors[i],
          setColor: value => {
            pens.colors[i] = value;
            syncSample();
            queueDrawing();
          }
        });
        Object.assign(number, DRAWING_PEN_LIMITS, { type: 'number', value: width });
        number.setAttribute('aria-label', `Pen ${i + 1} width in millimetres`);
        number.onchange = () => {
          const next = clamp(Number.isFinite(number.valueAsNumber) ? number.valueAsNumber : pens.widths[i],
            DRAWING_PEN_LIMITS.min, DRAWING_PEN_LIMITS.max);
          number.value = pens.widths[i] = next;
          syncSample();
          for (const select of components.querySelectorAll('select'))
            select.options[i].textContent = `Pen ${i + 1} · ${next.toFixed(2)} mm`;
          queueDrawing();
        };
        row.append(name, number, color.control, opacity.input, color.panel);
        return row;
      })
    );
  }
  $('drawingWeightScale').oninput = event => {
    $('drawingWeightScaleValue').value = event.target.value + '%';
  };
  $('drawingWeightScale').onchange = event => {
    settings.weightScale = event.target.valueAsNumber;
    queueDrawing();
  };
  $('drawingPenMode').onchange = (event) => {
    settings.pens.mode = event.target.value;
    syncPenControls();
    queueDrawing();
  };
  $('drawingPenCount').onchange = (event) => {
    settings.pens = drawingPens({
      ...settings.pens,
      components: undefined,
      widths: DRAWING_PEN_PRESETS[Number(event.target.value)]
    });
    syncPenControls();
    queueDrawing();
  };
  $('drawingPenStyle').onchange = (event) => {
    settings.pens.style = event.target.value;
    queueDrawing();
  };
  $('drawingAdaptWeights').onchange = (event) => {
    settings.pens.adaptToScale = event.target.checked;
    queueDrawing();
  };
  $('drawingSilhouette').onchange = (event) => {
    settings.pens.silhouette = event.target.checked;
    queueDrawing();
  };
  $('drawingComponentOutlines').onchange = (event) => {
    settings.pens.componentOutlines = event.target.checked;
    queueDrawing();
  };
  $('drawingPaperColor').onchange = (event) => {
    settings.pens.paper = event.target.value;
    queueDrawing();
  };
  function syncSiteControl() {
    const detail = Boolean(settings.detail), loaded = siteWorkspace.hasTerrain;
    $('drawingSiteField').hidden = detail;
    $('drawingSite').disabled = detail || !loaded;
    $('drawingSite').checked = siteTerrainVisible();
    $('drawingSiteExtentField').hidden = detail || !siteTerrainVisible();
    $('drawingSiteExtent').value = settings.siteExtent;
    $('drawingSiteNote').hidden = detail || loaded;
  }

  function drawingPoseBearing() {
    const runway = settings.craneRunway === 'design' ? sourceModel?.crane?.runway : settings.craneRunway;
    return settings.craneBearing ?? (runway === 'elevated' && craneRideStage(state.craneStage)
      ? craneTravelPreview().craneBearing : state.craneBearing);
  }

  function syncPoseControls() {
    const loaded = siteWorkspace.hasTerrain, visible = siteTerrainVisible() && settings.siteExtent !== 'building';
    $('drawingCraneBearing').value = drawingPoseBearing();
    $('drawingCraneBearingValue').value = $('drawingCraneBearing').value + '°';
    for (const [ride,[id,,unit]] of Object.entries(ridePoseFields)) {
      $(id).value = settings.ridePoses[ride];
      $(id + 'Value').value = $(id).value + unit;
      $(id).disabled = ride !== 'tower' && !visible;
    }
    $('drawingSitePoseNote').hidden = visible || loaded;
    $('drawingSitePoseNote').textContent = 'Load West Village terrain in Site to pose the outdoor rides.';
    $('showDrawingSiteRides').hidden = visible || !loaded;
  }

  function defaultInspectorTab() {
    if (!settings.document) return settings.detail || settings.mode === 'linework' ? $('drawingViewTab') : $('drawingLayersTab');
    if (settings.document === 'site-sections') return $('drawingLayersTab');
    const documentControls = [...$('drawingDocumentControls').querySelectorAll('[data-drawing-document]')];
    return documentControls.some(group => group.dataset.drawingDocument === settings.document)
      ? $('drawingDocumentTab') : $('drawingSheetTab');
  }
  function syncInspector() {
    const documentMode = Boolean(settings.document),
      { paper, orientation, customPaper } = selectedFormat();
    $('drawingViewTab').hidden = $('drawingCutsTab').hidden = documentMode;
    $('drawingPosesTab').hidden = documentMode || Boolean(settings.detail);
    $('drawingDocumentTab').hidden = defaultInspectorTab().id !== 'drawingDocumentTab';
    $('drawingScaleField').hidden = documentMode && settings.document !== 'module-plans';
    $('drawingRenderingControls').hidden = documentMode && settings.document !== 'module-plans';
    const contrast = !settings.detail && (!documentMode || ['site-sections', 'lobbies', 'module-plans'].includes(settings.document));
    $('drawingLayersTab').hidden = !contrast;
    $('drawingGlazing').closest('label').hidden = documentMode;
    if (documentMode) $('drawingPlanCoordinates').hidden = true;
    $('drawingPaper').value = paper;
    $('drawingCustomPaper').hidden = paper !== 'custom';
    $('drawingOrientationField').hidden = paper === 'custom';
    if (paper === 'custom') {
      syncCustomPaperFields(customPaper);
      customPaperFieldUnit = customPaper.unit;
    }
    syncTilePrint();
    $('drawingOrientation').value = orientation;
    const scalePicker = $('drawingScale');
    scalePicker.querySelector('[data-orbit-scale]')?.remove();
    if (settings.scale !== 'auto' && !selectableScales.includes(Number(settings.scale))) {
      const custom = new Option(`1:${settings.scale}`,settings.scale);
      custom.dataset.orbitScale = '';
      scalePicker.add(custom);
    }
    scalePicker.value = settings.document === 'module-plans' ? settings.modulePlanScale
      : settings.detail ? '25' : settings.scale;
    $('drawingDocumentMeta').textContent = selectedPaperLabel();
    if (!rendered) $('drawingPreviewMeta').textContent = selectedPaperLabel();
    $('drawingDocumentStage').classList.toggle('drawing-single-document-page', settings.document === 'module-plans');
    if (inspectorTabs.querySelector('[aria-selected="true"]').hidden) showInspectorTab(defaultInspectorTab());
  }
  function drawingPlaneLocation(plane) {
    const position = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)} m`;
    return plane.axis === 'horizontal' ? `${position(planeHeight(plane))} from datum` :
      `${Math.round(planeAngle(plane) * 10) / 10}° · ${position(plane.offset)}`;
  }
  function canalSectionPreset() {
    const plan = sourceModel && siteWorkspace.hasTerrain && siteWorkspace.placedModel(sourceModel).sitePlan;
    const cut = plan && canalAtriumSectionCut(plan);
    return cut ? { cut, position: plan.position } : null;
  }
  function syncSettings() {
    syncSavedViews();
    if (!currentPlane()) settings.selected = settings.planes[0]?.id ?? null;
    const plane = currentPlane();
    if (!plane && settings.view === 'aligned') settings.view = 'axo';
    $('drawingView').value = settings.view;
    const documentMode = Boolean(settings.document);
    $('drawingDocument').value = settings.document;
    const phase3 = settings.document === 'phase3';
    const modulePlans = settings.document === 'module-plans';
    $('phase3DrawingControls').hidden = $('phase3DrawingStatus').hidden = generatePhase3Button.hidden = !phase3;
    $('siteDrawingControls').hidden = settings.document !== 'site-sections';
    if (settings.document !== 'site-subgrade' || !siteWorkspace.hasTerrain) subgradeField.hidden = true;
    $('drawingSiteContext').value = settings.siteContextStrength;
    $('drawingSiteContextValue').value = settings.siteContextStrength + '%';
    syncLobbyControls();
    $('modulePlanDrawingControls').hidden = !modulePlans;
    $('drawingModulePlanLayout').value = settings.modulePlanLayout;
    $('printModuleSet').hidden = $('modulePrintStatus').hidden = moduleExport.hidden = !modulePlans;
    $('printModuleSet').textContent = settings.modulePlanLayout==='floor' ? 'Print all module floor sheets' : 'Print all module plans';
    $('craneDrawingControls').hidden = settings.document !== 'cranes';
    $('drawingCraneSetSupport').value = settings.craneSetSupport;
    $('drawingMainStage').hidden = documentMode;
    $('drawingDocumentStage').hidden = !documentMode;
    if (documentMode) {
      const documentTitle = $('drawingDocument').selectedOptions[0].text;
      $('drawingDocumentTitle').textContent = phase3 ? 'Phase 3 deliverables' : documentTitle.split(' · ')[0];
    }
    syncInspector();
    const detail = Boolean(settings.detail);
    $('drawingDetail').value = settings.detail;
    $('drawingDetailNote').hidden = !detail;
    $('drawingDetailNote').textContent = detail
      ? DOCK_STRUCTURES[buildViewLayers().dockStructure].name
      : '';
    for (const id of [
      'drawingView',
      'drawingSource',
      'drawingModulePlans',
      'drawingCraneRunway',
      'drawingRendering',
      'drawingGlazing',
      'addDrawingPlane',
      'addDrawingPlanCut',
      'drawingScale',
      'fitDrawing'
    ])
      $(id).disabled = detail;
    $('drawingPlanes').hidden = detail;
    $('drawingNoPlanes').hidden = detail || settings.planes.length > 0;
    $('drawingSectionDetailNote').hidden = !detail;
    $('drawingCutStackNote').hidden = detail || settings.planes.length < 2;
    const canalCut = !documentMode && !detail && canalSectionPreset();
    $('drawingDockStairSection').disabled = $('drawingCrossCanalMastSection').disabled = !canalCut;
    $('drawingDockStairSectionNote').hidden = detail || Boolean(canalCut);
    const availableLobbies = sourceModel?.circulation.hubs.filter((hub) => hub.layout) ?? [];
    for (const id of ['drawingLobbyCut', 'drawingLobbyPlan']) {
      $(id + 'Field').hidden = detail;
      $(id).replaceChildren(
        new Option(availableLobbies.length ? 'Choose a shared lobby' : 'No shared lobbies in this design', ''),
        ...availableLobbies.map((hub) => new Option(
          `Level ${hub.f + 1} · ${hub.pair.map((p) => P[p].name).join(' + ')}`, lobbyKey(hub)))
      );
      $(id).disabled = !availableLobbies.length;
    }
    $('drawingSource').value = settings.source;
    $('drawingModulePlans').checked = settings.modulePlans;
    $('drawingCraneRunway').value = settings.craneRunway;
    syncSiteControl();
    syncPoseControls();
    $('drawingPlanSheet').value = settings.planSheet;
    syncHatchFields();
    $('drawingMastHatch').checked = settings.mastHatch;
    syncDrawingDetails();
    syncCompass();
    $('drawingRendering').value = settings.mode;
    $('drawingMaterialIntensity').value = settings.materialIntensity;
    $('drawingMaterialIntensityValue').value = settings.materialIntensity + '%';
    syncPenControls();
    $('drawingScale').disabled = detail && !documentMode;
    $('drawingGlazing').checked = settings.glazing;
    $('drawingPlaneFields').hidden = detail || !plane;
    $('drawingPlanes').replaceChildren(
      ...settings.planes.map((item, index) => {
        const row = document.createElement('div'),
          choose = document.createElement('button'), remove = document.createElement('button'),
          name = document.createElement('span'), location = document.createElement('small');
        row.className = 'drawing-plane-row';
        choose.type = remove.type = 'button';
        name.className = 'drawing-plane-name';
        name.textContent = `Plane ${index + 1} · ${item.axis === 'horizontal' ? 'Horizontal' : 'Vertical'}`;
        choose.setAttribute('aria-label', name.textContent);
        location.className = 'drawing-plane-location';
        location.dataset.planeLocation = item.id;
        location.textContent = drawingPlaneLocation(item);
        choose.append(name, location);
        choose.setAttribute('aria-pressed', String(item.id === settings.selected));
        choose.onclick = () => {
          if (currentPlane() === item) return;
          endPlaneEditor();
          settings.selected = item.id;
          stopPlacing();
          syncSettings();
          $('drawingPlaneAxis').focus();
          queueDrawing();
        };
        remove.textContent = '×';
        remove.setAttribute('aria-label', 'Remove plane ' + (index + 1));
        remove.onclick = () => {
          endPlaneEditor();
          settings.planes = settings.planes.filter((candidate) => candidate.id !== item.id);
          stopPlacing();
          syncSettings();
          $('addDrawingPlane').focus();
          queueDrawing();
        };
        row.append(choose, remove);
        return row;
      })
    );
    syncPlaneGumball();
    if (!plane) return;
    $('drawingSelectedPlane').textContent = `Plane ${settings.planes.indexOf(plane) + 1} geometry`;
    $('drawingPlaneOffsetLabel').textContent = plane.axis === 'horizontal' ? 'Height above datum (m)' : 'Offset (m)';
    $('alignDrawingPlane').textContent = plane.axis === 'horizontal' ? 'View cut plan' : 'View section';
    $('drawingPlaneAxis').value = plane.axis;
    $('drawingAngleField').hidden = plane.axis !== 'vertical';
    $('drawingFloorField').hidden = plane.axis !== 'horizontal';
    $('centerDrawingPlane').hidden = plane.axis !== 'vertical';
    $('drawingPlaneMove').setAttribute(
      'list',
      plane.axis === 'vertical' ? 'drawingCenterTick' : ''
    );
    $('drawingFloor').value = plane.floor == null ? '' : String(plane.floor);
    $('drawingPlaneAngle').value = Math.round(planeAngle(plane) * 10) / 10;
    $('flipDrawingPlane').checked = plane.flip;
    syncOffset(plane);
  }

  $('drawingView').onchange = (event) => {
    endPlaneEditor();
    settings.view = event.target.value;
    settings.orbitCamera = null;
    syncCompass();
    syncPlaneGumball();
    queueDrawing();
  };
  $('drawingOrbit').oninput = (event) => {
    settings.elevation = event.target.valueAsNumber;
    syncCompass();
    queueDrawing();
  };
  $('drawingSource').onchange = (event) => {
    settings.source = event.target.value;
    queueDrawing();
  };
  $('drawingModulePlans').onchange = (event) => {
    settings.modulePlans = event.target.checked;
    if (settings.modulePlans) {
      settings.view = 'plan';
      if (!allPlans() && !settings.planes.some((plane) => plane.axis === 'horizontal')) {
        const id = Math.max(0, ...settings.planes.map((plane) => plane.id)) + 1;
        settings.planes.push({
          id, axis: 'horizontal', floor: 0, offset: modulePlanCutHeight(buildStorey(sourceModel, 0).base),
          angle: 0, flip: false
        });
        settings.selected = id;
      }
      stopPlacing();
      syncSettings();
    }
    queueDrawing();
  };
  $('drawingCraneRunway').onchange = (event) => {
    settings.craneRunway = event.target.value;
    syncPoseControls();
    queueDrawing();
  };
  $('drawingCraneBearing').oninput = (event) => {
    $('drawingCraneBearingValue').value = event.target.value + '°';
    settings.craneBearing = event.target.valueAsNumber;
    poseSession?.viewer?.update(drawingPoseBearing(),settings.ridePoses);
  };
  $('drawingCraneBearing').onchange = (event) => {
    settings.craneBearing = event.target.valueAsNumber;
    updateDrawingPoses();
  };
  for (const [ride,[id,,unit]] of Object.entries(ridePoseFields)) {
    $(id).oninput = event => {
      $(id + 'Value').value = event.target.value + unit;
      settings.ridePoses[ride] = event.target.valueAsNumber;
      poseSession?.viewer?.update(drawingPoseBearing(),settings.ridePoses);
    };
    $(id).onchange = event => {
      settings.ridePoses[ride] = event.target.valueAsNumber;
      updateDrawingPoses();
    };
  }
  $('resetDrawingPoses').onclick = () => {
    settings.craneBearing = null;
    settings.ridePoses = drawingRidePoses();
    syncPoseControls();
    updateDrawingPoses();
  };

  function updateDrawingPoses() {
    if (!poseSession && posesTab.getAttribute('aria-selected') !== 'true') {
      queueDrawing();
      return;
    }
    saveDrawing();
    poseSession?.viewer?.update(drawingPoseBearing(),settings.ridePoses);
  }
  $('showDrawingSiteRides').onclick = () => {
    settings.siteTerrain = true;
    $('drawingSiteExtent').value = 'parcel';
    $('drawingSiteExtent').dispatchEvent(new Event('change'));
  };
  $('drawingSite').onchange = (event) => {
    settings.siteTerrain = event.target.checked;
    syncSettings();
    queueDrawing();
  };
  $('drawingSiteExtent').onchange = (event) => {
    settings.siteExtent = event.target.value;
    settings.scale = 'auto';
    settings.placement = centeredPlacement();
    syncSettings();
    queueDrawing();
  };
  document.addEventListener('west-village-change', (event) => {
    if (panel.hidden || interrupted) return;
    if (event.detail?.model && event.detail.model !== sourceModel) {
      openDrawingWorkspace(event.detail.model, sourceAssignments);
      return;
    }
    syncSettings();
    queueDrawing();
  });
  $('drawingDetail').onchange = (event) => {
    endPlaneEditor();
    settings.detail = event.target.value;
    stopPlacing();
    syncSettings();
    queueDrawing();
  };
  function selectDocument(documentName) {
    if (settings.document === documentName) return;
    endPlaneEditor();
    if (previewZoom !== 1) setPreviewZoom(1);
    if (documentName === 'phase3') {
      // The packet builds independent drawings from the current model.
      geometry = rendered = null;
    }
    settings.document = documentName;
    settings.savedViewName = '';
    stopPlacing();
    syncSettings();
    if ($('drawingStyleTab').getAttribute('aria-selected') !== 'true') showInspectorTab(defaultInspectorTab());
    queueDrawing();
  }
  $('drawingDocument').onchange = (event) => selectDocument(event.target.value);
  moduleExport.onclick = () => {
    if (modulePage) {
      const { vector, filename } = modulePage;
      downloadDrawingSVG(vector(),filename());
    }
  };
  $('drawingModulePlanLayout').onchange = event => {
    settings.modulePlanLayout = event.target.value;
    queueDrawing();
    syncSettings();
  };
  $('drawingModulePlanFloor').onchange = (event) => {
    settings.modulePlanFloor = Number(event.target.value);
    settings.modulePlanBay = null;
    queueDrawing();
  };
  $('drawingModulePlanBay').onchange = (event) => {
    settings.modulePlanBay = Number(event.target.value);
    queueDrawing();
  };
  subgradeHeight.oninput = () => {
    settings.subgradeOffset = subgradeHeight.valueAsNumber;
    subgradeValue.textContent = siteSubgradeHeightLabel(settings.subgradeOffset);
  };
  subgradeHeight.onchange = queueDrawing;
  generatePhase3Button.onclick = renderPhase3;
  function syncPhase3Photos(message = '') {
    const count = phase3Photos[$('phase3EvidenceCategory').value]?.length ?? 0;
    $('phase3ClearEvidence').disabled = !count;
    $('phase3EvidenceStatus').textContent = message || `${count} ${count === 1 ? 'photo' : 'photos'} in this category.`;
  }
  $('phase3EvidenceCategory').onchange = () => syncPhase3Photos();
  $('phase3EvidenceFiles').onchange = async (event) => {
    const input = event.target, files = [...input.files], category = $('phase3EvidenceCategory').value;
    input.value = '';
    if (!files.length) return;
    input.disabled = $('phase3EvidenceCategory').disabled = true;
    if (settings.document === 'phase3') queueDrawing();
    syncPhase3Photos('Adding photographs…');
    $('phase3ClearEvidence').disabled = true;
    const added = [];
    // Decode one original at a time. Phone photographs can each use tens of megabytes before resizing.
    for (const file of files) {
      try {
        added.push(await phase3ReadPhoto(file));
      } catch {
        // Keep valid evidence from the same selection when one file cannot be decoded.
      }
    }
    phase3Photos = { ...phase3Photos, [category]: [...(phase3Photos[category] ?? []), ...added] };
    input.disabled = $('phase3EvidenceCategory').disabled = false;
    syncPhase3Photos(added.length === files.length ? '' : `${added.length} of ${files.length} photos could be opened.`);
    if (settings.document === 'phase3') queueDrawing();
  };
  $('phase3ClearEvidence').onclick = () => {
    phase3Photos = { ...phase3Photos, [$('phase3EvidenceCategory').value]: [] };
    syncPhase3Photos();
    queueDrawing();
  };
  syncPhase3Photos();
  $('drawingSiteContext').oninput = (event) => {
    settings.siteContextStrength = event.target.valueAsNumber;
    $('drawingSiteContextValue').value = settings.siteContextStrength + '%';
    for (const layer of $('documentPages').querySelectorAll('[data-site-landmarks]'))
      layer.setAttribute('opacity', settings.siteContextStrength / 100);
    saveDrawing();
  };
  $('drawingCraneSetSupport').onchange = (event) => {
    settings.craneSetSupport = event.target.value;
    queueDrawing();
  };
  for (const [id, key] of [
    ['drawingLobbyDirection', 'lobbyDirection'],
    ['drawingLobbyViews', 'lobbyViews'],
    ['drawingLobbyRender', 'lobbyRender']
  ]) {
    $(id).onchange = (event) => {
      settings[key] = event.target.value;
      syncLobbyControls();
      queueDrawing();
    };
  }
  $('drawingLobbyContext').onchange = (event) => {
    settings.lobbyContext = event.target.checked;
    queueDrawing();
  };
  $('drawingPlanSheet').onchange = (event) => {
    settings.planSheet = event.target.value;
    stopPlacing();
    syncCompass();
    queueDrawing();
  };
  $('drawingRendering').onchange = (event) => {
    settings.mode = event.target.value;
    syncContrastControls();
    queueDrawing();
  };
  $('drawingMaterialIntensity').oninput = (event) => {
    settings.materialIntensity = event.target.valueAsNumber;
    $('drawingMaterialIntensityValue').value = settings.materialIntensity + '%';
    applyMaterialIntensity(panel);
    syncContrastControls();
    saveDrawing();
  };
  function changePaper(choice) {
    const before = paperDimensions(), format = readPaperFormat({ ...selectedFormat(), ...choice });
    if (settings.document) settings.documentFormats[settings.document] = format;
    else Object.assign(settings, format);
    const after = paperDimensions(),
      sameSize = Math.abs(before.width - after.width) < 1e-9 && Math.abs(before.height - after.height) < 1e-9;
    syncInspector();
    if (sameSize) {
      saveDrawing();
      if (!settings.document && rendered && !planeEditor)
        $('drawingPreviewMeta').textContent = `${selectedPaperLabel()} · 1:${rendered.denominator}`;
    } else if (settings.document === 'phase3') {
      saveDrawing();
      if (phase3Pages.length) showPhase3Paper();
    } else queueDrawing();
  }
  let customPaperFieldUnit = 'mm';
  $('drawingPaper').onchange = event => {
    const paper = event.target.value;
    if (paper !== 'custom') {
      changePaper({ paper });
      return;
    }
    const current = selectedFormat(), size = paperDimensions(current),
      customPaper = current.customPaper ?? { width: size.width * 25.4, height: size.height * 25.4,
        unit: paperSizes[current.paper]?.[3] === 'mm' ? 'mm' : 'in' };
    changePaper({ paper, customPaper });
  };
  $('drawingPaperUnits').onchange = event => {
    const current = selectedFormat().customPaper, factor = paperUnitFactor(customPaperFieldUnit),
      width = $('drawingCustomPaperWidth').valueAsNumber * factor,
      height = $('drawingCustomPaperHeight').valueAsNumber * factor;
    customPaperFieldUnit = event.target.value;
    syncCustomPaperFields({ width: Number.isFinite(width) ? width : current.width,
      height: Number.isFinite(height) ? height : current.height, unit: customPaperFieldUnit });
  };
  $('drawingCustomPaper').onsubmit = event => {
    event.preventDefault();
    const unit = $('drawingPaperUnits').value, factor = paperUnitFactor(unit);
    changePaper({ paper: 'custom', customPaper: {
      width: $('drawingCustomPaperWidth').valueAsNumber * factor,
      height: $('drawingCustomPaperHeight').valueAsNumber * factor,
      unit
    } });
  };
  $('drawingOrientation').onchange = event => changePaper({orientation:event.target.value});
  $('drawingScale').onchange = (event) => {
    if (settings.document === 'module-plans') settings.modulePlanScale = event.target.value;
    else settings.scale = event.target.value;
    queueDrawing();
  };
  $('drawingGlazing').onchange = (event) => {
    settings.glazing = event.target.checked;
    queueDrawing();
  };
  $('drawingCutFill').onchange = (event) => {
    settings.cutFill = event.target.checked;
    queueDrawing();
  };
  $('drawingMastHatch').onchange = (event) => {
    settings.mastHatch = event.target.checked;
    syncHatchFields();
    queueDrawing();
  };
  $('fitDrawing').onclick = () => {
    settings.scale = 'auto';
    $('drawingScale').value = settings.scale;
    settings.placement = centeredPlacement();
    queueDrawing();
  };
  $('centerDrawing').onclick = () => {
    settings.placement = centeredPlacement();
    if (settings.view !== 'aligned' || !selectedLobby(currentPlane())) settings.placement.mastCenter = true;
    queueDrawing();
  };
  $('groundDrawing').onclick = () => {
    settings.placement.y = 0;
    settings.placement.ground = true;
    queueDrawing();
  };
  function addDrawingCut(axis) {
    endPlaneEditor();
    const id = Math.max(0, ...settings.planes.map((plane) => plane.id)) + 1,
      horizontal = axis === 'horizontal',
      angle = Math.round((viewCamera().az * 180) / Math.PI);
    if (!settings.planes.length) settings.view = 'aligned';
    settings.planes.push({
      id,
      axis,
      offset: horizontal ? 1.2 : 0,
      angle: mod(angle, 360),
      flip: false
    });
    settings.selected = id;
    stopPlacing();
    syncSettings();
    $(horizontal ? 'drawingPlaneOffset' : 'drawingPlaneAngle').focus({ preventScroll: true });
    queueDrawing();
  }
  $('addDrawingPlane').onclick = () => addDrawingCut('vertical');
  $('addDrawingPlanCut').onclick = () => addDrawingCut('horizontal');
  function applyCanalSection(acrossMast) {
    const preset = canalSectionPreset();
    if (!preset) return;
    endPlaneEditor();
    const { cut, position } = preset,
      angle = acrossMast && sourceModel.seed === 609 ? 189
        : mod(Math.round((cut.angle * 180) / Math.PI) + (acrossMast ? 0 : 90), 360),
      [x, z] = cut.at(0), radians = angle * Math.PI / 180,
      offset = acrossMast ? 0 : Math.round(10 * (
        Math.cos(radians) * (x - position[0]) + Math.sin(radians) * (z - position[1])
      )) / 10,
      selected = currentPlane(),
      plane = selected ?? { id: Math.max(0, ...settings.planes.map((item) => item.id)) + 1 };
    if (!selected) settings.planes.push(plane);
    delete plane.lobbyKey;
    Object.assign(plane, { axis: 'vertical', angle, offset, floor: null, flip: false });
    settings.selected = plane.id;
    settings.view = 'aligned';
    settings.sectionProjection = 'orthographic';
    settings.siteTerrain = true;
    stopPlacing();
    syncSettings();
    queueDrawing();
  }
  $('drawingDockStairSection').onclick = () => applyCanalSection(false);
  $('drawingCrossCanalMastSection').onclick = () => applyCanalSection(true);
  function applyLobbyCut(key, axis) {
    const hub = sourceModel.circulation.hubs.find(
      (candidate) => candidate.layout && lobbyKey(candidate) === key
    );
    if (!hub) return;
    endPlaneEditor();
    const selected = currentPlane(),
      // Plan and section are alternative views of a lobby. Reuse their plane so they do not clip each other.
      existing =
        settings.planes.find((plane) => plane.lobbyKey) ??
        (selected?.axis === axis ? selected : null),
      plane = existing ?? { id: Math.max(0, ...settings.planes.map((item) => item.id)) + 1 },
      horizontal = axis === 'horizontal';
    if (horizontal || (plane.lobbyKey && plane.axis === 'horizontal')) {
      settings.scale = 'auto';
      settings.placement = centeredPlacement();
    }
    if (!existing) settings.planes.push(plane);
    Object.assign(plane, {
      axis,
      lobbyKey: key,
      offset: horizontal ? 1.7 : 0,
      floor: horizontal ? hub.f : null,
      flip: !horizontal && plane.axis === axis && Boolean(plane.flip)
    });
    plane.angle = horizontal ? 0 : planeAngle(plane);
    settings.selected = plane.id;
    settings.view = 'aligned';
    stopPlacing();
    syncSettings();
    queueDrawing();
  }
  $('drawingLobbyCut').onchange = (event) => applyLobbyCut(event.target.value, 'vertical');
  $('drawingLobbyPlan').onchange = (event) => applyLobbyCut(event.target.value, 'horizontal');

  $('drawingSectionProjection').onchange = (event) => {
    settings.sectionProjection = event.target.value;
    syncSectionView();
    queueDrawing();
  };
  $('drawingPerspectiveFade').oninput = (event) => {
    settings.perspectiveFade = event.target.valueAsNumber;
    syncPerspectiveFade();
    // SVG export copies these attributes. Keep the slider responsive without reprojecting the model.
    for (const stroke of sheetArtwork.querySelectorAll('[data-perspective-stroke]'))
      stroke.setAttribute('stroke-opacity', perspectiveOpacity() * Number(stroke.dataset.baseOpacity ?? 1));
    saveDrawing();
  };
  const lensSlider = $('drawingSectionLens');
  let lensPointer = false;
  lensSlider.onpointerdown = () => {
    lensPointer = true;
  };
  lensSlider.onpointercancel = lensSlider.onkeydown = () => {
    lensPointer = false;
  };
  function setLens(mm, moveSlider = true) {
    settings.sectionLens = clamp(Math.round(mm), 8, 200);
    $('drawingSectionLensNumber').value = settings.sectionLens;
    lensSlider.setAttribute('aria-valuetext', settings.sectionLens + ' millimetres');
    if (moveSlider) lensSlider.value = lensPosition(settings.sectionLens);
    queueDrawing();
  }
  lensSlider.oninput = () => setLens(lensMillimetres(lensSlider.valueAsNumber), false);
  lensSlider.onchange = () => {
    const position = lensSlider.valueAsNumber;
    const stop = SECTION_LENS_STOPS.find((mm) => Math.abs(lensPosition(mm) - position) <= 18);
    setLens(lensPointer && stop ? stop : lensMillimetres(position));
    lensPointer = false;
  };
  $('drawingSectionLensNumber').onchange = (event) => {
    setLens(
      Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : settings.sectionLens
    );
  };

  $('drawingPlaneAxis').onchange = (event) => {
    const plane = currentPlane();
    finishPlaneDrag(false);
    delete plane.lobbyKey;
    plane.axis = event.target.value;
    plane.floor = null;
    plane.offset = plane.axis === 'horizontal' ? 1.2 : 0;
    if (planeEditor) planeEditor = plane.axis === 'horizontal' ? 'elevation' : 'plan';
    syncSettings();
    queueDrawing();
  };
  $('drawingFloor').onchange = (event) => {
    const plane = currentPlane(),
      selected = event.target.value,
      floor = selected === '' ? null : Number(selected);
    if (plane.floor === floor) return;
    if (floor === null) plane.offset = planeHeight(plane);
    else if (plane.floor == null) plane.offset = settings.modulePlans ? MODULE_PLAN_CUT_HEIGHT : 1.5;
    if (plane.lobbyKey) {
      delete plane.lobbyKey;
      if (!planeEditor) settings.placement = centeredPlacement();
    }
    plane.floor = floor;
    syncSectionView();
    syncOffset(plane);
    updatePlaneDrawing();
  };
  $('centerDrawingPlane').onclick = () => movePlane(0);
  $('drawingPlaneAngle').onchange = (event) => {
    const plane = currentPlane(), entered = event.target.valueAsNumber;
    if (!Number.isFinite(entered)) {
      event.target.value = Math.round(planeAngle(plane));
      return;
    }
    delete plane.lobbyKey;
    plane.angle = mod(entered, 360);
    event.target.value = plane.angle;
    $('drawingLobbyCut').value = '';
    syncOffset(plane);
    updatePlaneDrawing();
  };
  function setPlaneOffset(plane, value) {
    if (Number.isFinite(value)) {
      const [min, max] = offsetLimits(plane);
      plane.offset = Math.round(clamp(value, min, max) * 10) / 10;
      if (plane.axis === 'vertical' && plane.lobbyKey && plane.offset !== 0) {
        plane.angle = planeAngle(plane);
        delete plane.lobbyKey;
      }
    }
  }
  function movePlane(value) {
    const plane = currentPlane();
    setPlaneOffset(plane, value);
    if (!plane.lobbyKey) $('drawingLobbyCut').value = '';
    syncOffset(plane);
    updatePlaneDrawing();
  }
  $('drawingPlaneMove').oninput = (event) => movePlane(event.target.valueAsNumber);
  let sliderPointer = false;
  $('drawingPlaneMove').onpointerdown = () => {
    sliderPointer = true;
  };
  $('drawingPlaneMove').onpointercancel = $('drawingPlaneMove').onkeydown = () => {
    sliderPointer = false;
  };
  $('drawingPlaneMove').onchange = (event) => {
    const plane = currentPlane();
    if (sliderPointer && plane.axis === 'vertical') {
      const reach = +event.target.max - +event.target.min;
      if (Math.abs(plane.offset) <= clamp((reach * 4) / event.target.clientWidth, 0.25, 2.5))
        movePlane(0);
    }
    sliderPointer = false;
  };
  $('drawingPlaneOffset').onchange = (event) => movePlane(event.target.valueAsNumber);
  $('flipDrawingPlane').onchange = (event) => {
    currentPlane().flip = event.target.checked;
    updatePlaneDrawing();
  };
  function alignDrawingPlane() {
    if (!currentPlane()) return;
    endPlaneEditor();
    stopPlacing();
    settings.view = 'aligned';
    syncSettings();
    queueDrawing();
    sheet.focus({ preventScroll: true });
  }
  $('alignDrawingPlane').onclick = $('previewDrawingSection').onclick = alignDrawingPlane;
  $('placeDrawingPlane').onclick = () => {
    placing = !placing;
    $('placeDrawingPlane').setAttribute('aria-pressed', String(placing));
    sheet.dataset.placing = String(placing);
    drawPlaneGumball();
    showStatus();
  };
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (poseSession) {
      event.preventDefault();
      finishPoses.click();
    } else if (orbitSession) {
      event.preventDefault();
      closeDrawingOrbit();
      orbitButton.focus({preventScroll:true});
    } else if (placing) {
      stopPlacing();
      showStatus();
    } else if (endPlaneEditor()) {
      syncSettings();
      queueDrawing();
      sheet.focus({ preventScroll: true });
    }
  });
  function moveDrawing(x, y) {
    if (!rendered?.scale) return;
    const metresPerMillimetre = DRAWING_PIXELS_PER_INCH / (25.4 * rendered.scale);
    const placement = settings.placement;
    if (!placement.mastCenter && !placement.modelAnchor && !placement.planCenter)
      placement.frameCenter = rendered.frameCenter;
    if (y && placement.ground && rendered.grounded) {
      // A vertical pan resumes free positioning from the visible ground-aligned frame.
      placement.y = (rendered.originY - rendered.centeredY) / rendered.scale;
      placement.ground = false;
    }
    placement.x += x * metresPerMillimetre;
    placement.y += y * metresPerMillimetre;
    queueDrawing();
  }
  function centreOfPlan(frame) {
    const {basis,scale,originX,originY,width,margin,drawingHeight} = frame,
      across = (width/2-originX)/scale, up = (originY-margin-drawingHeight/2)/scale;
    return {x:basis.right[0]*across+basis.up[0]*up,y:basis.right[2]*across+basis.up[2]*up};
  }
  function syncPlanCoordinates(camera) {
    const field = $('drawingPlanCoordinates'), plan = !planeEditor && camera?.el === Math.PI/2;
    field.hidden = !plan;
    if (!plan) return;
    const {x,y} = rendered.planCenter ?? centreOfPlan(rendered);
    $('drawingPlanX').value = x.toFixed(2);
    $('drawingPlanY').value = y.toFixed(2);
  }
  $('applyDrawingPlanCentre').onclick = () => {
    const x = $('drawingPlanX').valueAsNumber, y = $('drawingPlanY').valueAsNumber;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    settings.placement = {...centeredPlacement(),planCenter:{x,y}};
    queueDrawing();
  };
  for (const id of ['drawingPlanX','drawingPlanY']) $(id).onkeydown = event=>{
    if (event.key==='Enter') $('applyDrawingPlanCentre').click();
  };
  function sheetPoint(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(
      sheet.getScreenCTM().inverse()
    );
  }

  const planeControls = studyMark(planeOverlay, 'g', {}),
    planeFace = studyMark(planeControls, 'path', { class: 'drawing-plane-face' }),
    planeTrace = studyMark(planeControls, 'path', { class: 'drawing-plane-trace' }),
    planeDirection = studyMark(planeControls, 'path', { class: 'drawing-plane-direction' }),
    planeHandles = Object.fromEntries([
      ['move', 'M-6 0H6 M-3 -3l-3 3 3 3 M3 -3l3 3-3 3'],
      ['rotate', 'M5 -1A5.5 5.5 0 1 0 2 5 M2 -4l3 3 3-3']
    ].map(([action, d]) => {
      const handle = studyMark(planeControls, 'g', { 'data-plane-handle': action, role: 'slider', tabindex: 0 });
      studyMark(handle, 'circle', { r: 19, class: 'drawing-plane-handle-hit' });
      studyMark(handle, 'circle', { r: 11, class: 'drawing-plane-handle-body' });
      studyMark(handle, 'path', { d, class: 'drawing-plane-handle-icon' });
      handle.addEventListener('pointerdown', event => startPlaneDrag(event, action, handle));
      handle.addEventListener('keydown', event => nudgePlane(event, action));
      return [action, handle];
    }));
  const planeEditButtons = {
    plan: $('editDrawingPlaneInPlan'),
    elevation: $('editDrawingPlaneInElevation')
  };
  const planeEditingView = () =>
    !settings.document && !settings.detail && Boolean(currentPlane()) &&
    (Boolean(planeEditor) || ((settings.view === 'plan' || settings.view === 'elevation') && !allPlans()));

  function syncPlaneGumball() {
    const plane = currentPlane(), enabled = settings.planeGumball, view = planeEditor ?? settings.view;
    $('drawingPlaneEditor').hidden = !planeEditor;
    if (planeEditor) {
      sheet.dataset.planeEditor = planeEditor;
      $('previewDrawingSection').textContent = plane?.axis === 'horizontal' ? 'View cut plan' : 'View section';
      $('drawingPlaneEditorStatus').textContent = plane?.axis === 'horizontal' && planeEditor === 'plan'
        ? 'Open elevation to move this cut up or down.'
        : plane?.axis === 'horizontal' ? 'Drag the handle up or down to set the cut height.'
        : planeEditor === 'plan' ? 'Drag the arrows to move the cut, or the arc to turn it.'
        : 'Drag to move the cut. Use plan to position it against the floor layout.';
    } else delete sheet.dataset.planeEditor;
    $('drawingPlaneGumballField').hidden = !plane || Boolean(settings.detail);
    $('drawingPlaneGumball').checked = enabled;
    $('drawingPlaneGumballViews').hidden = !plane;
    for (const [projection, button] of Object.entries(planeEditButtons))
      button.setAttribute('aria-pressed', String(planeEditor === projection));
    const hint = $('drawingPlaneGumballHint');
    hint.hidden = !enabled || Boolean(planeEditor);
    hint.textContent = !planeEditingView() ? 'Choose plan or elevation to position the cut.'
      : plane.axis === 'horizontal' ? view === 'plan'
        ? 'Switch to elevation to move this floor cut.'
        : 'Drag the handle up or down to set the cut height.'
      : view === 'plan' ? 'Drag the arrow to move the cut or drag the arc to turn it.'
        : 'Drag to move the cut. Drag the arc left or right to turn it around the vertical axis.';
    drawPlaneGumball();
  }
  $('drawingPlaneGumball').onchange = event => {
    settings.planeGumball = event.target.checked;
    stopPlacing();
    syncPlaneGumball();
    saveDrawing();
  };
  function startPlaneEditor(view) {
    if (!currentPlane() || settings.detail || settings.document) return;
    if (previewZoom !== 1) setPreviewZoom(1);
    if (planeEditor !== view) {
      finishPlaneDrag(false);
      planeEditor = view;
      rendered = null;
      stopPlacing();
      syncSettings();
      queueDrawing();
    }
    toggleMobileInspector(false);
    sheet.scrollIntoView({ block: 'nearest' });
    sheet.focus({ preventScroll: true });
  }
  for (const [view, button] of Object.entries(planeEditButtons)) button.onclick = () => startPlaneEditor(view);
  function endPlaneEditor() {
    if (!planeEditor) return false;
    planeEditor = null;
    rendered = null;
    finishPlaneDrag(false);
    stopPlacing();
    syncPlaneGumball();
    return true;
  }
  $('exitDrawingPlaneEditor').onclick = () => {
    if (!endPlaneEditor()) return;
    syncSettings();
    queueDrawing();
    sheet.focus({ preventScroll: true });
  };
  function updatePlaneDrawing() {
    if (!planeEditor) {
      queueDrawing();
      return;
    }
    saveDrawing();
    syncPlaneGumball();
    showStatus();
  }

  function planeGumballPose(plane, frame, pivot) {
    const { basis: { right, up, back }, scale, originX, originY, width, margin, drawingHeight } = frame,
      normal = normalFor(plane), height = planeHeight(plane), vertical = plane.axis === 'vertical',
      project = point => [originX + scale * dot(point, right), originY - scale * dot(point, up)],
      across = (width / 2 - originX) / scale, rise = (originY - margin - drawingHeight / 2) / scale,
      middle = right.map((value, i) => value * across + up[i] * rise),
      signedDistance = height - dot(middle, normal);
    pivot ??= middle.map((value, i) => value + signedDistance * normal[i]);
    const u = vertical ? [-normal[2], 0, normal[0]] : [1, 0, 0],
      v = vertical ? [0, 1, 0] : [0, 0, 1],
      span = Math.min(width - 2 * margin, drawingHeight) * 0.43 / scale,
      corner = (a, b) => project(pivot.map((value, i) => value + span * (a * u[i] + b * v[i]))),
      corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)],
      projectedNormal = [dot(normal, right), -dot(normal, up)],
      visibleNormal = Math.hypot(...projectedNormal);
    return {
      pivot, center: project(pivot), corners, normal, visibleNormal,
      face: Math.abs(dot(normal, back)) > 0.045,
      moveAxis: visibleNormal < 0.18 ? [1, 0] : projectedNormal.map(value => value / visibleNormal)
    };
  }

  function drawPlaneGumball() {
    const plane = planeDrag?.preview ?? currentPlane(), frame = planeDrag?.frame ?? rendered,
      view = planeEditor ?? settings.view;
    const visible = (planeEditor || settings.planeGumball) && planeEditingView() && !placing && !orbitSession && !poseSession && !panel.hidden && frame?.basis;
    planeOverlay.toggleAttribute('hidden', !visible);
    if (!visible) return;
    const matrix = sheet.getScreenCTM(), screenScale = matrix && Math.hypot(matrix.a, matrix.b);
    if (!screenScale) return;
    const pivot = planeDrag?.action === 'move' ? planeDrag.pivot.map((value, i) =>
      value + (plane.offset - planeDrag.plane.offset) * planeDrag.normal[i]) : planeDrag?.pivot;
    const { center: [x, y], corners, face, moveAxis: [dx, dy], visibleNormal } =
        planeGumballPose(plane, frame, pivot),
      units = 1 / screenScale, sign = plane.flip ? 1 : -1,
      line = points => points.map(point => point.join(' ')).join('L'),
      [[ax, ay], [bx, by]] = corners,
      useDiagonal = corners.reduce((best, point) =>
        Math.hypot(point[0] - ax, point[1] - ay) > Math.hypot(best[0] - ax, best[1] - ay) ? point : best, [bx, by]);
    planeFace.setAttribute('d', face ? 'M' + line(corners) + 'Z' : '');
    planeTrace.setAttribute('d', face ? '' : 'M' + line([[ax, ay], useDiagonal]));
    const tip = [x + dx * 31 * units * sign, y + dy * 31 * units * sign],
      tail = [x + dx * 19 * units * sign, y + dy * 19 * units * sign],
      wings = [-1, 1].map(side => [tip[0] - (dx * sign + side * dy) * units * 5,
        tip[1] - (dy * sign - side * dx) * units * 5]);
    planeDirection.setAttribute('d', visibleNormal < 0.18 ? '' : 'M' + line([tail, tip]) + 'M' + line([wings[0], tip, wings[1]]));
    const move = planeHandles.move, rotate = planeHandles.rotate,
      vertical = plane.axis === 'vertical', [min, max] = offsetLimits(plane),
      heading = Math.atan2(dy, dx) * 180 / Math.PI;
    move.toggleAttribute('hidden', !vertical && view === 'plan');
    rotate.toggleAttribute('hidden', !vertical);
    move.setAttribute('transform', `translate(${x} ${y}) scale(${units}) rotate(${heading})`);
    move.setAttribute('aria-label', vertical
      ? visibleNormal < 0.18 ? 'Move the cut in depth' : 'Move the cut plane' : 'Move the cut height');
    move.setAttribute('aria-valuemin', min);
    move.setAttribute('aria-valuemax', max);
    move.setAttribute('aria-valuenow', plane.offset);
    move.setAttribute('aria-valuetext', `${plane.offset} metres`);
    const [rx, ry] = view === 'plan' ? [-dy * 44, dx * 44] : [42, -31];
    rotate.setAttribute('transform', `translate(${x + rx * units} ${y + ry * units}) scale(${units})`);
    rotate.setAttribute('aria-label', 'Rotate the vertical cut plane');
    rotate.setAttribute('aria-valuemin', 0);
    rotate.setAttribute('aria-valuemax', 359);
    rotate.setAttribute('aria-valuenow', mod(Math.round(planeAngle(plane)), 360));
    rotate.setAttribute('aria-valuetext', `${mod(Math.round(planeAngle(plane)), 360)} degrees`);
  }

  function rotatedCut(plane, pivot, angle) {
    const turn = { ...plane, angle: mod(Math.round(angle), 360) };
    if (turn.angle !== planeAngle(plane)) {
      delete turn.lobbyKey;
      setPlaneOffset(turn, dot(normalFor(turn), pivot));
    }
    return turn;
  }

  function commitPlaneEdit(plane, preview) {
    if (plane.offset === preview.offset && planeAngle(plane) === planeAngle(preview)) return false;
    if (!preview.lobbyKey) {
      delete plane.lobbyKey;
      $('drawingLobbyCut').value = '';
    }
    Object.assign(plane, preview);
    $('drawingPlaneAngle').value = Math.round(planeAngle(plane));
    syncOffset(plane);
    updatePlaneDrawing();
    return true;
  }

  function startPlaneDrag(event, action, handle) {
    if (event.button !== 0 || timer || drag || planeDrag || !rendered?.basis || !planeEditingView()) return;
    event.preventDefault();
    event.stopPropagation();
    const plane = currentPlane(), frame = rendered, pose = planeGumballPose(plane, frame);
    planeDrag = {
      ...pose, action, plane, frame, id: event.pointerId, start: sheetPoint(event),
      startAngle: planeAngle(plane), screenScale: Math.hypot(sheet.getScreenCTM().a, sheet.getScreenCTM().b),
      preview: { ...plane }
    };
    handle.focus({ preventScroll: true });
    sheet.setPointerCapture(event.pointerId);
    planeOverlay.dataset.dragging = 'true';
    exportButton.disabled = printButton.disabled = true;
  }

  function updatePlaneDrag(event) {
    const edit = planeDrag, at = sheetPoint(event), dx = at.x - edit.start.x, dy = at.y - edit.start.y;
    if (edit.action === 'move') {
      const [nx, ny] = edit.moveAxis, projection = edit.visibleNormal < 0.18 ? 1 : edit.visibleNormal;
      edit.preview = { ...edit.plane };
      setPlaneOffset(edit.preview, edit.plane.offset + (dx * nx + dy * ny) / (projection * edit.frame.scale));
    } else {
      let angle = edit.startAngle + dx * edit.screenScale;
      if ((planeEditor ?? settings.view) === 'plan') {
        const [x, y] = edit.center, { right, up } = edit.frame.basis;
        const azimuth = point => {
          const across = point.x - x, rise = y - point.y;
          return Math.atan2(right[2] * across + up[2] * rise, right[0] * across + up[0] * rise);
        };
        angle = edit.startAngle + (azimuth(at) - azimuth(edit.start)) * 180 / Math.PI;
      }
      if (event.shiftKey) angle = Math.round(angle / 15) * 15;
      edit.preview = rotatedCut(edit.plane, edit.pivot, angle);
    }
    drawPlaneGumball();
  }

  function finishPlaneDrag(commit) {
    if (!planeDrag) return;
    const { id, plane, preview } = planeDrag;
    planeDrag = null;
    delete planeOverlay.dataset.dragging;
    if (sheet.hasPointerCapture(id)) sheet.releasePointerCapture(id);
    if (commit && currentPlane() === plane && commitPlaneEdit(plane, preview)) return;
    if (!timer) exportButton.disabled = printButton.disabled = Boolean(planeEditor) || !rendered?.populated;
    drawPlaneGumball();
  }

  function nudgePlane(event, action) {
    if (event.key === 'Escape' && planeDrag) {
      event.preventDefault();
      event.stopPropagation();
      finishPlaneDrag(false);
      return;
    }
    const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (!direction || !rendered?.basis || !planeEditingView()) return;
    event.preventDefault();
    event.stopPropagation();
    const plane = currentPlane();
    if (action === 'rotate') {
      const { pivot } = planeGumballPose(plane, rendered);
      commitPlaneEdit(plane, rotatedCut(plane, pivot, planeAngle(plane) + direction * (event.shiftKey ? 15 : 1)));
    } else {
      const preview = { ...plane };
      setPlaneOffset(preview, plane.offset + direction * (event.shiftKey ? 1 : 0.1));
      commitPlaneEdit(plane, preview);
    }
  }

  function drawingCanOrbit() {
    return Boolean(geometry && rendered?.populated && !settings.document && !settings.detail &&
      !placing && !planeEditor && !allPlans());
  }

  function sizeDrawingCanvas(canvas, frame) {
    const transform = sheet.getScreenCTM();
    if (!transform) return;
    const parent = canvas.parentElement.getBoundingClientRect(), {margin,width,drawingHeight} = frame,
      from = new DOMPoint(margin,margin).matrixTransform(transform),
      to = new DOMPoint(width-margin,margin+drawingHeight).matrixTransform(transform);
    Object.assign(canvas.style, {left:`${from.x-parent.left}px`,top:`${from.y-parent.top}px`,
      width:`${to.x-from.x}px`,height:`${to.y-from.y}px`});
  }

  function resizeDrawingOrbit(session) {
    sizeDrawingCanvas(orbitCanvas,session.frame);
    session.viewer?.redraw();
  }

  async function startDrawingPoses() {
    if (poseSession || !rendered || !geometry || !drawingPoseSource || timer || planeEditor) return;
    closeDrawingOrbit();
    const session = {frame:rendered, source:drawingPoseSource, viewer:null};
    poseSession = session;
    orbitButton.disabled = exportButton.disabled = printButton.disabled = $('printFloorSet').disabled = true;
    finishPoses.hidden = false;
    drawPlaneGumball();
    if (allPlans()) {
      status.textContent = 'Pose changes apply when you finish. Use a single sheet for live posing.';
      return;
    }
    status.textContent = 'Preparing live pose preview…';
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve,0)));
    if (poseSession !== session) return;
    try {
      session.viewer = createDrawingPosePreview(poseCanvas,geometry,session.frame,drawingClips(settings.planes),settings,session.source);
      if (!session.viewer) throw Error('No canvas context is available.');
      poseCanvas.hidden = false;
      sizeDrawingCanvas(poseCanvas,session.frame);
      session.viewer.update(drawingPoseBearing(),settings.ridePoses);
      status.textContent = 'Live pose preview · Finish posing to redraw the sheet.';
    } catch (error) {
      console.error('Drawing pose preview failed',error);
      status.textContent = 'Finish posing to apply these settings to the sheet.';
    }
  }

  function closeDrawingPoses() {
    if (!poseSession) return false;
    const {source,viewer} = poseSession;
    viewer?.close();
    poseSession = null;
    poseCanvas.hidden = finishPoses.hidden = true;
    orbitButton.disabled = !drawingCanOrbit();
    exportButton.disabled = printButton.disabled = Boolean(planeEditor) || !rendered?.populated;
    $('printFloorSet').disabled = Boolean(planeEditor);
    drawPlaneGumball();
    showStatus();
    return drawingPoseBearing() !== source.bearing ||
      Object.keys(ridePoseFields).some(ride => settings.ridePoses[ride] !== source.poses[ride]);
  }

  finishPoses.onclick = () => openInspectorTab($('drawingViewTab'));

  async function startDrawingOrbit() {
    if (orbitSession || poseSession || !drawingCanOrbit() || timer) return;
    const frame = rendered, {basis,originX,originY,width,margin,drawingHeight,scale} = frame,
      middleX = width/2, middleY = margin+drawingHeight/2,
      across = (middleX-originX)/scale, rise = (originY-middleY)/scale, depth = frame.depthAt(middleX,middleY),
      centre = basis.right.map((value,i) => value*across+basis.up[i]*rise+basis.back[i]*(Number.isFinite(depth) ? depth : 0));
    const session = {frame,viewer:null};
    orbitSession = session;
    orbitButton.disabled = exportButton.disabled = printButton.disabled = $('printFloorSet').disabled = true;
    orbitButton.textContent = 'Apply view';
    orbitCanvas.hidden = orbitCancel.hidden = false;
    resizeDrawingOrbit(session);
    drawPlaneGumball();
    status.textContent = 'Opening the orbit view…';
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve,0)));
    if (orbitSession !== session) return;
    try {
      const mesh = drawingOrbitMesh(geometry,drawingClips(settings.planes),settings);
      session.viewer = createDrawingOrbit(orbitCanvas,mesh,{...viewCamera()},centre,drawingHeight/(2*scale),settings.pens.paper);
      if (!session.viewer) throw Error('No drawing context is available.');
      orbitButton.disabled = false;
      orbitCanvas.focus({preventScroll:true});
      status.textContent = 'Drag to orbit · Shift-drag to pan · Scroll to zoom · Double-click to set orbit centre';
    } catch (error) {
      closeDrawingOrbit();
      status.textContent = 'The orbit view could not open.';
      console.error(error);
    }
  }

  function closeDrawingOrbit() {
    if (!orbitSession) return;
    orbitSession.viewer?.close();
    orbitSession = null;
    orbitCanvas.hidden = orbitCancel.hidden = true;
    orbitButton.textContent = 'Orbit view';
    orbitButton.disabled = !drawingCanOrbit();
    exportButton.disabled = printButton.disabled = Boolean(planeEditor) || !rendered?.populated;
    $('printFloorSet').disabled = Boolean(planeEditor);
    drawPlaneGumball();
    showStatus();
  }

  orbitButton.onclick = () => {
    if (!orbitSession) return void startDrawingOrbit();
    if (!orbitSession.viewer) return;
    const {camera,target,half} = orbitSession.viewer.snapshot(), {drawingHeight,pixelsPerMillimetre} = orbitSession.frame;
    closeDrawingOrbit();
    settings.view = 'axo';
    settings.orbitCamera = camera;
    settings.placement = {...centeredPlacement(),modelAnchor:target};
    settings.scale = String(clamp(Math.round(2000*pixelsPerMillimetre*half/drawingHeight),10,5000));
    syncSettings();
    queueDrawing();
    sheet.focus({preventScroll:true});
  };
  orbitCancel.onclick = () => {
    closeDrawingOrbit();
    orbitButton.focus({preventScroll:true});
  };
  sheet.addEventListener('dblclick',event => {
    if (!event.target.closest('[data-plane-handle]')) void startDrawingOrbit();
  });

  sheet.addEventListener('pointerup', event => {
    if (planeDrag?.id === event.pointerId) finishPlaneDrag(true);
  });
  sheet.addEventListener('pointercancel', event => {
    if (planeDrag?.id === event.pointerId) finishPlaneDrag(false);
  });
  sheet.addEventListener('keydown', (event) => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    if (!delta || settings.detail || planeEditor || placing || orbitSession || poseSession || allPlans()) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 2;
    moveDrawing(delta[0] * step, delta[1] * step);
  });
  sheet.addEventListener('pointerdown', (event) => {
    if (settings.detail || planeEditor || placing || orbitSession || poseSession || timer || !rendered || allPlans() || event.button !== 0 ||
      previewZoom > 1 && event.pointerType === 'touch' || event.target.closest('[data-plane-handle]'))
      return;
    drag = { id: event.pointerId, start: sheetPoint(event), x: 0, y: 0 };
    sheet.focus({ preventScroll: true });
    sheet.setPointerCapture(event.pointerId);
    sheet.dataset.dragging = 'true';
    exportButton.disabled = printButton.disabled = true;
  });
  sheet.addEventListener('pointermove', (event) => {
    if (planeDrag?.id === event.pointerId) {
      updatePlaneDrag(event);
      return;
    }
    if (drag?.id !== event.pointerId) return;
    const at = sheetPoint(event);
    drag.x = at.x - drag.start.x;
    drag.y = at.y - drag.start.y;
    // Preview the last rendered strokes while dragging and recalculate visibility at the new crop.
    content.setAttribute('transform', `translate(${drag.x} ${drag.y})`);
    planeControls.setAttribute('transform', `translate(${drag.x} ${drag.y})`);
  });
  sheet.addEventListener('lostpointercapture', (event) => {
    if (planeDrag?.id === event.pointerId) finishPlaneDrag(false);
    if (drag?.id !== event.pointerId) return;
    planeControls.removeAttribute('transform');
    if (drag.x || drag.y)
      moveDrawing(
        (drag.x * 25.4) / DRAWING_PIXELS_PER_INCH,
        (drag.y * 25.4) / DRAWING_PIXELS_PER_INCH
      );
    else exportButton.disabled = printButton.disabled = !rendered.populated;
    drag = null;
    sheet.dataset.dragging = 'false';
  });
  sheet.addEventListener('click', (event) => {
    const plane = currentPlane();
    if (!placing || !rendered || !plane) return;
    const point = sheetPoint(event);
    const { basis, width, height, scale, originX, originY, optics } = rendered;
    if (point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) return;
    const z = rendered.depthAt(point.x, point.y),
      normal = normalFor(plane),
      toward = dot(normal, basis.back);
    if (!Number.isFinite(z) && Math.abs(toward) > 1e-7) {
      status.textContent = 'Click a visible surface or enter an offset.';
      return;
    }
    const [x, y, worldDepth] = optics && Number.isFinite(z)
      ? optics.unproject([point.x, point.y, z]) : [point.x, point.y, z];
    const offset = ((x - originX) / scale) * dot(normal, basis.right) -
      ((y - originY) / scale) * dot(normal, basis.up) + (Number.isFinite(worldDepth) ? worldDepth * toward : 0);
    stopPlacing();
    movePlane(offset - floorDatum(plane));
  });

  function exportArtwork(item, target) {
    if (item.localName === 'path' && !item.hasAttribute('fill-rule')) {
      // The renderer packs disconnected strokes into each path. Bound the number of subpaths per
      // object so large sheets remain practical to edit. Filled contours keep their holes together.
      const strokes = item.getAttribute('d').match(/M[^M]+/g) || [];
      for (let first = 0; first < strokes.length; first += 256) {
        const path = item.cloneNode(false);
        path.removeAttribute('id');
        path.setAttribute('d', strokes.slice(first, first + 256).join(''));
        target.append(path);
      }
      return;
    }
    target.append(item.cloneNode(true));
  }

  function vectorPage(paper, frame, caption, paperColour, pageFooter, regions, sectionLens) {
    const root = svgElement('svg', {
      width: paper.width + 'in',
      height: paper.height + 'in',
      viewBox: paperViewBox(paper)
    });
    if (sectionLens) root.dataset.sectionLens = sectionLens;
    const title = svgElement('title', {}),
      defs = svgElement('defs', {}),
      background = markSvgLayer(svgElement('g', {}), 'Paper'),
      layers = new Map();
    title.textContent = `${caption} · 1:${frame.denominator}`;
    root.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:inkscape', layerNS);
    background.append(
      svgElement('rect', { width: '100%', height: '100%', fill: paperColour })
    );
    root.append(title, defs, background);

    // Expose the paper, each pen and the other treatments at the root. Each group carries its own
    // crop so Illustrator can lift it into a layer without changing its appearance or position.
    function addRegion(source, crop, placement, number, makeFills) {
      const id = `Sheet_crop_${number + 1}`,
        boundary = svgElement('clipPath', { id });
      boundary.append(crop);
      defs.append(boundary);
      for (const template of source.children) {
        const previewWash = template.dataset.layer === 'Colour wash',
          name = previewWash ? 'Colour fills' : template.dataset.layer;
        if (!layers.has(name)) layers.set(name, markSvgLayer(template.cloneNode(false), name));
        const part = svgElement('g', { 'clip-path': `url(#${id})` });
        if (placement) part.setAttribute('transform', placement);
        if (previewWash) {
          for (const [index, fill] of (makeFills?.() || []).entries()) {
            const alpha = fill.opacity < 1 ? `_${Math.round(fill.opacity * 255)}` : '';
            const id = `Fill_${number + 1}_${index + 1}_${fill.fill.slice(1)}${alpha}`;
            part.append(drawingFillPath(fill, id));
          }
        } else {
          for (const item of template.children) exportArtwork(item, part);
        }
        if (part.hasChildNodes()) layers.get(name).append(part);
      }
    }

    const labels = markSvgLayer(svgElement('g', {}), 'Floor labels');
    for (const [i, { source, crop, placement, makeFills, label }] of regions.entries()) {
      addRegion(source, crop.cloneNode(true), placement, i, makeFills);
      if (!label) continue;
      const text = label.cloneNode(true);
      text.setAttribute('transform', placement);
      labels.append(text);
    }

    root.append(...[...layers.values(), labels].filter((layer) => layer.hasChildNodes()));
    root.append(pageFooter.cloneNode(true));
    // The ASCII IDs survive import in editors that ignore the readable Inkscape layer labels.
    [...root.children]
      .filter((node) => node.localName === 'g')
      .forEach((layer, i) => {
        const order = String(i + 1).padStart(2, '0'),
          name = layer.dataset.layer.normalize('NFD').replace(/\p{Diacritic}/gu, '')
            .replace(/ · /g, ' ').replace(/\./g, 'p').replace(/ /g, '_');
        layer.id = `PN_${order}_${name}`;
      });
    return root;
  }

  function vectorDrawingSheet() {
    // The tiled plan preview uses nested viewports. Reapply their crops within each exported pen.
    const regions = allPlans()
      ? [...floorTiles.children].map((tile, i) => {
          const [area, label] = tile.children,
            crop = svgElement('rect', {});
          for (const attribute of ['x', 'y', 'width', 'height'])
            crop.setAttribute(attribute, area.getAttribute(attribute));
          return {
            source: area,
            crop,
            placement: `translate(${tile.getAttribute('x')} ${tile.getAttribute('y')})`,
            makeFills: rendered.regionFills[i],
            label
          };
        })
      : [{ source: sheetArtwork, crop: clipRect, makeFills: rendered.exportFills }];
    return vectorPage(
      paperDimensions(),
      rendered,
      footerTitle.textContent,
      settings.pens.paper,
      footer,
      regions,
      sheet.dataset.sectionLens
    );
  }

  function vectorFloorPage(paper, frame, label, tile = floorView(frame, label, 0, 0, true)) {
    const [, area, ...labels] = tile.children,
      { width, margin, drawingHeight } = frame,
      footer = markSvgLayer(svgElement('g', {}), 'Title and scale'),
      crop = svgElement('rect', {
        x: margin,
        y: margin,
        width: width - 2 * margin,
        height: drawingHeight
      });
    footer.append(...labels.map((node) => node.cloneNode(true)));
    return vectorPage(paper, frame, label, frame.pens.paper, footer, [
      { source: area, crop, makeFills: frame.exportFills }
    ]);
  }

  function tiledPrintSheets(sheets, master, options, layout) {
    const { width, height, columns, rows, format } = layout,
      shared = svgElement('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' }),
      defs = studyMark(shared, 'defs', {}),
      pages = [];
    for (const [index, source] of sheets.entries()) {
      const id = `print-tile-source-${index + 1}`,
        composed = Boolean(source.querySelector('foreignObject'));
      source.classList.remove('drawing-sheet');
      source.setAttribute('width', master.width * 25.4);
      source.setAttribute('height', master.height * 25.4);
      if (!composed) {
        source.id = id;
        defs.append(source);
      }
      for (const [r, row] of rows.entries()) for (const [c, column] of columns.entries()) {
        const tile = tileId(r, c),
          x = (width - column.span) / 2, y = (height + tileLabelHeight - row.span) / 2,
          page = svgElement('svg', { width: format.width + 'in', height: format.height + 'in', viewBox: `0 0 ${width} ${height}`,
            'data-drawing-tile': tile, 'data-original-sheet': index + 1 }),
          window = studyMark(page, 'svg', { x, y, width: column.span, height: row.span, overflow: 'hidden',
            viewBox: `${column.from} ${row.from} ${column.span} ${row.span}` });
        if (composed) {
          const copy = source.cloneNode(true);
          namespaceDrawingIds(copy, `tile-${index + 1}-${tile}-`);
          window.append(copy);
        } else studyMark(window, 'use', { href: '#' + id });

        const l = x + column.low, t = y + row.low, u = x + column.high, v = y + row.high;
        if (options.guides !== 'none') {
          const style = { fill: 'none', stroke: '#929d98', 'stroke-width': 0.16, 'data-trim-guides': options.guides },
            d = options.guides === 'lines' ?
              [l, u].map(at => `M${at} ${options.margin + tileLabelHeight}V${height - options.margin}`).join(' ') + ' ' +
              [t, v].map(at => `M${options.margin} ${at}H${width - options.margin}`).join(' ') :
              [l, u].map(at => `M${at} ${t - 3}V${t - .6} M${at} ${v + .6}V${v + 3}`).join(' ') + ' ' +
              [t, v].map(at => `M${l - 3} ${at}H${l - .6} M${u + .6} ${at}H${u + 3}`).join(' ');
          studyMark(page, 'path', { ...style, d });
        }
        studyMark(page, 'text', { x: options.margin, y: options.margin + 3, fill: '#43574d',
          'font-family': 'system-ui, sans-serif', 'font-size': 2.6 },
        `Drawing ${index + 1} of ${sheets.length} · Tile ${tile} · ${columns.length} across × ${rows.length} down`);
        pages.push(page);
      }
    }
    return [shared, ...pages];
  }

  // Inline SVG is printed at the same physical size as the downloaded sheets.
  function prepareVectorPrint(sheets, paper, filename = drawingFileName([settings.document],sheetScale(sheets))) {
    for (const [page, sheet] of sheets.entries()) namespaceDrawingIds(applyMaterialIntensity(sheet), `print-${page + 1}-`);
    const options = settings.tilePrint, layout = options.enabled ? drawingTileLayout(paper, options) : null,
      { width, height } = layout?.format ?? paper,
      pages = layout ? tiledPrintSheets(sheets, paper, options, layout) : sheets;
    $('floorPrintPages').replaceChildren(...pages);
    document.body.classList.add('printing-floor-set');
    pageStyle.textContent = `@page { size: ${width}in ${height}in; margin: 0; }`;
    printTitle ??= document.title;
    document.title = `${filename}${layout ? '-tiles' : ''}_${drawingTimestamp()}`;
  }

  function preparePhase3Print() {
    const paper = paperDimensions();
    prepareVectorPrint(phase3Output(paper),paper,drawingFileName(['phase-3-deliverables']));
  }

  function beginPrintPreparation(button, pendingLabel) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = pendingLabel;
    printPreparation = () => { button.textContent = label; };
    return printPreparation;
  }

  function resetPrintPreparation() {
    printPreparation?.();
    printPreparation = null;
  }

  exportButton.onclick = () => {
    if (planeEditor || orbitSession || poseSession || !rendered?.populated) return;
    clearPrintOutput();
    downloadDrawingSVG(vectorDrawingSheet(),singleDrawingFileName());
  };
  printButton.onclick = () => {
    if (planeEditor || orbitSession || poseSession || !rendered?.populated) return;
    clearPrintOutput();
    prepareVectorPrint([vectorDrawingSheet()],paperDimensions(),singleDrawingFileName());
    window.print();
  };
  $('printDocument').onclick = async () => {
    const pages = $('documentPages');
    if (!settings.document || !pages.childElementCount || printPreparation) return;
    clearPrintOutput();
    if (settings.document === 'phase3') {
      if (!phase3Pages.length) return;
      preparePhase3Print();
      window.print();
      return;
    }
    if (settings.document === 'cranes') {
      if (!cranePages.length) return;
      prepareVectorPrint(cranePages.map(({ vector }) => vector()),paperDimensions());
      window.print();
      return;
    }
    if (siteDrawingDocument()) {
      if (!sitePages.length) return;
      prepareVectorPrint(sitePages.map(({ vector }) => vector()),paperDimensions());
      window.print();
      return;
    }
    if (settings.document === 'lobbies') {
      const button = $('printDocument'),
        prepared = lobbyPages,
        paper = paperDimensions(),
        preparation = beginPrintPreparation(button, 'Preparing lobby sheets…');
      try {
        const sheets = [];
        for (const { vector } of prepared) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (panel.hidden || printPreparation !== preparation) return;
          sheets.push(vector());
        }
        if (!sheets.length) return;
        prepareVectorPrint(sheets, paper);
        window.print();
      } catch (error) {
        console.error('Lobby set print failed', error);
      } finally {
        if (printPreparation === preparation) {
          resetPrintPreparation();
          button.disabled = !lobbyPages.length;
        }
      }
      return;
    }
    if (settings.document === 'module-plans') {
      if (!modulePage) return;
      prepareVectorPrint([modulePage.vector()],modulePage.paper,modulePage.filename());
      window.print();
      return;
    }
    prepareVectorPrint([...pages.children].map(page=>page.cloneNode(true)),paperDimensions());
    window.print();
  };
  $('printModuleSet').onclick = async () => {
    if (!sourceModel || settings.document!=='module-plans' || !modulePage || printPreparation) return;
    clearPrintOutput();
    const button = $('printModuleSet'), feedback = $('modulePrintStatus'), { paper,floorSet } = modulePage,
      model = floorSet?.model ?? siteWorkspace.designModel(sourceModel),
      items = floorSet ? [...floorSet.floors.values()] : modulePlanSlots(model),
      balconies = floorSet ? null : moduleExteriorDetails(model,model.seed).balconies,
      preparation = beginPrintPreparation(button,'Preparing module plans…');
    $('printDocument').disabled = true;
    try {
      const sheets = [];
      for (const item of items) {
        feedback.textContent = `${sheets.length} of ${items.length} module sheets prepared`;
        await new Promise(resolve=>setTimeout(resolve,0));
        if (panel.hidden || printPreparation!==preparation) return;
        const page = floorSet ? renderModuleFloorSheet(model,floorSet,item) : renderModulePlan(model,item,paper,balconies);
        sheets.push(page.vector());
      }
      prepareVectorPrint(sheets,paper,drawingFileName([floorSet ? 'module-floor-set' : 'module-plan-set'],sheetScale(sheets)));
      feedback.textContent = `${sheets.length} module sheets ready`;
      window.print();
    } catch (error) {
      console.error('Module plan set print failed',error);
      feedback.textContent = 'The module plan set could not be prepared.';
    } finally {
      if (printPreparation===preparation) {
        resetPrintPreparation();
        button.disabled = $('printDocument').disabled = !modulePage;
      }
    }
  };
  $('printFloorSet').onclick = async () => {
    if (!geometry || planeEditor || settings.detail || settings.view !== 'plan') return;
    clearPrintOutput();
    const button = $('printFloorSet'),
      paper = paperDimensions(),
      plans = floorPlans(),
      model = geometry,
      camera = viewCamera(),
      placement = floorSetPlacement(),
      { scale, glazing, mode, pens, cutFill, groundFill } = settings,
      preparation = beginPrintPreparation(button, 'Preparing floor set…');
    try {
      const sheets = [];
      for (const { planes, label } of plans) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (panel.hidden || printPreparation !== preparation) return;
        const frame = renderProjectDrawing(
          model,
          camera,
          planes,
          paper,
          scale,
          glazing,
          placement,
          mode !== 'linework',
          pens,
          { floorSet: true, cutFill, groundFill, previewWash: false }
        );
        sheets.push(vectorFloorPage(paper, frame, 'Poly Nation · ' + label));
      }
      prepareVectorPrint(sheets,paper,drawingFileName(['floor-plans'],sheetScale(sheets)));
      window.print();
    } catch (error) {
      console.error('Floor set failed', error);
      status.textContent = 'The floor set could not be prepared.';
    } finally {
      if (printPreparation === preparation) {
        resetPrintPreparation();
        button.disabled = false;
      }
    }
  };
  window.addEventListener('beforeprint', () => {
    const { classList } = document.body;
    if (poseSession) showInspectorTab($('drawingViewTab'));
    if (
      panel.hidden || planeEditor || orbitSession || poseSession ||
      classList.contains('printing-floor-set')
    )
      return;
    if (timer) {
      clearTimeout(timer);
      renderPending();
    }
    if (settings.document === 'phase3') {
      if (phase3Pages.length && !$('printDocument').disabled) preparePhase3Print();
    }
    else if (settings.document === 'cranes') {
      if (cranePages.length && !$('printDocument').disabled)
        prepareVectorPrint(cranePages.map(({ vector }) => vector()),paperDimensions());
    }
    else if (siteDrawingDocument()) {
      if (sitePages.length) prepareVectorPrint(sitePages.map(({ vector }) => vector()),paperDimensions());
    }
    else if (settings.document === 'lobbies' && lobbyPages.length)
      prepareVectorPrint(
        lobbyPages.map(({ vector }) => vector()),
        paperDimensions()
      );
    else if (settings.document === 'module-plans') {
      if (modulePage) prepareVectorPrint([modulePage.vector()],modulePage.paper,modulePage.filename());
    }
    else if (settings.document) {
      const pages = [...$('documentPages').querySelectorAll(':scope > svg')];
      if (pages.length) prepareVectorPrint(pages.map(page=>page.cloneNode(true)),paperDimensions());
    }
    else if (rendered?.populated) prepareVectorPrint([vectorDrawingSheet()],paperDimensions(),singleDrawingFileName());
  });
  function clearPrintOutput() {
    if (!document.body.classList.contains('printing-floor-set')) return;
    pageStyle.textContent = '';
    document.body.classList.remove('printing-floor-set');
    $('floorPrintPages').replaceChildren();
    if (printTitle !== null) {
      document.title = printTitle;
      printTitle = null;
    }
  }
  window.addEventListener('afterprint', clearPrintOutput);
  function open(model, assignments) {
    if (panel.hidden) return;
    paperObserver.observe(paperFrame);
    const signature = JSON.stringify([assignments, buildViewLayers(), atriumFinClock(model)]);
    if (sourceModel !== model || materialSignature !== signature) {
      sourceModel = model;
      sourceAssignments = assignments;
      materialSignature = signature;
      geometry = null;
      for (const plane of settings.planes) {
        plane.floor = Number.isInteger(plane.floor)
          ? clamp(plane.floor, 0, model.layers.length)
          : null;
      }
      $('drawingFloor').replaceChildren(
        new Option('Project datum', ''),
        ...model.layers.map(
          (_, i) =>
            new Option(
              (i === 0 ? 'Ground floor' : 'Level ' + (i + 1)) +
                ' · ' +
                buildStorey(model, i).base.toFixed(2) +
                ' m',
              String(i)
            )
        ),
        new Option('Roof · ' + model.roofPlan.y.toFixed(2) + ' m', String(model.layers.length))
      );
    }
    stopPlacing();
    syncSettings();
    if ($('drawingViewTab').getAttribute('aria-selected') === 'true') showInspectorTab(defaultInspectorTab());
    if (interrupted && settings.document !== 'phase3') {
      if (retryAttempted) {
        $('drawingInterrupted').hidden = $('retryDrawing').hidden = false;
        resizePaperPreview();
        showStatus();
        return;
      }
      retryAttempted = true;
      try {
        sessionStorage.setItem(recoveryKey, '1');
      } catch {
        // Drawing still works when the browser blocks session storage.
      }
    }
    queueDrawing();
  }

  open.exportDesign = () => ({
    settings, photos: phase3Photos, evidenceCategory: $('phase3EvidenceCategory').value
  });
  open.restoreDesign = (saved, resumeDrawing = false) => {
    discardStyleUndo();
    if (!resumeDrawing || !hasLocalSheet) readDrawingSettings(saved.settings);
    close();
    // Store embedded raster evidence. Its original category and filename belong to the drawing set.
    phase3Photos = Object.fromEntries(Object.keys(PHASE3_EVIDENCE).flatMap(category => {
      const photos = saved.photos?.[category];
      return Array.isArray(photos) ? [[category, photos.filter(photo =>
        typeof photo?.name === 'string' && typeof photo.url === 'string' &&
        /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(photo.url))]] : [];
    }));
    restoreProjectSelect($('phase3EvidenceCategory'), saved.evidenceCategory);
    syncPhase3Photos();
    saveDrawing();
  };
  open.close = close;
  open.revealSetting = (control) => {
    const documentGroup = control.closest('[data-drawing-document]');
    if (documentGroup && !(documentGroup.id === 'drawingRenderingControls' && settings.document === 'module-plans'))
      selectDocument(documentGroup.dataset.drawingDocument);
    else if (control.closest('#drawingLayersPanel') && $('drawingLayersTab').hidden) {
      settings.detail = '';
      if (settings.document) selectDocument('');
      else {
        syncSettings();
        queueDrawing();
      }
    }
    else if (control.closest('[data-model-pens]') && !modelPenDrawing()) selectDocument('');
    else if (control.closest('#drawingScaleField[hidden]')) selectDocument('');
    const activeControl = (control.id && $(control.id)) || control,
      target = activeControl.closest('#drawingPlanCoordinates[hidden], #drawingPlanSheetField[hidden]') ? $('drawingView') : activeControl,
      tabPanel = target.closest('[role="tabpanel"]');
    if (tabPanel) {
      toggleMobileInspector(true);
      showInspectorTab($(tabPanel.getAttribute('aria-labelledby')));
    }
  };
  // Use the drawing workspace's graphic conventions on the same project sections in the presentation.
  open.renderPens = (target, frame) => renderPens(target, frame, false, false, false);
  return open;
})();
