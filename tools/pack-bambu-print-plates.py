#!/usr/bin/env python3
"""Nest curated Poly Nation STLs on X1C beds without changing their print orientation.

Dependencies: numpy, scipy, shapely (2.x). Writes a drop-in plates.csv for the
Bambu 3MF exporter. Coordinates are the rotated mesh's XY minimum on the bed.
"""
from argparse import ArgumentParser
from collections import Counter, defaultdict
from csv import DictReader, DictWriter
from dataclasses import dataclass, field
from io import StringIO
import json
from math import ceil, cos, floor, isfinite, radians, sin, sqrt
from pathlib import Path
import re
from struct import pack as encode_count, unpack_from
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
import shapely
from scipy.signal import fftconvolve
from shapely.affinity import rotate, translate
from shapely.geometry import box


BED = 256
EDGE = 4
CUTTER = box(0, 0, 22, 32)
MAX_PLATES = 36
STL_RECORD = np.dtype([('normal', '<f4', 3), ('vertices', '<f4', (3, 3)), ('flags', '<u2')])


@dataclass
class Heading:
    angle: float
    width: float
    depth: float
    brim: object
    raster: np.ndarray
    origin: tuple
    area: float


@dataclass
class Part:
    row: dict
    headings: tuple
    area: float
    family: str
    exclusive: bool


@dataclass
class Plate:
    material: str
    exclusive: bool
    raster: np.ndarray
    parts: list = field(default_factory=list)
    families: Counter = field(default_factory=Counter)


def stl_projection(data):
    count, = unpack_from('<I', data, 80)
    if len(data) != 84 + STL_RECORD.itemsize * count:
        raise ValueError('Expected a binary STL from the Poly Nation print kit.')
    mesh = np.frombuffer(data, dtype=STL_RECORD, offset=84, count=count)['vertices']
    size = np.max(mesh, axis=(0, 1)) - np.min(mesh, axis=(0, 1))
    xy = mesh[:, :, :2].astype(np.float64)
    u, v = xy[:, 1] - xy[:, 0], xy[:, 2] - xy[:, 0]
    valid = np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]) > 1e-9
    outline = shapely.union_all(shapely.polygons(xy[valid]), grid_size=0.00001)
    if outline.is_empty or not outline.is_valid:
        raise ValueError('Could not project an STL to a solid XY footprint.')
    return size, outline


