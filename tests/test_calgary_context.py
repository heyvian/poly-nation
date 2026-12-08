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
        args=['--disable-webgl'],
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
      return {
        count: buildings.length,
        western: stock.westernContext.featureCount,
        areas: Object.fromEntries(areas.map(([name,x,z,u,v]) => [name,
          buildings.filter(b => b.x>=x && b.x<=u && b.z>=z && b.z<=v && b.height>2 && b.grade>990).length
        ])),
        river: Math.max(...stock.rivers.flat().map(([x])=>x))
      };
    }''')
    assert result['count'] > 80000 and result['western'] > 65000, result
    assert min(result['areas'].values()) >= 110, result
    assert result['river'] > 8000, result
    browser.close()
    print('Western survey and mapped Bow River loaded:', result)
