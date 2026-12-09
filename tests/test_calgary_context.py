"""Check the two city surveys, Bow River joins and mobile Explore rendering."""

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
      restoreProjectInputs(POLY_NATION_DEFAULT_PROJECT);
      const stock = await loadCalgaryMassing('studio'), web = await loadCalgaryMassing();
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
      const {plan,registration} = siteWorkspace.phase3Plan(model), terrain = plan.terrain,
        surface = westVillageWaterFromPlan(terrain,registration,false),
        water = siteFoundationWater(surface,[0,0],terrain.size*2);
      const connected = [-1,1].every(side => {
        const join = calgaryBowJoin(CALGARY_BOW_NEAR,registration,side);
        if (!join) return false;
        const [a,b,c,d] = join.outline;
        return [.1,.4,.7,1,1.2].every(t => {
          const [x,z] = drawingMix(drawingMix(a,d,.5),drawingMix(b,c,.5),t);
          return water.spans(offset=>[x,z+offset],-400,400).some(([lo,hi])=>lo<0 && hi>0);
        });
      });
      const level = surface.level-terrain.datum;
      const waterSurfaces = [web,stock].map(survey => {
        const mesh = meshBuilder(), groups = {}, bounds = [Infinity,Infinity,-Infinity,-Infinity];
        let finite = true;
        drawCalgaryContext(mesh,terrain,registration,false,survey,()=>{
          finite &&= mesh.solid.every(Number.isFinite);
          const labels = ['Calgary terrain outside the study','Calgary river beyond the study terrain','Calgary riverbed outside the study'];
          for (const [index,{name,solid:start}] of mesh.groups.entries()) {
            if (!labels.includes(name)) continue;
            const end = mesh.groups[index+1]?.solid ?? mesh.solid.length;
            let area = 0, offset = 0;
            for (let i=start;i<end;i+=30) {
              const a = mesh.solid, x = a[i], z = a[i+2];
              area += .5*Math.abs((a[i+10]-x)*(a[i+22]-z)-(a[i+20]-x)*(a[i+12]-z));
              for (const v of [i,i+10,i+20]) {
                bounds[0] = Math.min(bounds[0],a[v]); bounds[1] = Math.min(bounds[1],a[v+2]);
                bounds[2] = Math.max(bounds[2],a[v]); bounds[3] = Math.max(bounds[3],a[v+2]);
                offset = Math.max(offset,Math.abs(a[v+1]-level));
              }
            }
            groups[name] = {faces:(end-start)/30,area,offset};
          }
          mesh.solid.length = mesh.groups.length = 0;
        });
        const land = groups['Calgary terrain outside the study'], water = groups['Calgary river beyond the study terrain'],
          bed = groups['Calgary riverbed outside the study'],
          area = (bounds[2]-bounds[0])*(bounds[3]-bounds[1])-terrain.size**2;
        return {finite, faces:water.faces, level:water.offset<1e-6, bed:bed.offset>1 && Math.abs(bed.area-water.area)<.1,
          missingArea:Math.abs(area-land.area-bed.area)};
      });
      const canopy = meshBuilder();
      drawCalgaryCanopy(canopy,stock.canopy,()=>0,registration,false);
      let clearOfDesign = true, downtown = 0, easternEdge = Infinity;
      for (let i=0; i<canopy.solid.length; i+=30) {
        const face = [i,i+10,i+20].map(j=>[canopy.solid[j],canopy.solid[j+2]]);
        if (!outsideWestVillage(face,registration)) { clearOfDesign = false; break; }
        const [x,z] = face[0];
        if (x>=-3550 && x<=-1300 && z>=-800 && z<=650) downtown++;
        easternEdge = Math.min(easternEdge,x);
      }
      return {
        count: buildings.length,
        webCount: web.buildings.length,
        western: stock.westernContext.featureCount,
        areas: Object.fromEntries(areas.map(([name,x,z,u,v]) => [name,
          buildings.filter(b => b.x>=x && b.x<=u && b.z>=z && b.z<=v && b.height>2 && b.grade>990).length
        ])),
        river: Math.max(...stock.rivers.flat().map(([x])=>x)),
        connected, waterSurfaces, canopy: canopy.solid.length/300, clearOfDesign, downtown, easternEdge
      };
    }''')
    assert result['count'] > 80000 and result['western'] > 65000, result
    assert 10000 < result['webCount'] < result['count']/4, result
    assert min(result['areas'].values()) >= 110, result
    assert result['river'] > 8000, result
    assert result['connected'] and all(s['finite'] and s['faces'] > 100 and s['level'] and s['bed']
                                      and s['missingArea'] < 1 for s in result['waterSurfaces']), result
    assert result['clearOfDesign'] and result['canopy'] > 70000, result
    assert result['downtown'] > 1000 and -3620 < result['easternEdge'] < -3450, result
    print('Calgary surveys, downtown canopy and joined level Bow River verified:', result, flush=True)
    page.close()

    phone = browser.new_page(**playwright.devices['iPhone 13'])
    phone.set_default_timeout(90000)
    phone.goto(url)
    phone.evaluate('''() => {
      state.simRunning = state.animateSwing = false;
      $('siteAnimateAttractions').checked = false;
      const paint = paintWebGL;
      let lastMode;
      paintWebGL = (canvas, gl, gpu, camera, ...options) => {
        if (canvas.id !== 'exploreCanvas') return paint(canvas,gl,gpu,camera,...options);
        const mode = $('explorePhase').dataset.navigation;
        window.exploreFrame = {mesh:gpu.mesh,eye:camera.eye?.slice()};
        if (!gpu.city?.visible) return paint(canvas,gl,gpu,camera,...options);
        if (window.exploreCity) {
          // Exercise each camera's GPU path once. Continuous software rendering
          // would compete with the pointer and keyboard probes in the test.
          if (lastMode === mode) return;
          lastMode = mode;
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
        lastMode = mode;
      };
    }''')
    if phone.locator('#openExplore').get_attribute('aria-current') != 'page':
        phone.locator('#openExplore').click()
    phone.wait_for_function('window.exploreCity', timeout=90000)
    rendered = phone.evaluate('window.exploreCity')
    assert {'Calgary building massing', 'Calgary river beyond the study terrain', 'Calgary tree canopy'} <= set(rendered['drawn']), rendered
    assert 'Calgary riverbed outside the study' not in rendered['drawn'], rendered
    assert rendered['error'] == 0 and rendered['mobile'], rendered
    phone.evaluate('() => { window.sharedExploreMesh = window.exploreFrame.mesh; }')
    phone.locator('#exploreOrbit').click()
    phone.wait_for_function('window.exploreFrame.mesh === window.sharedExploreMesh && !window.exploreFrame.eye')
    phone.locator('#exploreDrone').click()
    phone.wait_for_function('window.exploreFrame.mesh === window.sharedExploreMesh && window.exploreFrame.eye')
    start_height = phone.evaluate('window.exploreFrame.eye[1]')
    phone.keyboard.down('e')
    phone.wait_for_function('(start) => window.exploreFrame.eye[1] > start + .3', arg=start_height, timeout=30000)
    phone.keyboard.up('e')
    phone.locator('#exploreWalk').click()
    phone.wait_for_function('window.exploreFrame.mesh === window.sharedExploreMesh && window.exploreFrame.eye')
    assert phone.locator('#exploreReset').is_enabled()
    browser.close()
    print('Phone-sized Explore drew the buildings, river and canopy:', rendered)
