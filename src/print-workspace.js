'use strict';

// Use the live design as the source of a physical model for inspection and dry fitting.
const printWorkspace = (() => {
  const phase = $('printPhase'), canvas = $('printCanvas'), scale = $('printScale'), detail = $('printDetail'),
    generate = $('printGenerate'), download = $('printDownloadKit'), partSelect = $('printPartList'),
    downloadPart = $('printDownloadPart'), guide = $('printDownloadGuide'), laser = $('printDownloadLaser'), status = $('printStatus'),
    readyMessage = 'Kit ready. Review the assembly notes and slicer preview before printing.',
    view = { az: -0.84, el: 0.57, zoom: 1, pan: 0, panX: 0 },
    descriptions = {
      massing: 'Solid architectural volumes, simplified docks, mast and crane.',
      assembly: 'Separate floors and modules, with clear-sheet inserts where the geometry fits.',
      structure: 'More of the docks, rail supports and structural elements, thickened where needed to print.'
    },
    colors = Object.fromEntries(Object.entries({ Core: '#c5b087', Modules: '#80a9a0', 'Dock supports': '#82938a',
      Base: '#cdd6bd', Mast: '#a3694d', Swings: '#c48d72', Atrium: '#88a9b4', Gantry: '#507366', Rail: '#647d6d',
      'Test pieces': '#9284a4' }).map(([group, color]) => [group, rgb(color)]));
  let source, geometryInputs, kit, mesh, context, renderer, software, savedPreview, importedPreview,
    version = 0, onBed = false;

  function syncDownloads(enabled = true) {
    download.disabled = downloadPart.disabled = guide.disabled = !enabled || !kit;
    laser.disabled = !enabled || !kit?.inserts.length;
  }

  function report(text, error = false) {
    status.textContent = text;
    status.toggleAttribute('data-error', error);
  }

  function clearKit(message = '') {
    version++;
    if (renderer || software) releaseModelRenderer(canvas, context, renderer, software);
    kit = mesh = context = renderer = software = savedPreview = null;
    $('printResult').hidden = true;
    $('printEmpty').hidden = false;
    syncDownloads();
    generate.disabled = false;
    $('printDetailHelp').textContent = descriptions[detail.value];
    report(message);
  }

  function printGeometryInputs(assignments) {
    return JSON.stringify([siteWorkspace.revision, assignments.moduleDesign,
      state.craneStage, state.craneBearing, state.craneFloor]);
  }

  function open(modelToPrint) {
    if (phase.hidden) return;
    const inputs = printGeometryInputs(materialWorkspace.assignments());
    // Invalidate on entry or an active edit. Kit geometry is generated only by the print action.
    if (source !== modelToPrint || geometryInputs !== inputs) {
      const hadKit = Boolean(kit || savedPreview);
      source = modelToPrint;
      geometryInputs = inputs;
      clearKit(hadKit ? 'The project changed. Generate the kit again.' : '');
    }
    if (importedPreview) {
      savedPreview = importedPreview;
      importedPreview = null;
    }
    if (savedPreview && !generate.disabled) generate.click();
    $('printSource').textContent = `${modelToPrint.layers.length} occupied levels · ${siteWorkspace.linked ?
      'Linked West Village placement' : 'Standalone building'}`;
  }

  function selectPart() {
    return kit?.parts.find(part => part.id === partSelect.value);
  }

  function list(id, items) {
    const root = $(id);
    root.replaceChildren(...items.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    root.hidden = !items.length;
  }

  function present() {
    if (!mesh || phase.hidden) return;
    if (renderer) paintWebGL(canvas, context, renderer, view);
    else if (software) paintSoftware(mesh, software, view, canvas);
  }

  function showPreview(fit = true) {
    const selected = selectPart();
    if (!selected) return;
    $('printAssembled').setAttribute('aria-pressed', String(!onBed));
    $('printOriented').setAttribute('aria-pressed', String(onBed));
    const width = selected.size.map(value => value.toFixed(1)).join(' × ');
    $('printPartInfo').textContent = `${width} mm in print orientation · ${selected.overhangFaces ?
      'Check overhangs and bridges in the slicer' : 'No steep downward faces above the bed detected'}`;
    list('printPartNotes', selected.notes);
    if (!renderer && !software) {
      context = canvas.getContext('webgl', { antialias: true, alpha: false });
      renderer = createWebGLRenderer(context);
      if (!renderer) software = createSoftwareRenderer(canvas);
    }
    // Show the same part on the print bed or at its designed place in the assembly.
    const scene = meshBuilder(), parts = onBed ? [selected] : kit.parts.filter(part => !part.guide),
      low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    if (onBed) {
      scene.mark('Reference');
      const edge = [-4, kit.limit + 4], outline = [[edge[0], 0, -edge[0]], [edge[1], 0, -edge[0]],
        [edge[1], 0, -edge[1]], [edge[0], 0, -edge[1]]];
      for (let i = 0; i < outline.length; i++) scene.line(outline[i], outline[(i + 1) % outline.length], rgb('#a2b4a6'));
    }
    for (const part of parts) {
      scene.mark(part.group, part.id);
      const { origin, x, y, z } = part.placement, ink = colors[part.group] ?? rgb('#b5b9aa');
      const place = p => {
        const [east, south, up] = onBed ? p : origin.map((value, i) => value + p[0] * x[i] + p[1] * y[i] + p[2] * z[i]);
        const point = [east, up, -south];
        for (let i = 0; i < 3; i++) {
          low[i] = Math.min(low[i], point[i]);
          high[i] = Math.max(high[i], point[i]);
        }
        return point;
      };
      for (const triangle of part.triangles) scene.tri(...triangle.map(place), ink);
    }
    mesh = { ...scene, H: high[1] - low[1], extent: Math.max(high[0] - low[0], high[2] - low[2]) / 2,
      orbitPivot: low.map((value, i) => (value + high[i]) / 2) };
    if (renderer) uploadWebGLMesh(context, renderer, mesh);
    if (fit) fitModel(mesh, view, canvas);
    present();
  }

  function showKit(result, previous) {
    kit = result;
    const groups = new Map();
    for (const part of result.parts) {
      if (!groups.has(part.group)) {
        const group = document.createElement('optgroup');
        group.label = part.group;
        groups.set(part.group, group);
      }
      groups.get(part.group).append(new Option(part.label, part.id));
    }
    partSelect.replaceChildren(...groups.values());
    if (result.parts.some(({ id }) => id === previous?.part)) partSelect.value = previous.part;
    $('printSummary').textContent = `${result.parts.length} parts · 1:${result.denominator}` +
      (result.inserts.length ? ` · ${result.inserts.length} clear-sheet cut guides` : '') +
      ` · Assembled ${result.dimensions.map(Math.round).join(' × ')} mm`;
    list('printInstructions', result.instructions);
    list('printWarnings', result.warnings);
    $('printEmpty').hidden = true;
    $('printResult').hidden = false;
    syncDownloads();
    onBed = previous?.onBed ?? false;
    showPreview(!previous);
  }

  generate.onclick = async () => {
    const quality = detail.value, denominator = Number(scale.value), request = ++version,
      previous = savedPreview;
    generate.disabled = true;
    syncDownloads(false);
    report('Checking geometry and orienting parts…');
    try {
      await appWork.run('Generating the 3D print kit…', () => {
        if (request !== version) return;
        if (phase.hidden) return report(kit ? readyMessage : '');
        if (pending) update({ notifyViews: false });
        source = model;
        const assignments = materialWorkspace.assignments();
        geometryInputs = printGeometryInputs(assignments);
        // A linked model keeps the terrain and canal relationships of the building being studied.
        const placed = siteWorkspace.designModel(source),
          result = generatePrintKit(placed, { denominator, detail: quality }, assignments);
        savedPreview = null;
        showKit(result, previous);
        report(readyMessage);
      });
    } catch (error) {
      clearKit();
      report(error.message, true);
    } finally {
      if (request === version) {
        generate.disabled = false;
        syncDownloads();
      }
    }
  };

  scale.onchange = detail.onchange = () => clearKit('Generate a kit with the new settings.');
  $('printAssembled').onclick = () => { if (onBed) { onBed = false; showPreview(); } };
  $('printOriented').onclick = () => { if (!onBed) { onBed = true; showPreview(); } };
  partSelect.onchange = () => { onBed = true; showPreview(); };
  downloadPart.onclick = () => {
    const part = selectPart();
    if (part) downloadBlob(printPartSTL(part), 'model/stl', printPartFilename(part));
  };
  const downloadName = kind => `poly-nation-${kind}-1-${kit.denominator}-${printFileSlug(kit.seed)}-${kit.detail}`;
  guide.onclick = () => {
    if (!kit) return;
    try {
      downloadBlob(printAssemblyGuidePDF(kit), 'application/pdf', downloadName('assembly-guide') + '.pdf');
    } catch (error) {
      report(error.message, true);
    }
  };
  laser.onclick = () => {
    if (!kit?.inserts.length) return;
    try {
      const bytes = printStoredZIP(printInsertSheets(kit.inserts));
      downloadBlob(bytes, 'application/zip', downloadName('laser-cut') + '.zip');
    } catch (error) {
      report(error.message, true);
    }
  };
  download.onclick = async () => {
    const result = kit;
    if (!result) return;
    download.disabled = true;
    try {
      await appWork.run('Preparing the print files…', () => downloadPrintPackage(result));
    } catch (error) {
      report(error.message, true);
    } finally {
      download.disabled = !kit;
    }
  };
  bindModelCamera({ canvas, getCamera: () => view, getMesh: () => mesh, onChange: present, panLimit: 2000,
    minimumZoom: 0.03, zoomToPointer: true, buttons: { axo: 'printAxo', plan: 'printPlan', fit: 'printFit' } });
  new ResizeObserver(present).observe(canvas);
  document.addEventListener('west-village-change', () => { if (!phase.hidden) open(model); });

  return { open,
    exportDesign: () => ({
      scale: scale.value, detail: detail.value, camera: { ...view },
      preview: kit ? { part: partSelect.value, onBed } : savedPreview ?? importedPreview ?? null
    }),
    restoreDesign(saved) {
      restoreProjectSelect(scale, saved.scale);
      restoreProjectSelect(detail, saved.detail);
      restoreProjectCamera(view, saved.camera);
      clearKit();
      const { preview } = saved;
      importedPreview = typeof preview?.part === 'string' ? { part: preview.part, onBed: preview.onBed === true } : null;
    },
    close() {
      // Remember the chosen part and orientation. Rebuild the printable geometry only when revisited.
      const previous = kit ? { part: partSelect.value, onBed } : savedPreview;
      clearKit();
      savedPreview = previous;
    }
  };
})();
