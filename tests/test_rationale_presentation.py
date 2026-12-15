"""Check saved seasonal views, dock playback, and recovery in the web presentation."""

import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


ROOT = Path(__file__).resolve().parents[1]
SAVED_VIEWS = {
    'schemaVersion': 1,
    'order': [],
    'slides': {
        'drParcel4': {
            'departure': 'fade',
            'views': [
                {'label': label, 'az': -0.94, 'el': 0.65, 'half': 30, 'target': [0, 0, 0],
                 'look': {'season_compare': True, 'minute': minute, 'weather': weather}}
                for label, minute, weather in [('Morning split', 630, 'clear'), ('Afternoon split', 975, 'precipitation')]
            ],
        },
    },
}

with serve_lab(ROOT) as url, sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--disable-webgl'],
    )
    page = browser.new_page(viewport={'width': 1100, 'height': 760}, reduced_motion='reduce')
    page.set_default_timeout(30000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/presentation-views.json*', lambda route: route.fulfill(json=SAVED_VIEWS))
    page.add_init_script("sessionStorage.setItem('poly-nation-active-view', 'print')")
    page.goto(url + '#drParcel4')
    page.evaluate('''() => {
      Object.assign(state, {floors: 2, modules: 12, simRunning: false, animateSwing: false});
      siteWorkspace.restoreDesign({...siteWorkspace.exportDesign(), linkDesign: true, motion: false, attractions: {},
        terrain: {count: 17, datum: 1050, elevations: Array(289).fill(1050)}}, true);
      update({notifyViews: false});
      updateProjectFigures = () => {};
      paintSoftware = () => {};
      window.litSeason = {};
      window.presentationMesh = null;
      // Exercise the view lifecycle without loading the full district mesh or rasterizing either half.
      const build = buildRenderScene;
      buildRenderScene = (source, assignments, options) => {
        if (window.failNextLiveBuild) {
          window.failNextLiveBuild = false;
          throw new Error('Injected live view failure');
        }
        return {...build(source, assignments, {...options, extent:'building'}), district:true};
      };
      lightRenderScene = (mesh, conditions, daylight) => {
        litSeason[conditions.winter ? 'winter' : 'summer'] = [conditions.minutes, conditions.weather, daylight];
        if (!conditions.winter) presentationMesh = mesh;
      };
      $('openRationale').click();
    }''')
    expect(page.locator('#designRationale')).to_be_visible()
    expect(page.locator('#drParcel4')).to_have_attribute('data-current-slide', '')
    expect(page.locator('#drPresent')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#drWinterPane')).to_be_visible(timeout=30000)
    page.wait_for_function('litSeason.winter?.[0] === 630 && litSeason.summer?.[0] === 630')

    page.locator('#drLiveView').select_option(label='Afternoon split')
    page.wait_for_function('''Object.values(litSeason).length === 2 &&
      Object.values(litSeason).every(([minute,weather]) => minute === 975 && weather === 'precipitation')''')
    page.evaluate('''() => {
      $('renderDaylight').value = '80';
      document.dispatchEvent(new Event('west-village-light'));
    }''')
    page.wait_for_function('Object.values(litSeason).every(([, , daylight]) => daylight === .8)')

    page.emulate_media(reduced_motion='no-preference')
    page.evaluate('''() => {
      window.failNextLiveBuild = true;
      location.hash = '#dr09';
    }''')
    expect(page.locator('#drLiveSite')).to_have_attribute('data-live-state', 'unavailable', timeout=30000)
    expect(page.locator('#dr09')).to_have_attribute('data-current-slide', '')
    expect(page.locator('#dr09')).to_be_visible()
    expect(page.locator('#drNext')).to_be_enabled()
    expect(page.locator('#drWinterPane')).to_be_hidden()
    expect(page.locator('#drLiveFade')).to_have_css('opacity', '0')
    expect(page.locator('#drLiveConditions')).to_contain_text('Reframe to retry')

    page.emulate_media(reduced_motion='reduce')
    page.locator('#drLiveReframe').click()
    expect(page.locator('#drLiveSite')).to_have_attribute('data-live-state', 'ready', timeout=30000)
    page.wait_for_function('Boolean(presentationMesh?.dockStudy)')
    page.evaluate('''() => {
      window.initialDockStudy = presentationMesh.dockStudy;
      $('renderDaylight').value = '70';
      document.dispatchEvent(new Event('west-village-light'));
    }''')
    page.wait_for_function('litSeason.summer[2] === .7')
    assert page.evaluate('presentationMesh.dockStudy === initialDockStudy')
    assert not errors, errors
    browser.close()

print('Web presentation preserves seasonal and dock playback and recovers after a failed transition.')
