"""Check drawing line and fill styles from the inspector through SVG and PDF."""
import os
import re
import shutil
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


def set_input(page, label, value):
    field = page.get_by_label(label, exact=True)
    field.fill(str(value))
    field.press('Tab')


def open_palette(page, label):
    button = page.get_by_role('button', name=f'{label} options', exact=True)
    if button.get_attribute('aria-expanded') != 'true':
        button.click()
    expect(page.get_by_label(f'{label} hex', exact=True)).to_be_visible()


def check_swatches(page, label):
    open_palette(page, label)
    swatches = page.get_by_role('button', name=re.compile(
        rf'^{re.escape(label)} (Black|Charcoal|Dark grey|Grey|Light grey|Pale grey|White)$'
    ))
    expect(swatches).to_have_count(7)
    shades = swatches.evaluate_all('(buttons) => buttons.map(button => button.dataset.drawingSwatch.toLowerCase())')
    assert shades[0] == '#000000' and shades[-1] == '#ffffff'
    assert len(set(shades)) == 7 and all(h[1:3] == h[3:5] == h[5:] for h in shades)


def sheet_pixels(page, sheet):
    return page.evaluate('''async sheet => {
      const svg = typeof sheet === 'string'
        ? new DOMParser().parseFromString(sheet, 'image/svg+xml').documentElement : sheet;
      const copy = svg.cloneNode(true), viewBox = svg.viewBox.baseVal;
      copy.removeAttribute('style');
      copy.setAttribute('width', viewBox.width);
      copy.setAttribute('height', viewBox.height);
      const drawing = new Image(), canvas = document.createElement('canvas');
      drawing.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
      await drawing.decode();
      canvas.width = viewBox.width;
      canvas.height = viewBox.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(drawing, 0, 0, canvas.width, canvas.height);
      const {originX, originY, scale} = window.fixtureFrame;
      const points = {cattail:-3, building:0, facade:3, overlap:-.32, firehall:-4.4, walks:1.5, foundation:-1.55};
      return Object.fromEntries(Object.entries(points).map(([key,x]) => [key,
        [...ctx.getImageData(Math.round(originX + x * scale), Math.round(originY - 1.5 * scale), 1, 1).data]]));
    }''', sheet)


def vector_stroke(page, svg):
    return page.evaluate('''markup => {
      const root = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
      const matches = [...root.querySelectorAll('[data-detail-role="context"] path[stroke]')]
        .filter(path => path.getAttribute('stroke').toLowerCase() === '#314d73');
      return matches.map(path => {
        let opacity = 1;
        for (let node = path; node && node !== root; node = node.parentElement)
          for (const key of ['opacity', 'stroke-opacity'])
            if (node.hasAttribute(key)) opacity *= Number(node.getAttribute(key));
        return [Number(path.getAttribute('stroke-width')), opacity];
      });
    }''', svg)


