"""Prepare the small browser survey and the mapped Bow reach beside West Village."""

import json
from base64 import b64decode, b64encode
from math import hypot
from pathlib import Path
from runpy import run_path
from struct import unpack_from

from shapely import constrained_delaunay_triangles, union_all
from shapely.geometry import Polygon, box


ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / 'assets/site'
METRO = (430, -300)
NEAR = 2200
SKYLINE = 3000


def decode_survey(data, sections):
    start = 0

    def number(column, signed=False):
        first, stop = column
        value = shift = 0
        while first < stop:
            n = data[first]
            first += 1
            value |= (n & 127) << shift
            shift += 7
            if n < 128:
                column[0] = first
                return (value >> 1) ^ -(value & 1) if signed else value
        raise ValueError('Survey record is truncated')

    for section in sections:
        end = start+20
        columns = []
        for length in unpack_from('<5I', data, start):
            columns.append([end,end+length])
            end += length
        counts, heights, grades, origins, edges = columns
        x = z = grade = 0
        step = section['outlineStepMetres']
        for _ in range(section['featureCount']):
            count = number(counts)
            height = number(heights)
            grade += number(grades, True)
            x += number(origins, True)
            z += number(origins, True)
            u, v = x, z
            outline = [(u*step,v*step)]
            for _ in range(count-1):
                u += number(edges, True)
                v += number(edges, True)
                outline.append((u*step,v*step))
            yield height/10, grade/10 if grade else None, outline
        start = end


def clipped_rings(rings, bounds):
    region = box(*bounds)
    pieces = union_all([Polygon(r).buffer(0).intersection(region) for r in rings])
    for polygon in getattr(pieces, 'geoms', (pieces,)):
        if not isinstance(polygon, Polygon) or polygon.area<3:
            continue
        reduced = polygon.simplify(.85,preserve_topology=True)
        triangles = constrained_delaunay_triangles(reduced).geoms if reduced.interiors else (reduced,)
        for part in triangles:
            yield [[round(x,1),round(z,1)] for x,z in part.exterior.coords[:-1]]


def compact_canopy():
    stock = json.loads((SITE/'calgary-canopy.json').read_text())
    raw = b64decode(stock['cover'])
    x,z = stock['origin']
    cols = stock['columns']
    stride = stock['step']
    cells = {}
    for i, sample in enumerate(raw):
        if not sample>>4:
            continue
        a,b = i%cols,i//cols
        center = x+(a+.5)*stride, z+(b+.5)*stride
        if hypot(center[0]-METRO[0],center[1]-METRO[1])>NEAR+100:
            continue
        key = a//2,b//2
        # Retain the densest measured crown in each larger cell.
        u = (sample&3)//2+2*(a%2)
        v = ((sample>>2)&3)//2+2*(b%2)
        value = (sample&240)|(v<<2)|u
        if value>>4 > cells.get(key,0)>>4:
            cells[key] = value
    left, bottom = (min(k[i] for k in cells) for i in range(2))
    right, top = (max(k[i] for k in cells) for i in range(2))
    width = right-left+1
    samples = bytearray(width*(top-bottom+1))
    for (a,b), value in cells.items():
        samples[(b-bottom)*width+a-left] = value
    stock.update(origin=[x+2*stride*left,z+2*stride*bottom],columns=width,step=2*stride,
                 cover=b64encode(samples).decode())
    (SITE/'calgary-web-canopy.json').write_text(json.dumps(stock,separators=(',',':'))+'\n')
    print(f'{len(cells):,} browser canopy cells')


def main():
    manifest = json.loads((SITE/'calgary-massing.json').read_text())
    source = manifest['buildingArchive']
    buildings = []
    for height, grade, outline in decode_survey((SITE/source['file']).read_bytes(),source['sections']):
        distance = hypot(outline[0][0]-METRO[0],outline[0][1]-METRO[1])
        if distance > NEAR and (height<38 or distance>SKYLINE):
            continue
        polygon = Polygon(outline)
        if not polygon.is_valid or (distance>1400 and polygon.area<40 and height<8):
            continue
        simple = polygon.simplify(.65 if distance<1450 else 1.25,preserve_topology=True)
        points = [(round(x*2),round(z*2)) for x,z in simple.exterior.coords[:-1]]
        points = [p for i,p in enumerate(points) if p!=points[i-1]]
        if len(points)>=3 and Polygon(points).is_valid:
            buildings.append((height,grade,points))
    buildings.sort(key=lambda item:(item[2][0][1]//320,item[2][0][0],item[2][0][1]))
    writer = run_path(str(ROOT/'tools/extend-calgary-context.py'))['write_survey']
    filename = 'calgary-web-buildings.bin'
    with (SITE/filename).open('wb') as stream:
        section = writer(stream,buildings,.5)
    web = {k:manifest[k] for k in ('version','origin','axis','attribution','sources')}
    web.update(compact=True,buildingArchive={'file':filename,'sections':[section]},
               rivers=list(clipped_rings(manifest['rivers'],(-2650,-2750,3300,2300))),
               canopyFile='calgary-web-canopy.json')
    (SITE/'calgary-web.json').write_text(json.dumps(web,separators=(',',':'))+'\n')
    near = list(clipped_rings(manifest['rivers'],(-2600,-2550,2650,2550)))
    (SITE/'calgary-bow-near.js').write_text(
        '// Bow River near West Village. City of Calgary and OpenStreetMap.\n'
        'const CALGARY_BOW_NEAR = '+json.dumps(near,separators=(',',':'))+';\n')
    print(f'{len(buildings):,} browser context buildings')
    compact_canopy()


if __name__ == '__main__':
    main()
