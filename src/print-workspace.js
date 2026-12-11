'use strict';

// Use the live design as the source of a physical model for inspection and dry fitting.
const printWorkspace = (() => {
  const phase = $('printPhase'), canvas = $('printCanvas'), scale = $('printScale'), detail = $('printDetail'),
    modelType = $('printModelType'), direction = $('printSectionDirection'), side = $('printSectionSide'),
    generate = $('printGenerate'), download = $('printDownloadKit'), partSelect = $('printPartList'),
    plateSelect = $('printPlateList'), downloadPlates = $('printDownloadPlates'), downloadPlate = $('printDownloadPlate'),
    downloadPart = $('printDownloadPart'), guide = $('printDownloadGuide'), laser = $('printDownloadLaser'), status = $('printStatus'),
    readyMessage = 'Kit ready. Review the assembly notes and slicer preview before printing.',
    view = { az: -0.84, el: 0.57, zoom: 1, pan: 0, panX: 0 },
    descriptions = {
      massing: 'Solid architectural volumes with separate atrium wall parts, simplified docks, mast and crane.',
      assembly: 'Integrated dock and module cassettes, fitted room partitions, separate atrium walls, projecting bays and exposed heat pipes.',
      structure: 'More of the docks, rail supports and structural elements, thickened where needed to print.'
    },
    colors = Object.fromEntries(Object.entries({ Core: '#c5b087', Modules: '#80a9a0', 'Dock supports': '#82938a',
      Base: '#cdd6bd', Mast: '#a3694d', Swings: '#c48d72', Atrium: '#88a9b4', 'Atrium walls': '#ab7354', Gantry: '#507366', Rail: '#647d6d',
      'Test pieces': '#9284a4', 'Water slide': '#3681a2', Gardens: '#79965b', 'Atrium window bays': '#846646',
      'Atrium heat pipes': '#217e86', 'Atrium stairs': '#ac845c', 'Atrium guards': '#6c8d8a',
      'Climbing walls': '#b9754e' }).map(([group, color]) => [group, rgb(color)]));
  let source, geometryInputs, kit, mesh, context, renderer, software, savedPreview, importedPreview,
    version = 0, mode = 'plates';

  function syncDownloads(enabled = true) {
    download.disabled = downloadPart.disabled = guide.disabled = !enabled || !kit;
    laser.disabled = !enabled || !kit?.inserts.length;
    downloadPlates.disabled = downloadPlate.disabled = !enabled || !kit?.plateLayout.plates.length;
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
    $('printSectionSettings').hidden = modelType.value !== 'section';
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
  const plateIndex = () => Number(plateSelect.value);
  const selectedPlate = () => kit?.plateLayout.plates[plateIndex()];
  const previewSettings = () => ({ mode, plate: plateIndex(), part: partSelect.value, onBed: mode === 'part' });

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
    if (!kit) return;
    const part = selectPart(), plate = selectedPlate(), onPlate = mode === 'plates', onBed = mode === 'part';
    for (const [id, active] of [['printPlates', onPlate], ['printAssembled', mode === 'assembly'], ['printOriented', onBed]])
      $(id).setAttribute('aria-pressed', String(active));
    $('printPlateCard').hidden = !onPlate;
    $('printPartCard').hidden = !onBed;
    if (onBed && part) {
      const width = part.size.map(value => value.toFixed(1)).join(' × ');
      $('printPartInfo').textContent = `${width} mm in print orientation · ${part.overhangFaces ?
        'Check overhangs and bridges in the slicer' : 'No steep downward faces above the bed detected'}`;
      list('printPartNotes', part.notes);
    }
    if (onPlate && plate) {
      $('printPreviousPlate').disabled = plateIndex() <= 0;
      $('printNextPlate').disabled = plateIndex() >= kit.plateLayout.plates.length - 1;
      const position = plate.centered ? 'Import as one object on an X1 Carbon bed.' :
        'Keep the original bed coordinates when importing. Use plates.csv if your slicer recenters the plate.';
      const clearance = plate.dedicated ? ' The upright mast has room for an 8 mm brim.' :
        plate.family === 'Water slide' ? ' Slide pieces have extra room for supports and brims.' :
          ` Pieces have at least ${PRINT_PART_GAP} mm of clearance.`;
      $('printPlateInfo').textContent = position + clearance;
    }
    if (!renderer && !software) {
      context = canvas.getContext('webgl', { antialias: true, alpha: false });
      renderer = createWebGLRenderer(context);
      if (!renderer) software = createSoftwareRenderer(canvas);
    }
    // Show the same part on the print bed or at its designed place in the assembly.
    const scene = meshBuilder(),
      items = onPlate ? plate.items : (onBed ? [part] : kit.parts.filter(part => !part.guide)).map(part => ({ part })),
      low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    if (onPlate || onBed) {
      scene.mark('Reference');
      const edge = [0, PRINT_BED_WIDTH], outline = [[edge[0], 0, -edge[0]], [edge[1], 0, -edge[0]],
        [edge[1], 0, -edge[1]], [edge[0], 0, -edge[1]]];
      for (let i = 0; i < outline.length; i++) scene.line(outline[i], outline[(i + 1) % outline.length], rgb('#a2b4a6'));
      if (onPlate) {
        const corner = [[0,-.08,0], [PRINT_X1C_CORNER.x-PRINT_BED_MARGIN,-.08,0],
          [PRINT_X1C_CORNER.x-PRINT_BED_MARGIN,-.08,-PRINT_X1C_CORNER.y+PRINT_BED_MARGIN],
          [0,-.08,-PRINT_X1C_CORNER.y+PRINT_BED_MARGIN]];
        scene.quad(...corner, rgb('#d0a99b'));
        for (let i = 0; i < corner.length; i++) scene.line(corner[i], corner[(i + 1) % corner.length], rgb('#a37465'));
      }
    }
    for (const item of items) {
      const { part } = item;
      scene.mark(part.group, part.id);
      const { origin, x, y, z } = part.placement, ink = colors[part.group] ?? rgb('#b5b9aa');
      const place = p => {
        const [east, south, up] = onPlate ? printOnPlate(item, p) : onBed ? p :
          origin.map((value, i) => value + p[0] * x[i] + p[1] * y[i] + p[2] * z[i]);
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
    if (onPlate) {
      mesh.extent = PRINT_BED_WIDTH / 2;
      mesh.orbitPivot = [PRINT_BED_WIDTH / 2, 0, -PRINT_BED_WIDTH / 2];
    }
    if (renderer) uploadWebGLMesh(context, renderer, mesh);
    if (fit) {
      if (onPlate) Object.assign(view, { az: Math.PI / 2, el: Math.PI / 2, zoom: 1, pan: 0, panX: 0 });
      else {
        view.az = resultAzimuth();
        view.el = mode === 'assembly' && kit.section ? 0.23 : 0.57;
        fitModel(mesh, view, canvas);
      }
    }
    present();
  }

  function resultAzimuth() {
    return mode === 'assembly' && kit.section ? -kit.section.angle + Math.PI / 2 + 0.22 : -0.84;
  }

  function showKit(result, previous) {
    kit = { ...result, plateLayout: printPackPlates(result.parts) };
    const { plates, individual } = kit.plateLayout;
    plateSelect.replaceChildren(...plates.map((plate, i) => new Option(
      `Plate ${i + 1} · ${plate.family} · ${plate.material} · ${plate.items.length} ${plate.items.length === 1 ? 'piece' : 'pieces'}`, i
    )));
    if (plates[previous?.plate]) plateSelect.value = previous.plate;
    $('printPlates').disabled = !plates.length;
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
    $('printSummary').textContent = `${result.parts.length} parts · ${plates.length} print plates · 1:${result.denominator}` +
      (result.section ? ' · Section model' : '') +
      (individual.length ? ` · ${individual.length} manual placements` : '') +
      (result.inserts.length ? ` · ${result.inserts.length} clear-sheet cut guides` : '') +
      ` · Assembled ${result.dimensions.map(Math.round).join(' × ')} mm`;
    list('printInstructions', result.instructions);
    list('printWarnings', result.warnings);
    $('printEmpty').hidden = true;
    $('printResult').hidden = false;
    syncDownloads();
    mode = previous?.mode ?? 'plates';
    if (mode === 'plates' && !plates.length) mode = 'assembly';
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
          result = generatePrintKit(placed, {
            denominator, detail: quality,
            section: modelType.value === 'section' ? { direction: direction.value, side: side.value } : null
          }, assignments);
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

  scale.onchange = detail.onchange = modelType.onchange = direction.onchange = side.onchange =
    () => clearKit('Generate a kit with the new settings.');
  for (const [id, next] of [['printPlates', 'plates'], ['printAssembled', 'assembly'], ['printOriented', 'part']])
    $(id).onclick = () => { if (mode !== next) { mode = next; showPreview(); } };
  partSelect.onchange = () => showPreview();
  plateSelect.onchange = () => showPreview(false);
  for (const [id, step] of [['printPreviousPlate', -1], ['printNextPlate', 1]])
    $(id).onclick = () => { plateSelect.value = plateIndex() + step; showPreview(false); };
  downloadPart.onclick = () => {
    const part = selectPart();
    if (part) downloadBlob(printPartSTL(part), 'model/stl', printPartFilename(part));
  };
  const downloadName = kind => `poly-nation-${kind}-1-${kit.denominator}-${printFileSlug(kit.seed)}-${kit.detail}` +
    (kit.section ? '-' + kit.section.id : '');
  downloadPlate.onclick = () => {
    const plate = selectedPlate(), number = plateIndex() + 1;
    if (plate) downloadBlob(printPlateSTL(plate, number), 'model/stl', downloadName(printPlateId(plate, number)) + '.stl');
  };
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
  async function exportKit(button, work) {
    const result = kit;
    if (!result) return;
    button.disabled = true;
    try {
      await appWork.run('Preparing the print files…', () => work(result));
    } catch (error) {
      report(error.message, true);
    } finally {
      syncDownloads();
    }
  }
  download.onclick = () => exportKit(download, downloadPrintPackage);
  downloadPlates.onclick = () => {
    if (!kit) return;
    const filename = downloadName('print-plates') + '.zip';
    return exportKit(downloadPlates, result => downloadPrintPlates(result, filename));
  };
  bindModelCamera({ canvas, getCamera: () => view, getMesh: () => mesh, onChange: present, panLimit: 2000,
    minimumZoom: 0.03, zoomToPointer: true, buttons: { axo: 'printAxo', plan: 'printPlan', fit: 'printFit' } });
  new ResizeObserver(present).observe(canvas);
  document.addEventListener('west-village-change', () => { if (!phase.hidden) open(model); });

  return { open,
    exportDesign: () => ({
      scale: scale.value, detail: detail.value, camera: { ...view },
      modelType: modelType.value, sectionDirection: direction.value, sectionSide: side.value,
      preview: kit ? previewSettings() : savedPreview ?? importedPreview ?? null
    }),
    restoreDesign(saved) {
      restoreProjectSelect(scale, saved.scale);
      restoreProjectSelect(detail, saved.detail);
      modelType.value = 'full';
      direction.value = 'atrium';
      side.value = 'near';
      restoreProjectSelect(modelType, saved.modelType);
      restoreProjectSelect(direction, saved.sectionDirection);
      restoreProjectSelect(side, saved.sectionSide);
      restoreProjectCamera(view, saved.camera);
      clearKit();
      const { preview } = saved;
      importedPreview = typeof preview?.part === 'string' ? {
        part: preview.part, plate: Number.isInteger(preview.plate) ? preview.plate : 0,
        mode: ['plates', 'part', 'assembly'].includes(preview.mode) ? preview.mode : preview.onBed === true ? 'part' : 'assembly'
      } : null;
    },
    close() {
      // Remember the chosen part and orientation. Rebuild the printable geometry only when revisited.
      const previous = kit ? previewSettings() : savedPreview;
      clearKit();
      savedPreview = previous;
    }
  };
})();
