"""Check joined SVG strokes and hidden lines in the projected drawing."""
import os
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page()
    page.add_init_script('window.polyNationSceneBake = true')
    page.goto(url)
    page.evaluate('''() => {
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
    }''')
    browser.close()
    print('Verified connected SVG lines, closed outlines, junctions, and real hidden-line gaps.')
