"""Walk, use the fitted lifts and swing stops, and record the rendered route."""

import os
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


ROOT = Path(__file__).resolve().parents[1]


def viewpoint(page):
    return page.evaluate('exploreWorkspace.exportDesign()')


def move_to(page, point):
    # Test the real controls at generated entrances without a long walk between assertions.
    page.evaluate("""point => {
      exploreWorkspace.restoreDesign({feet: point, yaw: 0, pitch: 0});
      return exploreWorkspace.open(model,materialWorkspace.assignments());
    }""", point)


def setup(page, url):
    page.goto(url)
    page.evaluate("""() => {
      Object.assign(state,{floors:3, modules:9, simRunning:false, animateSwing:false, craneStage:'parked'});
      update();
    }""")
    page.locator('#openExplore').click()
    expect(page.locator('#exploreReset')).to_be_enabled(timeout=60000)


with serve_lab(ROOT) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    )
    page = browser.new_page(viewport={'width': 1180, 'height': 760})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    setup(page, url)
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
      const graph=buildNavigation(model);
      return {
        lift:graph.nodes.find(node=>node.kind==='lift' && node.f===0 && graph.reachable.has(node.id))?.p,
        swing:graph.nodes.find(node=>node.kind==='swing' && graph.reachable.has(node.id))?.p
      };
    }""")
    assert stops['lift'] and stops['swing'], stops
    move_to(page, stops['lift'])
    expect(page.locator('#exploreAction')).to_have_text('Take lift')
    page.keyboard.press('e')
    expect(page.locator('#exploreStatus')).to_have_text('Arrived at Public roof.')
    assert viewpoint(page)['feet'][1] > stops['lift'][1] + 5

    move_to(page, stops['swing'])
    page.evaluate('occupancy = null; standaloneSwingClock = 0;')
    expect(page.locator('#exploreAction')).to_have_text('Queue for Tower swings')
    page.keyboard.press('e')
    expect(page.locator('#exploreAction')).to_have_text('Cancel boarding request')
    page.evaluate('standaloneSwingClock = -39')
    expect(page.locator('#exploreStatus')).to_have_text('On Tower swings.')
    page.evaluate('standaloneSwingClock = 8')
    expect(page.locator('#exploreAction')).to_have_text('Exit at the next stop')
    page.keyboard.press('e')
    expect(page.locator('#exploreAction')).to_have_text('Cancel exit request')
    page.evaluate('standaloneSwingClock = 93')
    expect(page.locator('#exploreStatus')).to_have_text('Back on the walking route.')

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
