"""Add City 3D Buildings records and Bow River polygons to Studio's city archive."""

import argparse
from collections import Counter
import json
from math import cos, hypot, pi, radians
from pathlib import Path
from struct import pack

from shapely import constrained_delaunay_triangles, transform
from shapely.geometry import Polygon, box, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree


METRES_PER_DEGREE = 6378137 * pi / 180
OUTLINE_STEP = .5
WEST_SURVEY = 'https://data.calgary.ca/d/cchr-krqg'
HYDROLOGY = 'https://data.calgary.ca/d/47bt-eefd'


def projection(origin):
    lon, lat = origin
    longitude_scale = METRES_PER_DEGREE * cos(radians(lat))
    return lambda x, y: ((lon - x) * longitude_scale, (y - lat) * METRES_PER_DEGREE)


def polygons(geometry):
    if isinstance(geometry, Polygon):
        yield geometry
    elif hasattr(geometry, 'geoms'):
        for part in geometry.geoms:
            yield from polygons(part)


def rounded_outline(polygon, tolerance):
    simplified = polygon.simplify(tolerance, preserve_topology=True)
    points = [(round(x / OUTLINE_STEP), round(z / OUTLINE_STEP)) for x, z in simplified.exterior.coords[:-1]]
    outline = [point for i, point in enumerate(points) if point != points[i-1]]
    if len(outline) >= 3 and Polygon(outline).is_valid:
        return outline
    return None


