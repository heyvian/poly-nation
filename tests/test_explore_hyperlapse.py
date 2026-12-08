"""Explore daylight playback and a saved 24 fps hyperlapse on the real canvas."""
import math
import os
import shutil
import struct
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    )
    page = browser.new_page(viewport={'width': 1000, 'height': 680})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    page.evaluate("""() => {
      Object.assign(state,{floors:3,modules:9,simRunning:false,animateSwing:false,craneStage:'parked'});
      $('siteSunTime').value = '1435';
      $('siteSunTime').oninput();
      update();
    }""")
    page.locator('#openExplore').click()
    page.locator('#exploreWalk').click()
    page.locator('#exploreCapture summary').click()
    cycle = page.get_by_label('Daylight cycle')
    expect(cycle).to_be_enabled(timeout=60000)
    clock = page.locator('#exploreClock')
    expect(clock).to_contain_text('23:55')
    cycle.select_option('30')
    # A slow software frame can skip past the first simulated hour.
    page.wait_for_function("Number($('exploreClock').textContent.slice(0, 2)) < 12")
    cycle.select_option('0')
    paused = clock.text_content()
    page.wait_for_timeout(350)
    expect(clock).to_have_text(paused)
    assert page.locator('#siteSunTime').input_value() == '1435'

    speed = page.get_by_label('Recording speed')
    speed.select_option('8')
    record = page.locator('#exploreRecord')
    expect(record).to_have_text('Record hyperlapse')
    record.evaluate('(button) => { button.click(); button.click(); }')
    expect(page.locator('#exploreRecordStatus')).to_have_text('Recording ready to save.')
    page.evaluate('''() => {
      const startRecording = recordExploreHyperlapse;
      recordExploreHyperlapse = (...args) => {
        const capture = startRecording(...args);
        return {
          capture(now) {
            window.firstFrame ??= now;
            capture.capture(now);
          },
          stop() {
            window.recordingEnd = performance.now();
            capture.stop();
          }
        };
      };
    }''')
    record.click()
    page.keyboard.down('KeyW')
    page.wait_for_timeout(2300)
    page.keyboard.up('KeyW')
    record.click()
    seconds = page.evaluate('(window.recordingEnd - window.firstFrame) / 1000')
    expect(page.locator('#exploreRecordStatus')).to_have_text('Recording ready to save.')
    with page.expect_download() as download:
        page.locator('#exploreSave').click()
    assert download.value.suggested_filename.endswith('.avi')
    data = Path(download.value.path()).read_bytes()
    assert data[:4] == b'RIFF' and data[8:12] == b'AVI ' and data[216:224].endswith(b'movi')
    frames, = struct.unpack_from('<I', data, 48)
    fps, = struct.unpack_from('<I', data, 132)
    assert fps == 24 and math.isclose(frames / fps, seconds / 8, abs_tol=0.2), (fps, frames, seconds)
    assert b'idx1' in data and not errors, errors
    print(f'Daylight wrapped and paused. Saved {frames} frames at {fps} fps from {seconds:.2f} s of walking.')
