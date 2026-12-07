"""Check that switching studies frees drawing memory and keeps the shared project."""

import os
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


ROOT = Path(__file__).resolve().parents[1]
with serve_lab(ROOT) as url, sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    )
    page = browser.new_page(viewport={'width': 1100, 'height': 780})
    page.set_default_timeout(30000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Reproduce a browser retaining the pre-fix stylesheet across a deployment.
    cached_style = (ROOT / 'assets/styles/laboratory.css').read_text().replace(',#explorePhase[hidden]', '')
    page.route(lambda url: url.split('?')[0].endswith('/assets/styles/laboratory.css'),
               lambda route: route.fulfill(content_type='text/css', body=cached_style))
    page.add_init_script('''(() => {
      sessionStorage.setItem('poly-nation-active-view', 'rationale');
      const active = window.previewResources = {};
      const resources = new WeakMap();
      for (const kind of ['Buffer', 'Program', 'Texture']) {
        const gl = WebGLRenderingContext.prototype;
        const create = gl['create' + kind], remove = gl['delete' + kind];
        gl['create' + kind] = function () {
          const resource = create.call(this), counts = active[this.canvas.id] ??= { Buffer: 0, Program: 0, Texture: 0 };
          if (resource) {
            counts[kind]++;
            resources.set(resource, counts);
          }
          return resource;
        };
        gl['delete' + kind] = function (resource) {
          const counts = resources.get(resource);
          if (counts) counts[kind]--;
          resources.delete(resource);
          return remove.call(this, resource);
        };
      }
    })()''')
    page.goto(url)
    page.evaluate('''() => {
      Object.assign(state, {floors: 2, modules: 6, simRunning: false, animateSwing: false});
      update();
    }''')
    assert page.evaluate('Object.keys(previewResources).length === 0 && modelMotionFrame === 0')

    def open_view(name):
        page.locator('#open' + name).click()

    def check_canvas(canvas_id, others):
        page.wait_for_function('id => previewResources[id]?.Buffer > 0 && $(id).width > 1', arg=canvas_id)
        assert page.evaluate('''ids => ids.every(id => Object.values(previewResources[id] ?? {}).every(n => n === 0)
            && $(id).width === 1 && $(id).height === 1)''', others)
        assert page.evaluate('id => $(id).getContext("webgl").getError() === 0', canvas_id)

    open_view('Massing')
    check_canvas('canvas', [])
    page.evaluate('''() => {
      camera.az += 0.4;
      window.previousAngle = camera.az;
      window.liveVisitors = occupancy;
      advanceScored(occupancy, 2);
    }''')
    open_view('Materials')
    check_canvas('materialsCanvas', ['canvas'])
    open_view('Build')
    check_canvas('buildCanvas', ['canvas', 'materialsCanvas'])
    open_view('Render')
    check_canvas('renderCanvas', ['canvas', 'materialsCanvas', 'buildCanvas'])
    expect(page.locator('#explorePhase')).to_be_hidden()
    open_view('Explore')
    check_canvas('exploreCanvas', ['renderCanvas'])
    expect(page.locator('#renderPhase')).to_be_hidden()
    open_view('Render')
    check_canvas('renderCanvas', ['exploreCanvas'])
    expect(page.locator('#renderCanvas')).to_be_visible()
    expect(page.locator('#explorePhase')).to_be_hidden()
    open_view('Massing')
    check_canvas('canvas', ['materialsCanvas', 'buildCanvas', 'renderCanvas'])
    assert page.evaluate('camera.az === previousAngle && occupancy === liveVisitors && occupancy.clock === 2')

    open_view('Drawings')
    expect(page.locator('#exportDrawing')).to_be_enabled()
    assert page.evaluate('modelMotionFrame === 0 && gpu === null && softwareMesh === null')
    page.locator('#drawingDocument').select_option('circulation')
    expect(page.locator('#printDocument')).to_be_enabled()
    open_view('Rationale')
    expect(page.locator('#documentPages > *')).to_have_count(0)
    expect(page.locator('#drawingSheet [data-layer="Artwork"] > * > *')).to_have_count(0)
    assert page.evaluate('modelMotionFrame === 0')
    page.locator('#drPresent').click()
    expect(page.locator('#drLiveSite')).to_have_attribute('data-live-state', 'ready')
    check_canvas('drLiveCanvas', ['renderCanvas', 'siteCanvas'])
    page.locator('#drTopic').select_option(label='Site and water')
    expect(page.locator('#drSite')).to_have_attribute('data-current-slide', '')
    expect(page.locator('#drLiveView')).to_contain_text('Inside the filtration atrium')
    page.locator('#drPresent').click()
    expect(page.locator('#drLiveSite')).to_be_hidden()
    page.wait_for_function('modelMotionFrame === 0')
    assert page.evaluate('Object.values(previewResources.drLiveCanvas).every(count => count === 0)')
    open_view('Drawings')
    expect(page.locator('#drawingDocument')).to_have_value('circulation')
    expect(page.locator('#printDocument')).to_be_enabled()

    open_view('Site')
    page.evaluate('''() => {
      siteWorkspace.restoreDesign({ ...siteWorkspace.exportDesign(), linkDesign: false, motion: false, attractions: {},
        terrain: {count: 17, datum: 1050, elevations: Array(289).fill(1050)} });
      update();
    }''')
    assert page.evaluate('modelMotionFrame === 0 && !previewResources.siteCanvas')
    place = page.locator('#sitePlaceMode')
    page.locator('#siteTerrainMode').click()
    check_canvas('siteCanvas', ['canvas', 'materialsCanvas', 'buildCanvas', 'renderCanvas'])
    place.click()
    assert page.evaluate('''modelMotionFrame === 0 && siteWorkspace.hasTerrain && $('siteCanvas').width === 1 &&
      Object.values(previewResources.siteCanvas).every(n => n === 0)''')
    expect(page.locator('#sitePlanImage')).to_have_attribute('href', 'assets/site/water-circulation.webp')
    page.locator('#siteTerrainMode').click()
    check_canvas('siteCanvas', ['canvas', 'materialsCanvas', 'buildCanvas', 'renderCanvas'])
    open_view('Massing')
    check_canvas('canvas', ['siteCanvas', 'materialsCanvas', 'buildCanvas', 'renderCanvas'])

    open_view('Print')
    page.locator('#printDetail').select_option('massing')
    page.locator('#printGenerate').click()
    check_canvas('printCanvas', ['canvas', 'siteCanvas', 'materialsCanvas', 'buildCanvas', 'renderCanvas'])
    page.locator('#printOriented').click()
    part = page.locator('#printPartList').input_value()
    open_view('Massing')
    check_canvas('canvas', ['printCanvas'])
    open_view('Print')
    check_canvas('printCanvas', ['canvas'])
    expect(page.locator('#printPartList')).to_have_value(part)
    expect(page.locator('#printOriented')).to_have_attribute('aria-pressed', 'true')

    assert not errors, errors
    browser.close()
    print('Workspace previews release their graphics resources and keep the project state.')
