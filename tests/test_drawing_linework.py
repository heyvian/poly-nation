"""Check joined SVG strokes and hidden lines in the projected drawing."""
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path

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

      const size = 20, pixels = new Uint8ClampedArray(size * size * 4);
      for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
        const colour = x>y ? [30,120,60,255] : [160,80,25,255];
        pixels.set(colour, (y*size+x)*4);
      }
      const fills = traceDrawingFills(pixels,size,size,1), canvas = document.createElement('canvas').getContext('2d'),
        paths = fills.map(({d}) => new Path2D(d));
      check(fills.length === 2 && fills.every(({d}) => count(d,'L') < 7),
        'The two sides of a diagonal fill boundary should simplify to closed vector shapes');
      for (let y=.41; y<size; y+=.5) for (let x=.17; x<size; x+=.5)
        check(paths.filter(path => canvas.isPointInPath(path,x,y)).length === 1,
          'Adjacent vector fills should meet without gaps or overlaps');
      for (let y=7; y<12; y++) for (let x=7; x<12; x++) pixels.set([0,0,0,0], (y*size+x)*4);
      const holed = traceDrawingFills(pixels,size,size,1).map(({d}) => new Path2D(d));
      check(holed.every(path => !canvas.isPointInPath(path,9.2,9.75)), 'A transparent opening must stay open');

      const width = 48, slope = .43, intercept = 12.15, end = x => x*slope+intercept,
        field = new Uint8ClampedArray(width*width*4), depth = new Float32Array(width*width).fill(-Infinity),
        visibility = drawingFillFaceIndex(width,width),
        drawPlane = (points,color) => rasterDrawingPolygon(depth,width,width,points,field,color,
          null,0,null,1,null,visibility),
        left = [4,end(4),1], right = [44,end(44),1];
      drawPlane([[0,0,0],[width,0,0],[width,width,0],[0,width,0]],[240,240,230]);
      drawPlane([left,right,[44,45,1],[4,45,1]],[70,103,81]);
      const surfaces = traceDrawingFills(field,width,width,1,visibility);
      check(surfaces.length === 2,'The background and steel should remain independently editable');
      const steel = new Path2D(surfaces.find(({fill}) => fill === '#466751').d);
      for (let x=10; x<38; x+=.31) {
        check(!canvas.isPointInPath(steel,x,end(x)-.12) && canvas.isPointInPath(steel,x,end(x)+.12),
          'The diagonal fill retained a raster step');
      }
    }''')
    page.clock.set_fixed_time(datetime(2026, 12, 14, 16, 37, 24, tzinfo=timezone.utc))
    local_time = page.evaluate("new Date().toTimeString().slice(0,8).replaceAll(':','-')")
    stamp = f'_2026-12-14_{local_time}'
    page.evaluate('''() => {
      window.print = () => { window.printedDrawing = document.title; };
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
    page.evaluate('''() => {
      for (const [id,value] of [['drawingCraneBearing',78],['drawingSwingHeight',62]]) {
        $(id).value = value;
        $(id).dispatchEvent(new Event('input'));
        $(id).dispatchEvent(new Event('change'));
      }
    }''')
    expect(page.locator('#drawingCraneBearingValue')).to_have_text('78°')
    expect(page.locator('#drawingSwingHeightValue')).to_have_text('62%')
    expect(export).to_be_enabled(timeout=60000)
    assert page.evaluate('''() => {
      const {settings} = openDrawingWorkspace.exportDesign();
      return settings.craneBearing === 78 && settings.ridePoses.tower === 62;
    }''')
    page.get_by_role('button', name='Reset poses').click()
    expect(page.locator('#drawingSwingHeightValue')).to_have_text('100%')
    browser.close()
    print('Verified joined strokes, geometry-aligned fills, drawing orbit, filenames and pose controls.')
