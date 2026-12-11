"""Verify the print workspace and inspect the downloaded meshes independently."""
# The physical model keeps assembly layers separate so the core, docks and runway can be handled.

from collections import defaultdict
from csv import DictReader
from io import BytesIO, StringIO
import json
from math import atan2, cos, isfinite, pi, sin
import os
from pathlib import Path
import re
import shutil
import struct
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


KIT_LIMIT_MM = 248
# The X1 Carbon has a 256 mm nominal cube. The kit reserves 8 mm per axis.
BED_BORDER_MM = 4
PART_GAP_MM = 9
WELD_MM = 0.0001
BED_TOLERANCE_MM = 0.02
TRIANGLE = struct.Struct('<12fH')


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def subtract(a, b):
    return tuple(u - v for u, v in zip(a, b))


def dot(a, b):
    return sum(u * v for u, v in zip(a, b))


def read_stl(payload, name):
    assert len(payload) >= 84, name
    count, = struct.unpack_from('<I', payload, 80)
    assert count > 0 and len(payload) == 84 + TRIANGLE.size * count, (name, count, len(payload))
    vertices, faces, indices = [], [], {}
    for record in TRIANGLE.iter_unpack(payload[84:]):
        assert all(isfinite(value) for value in record[:12]), name
        face = []
        for axis in (3, 6, 9):
            point = record[axis:axis + 3]
            key = tuple(round(value / WELD_MM) for value in point)
            if key not in indices:
                indices[key] = len(vertices)
                vertices.append(point)
            face.append(indices[key])
        faces.append(tuple(face))
    return vertices, faces


def verify_stl(payload, name):
    vertices, faces = read_stl(payload, name)
    axes = list(zip(*vertices))
    size = [max(axis) - min(axis) for axis in axes]
    assert all(0 < span <= KIT_LIMIT_MM + BED_TOLERANCE_MM for span in size), (name, size)
    assert abs(min(axes[2])) <= BED_TOLERANCE_MM, (name, min(axes[2]))

    directed_edges, vertex_links = set(), defaultdict(dict)
    face_keys, contact_area = set(), 0
    vertex_volume, vertex_contact = defaultdict(float), defaultdict(float)
    for face in faces:
        key = tuple(sorted(face))
        assert len(set(face)) == 3 and key not in face_keys, (name, 'duplicate or welded triangle', face)
        face_keys.add(key)
        a, b, c = (vertices[index] for index in face)
        normal = cross(subtract(b, a), subtract(c, a))
        assert dot(normal, normal) > 1e-14, (name, 'zero-area triangle', face)
        for u, v, w in zip(face, (face[1], face[2], face[0]), (face[2], face[0], face[1])):
            assert (u, v) not in directed_edges, (name, 'non-manifold or misoriented edge', u, v)
            directed_edges.add((u, v))
            vertex_links[u][v] = w
        vertex_volume[face[0]] += dot(a, cross(b, c)) / 6
        if max(abs(point[2]) for point in (a, b, c)) <= BED_TOLERANCE_MM and normal[2] < 0:
            area = -normal[2] / 2
            contact_area += area
            vertex_contact[face[0]] += area
    for u, v in directed_edges:
        assert (v, u) in directed_edges, (name, 'open edge', u, v)

    # A watertight edge count alone would accept two shells pinched at one vertex.
    for vertex, links in vertex_links.items():
        entry = step = next(iter(links))
        length = 0
        while step in links:
            step = links[step]
            length += 1
            if step == entry or length > len(links):
                break
        assert step == entry and length == len(links), (name, 'split vertex link', vertex)

    unseen = set(range(len(vertices)))
    components = 0
    while unseen:
        stack = [unseen.pop()]
        volume, bed = 0, 0
        while stack:
            vertex = stack.pop()
            volume += vertex_volume[vertex]
            bed += vertex_contact[vertex]
            for neighbour in vertex_links[vertex]:
                if neighbour in unseen:
                    unseen.remove(neighbour)
                    stack.append(neighbour)
        assert volume > 0.001, (name, 'inward or empty shell', volume)
        assert bed > 0.01, (name, 'shell without a bed face', bed)
        components += 1
    return vertices, size, components, contact_area


def verify_placement(vertices, placement, name):
    origin = placement['origin']
    basis = [placement[axis] for axis in 'xyz']
    assert all(isfinite(value) for vector in [origin, *basis] for value in vector), name
    for first, axis in enumerate(basis):
        for second, other in enumerate(basis):
            assert abs(dot(axis, other) - (first == second)) < 1e-6, (name, basis)
    assert dot(cross(*basis[:2]), basis[2]) > 1 - 1e-6, (name, 'reflected print placement')
    world = [tuple(origin[i] + sum(coordinate * axis[i] for coordinate, axis in zip(vertex, basis))
                   for i in range(3)) for vertex in vertices]
    axes = list(zip(*world))
    return [[min(axis) for axis in axes], [max(axis) for axis in axes]]


