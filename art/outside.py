"""What goes by behind the window of the train: strips of country that run in a circle, painted once and moved by the game.

blender -b -P art/outside.py -- [far,mid,near,ground,sky] [--samples 96]
Writes train-<layer>.npy into $GUANDAN_RENDERS, linear light with alpha; art/train.py puts them into the place.
Here one unit is a metre.
"""
import argparse
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np
from mathutils import Vector

import kit
from kit import OUT, material

# name: width of the circle and height in metres, pixels, how far away it goes by
STRIPS = {"far": (1800, 72, 4096, 950), "mid": (620, 30, 4096, 270), "near": (260, 15, 4096, 95)}
SUN = dict(azimuth=58, elevation=38, strength=5.0, color=(1.0, 0.90, 0.74), angle=0.6)


# ---------------------------------------------------------------- what stands there

def leaves_of(name, color, warm=0.0):
    def build(n):
        r = n.random()
        c = n.mix(r, tuple(k * 0.62 for k in color), tuple(min(1, k * 1.5) for k in color))
        return dict(color=c, rough=0.6, spec=0.2)
    return kit.through(material(name, build), tuple(min(1, k * q) for k, q in zip(color, (2.3, 2.1, 1.1))), 0.42)


def crown(name, rng, mat, blobs, count, size):
    """Leaves as little cards, in clouds: (centre, radii) each."""
    verts, faces, rand = [], [], []
    for (c, r) in blobs:
        for _ in range(count):
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized() * rng.random() ** 0.28
            p = Vector(c) + Vector((d.x * r[0], d.y * r[1], d.z * r[2]))
            nrm = (d + Vector((rng.gauss(0, .6), rng.gauss(0, .6), rng.gauss(0, .6) + 0.3))).normalized()
            a = nrm.orthogonal().normalized()
            a.rotate(kit.Quaternion(nrm, rng.uniform(0, 6.28)))
            b = nrm.cross(a)
            s = size * rng.uniform(0.6, 1.3)
            k = len(verts)
            verts += [p + a * s, p + b * s * 0.6, p - a * s, p - b * s * 0.6]
            faces.append((k, k + 1, k + 2, k + 3))
            rand += [rng.random()] * 4
    o = kit.mesh(name, verts, faces, mat, smooth=False)
    o.data.attributes.new("rand", "FLOAT", "POINT").data.foreach_set("value", rand)
    return o


def trees(rng):
    bark = material("Bark", color=(0.10, 0.075, 0.055), rough=0.9)
    fresh, deep = leaves_of("Fresh", (0.155, 0.235, 0.045)), leaves_of("Deep", (0.070, 0.135, 0.036))
    out = {}

    def trunk(o, h, r):
        t = kit.tube("Trunk", [(0, 0, -0.2), (0.05, 0, h * 0.5), (0, 0.05, h)], lambda u: r * (1 - 0.7 * u), bark, 3, 7)
        t.parent = o
        return o
    for k in range(3):       # poplars stand in rows along every canal
        h = rng.uniform(13, 17)
        o = crown("Poplar", rng, (fresh, deep, fresh)[k], [((rng.gauss(0, .5), rng.gauss(0, .5), z), (1.3 + 1.2 * math.sin(math.pi * (z / h) ** 0.8), 1.8, 1.5))
                                                          for z in np.linspace(2.6, h, 15)], 340, 0.30)
        out["poplar%d" % k] = trunk(o, h, 0.22)
    for k in range(3):       # camphor trees near the houses
        h, w = rng.uniform(6.5, 9), rng.uniform(3.0, 4.2)
        blobs = [((rng.gauss(0, w * .48), rng.gauss(0, w * .45), h * rng.uniform(.45, .92)), (w * .42, w * .42, w * .33)) for _ in range(18)]
        out["round%d" % k] = trunk(crown("Round", rng, (deep, fresh, deep)[k], blobs, 420, 0.24), h * .7, 0.3)
    for k in range(3):
        blobs = [((rng.gauss(0, 1.5), rng.gauss(0, .5), rng.uniform(.3, 1.3)), (.9, .8, .7)) for _ in range(8)]
        out["bush%d" % k] = crown("Bush", rng, (fresh, deep, fresh)[k], blobs, 260, 0.15)
    for o in out.values():
        o.location.z = -500
    return out


