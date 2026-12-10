"""Check the extreme-day model and its live envelope controls."""
# The study contrasts weather exposure at the atrium with controlled comfort in the occupied core.

import os
import re
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


root = Path(__file__).resolve().parents[1]
with serve_lab(root) as url, sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium') or None,
        args=['--no-sandbox', '--disable-webgl'],
    )
    page = browser.new_page(viewport={'width': 1350, 'height': 800}, accept_downloads=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    page.locator('#openClimate').click()
    expect(page.locator('#climateTitle')).to_have_text('Core heat & daylight')
    expect(page.locator('#climateWeather')).to_contain_text('−36.2 °C to −27.2 °C')
    expect(page.locator('#climateMetrics')).to_contain_text('Feels like beside the atrium')
    expect(page.locator('#climateInterpretation')).to_contain_text('Peak heating')
    expect(page.locator('#climatePlan')).to_contain_text('Core')
    expect(page.locator('#climateSection [data-climate-atrium-floor]')).to_have_count(1)
    expect(page.locator('#climateSection [data-level]')).to_have_count(page.evaluate('model.layers.length'))
    expect(page.locator('#climateWeatherSource')).to_have_attribute('href', re.compile('Year=2024'))
    checks = page.evaluate('''() => {
      const bare = { ...model, sitePlan: null, siteGeometry: null, dockSeal: 'winter', atriumHeat: 'off',
        atriumEnvelope: { opaqueFraction: 0, finMode: 'none', canalMode: 'open' } };
      const canal = { openingArea: 120, glazingArea: 0, residualOpenArea: 120 };
      const makeCanal = (aperture) => ({ ...bare,
        sitePlan: { angle: 0, canalAtrium: aperture } });
      const open = runClimateStudy(makeCanal(canal));
      const shut = runClimateStudy(makeCanal({ ...canal, glazingArea: 145, residualOpenArea: 0 }));
      const hazy = runClimateStudy({ ...bare, atriumEnvelope: { ...bare.atriumEnvelope, finMode: 'shade',
        opaqueFraction: 0.6 } }, { day: 'hot' });
      const hot = runClimateStudy(bare, { day: 'hot' });
      const largerOpening = { openingArea: 550, glazingArea: 0, residualOpenArea: 550 },
        exposed = runClimateStudy(makeCanal(largerOpening)),
        tempered = runClimateStudy({ ...makeCanal(largerOpening), atriumHeat: 'tempered' });
      const ground = 0, afternoon = 13;
      const heating = rows => rows.reduce((daily, hour) => daily + climateSum(hour.zones, 'heat'), 0);
      const traces = [open, shut, hazy, hot].flatMap(result => [result.free, result.controlled]);
      return {
        hourly: traces.every(trace => trace.length === 24 && trace.every(hour =>
          [hour.outside, hour.roofSolar, ...hour.zones.flatMap(Object.values)].every(Number.isFinite))),
        setpoints: [open, shut, hazy, hot].every(result => result.controlled.every(hour =>
          hour.zones.every(zone => zone.coreAir >= 20 && zone.coreAir <= 26))),
        weather: open.weather.temperatures.includes(-36.2) && hot.weather.temperatures.includes(36.5),
        sky: climateSun(222, 13).altitude > climateSun(14, 13).altitude &&
          hot.controlled[0].zones[ground].lux === 0,
        seal: heating(shut.controlled) < heating(open.controlled) &&
          shut.controlled[afternoon].zones[ground].atrium > open.controlled[afternoon].zones[ground].atrium,
        levels: open.controlled[afternoon].zones.length === model.layers.length &&
          (model.layers.length === 1 || open.controlled[afternoon].zones.at(-1).atrium >
            open.controlled[afternoon].zones[ground].atrium),
        shade: hazy.controlled[afternoon].roofSolar < hot.controlled[afternoon].roofSolar &&
          hazy.controlled[afternoon].zones[ground].lux < hot.controlled[afternoon].zones[ground].lux,
        tempering: tempered.controlled.some((hour, i) => climateSum(hour.zones, 'atriumHeat') > 0 &&
          hour.zones[ground].atriumAir > exposed.controlled[i].zones[ground].atriumAir + 0.1) &&
          hot.controlled.every(hour => climateSum(hour.zones, 'atriumHeat') === 0)
      };
    }''')
    assert all(checks.values()), (checks, errors)
    panels = page.evaluate('''() => {
      const config = { ...model, solarMast: true, solarGantry: true, crane: { ...model.crane, solar: true } },
        assignments = { moduleDesign: { enabled: true } },
        pv = climatePhotovoltaics(config, assignments, state.seed),
        weather = climateWeatherDay('cold'), noon = climateWeatherAt(weather, 13), night = climateWeatherAt(weather, 0),
        units = config.slots.filter(slot => !slot.blocked && slot.p !== EMPTY),
        unitsWithPanels = units.filter(slot => moduleMaterialSelection(config, slot, assignments, state.seed).solar.length);
      return [pv.mast.length > 0, pv.gantry.length > 0, unitsWithPanels.length > units.length * 0.25,
        pv.output(pv.modules.filter(panel => panel.north), noon) > 0,
        pv.output([...pv.mast, ...pv.gantry], noon) > 0, pv.output(pv.modules, night) === 0];
    }''')
    assert all(panels), panels

    fins = page.evaluate('''() => {
      const date = '2026-07-21', times = [540, 780, 1020], bearing = 104 * Math.PI / 180;
      return ['tracking', 'shade', 'open'].map(mode => {
        const envelope = { atriumEnvelope: { finMode: mode, opaqueFraction: 0.25 }, sitePlan: { angle: bearing } },
          mesh = meshBuilder();
        drawAtriumRoofPanels(mesh, envelope, { inner: 4, outer: 8, glazeLayer: 'Glass', alpha: 0.4,
          point: (r, angle) => [r * Math.cos(angle), 10, r * Math.sin(angle)] });
        const { solid, blades } = mesh.atriumFins, first = mesh.solid.slice(solid, solid + 120);
        return times.every(minute => {
          const direction = siteDaylight(date, minute).direction,
            { altitude, heading } = atriumFinSolarAngles(direction, bearing),
            c = Math.cos(altitude);
          poseAtriumFins(mesh, direction);
          if (mode === 'open') return first.every((value, i) => mesh.solid[solid + i] === value);
          return blades.every(({ pivot, angle }, i) => {
            const offset = solid + i * 120, normal = mesh.solid.slice(offset + 3, offset + 6),
              radial = c * Math.cos(heading - angle), up = Math.sin(altitude),
              light = [c * Math.cos(heading), up, c * Math.sin(heading)],
              incidence = normal.reduce((sum, value, axis) => sum + value * light[axis], 0);
            return pivot.every((value, axis) => Math.abs((mesh.solid[offset + axis] +
              mesh.solid[offset + 20 + axis]) / 2 - value) < 1e-8) &&
              (mode === 'tracking' ? Math.abs(incidence) < 0.14 :
                incidence > 0.98 * Math.hypot(radial, up));
          });
        });
      });
    }''')
    assert all(fins), fins

    page.locator('#climateDay').select_option('hot')
    expect(page.locator('#climateWeather')).to_contain_text('15.8 °C to 36.5 °C')
    page.locator('#climateFins').select_option('tracking')
    page.wait_for_function('model.atriumEnvelope.finMode === "tracking"')
    page.locator('#climateOpaque').evaluate('slider => { slider.value = 55; slider.dispatchEvent(new Event("change")); }')
    expect(page.locator('#climateOpaqueValue')).to_have_text('55%')
    expect(page.locator('#climateSection')).to_contain_text('55% insulated')
    assert page.evaluate('model.atriumEnvelope.opaqueFraction') == 0.55
    page.locator('#climateHour').focus()
    page.keyboard.press('Home')
    expect(page.locator('#climateTime')).to_have_text('00:30 MST')
    expect(page.locator('#climateMetrics')).to_contain_text('0 lx')
    expect(page.locator('#climateDiagramNote')).to_contain_text('Sun below the horizon')
    with page.expect_download() as exported:
        page.locator('#climateCsv').click()
    assert exported.value.suggested_filename == 'poly-nation-climate-2018-08-10.csv'
    csv = exported.value.path().read_text().splitlines()
    assert len(csv) == page.evaluate('model.layers.length') * 24 + 1
    assert csv[1].startswith('2018-08-10,00:30,1,')
    page.reload()
    expect(page.locator('#climatePhase')).to_be_visible()
    expect(page.locator('#climateDay')).to_have_value('hot')
    expect(page.locator('#climateFins')).to_have_value('tracking')

    linked = page.evaluate('''() => {
      restoreProjectInputs(POLY_NATION_DEFAULT_PROJECT);
      climateSelection.floor = 0;
      climateWorkspace.open(model);
      const placed = siteWorkspace.designModel(model), windows = climateRoomWindows(placed),
        context = climateDiagramContext(placed, windows), wet = placed.sitePlan.canalAtrium,
        count = document.querySelectorAll('#climatePlan [data-climate-windows] polyline').length,
        offset = Math.hypot(...context.at(0)), section = document.querySelector('#climateSection'),
        withWindows = runClimateStudy(placed, {windows}),
        withoutWindows = runClimateStudy(placed, {windows:placed.layers.map(()=>[])});
      return {
        currentPlacement: Math.abs(context.site.angle*180/Math.PI-104)<.01 && context.floors.length===7 &&
          document.querySelector('#climatePlacement').textContent.includes('104°'),
        actualCut: offset>.1 && document.querySelector('#climatePlan [data-climate-cut]') &&
          section.querySelector('[data-climate-section-water]') && context.cutAperture.length>0 &&
          section.querySelector('[data-climate-atrium-floor]'),
        publicDock: wet.portal.dockLength>10 && document.querySelector('#climatePlan [data-climate-dock]') &&
          document.querySelector('#climatePlan [data-climate-walk]'),
        fittedWindows: count>0 && count===windows[0].length &&
          Math.abs(climateSum(withWindows.controlled[13].zones,'heat')-
            climateSum(withoutWindows.controlled[13].zones,'heat'))>.001,
        defaultFins: document.querySelector('#climateFins').value==='open' &&
          section.textContent.includes('Fixed-open fins')
      };
    }''')
    assert all(bool(value) for value in linked.values()), linked

    page.set_viewport_size({'width': 360, 'height': 780})
    widths = page.evaluate('''() => [document.documentElement, document.querySelector('#climatePhase')]
      .map(element => [element.scrollWidth, element.clientWidth])''')
    assert all(actual <= width for actual, width in widths), widths
    assert not errors, errors
    browser.close()

print('Climate workspace, envelope controls, extreme-day traces and mobile view passed.')