def heading(geometry, dimensions, angle, allowance, pitch, gap):
    outline = rotate(geometry, angle, origin=(0, 0))
    if angle % 90 == 0:
        width, depth = dimensions[:2] if angle % 180 == 0 else dimensions[1::-1]
        shift_x, shift_y = [(0, 0), (width, 0), (width, depth), (0, depth)][int(angle // 90) % 4]
    else:
        left, bottom, right, top = outline.bounds
        width, depth = right - left, top - bottom
        shift_x, shift_y = -left, -bottom
    outline = translate(outline, shift_x, shift_y)
    brim = outline.buffer(allowance, quad_segs=8) if allowance else outline
    padded = brim.buffer(gap / 2, quad_segs=8)
    # Mark any raster cell whose square could intersect the exact footprint.
    guarded = padded.buffer(pitch / sqrt(2), quad_segs=8)
    low_x, low_y, high_x, high_y = guarded.bounds
    bx, by = floor(low_x / pitch), floor(low_y / pitch)
    xs = np.arange(bx, ceil(high_x / pitch) + 1) * pitch
    ys = np.arange(by, ceil(high_y / pitch) + 1) * pitch
    shapely.prepare(guarded)
    raster = shapely.intersects_xy(guarded, xs[None, :], ys[:, None])
    return Heading(angle, width, depth, brim, raster, (-bx * pitch, -by * pitch), padded.area)


def load_parts(source, pitch, gap):
    rows = list(DictReader(StringIO(source.read('plates.csv').decode('utf-8-sig'))))
    parts = {row['id']: row for row in DictReader(StringIO(source.read('parts.csv').decode('utf-8-sig')))}
    if Counter(row['part_id'] for row in rows) != Counter(parts.keys()):
        raise ValueError('The original X1C package needs one plate row for each STL.')
    for row in rows:
        name = row['part_id']
        size, geometry = stl_projection(source.read(parts[name]['file']))
        allowance = float(row['extra_clearance_mm'])
        exclusive = row['phase'] == 'Fit samples' or allowance >= 8
        headings = tuple(heading(geometry, size, angle, allowance, pitch, gap) for angle in (0, 90, 180, 270))
        yield Part(row, headings, headings[0].area, row['assembly_group'], exclusive)


def choices(plate, part, pitch):
    best = None
    for face in part.headings:
        height, width = face.raster.shape
        if height > plate.raster.shape[0] or width > plate.raster.shape[1]:
            continue
        hit = fftconvolve(plate.raster, face.raster[::-1, ::-1], mode='valid')
        lo_x, lo_y, hi_x, hi_y = face.brim.bounds
        grid_x = np.arange(hit.shape[1]) * pitch + face.origin[0]
        grid_y = np.arange(hit.shape[0]) * pitch + face.origin[1]
        bed_x = (grid_x + lo_x >= EDGE) & (grid_x + hi_x <= BED-EDGE)
        bed_y = (grid_y + lo_y >= EDGE) & (grid_y + hi_y <= BED-EDGE)
        ys, xs = np.where((hit < .5) & bed_x[None, :] & bed_y[:, None])
        if not xs.size:
            continue
        # Stable bottom-left compaction lets subsequent smaller parts enter any open region.
        scores = xs * .76 + ys
        for index in np.argsort(scores, kind='stable'):
            x, y = int(xs[index]), int(ys[index])
            score = (scores[index], y, x, face.angle)
            if best is not None and score >= best[0]:
                break
            if bed_ok(face, grid_x[x], grid_y[y]):
                best = (score, face, x, y)
                break
    return best


def fill_plate(plate, part, face, ix, iy, pitch):
    h, w = face.raster.shape
    plate.raster[iy:iy+h, ix:ix+w] |= face.raster
    x, y = ix * pitch + face.origin[0], iy * pitch + face.origin[1]
    plate.parts.append((part, face, x, y))
    plate.families[part.family] += 1


def center(plate):
    bounds = [translate(face.brim, x, y).bounds for _, face, x, y in plate.parts]
    dx = (BED - min(b[0] for b in bounds) - max(b[2] for b in bounds)) / 2
    dy = (BED - min(b[1] for b in bounds) - max(b[3] for b in bounds)) / 2
    moved = [(part, face, x + dx, y + dy) for part, face, x, y in plate.parts]
    if all(bed_ok(face, x, y) for _, face, x, y in moved):
        plate.parts[:] = moved


def bed_ok(face, x, y):
    x0, y0, x1, y1 = face.brim.bounds
    within_margin = min(x0+x, y0+y, BED-x1-x, BED-y1-y) >= EDGE - .001
    return within_margin and (x0 + x > 22 or y0 + y > 32 or not translate(face.brim, x, y).intersects(CUTTER))


def pack(parts, pitch, ordering):
    side = floor(BED / pitch) + 1
    empty_bed = np.zeros((side, side), dtype=bool)
    materials = defaultdict(list)
    for part in parts:
        materials[part.row['material']].append(part)
    all_plates = []
    for material, group in materials.items():
        def priority(part):
            face = part.headings[0]
            span = max(face.width, face.depth)
            key = ((part.area, span) if ordering == 'area' else
                   (span, part.area) if ordering == 'span' else
                   (sqrt(part.area) * span, part.area))
            return (-key[0], -key[1], part.row['part_id'])

        normal = sorted((part for part in group if not part.exclusive), key=priority)
        dedicated = sorted((part for part in group if part.exclusive), key=lambda part: part.row['part_id'])
        plates = []
        for part in dedicated:
            if (part.row['phase'] == 'Fit samples' and plates and
                    all(p.row['phase'] == 'Fit samples' for p, _, _, _ in plates[0].parts)):
                plate = plates[0]
                result = choices(plate, part, pitch)
                if result:
                    fill_plate(plate, part, *result[1:], pitch)
                    continue
            plate = Plate(material, True, empty_bed.copy())
            result = choices(plate, part, pitch)
            if not result:
                raise ValueError(f"{part.row['part_id']} does not fit its own plate.")
            fill_plate(plate, part, *result[1:], pitch)
            plates.append(plate)
        for part in normal:
            available = sorted((p for p in plates if not p.exclusive),
                               key=lambda p: -p.families[part.family])
            for plate in available:
                result = choices(plate, part, pitch)
                if result:
                    fill_plate(plate, part, *result[1:], pitch)
                    break
            else:
                plate = Plate(material, False, empty_bed.copy())
                result = choices(plate, part, pitch)
                if not result:
                    raise ValueError(f"{part.row['part_id']} does not fit its own plate.")
                fill_plate(plate, part, *result[1:], pitch)
                plates.append(plate)
        for plate in plates:
            center(plate)
        all_plates.extend(plates)
    return all_plates


def verify(plates, source, gap):
    total, closest = [], float('inf')
    for plate in plates:
        used = []
        for part, face, x, y in plate.parts:
            name = part.row['part_id']
            x, y = round(x, 3), round(y, 3)
            if not bed_ok(face, x, y) or part.row['material'] != plate.material:
                raise ValueError(f'{name} misses its bed, cutter, brim or filament limits.')
            footprint = translate(face.brim, x, y)
            for other, other_mesh in used:
                distance = footprint.distance(other_mesh)
                closest = min(closest, distance)
                if distance < gap - .003:
                    raise ValueError(f'{name} is only {distance:.3f} mm from {other}.')
            used.append((name, footprint))
            total.append(name)
    if Counter(total) != Counter(part.row['part_id'] for part in source):
        raise ValueError('Some parts are missing or repeated.')
    return closest


def import_layout(source, layout, pitch, gap):
    """Validate an explicit layout with the same brim envelopes as automatic placements."""
    base_rows = {row['part_id']: row for row in DictReader(StringIO(source.read('plates.csv').decode('utf-8-sig')))}
    files = {row['id']: row['file'] for row in DictReader(StringIO(source.read('parts.csv').decode('utf-8-sig')))}
    with layout.open(encoding='utf-8-sig', newline='') as handle:
        placements = list(DictReader(handle))
    if Counter(row['part_id'] for row in placements) != Counter(files.keys()) or base_rows.keys() != files.keys():
        raise ValueError('A layout must place each kit part exactly once.')
    grouped, parts = {}, []
    for placement in placements:
        name = placement['part_id']
        row = base_rows[name]
        number = int(placement['plate'])
        x, y, angle = (float(placement[key]) for key in ('x_min_mm', 'y_min_mm', 'rotation_degrees'))
        if number < 1 or not all(isfinite(value) for value in (x, y, angle)):
            raise ValueError(f'Invalid plate or pose for {name}.')
        size, geometry = stl_projection(source.read(files[name]))
        face = heading(geometry, size, angle % 360, float(row['extra_clearance_mm']), pitch, gap)
        family = row.get('part_assembly_group', row['assembly_group'])
        part = Part(row, (face,), face.area, family, False)
        plate = grouped.setdefault(number, Plate(row['material'], False, None))
        plate.parts.append((part, face, x, y))
        plate.families[family] += 1
        parts.append(part)
    if sorted(grouped) != list(range(1, len(grouped) + 1)):
        raise ValueError('Plate numbers in a layout must be consecutive.')
    plates = [grouped[number] for number in sorted(grouped)]
    closest = verify(plates, parts, gap)
    print(f'Imported layout: {len(plates)} plates, minimum gap {closest:.2f} mm', flush=True)
    return plates


def share_verified_roof_plate(plates, source, checked):
    roof = 'atrium-roof-frame'
    mast = 'mast-section-upper-01'
    needed = {roof, mast}
    if 'section' in json.loads(source.read('placement.json')):
        raise ValueError('The verified shared canopy plate only applies to the full atrium roof.')
    def files(archive):
        return {row['id']: row['file'] for row in DictReader(StringIO(archive.read('parts.csv').decode()))}
    originals, proven = files(source), files(checked)
    tested = {row['part_id']: row for row in DictReader(StringIO(checked.read('plates.csv').decode()))}
    if not (needed <= originals.keys() and needed <= proven.keys() and needed <= tested.keys()):
        raise ValueError('The shared test archive needs the original roof and upper mast STL and plate rows.')
    if tested[roof]['plate'] != tested[mast]['plate']:
        raise ValueError('The verified canopy and mast must share the tested plate.')
    for name in needed:
        first = np.frombuffer(source.read(originals[name]), dtype=STL_RECORD, offset=84)
        second = np.frombuffer(checked.read(proven[name]), dtype=STL_RECORD, offset=84)
        # The slicer calculates facets from the three ordered vertices, even
        # when the binary STL's advisory normal field changes on re-export.
        if not np.array_equal(first['vertices'], second['vertices']) or not np.array_equal(first['flags'], second['flags']):
            raise ValueError(f'The tested {name} mesh differs from the generated kit.')
    shared = {}
    for plate in plates:
        if len(plate.parts) != 1:
            continue
        part = plate.parts[0][0]
        name = part.row['part_id']
        if name not in needed:
            continue
        row = tested[name]
        angle = int(row['rotation_degrees'])
        face = next(orientation for orientation in part.headings if orientation.angle == angle)
        x, y = float(row['x_min_mm']), float(row['y_min_mm'])
        shared[name] = plate, (part, face, x, y)
    if shared.keys() != needed:
        raise ValueError('Expected dedicated canopy and mast plates before merging the verified pair.')
    roof_plate, roof_item = shared[roof]
    mast_plate, mast_item = shared[mast]
    if roof_plate.material != mast_plate.material:
        raise ValueError('Canopy and mast must use the same filament.')
    roof_plate.parts[:] = [roof_item, mast_item]
    roof_plate.families.update(mast_plate.families)
    return [plate for plate in plates if plate is not mast_plate]


def plate_rows(plates):
    for index, plate in enumerate(plates, 1):
        families = ' + '.join(plate.families)
        for part, face, x, y in plate.parts:
            row = part.row.copy()
            folder = row['file'].rsplit('/', 1)[0]
            suffix = plate.material.lower().replace(' ', '-')
            row.update(plate=index, file=f'{folder}/plate-{index:03d}-{suffix}.stl',
                       x_min_mm=f'{x:.3f}', y_min_mm=f'{y:.3f}', x_max_mm=f'{x+face.width:.3f}',
                       y_max_mm=f'{y+face.depth:.3f}', rotation_degrees=face.angle, assembly_group=families,
                       part_assembly_group=part.family, placement_note='Keep original X1C bed position')
            yield row


def plate_csv(rows):
    data = StringIO()
    writer = DictWriter(data, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    return data.getvalue()


def transform_stl(data, x, y, angle):
    records = np.frombuffer(data, dtype=STL_RECORD, offset=84).copy()
    normals, vertices = records['normal'], records['vertices']
    if angle % 90 == 0:
        signs = ((1, 1), (-1, 1), (-1, -1), (1, -1))[int(angle // 90) % 4]
        axes = [1, 0] if angle % 180 else [0, 1]
        normals[:, :2] = normals[:, axes] * signs
        xy = vertices[:, :, axes].astype(np.float64) * signs
    else:
        theta = radians(angle)
        rotation = np.array([[cos(theta), sin(theta)], [-sin(theta), cos(theta)]])
        normals[:, :2] = normals[:, :2] @ rotation
        xy = vertices[:, :, :2].astype(np.float64) @ rotation
    vertices[:, :, :2] = xy - xy.min(axis=(0, 1)) + [x, y]
    return records


def write_archive(source, output, csv, rows, count, gap):
    with TemporaryDirectory(dir=output.parent) as temporary:
        scratch = Path(temporary) / output.name
        parts = {row['id']: row['file'] for row in DictReader(StringIO(source.read('parts.csv').decode()))}
        grouped = defaultdict(list)
        for row in rows:
            grouped[row['file']].append(row)
        with ZipFile(scratch, 'w', ZIP_DEFLATED, compresslevel=5) as target:
            for name in source.namelist():
                if not name.startswith('plates/') and name not in ('plates.csv', 'README.txt'):
                    target.writestr(name, source.read(name))
            for name, group in grouped.items():
                records = [
                    transform_stl(source.read(parts[row['part_id']]), float(row['x_min_mm']),
                                  float(row['y_min_mm']), row['rotation_degrees'])
                    for row in group
                ]
                header = b'Poly Nation | millimetres | verified X1 Carbon plate'.ljust(80, b'\0')
                target.writestr(name, header + encode_count('<I', sum(len(item) for item in records))
                                + b''.join(item.tobytes() for item in records))
            target.writestr('plates.csv', csv)
            readme = source.read('README.txt').decode()
            readme = re.sub(r'^plates/\s+\d+ pre-arranged', f'plates/          {count} pre-arranged', readme, flags=re.M)
            readme = readme.replace('at least 9 mm between parts', f'at least {gap:g} mm between reserved brims')
            target.writestr('README.txt', readme)
        with ZipFile(scratch) as result:
            if bad := result.testzip():
                raise ValueError(f'Could not write intact ZIP member {bad}.')
        scratch.replace(output)


def main():
    cli = ArgumentParser(description=__doc__)
    cli.add_argument('kit', type=Path)
    cli.add_argument('output', type=Path)
    cli.add_argument('--archive', type=Path, help='also write the kit ZIP with matching arranged STLs')
    cli.add_argument('--layout-csv', type=Path, help='validate and reuse this explicit plate placement schedule')
    cli.add_argument('--pitch', type=float, default=2)
    cli.add_argument('--gap', type=float, default=9)
    cli.add_argument('--try-all-orders', action='store_true')
    cli.add_argument('--fine-pass', action='store_true', help='also test a grid no coarser than 1.5 mm')
    cli.add_argument('--allow-over-limit', action='store_true', help='allow more than 36 plates for STL kits or split projects')
    cli.add_argument('--verified-roof-mast', type=Path, help='exact previously sliced full canopy and upper mast two-part kit')
    args = cli.parse_args()
    if args.pitch <= 0 or args.gap < 0:
        cli.error('Use a positive raster pitch and a nonnegative gap.')
    paths = [args.kit.resolve(), args.output.resolve()]
    if args.archive:
        paths.append(args.archive.resolve())
    if args.layout_csv:
        paths.append(args.layout_csv.resolve())
    if len(set(paths)) != len(paths):
        cli.error('Use distinct paths for the input kit, output CSV, and optional output ZIP.')
    pitches = [args.pitch, 1.5] if args.fine_pass and args.pitch > 1.5 else [args.pitch]
    orders = ('weighted', 'area', 'span') if args.try_all_orders else ('weighted',)
    with ZipFile(args.kit) as source:
        best = None
        if args.layout_csv:
            if args.verified_roof_mast:
                cli.error('Place the roof and mast directly in the explicit layout.')
            best = import_layout(source, args.layout_csv, args.pitch, args.gap)
        else:
            for pitch in pitches:
                parts = list(load_parts(source, pitch, args.gap))
                for order in orders:
                    plates = pack(parts, pitch, order)
                    closest = verify(plates, parts, args.gap)
                    print(f'{pitch:g} mm, {order}:', len(plates), dict(Counter(p.material for p in plates)),
                          f'minimum gap {closest:.2f} mm', flush=True)
                    if best is None or len(plates) < len(best):
                        best = plates
        if args.verified_roof_mast:
            with ZipFile(args.verified_roof_mast) as checked:
                best = share_verified_roof_plate(best, source, checked)
            closest = verify(best, parts, args.gap)
            print(f'Verified full canopy and mast share one plate, {len(best)} total; minimum gap {closest:.2f} mm', flush=True)
        if len(best) > MAX_PLATES and not args.allow_over_limit:
            raise SystemExit(f'{len(best)} plates exceed the Bambu Studio limit of {MAX_PLATES}.')
        rows = list(plate_rows(best))
        csv = plate_csv(rows)
        if args.archive:
            write_archive(source, args.archive, csv, rows, len(best), args.gap)
        args.output.write_text(csv, encoding='utf-8')


if __name__ == '__main__':
    main()
