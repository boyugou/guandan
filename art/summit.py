"""A stone table on a granite peak above a sea of cloud, and what one sees from it.

blender -b -P art/summit.py -- [--only crags,peaks,...] [--samples 96]     # the strips, before the place is baked

Nobody knows the hour when this is rendered: each strip keeps in red how the sky lights it, in green how the low sun does,
and in blue how much of it is pine. The game gives both lights their colour, from night to sunrise (src/scene/life.ts).
"""
import argparse
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np
from mathutils import Vector, noise

import bake
import kit
import things as T
from kit import OUT, area, ball, lathe, material, mesh, sheet, tube

# ---------------------------------------------------------------- far away: in metres, seen from the front without perspective

# width, height, points across, how much out of focus
STRIPS = {"peaks": (3600, 560, 2048, 1.6), "crags": (900, 380, 2048, 2.2),
          "far": (2600, 260, 2048, 2.4), "mid": (1000, 170, 2048, 4.0), "near": (420, 100, 1536, 6.0)}


def around(x, period, y, scale):
    """A point for noise that comes round again after `period`."""
    r, a = period / 2 / math.pi / scale, 2 * math.pi * x / period
    return Vector((r * math.cos(a), r * math.sin(a), y / scale))


def puffs(p):
    """Round heads beside each other, as of a cauliflower."""
    d = noise.voronoi(p)[0][0]
    return math.sqrt(max(0.0, 1 - min(1.0, d * 1.15) ** 2))


def vapour():
    """Light also comes through it: the edge before the sun is the brightest."""
    m = bpy.data.materials.new("Cloud")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    a, b, mix, out = (t.nodes.new("ShaderNode" + k) for k in ("BsdfDiffuse", "BsdfTranslucent", "MixShader", "OutputMaterial"))
    a.inputs[0].default_value = b.inputs[0].default_value = (.92, .92, .92, 1)
    mix.inputs[0].default_value = .5
    t.links.new(a.outputs[0], mix.inputs[1])
    t.links.new(b.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs[0])
    return m


def cloud(period, height, seed, columns):
    """A bank that rises to the back: long swells lying across, and heads that stand up only here and there."""
    size = height * .62
    white = vapour()

    def f(u, v):
        # wider than what is seen of it: no light may come in at the sides, or the seam shows
        x, y = (u - .5) * period * 1.5, v * height * 2.2
        off = seed * 37.0
        swell = .5 + .5 * noise.noise(around(x, period, y * 1.9 + off, size * 3.4))
        tall = max(0, noise.noise(around(x, period, y + off + 300, size * 1.7)) + .12) ** 1.3
        warp = height * .16 * noise.noise(around(x, period, y + off + 9, size * .6))
        big = puffs(around(x + warp, period, y + off + warp, size * .66))
        small = puffs(around(x - warp, period, y + off + 50, size * .27))
        fine = puffs(around(x, period, y + off + 90 + warp, size * .12))
        heads = .25 + 1.5 * tall
        top = v * .30 + .26 * swell + heads * (.20 * big + .085 * small + .030 * fine)
        return x, y - .10 * height * big * heads, height * (top - .05)
    sheet("Cloud", white, round(columns * 1.5), 150, f)


def granite():
    def build(n):
        p = n.coord()
        tall = n.vmath("MULTIPLY", p, (1, 1, .16))
        c = n.mix(n.noise(tall, .05, 6, .65), (.24, .22, .20), (.62, .57, .51))
        c = n.mix(n.smooth(n.noise(tall, .16, 5, .6), .52, .66), c, (.11, .105, .10))
        return dict(color=c, rough=.95)
    return material("Granite", build)


def peak(x, y, high, wide, seed, mat, foot=-60):
    """Granite splits upright and wears round at the top: a bundle of steep pillars with corners, each of its own height."""
    rng = random.Random(seed)
    parts = [(0, 0, 1.0, .46)]
    for k in range(13):
        d = (k + 1) / 13 * .62 * (1 if k % 2 else -1)
        parts.append((d + rng.uniform(-.05, .05), rng.uniform(-.34, .22), (1 - abs(d) * .95) * rng.uniform(.62, .98), rng.uniform(.20, .36)))
    tops = []
    for k, (dx, dy, h, w) in enumerate(parts):
        r0, top, sx, sy = wide * .5 * w, high * h, x + dx * wide, y + dy * wide
        turn, flat, lean = rng.uniform(0, 1.6), rng.uniform(.65, 1.0), rng.uniform(-.06, .06)
        steps = [(rng.uniform(.45, .9), rng.uniform(.06, .22), rng.uniform(0, 6.28)) for _ in range(3)]

        def f(u, v, k=k):
            a = 2 * math.pi * u
            q = 1 - (1 - v) ** 1.5
            # nearly upright walls, a round head
            body = max(0, 1 - q ** 9) ** .5 * (1.18 - .30 * q)
            c, s = math.cos(a - turn), math.sin(a - turn)
            box = (abs(c) ** 5 + abs(s) ** 5) ** -.2
            z = q * (top - foot)
            at = Vector((c * r0 * .055, s * r0 * .055, z * .011 + seed * 7 + k * 3))
            split = abs(noise.noise(Vector((at.x * 1.5, at.y * 1.5, at.z * .5))))
            joint = abs(noise.noise(Vector((at.x * .25, at.y * .25, at.z * 3.1))))
            r = r0 * body * (box * .92 + .30 * noise.noise(at) - .30 * max(0, .09 - split) / .09 - .09 * max(0, .07 - joint) / .07)
            for q0, deep, way in steps:      # a piece has broken out above this height
                if q > q0 and math.cos(a - way) > .2:
                    r *= 1 - deep
            return sx + r * math.cos(a) + lean * z, sy + flat * r * math.sin(a), foot + z + .012 * high * noise.noise(at * 2.5)
        sheet("Peak", mat, 110, 130, f)
        tops.append((sx + lean * (top - foot), sy, top, r0))
    return tops


