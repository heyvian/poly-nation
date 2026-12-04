"""Fit a drawn crossover and edit an existing track with persistent inversion pins."""

import os
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


ROOT = Path(__file__).resolve().parents[1]
CROSSING = [[-70, -35], [-70, 35], [-53, 52], [53, -52], [70, -35], [70, 35], [53, 52], [-53, -52]]
STRAIGHTS = [[-65, -23], [66, -23], [66, 23], [-65, 23]]


with serve_lab(ROOT) as url, sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--disable-webgl'],
    )
    page = browser.new_page(viewport={'width': 1680, 'height': 1000})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("sessionStorage.setItem('poly-nation-active-view', 'site')")
    page.goto(url)
    page.evaluate('''() => {
      Object.assign(state,{floors:2,modules:4,animateSwing:false,simRunning:false});
      siteWorkspace.restoreDesign({...siteWorkspace.exportDesign(),pin:[346,448],mode:'plan',linkDesign:false,
        condition:'existing',attractions:{}, terrain:{count:17,datum:1050,elevations:Array(289).fill(1050)},
        view:{extent:'district',planBox:[395,345,191,106],tool:'select'}});
      update();
    }''')
    tool = page.locator('#siteAttractionTool')
    status = page.locator('#siteAttractionStatus')
    plan = page.locator('#sitePlacementPlan')
    generate = page.locator('#siteCloseCoaster')
    select = page.locator('#sitePlacedObjects')
    cancel = page.locator('#siteCancelPlacement')
    edit = page.locator('#siteEditCoaster')
    kind = page.locator('#siteCoasterPinKind')

    def mapped(center, points):
        return page.evaluate('''([center,points]) => {
          const {registration} = siteWorkspace.phase3Plan(model), [x,z] = westVillageToGround(center,registration);
          return points.map(([u,v])=>westVillageToPage([x+u,z+v],registration));
        }''', [center, points])

    def click_point(point):
        x, y = plan.evaluate('''(svg,[x,y]) => {
          const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
          return [p.x,p.y];
        }''', point)
        page.mouse.click(x, y)

    def draw_track(center, corners):
        tool.select_option('coaster-track')
        plan.scroll_into_view_if_needed()
        expect(page.locator('#siteCoasterInversions')).to_have_value('none')
        for point in mapped(center, corners):
            click_point(point)
        expect(generate).to_be_enabled()
        generate.click()
        expect(status).to_contain_text('m of track', timeout=60000)

    def saved():
        return page.evaluate('siteWorkspace.exportDesign()')

    draw_track([452, 409], CROSSING)
    expect(status).to_contain_text('1 overpass')
    expected = page.evaluate('''() => {
      const {attractions,fitted} = siteWorkspace.phase3Plan(model), ride = fitted.coasters[0];
      return {points:attractions.coasterDesigns[0].sketch.length, cross:ride.crossings[0].separation,
        structure:ride.structure.bents.length};
    }''')
    assert expected['points'] == 8 and expected['cross'] >= 5.2 and expected['structure'] >= 4, expected
    crossing_project = saved()
    page.evaluate('siteWorkspace.restoreDesign', crossing_project)
    edit.click()
    expect(generate).to_have_text('Apply track elements')
    cancel.click()
    assert page.evaluate('siteWorkspace.phase3Plan(model).fitted.coasters[0].crossings.length === 1')
    page.locator('#siteRemoveAttraction').click()
    expect(status).to_contain_text('deleted')

    draw_track([489, 402], STRAIGHTS)
    expect(select).to_have_value('coaster:0')
    expect(status).to_contain_text('0 inversions')
    clear_track = saved()['attractions']
    pin = mapped([489, 402], [[-25, -23]])[0]
    for element, name in [('loop', 'Loop'), ('corkscrew', 'Corkscrew')]:
        edit.click()
        kind.select_option(element)
        plan.scroll_into_view_if_needed()
        click_point(pin)
        expect(status).to_contain_text('1 of 3 pins')
        expect(plan.locator('[data-site-coaster-pin] title')).to_have_text(name + ' pin')
        generate.click()
        expect(status).to_contain_text('1 inversion', timeout=60000)
        ride = page.evaluate('''() => {
          const {attractions,fitted} = siteWorkspace.phase3Plan(model);
          return {kind:attractions.coasterDesigns[0].pins[0].kind,corkscrews:fitted.coasters[0].corkscrews};
        }''')
        assert ride == {'kind': element, 'corkscrews': int(element == 'corkscrew')}, ride
        applied = saved()
        page.locator('#siteUndoAttraction').click()
        assert saved()['attractions'] == clear_track

    page.evaluate('siteWorkspace.restoreDesign', applied)
    edit.click()
    expect(status).to_contain_text('1 of 3 pins')
    plan.locator('[data-site-coaster-pin] circle').click()
    expect(status).to_contain_text('0 of 3 pins')
    station = page.evaluate('''() => {
      const {registration,fitted} = siteWorkspace.phase3Plan(model), [x,,z] = fitted.coasters[0].track[0];
      return westVillageToPage([x,z],registration);
    }''')
    click_point(station)
    expect(status).to_contain_text('1 of 3 pins')
    generate.click()
    expect(status).to_contain_text('pinned elements could not fit', timeout=60000)
    assert saved()['attractions'] == applied['attractions']
    cancel.click()
    assert not errors, errors
    browser.close()
    print('Drawn crossover, saved layout, loop and corkscrew pins, undo and rejected edit passed.')
