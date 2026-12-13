"""Check independent module and core room poché on a material Build section."""

import os
import shutil
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


def select_mode(page, role, mode):
    page.locator(f'#drawingInteriorPoche{role}').select_option(mode)
    expect(page.locator('#exportDrawing')).to_be_enabled(timeout=45_000)


def set_wash(page, role, color, opacity):
    appearance = page.get_by_text(f'{role} interior hatch appearance', exact=True)
    if appearance.locator('..').get_attribute('open') is None:
        appearance.click()
    options = page.get_by_role('button', name=f'{role} interior fill colour options', exact=True)
    if options.get_attribute('aria-expanded') != 'true':
        options.click()
    field = page.get_by_label(f'{role} interior fill colour hex', exact=True)
    field.fill(color)
    field.press('Enter')
    alpha = page.get_by_label(f'{role} interior fill colour opacity (%)', exact=True)
    alpha.fill(str(opacity))
    alpha.press('Tab')
    expect(page.locator('#exportDrawing')).to_be_enabled(timeout=45_000)


def section_graphics(page):
    return page.evaluate('''() => {
      const sheet = $('drawingSheet');
      return {
        structure: sheet.querySelector('#drawingSections')?.getAttribute('d'),
        building: [...sheet.querySelectorAll('[data-layer="Cut fill"] path')].map(path => path.getAttribute('d')),
        ground: [...sheet.querySelectorAll('[data-layer="Cut ground"] > path')].map(path => path.getAttribute('d')),
        water: [...sheet.querySelectorAll('[data-layer="Water hatch"] > path')].map(path => path.getAttribute('d'))
      };
    }''')


