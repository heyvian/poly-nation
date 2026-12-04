'use strict';

// Labels and breadcrumbs come from the actual controls. Add aliases for terms people use
// to describe the design, and name the prerequisite when a setting is conditional.
const SETTING_KEYWORDS = {
  moduleSolar: 'solar panels photovoltaics photovoltaic pv module roof renewable energy',
  solarMast: 'photovoltaics photovoltaic pv tower renewable energy',
  solarGantry: 'photovoltaics photovoltaic pv crane renewable energy',
  atriumFinMode: 'louvres louvers sun shade glazing',
  siteSeason: 'winter summer snow ice weather',
  siteWeather: 'sky cloud clouds overcast precipitation rain snow wind clear',
  siteSunTime: 'time of day nighttime night daylight sunset sunrise',
  siteVisitors: 'people walkers occupancy population crowd',
  siteAttractionTool: 'rides attractions ocean motion rollercoaster ferris wheel coaster track loop corkscrew inversion overpass crossover',
  siteSubgradeMode: 'firehall fireboat rescue slips below ground subgrade basement cutaway',
  drawingSiteContext: 'site context lines opacity light darker',
  drawingSiteExtent: 'whole site all district west village parcel rides drawing coverage',
  drawingModulePlanLayout: 'module cut plans cassette floor sheets tabloid 11x17',
  renderInterior: 'lighting brightness night',
  materialScope: 'assign materials finishes cladding'
};

const UNIQUE_MODULES_REQUIRED = ['uniqueModules', 'Available when Generate unique units is on.'];
const SETTING_REQUIREMENTS = {
  moduleExteriorOptions: UNIQUE_MODULES_REQUIRED,
  moduleSimilarity: UNIQUE_MODULES_REQUIRED,
  bridgeSeatSetting: ['atriumBridges', 'Available when atrium bridges are on.'],
  designSiteDepthField: ['designSiteCondition', 'Available with proposed canals.'],
  siteDepthField: ['siteCondition', 'Available with proposed canals.'],
  sitePlazaTypeField: ['siteAttractionTool', 'Choose Add plaza or court to see this setting.'],
  materialTargetField: ['materialScope', 'Choose a by-program scope to see this setting.'],
  paintPalette: ['materialScope', 'Choose All modules or Modules by program to see this setting.'],
  slidePaintPalette: ['materialScope', 'Choose Water slide to see this setting.'],
  cranePaintPalette: ['materialScope', 'Choose Crane & swing steelwork to see this setting.'],
  atriumMaterialFields: ['materialScope', 'Choose Greenhouse atrium to see this setting.'],
  phase3DrawingControls: ['drawingDocument', 'Choose All deliverables · Phase 3 to see this setting.'],
  siteDrawingControls: ['drawingDocument', 'Choose West Village site sections to see this setting.'],
  craneDrawingControls: ['drawingDocument', 'Choose Crane study drawings to see this setting.'],
  lobbyDrawingControls: ['drawingDocument', 'Choose Shared lobby drawings to see this setting.'],
  modulePlanDrawingControls: ['drawingDocument', 'Choose Module cut plans to see this setting.'],
  singleDrawingControls: ['drawingDocument', 'Choose Single drawing to see this setting.']
};

// Tabs, collapsed topology and the Site camera modes can be opened without editing the design.
const SEARCH_REVEALABLE = '[role="tabpanel"], #topologyControls, #sitePlanPanel, #sitePlanField, #sitePlanExtentField, #siteTerrainPanel';

function settingRequirement(control, root) {
  let required = null;
  for (let group = control; group && group !== root; group = group.parentElement) {
    if (!group.hidden || group.matches(SEARCH_REVEALABLE)) continue;
    if (!Object.hasOwn(SETTING_REQUIREMENTS, group.id)) return false;
    required = SETTING_REQUIREMENTS[group.id];
  }
  return required;
}

function settingText(element) {
  if (!element) return '';
  const copy = element.cloneNode(true);
  copy.querySelectorAll('input, select, textarea, output, .field-unit, [hidden], [aria-hidden="true"]')
    .forEach(part => part.remove());
  return copy.textContent.replace(/\s+/g, ' ').trim();
}

function settingPath(control, title) {
  const tab = control.closest('[role="tabpanel"]'),
    tabName = tab ? settingText($(tab.getAttribute('aria-labelledby'))) : '',
    parent = control.matches('summary') ? control.parentElement.parentElement : control.parentElement,
    details = parent.closest('details'),
    siteMode = control.closest('#sitePlanPanel, #sitePlanField, #sitePlanExtentField') ? $('sitePlaceMode')
      : control.closest('#siteTerrainPanel') ? $('siteTerrainMode') : null,
    group = siteMode ?? details?.querySelector(':scope > summary') ??
      control.closest('fieldset')?.querySelector(':scope > legend') ??
      control.closest('.section, .site-control-group')?.querySelector(':scope > h2, :scope > h3');
  return [title, tabName, settingText(group)].filter(Boolean).join(' › ');
}

function settingWords(value) {
  return value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .match(/[a-z0-9]+/g) ?? [];
}

