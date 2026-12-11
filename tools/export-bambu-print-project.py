#!/usr/bin/env python3
"""Build a native Bambu Studio X1 Carbon project from a Poly Nation print kit."""

import argparse
from collections import defaultdict
import csv
import io
import json
import math
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile


MATERIALS = {
    'Ring filament': ('Bambu PLA Basic @BBL X1C', '#DDD3C5'),
    'Wood filament': ('Bambu PLA Wood @BBL X1C', '#A57549'),
    'Silver silk filament': ('Generic PLA Silk', '#ADB6C1'),
}
# Bambu Studio's project import and assemble-list interface share this limit.
MAX_PLATES = 36
EXTRA_DRAFT = '0.28mm Extra Draft @BBL X1C'
FACET = struct.Struct('<12fH')


def csv_rows(archive, name):
    return list(csv.DictReader(io.StringIO(archive.read(name).decode('utf-8-sig'))))


def stock_preset(directory, name):
    paths = list(directory.rglob(name + '.json'))
    if len(paths) != 1:
        raise ValueError(f'Expected one Bambu preset named {name} under {directory}')
    preset = json.loads(paths[0].read_text())
    parent = preset.pop('inherits', None)
    merged = stock_preset(directory, parent) if parent else {}
    for template in preset.pop('include', []):
        merged.update({key: value for key, value in stock_preset(directory, template).items()
                       if key not in {'name', 'type', 'from', 'setting_id', 'instantiation'}})
    merged.update(preset)
    return merged


def write_presets(work, profiles, process, stock_defaults):
    machine = stock_preset(profiles / 'machine', 'Bambu Lab X1 Carbon 0.4 nozzle')
    filaments = machine['default_filament_profile'] if stock_defaults else [preset for preset, _ in MATERIALS.values()]
    presets = [machine, stock_preset(profiles / 'process', process)]
    presets.extend(stock_preset(profiles / 'filament', name) for name in filaments)
    paths = []
    for index, preset in enumerate(presets):
        path = work / f'preset-{index}.json'
        path.write_text(json.dumps(preset))
        paths.append(str(path))
    return ';'.join(paths[:2]), ';'.join(paths[2:]), filaments


def orient_part(data, degrees):
    if len(data) < 84 or 84 + FACET.size * struct.unpack_from('<I', data, 80)[0] != len(data):
        raise ValueError('Expected a binary STL containing complete facets')
    angle = math.radians(degrees)
    sin, cos = math.sin(angle), math.cos(angle)
    low = [math.inf, math.inf, math.inf]
    oriented = bytearray(data) if degrees else data
    for offset in range(84, len(data), FACET.size):
        values = list(FACET.unpack_from(data, offset))
        for index in range(0, 12, 3):
            x, y, z = values[index:index + 3]
            rotated = (cos * x - sin * y, sin * x + cos * y, z)
            values[index:index + 3] = rotated
            if index:
                low = [min(a, b) for a, b in zip(low, rotated)]
        if degrees:
            FACET.pack_into(oriented, offset, *values)
    return oriented, low


def object_options(part, allowance, support_parts):
    if part == 'atrium-roof-frame' or part in support_parts:
        return {'enable_support': '1', 'support_type': 'normal(auto)', 'support_style': 'snug',
                'support_on_build_plate_only': '1' if part == 'atrium-roof-frame' else '0',
                'support_top_z_distance': '0.20'}
    if part.startswith('mast-section-upper-'):
        return {'brim_type': 'outer_only', 'brim_width': '8', 'enable_support': '0', 'outer_wall_speed': '30'}
    if allowance == 8:
        return {'brim_type': 'outer_only', 'brim_width': '8'}
    if part.startswith('rail-') and allowance == 3:
        return {'brim_type': 'outer_only', 'brim_width': '3', 'enable_support': '0', 'outer_wall_speed': '35'}
    if part.endswith('-fit-test'):
        return {'brim_type': 'no_brim', 'enable_support': '0'}
    return {}


