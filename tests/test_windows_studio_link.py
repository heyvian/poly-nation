"""Keep the web download menu on the current Windows installer feed."""

import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from browser_fixture import serve_lab


channel = 'https://raw.githubusercontent.com/heyvian/poly-nation/desktop-distribution/'
installer = 'Poly-Nation-Studio-Setup.exe'
fallback = 'https://github.com/heyvian/poly-nation/tree/desktop-distribution'
root = Path(__file__).resolve().parents[1]

with serve_lab(root) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--disable-webgl'],
    )
    for current, expected in [
        ({'tag': 'desktop-v2.3.4', 'installer': installer}, channel + 'desktop-v2.3.4/' + installer),
        ({'tag': 'desktop-v2.3.4', 'installer': 'unknown.exe'}, fallback),
    ]:
        page = browser.new_page()

        def serve_feed(route):
            feed = current if route.request.url.endswith('windows-package-latest.json') else {
                'tag': 'desktop-v1.0.9', 'installer': installer,
            }
            route.fulfill(json=feed, headers={'Access-Control-Allow-Origin': '*'})

        page.route(channel + '*.json', serve_feed)
        page.goto(url)
        with page.expect_response(channel + 'windows-package-latest.json'):
            page.locator('.file-menu summary').click()
        expect(page.get_by_role('link', name='Download Windows Studio')).to_have_attribute('href', expected)
        page.close()
    browser.close()
