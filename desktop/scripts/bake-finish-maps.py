"""Bake deterministic surface grain, relief and roughness for the Godot renderer."""

from pathlib import Path

import numpy as np
from PIL import Image


SIZE = 256
COLUMNS = 7
X, Y = np.meshgrid(np.arange(SIZE) / SIZE, np.arange(SIZE) / SIZE)
TAU = 2 * np.pi
ATLAS = Path(__file__).resolve().parents[1] / 'viewer' / 'finish-maps.png'


def tile(profile, seed):
    rng = np.random.default_rng(seed)

    def noise(columns, rows=None):
        rows = columns if rows is None else rows
        table = rng.uniform(-1, 1, (rows, columns))
        u, v = X * columns, Y * rows
        i, j = u.astype(int), v.astype(int)
        s, t = u - i, v - j
        s, t = s*s*(3-2*s), t*t*(3-2*t)
        right, top = (i+1) % columns, (j+1) % rows
        return ((1-s)*table[j, i] + s*table[j, right])*(1-t) + ((1-s)*table[top, i] + s*table[top, right])*t

    cloud = noise(4)*0.55 + noise(11)*0.30 + noise(23)*0.15
    micro = noise(84)*0.62 + rng.uniform(-1, 1, (SIZE, SIZE))*0.38
    tone, bump, rough = 0.28*cloud + 0.15*micro, 0.35*micro + 0.23*cloud, 0.34*cloud
    if profile in ('neutral', 'glass', 'lamp'):
        tone = bump = rough = X * 0
    elif profile in ('grass', 'foliage'):
        blades = noise(125, 63)*0.6 + noise(61, 123)*0.4
        clumps = noise(17)*0.67 + noise(36)*0.33
        tone, bump, rough = 0.56*cloud + 0.42*clumps + 0.34*blades, 0.64*blades + 0.34*clumps, clumps*0.27
    elif profile in ('paving', 'stucco', 'cork', 'roof'):
        aggregate = noise(66)*0.63 + rng.uniform(-1,1,(SIZE,SIZE))*0.37
        pits = np.minimum(0, aggregate + (0.30 if profile == 'cork' else 0.51))*2
        tone, bump, rough = 0.51*cloud + 0.24*aggregate + 0.36*pits, 0.58*aggregate + 0.49*pits, 0.37*cloud + 0.32*aggregate
    elif profile in ('concrete', 'masonry'):
        streaks = noise(40,4)*0.56 + noise(67,10)*0.26
        chips = np.minimum(0, micro + 0.44)*1.7
        tone, bump, rough = 0.49*cloud + 0.23*streaks + 0.21*chips, 0.17*cloud + 0.52*chips + 0.25*micro, cloud*0.42
    elif profile == 'cast_concrete':
        pores = np.minimum(0, noise(71)+.37)*2
        form = noise(7,61)
        tone, bump, rough = .21*cloud+.16*form+.27*pores, .47*pores+.13*form, .16*micro-.38*pores
    elif profile == 'rammed_earth':
        bands = noise(5,32)
        grit = noise(53,56)
        seam = (.5+.5*np.cos(TAU*(Y*9+.10*noise(7,3))))**14
        tone, bump, rough = .52*bands+.17*grit-.24*seam, .48*grit-.32*seam, .43*grit+.26*bands
    elif profile in ('dlt', 'deck_wood'):
        plank = X*12
        seam = np.minimum(plank%1,1-plank%1)
        groove = np.maximum(0,1-seam*(17 if profile == 'dlt' else 9))
        fibers = np.sin(TAU*(X*47+.40*noise(8,4)))
        grain = noise(45,3)*.76+noise(25,6)*.30
        strip = rng.uniform(-.4,.4,12)[plank.astype(int)]
        tone, bump, rough = .34*grain+strip+.054*fibers-.39*groove, .11*grain+.027*fibers-.24*groove, .32*grain+.17*groove
    elif profile == 'brick':
        course = (Y*8).astype(int)
        x = (X*4+(course%2)*.5)%1
        y = Y*8-course
        edge = np.minimum(np.minimum(x,1-x),np.minimum(y,1-y))
        mortar = np.maximum(0,1-edge*18)
        brick_tone = rng.uniform(-.31,.31,(8,4))[course,((X*4+(course%2)*.5)%4).astype(int)]
        tone, bump, rough = brick_tone+.22*cloud-.19*mortar, .35*micro-.40*mortar, .29*micro+.36*mortar
    elif profile == 'glass_block':
        stipple = noise(59,61)
        tone, bump, rough = .15*cloud, .21*stipple, .53*stipple
    elif profile == 'climbing_grit':
        grit = .72*noise(71) + .28*noise(131)
        chips = np.maximum(0,noise(97)-.36)
        tone, bump, rough = .27*grit+.18*chips, .58*grit+.18*chips, .25*grit
    elif profile == 'joinery':
        grain = noise(35,4) + .31*noise(64,8)
        tone, bump, rough = .27*grain+.085*noise(7,5), .10*grain, .17*grain
    elif profile in ('wood', 'weathered_wood'):
        bend = noise(9,4)*2 + noise(3,2)*1.5
        phase = TAU*X*19 + bend + 2*np.sin(TAU*Y)
        rings = 0.64*np.sin(phase) + 0.36*np.sin(phase*2)
        grain = noise(117,18)*0.65 + micro*0.35
        fissure = np.minimum(0, rings+0.63)*1.8
        tone, bump, rough = cloud*0.37 + rings*0.27 + grain*0.21 + fissure*0.44, grain*0.45 + rings*0.19 + fissure*0.59, rings*0.30 + cloud*0.19
        if profile == 'weathered_wood':
            tone, bump, rough = tone*1.28, bump*1.19, rough*1.37
    elif profile in ('painted_steel', 'sheet', 'brushed', 'ribbed', 'enamel'):
        machining = noise(62,5)
        tone, bump, rough = cloud*0.22 + machining*0.31, micro*0.27 + machining*0.39, cloud*0.22 + machining*0.29
        if profile == 'ribbed':
            ribs = np.cos(TAU*X*8)*0.77 + np.cos(TAU*X*16)*0.23
            tone, bump = 0.76*tone + 0.16*ribs, bumps(bump, ribs)
        if profile == 'enamel':
            tone, bump, rough = tone*0.46, bump*0.26, rough*0.37
    elif profile == 'patina':
        scale = noise(26)*0.53 + noise(71)*0.28 + cloud*0.41
        oxidation = np.tanh(scale*2.5)
        tone, bump, rough = oxidation*0.58+micro*0.12, oxidation*0.33+micro*0.31, 0.61*oxidation
    elif profile == 'snow':
        crystals = np.maximum(0, micro-0.49)*1.3
        tone, bump, rough = cloud*0.31+crystals*0.50, cloud*0.45+micro*0.28+crystals*0.23, cloud*0.27+crystals*0.39
    elif profile in ('water', 'ice'):
        phase = TAU*(5*Y+2*X) + 2.8*noise(5)
        ripples = np.sin(phase)*0.53 + np.sin(TAU*(8*X-7*Y)+noise(8))*0.26
        tone, bump, rough = 0.38*cloud + 0.21*ripples, 0.76*ripples + 0.15*micro, 0.40*cloud + 0.11*ripples
    elif profile == 'textile':
        weave = np.sin(TAU*X*54)*np.sin(TAU*Y*57)
        tone, bump, rough = 0.32*cloud + 0.13*weave, 0.59*weave + 0.22*micro, cloud*0.25
    elif profile in ('floor', 'ceramic'):
        streaks = noise(44,5)*0.48 + noise(11,3)*0.39
        tone, bump, rough = 0.43*streaks + 0.22*cloud, 0.22*streaks + 0.20*micro, streaks*0.37
    elif profile == 'soil':
        stones = noise(40)*0.49+noise(70)*0.31+micro*0.20
        tone, bump, rough = cloud*0.49 + stones*0.42, cloud*0.41 + stones*0.48, stones*0.42
    else:  # Photovoltaic face. Cell layout and glass frames belong to the geometry.
        tone, bump, rough = 0.24*cloud+0.16*micro, 0.19*micro, 0.26*cloud
    return np.rint(np.clip(0.5+np.stack([tone, bump, rough],axis=2)*0.5, 0, 1)*255).astype(np.uint8)


def bumps(base, ribs):
    return 0.38*base + 0.79*ribs


def main():
    # Indices match Godot's finish profiles; the first thirteen match the shared GLB surface family.
    profiles = ('neutral','grass','paving','concrete','wood','painted_steel','roof','snow','water','foliage','glass','masonry','sheet',
                'brushed','patina','weathered_wood','stucco','cork','textile','floor','soil','solar','ice','ribbed','enamel','ceramic','lamp','opal',
                *('neutral',)*10,'cast_concrete','rammed_earth','dlt','brick','deck_wood','glass_block',None,'climbing_grit','joinery')
    atlas = Image.new('RGB', (SIZE*COLUMNS, SIZE*((len(profiles)+COLUMNS-1)//COLUMNS)))
    for i, profile in enumerate(profiles):
        if profile is not None:
            atlas.paste(Image.fromarray(tile(profile, 609+i*619)), ((i % COLUMNS)*SIZE, (i//COLUMNS)*SIZE))
    atlas.save(ATLAS, optimize=True)


if __name__ == '__main__':
    main()