def create_layout(kit, work, plate_schedule, material_filter, support_parts, object_settings=True, stock_defaults=False):
    parts = {}
    plates = defaultdict(list)
    groups = defaultdict(list)
    with ZipFile(kit) as archive:
        part_files = {row['id']: row['file'] for row in csv_rows(archive, 'parts.csv')}
        rows = (list(csv.DictReader(io.StringIO(plate_schedule.read_text(encoding='utf-8-sig'))))
                if plate_schedule else csv_rows(archive, 'plates.csv'))
        selected = [row for row in rows if not material_filter or row['material'] in material_filter]
        if any(not row['plate'] for row in selected):
            raise ValueError('Every selected part must be assigned to a bed before export')
        source_plates = sorted({int(row['plate']) for row in selected})
        if not source_plates or len(source_plates) > MAX_PLATES:
            raise ValueError(f'Bambu Studio supports 1–{MAX_PLATES} beds per project. This selection has {len(source_plates)}.')
        if material_filter and any(row['plate'] and int(row['plate']) in source_plates
                                   and row['material'] not in material_filter for row in rows):
            raise ValueError('The selected filaments would split the contents of a print bed')
        local_numbers = {source: index for index, source in enumerate(source_plates, 1)}
        for row in selected:
            part = row['part_id']
            if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', part):
                raise ValueError(f'Invalid part ID: {part}')
            number = local_numbers[int(row['plate'])]
            if part in parts:
                raise ValueError(f'{part} appears on more than one print bed')
            material = 1 if stock_defaults else list(MATERIALS).index(row['material']) + 1
            mesh, low = orient_part(archive.read(part_files[part]), float(row['rotation_degrees']))
            target = [float(row['x_min_mm']), float(row['y_min_mm']), 0]
            x, y, z = (round(a - b, 7) for a, b in zip(target, low))
            file = work / (part + '.stl')
            file.write_bytes(mesh)
            item = {'path': str(file), 'count': 1, 'filaments': [material],
                    'pos_x': [x], 'pos_y': [y], 'pos_z': [z]}
            if object_settings:
                item['print_params'] = object_options(part, float(row.get('extra_clearance_mm') or 0), support_parts)
            plates[number].append(item)
            parts[part] = (number, material, target)
            family = row['assembly_group']
            if family not in groups[number]:
                groups[number].append(family)
    if not material_filter and (set(parts) != part_files.keys() or source_plates != list(range(1, len(plates) + 1))):
        raise ValueError('The plate schedule must include every part and consecutive bed numbers')
    unknown_supports = support_parts - parts.keys()
    if unknown_supports:
        raise ValueError(f'Unknown support part IDs: {", ".join(sorted(unknown_supports))}')
    layout = work / 'layout.json'
    layout.write_text(json.dumps({'plates': [{'plate_name': f'{source_plates[number - 1]:02d} ' + ' + '.join(groups[number]),
                                             'need_arrange': False, 'objects': plates[number]}
                                            for number in sorted(plates)]}))
    return layout, parts, local_numbers


def run_bambu(executable, config, arguments):
    result = subprocess.run([executable, '--datadir', str(config), *map(str, arguments)],
                            capture_output=True, text=True, timeout=600)
    if result.returncode:
        raise RuntimeError((result.stdout + result.stderr).strip() or f'Bambu Studio exit {result.returncode}')
    return result.stdout


def metadata(node, key):
    return node.find(f'metadata[@key="{key}"]')


def model_locations(archive):
    model = ET.fromstring(archive.read('3D/3dmodel.model'))
    core = '{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}'
    production = '{http://schemas.microsoft.com/3dmanufacturing/production/2015/06}'
    for object in model.findall(f'{core}resources/{core}object'):
        component = object.find(f'{core}components/{core}component')
        source = component.get(production + 'path').lstrip('/')
        transform = list(map(float, component.get('transform').split()))
        if transform[:9] != [1, 0, 0, 0, 1, 0, 0, 0, 1]:
            raise ValueError('The exported native STL orientation changed unexpectedly')
        mesh = ET.fromstring(archive.read(source))
        vertices = mesh.findall(f'.//{core}vertex')
        yield object.get('id'), [min(float(v.get(axis)) for v in vertices) + transform[9 + index]
                                 for index, axis in enumerate('xyz')]