def needles():
    return material("Pine", lambda n: dict(color=n.mix(n.random(), (.016, .105, .040), (.050, .20, .065)), rough=.8))


def pine(rng, x, y, z, h, bark, green, lean=None):
    """One of those that grow out of the rock: a bent trunk, and flat storeys of needles to one side."""
    lean = rng.choice((-1, 1)) * rng.uniform(.15, .4) if lean is None else lean
    way = lambda t: Vector((x + lean * h * t ** 1.5 + .05 * h * math.sin(5 * t + x), y - .1 * h * t, z + h * t * (1 - .12 * t)))
    tube("Trunk", [Vector((x, y, z - .35 * h))] + [way(t / 5) for t in range(6)], lambda t: h * .045 * (1 - .7 * t), bark, 3, 7)
    verts, faces = [], []
    for k in range(7):
        t = .42 + .58 * k / 6
        c, r = way(t), h * (.62 - .34 * (t - .42) / .58) * rng.uniform(.8, 1.15)
        side = math.copysign(1, lean) * h * .17 * (1 - t) * rng.uniform(.5, 2.2) * rng.choice((1, 1, -1))
        end = c + Vector((side + r * .25, 0, h * .03))
        tube("Bough", [c - Vector((0, 0, h * .06)), c.lerp(end, .6), end], lambda t: h * .011, bark, 2, 5)
        for _ in range(900):
            a, d = rng.uniform(0, 6.283), rng.random() ** .5
            p = Vector((c.x + side + r * d * math.cos(a), c.y + .7 * r * d * math.sin(a), c.z + h * (.055 * (1 - d * d) * rng.random() - .02 * d + .012 * math.sin(a * 5))))
            s, q, i = h * .034, rng.uniform(0, 6.283), len(verts)
            verts += [p + Vector((math.cos(q) * s, math.sin(q) * s, -.2 * s)), p - Vector((math.cos(q) * s, math.sin(q) * s, .2 * s)), p + Vector((0, 0, s * .9))]
            faces.append((i, i + 1, i + 2))
    mesh("Pine", verts, faces, green, smooth=False)


def far_peaks():
    rock = granite()
    bark, green = material("Bark", color=(.13, .09, .065), rough=.95), needles()
    rng = random.Random(12)
    for k, (x, high, wide) in enumerate(((-1560, 330, 300), (-1230, 250, 250), (-900, 430, 330), (-640, 300, 230), (-380, 215, 210), (-60, 150, 190),
                                         (240, 205, 230), (520, 330, 250), (760, 470, 340), (1060, 300, 270), (1380, 390, 320), (1700, 260, 260))):
        for a, b, top, r in peak(x, rng.uniform(-80, 120), high, wide, k + 3, rock):
            for _ in range(2):
                pine(rng, a + rng.uniform(-.45, .45) * r, b - .15 * r, top - rng.uniform(5, 10), rng.uniform(15, 24), bark, green)


def near_crags():
    rock = granite()
    bark, green = material("Bark", color=(.13, .09, .065), rough=.95), needles()
    rng = random.Random(5)
    for k, (x, high, wide) in enumerate(((-385, 262, 150), (-262, 180, 112), (-160, 92, 74), (196, 104, 84), (288, 222, 118), (408, 306, 160))):
        for a, b, top, r in peak(x, 0, high, wide, 30 + k, rock):
            for _ in range(2):
                pine(rng, a + rng.uniform(-.4, .4) * r, b - .2 * r, top - rng.uniform(3, 7), rng.uniform(15, 27), bark, green)
    # the one that reaches out over the clouds
    pine(rng, -142, -30, 76, 34, bark, green, 1.15)


MAKE = {"peaks": far_peaks, "crags": near_crags, "far": lambda: cloud(2600, 260, 1, 900), "mid": lambda: cloud(1000, 170, 2, 900), "near": lambda: cloud(420, 100, 3, 700)}


def strips():
    from outside import render_strip, soften, straight
    p = argparse.ArgumentParser()
    p.add_argument("--only", default=",".join(STRIPS))
    p.add_argument("--samples", type=int, default=96)
    a = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
    for name in a.only.split(","):
        period, height, px, blur = STRIPS[name]
        kit.reset()
        kit.engine(a.samples)
        MAKE[name]()
        lit = {}
        kit.world_color((1, 1, 1), 1.0)
        lit["sky"] = render_strip(name, period, height, px, a.samples)
        kit.world_color((0, 0, 0), 0)
        # behind them and to the left: what one sees is the bright edge
        kit.sun(azimuth=52, elevation=17, strength=math.pi, color=(1, 1, 1), angle=3)
        lit["sun"] = render_strip(name, period, height, px, a.samples)
        gray = lambda c: c[..., :3] @ np.array((.3, .5, .2), np.float32)
        sky, sun = lit["sky"], lit["sun"]
        green = np.clip((sky[..., 1] - sky[..., 0]) / np.maximum(sky[..., 1], 1e-3) * 2.2, 0, 1) * sky[..., 3]
        out = np.stack([gray(sky), gray(sun) * .5, green, sky[..., 3]], -1)
        out = straight(soften(out, blur))
        np.save(os.path.join(OUT, "summit-%s.npy" % name), out.astype(np.float16))
        print("STRIP", name, out.shape, "sky %.2f sun %.2f" % (np.quantile(out[..., 0], .98), np.quantile(out[..., 1], .98)))


if __name__ == "__main__":
    strips()
