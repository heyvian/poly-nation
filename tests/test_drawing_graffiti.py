"""Verify that drawing graffiti fades over the original canal concrete in preview and SVG."""

import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


def sample_sheet(page, markup=None):
    return page.evaluate('''async markup => {
      const svg = markup ? new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
        : $('drawingSheet').cloneNode(true);
      const {width, height} = svg.viewBox.baseVal;
      svg.removeAttribute('style');
      svg.setAttribute('width', width);
      svg.setAttribute('height', height);
      const picture = new Image(), canvas = Object.assign(document.createElement('canvas'), {width,height}),
        ctx = canvas.getContext('2d'), serialized = new XMLSerializer().serializeToString(svg);
      const url = URL.createObjectURL(new Blob([serialized], {type:'image/svg+xml'}));
      try {
        picture.src = url;
        await picture.decode();
        ctx.drawImage(picture, 0, 0);
      } finally {
        URL.revokeObjectURL(url);
      }
      const {originX, originY, scale} = window.graffitiFrame;
      return Object.fromEntries([['paint', -.8], ['concrete', .8]].map(([name,x]) => [name,
        [...ctx.getImageData(Math.round(originX+x*scale), Math.round(originY-1.45*scale),1,1).data]]));
    }''', markup)


def ink_opacity(page, markup=None):
    return page.evaluate('''markup => {
      const svg = markup ? new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement : $('drawingSheet');
      return [...svg.querySelectorAll('[data-detail-role="graffiti"] path[stroke]')].map(path => {
        let opacity = 1;
        for (let node = path; node && node !== svg; node = node.parentElement)
          opacity *= Number(node.getAttribute('opacity') ?? 1) * Number(node.getAttribute('stroke-opacity') ?? 1);
        return opacity;
      });
    }''', markup)


def export_svg(page):
    with page.expect_download() as download:
        page.locator('#exportDrawing').click()
    return Path(download.value.path()).read_text()


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script('window.polyNationSceneBake = true; window.print = () => {}')
    page.goto(url, wait_until='domcontentloaded')
    page.evaluate('''() => {
      const mesh = meshBuilder(), concrete = rgb('#bcb8b0'), paint = rgb('#ab3127');
      mesh.mark('Site_Canal_Concrete_Walls');
      mesh.box(0,0,0,6,3,.24,Math.PI/2,concrete,true);
      mesh.mark('Site_Canal_Graffiti_Mural_Test_ac3127');
      mesh.quad([-2,1,.15],[-.15,1,.15],[-.15,2.2,.15],[-2,2.2,.15],paint);
      mesh.mark('Site_Canal_Graffiti_Tag_181511');
      mesh.line([1,1.7,.16],[2,1.9,.16],rgb('#181511'));
      const fixture = drawingGeometry(mesh), render = renderDrawing, saved = openDrawingWorkspace.exportDesign();
      drawingGeometry = () => fixture;
      renderDrawing = (...args) => {
        const frame = render(...args);
        window.graffitiFrame = {originX:frame.originX, originY:frame.originY, scale:frame.scale};
        return frame;
      };
      openDrawingWorkspace.restoreDesign({...saved,settings:{...saved.settings,document:'',detail:'',mode:'material',
        materialIntensity:100,source:'build',view:'elevation',elevation:0,scale:50,siteTerrain:false,
        paper:'letter',orientation:'landscape',selected:null,planes:[],
        placement:{x:0,y:0,ground:false,modelUnits:true},tilePrint:{enabled:false}}});
      $('openDrawings').click();
    }''')
    export = page.locator('#exportDrawing')
    expect(export).to_be_enabled(timeout=45_000)
    page.locator('#drawingStyleTab').click()
    page.get_by_text('Drawing detail and context', exact=True).click()
    slider = page.get_by_role('slider', name='Canal graffiti opacity')
    expect(slider).to_have_value('100')
    full = sample_sheet(page)
    assert sum(abs(a-b) for a, b in zip(full['paint'], full['concrete'])) > 70, full

    slider.fill('0')
    expect(export).to_be_enabled(timeout=45_000)
    hidden = sample_sheet(page)
    assert hidden['paint'] == hidden['concrete'] == full['concrete'], (full, hidden)
    assert not ink_opacity(page)
    expect(page.locator('#drawingLinework')).to_be_attached()
    blank_paint = export_svg(page)
    assert sample_sheet(page, blank_paint) == hidden and not ink_opacity(page, blank_paint)

    slider.fill('40')
    expect(export).to_be_enabled(timeout=45_000)
    partial = sample_sheet(page)
    expected = [round(.4*a + .6*b) for a, b in zip(full['paint'], hidden['paint'])]
    assert partial['concrete'] == hidden['concrete']
    assert all(abs(actual-target) <= 3 for actual, target in zip(partial['paint'], expected)), (partial, expected)
    strokes = ink_opacity(page)
    assert strokes and all(abs(value - .4) < 1e-6 for value in strokes), strokes

    svg = export_svg(page)
    vector = sample_sheet(page, svg)
    assert vector == partial, (vector, partial)
    assert ink_opacity(page, svg) == strokes

    page.locator('#printDrawing').click()
    print_markup = page.locator('#floorPrintPages > svg').evaluate('(svg) => new XMLSerializer().serializeToString(svg)')
    assert sample_sheet(page, print_markup) == partial
    assert ink_opacity(page, print_markup) == strokes

    page.evaluate('window.dispatchEvent(new Event("afterprint"))')
    context_fill = page.get_by_label('Site context fill opacity (%)', exact=True)
    context_fill.fill('50')
    context_fill.press('Tab')
    expect(export).to_be_enabled(timeout=45_000)
    both = sample_sheet(page)
    for name in ('paint', 'concrete'):
        expected = [round(.5*color + .5*255) for color in partial[name]]
        assert all(abs(actual-target) <= 3 for actual, target in zip(both[name], expected)), (name, both, expected)
    assert ink_opacity(page) == strokes

    page.reload(wait_until='domcontentloaded')
    saved = page.evaluate('openDrawingWorkspace.exportDesign().settings.drawingDetails')
    assert saved['graffitiOpacity'] == 40 and saved['pens']['context']['fillOpacity'] == 50
    page.locator('#openSettingsSearch').click()
    page.locator('#settingsSearchInput').fill('graffiti')
    page.locator('#settingsSearchResults button').first.click()
    expect(slider).to_be_focused()
    assert not errors, errors
    browser.close()
    print('Verified independent graffiti wash and ink, concrete preservation, SVG/print parity, and saved opacity.')