def finish_project(raw, destination, expected, process, filaments, stock_defaults):
    with ZipFile(raw) as source:
        if any(name.lower().endswith(('.gcode', '.bgcode')) for name in source.namelist()):
            raise ValueError('Expected an editable project without printer G-code')
        settings = json.loads(source.read('Metadata/project_settings.config'))
        if settings['printer_model'] != 'Bambu Lab X1 Carbon' or settings['nozzle_diameter'] != ['0.4']:
            raise ValueError('Bambu Studio did not preserve the X1 Carbon 0.4 mm nozzle profile')
        if settings['print_settings_id'] != process:
            raise ValueError(f'Bambu Studio did not preserve the requested process: {process}')
        if settings['filament_settings_id'] != filaments:
            raise ValueError('Bambu Studio did not preserve the selected filament profiles')
        if not stock_defaults:
            slots = len(filaments)
            settings['filament_colour'] = [colour for _, colour in MATERIALS.values()]
            flush = settings['flush_volumes_matrix']
            width = math.isqrt(len(flush))
            if width * width != len(flush) or width < slots:
                raise ValueError('Unexpected flush matrix in the stock Bambu Studio profile')
            settings['flush_volumes_matrix'] = [flush[row * width + column] for row in range(slots) for column in range(slots)]
            settings['flush_volumes_vector'] = settings['flush_volumes_vector'][:2 * slots]
            settings['filament_map'] = ['1'] * slots
            settings['filament_map_2'] = ['1'] * slots
            settings['filament_is_mixed'] = ['0'] * slots
        model = ET.fromstring(source.read('Metadata/model_settings.config'))
        plate_numbers = {metadata(item, 'object_id').get('value'): int(metadata(plate, 'plater_id').get('value'))
                         for plate in model.findall('plate') for item in plate.findall('model_instance')}
        locations = dict(model_locations(source))
        actual = set()
        for object in model.findall('object'):
            part_name = metadata(object, 'name')
            part = part_name.get('value').removesuffix('_1')
            part_name.set('value', part)
            metadata(object.find('part'), 'name').set('value', part)
            object_id = object.get('id')
            number, material, intended = expected[part]
            if plate_numbers[object_id] != number or int(metadata(object, 'extruder').get('value')) != material:
                raise ValueError(f'Bambu Studio changed the bed or filament of {part}')
            if math.dist(locations[object_id], intended) > 0.015:
                raise ValueError(f'Bambu Studio changed the position of {part}: {locations[object_id]} vs {intended}')
            actual.add(part)
        if actual != expected.keys() or len(model.findall('object')) != len(expected):
            raise ValueError('Bambu Studio did not preserve every part exactly once')
        replacements = {'Metadata/model_settings.config': ET.tostring(model, encoding='utf-8', xml_declaration=True)}
        if not stock_defaults:
            replacements['Metadata/project_settings.config'] = json.dumps(settings, indent=2)
        with ZipFile(destination, 'w', compression=ZIP_DEFLATED, compresslevel=5) as target:
            for name in source.namelist():
                target.writestr(name, replacements[name] if name in replacements else source.read(name))


