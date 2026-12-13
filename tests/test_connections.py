"""Exercise exterior fitting sheets, vector export, and depth-tested architectural linework."""
# Small exterior fittings and dock connections need to read at both detail and district scales.

import os
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


root = Path(__file__).resolve().parents[1]
fittings = {
    'side-truss': ('Chord end plate', 'Web gusset'),
    'side-portal': ('Moment end plate', 'Rigid post junction'),
    'box-floor': ('Full-depth end plate', 'Dock seat and keeper'),
    'cable-stayed': ('Pinned fork socket', 'Bolted collector face'),
    'roof-hung': ('Hanger head', 'Threaded bar coupler'),
    'columns': ('Tip post cap', 'Post base plate'),
}

with serve_lab(root) as url, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH')
                               or shutil.which('chromium') or None,
                               args=['--no-sandbox', '--disable-webgl'])
    page = browser.new_page(viewport={'width': 1400, 'height': 940})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url + '/')
    page.evaluate('state.simRunning = state.animateSwing = false')
    assert page.evaluate('''() => {
      const camera = {az: Math.PI / 2, el: 0};
      const facade = (x, y, offset = 0) => [x, y, (x + 80) * 0.017 + offset];
      const points = [facade(-80,-40), facade(80,-40), facade(80,40), facade(-80,40),
        facade(-55,0,-0.065), facade(55,0,-0.065), facade(-55,9), facade(55,9)];
      const face = { normal: [0,0,1], color: [0.8,0.8,0.8] };
      const geometry = {points, edges: [], faces: [{...face, vertices:[0,1,2]},
        {...face, vertices:[0,2,3]}], lines: [{a:4,b:5,component:'core'}, {a:6,b:7,component:'core'}]};
      // The rear edge is 65 mm back. The former pixel-sized bias revealed it at 1:2000.
      const result = renderDrawing(geometry, camera, [], {width: 11,height: 8.5},
        2000, false, {x: 0,y: 0}, false, drawingPens());
      const ink = result.ink.flat().join('');
      const frontY = (result.originY - 9 * result.scale).toFixed(1);
      return (ink.match(/M/g) || []).length === 1 && ink.includes(' ' + frontY);
    }''')

    for system, expected in fittings.items():
        page.locator('#openBuild').click()
        page.locator('#buildDockStructure').select_option(system)
        if system == 'cable-stayed':
            reactions = page.evaluate('''() => {
              const demand = dockSupportDemand(model, {}, 'cable-stayed');
              const mesh = buildAssemblyMesh(model, {frame: true, docks: true, dockStructure: 'cable-stayed'}, 0,
                {assignments: {}, view: state});
              const {outside, ringWidth} = buildRingFrame(model);
              const named = (prefix) => mesh.groups.map((group, i) => ({
                group, start: group.solid, end: mesh.groups[i+1]?.solid ?? mesh.solid.length
              })).filter(({group}) => group.layer.startsWith(prefix));
              const anchors = named('Assembly_Dock_Stay_Anchors');
              const collectors = named('Assembly_Dock_Stay_Collectors');
              const cables = named('Assembly_Dock_Stays');
              const fittings = named('Assembly_Dock_Stay_Fittings');
              const circularPair = ({group, start, end}) => {
                const floor = Number(group.layer.split('_L').at(-1)) - 1,
                  bay = Number(group.name.split('_').at(-1)),
                  slot = model.slots.find(slot => slot.f === floor && slot.j === bay),
                  storey = buildStorey(model, floor), stay = dockStayConnection(model, storey),
                  span = BUILD_SECTION.dockGap + MODULE.depth,
                  point = moduleTipPoint(model, slot, storey.base),
                  direction = unit(sub(point(0, stay.tipReach - span, stay.lower),point(0, stay.pinReach - span, stay.upper))),
                  across = [-Math.sin(slot.angle), 0, Math.cos(slot.angle)], up = cross(across, direction),
                  sections = [new Set(), new Set()];
                for (let i = start; i < end; i += 10) {
                  const vertex = mesh.solid.slice(i,i+3), sign = Math.sign(dot(vertex,across)),
                    head = point(sign*stay.cableOffset,stay.pinReach-span,stay.upper),
                    offset = sub(vertex,head), u = dot(offset,across), v = dot(offset,up);
                  if (Math.abs(Math.hypot(u,v)-stay.cableDiameter/2) > 1e-7) return false;
                  sections[sign > 0 ? 1 : 0].add([Math.round(1e6*u),Math.round(1e6*v)].join());
                }
                return sections.every(section => section.size >= 36);
              };
              prepareRenderSurfaces(mesh, model, {}, false);
              const uniqueRadialCollectors = collectors.every(({start, end}) => {
                // Each I-section consists of three boxes, with 36 interleaved vertices per box.
                const boxSize = 360, memberSize = 3 * boxSize;
                const axes = new Set();
                if ((end - start) % memberSize !== 0) return false;
                for (let i = start; i < end; i += memberSize) {
                  let x = 0, z = 0;
                  for (let j = i; j < i + boxSize; j += 10) {
                    x += mesh.solid[j]; z += mesh.solid[j+2];
                  }
                  const gridAxis = Math.atan2(z,x) * 2 * model.slotN / TAU;
                  if (Math.abs(gridAxis - Math.round(gridAxis)) > 1e-7) return false;
                  const axis = mod(Math.round(gridAxis), 2 * model.slotN);
                  if (axis % 2 !== 1 || axes.has(axis)) return false;
                  axes.add(axis);
                }
                return axes.size > 0;
              });
              return {
                roundCables: cables.length > 0 && cables.every(circularPair),
                modeledFittings: fittings.length === cables.length && fittings.every(({start,end}) => end > start),
                steelFinish: [...cables,...fittings].every(({start}) =>
                  mesh.renderSurfaces.solid[start/10] === RENDER_SURFACE.exposedSteel),
                perimeterOnly: anchors.length > 0 && anchors.every(({start, end}) => {
                  for (let i = start; i < end; i += 10)
                    if (Math.hypot(mesh.solid[i], mesh.solid[i+2]) < outside + ringWidth/2 - 0.04)
                      return false;
                  return true;
                }),
                uniqueRadialCollectors: collectors.length > 0 && uniqueRadialCollectors,
                roofCollectors: collectors.some(({group}) =>
                  group.layer === 'Assembly_Dock_Stay_Collectors_L' + (model.layers.length + 1)),
                momentBalance: Math.abs(2*demand.anchorDown*demand.stay.tipReach - demand.governing.rootMoment) < 1e-7,
                projectionMoment: Math.abs(demand.anchorDown*(demand.stay.pinReach-demand.stay.face) - demand.anchorMoment) < 1e-7,
                resultant: Math.abs(demand.stayTension**2 - demand.anchorOut**2 - demand.anchorDown**2) < 1e-6
              };
            }''')
            assert all(reactions.values()), reactions
        page.locator('#openDrawings').click()
        page.locator('#drawingViewTab').click()
        studies = page.get_by_text('Connection details and crane studies', exact=True)
        if studies.locator('..').get_attribute('open') is None:
            studies.click()
        page.locator('#drawingDetail').select_option('support')
        page.locator('#drawingSheetTab').click()
        page.locator('#drawingOrientation').select_option('portrait')
        sheet = page.locator('#drawingSheet')
        views = sheet.locator('[data-layer="Fitting elevations"] [data-fitting]')
        expect(views).to_have_count(2)
        for view, name in zip(views.all(), expected):
            expect(view).to_have_attribute('data-fitting', name)
        assert views.evaluate_all('''nodes => nodes.every(node =>
            node.querySelectorAll('polygon, circle').length >= 3 &&
            node.querySelectorAll('polygon, circle, line').length >= 8 &&
            !node.querySelector('[stroke-dasharray]'))'''), system
        expect(sheet.locator('[data-scale-ratio]')).to_have_text('1:25')
        if system == 'cable-stayed':
            expected_force = page.evaluate('Math.round(dockSupportDemand(model, {}, "cable-stayed").stayTension)')
            expect(sheet.get_by_text(f'{expected_force:,} kN tension per stay')).to_be_visible()
            expect(sheet.get_by_text('1:10')).to_have_count(1)
            expect(sheet.get_by_text('Shared radial collector (projected)')).to_be_visible()
            expect(sheet.get_by_text('Perimeter ring transfer')).to_be_visible()
            expect(sheet.get_by_text('B  Bolts through paired end plates')).to_be_visible()
            expect(sheet.get_by_text('kN·m from pin offset.', exact=False)).to_be_visible()
            page.locator('#drawingOrientation').select_option('landscape')
            expect(views).to_have_count(2)
            expect(page.locator('#exportDrawing')).to_be_enabled()
            with page.expect_download() as download:
                page.locator('#exportDrawing').click()
            svg = ET.parse(download.value.path()).getroot()
            svg_layers = {node.get('data-layer') for node in svg}
            assert {'Connection linework', 'Fitting elevations', 'Dimensions and notes'} <= svg_layers
            assert not [node for node in svg.iter() if node.get('stroke-dasharray')]
            page.locator('#drawingViewTab').click()
            page.locator('#drawingDetail').select_option('root')
            expect(sheet.get_by_text('compression into core', exact=False)).to_be_visible()
            page.locator('#drawingDetail').select_option('services')
            expect(sheet.locator('[data-layer="Service routes"] polyline')).to_have_count(3)
            expect(views.first).to_have_attribute('data-fitting', 'Module seat')
        if system == 'roof-hung':
            expect(sheet.get_by_text('tension per upper rod', exact=False)).to_be_visible()

    page.locator('#drawingDocument').select_option('structure')
    expect(page.get_by_role('heading', name='Structure · Dock fittings')).to_be_visible()
    expect(page.locator('#documentPages [data-fitting]')).to_have_count(2)
    assert not errors, errors
    print('Visible strokes, all six dock fitting systems, layer export, service routes and structural document passed.')
