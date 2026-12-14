"""Exercise ground and water cuts, drawing detail pens and actual ARCH D output."""
import os
import re
import shutil
import subprocess
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1], published_defaults=True) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    page.add_init_script('window.polyNationSceneBake = true')
    page.goto(url)
    page.evaluate('restoreProjectInputs(structuredClone(POLY_NATION_DEFAULT_PROJECT))')
    page.evaluate('''() => {
      const check = (condition, message) => { if (!condition) throw Error(message); };
      const earth = meshBuilder(), colour = rgb('#b5ad8c');
      const strip = (layer, x, y, span) => {
        earth.mark(layer);
        earth.quad([x,y,-4],[x,y,4],[x+span,y,4],[x+span,y,-4],colour);
      };
      strip('Site terrain',-4,0,3);
      strip('Site canal bed',-1,-2,2);
      strip('Site canal water',-1,-0.3,2);
      strip('Site terrain',1,1,3);
      const site = drawingGeometry(earth), camera = {az:Math.PI/2,el:0},
        plane = {normal:[0,0,1],offset:0},
        render = (geometry, view, planes, options) => renderDrawing(geometry,view,planes,{width:11,height:8.5},50,false,
          {x:0,y:0,ground:false},false,drawingPens(),options),
        draw = (planes, options) => render(site,camera,planes,{waterFill:'horizontal', ...options}),
        section = draw([plane]),
        perspective = draw([plane],{sectionLens:{millimetres:29,cutDepth:0}}),
        cropped = draw([plane,{normal:[0,1,0],offset:-3,flip:true}]),
        canvas = document.createElement('canvas').getContext('2d'),
        contains = (frame, key, x, y) => frame[key].some(d=>canvas.isPointInPath(new Path2D(d),
          frame.originX+x*frame.scale,frame.originY-y*frame.scale));
      for (const frame of [section,perspective,cropped]) {
        const soil = (x,y) => contains(frame,'groundFills',x,y),
          water = (x,y) => contains(frame,'waterFills',x,y);
        check(frame.groundFill==='earth-pattern' && soil(-2,-1) && soil(2,.5) && soil(0,-2.5) &&
          !soil(0,-1) && !soil(-2,.5) && water(0,-1) && !water(0,-2.5) && !water(-2,-1),
          'Soil and water hatches must follow both banks and the canal bed in section');
      }
      check(!contains(cropped,'groundFills',0,-3.4) && !draw([]).groundFills.length &&
        !draw([{...plane,offset:5}]).waterFills.length &&
        draw([plane],{groundFill:'none'}).waterFills.length &&
        !draw([plane],{groundFill:'none'}).groundFills.length,
        'Crop planes, missed cuts and disabling one fill must preserve the other fill');
      const plan = render(site,{...camera,el:Math.PI/2},[{normal:[0,1,0],offset:.5}],
        {waterFill:'waves',groundFill:'hatch'});
      check(contains(plan,'waterFills',0,0) && contains(plan,'groundFills',2,0) &&
        !contains(plan,'waterFills',2,0), 'The plan must distinguish visible water from cut terrain');
      const submerged = render(site,{...camera,el:Math.PI/2},[{normal:[0,1,0],offset:-1}],
        {waterFill:'waves',groundFill:'hatch'});
      check(contains(submerged,'waterFills',0,0) && !contains(submerged,'groundFills',0,0),
        'A cut plan through the canal must retain the water between the surface and bed');
      const surfaceOnly = draw([plane], {groundFill:'none',waterFill:'none'}),
        plain = draw([plane], {waterline:false,groundline:false}),
        hasStroke = (frame, key, x, y) => {
          canvas.lineWidth = .58 * frame.pixelsPerMillimetre;
          return canvas.isPointInStroke(new Path2D(frame[key]), frame.originX+x*frame.scale, frame.originY-y*frame.scale);
        };
      check(surfaceOnly.waterline.includes('Q') && hasStroke(surfaceOnly,'waterline',0,-.3) &&
        !hasStroke(surfaceOnly,'waterline',0,-2) && surfaceOnly.groundline.includes('Q') &&
        !plain.waterline && !plain.groundline && !plan.waterline && !plan.groundline &&
        JSON.stringify(section.groundFills)===JSON.stringify(plain.groundFills) &&
        JSON.stringify(section.waterFills)===JSON.stringify(plain.waterFills),
        'Subtle section surface ink must follow the real water level without changing the hatch polygons');
      strip('Site_District_Paths',2,1.08,1);
      const covered = drawingGeometry(earth), paved = render(covered,camera,[plane],{}),
        oldGrade = {count:2,size:16,datum:0,elevations:[0,0,0,0]};
      covered.groundGrade = {position:[0,0], original:oldGrade, finished:{...oldGrade,elevations:[.2,.2,.2,.2]}};
      const formed = render(covered,camera,[plane],{});
      check(hasStroke(paved,'groundline',1.5,1) && !hasStroke(paved,'groundline',2.5,1) &&
        formed.groundline.includes('L') && !formed.groundline.includes('Q'),
        'Exposed original terrain can receive irregular ink; pavement and adjusted grade stay straight');

      const canalTerrain = {count:5,size:32,datum:0,elevations:Array(25).fill(0)},
        canal = {level:0,existing:[],proposed:[[[-2,-4],[2,-4],[2,4]],[[-2,-4],[2,4],[-2,4]]]},
        canalOptions = {water:canal,showContours:false,canalGraffiti:false,includeFoundations:false},
        canalSingle = drawingGeometry(siteAssemblyMesh(meshBuilder(),canalTerrain,canalOptions)),
        canalPacket = drawingGeometry(siteAssemblyMesh(meshBuilder(),canalTerrain,{
          ...canalOptions,includeTerrain:false,includeCanalBanks:true,includeCanalBed:true
        })),
        singleSection = render(canalSingle,camera,[plane],{waterFill:'horizontal'}),
        packetSection = render(canalPacket,camera,[plane],{});
      for (const frame of [singleSection,packetSection]) {
        const concrete = (x,y) => contains(frame,'concreteFills',x,y);
        check(concrete(-2.16,-1) && concrete(2.16,-1) && concrete(-2.48,-2.16) && concrete(0,-2.16) &&
          !concrete(0,-1.9) && !concrete(0,-2.5),
          'Both section sources must show the actual canal stems and footing, with the invert below water');
      }
      check(contains(singleSection,'waterFills',0,-1) && contains(singleSection,'groundFills',0,-2.5) &&
        !render(canalSingle,camera,[],{}).concreteFills.length,
        'The canal lining must preserve water and soil hatches and require a cut');
      const hiddenSite = render(canalSingle,camera,[plane],{
        detailSettings:drawingDetailSettings({pens:{context:{width:0,lineOpacity:0,fillOpacity:0}}})
      });
      check(!hiddenSite.concreteFills.length && !hiddenSite.groundFills.length && !hiddenSite.waterFills.length,
        'Hiding the site also hides its section fills');

      const pool = meshBuilder(), poolOutline = [[-2,-1], [2,-1], [2,1], [-2,1]],
        poolDepth = .55, waterline = .05, footing = -.65;
      pool.atriumPoolExcavations = [poolOutline];
      pool.atriumPoolExcavationLevels = [footing];
      pool.mark('Atrium_Filter_Water','Filtration bed',{drawingWaterDepth:poolDepth});
      pool.quad(...poolOutline.map(([x,z])=>[x,waterline,z]),colour);
      const terrain = {count:5,size:32,datum:0,elevations:Array(25).fill(0)},
        poolSection = render(drawingGeometry(siteAssemblyMesh(pool,terrain,{
          relativeToBuilding:true,includeFoundations:false,includeDistrictPaths:false,showContours:false
        })),camera,[plane],{waterFill:'horizontal'});
      check(contains(poolSection,'groundFills',0,footing-.35) &&
        !contains(poolSection,'groundFills',0,(waterline+footing)/2) &&
        contains(poolSection,'waterFills',0,(waterline+footing)/2) &&
        !contains(poolSection,'waterFills',0,footing-.35) &&
        hasStroke(poolSection,'waterline',0,waterline) && !hasStroke(poolSection,'groundline',0,footing) &&
        contains(poolSection,'groundFills',3,-.15),
        'The site section must hatch solid ground below an excavated pool and retain its water volume');

      const scene = meshBuilder();
      for (const [layer,x] of [['Core_L1_Slab',-4],['Site_District_Path_Perimeter',-2],
                              ['Assembly_Module_Windows',0],['Assembly_Core_Interior_workshop',2]]) {
        scene.mark(layer);
        scene.box(x,0,0,1,1,1,0,colour,true);
      }
      const geometry = drawingGeometry(scene), drawDetails = saved =>
        render(geometry,camera,[],{detailSettings:drawingDetailSettings(saved)}),
        all = drawDetails({pens:{context:{width:.16},facade:{width:.12},interior:{width:.1}}}),
        simple = drawDetails({fitOut:false,pens:{context:{width:.16},facade:{width:0},interior:{width:.1}}});
      check(all.details.context && all.details.facade && all.details.interior &&
        simple.details.context && !simple.details.facade && !simple.details.interior && simple.ink.flat().some(Boolean),
        'Detail pens must stay independent while the primary structure remains visible');
      const large = renderDrawing(geometry,camera,[],{width:48,height:36},50,false,
        {x:0,y:0,ground:false},true,drawingPens(),{detailSettings:drawingDetailSettings({fitOut:false})}),
        fills = { ...large, paths:large.exportFills().map(({d})=>d) },
        atDepth = x => large.depthAt(large.originX+x*large.scale,large.originY-.5*large.scale),
        exportRaster = drawingRasterSize(large.width,large.height,DRAWING_EXPORT_PIXELS,2);
      check(large.width===48*DRAWING_PIXELS_PER_INCH && large.height===36*DRAWING_PIXELS_PER_INCH &&
        large.raster.resolution<1 && large.depth.length<=DRAWING_PREVIEW_PIXELS &&
        exportRaster.columns*exportRaster.rows<=DRAWING_EXPORT_PIXELS &&
        Number.isFinite(atDepth(-4)) && atDepth(2)===-Infinity &&
        contains(fills,'paths',-4,.5) && !contains(fills,'paths',2,.5),
        'A large hybrid drawing must limit its sampled buffers and preserve physical placement and detail filters');
      window.print = () => {};
      const saved = openDrawingWorkspace.exportDesign();
      openDrawingWorkspace.restoreDesign({...saved,settings:{...saved.settings,document:'',mode:'linework',
        view:'aligned',scale:500,siteTerrain:true,siteExtent:'building',paper:'arch-d',orientation:'landscape',
        groundFill:'',waterFill:'horizontal',selected:1,planes:[{id:1,axis:'vertical',angle:90,offset:0,flip:false}]}});
      $('openDrawings').click();
    }''')
    soil = page.locator('#drawingSheet [data-layer="Cut ground"]')
    expect(soil.locator('pattern')).to_have_attribute('data-hatch-style', 'earth-pattern', timeout=65_000)
    for key, dims in {'arch-a': '9 × 12', 'arch-b': '12 × 18', 'arch-c': '18 × 24',
                      'arch-d': '24 × 36', 'arch-e': '36 × 48', 'arch-e1': '30 × 42'}.items():
        expect(page.locator(f'#drawingPaper option[value="{key}"]')).to_contain_text(dims + ' in')

    page.locator('#drawingStyleTab').click()
    page.locator('#drawingGroundFill').select_option('cross')
    page.get_by_text('Ground hatch appearance', exact=True).click()
    page.get_by_label('Ground hatch colour', exact=True).fill('#8e5431')
    page.get_by_label('Ground hatch line weight (mm)').fill('0.24')
    page.get_by_label('Ground hatch line weight (mm)').press('Tab')
    expect(soil.locator('pattern')).to_have_attribute('data-weight-mm', '0.24', timeout=60_000)
    expect(soil.locator('pattern path')).to_have_attribute('stroke', '#8e5431')
    page.locator('#drawingLayersTab').click()
    page.locator('#drawingSiteStyle > summary').click()
    page.get_by_label('Site context (mm)', exact=True).fill('0.17')
    page.get_by_label('Site context (mm)', exact=True).press('Tab')
    page.get_by_label('Site context colour', exact=True).fill('#546b82')
    context = page.locator('#drawingSheet [data-detail-role="context"]')
    expect(context.locator('path').first).to_have_attribute('stroke', '#546b82', timeout=60_000)
    page.locator('#drawingBuildingStyle > summary').click()
    page.get_by_label('Interior furniture, planting and equipment').uncheck()
    page.get_by_label('Façade detail (mm)', exact=True).fill('0')
    page.get_by_label('Façade detail (mm)', exact=True).press('Tab')
    expect(page.locator('#exportDrawing')).to_be_enabled(timeout=60_000)
    assert page.evaluate('''() => {
      const { drawingDetails } = openDrawingWorkspace.exportDesign().settings;
      return !drawingDetails.fitOut && drawingDetails.pens.facade.width === 0;
    }''')
    with page.expect_download() as exported:
        page.locator('#exportDrawing').click()
    root = ElementTree.parse(exported.value.path()).getroot()
    assert (root.get('width'), root.get('height')) == ('36in', '24in')
    assert any(node.get('data-hatch-style') == 'cross' for node in root.findall('.//{*}pattern'))
    assert any(node.get('data-detail-role') == 'context' for node in root.findall('.//{*}g'))

    page.locator('#drawingSheetTab').click()
    for orientation, dims in [('landscape',(2592,1728)), ('portrait',(1728,2592))]:
        page.locator('#drawingOrientation').select_option(orientation)
        expect(page.locator('#printDrawing')).to_be_enabled(timeout=60_000)
        page.locator('#printDrawing').click()
        printed = page.locator('#floorPrintPages > svg')
        expect(printed).to_have_attribute('width', f'{dims[0] // 72}in')
        expect(printed.locator('[data-layer="Cut ground"] pattern')).to_have_attribute('data-hatch-style', 'cross')
        pdf = page.pdf(prefer_css_page_size=True, print_background=True)
        media_boxes = re.findall(rb'/MediaBox\s*\[0 0 (\d+) (\d+)\]', pdf)
        assert [(int(w), int(h)) for w, h in media_boxes] == [dims], media_boxes
        page.evaluate('window.dispatchEvent(new Event("afterprint"))')

    page.locator('#drawingOrientation').select_option('landscape')
    page.locator('#drawingTilePrint').check()
    expect(page.locator('#drawingTileSummary')).to_contain_text('4 across × 2 down · 8 portrait tiles')
    expect(page.locator('#printDrawing')).to_be_enabled(timeout=60_000)
    page.locator('#printDrawing').click()
    tiles = page.locator('#floorPrintPages svg[data-drawing-tile]')
    expect(tiles).to_have_count(8)
    expect(tiles.locator('[data-trim-guides="edges"]')).to_have_count(8)
    expect(tiles.last).to_have_attribute('data-drawing-tile', 'B4')
    assert tiles.evaluate_all('''pages => {
      const span = page => page.querySelector('svg').getAttribute('viewBox').split(' ').map(Number);
      const [x, y, w, h] = span(pages.at(-1));
      return Math.abs(x+w-914.4)<1e-8 && Math.abs(y+h-609.6)<1e-8 &&
        span(pages[1])[0] < span(pages[0])[2] &&
        pages.every(page=>page.querySelector('use').href.baseVal === '#print-tile-source-1');
    }''')
    # The native dialog may close without afterprint. Changing the sheet must release its print copy.
    page.locator('#drawingOrientation').select_option('portrait')
    expect(page.locator('#floorPrintPages > *')).to_have_count(0)
    assert 'printing-floor-set' not in page.locator('body').get_attribute('class').split()
    page.locator('#drawingOrientation').select_option('landscape')
    expect(page.locator('#printDrawing')).to_be_enabled(timeout=60_000)
    page.locator('#drawingTileGuides').select_option('lines')
    page.locator('#printDrawing').click()
    expect(tiles.locator('[data-trim-guides="lines"]')).to_have_count(8)
    pdf = page.pdf(prefer_css_page_size=True, print_background=True)
    tabloid = re.findall(rb'/MediaBox\s*\[0 0 (\d+) (\d+)\]', pdf)
    assert [(int(w), int(h)) for w, h in tabloid] == [(792, 1224)] * 8, tabloid
    if shutil.which('pdftotext'):
        printed_ink = subprocess.check_output(['pdftotext', '-layout', '-', '-'], input=pdf).decode()
        assert 'Tile A1' in printed_ink and 'Tile B4' in printed_ink
        assert 'Poly Nation' in printed_ink and '1:500' in printed_ink
    page.evaluate('window.dispatchEvent(new Event("afterprint"))')
    page.locator('#drawingTilePrint').uncheck()

    page.locator('#drawingDocument').select_option('site-sections')
    site_water = page.locator('#documentPages svg[data-site-section="district"] [data-layer="Water hatch"]')
    expect(site_water.locator('pattern')).to_have_attribute('data-hatch-style', 'horizontal', timeout=100_000)
    expect(site_water.locator('polygon').first).to_have_attribute('fill', re.compile(r'^url\(#drawing-water-hatch-'))
    concrete = page.locator('#documentPages svg[data-site-section="canal-detail"] [data-layer="Concrete canal lining"]')
    expect(concrete.locator('path').first).to_be_attached()
    expect(concrete).to_have_attribute('fill', '#000000')
    print('Verified vector hatches, drawing detail pens, actual ARCH D sizes and eight Tabloid tiles at original scale.')