def model_geometry(archive, part_files, rows):
    model = ET.Element('model', {'unit': 'millimeter', 'xmlns': 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'})
    resources = ET.SubElement(model, 'resources')
    build = ET.SubElement(model, 'build')
    for number, row in enumerate(rows, 1):
        name = row['part_id']
        data, low = orient_part(archive.read(part_files[name]), float(row['rotation_degrees']))
        shape = ET.SubElement(resources, 'object', {'id': str(number), 'type': 'model', 'name': name})
        mesh = ET.SubElement(shape, 'mesh')
        vertices, triangles = ET.SubElement(mesh, 'vertices'), ET.SubElement(mesh, 'triangles')
        indices = {}
        for facet in FACET.iter_unpack(data[84:]):
            face = []
            for offset in (3, 6, 9):
                point = facet[offset:offset + 3]
                if point not in indices:
                    indices[point] = len(indices)
                    ET.SubElement(vertices, 'vertex', dict(zip('xyz', map(str, point))))
                face.append(indices[point])
            ET.SubElement(triangles, 'triangle', dict(zip(('v1', 'v2', 'v3'), map(str, face))))
        x, y = (float(row[key]) - low[i] for i, key in enumerate(('x_min_mm', 'y_min_mm')))
        ET.SubElement(build, 'item', {'objectid': str(number), 'transform': f'1 0 0 0 1 0 0 0 1 {x} {y} {-low[2]}'})
    return ET.tostring(model, encoding='utf-8', xml_declaration=True)


def write_layout_plates(kit, destination, material_filter):
    """Write one standards-based, settings-free geometry 3MF per bed."""
    types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' \
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' \
            '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>' \
            '</Types>'
    relationship = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' \
                   '<Relationship Target="/3D/3dmodel.model" Id="rel-1" ' \
                   'Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'
    with ZipFile(kit) as archive:
        part_files = {row['id']: row['file'] for row in csv_rows(archive, 'parts.csv')}
        plates = defaultdict(list)
        placed = set()
        for row in csv_rows(archive, 'plates.csv'):
            if material_filter and row['material'] not in material_filter:
                continue
            if not row['plate'] or row['part_id'] in placed:
                raise ValueError('Every part needs one plate placement.')
            placed.add(row['part_id'])
            plates[int(row['plate'])].append(row)
        if not plates or (not material_filter and placed != part_files.keys()):
            raise ValueError('The schedule must place each kit part.')
        with ZipFile(destination, 'w', compression=ZIP_DEFLATED, compresslevel=5) as output:
            centers = io.StringIO()
            schedule = csv.writer(centers)
            schedule.writerow(('plate', 'file', 'layout_center_x_mm', 'layout_center_y_mm'))
            for plate, rows in sorted(plates.items()):
                name = f'layouts/{Path(rows[0]["file"]).with_suffix(".3mf").name}'
                geometry = io.BytesIO()
                with ZipFile(geometry, 'w', compression=ZIP_DEFLATED, compresslevel=5) as plate_file:
                    plate_file.writestr('[Content_Types].xml', types)
                    plate_file.writestr('_rels/.rels', relationship)
                    plate_file.writestr('3D/3dmodel.model', model_geometry(archive, part_files, rows))
                output.writestr(name, geometry.getvalue(), compress_type=0)
                x, y = ((min(float(row[f'{axis}_min_mm']) for row in rows)
                         + max(float(row[f'{axis}_max_mm']) for row in rows)) / 2 for axis in 'xy')
                schedule.writerow((plate, name, f'{x:.3f}', f'{y:.3f}'))
            output.writestr('layouts/plate-centers.csv', centers.getvalue())
    print(f'{destination}: {len(placed)} named parts on {len(plates)} settings-free plate files')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kit', type=Path, help='Poly Nation kit ZIP containing parts.csv and plates.csv')
    parser.add_argument('output', type=Path, help='Destination Bambu Studio 3MF or layout-only ZIP')
    parser.add_argument('--bambu-studio', default='bambu-studio', help='Bambu Studio executable or launcher')
    parser.add_argument('--profiles', type=Path, help='Bambu Studio resources/profiles/BBL directory')
    parser.add_argument('--process', default=EXTRA_DRAFT, help='Bambu Studio X1 Carbon process preset')
    parser.add_argument('--plate-schedule', type=Path, help='Use this repacked plates.csv instead of the schedule in the ZIP')
    parser.add_argument('--material', action='append', choices=MATERIALS, help='Restrict this project to the named kit filament')
    parser.add_argument('--support-part', '--model-support-part', action='append', default=[],
                        help='Allow snug support to start on this part as well as the bed')
    parser.add_argument('--no-object-settings', action='store_true',
                        help='Leave process settings at the project preset for every object')
    parser.add_argument('--stock-defaults', action='store_true',
                        help='Use the stock printer and filament defaults with the selected process and no per-object overrides')
    parser.add_argument('--layout-only', action='store_true',
                        help='Export the kit placements as one settings-free geometry 3MF per plate in a ZIP')
    parser.add_argument('--check-plate', type=int, action='append', default=[], help='Slice this kit plate after reopening the project')
    parser.add_argument('--check-all', action='store_true', help='Slice every plate in the native project')
    parser.add_argument('--timings', type=Path, help='Write model and startup-inclusive times for the checked plates as CSV')
    args = parser.parse_args()
    output = args.output.resolve()
    if args.layout_only:
        if output.suffix.lower() != '.zip' or args.plate_schedule or args.check_plate or args.check_all or args.timings or args.support_part:
            parser.error('--layout-only writes a ZIP from the kit schedule and carries geometry only')
        output.parent.mkdir(parents=True, exist_ok=True)
        write_layout_plates(args.kit, output, args.material)
        return
    if not args.profiles:
        parser.error('--profiles is required for a native Bambu Studio project')
    if (args.no_object_settings or args.stock_defaults) and args.support_part:
        parser.error('--support-part assigns object settings and requires an export that keeps settings')
    executable = shutil.which(args.bambu_studio)
    if not executable:
        parser.error(f'Bambu Studio executable not found: {args.bambu_studio}')
    with tempfile.TemporaryDirectory(prefix='poly-nation-bambu-') as directory:
        work = Path(directory)
        layout, expected, local_numbers = create_layout(args.kit, work, args.plate_schedule, args.material, set(args.support_part),
                                                        object_settings=not (args.no_object_settings or args.stock_defaults),
                                                        stock_defaults=args.stock_defaults)
        settings, filament_paths, filaments = write_presets(work, args.profiles, args.process, args.stock_defaults)
        config = work / 'config'
        raw = work / 'native.3mf'
        run_bambu(executable, config, ['--load-assemble-list', layout, '--arrange', '0', '--load-settings', settings,
                                      '--load-filaments', filament_paths, '--metadata-name', 'Title', '--metadata-value', output.stem,
                                      '--export-3mf', raw.name, '--outputdir', work])
        finished = work / 'project.3mf'
        finish_project(raw, finished, expected, args.process, filaments, args.stock_defaults)
        run_bambu(executable, config, ['--info', '--arrange', '0', '--outputdir', work, finished])
        checks = sorted(local_numbers) if args.check_all else sorted(set(args.check_plate))
        times = []
        for number in checks:
            with tempfile.TemporaryDirectory(dir=work) as check:
                local = local_numbers[number]
                run_bambu(executable, config, ['--arrange', '0', '--slice', local, '--outputdir', check, finished])
                output_gcode = Path(check) / f'plate_{local}.gcode'
                with output_gcode.open() as stream:
                    header = ''.join(next(stream) for _ in range(14))
                time = re.search(r'; model printing time: (.+); total estimated time: (.+)', header)
                mass = re.search(r'; total filament weight \[g\] : (.+)', header)
                times.append((number, *time.groups(), mass[1]))
                print(f'Plate {number:02d}: {time[2]} total', flush=True)
        output.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(finished, output)
    if args.timings:
        with args.timings.open('w', newline='') as file:
            table = csv.writer(file)
            table.writerow(['plate', 'model_time', 'total_time', 'filament_g'])
            table.writerows(times)
    print(f'{output}: {len(expected)} separate objects on {len(local_numbers)} Bambu Studio plates')


if __name__ == '__main__':
    main()
