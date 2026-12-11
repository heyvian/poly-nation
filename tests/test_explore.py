"""Walk, use the fitted lifts and swing stops, and record the rendered route."""

import os
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


ROOT = Path(__file__).resolve().parents[1]


def viewpoint(page):
    return page.evaluate('exploreWorkspace.exportDesign()')


def move_to(page, point, yaw=0):
    # Test the real controls at generated entrances without a long walk between assertions.
    page.evaluate("""([feet, yaw]) => {
      exploreWorkspace.restoreDesign({feet, yaw, pitch: 0});
      return exploreWorkspace.open(model,materialWorkspace.assignments());
    }""", [point, yaw])


def setup(page, url):
    page.goto(url)
    page.evaluate("""() => {
      Object.assign(state,{floors:3, modules:9, simRunning:false, animateSwing:false, craneStage:'parked', dockSeal:'winter'});
      update();
    }""")
    page.locator('#openExplore').click()
    page.locator('#exploreWalk').click()
    expect(page.locator('#exploreReset')).to_be_enabled(timeout=60000)


def verify_crowd_exposure(page):
    result = page.evaluate("""() => {
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:fixed;left:-500px;width:256px;height:256px';
      document.body.append(canvas);
      const gl = canvas.getContext('webgl',{stencil:true,preserveDrawingBuffer:true}),
        gpu = createWebGLRenderer(gl), mesh = meshBuilder(), people = exposurePeopleMesh(),
        camera = {eye:[0,0,0],basis:{right:[1,0,0],up:[0,1,0],back:[0,0,1]}},
        pixel = (x,y) => {
          const rgba = new Uint8Array(4);
          gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
          return rgba[0];
        };
      gpu.mesh = { ...mesh,extent:6,H:4 };
      const paint = () => paintWebGL(canvas,gl,gpu,camera,canvas,1);
      paint();
      const background = pixel(128,128);
      drawExposurePerson({exposure:people},'walker',[0,0,-3],layer => {
        for (const z of [-3.01,-3])
          layer.quad([-.23,-.8,z],[.23,-.8,z],[.23,.8,z],[-.23,.8,z],[0,0,0]);
      });
      gpu.crowd = people.people;
      gpu.buffers.crowd = gl.createBuffer();
      gpu.lengths.crowd = people.solid.length/10;
      gl.bindBuffer(gl.ARRAY_BUFFER,gpu.buffers.crowd);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(people.solid),gl.STATIC_DRAW);
      const history = new Map();
      gpu.crowd[0].point = [-.5,0,-3];
      updateCrowdExposure(gpu.crowd,history,10);
      gpu.crowd[0].point = [0,0,-3];
      updateCrowdExposure(gpu.crowd,history,10.15);
      const drawArrays = gl.drawArrays.bind(gl);
      let figureDraws = 0;
      gl.drawArrays = (mode,offset,count) => {
        if (mode === gl.TRIANGLES && count === gpu.lengths.crowd) figureDraws++;
        drawArrays(mode,offset,count);
      };
      paint();
      const trail = pixel(78,128), leading = pixel(198,128);
      const trailDraws = figureDraws;
      updateCrowdExposure(gpu.crowd,history,10.5);
      paint();
      const still = pixel(128,128), cleared = pixel(78,128);
      const styles = Array.from({length:77},(_,i)=>visitorAppearance(i));
      const plantedA = figureStep(0.08,1.68,-1), plantedB = figureStep(0.19,1.68,-1),
        swing = figureStep(0.19,1.68,1), capturedA = capturedVisitorWalk(0.12,1.70,.60),
        capturedB = capturedVisitorWalk(.80,1.70,.60), capturedLoop = capturedVisitorWalk(EXPLORER_CASUAL_WALK.distance.at(-1)+.12,1.70,.60),
        nearVisitor = meshBuilder(), farVisitor = meshBuilder(), visitor = styles[31];
      lowPolyPerson(nearVisitor,0,0,0,0,{ ...visitor,travel:.52,detail:'near',aid:null });
      lowPolyPerson(farVisitor,0,0,0,0,{ ...visitor,travel:.52,detail:'far',aid:null });
      releaseModelRenderer(gl,gpu);
      canvas.remove();
      return {background,trail,leading,still,cleared,trailDraws,tones:new Set(styles.map(s=>s.skin)).size,
        shorter:styles.some(s=>s.h<1.25),older:styles.some(s=>s.hair==='#c2b8ad'),
        hairstyles:[...new Set(styles.map(s=>s.hairStyle))],
        footContact:plantedA[1] === 0 && plantedB[1] === 0 &&
          Math.abs(plantedA[0]-plantedB[0]-0.11) < 1e-6 && swing[1] > 0,
        capturedWalk:EXPLORER_CASUAL_WALK.frames.length === 38 &&
          Math.abs(capturedA.point('hand_l')[0]-capturedB.point('hand_l')[0]) > .08 &&
          Math.abs(capturedA.point('foot_l')[0]-capturedLoop.point('foot_l')[0]) < 1e-5,
        capturedDetail:nearVisitor.solid.every(Number.isFinite) && farVisitor.solid.every(Number.isFinite) &&
          nearVisitor.solid.length > farVisitor.solid.length && visitorViewDetail([0,0,0],[0,0,150]) === 'hidden',
        aids:styles.filter(s=>s.aid).map(s=>s.aid)};
    }""")
    assert abs(result['still'] / result['background'] - .35) < .025, result
    assert result['trail'] < result['background'] == result['leading'] == result['cleared'], result
    assert result['tones'] == 8 and result['shorter'] and result['older'], result
    assert result['trailDraws'] == 1 and result['footContact'], result
    assert result['capturedWalk'] and result['capturedDetail'], result
    assert {'short','long','bald'} <= set(result['hairstyles']), result
    assert set(result['aids']) == {'cane', 'crutch'}, result