function settingSearchRank({ titleWords, keywords, pathWords }, terms) {
  const matches = (words, term) => words.some(word =>
    word.startsWith(term) || (term.length > 3 && term.endsWith('s') && word === term.slice(0, -1)));
  let score = 0;
  for (const term of terms) {
    if (titleWords.includes(term)) score += 9;
    else if (matches(titleWords, term)) score += 7;
    else if (matches(keywords, term)) score += 4;
    else if (matches(pathWords, term)) score += 2;
    else return 0;
  }
  if (titleWords.join(' ').startsWith(terms.join(' '))) score += 8;
  return score;
}

function initSettingsSearch(settings, workspaces, reveal) {
  const trigger = $('openSettingsSearch'), dialog = $('settingsSearchDialog'), input = $('settingsSearchInput'),
    results = $('settingsSearchResults'), status = $('settingsSearchStatus'),
    roots = [{ root: settings, workspace: null, title: 'Project settings' },
      ...Object.entries(workspaces).filter(([name]) => name !== 'rationale').map(([workspace, { panel, button }]) =>
        ({ root: panel, workspace, title: settingText(button) }))];
  let index = [];

  function updateIndex() {
    index = roots.flatMap(({ root, workspace, title }) =>
      [...root.querySelectorAll('input:not([type="hidden"], [type="file"], .num-edit), select, textarea, summary, button[aria-pressed]')]
        .flatMap(control => {
          if (control.closest('.material-swatches, .assembly-cards')) return [];
          const required = settingRequirement(control, root);
          if (required === false) return [];
          const label = settingText(control.labels?.[0]) || control.getAttribute('aria-label') ||
            (control.matches('button, summary') ? settingText(control) : '');
          if (!label) return [];
          const path = settingPath(control, title),
            options = control instanceof HTMLSelectElement
              ? [...control.options].filter(option => !option.hidden && !option.disabled).map(option => option.text).join(' ')
              : '';
          return [{ control, root, workspace, label, path, required, titleWords: settingWords(label),
            keywords: settingWords((SETTING_KEYWORDS[control.id] ?? '') + ' ' + options), pathWords: settingWords(path) }];
        }));
  }

  function goToSetting(entry) {
    dialog.close();
    reveal(entry.workspace, entry.control);
    requestAnimationFrame(() => {
      const saved = entry.control, control = saved.id ? $(saved.id) ?? saved : saved,
        required = settingRequirement(control, entry.root), destination = required ? $(required[0]) : control;
      for (let parent = destination?.parentElement; parent; parent = parent.parentElement)
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      if (!destination?.getClientRects().length) return;
      const row = destination.labels?.[0] ?? destination;
      row.scrollIntoView({ block: 'center', inline: 'nearest' });
      const focus = destination.disabled ? row : destination;
      if (destination.disabled && !focus.hasAttribute('tabindex')) {
        focus.tabIndex = -1;
        focus.addEventListener('blur', () => focus.removeAttribute('tabindex'), { once: true });
      }
      focus.focus({ preventScroll: true });
      // Keep the destination visible through a slow model redraw, until the user leaves it.
      row.classList.add('settings-search-target');
      focus.addEventListener('blur', () => row.classList.remove('settings-search-target'), { once: true });
    });
  }

  function search() {
    const terms = settingWords(input.value).filter(word => !['where', 'is', 'are', 'the', 'settings', 'setting'].includes(word)),
      matches = terms.length ? index.map(entry => ({ entry, score: settingSearchRank(entry, terms) }))
        .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score) : [],
      visible = matches.slice(0, 10);
    status.textContent = !terms.length ? '' : matches.length > visible.length
      ? `Showing ${visible.length} of ${matches.length} matching settings`
      : visible.length ? `${visible.length} matching ${visible.length === 1 ? 'setting' : 'settings'}` : 'No matching settings.';
    results.replaceChildren(...visible.map(({ entry }) => {
      const item = document.createElement('li'), button = document.createElement('button'),
        name = document.createElement('strong'), path = document.createElement('span');
      button.type = 'button';
      name.textContent = entry.label;
      path.className = 'settings-search-path';
      path.textContent = entry.path;
      button.append(name, path);
      if (entry.required) {
        const note = document.createElement('span');
        note.className = 'settings-search-note';
        note.textContent = entry.required[1];
        button.append(note);
      }
      button.onclick = () => goToSetting(entry);
      item.append(button);
      return item;
    }));
    results.scrollTop = 0;
  }

  function open() {
    if (dialog.open) return input.focus();
    if (document.querySelector('dialog[open]')) return;
    materialWorkspace.settings({ takeoff: false });
    updateIndex();
    input.value = '';
    search();
    dialog.showModal();
  }

  trigger.onclick = open;
  $('closeSettingsSearch').onclick = () => dialog.close();
  input.addEventListener('input', search);
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
    if (document.querySelector('dialog[open]') && !dialog.open) return;
    event.preventDefault();
    open();
  });
  dialog.addEventListener('keydown', event => {
    const buttons = [...results.querySelectorAll('button')], selected = buttons.indexOf(event.target);
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    } else if (event.key === 'Enter' && event.target === input && buttons.length) {
      event.preventDefault();
      buttons[0].click();
    } else if (event.key === 'ArrowDown' && buttons.length && (event.target === input || selected >= 0)) {
      event.preventDefault();
      buttons[Math.min(selected + 1, buttons.length - 1)].focus();
    } else if (event.key === 'ArrowUp' && selected >= 0) {
      event.preventDefault();
      (buttons[selected - 1] ?? input).focus();
    }
  });
}
