'use strict';

// Keep the active workspace through a reload in this tab. Saved model data has its own storage.
const WORKSPACE_KEY = 'poly-nation-active-view';
const initialWorkspace = (() => {
  try {
    return sessionStorage.getItem(WORKSPACE_KEY);
  } catch {
    return null;
  }
})();

function rememberWorkspace(workspace) {
  try {
    sessionStorage.setItem(WORKSPACE_KEY, workspace);
  } catch {
    // Navigation still works when the browser blocks tab storage.
  }
}

// Start after every workspace and its helpers have loaded.
initProgrammingEditor();
initCraneControls();
// All workspaces share the architectural inputs and live simulation. The visible study owns its preview.
(() => {
  const rationale = $('designRationale'),
    workspaces = {
      massing: { panel: $('massingPhase'), button: $('openMassing'), close: closeMassingWorkspace },
      materials: { panel: $('materialsPhase'), button: $('openMaterials'), title: $('materialsTitle'), close: materialWorkspace.close },
      drawings: { panel: $('drawingsPhase'), button: $('openDrawings'), title: $('drawingsTitle'), close: openDrawingWorkspace.close },
      build: { panel: $('buildPhase'), button: $('openBuild'), title: $('buildTitle'), close: openBuildWorkspace.close },
      explore: { panel: $('explorePhase'), button: $('openExplore'), title: $('exploreTitle'), close: exploreWorkspace.close },
      site: { panel: $('sitePhase'), button: $('openSite'), title: $('siteTitle'), close: siteWorkspace.close },
      climate: { panel: $('climatePhase'), button: $('openClimate'), title: $('climateTitle'), close: climateWorkspace.close },
      print: { panel: $('printPhase'), button: $('openPrint'), title: $('printTitle'), close: printWorkspace.close },
      rationale: { panel: rationale, button: $('openRationale'), close: closeRationale }
    },
    pageScroll = { massing: 0, materials: 0, drawings: 0, build: 0, explore: 0, site: 0, climate: 0, print: 0, rationale: 0 };
  // A single settings rail keeps the authored project shared across the architectural studies.
  const project = document.createElement('div'), views = document.createElement('div'),
    settings = $('design-panel'), toggle = $('projectSettingsToggle');
  project.className = 'layout live-project';
  views.className = 'live-project-views';
  workspaces.massing.panel.before(project);
  project.append(settings, views);
  workspaces.massing.panel.classList.remove('layout');
  $('design-panel-1').prepend($('uniqueModules').closest('fieldset'));
  for (const [name, { panel }] of Object.entries(workspaces)) if (name !== 'rationale') views.append(panel);
  let settingsVisibility = { massing: true };
  let activeWorkspace, lastStudyWorkspace = 'massing';

  function syncSharedModuleSettings() {
    if (model && !settings.hidden && !project.hidden && !$('design-panel-1').hidden)
      materialWorkspace.settings();
  }
  function syncSettings() {
    const visible = !['explore', 'rationale'].includes(activeWorkspace) && Boolean(settingsVisibility[activeWorkspace ?? 'massing']);
    settings.hidden = !visible;
    project.classList.toggle('settings-collapsed', !visible);
    toggle.setAttribute('aria-expanded', String(visible));
  }
  toggle.onclick = () => {
    settingsVisibility[activeWorkspace] = settings.hidden;
    syncSettings();
    syncSharedModuleSettings();
    if (!settings.hidden && window.matchMedia('(max-width: 899px)').matches)
      settings.scrollIntoView({ block: 'start' });
  };
  syncSettings();

  function showWorkspace(workspace, focus = true) {
    if (workspace === activeWorkspace) return;
    if (activeWorkspace) pageScroll[activeWorkspace] = window.scrollY;
    stopModelMotion();
    workspaces[activeWorkspace]?.close();
    if (workspace !== 'rationale') lastStudyWorkspace = workspace;
    for (const [name, { panel, button }] of Object.entries(workspaces)) {
      panel.hidden = name !== workspace;
      if (name === workspace) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    project.hidden = workspace === 'rationale';
    toggle.hidden = project.hidden || workspace === 'explore';
    document.body.classList.toggle('materials-open', workspace === 'materials');
    document.body.classList.toggle('dr-open', workspace === 'rationale');
    document.body.classList.toggle('drawings-open', workspace === 'drawings');
    document.body.classList.toggle('build-open', workspace === 'build');
    document.body.classList.toggle('explore-open', workspace === 'explore');
    document.body.classList.toggle('site-open', workspace === 'site');
    document.body.classList.toggle('climate-open', workspace === 'climate');
    document.body.classList.toggle('print-open', workspace === 'print');
    activeWorkspace = workspace;
    syncSettings();
    // Commit the shared design before drawing the selected study once with its latest inputs.
    const needsUpdate = !model || pending;
    if (needsUpdate) update({ notifyViews: false });
    syncSharedModuleSettings();
    if (workspace === 'massing') {
      if (!needsUpdate && !refreshDeferredMassing()) requestAnimationFrame(draw);
    } else refreshActiveView(true);
    if (workspace === 'rationale' && !window.polyNationSceneBake && !window.polyNationProjectEditor)
      livePresentation.open();
    window.scrollTo(0, pageScroll[workspace]);
    if (focus) {
      const { title, button } = workspaces[workspace];
      // Returning to the deck should focus the visible slide and enable its keyboard controls.
      const currentSlide =
        workspace === 'rationale' && rationale.querySelector('.dr-slide[data-current-slide] h2');
      if (currentSlide) currentSlide.tabIndex = -1;
      (currentSlide || title || button).focus({ preventScroll: true });
    }
    rememberWorkspace(workspace);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopModelMotion();
    else if (activeWorkspace === 'massing' || companionMotionViews.some(({ phase }) => !phase.hidden)) startModelMotion();
  });

  for (const [name, { button }] of Object.entries(workspaces))
    button.addEventListener('click', () => showWorkspace(name));

  function revealProjectSetting(control) {
    const owner = project.hidden ? lastStudyWorkspace : activeWorkspace;
    if (owner === 'explore') showWorkspace('massing', false);
    else if (project.hidden) showWorkspace(owner, false);
    if (settings.hidden) {
      settingsVisibility[activeWorkspace] = true;
      syncSettings();
      syncSharedModuleSettings();
    }
    const tab = control.closest('[role="tabpanel"][hidden]');
    if (tab) $(tab.getAttribute('aria-labelledby')).click();
    if (control.closest('#topologyControls[hidden]')) setTopologyOpen(true);
  }

  $('materialModuleDesignSettings').onclick = () => {
    const target = $('uniqueModules');
    revealProjectSetting(target);
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
    target.focus({ preventScroll: true });
  };

  initSettingsSearch(settings, workspaces, (workspace, control) => {
    if (workspace) {
      showWorkspace(workspace, false);
      // Site tools live in the plan or terrain view. Switching views leaves the placement intact.
      if (workspace === 'site') {
        if (control.closest('#sitePlanPanel[hidden], #sitePlanField[hidden], #sitePlanExtentField[hidden]'))
          $('sitePlaceMode').click();
        else if (control.closest('#siteTerrainPanel[hidden]')) $('siteTerrainMode').click();
      }
      if (workspace === 'drawings') openDrawingWorkspace.revealSetting(control);
      if (workspace === 'explore' && control.closest('#exploreSectionControls')) $('openRender').click();
      return;
    }
    revealProjectSetting(control);
  });
  document.addEventListener('west-village-change', () => {
    syncSharedModuleSettings();
    if (activeWorkspace === 'massing') refreshDeferredMassing();
  });
  document.addEventListener('poly-nation-settings-tab-change', syncSharedModuleSettings);
  // Refresh the study people are looking at. Other studies take current inputs when they open.
  function refreshActiveView(fit = false) {
    const materials = () => materialWorkspace.assignments();
    if (activeWorkspace === 'site') siteWorkspace.open(model, materials());
    if (activeWorkspace === 'materials') materialWorkspace.open();
    if (activeWorkspace === 'build') openBuildWorkspace(model, materials(), fit);
    if (activeWorkspace === 'explore') exploreWorkspace.open(model, materials());
    if (activeWorkspace === 'drawings') openDrawingWorkspace(model, materials());
    if (activeWorkspace === 'climate') climateWorkspace.open(model);
    if (activeWorkspace === 'print') printWorkspace.open(model);
    if (activeWorkspace === 'rationale') refreshRationaleSlide(rationale.querySelector('[data-current-slide]'));
  }
  document.addEventListener('poly-nation-design-change', () => {
    syncSharedModuleSettings();
    refreshActiveView();
  });
  document.addEventListener('poly-nation-crane-change', () => refreshActiveView());
  document.addEventListener('poly-nation-appearance-change', () => {
    massingMeshDirty = true;
    if (activeWorkspace === 'massing') refreshDeferredMassing();
    else refreshActiveView();
  });
  // The jury presentation has its own reading sequence and returns to the live study it came from.
  for (const id of ['drBack', 'drBottomBack'])
    $(id).addEventListener('click', () => showWorkspace(lastStudyWorkspace));
  const referenceFigures = [...rationale.querySelectorAll('img[data-project-image]')].map(img => {
    const credit = img.closest('figure')?.querySelector('.dr-project-image-source');
    return { img, src: img.getAttribute('src'), source: img.dataset.projectSource, alt: img.alt, credit, note: credit?.textContent };
  });
  const livePresentation = initRationalePresentation(rationale,()=>({model,assignments:materialWorkspace.assignments()}));
  function closeRationale() {
    livePresentation.close();
    clearProjectImages();
    for (const { img, src, source, alt, credit, note } of referenceFigures) {
      if (img.getAttribute('src') !== src) img.setAttribute('src', src);
      img.dataset.projectSource = source;
      img.alt = alt;
      if (credit) credit.textContent = note;
    }
  }
  function refreshRationaleSlide(slide) {
    livePresentation.refresh(slide);
    if (rationale.hidden || !slide?.querySelector('[data-project-image]')) return;
    requestAnimationFrame(() => {
      if (!rationale.hidden && slide.hasAttribute('data-current-slide'))
        updateProjectFigures(slide, projectImageSet(model, materialWorkspace.assignments()),rationale.classList.contains('dr-presenting'));
    });
  }
  const presentation = initRationaleSlides(rationale, refreshRationaleSlide);
  projectNavigation = {
    exportDesign() {
      return {
        workspace: activeWorkspace, lastStudyWorkspace, settingsVisible: settingsVisibility.massing,
        settingsTab: settings.querySelector('.panel-tabs [aria-selected="true"]')?.id,
        topologyOpen: !$('topologyControls').hidden,
        presentation: presentation.exportDesign()
      };
    },
    restoreDesign(saved) {
      if (saved) {
        const tab = typeof saved.settingsTab === 'string' ? $(saved.settingsTab) : null;
        if (tab?.matches('.panel-tabs [role="tab"]')) tab.click();
        settingsVisibility = { massing: saved.settingsVisible !== false };
        syncSettings();
        if (typeof saved.topologyOpen === 'boolean') setTopologyOpen(saved.topologyOpen);
        if (saved.lastStudyWorkspace === 'render') lastStudyWorkspace = 'explore';
        else if (Object.hasOwn(workspaces, saved.lastStudyWorkspace) && saved.lastStudyWorkspace !== 'rationale')
          lastStudyWorkspace = saved.lastStudyWorkspace;
        presentation.restoreDesign(saved.presentation);
        if (saved.workspace === 'render') {
          exploreWorkspace.restoreRenderView();
          showWorkspace('explore', false);
          return;
        }
        if (Object.hasOwn(workspaces, saved.workspace) && saved.workspace !== activeWorkspace) {
          showWorkspace(saved.workspace, false);
          return;
        }
      }
      syncSharedModuleSettings();
      if (activeWorkspace === 'massing') refreshDeferredMassing();
      else refreshActiveView();
    }
  };
  $('drPrint').addEventListener('click', async () => {
    await appWork.run('Preparing project images…', async () => {
      if (rationale.hidden) return;
      updateProjectFigures(rationale, projectImageSet(model, materialWorkspace.assignments()));
      await Promise.allSettled([...rationale.querySelectorAll('[data-project-image]')].map(image => image.decode()));
    });
    if (!rationale.hidden) window.print();
  });
  const openPresentation = new URLSearchParams(location.search).has('presentation');
  const startupWorkspace = openPresentation ? 'rationale' : initialWorkspace === 'render' ? 'explore' :
    Object.hasOwn(workspaces, initialWorkspace) ? initialWorkspace : 'massing';
  if (window.polyNationSceneBake || window.polyNationProjectEditor) {
    // Desktop supplies its project after loading these scripts.
    project.hidden = true;
    for (const { panel } of Object.values(workspaces)) panel.hidden = true;
  } else if (restoreSaved()) {
    initCrossUI();
    wheelRender();
    if (initialWorkspace === 'render') exploreWorkspace.restoreRenderView();
    const workspace = window.polyNationNativeDrawing ? 'drawings' : startupWorkspace;
    showWorkspace(workspace, workspace !== 'massing');
    if (openPresentation) {
      presentation.showFragment();
      livePresentation.open();
    }
  } else {
    appWork.run('Opening Poly Nation…', () => {
      openDefaultProject(window.polyNationNativeDrawing && !openPresentation ? 'drawings' : undefined);
      if (openPresentation) {
        showWorkspace('rationale');
        presentation.showFragment();
        livePresentation.open();
      }
    });
  }
})();