def check_material_mask(page, baseline, role):
    result = page.evaluate('''async ([baseline, role]) => {
      const current = $('drawingSheet'), size = current.viewBox.baseVal;
      async function raster(svg) {
        svg.removeAttribute('style');
        svg.setAttribute('width', size.width);
        svg.setAttribute('height', size.height);
        const canvas = Object.assign(document.createElement('canvas'), {width: size.width, height: size.height}),
          ctx = canvas.getContext('2d'), image = new Image();
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
        await image.decode();
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      }
      const panel = current.querySelector(`[data-interior-poche="${role}"]`), box = panel.getBBox(),
        reference = current.cloneNode(true);
      for (const layer of reference.querySelectorAll('[data-layer]'))
        if (!['Paper', 'Artwork'].includes(layer.dataset.layer) && layer.dataset.interiorPoche !== role)
          layer.remove();
      const [original, edited, washOnly] = await Promise.all([
        raster(new DOMParser().parseFromString(baseline, 'image/svg+xml').documentElement),
        raster(current.cloneNode(true)), raster(reference)
      ]);
      const [r, g, b] = panel.querySelector('path[data-program]').getAttribute('fill').slice(1)
        .match(/../g).map(byte => parseInt(byte, 16));
      const opacity = Number(panel.querySelector('path[data-program]').getAttribute('fill-opacity')),
        pigment = [r, g, b].map(channel => Math.round(255 * (1 - opacity) + channel * opacity)),
        difference = (buffer, offset) => pigment.reduce((sum, channel, i) => sum + Math.abs(channel - buffer[offset+i]), 0),
        stride = Math.floor(size.width);
      let total = 0, previouslyMaterial = 0, masked = 0;
      for (let y = Math.max(1, Math.ceil(box.y)); y < Math.min(size.height - 1, box.y + box.height); y++)
        for (let x = Math.max(1, Math.ceil(box.x)); x < Math.min(size.width - 1, box.x + box.width); x++) {
          const offset = 4 * (y * stride + x);
          if ([offset, offset - 4, offset + 4, offset - 4*stride, offset + 4*stride]
            .some(pixel => difference(washOnly, pixel) > 4)) continue;
          total++;
          if (difference(original, offset) <= 15) continue;
          previouslyMaterial++;
          if (difference(edited, offset) <= 4) masked++;
        }
      return {total, previouslyMaterial, masked};
    }''', [baseline, role])
    assert result['total'] > 30 and result['previouslyMaterial'] > 20, result
    assert result['masked'] / result['previouslyMaterial'] > .65, result


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    page.add_init_script('window.polyNationSceneBake = true')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url, wait_until='domcontentloaded')
    fixture_module = page.evaluate('''() => {
      restoreProjectInputs({schemaVersion:18,
        state:{floors:2,modules:24,simRunning:false,animateSwing:false}});
      $('buildWalls').checked = $('buildFacade').checked = true;
      const slots = model.slots.filter(slot => !slot.blocked && slot.p >= 0 && PROGRAMS[slot.p]),
        roomProgrammes = heading => new Set(model.rooms.filter(room => PROGRAMS[room.id] &&
          [heading - TAU, heading, heading + TAU, heading + Math.PI, heading - Math.PI]
            .some(angle => angle > room.start + 0.02 && angle < room.end - 0.02)).map(room => room.id)),
        sorted = slots.map(slot => ({slot, coverage:roomProgrammes(slot.angle).size}))
          .sort((a,b) => b.coverage - a.coverage || a.slot.f - b.slot.f),
        {slot, coverage} = sorted[0], angle = mod(slot.angle * 180 / Math.PI + 90, 360);
      if (coverage < 2) throw Error('Build section fixture needs rooms of more than one programme');

      const assembly = buildAssemblyMesh;
      buildAssemblyMesh = (...args) => {
        const mesh = assembly(...args), left = -model.R - 18, middle = left + 8;
        const ground = (layer, low, high, y, colour) => {
          const point = (x,z) => [x*Math.cos(slot.angle)-z*Math.sin(slot.angle),y,
            x*Math.sin(slot.angle)+z*Math.cos(slot.angle)];
          mesh.mark(layer);
          mesh.quad(point(low,-4),point(high,-4),point(high,4),point(low,4),rgb(colour));
        };
        ground('Site terrain', middle, middle+14, 0, '#799373');
        ground('Site canal bed', left, middle, -1.2, '#8a7655');
        ground('Site canal water', left, middle, -.3, '#6b9ab2');
        return mesh;
      };
      const previous = openDrawingWorkspace.exportDesign();
      openDrawingWorkspace.restoreDesign({...previous,settings:{...previous.settings,
        document:'',detail:'',view:'aligned',sectionProjection:'orthographic',source:'build',mode:'material',
        materialIntensity:100,scale:500,siteTerrain:false,paper:'tabloid',orientation:'landscape',
        groundFill:'hatch',waterFill:'horizontal', selected:1,
        planes:[{id:1,axis:'vertical',angle,offset:0,flip:false}]}});
      $('openDrawings').click();
      return PROGRAMS[slot.p].id;
    }''')
    export = page.locator('#exportDrawing')
    expect(export).to_be_enabled(timeout=45_000)
    sheet = page.locator('#drawingSheet')
    module_poche = sheet.locator('[data-interior-poche="modules"]')
    core_poche = sheet.locator('[data-interior-poche="core"]')
    expect(module_poche).to_have_count(0)
    expect(core_poche).to_have_count(0)
    baseline = sheet.evaluate('(svg) => new XMLSerializer().serializeToString(svg)')
    graphics = section_graphics(page)
    assert all(graphics.values()), {name: bool(value) for name, value in graphics.items()}

    page.locator('#drawingStyleTab').click()
    page.locator('#drawingInteriorPoche > summary').click()
    expect(page.locator('#drawingInteriorPocheModules')).to_have_value('off')
    expect(page.locator('#drawingInteriorPocheCore')).to_have_value('off')

    select_mode(page, 'Modules', 'all')
    set_wash(page, 'Module', '#A5452B', 52)
    expect(module_poche.locator(f'path[data-program="{fixture_module}"]').first).to_have_attribute('fill', '#a5452b')
    expect(core_poche).to_have_count(0)
    check_material_mask(page, baseline, 'modules')
    assert section_graphics(page) == graphics

    select_mode(page, 'Core', 'all')
    set_wash(page, 'Core room', '#4A7898', 61)
    expect(core_poche.locator('path[data-program]').first).to_have_attribute('fill', '#4a7898')
    expect(module_poche.locator('path[data-program]').first).to_have_attribute('fill', '#a5452b')
    check_material_mask(page, baseline, 'core')

    select_mode(page, 'Modules', 'program')
    page.locator('#drawingInteriorPocheModulesProgram').select_option(fixture_module)
    set_wash(page, 'Module', '#91465B', 73)
    expect(module_poche.locator(f'path[data-program="{fixture_module}"]').first).to_have_attribute('fill', '#91465b')
    expect(core_poche.locator('path[data-program]').first).to_have_attribute('fill', '#4a7898')

    select_mode(page, 'Core', 'program')
    core_paths = core_poche.locator('path[data-program]')
    programs = core_paths.evaluate_all('(paths) => [...new Set(paths.map(path => path.dataset.program))]')
    assert len(programs) >= 2, programs
    selected, other = programs[:2]
    page.locator('#drawingInteriorPocheCoreProgram').select_option(selected)
    set_wash(page, 'Core room', '#394B66', 83)
    chosen_core = core_paths.locator(f'xpath=self::*[@data-program="{selected}"]')
    other_core = core_paths.locator(f'xpath=self::*[@data-program="{other}"]')
    expect(chosen_core.first).to_have_attribute('fill', '#394b66')
    expect(other_core.first).not_to_have_attribute('fill', '#394b66')

    select_mode(page, 'Modules', 'off')
    expect(module_poche).to_have_count(0)
    expect(chosen_core.first).to_have_attribute('fill', '#394b66')
    select_mode(page, 'Modules', 'program')
    assert section_graphics(page) == graphics

    with page.expect_download() as download:
        export.click()
    exported = ElementTree.parse(download.value.path()).getroot()
    layers = {node.get('data-layer'): node for node in exported if node.get('data-layer')}
    assert {'Module interior poché', 'Core room poché', 'Cut ground', 'Water hatch', 'Cut fill'} <= layers.keys()
    for name, program, color, opacity in [
        ('Module interior poché', fixture_module, '#91465b', .73),
        ('Core room poché', selected, '#394b66', .83),
    ]:
        paths = [node for node in layers[name].iter() if node.get('data-program') == program]
        assert paths and all(path.get('fill') == color and abs(float(path.get('fill-opacity')) - opacity) < 1e-8
                             for path in paths)

    page.locator('#drawingInteriorPocheModulesPattern').select_option('cross')
    expect(module_poche.locator('pattern[data-hatch-style="cross"]').first).to_be_attached(timeout=45_000)
    expect(module_poche.locator(f'path[data-program="{fixture_module}"]').first).to_have_attribute('fill',
        module_poche.locator('pattern[data-hatch-style="cross"]').first.evaluate('(pattern) => `url(#${pattern.id})`'))
    expect(chosen_core.first).to_have_attribute('fill', '#394b66')

    saved = page.evaluate('openDrawingWorkspace.exportDesign().settings.interiorPoche')
    page.reload(wait_until='domcontentloaded')
    assert page.evaluate('openDrawingWorkspace.exportDesign().settings.interiorPoche') == saved
    assert not errors, errors
    browser.close()
    print('Verified separate module and room poché, material masking, preserved section ink, SVG export and saved styles.')
