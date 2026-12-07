"""Reduce the archived Calgary outlines and surveyed grades to Studio massing."""

import argparse
from collections import Counter
import json
from math import cos, dist, pi, radians
from pathlib import Path

from shapely.geometry import Polygon, shape
from shapely.strtree import STRtree


ARCHIVE = 'https://github.com/edwinzhng/slop-calgary/tree/4831e7f026f50a91b341e924b86c81c604e20c42/data'
CENTRE = (-114.103, 51.049)
METRES_PER_DEGREE = 6378137 * pi / 180
LONGITUDE_SCALE = METRES_PER_DEGREE * cos(radians(CENTRE[1]))


def local(lon, lat):
    return (CENTRE[0] - lon) * LONGITUDE_SCALE, (lat - CENTRE[1]) * METRES_PER_DEGREE


def rings(shape, tolerance):
    if not shape.is_valid:
        shape = shape.buffer(0)
    parts = (shape,) if isinstance(shape, Polygon) else shape.geoms
    for part in parts:
        if not isinstance(part, Polygon) or part.area < 5:
            continue
        reduced = part.simplify(tolerance, preserve_topology=True)
        outline = [[round(x, 1), round(z, 1)] for x, z in list(reduced.exterior.coords)[:-1]]
        if len(set(map(tuple, outline))) >= 3 and Polygon(outline).is_valid:
            yield outline


