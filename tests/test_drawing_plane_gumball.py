"""Exercise direct cutting-plane editing on the orthographic sheet preview."""
import os
import re
import shutil
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


def handle_center(handle):
    expect(handle).to_be_visible(timeout=45_000)
    handle.scroll_into_view_if_needed()
    box = handle.bounding_box()
    return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2


def drag_handle(page, handle, dx, dy):
    x, y = handle_center(handle)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y + dy, steps=8)
    page.mouse.up()


def drawing_state(page):
    return page.evaluate('openDrawingWorkspace.exportDesign().settings')


def check_canal_presets(page, seed):
    result = page.evaluate('''seed => {
      const project = structuredClone(POLY_NATION_DEFAULT_PROJECT);
      Object.assign(project.state, {seed, simRunning:false, animateSwing:false});
      restoreProjectInputs(project);
      const saved = openDrawingWorkspace.exportDesign(), settings = {...saved.settings, document:'', detail:'',
        view:'plan', selected:1, source:'build', paper:'tabloid', orientation:'landscape', scale:250,
        planes:[{id:1,axis:'horizontal',angle:0,offset:1.2,flip:true}],
        placement:{x:1,y:-2,ground:true,modelUnits:true,mastCenter:true}};
      openDrawingWorkspace.restoreDesign({...saved,settings});
      if ($('drawingsPhase').hidden) $('openDrawings').click();
      else openDrawingWorkspace(model,materialWorkspace.assignments());
      $('drawingCutsTab').click();
      $('drawingCutPresets').open = true;

      const {sitePlan} = siteWorkspace.placedModel(model), cut = canalAtriumSectionCut(sitePlan),
        canalAngle = mod(Math.round(cut.angle*180/Math.PI),360), stairAngle = mod(canalAngle+90,360),
        radians = stairAngle*Math.PI/180, [x,z] = cut.at(0),
        stairOffset = Math.round(10*(Math.cos(radians)*(x-sitePlan.position[0]) +
                         Math.sin(radians)*(z-sitePlan.position[1])))/10;
      function choose(id) {
        const button = $(id);
        if (button.disabled || !button.getClientRects().length) throw Error(id+' is unavailable');
        button.click();
        return structuredClone(openDrawingWorkspace.exportDesign().settings);
      }
      const mast = choose('drawingCrossCanalMastSection'), stair = choose('drawingDockStairSection');
      // The preset updates the selected plane synchronously. Leave these expensive sheets unqueued.
      openDrawingWorkspace.close();
      return {mast,stair,canalAngle,stairAngle,stairOffset};
    }''', seed)
    if seed != 609:
        assert result['canalAngle'] != 189, result
    for kind, angle, offset in [
        ('mast', 189 if seed == 609 else result['canalAngle'], 0),
        ('stair', result['stairAngle'], result['stairOffset']),
    ]:
        state = result[kind]
        assert state['selected'] == 1 and len(state['planes']) == 1, (seed, kind, state['planes'])
        plane = state['planes'][0]
        assert (plane['axis'], plane['angle'], plane['offset'], plane['flip']) == ('vertical', angle, offset, False), (
            seed, kind, plane)
        assert state['view'] == 'aligned' and state['sectionProjection'] == 'orthographic' and state['siteTerrain']
        assert state['source'] == 'build' and state['scale'] == '250' and state['paper'] == 'tabloid'
        assert state['placement'] == {'x':1,'y':-2,'ground':True,'modelUnits':True,'mastCenter':True}


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    page.add_init_script("window.polyNationSceneBake = !sessionStorage.getItem('poly-nation-drawing-preparation')")
    page.goto(url)
    page.locator('#openDrawings').click()
    view = page.locator('#drawingView')
    page.locator('#openDrawingSections').click()
    expect(page.locator('#drawingCutsTab')).to_have_attribute('aria-selected', 'true')
    page.locator('#addDrawingPlane').click()
    axis = page.locator('#drawingPlaneAxis')
    angle = page.locator('#drawingPlaneAngle')
    offset = page.locator('#drawingPlaneOffset')
    expect(axis).to_have_value('vertical')
    angle.fill('90')
    angle.press('Tab')
    page.locator('#drawingViewTab').click()
    view.select_option('axo')
    page.locator('#openDrawingSheetSettings').click()
    expect(page.locator('#drawingSheetTab')).to_have_attribute('aria-selected', 'true')
    page.locator('#drawingScale').select_option('250')
    page.locator('#centerDrawing').click()
    page.locator('#drawingCutsTab').click()

    editor = page.locator('#drawingPlaneEditor')
    sheet = page.locator('#drawingSheet')
    toggle = page.locator('#drawingPlaneGumball')
    expect(toggle).not_to_be_checked()
    overlay = page.locator('#drawingPlaneOverlay')
    move = overlay.locator('[data-plane-handle="move"]')
    rotate = overlay.locator('[data-plane-handle="rotate"]')
    export = page.locator('#exportDrawing')
    expect(export).to_be_enabled(timeout=45_000)
    before = drawing_state(page)
    page.locator('#editDrawingPlaneInPlan').click()
    expect(editor).to_be_visible()
    expect(sheet).to_have_attribute('data-plane-editor', 'plan')
    expect(rotate).to_be_visible(timeout=45_000)
    expect(export).to_be_disabled()
    expect(page.locator('#printDrawing')).to_be_disabled()
    expect(sheet.locator('[data-layer="Cut fill"] path')).to_have_count(0)
    assert drawing_state(page) == before
    drag_handle(page, move, 0, -22)
    expect(offset).not_to_have_value(str(before['planes'][0]['offset']))
    moved = drawing_state(page)
    assert moved['planes'][0]['offset'] > before['planes'][0]['offset']
    assert moved['planes'][0]['angle'] == 90
    assert moved['placement'] == before['placement'], 'Dragging a handle also panned the sheet'

    drag_handle(page, rotate, 24, -25)
    expect(angle).not_to_have_value('90')
    rotated = drawing_state(page)
    assert rotated['planes'][0]['angle'] != moved['planes'][0]['angle']
    assert rotated['placement'] == before['placement']

    page.locator('#editDrawingPlaneInElevation').click()
    expect(sheet).to_have_attribute('data-plane-editor', 'elevation')
    expect(view).to_have_value(before['view'])
    drag_handle(page, rotate, 22, 0)
    expect(angle).not_to_have_value(str(rotated['planes'][0]['angle']))
    turned = drawing_state(page)['planes'][0]['angle']
    assert 0 < (turned - rotated['planes'][0]['angle']) % 360 < 90

    axis.select_option('horizontal')
    level = drawing_state(page)['planes'][0]['offset']
    drag_handle(page, move, 0, -22)
    expect(offset).not_to_have_value(str(level))
    raised = drawing_state(page)
    assert raised['planes'][0]['offset'] > level
    assert raised['planes'][0]['axis'] == 'horizontal'

    page.locator('#editDrawingPlaneInPlan').click()
    expect(sheet).to_have_attribute('data-plane-editor', 'plan')
    expect(overlay.locator('.drawing-plane-face')).to_be_visible(timeout=45_000)
    expect(move).to_be_hidden()
    page.locator('#exitDrawingPlaneEditor').click()
    expect(editor).to_be_hidden()
    expect(overlay).to_be_hidden()
    expect(export).to_be_enabled(timeout=45_000)
    returned = drawing_state(page)
    assert returned['planes'] == raised['planes']
    for setting in ['view', 'scale', 'planSheet', 'placement']:
        assert returned[setting] == before[setting], setting

    page.locator('#editDrawingPlaneInElevation').click()
    expect(sheet).to_have_attribute('data-plane-editor', 'elevation')
    expect(move).to_be_visible(timeout=45_000)
    editor.get_by_role('button', name='View cut plan').click()
    expect(view).to_have_value('aligned')
    expect(editor).to_be_hidden()
    expect(export).to_be_enabled(timeout=45_000)
    with page.expect_download() as download:
        export.click()
    svg = ElementTree.parse(download.value.path()).getroot()
    assert not any(node.get('id') == 'drawingPlaneOverlay' or 'data-plane-handle' in node.attrib for node in svg.iter())

    # The first reload retries the same crop. A second interruption leaves it
    # ready for an explicit retry without asking the user to realign the sheet.
    page.locator('#fitDrawing').click()
    expect(export).to_be_enabled(timeout=45_000)
    sheet.press('Shift+ArrowUp')
    expect(export).to_be_enabled(timeout=45_000)
    placement = drawing_state(page)['placement']
    assert len(placement['frameCenter']) == 4 and placement['y'] != 0
    with page.expect_download() as before_reload:
        export.click()
    before_svg = Path(before_reload.value.path()).read_text()
    page.evaluate("sessionStorage.setItem('poly-nation-drawing-preparation', 'interrupted')")
    page.reload()
    expect(export).to_be_enabled(timeout=45_000)
    assert drawing_state(page)['placement'] == placement
    assert drawing_state(page)['planes'] == raised['planes']
    with page.expect_download() as restored:
        export.click()
    # Each render generates fresh IDs for the hatch definitions.
    hatch_id = r'(drawing-[a-z-]+-hatch)-[0-9]+'
    assert re.sub(hatch_id, r'\1', Path(restored.value.path()).read_text()) == re.sub(hatch_id, r'\1', before_svg)
    page.evaluate("""() => {
      sessionStorage.setItem('poly-nation-drawing-preparation', 'interrupted');
      sessionStorage.setItem('poly-nation-drawing-recovery-attempted', '1');
    }""")
    page.reload()
    expect(page.locator('#retryDrawing')).to_be_visible()
    expect(page.locator('#appWorking')).to_be_hidden()
    assert drawing_state(page)['placement'] == placement
    page.locator('#retryDrawing').click()
    expect(export).to_be_enabled(timeout=45_000)
    expect(page.locator('#retryDrawing')).to_be_hidden()
    assert page.evaluate("sessionStorage.getItem('poly-nation-drawing-preparation') === null")

    canal_page = browser.new_page(viewport={'width': 1440, 'height': 960})
    canal_page.add_init_script('window.polyNationSceneBake = true')
    canal_page.goto(url)
    check_canal_presets(canal_page, 609)
    check_canal_presets(canal_page, 610)
    canal_page.close()

    phone = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    phone.add_init_script('window.polyNationSceneBake = true')
    phone.goto(url)
    phone.evaluate('''() => {
      const saved = openDrawingWorkspace.exportDesign();
      openDrawingWorkspace.restoreDesign({...saved, settings: {...saved.settings, view: 'elevation', selected: 1,
        planes: [{id: 1, axis: 'horizontal', angle: 0, offset: 1.2, flip: false}]}});
    }''')
    phone.locator('#openDrawings').tap()
    inspector = phone.locator('#drawingInspectorToggle')
    inspector.tap()
    phone.locator('#drawingCutsTab').tap()
    phone.locator('#editDrawingPlaneInElevation').tap()
    expect(inspector).to_have_attribute('aria-expanded', 'false')
    expect(phone.locator('#drawingSheet')).to_have_attribute('data-plane-editor', 'elevation')
    phone_export = phone.locator('#exportDrawing')
    expect(phone_export).to_be_disabled()
    x, y = handle_center(phone.locator('#drawingPlaneOverlay [data-plane-handle="move"]'))
    touch = phone.context.new_cdp_session(phone)
    touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    touch.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y - 20}]})
    touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    phone.wait_for_function('openDrawingWorkspace.exportDesign().settings.planes[0].offset > 1.2')
    # Chromium suppresses a synthetic tap immediately after the interrupted touch gesture.
    phone.wait_for_timeout(800)
    phone.locator('#previewDrawingSection').tap()
    expect(phone_export).to_be_enabled(timeout=45_000)
    assert drawing_state(phone)['view'] == 'aligned'
    assert phone.evaluate('document.documentElement.scrollWidth === innerWidth')
    browser.close()
    print('Verified cut-plane editing and export, sheet placement, and 609 and placement-derived canal presets.')