def near_dimensions(measured, reported, name):
    assert len(measured) == len(reported), (name, measured, reported)
    assert all(abs(a - float(b)) < BED_TOLERANCE_MM for a, b in zip(measured, reported)), (
        name, measured, reported
    )


def vector_svg(payload, name):
    svg = ET.fromstring(payload)
    assert svg.tag == '{http://www.w3.org/2000/svg}svg', name
    assert not svg.findall('.//{*}image'), name
    return svg


def verify_inserts(package, printable_ids):
    cuts = vector_svg(package.read('acrylic/cut-paths.svg'), 'acrylic/cut-paths.svg')
    reference = vector_svg(package.read('acrylic/print-reference.svg'), 'acrylic/print-reference.svg')
    for svg in (cuts, reference):
        viewbox = [float(value) for value in svg.attrib['viewBox'].split()]
        assert svg.get('width', '').endswith('mm') and svg.get('height', '').endswith('mm')
        near_dimensions(viewbox[2:], [svg.attrib[axis][:-2] for axis in ('width', 'height')], 'acrylic 1:1')
    outlines = {path.attrib['id']: path.attrib['d'] for path in cuts.findall('.//{*}path')}
    sheet_height = float(cuts.get('height').removesuffix('mm'))
    dxf_lines = package.read('acrylic/cut-paths.dxf').decode().splitlines()
    assert dxf_lines[dxf_lines.index('$INSUNITS') + 2] == '4'
    assert 'as a fit sample' in package.read('acrylic/README.txt').decode()
    dxf_entities = []
    for code, value in zip(dxf_lines[::2], dxf_lines[1::2]):
        if (code, value) == ('0', 'LWPOLYLINE'):
            dxf_entities.append([])
        elif dxf_entities:
            dxf_entities[-1].append((code, value))
    rows = list(DictReader(StringIO(package.read('acrylic/inserts.csv').decode())))
    assert len(outlines) == len(rows) > 0 and set(outlines) == {row['id'] for row in rows}
    assert len(dxf_entities) == len(rows)
    for row, entity in zip(rows, dxf_entities):
        outline = outlines[row['id']]
        coords = [(float(x), float(y)) for x, y in re.findall(r'[ML](-?[\d.]+) (-?[\d.]+)', outline)]
        assert len(coords) >= 3 and outline.endswith(' Z'), row['id']
        width, height = [max(axis) - min(axis) for axis in zip(*coords)]
        near_dimensions([width, height], [row['width_mm'], row['height_mm']], row['id'])
        assert ('8', 'CUT') in entity and ('70', '1') in entity
        dx = [float(value) for code, value in entity if code == '10']
        dy = [float(value) for code, value in entity if code == '20']
        near_dimensions(dx, [x for x, _ in coords], row['id'])
        near_dimensions(dy, [sheet_height - y for _, y in coords], row['id'])
        assert row['receiving_part_id'] in printable_ids and float(row['material_thickness_mm']) > 0, row
    assert any('h20' in path.attrib['d'] for path in reference.findall('.//{*}path'))


def verify_guide(pdf, scale, seed, acrylic):
    assert pdf.startswith(b'%PDF-1.4\n') and pdf.endswith(b'%%EOF\n')
    offset = int(re.search(rb'startxref\n(\d+)', pdf).group(1))
    assert pdf[offset:].startswith(b'xref\n')
    assert f'1:{scale}  /  Variation {seed}'.encode() in pdf
    assert b'/MediaBox [0 0 612 792]' in pdf and b'Assembled plan' in pdf and b'Assembled elevation' in pdf
    assert (b'Laser-cut glazing' in pdf) == acrylic