def master_plan_buildings(pdf, result):
    """Fill holes in the archive with outlines from the registered studio drawing."""
    import fitz

    # Match the three control points in src/site-plan.js.
    page = [(321.0699, 406.2604), (319.6578, 437.7654), (770.7353, 382.987)]
    survey = [local(-114.10994351062043, 51.04657408143171),
              local(-114.11000040885965, 51.0460840124423),
              local(-114.09870863269303, 51.046849659262335)]
    px, py = (sum(axis) / 3 for axis in zip(*page))
    sx, sz = (sum(axis) / 3 for axis in zip(*survey))
    centered = [(x-px, y-py, u-sx, v-sz) for (x, y), (u, v) in zip(page, survey)]
    den = sum(x*x + y*y for x, y, _, _ in centered)
    a = sum(x*u + y*v for x, y, u, v in centered) / den
    b = sum(x*v - y*u for x, y, u, v in centered) / den

    existing = [Polygon(outline) for _, _, outline in result]
    index = STRtree(existing)
    out = []
    with fitz.open(pdf) as source:
        for drawing in source[0].get_drawings():
            if drawing['layer'] != 'CONTEXT BUILDINGS' or drawing['fill'] is None:
                continue
            shell = []
            for command, start, *points in drawing['items']:
                if command not in {'l', 'c'} or shell and dist(start, shell[-1]) > .02:
                    break
                if not shell:
                    shell.append(start)
                shell.append(points[-1])
            else:
                if len(shell) < 4 or dist(shell[0], shell[-1]) > .08:
                    continue
                # The archival boundary grounds the western infill. Leave the
                # whole West Village design rectangle to the site model.
                if max(p.x for p in shell) >= 373 or not all(
                    p.x < 93 or p.y < 222 or p.y > 569 for p in shell
                ):
                    continue
                polygon = Polygon([(sx + a*(p.x-px) - b*(p.y-py), sz + b*(p.x-px) + a*(p.y-py)) for p in shell])
                for outline in rings(polygon, .3):
                    candidate = Polygon(outline)
                    if candidate.area < 15 or not candidate.is_valid:
                        continue
                    padded = candidate.buffer(2.0)
                    if any(padded.intersection(existing[i]).area > min(candidate.area, existing[i].area) * .19
                           for i in index.query(padded)):
                        continue
                    # The plan gives footprints only. Use quiet, low residential massing.
                    height = 5.4 if candidate.area < 130 else 6.6 if candidate.area < 440 else 8.7
                    out.append([height, None, outline])
    return out


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('map', type=Path, help='calgary.json from the pinned archive')
    args.add_argument('survey', type=Path, help='calgary-meshes.json from the pinned archive')
    args.add_argument('previous', type=Path, help='original Studio city dataset for the western survey remnants')
    args.add_argument('output', type=Path)
    args.add_argument('--west-survey', type=Path, help='City 3D Buildings GeoJSON or cached FeatureCollection')
    args.add_argument('--master-plan', type=Path, help='The original registered Master Plan 1-5000.pdf')
    files = args.parse_args()

    archive = json.loads(files.map.read_text())
    surveyed = {b['id']: b for b in json.loads(files.survey.read_text())['buildings']}
    previous = json.loads(files.previous.read_text())
    origin = archive['meta']['origin']
    degree = 6371008.8 * pi / 180
    longitude = degree * cos(radians(origin['lat']))
    study = local(-114.110, 51.0468)

    def project(east, south):
        return local(origin['lon'] + east / longitude, origin['lat'] - south / degree)

    result = []
    height_sources = Counter()
    for building in archive['buildings']:
        height = building['height']
        if height < 1.6 or building['kind'] in {'roof', 'no', 'construction'}:
            continue
        ring = building['ring']
        polygon = Polygon([project(*point) for point in ring])
        centre = tuple(polygon.centroid.coords[0])
        distance = dist(centre, study)
        area = polygon.area
        if distance <= 1900 and area >= 9:
            tolerance = 0.35
        elif distance <= 3200 and (area >= 32 or height >= 8):
            tolerance = 0.75
        elif distance <= 4400 and (area >= 95 or height >= 14):
            tolerance = 1.25
        elif distance <= 5600 and height >= 17 and area >= 35:
            tolerance = 1.6
        else:
            continue
        record = surveyed.get(building['id'])
        grade = round(record['ground'], 2) if record and 990 <= record['ground'] <= 1250 else None
        source = building['source']
        for outline in rings(polygon, tolerance):
            result.append([round(height, 2), grade, outline])
            height_sources[source] += 1

    # Keep the earlier surveyed structures beyond the western end of the newer
    # archive, clear of any footprint that could already appear in that archive.
    western_edge = archive['meta']['bbox']['west']
    for height, grade, ring in previous['buildings']:
        if max(lon for lon, _ in ring) < western_edge - 0.0001:
            polygon = Polygon([local(lon, lat) for lon, lat in ring])
            for outline in rings(polygon, 0.6):
                result.append([height, grade, outline])
                height_sources['earlier City survey sample'] += 1

    west_count = 0
    if files.west_survey:
        data = json.loads(files.west_survey.read_text())
        existing = [Polygon(outline) for _, _, outline in result]
        index = STRtree(existing)
        for feature in data.get('payload', data)['features']:
            fields = feature['properties']
            if not feature.get('geometry') or fields.get('stage') != 'CONSTRUCTED':
                continue
            geometry = shape(feature['geometry'])
            if geometry.is_empty or geometry.centroid.x >= western_edge - .0001:
                continue
            if not (-114.224 <= geometry.centroid.x <= western_edge and 51.005 <= geometry.centroid.y <= 51.11):
                continue
            height = float(fields.get('height_m') or 0)
            ground = float(fields.get('grd_elev_min_z') or 0)
            if height < 1.6:
                continue
            for part in geometry.geoms if geometry.geom_type == 'MultiPolygon' else [geometry]:
                if not isinstance(part, Polygon):
                    continue
                polygon = Polygon([local(lon, lat) for lon, lat, *_ in part.exterior.coords])
                for outline in rings(polygon, .55 if dist(polygon.centroid.coords[0], study) < 2600 else .88):
                    candidate = Polygon(outline)
                    if any(candidate.intersection(existing[n]).area > candidate.area*.20 for n in index.query(candidate)):
                        continue
                    result.append([round(height, 2), round(ground, 2) if 990 <= ground <= 1350 else None, outline])
                    west_count += 1
        height_sources['supplemental City 3D Buildings survey'] = west_count

    plan_buildings = master_plan_buildings(files.master_plan, result) if files.master_plan else []
    if plan_buildings:
        result.extend(plan_buildings)
        height_sources['registered master plan footprint with estimated height'] = len(plan_buildings)

    rivers = [outline for water in archive['waters'] if water['kind'] == 'river'
              for outline in rings(Polygon([project(*point) for point in water['ring']]), 1.2)]
    metadata = {
        'version': 2,
        'archive': ARCHIVE,
        'archiveDate': archive['meta']['generatedAt'],
        'cityLicence': archive['meta']['licenses']['city'],
        'osmLicence': archive['meta']['licenses']['osm'],
        'attribution': archive['meta']['attribution'],
        'sources': archive['meta']['sources'],
        'fields': ['height in metres', 'surveyed ground elevation in metres or null', 'outer ring in Studio metres'],
        'origin': CENTRE,
        'axis': ['west', 'north'],
        'heightSources': dict(height_sources),
        'rivers': rivers,
        'westSurvey': 'City of Calgary 3D Buildings, cchr-krqg' if west_count else None,
        'westPlan': 'Master Plan 1-5000.pdf, CONTEXT BUILDINGS layer, with estimated heights' if plan_buildings else None,
    }
    result.sort(key=lambda building: building[2][0])
    with files.output.open('w', encoding='utf-8') as stream:
        stream.write(json.dumps(metadata, indent=2, ensure_ascii=False)[:-2] + ',\n  "buildings": [\n')
        stream.write(',\n'.join('    ' + json.dumps(building, separators=(',', ':')) for building in result))
        stream.write('\n  ]\n}\n')
    print(len(result), 'building outlines and', len(rivers), 'river outlines')


if __name__ == '__main__':
    main()
