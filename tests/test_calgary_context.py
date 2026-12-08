"""Check that the shared city asset extends past the old western archive edge."""

from pathlib import Path
import os
import shutil

from playwright.sync_api import sync_playwright

from browser_fixture import serve_lab


root = Path(__file__).resolve().parents[1]
with serve_lab(root, published_defaults=True) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    )
    page = browser.new_page()
    page.add_init_script('window.polyNationSceneBake = true')
    page.goto(url)
    result = page.evaluate('''async () => {
      const stock = await loadCalgaryMassing();
      const areas = [
        ['Parkdale', 1300, 950, 2000, 1700],
        ['Spruce Cliff', 1850, -650, 2550, 100],
        ['Montgomery', 3150, 2300, 4050, 3200],
        ['Bowness', 5650, 3750, 7300, 5150]
      ];
      const buildings = stock.buildings.map(([height, grade, outline]) => {
        const [x,z] = outline[0];
        return {x,z,height,grade};
      });
      const registration = westVillageLandmarkRegistration(WEST_VILLAGE_LANDMARKS.map(({gps})=>gps));
      const xz = Array.from({length:81},(_,i)=>i*35-1400), river = meshBuilder();
      drawCalgaryRiver(river,stock.rivers,{height:()=>0,xs:xz,zs:xz,half:1400},registration,false);
      const continuation = [1020,1110,1220,1350].map(x => {
        let crossings = 0;
        for (let i=0; i<river.solid.length; i+=30) {
          const p = [i,i+10,i+20].map(j=>[river.solid[j],river.solid[j+2]]);
          if (Math.min(...p.map(([u])=>u))<x && Math.max(...p.map(([u])=>u))>x) crossings++;
        }
        return crossings;
      });
      const canopy = meshBuilder();
      drawCalgaryCanopy(canopy,stock.canopy,()=>0,registration,false);
      let clearOfDesign = true;
      for (let i=0; i<canopy.solid.length; i+=30) {
        const face = [i,i+10,i+20].map(j=>[canopy.solid[j],canopy.solid[j+2]]);
        if (!outsideWestVillage(face,registration)) { clearOfDesign = false; break; }
      }
      return {
        count: buildings.length,
        western: stock.westernContext.featureCount,
        areas: Object.fromEntries(areas.map(([name,x,z,u,v]) => [name,
          buildings.filter(b => b.x>=x && b.x<=u && b.z>=z && b.z<=v && b.height>2 && b.grade>990).length
        ])),
        river: Math.max(...stock.rivers.flat().map(([x])=>x)),
        continuation, canopy: canopy.solid.length/300, clearOfDesign
      };
    }''')
    assert result['count'] > 80000 and result['western'] > 65000, result
    assert min(result['areas'].values()) >= 110, result
    assert result['river'] > 8000, result
    assert min(result['continuation']) > 0 and result['canopy'] > 20000, result
    assert result['clearOfDesign'], result
    print('Western survey and mapped Bow River loaded:', result)
    page.close()

    phone = browser.new_page(**playwright.devices['iPhone 13'])
    phone.goto(url)
    phone.evaluate('''() => {
      state.simRunning = state.animateSwing = false;
      const paint = paintWebGL;
      paintWebGL = (canvas, gl, gpu, camera, ...options) => {
        if (canvas.id !== 'exploreCanvas' || !gpu.city?.visible || window.exploreCity) {
          return paint(canvas,gl,gpu,camera,...options);
        }
        const cells = new Map(gpu.city.cells.map(cell=>[cell.start,cell.name]));
        const bind = gl.bindBuffer, draw = gl.drawArrays, drawn = new Set();
        let cityBound = false;
        gl.bindBuffer = function(target,buffer) {
          if (target===gl.ARRAY_BUFFER) cityBound = buffer===gpu.city.buffer;
          bind.call(gl,target,buffer);
        };
        gl.drawArrays = function(mode,start,count) {
          if (cityBound && mode===gl.TRIANGLES && count) drawn.add(cells.get(start));
          draw.call(gl,mode,start,count);
        };
        try {
          // Turn the actual Explore camera west so the western batches enter its frustum.
          paint(canvas,gl,gpu,{...camera,basis:null,az:Math.PI,el:0},...options);
        } finally {
          gl.bindBuffer = bind;
          gl.drawArrays = draw;
        }
        window.exploreCity = { drawn:[...drawn], error:gl.getError(),
          mobile:matchMedia('(pointer: coarse)').matches };
      };
    }''')
    phone.locator('#openExplore').click()
    phone.wait_for_function('window.exploreCity', timeout=90000)
    rendered = phone.evaluate('window.exploreCity')
    assert {'Calgary building massing', 'Calgary river beyond the study terrain', 'Calgary tree canopy'} <= set(rendered['drawn']), rendered
    assert rendered['error'] == 0 and rendered['mobile'], rendered
    browser.close()
    print('Phone-sized Explore drew the buildings, river and canopy:', rendered)
