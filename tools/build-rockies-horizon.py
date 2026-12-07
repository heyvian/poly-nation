"""Build a compact western skyline from named, surveyed summit coordinates.

The summit bearings and apparent elevations are projected from the West Village
site datum. Intervening ridges are illustrative interpolations, not DEM data.
"""

import argparse
import json
import math
from pathlib import Path

from PIL import Image


CENTRE = (-114.103, 51.049)
EYE_DATUM = 1055
RADIUS = 6371008.8
SAMPLES = 2048
EDGES = (223, 316)
RANGES = (86000, 112000, 165000)


def sightline(longitude, latitude):
    west, base = map(math.radians, CENTRE)
    lon, lat = map(math.radians, (longitude, latitude))
    delta = lon - west
    bearing = math.degrees(math.atan2(math.sin(delta)*math.cos(lat),
                                     math.cos(base)*math.sin(lat)
                                     - math.sin(base)*math.cos(lat)*math.cos(delta))) % 360
    a = math.sin((lat-base)/2)**2 + math.cos(base)*math.cos(lat)*math.sin(delta/2)**2
    return bearing, 2*RADIUS*math.asin(math.sqrt(a))


def apparent(height, distance):
    # Account for the curvature of the ground over the 60–185 km sightlines.
    return math.atan2(height-EYE_DATUM-distance**2/(2*RADIUS),distance)


def layer(azimuth, peaks, index):
    distance = RANGES[index]
    baseline = apparent((1390, 1560, 1740)[index], distance)
    shoulder = max(0, 1 - abs(azimuth-269.5)/57)
    ceiling = baseline*shoulder-.021*(1-shoulder)
    # The selected summit positions fix the height and azimuth of the
    # visible ridges. Interpolate shoulders between adjacent silhouettes.
    for az, top, travel in peaks:
        span = math.degrees(math.atan2((4800,6200,7800)[index], travel))
        reach = abs(azimuth-az)/span
        if reach < 1:
            contour = max(0.0, 1 - reach**0.85)
            ceiling = max(ceiling,baseline+(top-baseline)*contour)
    texture = (math.sin(math.radians(azimuth*137 + index*63))*.0009
               + math.sin(math.radians(azimuth*97 + index*7))*.00055)
    return ceiling+texture


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("summits", type=Path)
    parser.add_argument("image", type=Path)
    args = parser.parse_args()
    data = json.loads(args.summits.read_text())
    bands = [[], [], []]
    for name, lon, lat, height in data["peaks"]:
        bearing, distance = sightline(lon,lat)
        if not EDGES[0]-4 < bearing < EDGES[1]+4 or not 42000 < distance < 192000:
            continue
        band = 0 if distance < 91000 else 1 if distance < 128000 else 2
        bands[band].append((bearing,apparent(height,distance),distance))
    if not all(bands):
        raise ValueError("The skyline needs summit data in all three distance bands.")
    encoded = []
    for pixel in range(SAMPLES):
        azimuth = (pixel+.5)*360/SAMPLES
        def code(i):
            angle = layer(azimuth,bands[i],i) if EDGES[0] <= azimuth <= EDGES[1] else -.08
            return round(min(255,max(0,(angle+.08)/.15*255)))
        encoded.append(tuple(code(i) for i in range(3)))
    image = Image.new("RGB",(SAMPLES,1))
    image.putdata(encoded)
    image.save(args.image,optimize=True)
    print("Summits used by layer:",*(len(band) for band in bands))


if __name__ == "__main__":
    main()