def house(rng, x, y, width, storeys=2, turn=0.0, red=False):
    """White walls, dark tiles, as they stand between the fields north of the river."""
    white = material("Lime", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), .8, 4), .35, .8, 0, .5), (.80, .78, .73), (.60, .58, .53)), rough=.9))
    tiles = material("Tiles", lambda n: dict(color=n.mix(n.math("MULTIPLY", n.wave(n.coord(), 1.1, direction="X"), .7), (.040, .044, .052), (.105, .11, .12)) if not red
                                             else n.mix(n.wave(n.coord(), 1.1, direction="X"), (.24, .07, .04), (.36, .12, .07)), rough=.7))
    dark = material("Panes", color=(.045, .06, .075), rough=.12)
    wood = material("Door", color=(.16, .055, .035), rough=.6)
    g = kit.empty((x, y, 0), (0, 0, turn))
    h, d = 3.1 * storeys, 7.0

    def box(x0, x1, y0, y1, z0, z1, m):
        v = [(a, b, c) for c in (z0, z1) for a, b in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        return kit.mesh("Box", v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, smooth=False, parent=g)
    w = width / 2
    box(-w, w, -d / 2, d / 2, 0, h, white)
    rise, over = 2.3, .55
    for s in (-1, 1):
        v = [(-w - .4, s * (d / 2 + over), h - .25), (w + .4, s * (d / 2 + over), h - .25), (w + .4, 0, h + rise), (-w - .4, 0, h + rise)]
        kit.mesh("Roof", v, [(0, 1, 2, 3)], tiles, smooth=False, parent=g)
    for s in (-w, w):        # the gables
        kit.mesh("Gable", [(s, -d / 2, h), (s, d / 2, h), (s, 0, h + rise - .1)], [(0, 1, 2)], white, smooth=False, parent=g)
    box(-w - .4, w + .4, -.16, .16, h + rise - .05, h + rise + .22, tiles)
    n = max(2, int(width / 3.1))
    for s in range(storeys):
        for i in range(n):
            cx = -w + (i + .5) * width / n
            door = s == 0 and i == n // 2
            box(cx - (.8 if door else .72), cx + (.8 if door else .72), -d / 2 - .06, -d / 2, s * 3.1 + (.05 if door else .95), s * 3.1 + (2.4 if door else 2.45), wood if door else dark)
    if storeys > 1:
        box(-w, w, -d / 2 - .7, -d / 2, 3.0, 3.16, white)
    return g


def pylon(x, y, h=34):
    steel = material("Steel", color=(.34, .36, .38), rough=.5)
    for s in (-1, 1):
        for q in (-1, 1):
            kit.tube("Leg", [(x + s * 3.2, y + q * 2, 0), (x + s * .9, y + q * .6, h * .62), (x + s * .5, y, h)], .17, steel, 2, 5)
    for k in range(9):
        z0, z1 = h * k / 9, h * (k + 1) / 9
        f = lambda z: 3.2 + (.9 - 3.2) * min(1, z / (h * .62))
        kit.tube("Brace", [(x - f(z0), y, z0), (x + f(z1), y, z1)], .09, steel, 1, 4)
        kit.tube("Brace", [(x + f(z0), y, z0), (x - f(z1), y, z1)], .09, steel, 1, 4)
    for z, w in ((h * .70, 7), (h * .84, 5.6), (h * .96, 4.2)):
        kit.tube("Arm", [(x - w, y, z), (x, y, z + .9), (x + w, y, z)], .13, steel, 2, 5)


def pagoda(x, y, scale=1.0):
    wall, roof = material("Brick", color=(.42, .30, .22), rough=.8), material("Eaves", color=(.07, .075, .08), rough=.7)
    z = 0
    for k in range(7):
        r = (4.6 - k * .42) * scale
        kit.lathe("Floor", [(0, z), (r, z), (r, z + 3.7 * scale), (0, z + 3.7 * scale)], wall, turns=8, sharp=True).location = (x, y, 0)
        kit.lathe("Eave", [(r * .9, z + 3.9 * scale), (r * 1.35, z + 3.3 * scale), (r * 1.36, z + 3.5 * scale), (r * .9, z + 4.5 * scale)], roof, turns=8, sharp=True).location = (x, y, 0)
        z += 4.3 * scale
    kit.lathe("Tip", [(r * .9, z), (.3, z + 2 * scale), (.12, z + 6 * scale), (0, z + 7 * scale)], roof, sharp=True, turns=12).location = (x, y, 0)


# ---------------------------------------------------------------- pictures of it

def rows(rng, kinds, wood, period, groups):
    """Every tree stands three times, so that the strip closes."""
    def put(kind, x, y, s, sz=None):
        for k in (-1, 0, 1):
            o = wood[kind]
            c = kit.copy(o, (x + k * period, y, 0), (0, 0, rng.uniform(0, 6.28)), (s, s, sz or s))
            for child in o.children:
                t = kit.copy(child, (0, 0, 0))
                t.parent = c
    groups(put)


def render_strip(name, period, height, px, samples):
    scene = bpy.context.scene
    data = bpy.data.cameras.new("Strip")
    data.type = "ORTHO"
    data.ortho_scale = period
    data.clip_end = 2000
    cam = kit.link(bpy.data.objects.new("Strip", data))
    cam.location = (0, -400, height / 2)
    cam.rotation_euler = (math.radians(90), 0, 0)
    scene.camera = cam
    r = scene.render
    r.film_transparent = True
    r.resolution_x, r.resolution_y, r.resolution_percentage = px, round(px * height / period / 4) * 4, 100
    r.image_settings.file_format, r.image_settings.color_mode = "OPEN_EXR", "RGBA"
    r.image_settings.color_depth = "16"
    r.filepath = os.path.join(OUT, "strip.exr")
    scene.cycles.samples = samples
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(r.filepath, check_existing=False)
    w, h = image.size
    a = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(a)
    a = a.reshape(h, w, 4).copy()
    bpy.data.images.remove(image)
    return a


def soften(a, sigma):
    """A little out of focus. Light is stored already multiplied with its alpha; the sides run in a circle."""
    k = np.arange(-int(sigma * 3) - 1, int(sigma * 3) + 2)
    g = np.exp(-(k / sigma) ** 2 / 2)
    g /= g.sum()
    out = sum(w * np.roll(a, s, 1) for s, w in zip(k, g))
    pad = np.pad(out, ((len(k), len(k)), (0, 0), (0, 0)), mode="edge")
    return sum(w * np.roll(pad, s, 0) for s, w in zip(k, g))[len(k):-len(k)]


def straight(a):
    """Colour beside alpha, with the colour carried on over the edge: a smaller copy must not grow a dark seam."""
    seed, out, alpha = a.copy(), np.zeros_like(a[..., :3]), a[..., 3:4]
    known = alpha[..., 0] > 0.02
    out[known] = (a[..., :3] / np.maximum(alpha, 1e-4))[known]
    for s in (2, 6, 18, 50):
        b = soften(seed, s)
        fill = ~known & (b[..., 3] > 1e-4)
        out[fill] = (b[..., :3] / np.maximum(b[..., 3:4], 1e-6))[fill]
        known |= fill
    out[~known] = out[known].mean(0)
    return np.concatenate([out, np.clip(alpha, 0, 1)], -1)


def far(rng, wood, period):
    def groups(put):
        x = -period / 2
        while x < period / 2:
            n = rng.choice((5, 9, 14))
            for _ in range(n):
                put(rng.choice(("round0", "round1", "round2", "poplar0", "poplar1")), x, rng.uniform(0, 40), rng.uniform(1.0, 1.9))
                x += rng.uniform(3, 11)
            x += rng.choice((6, 20, 60))
    rows(rng, None, wood, period, groups)
    for x in (-700, -640, -610, -250, -228, 120, 160, 420, 450, 700):
        house(rng, x, -12, rng.uniform(12, 22), rng.choice((2, 2, 3)), red=rng.random() < .25)
    for x in (-420, 40, 560):
        pylon(x, -30, 46)
    pagoda(310, -10, 1.35)


def mid(rng, wood, period):
    def groups(put):
        for x0, x1 in ((-300, -232), (-120, -60), (70, 175), (238, 290)):       # rows along canals
            x = x0
            while x < x1:
                put("poplar%d" % rng.randrange(3), x, rng.uniform(-1, 6), rng.uniform(.75, 1.05))
                x += rng.uniform(3.4, 6.5)
        for x in (-205, -168, -150, -18, 8, 52, 196, 228):
            put("round%d" % rng.randrange(3), x + rng.uniform(-3, 3), rng.uniform(4, 9), rng.uniform(.8, 1.25))
        for _ in range(60):
            put("bush%d" % rng.randrange(3), rng.uniform(-period / 2, period / 2), rng.uniform(-3, 3), rng.uniform(.5, 1.2))
    rows(rng, None, wood, period, groups)
    for x, w, s, t, red in ((-190, 13, 2, .15, False), (-176, 9, 1, -.1, False), (-30, 15, 2, -.12, False), (-4, 10, 2, .25, True), (20, 9, 1, 0, False), (210, 14, 2, .1, False)):
        house(rng, x, 0, w, s, t, red)


def near(rng, wood, period):
    def groups(put):
        for x in (-112, -104, -52, 18, 25, 88):
            put("poplar%d" % rng.randrange(3), x, 0, rng.uniform(.55, .72))
        for x0, n in ((-90, 6), (-40, 9), (44, 7), (104, 8)):
            for _ in range(n):
                put("bush%d" % rng.randrange(3), x0 + rng.uniform(-9, 9), rng.uniform(-1, 1), rng.uniform(.45, 1.0))
    rows(rng, None, wood, period, groups)
    reed = leaves_of("Reed", (.24, .25, .08))
    verts, faces, rand = [], [], []
    for _ in range(5200):
        x = rng.choice((-70, -12, 66, 121)) + rng.gauss(0, 7)
        h, lean = rng.uniform(.5, 1.7), rng.gauss(.15, .2)
        k = len(verts)
        verts += [(x - .03, 0, 0), (x + .03, 0, 0), (x + lean, rng.uniform(-.2, .2), h)]
        faces.append((k, k + 1, k + 2))
        rand += [rng.random()] * 3
    o = kit.mesh("Reeds", verts, faces, reed, smooth=False)
    o.data.attributes.new("rand", "FLOAT", "POINT").data.foreach_set("value", rand)
    concrete = material("Concrete", color=(.42, .41, .39), rough=.9)
    for x in (-130, 0, 130):     # poles of the line beside the railway
        kit.tube("Pole", [(x + 9, -1, 0), (x + 9, -1, 11)], lambda t: .17 - .05 * t, concrete, 2, 10)
        kit.tube("Arm", [(x + 8, -1, 10.2), (x + 10, -1, 10.2)], .07, concrete, 2, 6)


def ground(px=2048, size=170.0):
    """Fields from above, and water between them (alpha 0). Repeats in both directions."""
    r = np.random.default_rng(4)
    a = np.zeros((px, px, 4), np.float32)
    a[..., 3] = 1
    yy, xx = np.mgrid[0:px, 0:px].astype(np.float32) / px * size

    def wavy(scale, seed):
        """Noise that closes, from a few waves."""
        q = np.random.default_rng(seed)
        out = np.zeros((px, px), np.float32)
        for _ in range(14):
            i, j = q.integers(-scale, scale + 1, 2)
            out += np.cos(2 * np.pi * (i * xx + j * yy) / size + q.uniform(0, 6.28)).astype(np.float32)
        return out / 3.7
    large, small = wavy(5, 1), wavy(40, 2)
    a[..., :3] = np.float32((0.085, 0.120, 0.030)) * (1 + .18 * small[..., None])        # the banks: grass
    kinds = {"rape": ((.62, .47, .020), (.30, .30, .03), .9), "wheat": ((.105, .200, .040), (.070, .150, .030), .8), "leek": ((.045, .115, .038), (.11, .085, .05), 1.6),
             "water": ((.05, .07, .07), (.05, .07, .07), 1), "young": ((.150, .235, .060), (.09, .12, .05), 1.1), "earth": ((.150, .105, .070), (.11, .075, .05), 1.3)}
    # the plots lie in bands between two canals along the railway
    y = 0.0
    bands = [(3, 24), (26, 50), (58, 80), (82, 108), (110, 130), (138, 167)]
    order = ["rape", "wheat", "water", "rape", "young", "wheat", "leek", "rape", "water", "wheat", "earth", "rape", "young", "rape", "wheat", "water", "rape", "leek", "wheat", "rape", "young", "water", "wheat", "rape"]
    k = 0
    for y0, y1 in bands:
        x = r.uniform(0, 20)
        end = x + size
        while x < end - 8:
            w = min(r.uniform(16, 46), end - x)
            if end - x - w < 12:
                w = end - x
            kind = order[k % len(order)]
            k += 1
            one, two, gap = kinds[kind]
            dx = (xx - x - .6 * wavy(6, 5)) % size
            inside = (dx > .7) & (dx < w - .7) & (yy > y0 + .5 * small) & (yy < y1 + .5 * small)
            stripe = .5 + .5 * np.sin(2 * np.pi * (yy if k % 3 else xx * round(size / gap) / size * gap) / gap)
            c = np.float32(one) * stripe[..., None] + np.float32(two) * (1 - stripe[..., None])
            c = c * (1 + .16 * large + .20 * small + r.normal(0, .25, (px, px)).astype(np.float32))[..., None] * r.uniform(.85, 1.15)
            a[inside, :3] = c[inside]
            if kind == "water":
                a[inside, 3] = 0
            x += w
    for c0, c1 in ((52, 56.5), (132, 136.5)):        # canals
        m = (yy > c0 + .5 * large) & (yy < c1 + .5 * large)
        a[m, :3], a[m, 3] = (.05, .07, .07), 0
    a[..., :3] = np.clip(a[..., :3], 0.004, 1) * np.float32((3.3, 3.05, 2.6)) * .62      # in the sun
    return soften(a * 1.0, 1.0)


def sky(px=2048):
    """The clouds of a photographed sky, all the way round, from 1 degree below the horizon to 40 above."""
    image = bpy.data.images.load(os.path.join(kit.ASSETS, "hdri", "sunflowers_4k.hdr"))
    w, h = image.size
    a = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[h // 2 + int(h * 1.6 / 180):h // 2 + int(h * 42 / 180), :, :3]
    a = np.minimum(a, 6)
    rows_ = (np.linspace(0, a.shape[0] - 1, 512)).astype(int)
    a = a[rows_][:, ::2]
    return np.concatenate([a, np.ones((*a.shape[:2], 1), np.float32)], -1)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("layers", nargs="?", default="far,mid,near,ground,sky")
    p.add_argument("--samples", type=int, default=96)
    p.add_argument("--px", type=int, default=0)
    p = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
    os.makedirs(OUT, exist_ok=True)
    for name in p.layers.split(","):
        kit.reset()
        if name in STRIPS:
            kit.engine(p.samples)
            period, height, px, _ = STRIPS[name]
            kit.world_color((0.50, 0.68, 1.0), 1.1)
            kit.sun(**SUN)
            kit.area((0, -900, 300), (0, 0, 10), 800, 3.0e6, (1, .95, .88))         # the light ground before it
            rng = random.Random({"far": 3, "mid": 8, "near": 5}[name])
            grass = material("Grass", lambda n: dict(color=n.mix(n.noise(n.coord(), .6, 4), (.05, .085, .022), (.13, .17, .05)), rough=.9))
            kit.sheet("Bank", grass, 400, 1, lambda u, v: ((u - .5) * period * 3, v * 60 - 3, (.35 + .25 * math.sin(u * 3 * 2 * math.pi * 7) + .15 * math.sin(u * 3 * 2 * math.pi * 23)) * (v > 0) * (2 if name == "far" else 1)))
            {"far": far, "mid": mid, "near": near}[name](rng, trees(rng), period)
            a = straight(soften(render_strip(name, period, height, p.px or px, p.samples), 1.3 if not p.px else .5))
        else:
            a = {"ground": ground, "sky": sky}[name]()
        np.save(os.path.join(OUT, "train-%s.npy" % name), a.astype(np.float16))
        print("LAYER", name, a.shape, "mean", a[..., :3].mean((0, 1)), "max", a[..., :3].max(), flush=True)
        # to be looked at
        import bake
        bake.picture("train-%s-look" % name, a[..., :3] * a[..., 3:4] + (1 - a[..., 3:4]) * np.float32((.45, .6, .8)))


if __name__ == "__main__":
    main()
