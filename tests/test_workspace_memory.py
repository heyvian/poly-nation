"""Check that switching studies releases preview geometry and keeps the shared project."""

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
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Reproduce a browser retaining the pre-fix stylesheet across a deployment.
    cached_style = (ROOT / 'assets/styles/laboratory.css').read_text().replace(',#explorePhase[hidden]', '')
    page.route(lambda url: url.split('?')[0].endswith('/assets/styles/laboratory.css'),
               lambda route: route.fulfill(content_type='text/css', body=cached_style))
    page.add_init_script('''(() => {
      sessionStorage.setItem('poly-nation-active-view', 'site');
      localStorage.setItem('poly-nation-massing-lab-v2.5', JSON.stringify({schemaVersion:18,
        state:{floors:2,modules:6,simRunning:false,animateSwing:false}}));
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
      const soundTimers = window.soundTimers = new Set(), startTimer = window.setInterval, stopTimer = window.clearInterval;
      window.setInterval = function (callback, delay, ...args) {
        const id = startTimer.call(this, callback, delay, ...args);
        if (delay === 95) soundTimers.add(id);
        return id;
      };
      window.clearInterval = function (id) {
        soundTimers.delete(id);
        return stopTimer.call(this, id);
      };
    })()''')
    page.goto(url)
    assert page.evaluate('Object.keys(previewResources).length === 0 && modelMotionFrame === 0')
    cdp = page.context.new_cdp_session(page)
    page.evaluate('''() => {
      const upload = uploadWebGLMesh;
      const lastScene = window.workspaceMeshes = {};
      uploadWebGLMesh = (gl, renderer, mesh) => {
        lastScene[gl.canvas.id] = new WeakRef(mesh);
        upload(gl, renderer, mesh);
      };
    }''')

    assert page.evaluate('''() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      const ctx = canvas.getContext('2d');
      const {triangle, finish} = softwareDepthPainter(ctx, 8, 8, 1, () => {});
      const face = (z, fill, alpha = 1) => triangle({pts:[[0,0,z],[0,8,z],[8,0,z]], z, fill, alpha});
      face(3, [255,0,0]);
      face(1, [0,0,255]);
      face(4, [0,255,0], .5);
      face(2, [0,0,255], .5);
      finish([]);
      return Array.from(ctx.getImageData(1, 1, 1, 1).data).join() === '128,128,0,255';
    }''')

    def open_view(name):
        page.locator('#open' + name).click()

    def check_canvas(canvas_id, others):
        page.wait_for_function('id => previewResources[id]?.Buffer > 0 && $(id).width > 1', arg=canvas_id)
        assert page.evaluate('''ids => ids.every(id => Object.values(previewResources[id] ?? {}).every(n => n === 0)
            && $(id).width === 1 && $(id).height === 1)''', others)
        assert page.evaluate('id => $(id).getContext("webgl").getError() === 0', canvas_id)

    def check_scene_released(*canvas_ids):
        assert page.evaluate('ids => ids.every(id => workspaceMeshes[id] instanceof WeakRef)', canvas_ids)
        cdp.send('HeapProfiler.collectGarbage')
        retained = page.evaluate('ids => ids.filter(id => workspaceMeshes[id]?.deref() !== undefined)', canvas_ids)
        assert not retained, f'Closed workspace still owns a scene for {retained}'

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
    open_view('Explore')
    check_canvas('exploreCanvas', ['canvas', 'materialsCanvas', 'buildCanvas'])
    sound = page.locator('#explorePhase [data-scene-sound]')
    sound.click()
    expect(sound).to_have_attribute('aria-pressed', 'true')
    page.wait_for_function('soundTimers.size === 1')
    expect(page.locator('#renderPhase')).to_be_hidden()
    open_view('Render')
    check_canvas('renderCanvas', ['exploreCanvas'])
    expect(page.locator('#renderCanvas')).to_be_visible()
    expect(page.locator('#worldPhase')).to_be_hidden()
    page.locator('#exploreOrbit').click()
    check_canvas('exploreCanvas', ['renderCanvas'])
    open_view('Massing')
    check_canvas('canvas', ['materialsCanvas', 'buildCanvas', 'exploreCanvas', 'renderCanvas'])
    check_scene_released('exploreCanvas', 'renderCanvas')
    assert page.evaluate('camera.az === previousAngle && occupancy === liveVisitors && occupancy.clock === 2')

    open_view('Drawings')
    expect(page.locator('#exportDrawing')).to_be_enabled(timeout=30000)
    assert page.evaluate('modelMotionFrame === 0 && gpu === null && softwareMesh === null')
    assert page.evaluate("soundTimers.size === 0 && localStorage.getItem('poly-nation-sound-enabled') === '1'")
    page.locator('#drawingDocument').select_option('circulation')
    expect(page.locator('#printDocument')).to_be_enabled()
    open_view('Rationale')
    expect(page.locator('#documentPages > *')).to_have_count(0)
    expect(page.locator('#drawingSheet [data-layer="Artwork"] > * > *')).to_have_count(0)
    expect(page.locator('#drLiveSite')).to_have_attribute('data-live-state', 'ready', timeout=90000)
    check_canvas('drLiveCanvas', ['renderCanvas'])
    page.locator('#drTopic').select_option(label='Site and water')
    expect(page.locator('#drSite')).to_have_attribute('data-current-slide', '')
    expect(page.locator('#drLiveView')).to_contain_text('Filtration beds and public walk')
    page.locator('#drPresent').click()
    expect(page.locator('#drLiveSite')).to_be_hidden()
    page.wait_for_function('modelMotionFrame === 0')
    assert page.evaluate('Object.values(previewResources.drLiveCanvas).every(count => count === 0)')
    check_scene_released('drLiveCanvas')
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
    check_scene_released('siteCanvas')
    expect(page.locator('#sitePlanImage')).to_have_attribute('href', 'assets/site/water-circulation.webp')
    page.locator('#siteTerrainMode').click()
    check_canvas('siteCanvas', ['canvas', 'materialsCanvas', 'buildCanvas', 'renderCanvas'])

    # Calgary's optional GPU buffer should be released immediately when disabled,
    # including when the survey response arrives after the toggle was turned off.
    page.evaluate('''() => {
      exploreWorkspace.restoreDesign({city:false});
      window.loadSurvey = loadCalgaryMassing;
      loadCalgaryMassing = () => new Promise(resolve => {
        window.finishSurvey = () => resolve({buildings:[]});
      });
    }''')
    open_view('Explore')
    check_canvas('exploreCanvas', ['canvas', 'siteCanvas'])
    expect(sound).to_have_attribute('aria-pressed', 'true')
    page.wait_for_function('soundTimers.size === 1')
    sound.click()
    expect(sound).to_have_attribute('aria-pressed', 'false')
    page.locator('#exploreDisplay summary').click()
    city = page.locator('#worldCityContext')
    page.evaluate('window.exploreBufferCount = previewResources.exploreCanvas.Buffer')
    city.check()
    page.evaluate('finishSurvey()')
    page.wait_for_function('previewResources.exploreCanvas.Buffer === exploreBufferCount + 1')
    city.uncheck()
    assert page.evaluate('previewResources.exploreCanvas.Buffer === exploreBufferCount')
    city.check()
    city.uncheck()
    page.evaluate('''async () => {
      finishSurvey();
      await new Promise(requestAnimationFrame);
      loadCalgaryMassing = loadSurvey;
    }''')
    assert page.evaluate('previewResources.exploreCanvas.Buffer === exploreBufferCount')

    open_view('Massing')
    check_canvas('canvas', ['siteCanvas', 'materialsCanvas', 'buildCanvas', 'renderCanvas', 'exploreCanvas'])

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
