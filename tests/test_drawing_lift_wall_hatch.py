"""Keep long lift-wall cuts distinct from solid cut faces on the section sheet."""

import os
import shutil
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


def check_export(markup):
    sheet = ElementTree.fromstring(markup)
    hatch = sheet.find('.//{*}g[@data-layer="Lift shaft wall hatch"]')
    solid = sheet.find('.//{*}g[@data-layer="Cut fill"]')
    assert hatch is not None and solid is not None
    pattern = hatch.find('.//{*}pattern[@data-hatch-style="hatch"]')
    ink = pattern.find('{*}path')
    assert ink.get('stroke') == '#543b32' and 0 < float(ink.get('stroke-opacity')) < .5
    assert float(hatch.get('opacity')) == .64
    assert solid.get('fill') == '#543b32' and float(solid.get('fill-opacity')) == .64
    assert len(hatch.findall('.//{*}path[@fill-rule="nonzero"]')) == 1
    assert len(solid.findall('.//{*}path[@fill-rule="nonzero"]')) == 2


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width':1440,'height':960})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script('window.polyNationSceneBake = true; window.print = () => {}')
    page.goto(url, wait_until='domcontentloaded')
    page.evaluate('''() => {
      const mesh = meshBuilder(), wall = rgb('#b09c85');
      mesh.mark('Assembly_Core_Lift_Shaft','0');
      mesh.box(-3,0,0,4,4,.3,Math.PI/2,wall);
      mesh.mark('Assembly_Core_Lift_Shaft','1');
      mesh.box(.1,0,0,.24,4,2.4,Math.PI/2,wall);
      mesh.mark('Assembly_Room_Partitions_L1');
      mesh.box(2.8,0,0,2.4,4,.3,Math.PI/2,wall);
      const geometry = drawingGeometry(mesh), saved = openDrawingWorkspace.exportDesign(), actual = renderDrawing,
        paint = document.createElement('canvas').getContext('2d');
      drawingGeometry = () => geometry;
      renderDrawing = (...args) => {
        const frame = actual(...args),
          coordinates = (x,y)=>[frame.originX+x*frame.scale,frame.originY-y*frame.scale],
          hits = paths=>[-3,.1,2.8].map(x=>paths.some(d=>paint.isPointInPath(new Path2D(d),...coordinates(x,2),'nonzero')));
        window.liftWallRoute = { hatch:hits(frame.liftWallFills), solid:hits(frame.cutFills),
          hatched:frame.liftWallFills.length, cut:frame.cutFills.length };
        return frame;
      };
      openDrawingWorkspace.restoreDesign({...saved,settings:{...saved.settings,document:'',detail:'',
        source:'build',mode:'linework',view:'aligned',sectionProjection:'orthographic',scale:50,siteTerrain:false,
        paper:'letter',orientation:'landscape',selected:1,cutFill:true,cutPoche:{color:'#543b32',opacity:64},
        planes:[{id:1,axis:'vertical',angle:90,offset:0,flip:false}],tilePrint:{enabled:false}}});
      $('openDrawings').click();
    }''')
    export = page.locator('#exportDrawing')
    expect(export).to_be_enabled(timeout=45_000)
    assert page.evaluate('liftWallRoute') == {'hatch':[True,False,False], 'solid':[False,True,True], 'hatched':1, 'cut':2}
    preview_svg = page.locator('#drawingSheet').evaluate('(svg) => new XMLSerializer().serializeToString(svg)')
    check_export(preview_svg)

    with page.expect_download() as download:
        export.click()
    check_export(Path(download.value.path()).read_text())
    page.locator('#printDrawing').click()
    printed = page.locator('#floorPrintPages > svg')
    check_export(printed.evaluate('(svg) => new XMLSerializer().serializeToString(svg)'))
    page.evaluate('window.dispatchEvent(new Event("afterprint"))')

    page.locator('#drawingCutsTab').click()
    page.locator('#drawingPlaneAxis').select_option('horizontal')
    offset = page.locator('#drawingPlaneOffset')
    offset.fill('2')
    offset.press('Tab')
    expect(export).to_be_enabled(timeout=45_000)
    horizontal = page.evaluate('liftWallRoute')
    assert horizontal['hatched'] == 0 and horizontal['cut'] == 3, horizontal

    page.locator('#openDrawingCutStyles').click()
    page.locator('#drawingCutFill').uncheck()
    expect(export).to_be_enabled(timeout=45_000)
    unfilled = page.evaluate('liftWallRoute')
    assert unfilled['hatched'] == unfilled['cut'] == 0, unfilled
    assert not errors, errors
    browser.close()
    print('Verified broad lift-wall hatches, solid narrow and horizontal cuts, and preview, SVG and print parity.')