def survey_buildings(pages, project, archive):
    existing = [Polygon(outline) for _, _, outline in archive]
    index = STRtree(existing)
    study_x, study_z = project(-114.110, 51.0468)
    added = []
    used = set()
    for path in sorted(pages):
        for feature in json.loads(path.read_text()):
            if not feature.get('polygon') or not feature.get('rooftop_elev_z') or not feature.get('grd_elev_min_z'):
                continue
            lower = float(feature['grd_elev_min_z'])
            upper = float(feature.get('grd_elev_max_z') or lower)
            grade = (lower + upper) / 2
            height = float(feature['rooftop_elev_z']) - grade
            if not (1.65 <= height < 220 and 970 <= grade <= 1400):
                continue
            survey = transform(shape(feature['polygon']),project,interleaved=False)
            for polygon in polygons(survey if survey.is_valid else survey.buffer(0)):
                x, z = polygon.centroid.coords[0]
                distance = hypot(x-study_x, z-study_z)
                # Keep the houses along the old seam. Small ancillary roofs
                # can fall away at greater distances without thinning whole blocks.
                area_floor = 12 if distance < 2100 else 42 if distance < 4500 else 76
                if polygon.area < area_floor and height < 8:
                    continue
                if any(polygon.intersection(existing[i]).area > polygon.area*.39
                       for i in index.query(polygon)):
                    continue
                outline = rounded_outline(polygon, .38 if distance < 2700 else .85)
                if not outline:
                    continue
                fingerprint = tuple(sorted(outline))
                if fingerprint in used:
                    continue
                used.add(fingerprint)
                added.append((x,z,height,grade,outline))
    return sorted(added,key=lambda entry: (int(entry[1]//160),entry[0],entry[1]))


def river_outlines(hydrology, project):
    extent = box(0,-4400,9250,7500)
    shapes = []
    for feature in hydrology['features']:
        geometry = transform(shape(feature['geometry']),project,interleaved=False)
        shapes.append((geometry if geometry.is_valid else geometry.buffer(0)).intersection(extent))
    union = unary_union(shapes).simplify(1.3,preserve_topology=True)
    result = []
    for polygon in polygons(union):
        if polygon.area < 15:
            continue
        # The renderer accepts solid rings. Tessellate pieces with islands so
        # tree cover and land can still show through.
        parts = constrained_delaunay_triangles(polygon).geoms if polygon.interiors else (polygon,)
        for part in parts:
            result.append([[round(x,1),round(z,1)] for x,z in part.exterior.coords[:-1]])
    return result


def unsigned(stream, value):
    while value >= 128:
        stream.append((value & 127) | 128)
        value >>= 7
    stream.append(value)


def delta(stream, value):
    unsigned(stream,2*value if value >= 0 else -2*value-1)


def write_survey(stream, records, step):
    # Separate scalar fields and outline offsets so the packaged ZIP can
    # compress nearby roofs efficiently. Each polygon still has its full ring.
    counts, heights, grades, origins, edges = columns = [bytearray() for _ in range(5)]
    previous_x = previous_z = previous_grade = 0
    for height, grade, outline in records:
        unsigned(counts,len(outline))
        unsigned(heights,round(height*10))
        elevation = round(grade*10) if grade is not None else 0
        delta(grades,elevation-previous_grade)
        previous_grade = elevation
        x, z = outline[0]
        delta(origins,x-previous_x)
        delta(origins,z-previous_z)
        previous_x, previous_z = x,z
        for u, v in outline[1:]:
            delta(edges,u-x)
            delta(edges,v-z)
            x,z = u,v
    lengths = [len(column) for column in columns]
    stream.write(pack('<5I',*lengths))
    for column in columns:
        stream.write(column)
    return {'featureCount':len(records),'outlineStepMetres':step}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive',type=Path,help='Existing Calgary massing JSON')
    parser.add_argument('survey',type=Path,nargs='+',help='City 3D Buildings JSON pages')
    parser.add_argument('--hydrology',type=Path,required=True,help='Bow River GeoJSON from City Hydrology')
    parser.add_argument('--output',type=Path,required=True)
    args = parser.parse_args()
    data = json.loads(args.archive.read_text())
    project = projection(data['origin'])
    buildings = survey_buildings(args.survey,project,data['buildings'])
    water = river_outlines(json.loads(args.hydrology.read_text()),project)
    if not buildings or not water:
        raise ValueError('Both the western building survey and the Bow River outlines must be present.')
    legacy = [(height,grade,[(round(x*10),round(z*10)) for x,z in outline])
              for height,grade,outline in data.pop('buildings')]
    legacy.sort(key=lambda item: (item[2][0][1]//1600,item[2][0][0],item[2][0][1]))
    survey = args.output.with_name('calgary-building-surveys.bin')
    with survey.open('wb') as stream:
        sections = [
            write_survey(stream,legacy,.1),
            write_survey(stream,[(height,grade,outline) for _,_,height,grade,outline in buildings],OUTLINE_STEP)
        ]
    data['version'] = 3
    data['buildingArchive'] = {'file':survey.name,'sections':sections}
    data['westernContext'] = {
        'source': WEST_SURVEY,
        'waterSource': HYDROLOGY,
        'featureCount': len(buildings),
        'query': 'Constructed structures in 50.989–51.113° N and 114.230–114.100° W',
    }
    # Clip the old eastern river archive at the study's terrain centre. The
    # municipal polygons continue the Bow beyond it through the western sites.
    east = box(-15000,-15000,0,15000)
    original = []
    for outline in data['rivers']:
        for part in polygons(Polygon(outline).intersection(east)):
            original.append([[round(x,1),round(z,1)] for x,z in part.exterior.coords[:-1]])
    with args.output.open('w',encoding='utf-8') as stream:
        data.pop('rivers')
        stream.write(json.dumps(data,indent=2,ensure_ascii=False)[:-2] + ',\n  "rivers": [\n')
        stream.write(',\n'.join('    '+json.dumps(record,separators=(',',':')) for record in original+water))
        stream.write('\n  ]\n}\n')
    bands = Counter((int(x//1000),int(z//1000)) for x,z,_,_,_ in buildings)
    print(f'{len(buildings):,} building outlines in {len(bands)} western square kilometres, {len(water):,} river patches')


if __name__ == '__main__':
    main()
