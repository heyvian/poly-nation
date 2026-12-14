"""Check joined SVG strokes and hidden lines in the projected drawing."""
import math
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 960}, timezone_id='America/Edmonton')
    page.add_init_script('window.polyNationSceneBake = true')
    page.goto(url)
    page.evaluate(r'''() => {
      const check = (condition, message) => { if (!condition) throw Error(message); };
      function draw({ pieces = 1, cover = 0, scale = 50 } = {}) {
        // A shallow viewing angle makes this face a poor match for its neighbour's
        // depth samples. The line lies on the face and the optional cover is 10 mm away.
        const onFace = (x, y) => [x, y, 25 * x], points = [onFace(0,0), onFace(4,0), onFace(4,4), onFace(0,4)],
          face = (a,b,c) => ({ a,b,c,normal:unit([-25,0,1]),color:[.5,.5,.5],component:'core' }),
          faces = [face(0,1,2), face(0,2,3)], lines = [];
        for (let i = 0; i <= pieces; i++) {
          const t = i / pieces, j = points.push(onFace(.1 + 3.8 * t, .05 + 3.75 * t)) - 1;
          if (i) lines.push({ a:j-1, b:j, component:'core' });
        }
        if (cover) {
          const first = points.length, left = 2 - cover / 2, right = 2 + cover / 2;
          for (const [x,y] of [[left,0], [right,0], [right,4], [left,4]]) points.push([x,y,25*x+.01]);
          faces.push(face(first,first+1,first+2), face(first,first+2,first+3));
        }
        return renderDrawing({ points, faces, lines, edges:[] }, { az:Math.PI/2, el:0 }, [],
          { width:11, height:8.5 }, scale, false, { x:0, y:0 }, false,
          drawingPens({ widths:[.2] }), { retainDepth:false }).ink[0][0];
      }
      const count = (path, command) => path.split(command).length - 1,
        uninterrupted = draw(), joined = draw({ pieces:1200 }), hidden = draw({ cover:1, pieces:1200 }),
        subpixel = draw({ cover:.05, scale:500 });
      check(count(uninterrupted,'M') === 1 && count(joined,'M') === 1,
        'Both a single edge and its subdivided version should be continuous on the face');
      check(count(hidden,'M') === 2 && count(subpixel,'M') === 2,
        'A real gap must survive joining, including a cover narrower than one drawing pixel');

      const point = (x,y,z=0) => [x,y,z], coordinate = ([x,y]) => x+' '+y,
        stroke = (from,to) => ({ from,to,command:'M'+coordinate(from)+'L'+coordinate(to) }),
        a = point(0,0), b = point(1,0), c = point(1,1), d = point(2,0),
        loop = joinedDrawingInk([stroke(a,b), stroke(c,b), stroke(a,c)], coordinate);
      check(count(loop,'M') === 1 && loop.endsWith('Z'), 'A closed outline should use a single closed SVG subpath');
      check(count(joinedDrawingInk([stroke(a,b),stroke(b,c),stroke(b,d)],coordinate),'M') === 3,
        'A junction should preserve all three branches');
      check(count(joinedDrawingInk([stroke(a,b),stroke(point(1,0,1),point(2,0,1))],coordinate),'M') === 2,
        'Projected overlap must not join edges at different depths');

      const canvas = document.createElement('canvas').getContext('2d'),
        shelf = drawingInkVisibility(48,48),
        opaque = rgb => ({ rgb, role:'', opacity:1 }),
        plane = (target, points, paint) => {
          for (let i = 1; i + 1 < points.length; i++) target.add(points[0],points[i],points[i+1],paint);
        },
        edge = x => .43*x+12.15;
      plane(shelf, [[0,0,0],[48,0,0],[48,48,0],[0,48,0]], opaque(0xf0f0e6));
      plane(shelf, [[4,edge(4),1],[44,edge(44),1],[44,45,1],[4,45,1]],opaque(0x466751));
      const fills = shelf.fills().map(({fill,d}) => [fill, new Path2D(d)]),
        steel = fills.find(([fill]) => fill === '#466751')[1];
      for (let x=10; x<38; x+=.31) {
        check(!canvas.isPointInPath(steel,x,edge(x)-.012) && canvas.isPointInPath(steel,x,edge(x)+.012),
          'The diagonal fill must follow its exact geometry between raster samples');
        check(fills.filter(([,path]) => canvas.isPointInPath(path,x,edge(x)+.012)).length === 1,
          'Opaque visible fills must meet along a common edge');
      }

      const crossings = drawingInkVisibility(48,48),
        face = (depth, colour) => plane(crossings,
          [[4,4,depth(4)],[44,4,depth(44)],[44,44,depth(44)],[4,44,depth(4)]],colour);
      face(x=>x-24,opaque(0x555555));
      face(x=>24-x,opaque(0x663322));
      const crossed = crossings.fills().map(({fill,d}) => [fill, new Path2D(d)]);
      check(crossed.every(([fill,path]) => canvas.isPointInPath(path,fill==='#555555'?24.01:23.99,22)),
        'Intersecting faces must change fill along their depth intersection');
      check(crossed.every(([,path]) => !canvas.isPointInPath(path,3.99,23)),
        'A real opening must stay open');

      const transparent = drawingInkVisibility(48,48),
        region = (left,right,z,paint) => plane(transparent,[[left,0,z],[right,0,z],[right,48,z],[left,48,z]],paint);
      region(0,48,0,opaque(0xd0d0d0));
      region(3,22,1,{rgb:0x40aa85,role:'building',opacity:.5});
      region(22,45,3,{rgb:0x40aa85,role:'building',opacity:.5});
      region(6,42,2,{rgb:0xaaa040,role:'context',opacity:.5});
      const view = transparent.fills(),
        orderAt = x => view.filter(({d})=>canvas.isPointInPath(new Path2D(d),x,20)).map(({fill})=>fill);
      check(orderAt(15).join(' ') === '#d0d0d0 #40aa85 #aaa040' &&
        orderAt(28).join(' ') === '#d0d0d0 #aaa040 #40aa85', 'Faded roles must follow geometry depth');
    }''')
    page.clock.set_fixed_time(datetime(2026, 12, 14, 16, 37, 24, tzinfo=timezone.utc))
    local_time = page.evaluate("new Date().toTimeString().slice(0,8).replaceAll(':','-')")
    stamp = f'_2026-12-14_{local_time}'
    page.evaluate('''() => {
      window.print = () => { window.printedDrawing = document.title; };
      const renderSheet = renderDrawing;
      window.vectorRedraws = 0;
      renderDrawing = (...args) => { window.vectorRedraws++; return renderSheet(...args); };
      $('openDrawings').click();
    }''')
    sheet = page.locator('#drawingSheet')
    orbit = page.locator('#drawingOrbitCanvas')
    export = page.locator('#exportDrawing')
    expect(export).to_be_enabled(timeout=60000)
    sheet.dblclick()
    expect(orbit).to_be_visible()
    expect(export).to_be_disabled()
    expect(page.get_by_role('button', name='Apply view')).to_be_enabled(timeout=30000)
    page.wait_for_function("$('drawingOrbitCanvas').width > 10")
    orbit.press('Escape')
    expect(orbit).to_be_hidden()
    expect(export).to_be_enabled()
    assert not page.evaluate('openDrawingWorkspace.exportDesign().settings.orbitCamera')

    page.get_by_role('button', name='Orbit view').click()
    expect(page.get_by_role('button', name='Apply view')).to_be_enabled(timeout=30000)
    bounds = orbit.bounding_box()
    x, y = bounds['x']+bounds['width']/2, bounds['y']+bounds['height']/2
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+54,y+31,steps=4)
    page.mouse.up()
    page.mouse.wheel(0,-140)
    page.get_by_role('button', name='Apply view').click()
    expect(export).to_be_enabled(timeout=60000)
    assert page.evaluate('openDrawingWorkspace.exportDesign().settings.orbitCamera.el > .7')
    assert page.evaluate('openDrawingWorkspace.exportDesign().settings.placement.modelAnchor.length === 3')
    with page.expect_download() as downloaded:
        export.click()
    assert downloaded.value.suggested_filename.endswith(stamp + '.svg'), downloaded.value.suggested_filename
    page.get_by_role('button', name='Print / PDF').click()
    assert page.evaluate('window.printedDrawing').endswith(stamp)
    page.evaluate("dispatchEvent(new Event('afterprint'))")
    page.get_by_role('tab', name='Poses').click()
    expect(page.locator('#drawingPosesPanel')).to_be_visible()
    expect(page.locator('#drawingPoseCanvas')).to_be_visible(timeout=30000)
    expect(export).to_be_disabled()
    page.wait_for_function("$('drawingStatus').textContent.includes('Live pose preview')")
    page.evaluate('''async () => {
      await new Promise(requestAnimationFrame);
      window.priorPose = $('drawingPoseCanvas').toDataURL();
    }''')
    redraws = page.evaluate('window.vectorRedraws')
    page.evaluate('''() => {
      for (const [id,value] of [['drawingCraneBearing',78],['drawingSwingHeight',62]]) {
        $(id).value = value;
        $(id).dispatchEvent(new Event('input'));
        $(id).dispatchEvent(new Event('change'));
      }
    }''')
    expect(page.locator('#drawingCraneBearingValue')).to_have_text('78°')
    expect(page.locator('#drawingSwingHeightValue')).to_have_text('62%')
    page.wait_for_function("$('drawingPoseCanvas').toDataURL() !== window.priorPose")
    assert page.evaluate('window.vectorRedraws') == redraws
    page.get_by_role('button', name='Finish posing').click()
    expect(page.locator('#drawingPoseCanvas')).to_be_hidden()
    expect(export).to_be_enabled(timeout=60000)
    assert page.evaluate('window.vectorRedraws') == redraws + 1
    assert page.evaluate('''() => {
      const {settings} = openDrawingWorkspace.exportDesign();
      return settings.craneBearing === 78 && settings.ridePoses.tower === 62;
    }''')
    page.get_by_role('tab', name='Poses').click()
    page.get_by_role('button', name='Reset poses').click()
    expect(page.locator('#drawingSwingHeightValue')).to_have_text('100%')
    page.get_by_role('tab', name='Layers').click()
    expect(export).to_be_enabled(timeout=60000)
    redraws = page.evaluate('window.vectorRedraws')
    page.locator('#drawingBuildingLineWeight').fill('50')
    page.locator('#drawingBuildingLineColour').evaluate("input => { input.value = '#123456'; }")
    page.get_by_label('Override building line colour').check()
    expect(page.locator('#drawingBuildingLineWeightValue')).to_have_text('50%')
    assert page.evaluate('''() => {
      const stroke = $('drawingSheet').querySelector('[data-drawing-line-group="building"]');
      return stroke.getAttribute('stroke') === '#123456' &&
        Number(stroke.getAttribute('stroke-width')) === Number(stroke.dataset.baseLineWidth)/2;
    }''')
    assert page.evaluate('window.vectorRedraws') == redraws
    with page.expect_download() as downloaded:
        export.click()
    assert '#123456' in downloaded.value.path().read_text()
    page.get_by_role('tab', name='Sheet').click()
    paper = page.locator('#drawingPaper')
    redraws = page.evaluate('window.vectorRedraws')
    paper.select_option('custom')
    expect(page.locator('#drawingOrientation')).to_be_hidden()
    assert page.evaluate('window.vectorRedraws') == redraws
    page.locator('#drawingPaperUnits').select_option('mm')
    page.locator('#drawingCustomPaperWidth').fill('819')
    page.locator('#drawingCustomPaperHeight').fill('511.5')
    page.get_by_role('button', name='Apply sheet size').click()
    expect(export).to_be_enabled(timeout=60000)
    assert page.evaluate('window.vectorRedraws') == redraws + 1
    expect(page.locator('#drawingPreviewMeta')).to_contain_text('819 × 511.5 mm')
    with page.expect_download() as custom_download:
        export.click()
    svg = ElementTree.parse(custom_download.value.path()).getroot()
    for key, mm in [('width', 819), ('height', 511.5)]:
        assert math.isclose(float(svg.get(key).removesuffix('in')) * 25.4, mm)
    page.get_by_role('button', name='Print / PDF').click()
    assert page.evaluate('''([width,height]) => {
      const sheet = $('floorPrintPages').firstElementChild;
      return Math.abs(parseFloat(sheet.getAttribute('width'))*25.4-width) < .001 &&
        Math.abs(parseFloat(sheet.getAttribute('height'))*25.4-height) < .001;
    }''', [819, 511.5])
    page.evaluate("dispatchEvent(new Event('afterprint'))")
    assert page.evaluate('''() => {
      const saved = openDrawingWorkspace.exportDesign();
      return saved.settings.paper === 'custom' && JSON.parse(localStorage.getItem('poly-nation-drawings-v1')).customPaper.height === 511.5;
    }''')
    browser.close()
    print('Verified joined strokes, geometry-aligned fills, drawing orbit, filenames, live posing, independent line styling and custom sheet sizes.')
