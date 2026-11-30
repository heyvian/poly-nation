"""Check placement state and map navigation in the real Site workspace."""

import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


ROOT = Path(__file__).resolve().parents[1]

with serve_lab(ROOT) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--disable-webgl'],
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    page.locator('#openSite').click()
    plan = page.locator('#sitePlacementPlan')
    tool = page.locator('#siteAttractionTool')
    selection = page.locator('#sitePlacedObjects')
    remove = page.locator('#siteRemoveAttraction')
    cancel = page.locator('#siteCancelPlacement')
    finish = page.locator('#siteCloseCoaster')

    def screen(point):
        return plan.evaluate('''(map, [x, y]) => {
          const p = new DOMPoint(x, y).matrixTransform(map.getScreenCTM());
          return [p.x, p.y];
        }''', point)

    def draw(*points):
        plan.scroll_into_view_if_needed()
        for point in points:
            page.mouse.click(*screen(point))

    def site():
        return page.evaluate('siteWorkspace.exportDesign()')

    def groves():
        return site()['attractions']['forests']

    expect(tool).to_have_value('select')
    draw([336, 468])
    assert site()['pin'] == page.evaluate('WEST_VILLAGE_PLAN.defaultPin')
    plan.locator('[data-site-wheel]').click()
    expect(selection).to_have_value('wheel:0')
    expect(remove).to_be_enabled()
    tool.select_option('juniper')
    expect(remove).to_be_disabled()
    expect(selection).to_have_value('')
    cancel.click()
    expect(tool).to_have_value('select')
    draw([330, 458])
    assert not groves()

    first = [[321, 468], [344, 469], [343, 487], [323, 488]]
    second = [[323, 501], [341, 502], [340, 519], [324, 520]]
    tool.select_option('juniper')
    draw(first[0], first[2], first[1], first[3])
    expect(finish).to_be_disabled()
    expect(page.locator('#siteAttractionStatus')).to_contain_text('no crossed edges')
    page.locator('#siteUndoPoint').click()
    expect(plan.locator('[data-site-close-outline]')).to_be_visible()
    cancel.click()
    tool.select_option('juniper')
    draw(*first)
    finish.click()
    expect(selection).to_have_value('juniper:0')
    page.locator('#siteAddAnother').click()
    draw(*second, second[0])
    expect(selection).to_have_value('juniper:1')
    placed = groves()

    page.locator('#siteMoveAttraction').click()
    draw(*first[:2])
    tool.press('Escape')
    expect(selection).to_have_value('juniper:1')
    assert groves() == placed
    page.locator('#siteLocateAttraction').click()
    viewport = plan.get_attribute('viewBox')
    x, y = screen([334, 510])
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 45, y + 20, steps=5)
    page.mouse.up()
    assert plan.get_attribute('viewBox') != viewport
    expect(selection).to_have_value('juniper:1')

    page.locator('#siteMapFit').click()
    remove.click()
    assert groves() == placed[:1]
    page.locator('#siteUndoAttraction').click()
    assert groves() == placed
    expect(selection).to_have_value('juniper:1')
    page.reload()
    expect(selection.locator('option[value="juniper:1"]')).to_be_attached()
    assert groves() == placed
    page.close()

    mobile = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    mobile.on('pageerror', lambda error: errors.append(str(error)))
    mobile.goto(url)
    mobile.locator('#openSite').tap()
    expect(mobile.locator('#siteAttractionTool')).to_be_visible()
    expect(mobile.locator('#sitePlacementPlan')).to_be_visible()
    assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    mobile.locator('#siteMapZoomIn').tap()
    mobile.locator('#sitePlacedObjects').select_option('wheel:0')
    mobile.locator('#siteLocateAttraction').tap()
    expect(mobile.locator('[data-site-wheel]')).to_be_visible()
    assert not errors, errors
    print('Site object selection, draft validation, plan navigation, delete, undo, restore and mobile controls passed.')
    browser.close()
