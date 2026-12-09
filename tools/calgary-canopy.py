"""Sample Calgary's 2024 canopy west of and through downtown."""

import argparse
from base64 import b64encode
import json
from math import cos, pi, radians
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from shapely import transform
from shapely.geometry import Point, Polygon, box, shape
from shapely.strtree import STRtree


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('canopy', type=Path, nargs='+')
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    longitude, latitude = manifest['origin']
    scale = 6378137 * pi / 180
    longitude_scale = scale * cos(radians(latitude))
    # Keep the western survey grid and stop at the eastern edge of downtown.
    x0, z0, columns, rows, step = -3612, -2550, 517, 338, 18
    extent = box(x0,z0,x0+columns*step,z0+rows*step)
    image = Image.new('1', (columns*step, rows*step))
    painter = ImageDraw.Draw(image)
    project = lambda x,z: ((longitude-x)*longitude_scale, (z-latitude)*scale)

    def draw(geometry):
        if geometry.is_empty:
            return
        if isinstance(geometry, Polygon):
            def points(ring):
                return [(round(x-x0),round(z-z0)) for x,z in ring.coords]
            painter.polygon(points(geometry.exterior), fill=1)
            for hole in geometry.interiors:
                painter.polygon(points(hole), fill=0)
        elif hasattr(geometry, 'geoms'):
            for part in geometry.geoms:
                draw(part)

    for page in sorted(args.canopy):
        for record in json.loads(page.read_text()):
            geometry = transform(shape(record['multipolygon']), project, interleaved=False)
            draw((geometry if geometry.is_valid else geometry.buffer(0)).intersection(extent))

    river = STRtree([Polygon(ring).buffer(0) for ring in manifest['rivers']])
    bitmap = np.asarray(image)
    cover = bitmap.reshape(rows,step,columns,step).sum(axis=(1,3))
    samples = bytearray(rows*columns)
    for row,column in np.argwhere(cover >= 25):
        oz, ox = row*step, column*step
        yy, xx = np.where(bitmap[oz:oz+step,ox:ox+step])
        nearest = np.argmin((xx-xx.mean())**2+(yy-yy.mean())**2)
        x,z = int(x0+ox+xx[nearest]),int(z0+oz+yy[nearest])
        if not river.query(Point(x,z), predicate='dwithin', distance=4).size:
            u, v = 4*xx[nearest]//step, 4*yy[nearest]//step
            density = min(15,round(cover[row,column]/20))
            samples[row*columns+column] = (density<<4) | (v<<2) | u
    args.output.write_text(json.dumps({
        'source':'https://data.calgary.ca/d/536h-ahuc', 'year':2024, 'step':step,
        'origin':[x0,z0], 'columns':columns, 'cover':b64encode(samples).decode('ascii'),
    }, separators=(',',':'))+'\n')
    print(f'{sum(value>0 for value in samples):,} canopy samples')


if __name__ == '__main__':
    main()
