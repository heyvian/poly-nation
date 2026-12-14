"""Find shared and workspace controls through the header with the designer's settings intact."""

from pathlib import Path
import os
import re
import shutil

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


def search(page, phrase, shortcut=False):
    if shortcut:
        page.keyboard.press('Control+k')
    else:
        page.get_by_role('button', name='Find settings', exact=True).click()
    dialog = page.get_by_role('dialog', name='Find settings')
    expect(dialog).to_be_visible()
    field = dialog.get_by_role('searchbox', name='Search settings')
    expect(field).to_be_focused()
    field.fill(phrase)
    return dialog


def result(dialog, title):
    return dialog.get_by_role('button', name=re.compile('^' + re.escape(title) + r'(?:\s|$)'))


def use_small_project(page):
    page.add_init_script('''(() => {
      const key = 'poly-nation-massing-lab-v2.5';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({schemaVersion: 18,
        state: {floors: 2, modules: 6, simRunning: false, animateSwing: false}}));
    })()''')


root = Path(__file__).resolve().parents[1]
with serve_lab(root) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--disable-webgl'],
    )
    desktop = browser.new_page(viewport={'width': 1440, 'height': 900})
    desktop.set_default_timeout(60000)
    errors = []
    desktop.on('pageerror', lambda error: errors.append(str(error)))
    use_small_project(desktop)
    desktop.goto(url)
    desktop.evaluate('state.simRunning = state.animateSwing = false')
    original = desktop.evaluate('JSON.stringify([state.solarMast, state.solarGantry, materialWorkspace.assignments().moduleDesign])')

    desktop.locator('#projectSettingsToggle').click()
    desktop.locator('#openRationale').click()
    dialog = search(desktop, 'solar panels', shortcut=True)
    expect(result(dialog, 'Solar panels on the fixed swing mast')).to_contain_text('Building › Atrium envelope')
    expect(result(dialog, 'Solar panels on the traveling gantry')).to_contain_text('Building › Atrium envelope')
    module_result = result(dialog, 'Generate solar-ready modules')
    expect(module_result).to_contain_text('Modules › Plug-in modules')
    expect(module_result).to_contain_text('Available when Generate unique units is on.')

    desktop.keyboard.press('ArrowDown')
    expect(result(dialog, 'Solar panels on the fixed swing mast')).to_be_focused()
    desktop.keyboard.press('Enter')
    expect(dialog).to_be_hidden()
    expect(desktop.locator('#massingPhase')).to_be_visible()
    expect(desktop.locator('#design-panel')).to_be_visible()
    expect(desktop.locator('#solarMast')).to_be_focused()
    expect(desktop.locator('#solarMast').locator('..')).to_have_class(re.compile('settings-search-target'))
    assert desktop.evaluate('JSON.stringify([state.solarMast, state.solarGantry, materialWorkspace.assignments().moduleDesign])') == original

    dialog = search(desktop, 'photovoltaics')
    expect(desktop.locator('#solarMast').locator('..')).not_to_have_class(re.compile('settings-search-target'))
    result(dialog, 'Generate solar-ready modules').click()
    expect(desktop.locator('#design-panel-1-tab')).to_have_attribute('aria-selected', 'true')
    expect(desktop.locator('#uniqueModules')).to_be_focused()
    expect(desktop.locator('#uniqueModules')).not_to_be_checked()
    desktop.locator('#uniqueModules').check()
    dialog = search(desktop, 'module solar')
    expect(result(dialog, 'Generate solar-ready modules')).not_to_contain_text('Available when')
    result(dialog, 'Generate solar-ready modules').click()
    expect(desktop.locator('#moduleSolar')).to_be_focused()

    dialog = search(desktop, 'snow')
    result(dialog, 'Season').click()
    expect(desktop.locator('#openSite')).to_have_attribute('aria-current', 'page')
    expect(desktop.locator('#siteSeason')).to_be_focused()
    expect(desktop.locator('#siteSeason')).to_have_value('summer')

    desktop.locator('#siteTerrainMode').click()
    dialog = search(desktop, 'roller coaster')
    result(dialog, 'Plan tool').click()
    expect(desktop.locator('#sitePlaceMode')).to_have_attribute('aria-pressed', 'true')
    expect(desktop.locator('#siteAttractionTool')).to_be_focused()
    expect(desktop.locator('#siteAttractionTool')).to_have_value('select')

    dialog = search(desktop, 'no-such-control')
    expect(dialog.get_by_role('status')).to_have_text('No matching settings.')
    desktop.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    expect(desktop.locator('#openSettingsSearch')).to_be_focused()

    dialog = search(desktop, 'ground cut fill')
    ground = result(dialog, 'Ground cut fill')
    expect(ground).to_contain_text('Drawings › Pens & fills')
    ground.click()
    expect(desktop.locator('#drawingStyleTab')).to_have_attribute('aria-selected', 'true')
    expect(desktop.locator('#drawingGroundFill')).to_be_focused()
    expect(desktop.locator('#design-panel')).to_be_hidden()
    style = desktop.locator('#drawingStyleTab')
    style.focus()
    style.press('ArrowLeft')
    expect(desktop.locator('#drawingSheetTab')).to_be_focused()
    expect(desktop.locator('#drawingSheetTab')).to_have_attribute('aria-selected', 'true')
    paper = desktop.locator('#drawingPaper')
    assert {'a0','a1','a2','a3','a4','a5','letter','legal','tabloid'} <= set(paper.locator('option').evaluate_all(
        '(options) => options.map(option => option.value)'))
    paper.select_option('a3')
    desktop.locator('#drawingOrientation').select_option('portrait')
    expect(desktop.locator('#drawingPreviewMeta')).to_contain_text('A3 · 297 × 420 mm')
    desktop.evaluate('window.print = () => {}')
    desktop.locator('#printDrawing').click()
    pdf = desktop.pdf(prefer_css_page_size=True, print_background=True)
    width, height = map(float, re.search(rb'/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]', pdf).groups())
    assert abs(width * 25.4 / 72 - 297) < 0.35 and abs(height * 25.4 / 72 - 420) < 0.35
    desktop.evaluate('window.dispatchEvent(new Event("afterprint"))')

    dialog = search(desktop, 'cut plane angle')
    angle_result = result(dialog, 'Angle (°)')
    expect(angle_result).to_contain_text('Drawings › Section')
    expect(angle_result).to_contain_text('Add a cut plane to edit its position.')
    angle_result.click()
    add_cut = desktop.locator('#addDrawingPlane')
    expect(add_cut).to_be_focused()
    expect(desktop.locator('#drawingPlanes .drawing-plane-row')).to_have_count(0)
    add_cut.click()
    angle = desktop.locator('#drawingPlaneAngle')
    angle.fill('200')
    angle.press('Tab')
    dialog = search(desktop, 'cut plane angle')
    result(dialog, 'Angle (°)').click()
    expect(angle).to_be_focused()
    expect(angle).to_have_value('200')

    dialog = search(desktop, 'site context line opacity')
    opacity = result(dialog, 'Site context line opacity (%)')
    expect(opacity).to_contain_text('Drawings › Layers')
    opacity.click()
    expect(desktop.get_by_role('spinbutton', name='Site context line opacity (%)')).to_be_focused()
    expect(desktop.locator('#drawingSiteStyle')).to_have_js_property('open', True)
    expect(angle).to_have_value('200')

    dialog = search(desktop, 'module sheet layout')
    result(dialog, 'Sheet layout').click()
    expect(desktop.locator('#drawingDocument')).to_have_value('module-plans')
    expect(desktop.locator('#drawingDocumentTab')).to_have_attribute('aria-selected', 'true')
    expect(desktop.locator('#drawingModulePlanLayout')).to_be_focused()
    assert not errors, errors

    phone = browser.new_page(viewport={'width': 320, 'height': 740}, is_mobile=True, has_touch=True)
    use_small_project(phone)
    phone.goto(url)
    dialog = search(phone, 'gantry solar')
    assert dialog.evaluate("""element => {
      const box = element.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight &&
        document.documentElement.scrollWidth === innerWidth;
    }""")
    result(dialog, 'Solar panels on the traveling gantry').tap()
    expect(phone.locator('#solarGantry')).to_be_focused()
    assert phone.locator('#solarGantry').evaluate("""element => {
      const box = element.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight;
    }""")
    phone.locator('#openDrawings').tap()
    phone.locator('#drawingInspectorToggle').tap()
    phone.locator('#drawingStyleTab').tap()
    expect(phone.locator('#drawingGroundFill')).to_be_visible()
    dialog = search(phone, 'paper size')
    paper = result(dialog, 'Paper size')
    expect(paper).to_contain_text('Drawings › Sheet')
    paper.tap()
    expect(phone.locator('#drawingPaper')).to_be_focused()
    expect(phone.locator('#drawingSheetTab')).to_have_attribute('aria-selected', 'true')
    expect(phone.locator('#drawingInspectorToggle')).to_have_attribute('aria-expanded', 'true')
    assert phone.evaluate('document.documentElement.scrollWidth === innerWidth')
    print('Settings search opens the correct controls on desktop and mobile.', flush=True)