def verify_plates(package, parts, curated=False):
    packed = list(DictReader(StringIO(package.read('plates.csv').decode())))
    assert len(packed) == len(parts) and {row['part_id'] for row in packed} == set(parts)
    by_plate = defaultdict(list)
    for row in packed:
        by_plate[row['file']].append(row)
    assert set(by_plate) == {name for name in package.namelist() if name.startswith('plates/') and name.endswith('.stl')}
    materials = {'Ring filament', 'Wood filament', 'Silver silk filament'} if curated else {'Frame', 'PETG'}
    if not curated and any(part['group'] == 'Atrium walls' for part in parts.values()):
        materials.add('Wall filament')
    assert {row['material'] for row in packed} == materials
    fit_samples = [int(row['plate']) for row in packed if row['phase'] == 'Fit samples']
    building_pieces = [int(row['plate']) for row in packed if row['phase'] == 'Building pieces']
    assert fit_samples and building_pieces and max(fit_samples) < min(building_pieces)
    for name, rows in by_plate.items():
        vertices, _, components, _ = verify_stl(package.read(name), name)
        assert components == sum(int(parts[row['part_id']]['components']) for row in rows), name
        rectangles = []
        assert len({row['material'] for row in rows}) == 1, name
        assert len({row['assembly_group'] for row in rows}) == 1, name
        for row in rows:
            source = parts[row['part_id']]
            if curated:
                assert row['material'] == source['filament']
            else:
                assert (row['material'] == 'Wall filament') == (source['group'] == 'Atrium walls')
            box = tuple(float(row[key]) for key in ('x_min_mm', 'y_min_mm', 'x_max_mm', 'y_max_mm'))
            left, bottom, right, top = box
            pad = float(row['extra_clearance_mm'])
            if row['part_id'].startswith('mast-section-'):
                assert pad == 8 and (curated or len(rows) == 1), name
            if row.get('part_assembly_group', row['assembly_group']) == 'Water slide':
                assert pad == 4, name
            assert min(left, bottom) - pad >= BED_BORDER_MM - BED_TOLERANCE_MM, (name, box)
            assert max(right, top) + pad <= 256 - BED_BORDER_MM + BED_TOLERANCE_MM, (name, box)
            if not curated:
                assert left - pad >= 22 - BED_TOLERANCE_MM or bottom - pad >= 32 - BED_TOLERANCE_MM, (name, box)
                for x0, y0, x1, y1, previous_pad in rectangles:
                    assert max(x0 - right, left - x1, y0 - top, bottom - y1) >= PART_GAP_MM + pad + previous_pad - BED_TOLERANCE_MM, (name, box)
            rectangles.append((*box, pad))
            span = [source['bed_x_mm'], source['bed_y_mm']]
            rotation = float(row['rotation_degrees'])
            assert isfinite(rotation) and (curated or rotation % 90 == 0), row
            if rotation % 90:
                original, _ = read_stl(package.read(source['file']), row['part_id'])
                c, s = cos(rotation * pi / 180), sin(rotation * pi / 180)
                u, v = zip(*[(c * x - s * y, s * x + c * y) for x, y, _ in original])
                span = [max(u) - min(u), max(v) - min(v)]
            elif rotation % 180:
                span.reverse()
            near_dimensions([right - left, top - bottom], span, row['part_id'])
        xs, ys, _ = zip(*vertices)
        bounds = [min(box[0] for box in rectangles), min(box[1] for box in rectangles),
                  max(box[2] for box in rectangles), max(box[3] for box in rectangles)]
        near_dimensions([min(xs), min(ys), max(xs), max(ys)], bounds, name)
        if curated:
            # Shaped outlines can share overlapping bounding rectangles. The offline packer
            # checks the exact contours and brim envelopes before writing these plates.
            assert all(x >= 18 - BED_TOLERANCE_MM or y >= 28 - BED_TOLERANCE_MM for x, y in zip(xs, ys)), name
        if all(row['placement_note'] == 'Centered or original X1C bed position' for row in rows):
            dx = (256 - bounds[0] - bounds[2]) / 2
            dy = (256 - bounds[1] - bounds[3]) / 2
            assert abs(dx) <= BED_TOLERANCE_MM and abs(dy) <= BED_TOLERANCE_MM, name


