"""Exercise the Phase 3 packet through Drawings and Chromium's PDF pipeline."""

import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


ROOT = Path(__file__).resolve().parents[1]

with serve_lab(ROOT) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--disable-webgl'])
    page = browser.new_page(viewport={'width': 1440, 'height': 950})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    page.locator('#openDrawings').click()
    document_set = page.locator('#drawingDocument')
    expect(document_set.locator('option[value="phase3"]')).to_have_text('All deliverables · Phase 3')
    document_set.select_option('phase3')
    expect(document_set).to_have_value('phase3')
    print_button = page.locator('#printDocument')
    generate_button = page.get_by_role('button', name='Generate Phase 3 packet')
    sheets = page.locator('#documentPages > .phase3-sheet')
    expect(generate_button).to_be_enabled()
    expect(print_button).to_be_disabled()
    expect(page.locator('#appWorking')).to_be_hidden()

    page.reload()
    expect(page.locator('#drawingsPhase')).to_be_visible()
    expect(page.locator('#explorePhase')).to_be_hidden()
    expect(document_set).to_have_value('phase3')
    expect(generate_button).to_be_enabled()
    expect(print_button).to_be_disabled()
    expect(sheets).to_have_count(0)
    expect(page.locator('#appWorking')).to_be_hidden()

    generate_button.click()
    expect(print_button).to_be_enabled(timeout=120_000)

    codes = sheets.evaluate_all('(sheets) => sheets.map(sheet => sheet.dataset.phase3Code)')
    assert {'1A1', '1A2', '1B1 / 02', '2A', '2B1', '2B2', '2C1', '3A1 / URBAN',
            '3A1 / BUILDING', '3A1 / TECTONIC', '3A1 / MODELS', '3A2', '3A3', '3B1', '3C / PANEL',
            '3C / SLIDES 1', '3C / REFLECTION'} <= set(codes)
    assert all('REDLINES' not in code for code in codes)
    massing_photo = sheets.locator('xpath=self::*[@data-phase3-code="2C1"]')
    expect(massing_photo.locator('[data-phase3-evidence="study-30"]')).to_have_attribute('width', '1090')
    circulation = sheets.locator('xpath=self::*[@data-phase3-code="3A3"]')
    expect(circulation).to_contain_text('Bridge-end stairs')
    expect(circulation.locator('[data-circulation-role="module"]').first).to_have_attribute('fill', '#eef0eb')
    expect(circulation.locator('[data-circulation-role="lobby"]').first).to_be_attached()
    for section in ['atrium-canal-section.webp', 'atrium-canal-cross-section.webp']:
        expect(sheets.locator(f'img[src$="/{section}"]')).to_have_count(1)
    for prefix, count in [('2D2 /', 2), ('3B2 / EX', 2), ('3B2 / INT 0', 2), ('3B3 /', 4)]:
        assert sum(code.startswith(prefix) for code in codes) == count
    expect(sheets.first).to_contain_text('Awaiting photographs')
    expect(sheets.first).to_contain_text('variation 606')
    expect(sheets.locator('xpath=self::*[@data-phase3-code="1A2"]')).to_contain_text('Dock frame and fixed threshold')
    section_marks = sheets.locator('xpath=self::*[@data-phase3-code="2D1 / 01"]').locator('[data-section-locators]')
    expect(section_marks).to_contain_text('A')
    expect(section_marks).to_contain_text('B')
    expect(sheets.locator('xpath=self::*[@data-phase3-code="3A1 / URBAN"]').locator('image')).to_have_attribute('data-project-source', 'reference')
    expect(sheets.locator('xpath=self::*[@data-phase3-code="3C / PANEL"]').locator('image[data-project-source]')).to_have_attribute('data-project-source', 'plan')

    page.locator('#drawingDocumentTab').click()
    page.locator('#phase3EvidenceCategory').select_option('materials')
    sketch = ROOT / 'assets/rationale/design-sketches.webp'
    page.locator('#phase3EvidenceFiles').set_input_files([
        {'name': 'invalid.webp', 'mimeType': 'image/webp', 'buffer': b'not an image'},
        {'name': sketch.name, 'mimeType': 'image/webp', 'buffer': sketch.read_bytes()},
    ])
    expect(page.locator('#phase3EvidenceStatus')).to_contain_text('1 of 2 photos could be opened.')
    expect(sheets).to_have_count(0)
    expect(print_button).to_be_disabled()
    expect(generate_button).to_be_enabled()
    expect(page.locator('#appWorking')).to_be_hidden()
    generate_button.click()
    expect(print_button).to_be_enabled(timeout=120_000)
    expect(sheets.first).to_contain_text('1 attached photo')
    expect(sheets.last).to_have_attribute('data-phase3-code', '3A1 / PHOTOS')

    page.evaluate('window.print = () => { window.printRequested = true; }')
    print_button.click()
    assert page.evaluate('window.printRequested')
    pdf = page.pdf(prefer_css_page_size=True, print_background=True)
    assert len(re.findall(rb'/Type\s*/Page\b', pdf)) == len(codes) + 1
    width, height = map(float, re.search(rb'/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]', pdf).groups())
    assert abs(width * 25.4 / 72 - 1189) < 0.35 and abs(height * 25.4 / 72 - 841) < 0.35

    page.locator('#phase3ClearEvidence').click()
    document_set.select_option('circulation')
    expect(print_button).to_be_enabled(timeout=120_000)
    expect(sheets).to_have_count(0)
    expect(page.locator('#phase3DrawingControls')).to_be_hidden()
    expect(generate_button).to_be_hidden()
    assert not errors, errors
    browser.close()
    print('Phase 3 requirements, photo appendix, A0 PDF and switching drawing sets passed.')