def verify_walking_pace(page):
    result = page.evaluate("""async () => {
      const tick = tickOccupancy, {simSpeed,simRunning} = state;
      const sample = {elapsed:0,advanced:0};
      try {
        state.simSpeed = 3;
        state.simRunning = true;
        return await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(Error('Explore did not advance occupancy.')), 10000);
          tickOccupancy = (dt, rate) => {
            const start = occupancy.clock + occupancy.stepBalance;
            tick(dt, rate);
            sample.elapsed += Math.min(dt,.6);
            sample.advanced += occupancy.clock + occupancy.stepBalance - start;
            if (sample.elapsed >= .35) {
              clearTimeout(timeout);
              resolve(sample);
            }
          };
          startModelMotion();
        });
      } finally {
        tickOccupancy = tick;
        Object.assign(state,{simSpeed,simRunning});
      }
    }""")
    assert abs(result['advanced'] - result['elapsed']) < 1e-6, result


with serve_lab(ROOT) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    )
    page = browser.new_page(viewport={'width': 1180, 'height': 760})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    setup(page, url)
    verify_crowd_exposure(page)
    verify_walking_pace(page)
    before = viewpoint(page)
    page.keyboard.down('KeyW')
    page.wait_for_timeout(1350)
    page.keyboard.up('KeyW')
    after = viewpoint(page)
    assert before['feet'] != after['feet'], (before, after)

    box = page.locator('#exploreCanvas').bounding_box()
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 75, y - 35, steps=4)
    page.mouse.up()
    assert viewpoint(page)['yaw'] != after['yaw']
    assert viewpoint(page)['pitch'] > 0

    # Check a wall, a glazed guard, and the open edge using the actual movement index.
    assert page.evaluate("""() => {
      const mesh=meshBuilder(), ink=[.35,.36,.37];
      mesh.mark('Assembly_Floor_1');
      mesh.quad([0,0,0],[0,0,2],[2,0,2],[2,0,0],ink);
      mesh.mark('Assembly_Exterior_Walls_1');
      mesh.quad([1,0,0],[1,2,0],[1,2,2],[1,0,2],ink);
      mesh.mark('Assembly_Atrium_Guards');
      mesh.quad([0,0,1.4],[2,0,1.4],[2,1.1,1.4],[0,1.1,1.4],ink,mesh.glass,.42);
      const ground=exploreGround(mesh), p=[.65,0,1];
      return ground.step(p,.12,0)[0]>.7 && ground.step(p,.28,0)===p &&
        ground.step(p,0,.27)===p && ground.step(p,0,1.3)===p;
    }""")

    stops = page.evaluate("""() => {
      const graph=buildNavigation(model), lifts=coreLiftFloors(model),
        lift=lifts.find(stop=>stop.q.f===0 && graph.nodes.some(node=>node.kind==='lift' && node.f===0 &&
          node.cell.block===stop.q.block && graph.reachable.has(node.id))),
        roof=lifts.find(stop=>stop.q.f===graph.roofLevel && stop.q.block===lift.q.block),
        module=graph.nodes.find(node=>node.kind==='module' && graph.reachable.has(node.id)),
        slot=model.slots.find(q=>q.i===module.slot), storey=buildStorey(model,slot.f),
        edge=craneFrame(null,slot.angle).point(model.R-1.1,0,dockWalkLevel(storey));
      return {
        lift:lift.landing, roof:roof.landing,
        swing:graph.nodes.find(node=>node.kind==='swing' && graph.reachable.has(node.id))?.p,
        module:{start:edge, angle:slot.angle, sill:dockFootRadius(model)}
      };
    }""")
    assert stops['lift'] and stops['swing'], stops
    move_to(page, stops['lift'])
    expect(page.locator('#exploreAction')).to_have_text('Call lift')
    expect(page.locator('#exploreLiftField')).to_be_hidden()
    page.keyboard.press('e')
    expect(page.locator('#exploreLiftWait')).to_be_visible()
    expect(page.locator('#exploreStatus')).to_have_text('Choose a floor inside the lift.', timeout=15000)
    expect(page.get_by_label('Lift destination')).to_be_visible()
    expect(page.locator('#exploreLiftWait')).to_be_hidden()
    page.get_by_label('Lift destination').select_option(label='Public roof')
    page.locator('#exploreAction').click()
    expect(page.locator('#exploreStatus')).to_have_text('Riding to Public roof.', timeout=15000)
    expect(page.locator('#exploreStatus')).to_have_text('Arrived at Public roof.', timeout=25000)
    assert viewpoint(page)['feet'][1] > stops['lift'][1] + 5
    assert sum((a-b)**2 for a,b in zip(viewpoint(page)['feet'],stops['roof'])) < 0.04
    expect(page.locator('#exploreAction')).to_have_text('Call lift')
    page.locator('#exploreAction').click()
    expect(page.locator('#exploreStatus')).to_have_text('Choose a floor inside the lift.', timeout=15000)
    page.get_by_label('Lift destination').select_option(label='Ground floor')
    page.locator('#exploreAction').click()
    expect(page.locator('#exploreStatus')).to_have_text('Arrived at Ground floor.', timeout=25000)

    # Walk through the actual winter doorway and cassette threshold into a furnished module.
    module = stops['module']
    move_to(page, module['start'], module['angle'])
    page.keyboard.down('w')
    try:
        page.wait_for_function('sill => { const {feet:[x,,z]}=exploreWorkspace.exportDesign(); return Math.hypot(x,z)>sill+0.8; }',
                               arg=module['sill'], timeout=8000)
    finally:
        page.keyboard.up('w')

    move_to(page, stops['swing'])
    page.evaluate('occupancy = null; state.animateSwing = true; liveSwingClock = 0;')
    expect(page.locator('#exploreAction')).to_have_text('Queue for Tower swings')
    page.keyboard.press('e')
    expect(page.locator('#exploreAction')).to_have_text('Cancel boarding request')
    page.evaluate('liveSwingClock = -39')
    expect(page.locator('#exploreStatus')).to_have_text('On Tower swings.')
    page.evaluate('liveSwingClock = 8')
    expect(page.locator('#exploreAction')).to_have_text('Exit at the next stop')
    page.keyboard.press('e')
    expect(page.locator('#exploreAction')).to_have_text('Cancel exit request')
    page.evaluate('liveSwingClock = 93')
    expect(page.locator('#exploreStatus')).to_have_text('Back on the walking route.')
    page.evaluate('state.animateSwing = false')

    page.locator('#exploreCapture summary').click()
    page.locator('#exploreRecord').click()
    page.wait_for_timeout(1600)
    page.locator('#openMassing').click()
    assert page.locator('#exploreCanvas').evaluate('canvas => canvas.width === 1 && canvas.height === 1')
    page.locator('#openExplore').click()
    expect(page.locator('#exploreSave')).to_be_enabled(timeout=60000)
    with page.expect_download() as download:
        page.locator('#exploreSave').click()
    clip = download.value.path().read_bytes()
    assert len(clip) > 1000 and (clip.startswith(b'\x1aE\xdf\xa3') or clip[4:8] == b'ftyp')

    phone = browser.new_page(viewport={'width': 390, 'height': 820}, is_mobile=True, has_touch=True)
    phone.on('pageerror', lambda error: errors.append(str(error)))
    setup(phone, url)
    touch_button = phone.get_by_role('button', name='Walk forward')
    touch_button.scroll_into_view_if_needed()
    expect(touch_button).to_be_visible()
    assert phone.evaluate('document.documentElement.scrollWidth <= innerWidth + 2')
    assert not errors, errors
    browser.close()
    print('Explore movement, glass and wall collision, lift, ride queue, clip, workspace release and mobile controls passed.')