def context_style(page):
    return page.evaluate('openDrawingWorkspace.exportDesign().settings.drawingDetails.pens.context')


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    page.add_init_script('window.polyNationSceneBake = true; window.print = () => {}')
    page.goto(url)
    page.evaluate('''() => {
      const mesh = meshBuilder(), rectangle = (layer, x, colour, half = .55, z = 0) => {
        mesh.mark(layer);
        mesh.quad([x-half,.5,z],[x+half,.5,z],[x+half,2.5,z],[x-half,2.5,z],rgb(colour));
      };
      rectangle('Site_Infinite_Rinse_Monument_Towers', -3, '#325030');
      rectangle('Assembly_Core_Floor', 0, '#b44543');
      rectangle('Assembly_Module_Windows', 3, '#375f9f');
      rectangle('Site_Infinite_Rinse_Monument_Towers', -.32, '#325030', .22, .25);
      rectangle('Site_Firehall_Boat_Garage', -4.4, '#b44543');
      rectangle('Site_Access_Lobby_Walks', 1.5, '#3f7270');
      rectangle('Site_Foundation_Stem_Walls', -1.55, '#576c78');
      const land = (layer, y, left, right) => {
        mesh.mark(layer);
        mesh.quad([left,y,-2],[right,y,-2],[right,y,4],[left,y,4],rgb('#628a7a'));
      };
      land('Site terrain',0,-5,4.2);
      land('Site canal bed',-1.25,4.2,5.2);
      land('Site canal water',-.25,4.2,5.2);
      const fixture = drawingGeometry(mesh), originalRender = renderDrawing, saved = openDrawingWorkspace.exportDesign();
      drawingGeometry = mesh => {
        window.roofSnowLayers = mesh.groups.flatMap((group, index) => {
          const end = mesh.groups[index + 1]?.solid ?? mesh.solid.length;
          return /^Site_(?:Snow_On_Top_Modules|Roof_Promenade_Snow)$/.test(group.layer) && end > group.solid
            ? [[group.layer, drawingGroupDetail(group).role]] : [];
        });
        return fixture;
      };
      renderDrawing = (...args) => {
        const frame = originalRender(...args);
        window.fixtureFrame = {originX:frame.originX, originY:frame.originY, scale:frame.scale};
        return frame;
      };
      openDrawingWorkspace.restoreDesign({...saved,settings:{...saved.settings,document:'',detail:'',mode:'material',materialIntensity:100,
        source:'build',view:'aligned',scale:50,siteTerrain:false,paper:'letter',orientation:'landscape',groundFill:'hatch',waterFill:'horizontal',
        drawingDetails:drawingDetailSettings(),selected:1,planes:[{id:1,axis:'vertical',angle:90,offset:2,flip:false}],
        placement:{x:0,y:0,ground:false,modelUnits:true},tilePrint:{enabled:false}}});
      $('siteSeason').value = 'summer';
      $('buildFacade').checked = true;
      $('openDrawings').click();
    }''')
    export = page.locator('#exportDrawing')
    expect(export).to_be_enabled(timeout=45_000)
    assert page.evaluate('roofSnowLayers') == []
    for season, expected in [
        ('winter', [['Site_Snow_On_Top_Modules', ''], ['Site_Roof_Promenade_Snow', '']]),
        ('summer', []),
    ]:
        page.evaluate('''season => {
          $('siteSeason').value = season;
          $('siteSeason').dispatchEvent(new Event('change'));
          $('drawingRendering').dispatchEvent(new Event('change'));
        }''', season)
        expect(export).to_be_enabled(timeout=45_000)
        assert (layers := page.evaluate('roofSnowLayers')) == expected, (season, layers)
    view = page.locator('#drawingSheet').element_handle()
    assert page.evaluate('''() => {
      const sheet = $('drawingSheet'),
        cut = sheet.querySelector('[data-layer="Exposed ground edge"] path'),
        water = sheet.querySelector('[data-layer="Site water surface"] path'),
        weights = [...sheet.querySelectorAll('[data-layer^="Pen "] [stroke-width]')].map(node => Number(node.getAttribute('stroke-width')));
      return Number(cut?.getAttribute('stroke-width')) === Math.max(...weights) &&
        Number(water?.getAttribute('stroke-width')) < Math.max(...weights);
    }''')
    full = sheet_pixels(page, view)
    assert len({tuple(pixel) for pixel in full.values()}) == 5 and full['cattail'] == full['overlap'], full
    shade = .82 + .18 * .65 / (.4**2 + 1 + .65**2)**.5
    assert full['firehall'] == full['building'] == [round(channel * shade) for channel in [180, 69, 67]] + [255]
    context_samples = ['cattail', 'firehall', 'walks', 'overlap']
    building_samples = ['building', 'facade', 'foundation']
    distance = lambda a, b: sum(abs(a[i] - b[i]) for i in range(3))

    page.locator('#drawingLayersTab').click()
    site_line = page.get_by_role('slider', name='Site line opacity', exact=True)
    site_fill = page.get_by_role('slider', name='Site colour and fills', exact=True)
    building_line = page.get_by_role('slider', name='Building line opacity', exact=True)
    building_fill = page.get_by_role('slider', name='Building colour and fills', exact=True)
    for strength in [site_line, site_fill, building_line, building_fill]:
        expect(strength).to_have_value('100')
    site_stroke = page.locator('#drawingSheet [data-detail-role="context"] [data-drawing-line-group="site"]').first
    building_stroke = page.locator('#drawingSheet [data-layer^="Pen "] [data-drawing-line-group="building"]').first
    base_site_width = float(site_stroke.get_attribute('stroke-width'))
    base_building_width = building_stroke.get_attribute('stroke-width')
    base_opacity = site_stroke.get_attribute('stroke-opacity')
    base_colour = site_stroke.get_attribute('stroke')
    page.get_by_role('slider', name='Site line weight', exact=True).fill('55')
    assert abs(float(site_stroke.get_attribute('stroke-width')) - base_site_width*.55) < 1e-6
    expect(building_stroke).to_have_attribute('stroke-width', base_building_width)
    expect(site_stroke).to_have_attribute('stroke-opacity', base_opacity)
    page.locator('#drawingSiteLineColour').evaluate("input => { input.value = '#74584c'; }")
    page.get_by_label('Override site line colour').check()
    expect(site_stroke).to_have_attribute('stroke', '#74584c')
    expect(building_stroke).not_to_have_attribute('stroke', '#74584c')
    with page.expect_download() as styled_download:
        export.click()
    styled_svg = Path(styled_download.value.path()).read_text()
    assert f'stroke-width="{site_stroke.get_attribute("stroke-width")}"' in styled_svg and 'stroke="#74584c"' in styled_svg
    page.get_by_label('Override site line colour').uncheck()
    expect(site_stroke).to_have_attribute('stroke', base_colour)
    page.get_by_role('slider', name='Site line weight', exact=True).fill('100')
    page.locator('#drawingSiteStyle > summary').click()
    open_palette(page, 'Site context colour')
    focus_preset = page.locator('[data-drawing-context-preset="focus"]')
    focus_preset.click()
    expect(focus_preset).to_have_attribute('aria-pressed', 'true')
    expect(site_line).to_have_value('25')
    expect(site_fill).to_have_value('35')
    expect(page.get_by_label('Site context line opacity (%)', exact=True)).to_have_value('25')
    expect(page.get_by_label('Site context fill opacity (%)', exact=True)).to_have_value('35')
    assert context_style(page)['width'] is None
    site_line.fill('40')
    site_fill.fill('55')
    expect(page.get_by_label('Site context line opacity (%)', exact=True)).to_have_value('40')
    expect(page.get_by_label('Site context fill opacity (%)', exact=True)).to_have_value('55')
    expect(focus_preset).to_have_attribute('aria-pressed', 'false')
    assert context_style(page)['width'] is None
    focus_preset.click()
    expect(export).to_be_enabled(timeout=45_000)
    focused = sheet_pixels(page, view)
    context_ink = page.locator('#drawingSheet [data-detail-role="context"][data-project-pen-widths] path')
    expect(context_ink.first).to_have_attribute('stroke-opacity', '0.25')

    site_fill.fill('74')
    expect(export).to_be_enabled(timeout=45_000)
    faded = sheet_pixels(page, view)
    assert faded['overlap'] == faded['cattail'] and faded['building'] == full['building'], faded
    with page.expect_download() as faded_download:
        export.click()
    faded_export = sheet_pixels(page, Path(faded_download.value.path()).read_text())
    assert faded_export['overlap'] == faded_export['cattail']
    assert distance(faded['overlap'], faded_export['overlap']) <= 6

    page.locator('[data-drawing-context-preset="hidden"]').click()
    expect(site_line).to_have_value('0')
    expect(site_fill).to_have_value('0')
    assert context_style(page)['width'] is None
    expect(export).to_be_enabled(timeout=45_000)
    expect(context_ink).to_have_count(0)
    for layer in ['Cut ground', 'Water hatch', 'Exposed ground edge', 'Site water surface', 'Concrete canal lining']:
        expect(page.locator(f'#drawingSheet [data-layer="{layer}"]')).to_have_count(0)
    hidden = sheet_pixels(page, view)
    assert all(focused[key] == hidden[key] == full[key] for key in building_samples)
    assert hidden['overlap'] == full['building']
    assert focused['overlap'] == focused['cattail']
    paper = [255, 255, 255, 255]
    for key in context_samples:
        assert .30 < distance(focused[key], paper) / distance(full[key], paper) < .41

    page.locator('[data-drawing-context-preset="full"]').click()
    expect(site_line).to_have_value('100')
    expect(site_fill).to_have_value('100')
    assert context_style(page)['width'] is None
    expect(export).to_be_enabled(timeout=45_000)
    assert sheet_pixels(page, view) == full

    hatches = page.locator('#drawingSheet pattern[data-hatch-style]')
    patterns = hatches.evaluate_all('(nodes) => nodes.map(node => node.innerHTML)')
    assert patterns
    building_fill.fill('0')
    expect(export).to_be_enabled(timeout=45_000)
    clear_building = sheet_pixels(page, view)
    assert all(clear_building[key] == full[key] for key in context_samples)
    assert all(clear_building[key] == [255, 255, 255, 255] for key in building_samples)
    assert hatches.evaluate_all('(nodes) => nodes.map(node => node.innerHTML)') == patterns
    with page.expect_download() as clear_download:
        export.click()
    clear_export = sheet_pixels(page, Path(clear_download.value.path()).read_text())
    assert all(distance(clear_building[key], clear_export[key]) <= 6 for key in clear_building)
    building_line.fill('0')
    expect(export).to_be_enabled(timeout=45_000)
    expect(context_ink.first).to_have_attribute('stroke-opacity', '1')
    expect(page.locator('#drawingSheet #drawingLinework')).to_have_count(0)
    assert sheet_pixels(page, view) == clear_building
    building_line.fill('100')
    building_fill.fill('100')
    expect(export).to_be_enabled(timeout=45_000)
    assert sheet_pixels(page, view) == full

    page.locator('#drawingBuildingStyle > summary').click()
    for label in ['Site context colour', 'Façade detail colour', 'Interior detail colour']:
        expect(page.get_by_label(label, exact=True)).to_have_value('#000000')
        check_swatches(page, label)
    page.locator('#drawingStyleTab').click()
    for label in ['Pen 1 colour', 'Pen 2 colour', 'Pen 3 colour']:
        expect(page.get_by_label(label, exact=True)).to_have_value('#000000')
        check_swatches(page, label)
    for kind in ['Ground', 'Water']:
        page.get_by_text(f'{kind} hatch appearance', exact=True).click()
        expect(page.get_by_label(f'{kind} hatch colour', exact=True)).to_have_value('#000000')
        check_swatches(page, f'{kind} hatch colour')
    check_swatches(page, 'Set all pen colours')

    page.locator('#drawingLayersTab').click()
    open_palette(page, 'Site context colour')
    set_input(page, 'Site context fill opacity (%)', 0)
    expect(export).to_be_enabled(timeout=45_000)
    fill_only = sheet_pixels(page, view)
    assert all(fill_only[key] != full[key] for key in context_samples), (full, fill_only)
    assert all(fill_only[key] == full[key] for key in building_samples), (full, fill_only)
    assert fill_only['overlap'] == fill_only['cattail'] == paper, (full, fill_only)
    assert page.evaluate('openDrawingWorkspace.exportDesign().settings.drawingDetails.pens.context.width') is None
    set_input(page, 'Site context fill opacity (%)', 100)
    page.get_by_role('button', name='Site context colour Dark grey', exact=True).click()
    assert page.get_by_label('Site context colour', exact=True).input_value() != '#000000'
    set_input(page, 'Site context colour hex', '#314d73')
    set_input(page, 'Site context (mm)', .35)
    set_input(page, 'Site context line opacity (%)', 0)
    expect(export).to_be_enabled(timeout=45_000)
    assert sheet_pixels(page, view) == full, 'Hiding the site line art changed the material fills'

    set_input(page, 'Site context fill opacity (%)', 0)
    expect(export).to_be_enabled(timeout=45_000)
    invisible = sheet_pixels(page, view)
    assert invisible == hidden, ('The fully hidden site still affects the drawing', invisible)
    set_input(page, 'Site context line opacity (%)', 55)
    expect(export).to_be_enabled(timeout=45_000)
    assert sheet_pixels(page, view) == fill_only, 'Restoring the site lines should also restore occlusion'

    set_input(page, 'Site context fill opacity (%)', 35)
    expect(site_line).to_have_value('55')
    expect(site_fill).to_have_value('35')
    page.locator('#drawingStyleTab').click()
    set_input(page, 'Pen 1 opacity (%)', 65)
    open_palette(page, 'Ground hatch colour')
    set_input(page, 'Ground hatch colour opacity (%)', 45)
    open_palette(page, 'Ground fill colour')
    set_input(page, 'Ground fill colour opacity (%)', 60)
    open_palette(page, 'Water fill colour')
    set_input(page, 'Water fill colour opacity (%)', 25)
    open_palette(page, 'Water hatch colour')
    set_input(page, 'Water hatch colour opacity (%)', 65)
    expect(export).to_be_enabled(timeout=45_000)
    for label, element, attribute, opacity in [
        ('Cut ground', 'path', 'stroke-opacity', .45*.55),
        ('Cut ground', 'rect', 'fill-opacity', .60*.35),
        ('Water hatch', 'path', 'stroke-opacity', .65*.55),
        ('Water hatch', 'rect', 'fill-opacity', .25*.35),
    ]:
        hatch = page.locator(f'#drawingSheet [data-layer="{label}"] pattern {element}')
        assert abs(float(hatch.get_attribute(attribute)) - opacity) < 1e-8
    partial = sheet_pixels(page, view)
    assert all(partial[key] == invisible[key] for key in building_samples), (partial, invisible)
    for key in context_samples:
        assert .30 < distance(partial[key], paper) / distance(full[key], paper) < .41

    page.get_by_text('Ground cut line', exact=True).click()
    open_palette(page, 'Ground cut line colour')
    set_input(page, 'Ground cut line width (mm)', .6)
    set_input(page, 'Ground cut line colour hex', '#493729')
    set_input(page, 'Ground cut line opacity (%)', 70)
    expect(export).to_be_enabled(timeout=45_000)
    grade = page.locator('#drawingSheet [data-layer="Exposed ground edge"] path')
    expect(grade).to_have_attribute('stroke', '#493729')
    assert abs(float(grade.get_attribute('stroke-width')) - .6 * 88/25.4) < 1e-8
    assert abs(float(grade.get_attribute('stroke-opacity')) - .70*.55) < 1e-8
    assert abs(float(page.locator('#drawingSheet [data-layer="Cut ground"] pattern path')
                     .get_attribute('stroke-opacity')) - .45*.55) < 1e-8
    page.locator('#drawingLayersTab').click()
    open_palette(page, 'Site context colour')
    page.locator('[data-drawing-context-preset="full"]').click()
    assert context_style(page)['width'] == .35
    set_input(page, 'Site context fill opacity (%)', 35)
    set_input(page, 'Site context line opacity (%)', 0)
    set_input(page, 'Site context (mm)', 0)
    expect(export).to_be_enabled(timeout=45_000)
    expect(grade).to_have_count(0)
    for layer in ['Cut ground', 'Water hatch']:
        expect(page.locator(f'#drawingSheet [data-layer="{layer}"] pattern path')).to_have_attribute('stroke-opacity', '0')
    expect(page.locator('#drawingSheet [data-layer="Site water surface"] path')).to_have_count(0)
    set_input(page, 'Site context (mm)', .35)
    set_input(page, 'Site context line opacity (%)', 55)
    expect(export).to_be_enabled(timeout=45_000)

    with page.expect_download() as download:
        export.click()
    vector = Path(download.value.path()).read_text()
    root = ElementTree.fromstring(vector)
    vector_fills = next(node for node in root if node.get('data-layer') == 'Colour fills')
    assert any(abs(float(path.get('fill-opacity', '1')) - .35) < .01 for path in vector_fills.findall('.//{*}path'))
    exported = sheet_pixels(page, vector)
    assert all(distance(partial[key], exported[key]) <= 6 for key in partial)
    strokes = vector_stroke(page, vector)
    assert strokes and all(abs(opacity - .55) < .001 and abs(width - .35*88/25.4) < .01 for width, opacity in strokes)

    page.locator('#printDrawing').click()
    printed = page.locator('#floorPrintPages > svg')
    print_svg = printed.evaluate('(svg) => new XMLSerializer().serializeToString(svg)')
    assert sheet_pixels(page, print_svg) == exported and vector_stroke(page, print_svg) == strokes
    pdf = page.pdf(prefer_css_page_size=True, print_background=True)
    assert re.findall(rb'/MediaBox\s*\[0 0 (\d+) (\d+)\]', pdf) == [(b'792', b'612')]
    page.evaluate('window.dispatchEvent(new Event("afterprint"))')
    building_fill.fill('40')

    def saved_style():
        return page.evaluate('''() => {
          const { drawingDetails, pens, hatchStyle, groundCutLine, buildingFillOpacity } = openDrawingWorkspace.exportDesign().settings;
          return [drawingDetails.pens.context, pens.opacities[0], hatchStyle.ground.lineOpacity,
                  hatchStyle.ground.fillOpacity, hatchStyle.water.fillOpacity, groundCutLine, buildingFillOpacity];
        }''')

    saved = saved_style()
    context, project_opacity, ground_line_opacity, ground_fill_opacity, water_opacity, ground_cut_line, building_opacity = saved
    assert [context['width'], context['lineOpacity'], context['fillOpacity']] == [.35, 55, 35]
    assert context['color'].lower() == '#314d73'
    assert [project_opacity, ground_line_opacity, ground_fill_opacity, water_opacity] == [65, 45, 60, 25]
    assert ground_cut_line == {'width': .6, 'color': '#493729', 'opacity': 70}
    assert building_opacity == 40
    page.reload()
    assert saved_style() == saved
    page.locator('#openDrawings').click()
    page.locator('#drawingStyleTab').click()

    def drawing_setup():
        return page.evaluate('''() => {
          const { view, paper, scale, placement, planes, savedViews } = openDrawingWorkspace.exportDesign().settings;
          return { view, paper, scale, placement, planes, savedViews };
        }''')

    setup = drawing_setup()
    width = page.locator('#drawingSheet').bounding_box()['width']
    page.get_by_role('button', name='Zoom preview in', exact=True).click()
    expect(page.get_by_role('button', name='Fit preview', exact=True)).to_have_text('141%')
    assert page.locator('#drawingSheet').bounding_box()['width'] > width and drawing_setup() == setup
    page.get_by_role('button', name='Fit preview', exact=True).click()
    assert abs(page.locator('#drawingSheet').bounding_box()['width'] - width) < 1
    reset = page.get_by_role('button', name='Reset styles', exact=True)
    reset.click()
    assert saved_style() == [
        {'width': None, 'lineOpacity': 100, 'fillOpacity': 100, 'color': '#000000'}, 100, 100, 100, 100,
        {'width': None, 'color': '#000000', 'opacity': 100}, 100,
    ]
    assert drawing_setup() == setup
    expect(page.locator('#drawingRendering')).to_have_value('linework')
    page.get_by_role('button', name='Undo reset', exact=True).click()
    assert saved_style() == saved and drawing_setup() == setup
    browser.close()
    print('Verified seasonal roof layers, matching materials, opacity endpoints, SVG/PDF parity, and style reset and undo.')