def verify_layout_only_plates(package):
    rows_by_plate = defaultdict(list)
    for row in DictReader(StringIO(package.read('plates.csv').decode())):
        rows_by_plate[int(row['plate'])].append(row)
    assert set(rows_by_plate) == set(range(1, 16))
    plate_counts = defaultdict(int)
    for rows in rows_by_plate.values():
        materials = {row['material'] for row in rows}
        assert len(materials) == 1
        plate_counts[next(iter(materials))] += 1
    assert plate_counts == {'Ring filament': 12, 'Wood filament': 1, 'Silver silk filament': 2}
    layout_index = list(DictReader(StringIO(package.read('layouts/plate-centers.csv').decode())))
    assert len(layout_index) == len(rows_by_plate)
    assert {int(item['plate']) for item in layout_index} == rows_by_plate.keys()
    ns = {'m': 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'}
    for item in layout_index:
        expected = {row['part_id']: row for row in rows_by_plate[int(item['plate'])]}
        with ZipFile(BytesIO(package.read(item['file']))) as layout:
            assert set(layout.namelist()) == {'[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model'}
            model = ET.fromstring(layout.read('3D/3dmodel.model'))
            assert model.get('unit') == 'millimeter'
            objects = {obj.get('id'): obj for obj in model.findall('m:resources/m:object', ns)}
            builds = model.findall('m:build/m:item', ns)
            assert len(objects) == len(builds) == len(expected)
            assert {objects[entry.get('objectid')].get('name') for entry in builds} == expected.keys()
            for entry in builds:
                obj = objects[entry.get('objectid')]
                row = expected[obj.get('name')]
                transform = list(map(float, entry.get('transform').split()))
                assert transform[:9] == [1, 0, 0, 0, 1, 0, 0, 0, 1]
                verts = obj.findall('m:mesh/m:vertices/m:vertex', ns)
                for axis, offset in zip('xy', transform[9:]):
                    coords = [float(vertex.get(axis)) + offset for vertex in verts]
                    near_dimensions([min(coords), max(coords)], [row[f'{axis}_min_mm'], row[f'{axis}_max_mm']], obj.get('name'))


def verify_stock_section_project(path, package):
    expected = {row['part_id']: int(row['plate']) for row in DictReader(StringIO(package.read('plates.csv').decode()))}
    with ZipFile(path) as native:
        settings = json.loads(native.read('Metadata/project_settings.config'))
        assert settings['printer_settings_id'] == 'Bambu Lab X1 Carbon 0.4 nozzle'
        assert settings['print_settings_id'] == '0.28mm Extra Draft @BBL X1C'
        assert settings['filament_settings_id'] == ['Bambu PLA Basic @BBL X1C']
        assert settings['brim_type'] == 'auto_brim' and settings['enable_support'] == '0'
        assert not any(name.endswith(('.gcode', '.bgcode')) for name in native.namelist())
        model = ET.fromstring(native.read('Metadata/model_settings.config'))
        plates = model.findall('plate')
        assert len(plates) == 15
        parts = {}
        for obj in model.findall('object'):
            options = {item.get('key'): item.get('value') for item in obj.findall('metadata')}
            assert set(options) <= {None, 'name', 'extruder'} and options['extruder'] == '1'
            for mesh in obj.findall('part'):
                assert all(item.get('key') in ('name', 'matrix') or item.get('key', '').startswith('source_')
                           for item in mesh.findall('metadata'))
            parts[obj.get('id')] = options['name']
        actual = {parts[entry.find('metadata[@key="object_id"]').get('value')]:
                  int(plate.find('metadata[@key="plater_id"]').get('value'))
                  for plate in plates for entry in plate.findall('model_instance')}
        assert actual == expected and len(parts) == len(expected)


def verify_prepared_x1c(root):
    for variant, track_limit in [('section', 11), ('full', 18)]:
        path = root / 'assets' / 'print-kits' / f'poly-nation-609-1-200-{variant}.zip'
        with ZipFile(path) as package:
            kit = json.loads(package.read('placement.json'))
            assert (kit['bed'], kit['scale'], kit['seed']) == ('x1c', 200, 609)
            assert bool(kit.get('section')) == (variant == 'section')
            parts = {row['id']: row for row in DictReader(StringIO(package.read('parts.csv').decode()))}
            assert 'atrium-roof-frame' in parts
            assert not any(re.fullmatch(r'atrium-roof-\d+-\d+', name) for name in parts)
            tracks = {part['id']: part for part in kit['parts'] if part['id'].startswith(('rail-roof-', 'rail-ground-'))}
            assert 0 < len(tracks) <= track_limit, list(tracks)
            assert len([part for part in parts if part.startswith('mast-section-upper-')]) == 2
            for name, record in tracks.items():
                assert re.fullmatch(r'rail-(roof|ground)-(inner|outer)-\d+', name), name
                assert record['placement']['z'][2] < -0.9999, (name, 'track tread must face the bed')
                _, _, shells, _ = verify_stl(package.read(record['file']), name)
                assert shells == 1, name
            plate_rows = DictReader(StringIO(package.read('plates.csv').decode()))
            assert all(float(row['extra_clearance_mm']) == 3 for row in plate_rows if row['part_id'] in tracks)
            verify_plates(package, parts, curated=True)
            if variant == 'section':
                verify_layout_only_plates(package)
                verify_stock_section_project(path.with_suffix('.3mf'), package)
                continue
            projects = [name for name in package.namelist() if name.endswith('.3mf')]
            printed = set()
            for project in projects:
                with ZipFile(BytesIO(package.read(project))) as native:
                    settings = json.loads(native.read('Metadata/project_settings.config'))
                    assert settings['printer_model'] == 'Bambu Lab X1 Carbon'
                    assert settings['print_settings_id'] == '0.28mm Extra Draft @BBL X1C'
                    assert len(settings['filament_settings_id']) == 3
                    assert not any(name.endswith('.gcode') for name in native.namelist())
                    model = ET.fromstring(native.read('Metadata/model_settings.config'))
                    assert 1 <= len(model.findall('plate')) <= 36
                    names = set()
                    for obj in model.findall('object'):
                        options = {item.get('key'): item.get('value') for item in obj.findall('metadata')}
                        name = options['name']
                        names.add(name)
                        if name in tracks:
                            assert options['enable_support'] == '0', name
                        if name.startswith('mast-section-upper-'):
                            assert float(options['brim_width']) == 8 and options['enable_support'] == '0', name
                        if name in ('core-level-1-1', 'atrium-roof-frame'):
                            assert options['enable_support'] == '1', name
                            assert options['support_on_build_plate_only'] == ('1' if name == 'atrium-roof-frame' else '0'), name
                    assert printed.isdisjoint(names)
                    printed.update(names)
            assert printed == parts.keys(), variant


def verify_package(path, scale, seed, single, acrylic=False):
    with ZipFile(path) as package:
        names = package.namelist()
        assert len(names) == len(set(names)) and package.testzip() is None
        summary = package.read('README.txt').decode()
        assert f'1:{scale}' in summary and '248' in summary
        verify_guide(package.read('assembly-guide.pdf'), scale, seed, acrylic)
        parts = list(DictReader(StringIO(package.read('parts.csv').decode())))
        assert parts and {part['file'] for part in parts} == {
            name for name in names if name.startswith('parts/') and name.endswith('.stl')
        }
        assert len({part['id'] for part in parts}) == len(parts)
        assert package.read('parts/' + single.suggested_filename) == single.path().read_bytes()
        placement = json.loads(package.read('placement.json'))
        assert placement['units'] == 'mm' and placement['scale'] == scale and placement['seed'] == seed, placement.keys()
        assert placement['worldAxes'] == ['scene X', 'negative scene Z', 'scene Y']
        assemblies = {part['id']: part for part in placement['parts']}
        assert len(assemblies) == len(placement['parts']) > 1
        assert set(assemblies) <= {part['id'] for part in parts}
        vector_svg(package.read('assembly.svg'), 'assembly.svg')
        if acrylic:
            verify_inserts(package, set(assemblies))
        else:
            assert not any(name.startswith('acrylic/') for name in names)

        for part in parts:
            name = part['file']
            vertices, measured, components, _ = verify_stl(package.read(name), name)
            near_dimensions(measured, [part[key] for key in ('bed_x_mm', 'bed_y_mm', 'height_mm')], name)
            assert components == int(part['components']) and int(part['steep_overhang_faces']) >= 0, name
            if part['id'] not in assemblies:
                assert not part['assembly_x_min_mm'], name
                continue
            assembly = assemblies[part['id']]
            assert assembly['file'] == name, name
            low, high = verify_placement(vertices, assembly['placement'], name)
            near_dimensions(low, assembly['bounds']['min'], name)
            near_dimensions(high, assembly['bounds']['max'], name)
        verify_plates(package, {part['id']: part for part in parts})
    return parts, assemblies


def verify_mast(assemblies):
    assert 'mast-foundation-key' in assemblies and 'swing-crown' in assemblies
    sections = sorted(part for part in assemblies if part.startswith('mast-section-'))
    assert len(sections) == 3, sections
    shafts = [assemblies[part]['bounds'] for part in sections]
    assert all(lower['min'][2] < upper['min'][2] < lower['max'][2] for lower, upper in zip(shafts, shafts[1:])), shafts
    assert min(shaft['max'][2] for shaft in shafts) > 0
    crown = assemblies['swing-crown']['bounds']
    center = [(lo + hi) / 2 for lo, hi in zip(crown['min'], crown['max'])]
    bearings = []
    for index in range(1, 9):
        bounds = assemblies[f'swing-seat-{index:02}']['bounds']
        x, y, _ = [(lo + hi) / 2 - origin for lo, hi, origin in zip(bounds['min'], bounds['max'], center)]
        bearings.append(atan2(y, x) % (2 * pi))
    bearings.sort()
    for a, b in zip(bearings, bearings[1:] + [bearings[0] + 2 * pi]):
        assert abs((b - a) - pi / 4) < 0.08, bearings


def verify_modules(assemblies):
    modules = {part: record for part, record in assemblies.items() if part.startswith('module-')}
    assert modules
    bearings = set()
    for part, record in modules.items():
        tray = assemblies[part.replace('module-', 'dock-', 1)]
        module_pose, tray_pose = record['placement'], tray['placement']
        for axis in 'xyz':
            near_dimensions(module_pose[axis], tray_pose[axis], part)
        radial = module_pose['x']
        bearings.add(round(atan2(radial[1], radial[0]), 3))
        extension = dot(subtract(module_pose['origin'], tray_pose['origin']), radial)
        assert extension > 0.35, (part, 'The dock tongue must extend toward the core.', extension)
        gap = record['bounds']['min'][2] - tray['bounds']['max'][2]
        assert abs(gap) < BED_TOLERANCE_MM, (part, 'Module does not seat on its tray.', gap)
    assert len(bearings) >= 8, bearings


def generate_kit(page):
    page.locator('#printGenerate').click()
    page.wait_for_function('!document.getElementById("printDownloadKit").disabled || '
                           'document.getElementById("printStatus").hasAttribute("data-error")', timeout=60_000)
    assert page.locator('#printDownloadKit').is_enabled(), page.locator('#printStatus').text_content()
    expect(page.locator('#printDownloadPart')).to_be_enabled()


def verify_canal_variant(page):
    checks = page.evaluate('''() => {
      const terrain = { size: 480, count: 17, datum: 1040, elevations: Array(289).fill(1041) },
        a = [-115, -7], b = [115, -7], c = [115, 7], d = [-115, 7],
        water = { level: 1040.35, existing: [], proposed: [[a, b, c], [a, c, d]] },
        plan = siteFoundationPlan(model, terrain, { position: [0, 0], bearing: 0, grade: 0, water }),
        placed = sitePlacementModel(model, plan), denominator = 300,
        kit = generatePrintKit(placed, { denominator, detail: 'assembly' }),
        removed = model.slots.filter(slot => plan.omitted.has(slot.i) && !slot.blocked && dockInUse(slot)),
        ids = new Set(kit.parts.map(part => part.id)),
        floors = kit.parts.filter(part => part.id.startsWith('core-level-1-'));
      return {
        linked: kit.siteLinked && Boolean(plan.anchor),
        wetDocks: removed.length > 0 && removed.every(({ f, j }) =>
          !ids.has('dock-l' + (f + 1) + '-b' + (j + 1)) && !ids.has('module-l' + (f + 1) + '-b' + (j + 1))),
        opening: floors.length > 0 && floors.every(({ triangles, placement: { origin, x, y, z } }) =>
          triangles.every(face => face.every(([a, b, c]) => Math.abs(origin[1] + x[1] * a + y[1] * b + z[1] * c) > 2 * 1000 / denominator)))
      };
    }''')
    assert all(checks.values()), checks


def verify_fitted_atrium(page):
    checks = page.evaluate('''() => {
      restoreProjectInputs(structuredClone(POLY_NATION_DEFAULT_PROJECT));
      const m = siteWorkspace.designModel(model), denominator = 250, mm = x => x * 1000 / denominator,
        kit = generatePrintKit(m, { denominator, detail: 'assembly' }),
        groups = new Set(kit.parts.map(part => part.group)), core = kit.parts.filter(part => part.group === 'Core'),
        liners = kit.parts.filter(part => part.group === 'Atrium walls'),
        wallPlates = printPackPlates(kit.parts).plates.filter(plate => plate.material === 'Wall filament'),
        uses = coreProgrammePlans(m), floor = m.rooms.find(room => room.f > 1 && !room.facadeFacing && !room.sharedLobby).f,
        world = parts => parts.flatMap(part => {
          const { origin, x, y, z } = part.placement;
          return part.triangles.map(face => face.map(([a, b, c]) => origin.map((p, i) => p + a * x[i] + b * y[i] + c * z[i])));
        }),
        walls = world(core.filter(part => part.id.startsWith(`core-level-${floor + 1}-`))),
        innerWalls = world(liners.filter(part => part.id.startsWith(`atrium-wall-l${floor + 1}-`)));
      // Count crossings above a point in the finished sector mesh. A door
      // centre and its jamb must differ below the head, then both be solid above it.
      function solidAt(radius, angle, z, faces = walls) {
        const [x, y] = printPolar(mm(coreBoundaryRadius(m, radius, angle)), angle), hits = new Set();
        for (const [a, b, c] of faces) {
          const u = sub(b, a), v = sub(c, a), area = u[0] * v[1] - u[1] * v[0];
          if (Math.abs(area) < 1e-8) continue;
          const s = ((x - a[0]) * v[1] - (y - a[1]) * v[0]) / area,
            t = (u[0] * (y - a[1]) - u[1] * (x - a[0])) / area;
          if (s < -1e-7 || t < -1e-7 || s + t > 1 + 1e-7) continue;
          const height = a[2] + u[2] * s + v[2] * t;
          if (height > mm(z)) hits.add(Math.round(height * 10000));
        }
        return hits.size % 2 === 1;
      }
      const storey = buildStorey(m, floor), rooms = m.rooms.filter(room => room.f === floor && !room.facadeFacing && !room.sharedLobby),
        doors = rooms.filter(room => {
          const { door } = coreRoomOpenings(m, room, uses.get(room), storey, planAtriumClimbing(m)),
            r = room.R - kit.minWall / mm(1) / 2, angle = (door.start + door.end) / 2,
            jamb = (room.start + door.start) / 2;
          return !solidAt(r, angle, storey.base + 1) && solidAt(r, jamb, storey.base + 1) &&
            solidAt(r, angle, door.top + .14);
        }).length,
        liningRadius = m.r+kit.minWall/mm(1)/2,
        wallOpening = m.rooms.filter(room=>room.f===floor && Math.abs(room.r-m.r)<.002).some(room=>{
          const {windows} = coreRoomOpenings(m,room,uses.get(room),storey,planAtriumClimbing(m));
          return windows.some(window=>{
            const y = (window.bottom+window.top)/2, centre = (window.start+window.end)/2,
              jamb = (room.start+window.start)/2;
            return !solidAt(liningRadius,centre,y,innerWalls) && solidAt(liningRadius,jamb,y,innerWalls) &&
              !solidAt(liningRadius,jamb,y);
          });
        });
      return {
        doorwayGeometry: doors >= 2,
        wallFilament: liners.length>0 && wallPlates.length>0 &&
          wallPlates.every(plate=>plate.items.every(({part})=>part.group==='Atrium walls')) &&
          wallPlates.flatMap(plate=>plate.items).length===liners.length,
        wallOpening,
        fittedDetails: ['Atrium window bays', 'Atrium heat pipes', 'Atrium stairs', 'Atrium guards'].every(group => groups.has(group)),
        glazing: kit.inserts.some(insert => insert.partId.startsWith('atrium-bay-')),
        climb: kit.parts.some(part => part.id === 'climb-atrium'),
        truss: kit.parts.some(part => part.id.startsWith('mast-section-') && part.notes.some(note => note.includes('X-bracing'))),
        miniSectors: core.every(part => Math.max(...part.size) < 175)
      };
    }''')
    assert all(checks.values()), checks


def run():
    root = Path(__file__).resolve().parents[1]
    verify_prepared_x1c(root)
    with serve_lab(root) as url, sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
            args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
        )
        page = browser.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        snapshot = 'JSON.stringify([state.seed, model.R, model.total, model.rooms, model.slots])'
        page.evaluate('state.simRunning = state.animateSwing = false')
        before = page.evaluate(snapshot)
        seed = page.evaluate('state.seed')
        page.locator('#openPrint').click()
        expect(page.locator('#printPhase')).to_be_visible()
        expect(page.locator('#openPrint')).to_have_attribute('aria-current', 'page')
        expect(page.locator('#printScale')).to_have_value('200')
        expect(page.locator('#printDetail')).to_have_value('massing')

        generate_kit(page)
        expect(page.locator('#printDownloadLaser')).to_be_disabled()
        expect(page.locator('#printCanvas')).to_be_visible()
        expect(page.locator('#printPlates')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#printPartCard')).to_be_hidden()
        expect(page.locator('#printPlateList')).to_have_value('0')
        page.locator('#printNextPlate').click()
        expect(page.locator('#printPlateList')).to_have_value('1')
        page.locator('#printPreviousPlate').click()
        expect(page.locator('#printPlateList')).to_have_value('0')
        with page.expect_download(timeout=60_000) as preview_plate:
            page.locator('#printDownloadPlate').click()
        with page.expect_download(timeout=60_000) as plate_set:
            page.locator('#printDownloadPlates').click()
        page.locator('#printOriented').click()
        expect(page.locator('#printOriented')).to_have_attribute('aria-pressed', 'true')
        page.locator('#printPartList').select_option('rail-fit-test')
        with page.expect_download(timeout=60_000) as one:
            page.locator('#printDownloadPart').click()
        assert one.value.suggested_filename == 'rail-fit-test.stl'
        with page.expect_download(timeout=60_000) as all_parts:
            page.locator('#printDownloadKit').click()
        kit = all_parts.value
        assert kit.suggested_filename == f'poly-nation-3d-print-1-200-{seed}.zip'
        with ZipFile(kit.path()) as full, ZipFile(plate_set.value.path()) as beds:
            expected = {name for name in full.namelist() if name.startswith('plates/')}
            assert expected and expected <= set(beds.namelist())
            assert all(beds.read(name) == full.read(name) for name in expected)
            assert preview_plate.value.path().read_bytes() == full.read(sorted(expected)[0])
        parts, assemblies = verify_package(kit.path(), 200, seed, one.value)
        assert len({part['group'] for part in parts}) > 2, page.locator('#printStatus').text_content()
        assert 'rail-fit-test' not in assemblies and 'gantry-clip-fit-test' not in assemblies
        assert any(part.startswith('rail-roof-outer-') for part in assemblies)
        verify_mast(assemblies)
        assert any(part.startswith('module-') and part.replace('module-', 'dock-', 1) not in assemblies
                   for part in assemblies), 'Massing should combine compatible modules and trays.'

        page.locator('#printScale').select_option('300')
        page.locator('#printDetail').select_option('structure')
        expect(page.locator('#printDownloadKit')).to_be_disabled()
        expect(page.locator('#printDownloadGuide')).to_be_disabled()
        generate_kit(page)
        with page.expect_download(timeout=60_000) as guide:
            page.locator('#printDownloadGuide').click()
        assert guide.value.suggested_filename == f'poly-nation-assembly-guide-1-300-{seed}-structure.pdf'
        with page.expect_download(timeout=60_000) as laser:
            page.locator('#printDownloadLaser').click()
        assert laser.value.suggested_filename == f'poly-nation-laser-cut-1-300-{seed}-structure.zip'
        page.locator('#printOriented').click()
        with page.expect_download(timeout=60_000) as one:
            page.locator('#printDownloadPart').click()
        with page.expect_download(timeout=60_000) as structural:
            page.locator('#printDownloadKit').click()
        assert structural.value.suggested_filename == f'poly-nation-3d-print-1-300-{seed}.zip'
        with ZipFile(structural.value.path()) as package, ZipFile(laser.value.path()) as cuts:
            assert guide.value.path().read_bytes() == package.read('assembly-guide.pdf')
            assert set(cuts.namelist()) == {name for name in package.namelist() if name.startswith('acrylic/')}
            assert all(cuts.read(name) == package.read(name) for name in cuts.namelist())
        _, structural_assemblies = verify_package(structural.value.path(), 300, seed, one.value, acrylic=True)
        verify_modules(structural_assemblies)
        verify_canal_variant(page)
        assert page.evaluate(snapshot) == before

        page.evaluate("""() => { state.atriumBridges = 'aligned'; update(); }""")
        assert page.evaluate('model.circulation.bridges.length') > 0
        page.locator('#printModelType').select_option('section')
        expect(page.locator('#printSectionSettings')).to_be_visible()
        page.locator('#printSectionDirection').select_option('perpendicular')
        generate_kit(page)
        expect(page.locator('#printPlateCard')).to_be_visible()
        page.locator('#printAssembled').click()
        expect(page.locator('#printAssembled')).to_have_attribute('aria-pressed', 'true')
        with page.expect_download(timeout=60_000) as section:
            page.locator('#printDownloadKit').click()
        assert section.value.suggested_filename.endswith('-cross-section.zip')
        with ZipFile(section.value.path()) as package:
            placement = json.loads(package.read('placement.json'))
            assert placement['section']['id'] == 'cross-section'
            assert 0 < len(placement['parts']) < len(structural_assemblies)
            assert any(part['id'].startswith('atrium-bridge-') for part in placement['parts'])
            normal = [-sin(placement['section']['angle']), cos(placement['section']['angle']), 0]
            offset = placement['section']['offset']
            part_rows = {row['id']: row for row in DictReader(StringIO(package.read('parts.csv').decode()))}
            plate_rows = {row['part_id']: row for row in DictReader(StringIO(package.read('plates.csv').decode()))}
            touches_cut = False
            flat_sections = 0
            for part in placement['parts']:
                origin, x, y, z = (part['placement'][key] for key in ('origin', 'x', 'y', 'z'))
                vertices, *_ = verify_stl(package.read(part['file']), part['id'])
                nearest = min(dot(origin, normal) + dot([a, b, c],
                    [dot(axis, normal) for axis in (x, y, z)]) for a, b, c in vertices)
                assert nearest >= offset - BED_TOLERANCE_MM, (part['id'], nearest, offset)
                touches_cut |= abs(nearest - offset) < BED_TOLERANCE_MM
                notes = part_rows[part['id']]['notes']
                if part['id'].startswith(('core-level-', 'core-roof-', 'atrium-wall-', 'atrium-floor-')):
                    assert z[2] > 0.9999, (part['id'], 'floor underside must be on the bed', z)
                if 'Use the flat cut face as the print bed contact' in notes:
                    flat_sections += 1
                    assert abs(nearest - offset) < BED_TOLERANCE_MM and dot(z, normal) > 0.9999, part['id']
                    assert 'Print upright' not in notes and 'Print on its long edge' not in notes, part['id']
                    if part['id'].startswith('mast-section-'):
                        assert float(plate_rows[part['id']]['extra_clearance_mm']) == 0, part['id']
            assert touches_cut and flat_sections

        verify_fitted_atrium(page)
        assert not errors, errors
        mobile = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        mobile.goto(url)
        mobile.locator('#openPrint').click()
        expect(mobile.locator('#printPhase')).to_be_visible()
        assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        browser.close()
    print('3D Print workspace, bed orientations, STL topology, assembly placement and vector templates passed.')


if __name__ == '__main__':
    run()
