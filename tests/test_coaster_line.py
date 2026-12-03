"""Draw a guide in the Site editor and keep the generated circuit in the project."""

import os
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


ROOT = Path(__file__).resolve().parents[1]
START, END = [345, 390], [360, 343]


def setup(page, url):
    page.add_init_script("sessionStorage.setItem('poly-nation-active-view', 'site')")
    page.goto(url)
    page.evaluate('''() => {
      Object.assign(state, {floors: 2, modules: 4, animateSwing: false, simRunning: false});
      siteWorkspace.restoreDesign({ ...siteWorkspace.exportDesign(), pin:[346,448], mode:'plan', linkDesign:false,
        condition:'existing', attractions:{}, terrain:{count:17, datum:1050, elevations:Array(289).fill(1050)} });
      update();
    }''')
    plan = page.locator('#sitePlacementPlan')
    plan.scroll_into_view_if_needed()
    return plan


def screen(plan, point):
    return plan.evaluate('''(svg, [x,y]) => {
      const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
      return [p.x,p.y];
    }''', point)


with serve_lab(ROOT) as url, sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--disable-webgl'],
    )
    page = browser.new_page(viewport={'width': 1680, 'height': 1000})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    plan = setup(page, url)
    tool = page.locator('#siteAttractionTool')
    finish = page.locator('#siteCloseCoaster')
    tool.select_option('coaster')
    page.mouse.click(*screen(plan, START))
    expect(finish).to_be_disabled()
    page.mouse.click(*screen(plan, END))
    expect(finish).to_be_enabled()
    finish.click()
    expect(page.locator('#siteAttractionStatus')).to_contain_text('m of track', timeout=60000)
    expect(page.locator('#sitePlacedObjects')).to_have_value('coaster:0')
    assert page.evaluate('''() => {
      const [outline] = siteWorkspace.exportDesign().attractions.coasters,
        fitted = siteWorkspace.phase3Plan(model).fitted.coasters[0];
      return outline.length >= 4 && siteValidPlacementOutline(outline, () => true) && fitted.track.length > 60 &&
        coasterDistance(fitted.track.at(-1), fitted.track[0]) < 2 && fitted.structure.bents.length > 0;
    }''')

    # Locate zooms to the existing coaster. The wider SVG still shows map beyond its viewBox.
    page.locator('#siteLocateAttraction').click()
    page.locator('#siteMoveAttraction').click()
    plan.scroll_into_view_if_needed()
    reverse_l = [[377.5, 319.5], [342, 328], [339, 372], [296, 372], [296, 405], [368, 405]]
    assert plan.evaluate('(svg, x) => x < svg.viewBox.baseVal.x', reverse_l[3][0])
    status = page.locator('#siteAttractionStatus')
    for count, point in enumerate(reverse_l, start=1):
        page.mouse.click(*screen(plan, point))
        expect(status).to_contain_text(f"{count} {'point' if count == 1 else 'points'}")
        if count in (4, 5):
            expect(finish).to_be_disabled()
    expect(finish).to_be_enabled()
    assert page.evaluate('''outline => {
      const { draft } = siteWorkspace.exportDesign().view;
      return draft.every(([x,y], i) => Math.hypot(x - outline[i][0], y - outline[i][1]) < 0.5);
    }''', reverse_l)
    page.locator('#siteCancelPlacement').click()

    page.locator('#siteUndoAttraction').click()
    assert page.evaluate('siteWorkspace.exportDesign().attractions.coasters.length === 0')
    page.locator('#siteMapFit').click()
    tool.select_option('coaster')
    for point in [[319,390], [345,389], [363,361], [352,338]]:
        page.mouse.click(*screen(plan, point))
    expect(finish).to_be_enabled()
    expect(plan.locator('[data-site-close-outline]')).to_be_visible()
    page.locator('#siteCancelPlacement').click()

    # The coaster can reach across the west parcel line without affecting the grove boundary.
    west = [282, 395]
    assert not page.evaluate('westVillageInside', west)
    tool.select_option('coaster')
    for point in [west, [325, 388], [337, 414], [297, 426]]:
        page.mouse.click(*screen(plan, point))
    expect(page.locator('#siteAttractionStatus')).to_contain_text('4 points')
    expect(finish).to_be_enabled()
    page.locator('#siteCancelPlacement').click()
    tool.select_option('juniper')
    page.mouse.click(*screen(plan, west))
    expect(page.locator('#siteAttractionStatus')).to_contain_text('inside Parcel 4')
    expect(finish).to_be_disabled()

    assert page.evaluate('''() => {
      // A jagged inside corner needs the same tight pieces that already work in compact ovals.
      const outline = [[-43.5,78.6],[-49.2,62.9],[-44.5,-0.5],[-28.7,-57.8],[-5.9,-54.2],
        [22.3,-55.2],[62.3,-69],[84.8,-41.9],[60.4,-25.9],[2.1,-10.3],[3.2,2.1],[5,17.2],
        [17.8,35.6],[18.8,56.6],[-12.7,69.2]],
        terrain = {size:800, count:17, datum:1050, elevations:Array(289).fill(1050)},
        ride = siteCoasterFit(outline,terrain,() => true);
      return ride && ride.pieces.some(({radius}) => radius < 7.5) &&
        ride.track.some(([x]) => x > 60) && ride.track.every(([x,,z]) => siteInsideOutline([x,z],outline)) &&
        ride.structure.bents.length >= 4;
    }''')

    phone = browser.new_page(viewport={'width': 390, 'height': 850}, is_mobile=True, has_touch=True)
    plan = setup(phone, url)
    phone.locator('#siteAttractionTool').select_option('coaster-line')
    finish = phone.locator('#siteCloseCoaster')
    plan.scroll_into_view_if_needed()
    for point in [START, [351,365], END]:
        phone.touchscreen.tap(*screen(plan, point))
    expect(finish).to_be_enabled()
    expect(plan.locator('[data-site-close-outline]')).to_have_count(0)
    assert not errors, errors
    browser.close()
    print('Coaster line fit, reverse-L redraw, west parcel crossing, area input and mobile sketch passed.')
