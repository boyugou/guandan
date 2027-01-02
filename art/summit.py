"""A stone table on a granite peak above a sea of cloud, and what one sees from it.

blender -b -P art/summit.py -- [--samples 96] [--size 1.0]     # the view, before the place is baked

Nobody knows the hour when this is rendered. `summit-light.npy` keeps in red how the sky lights it, in green how the low
sun does, and how much of what one sees is rock or pine; `summit-kind.npy` says what is pine, how near the rock is, and where
there is sky behind.
The game gives both lights their colour, from night to sunrise (src/scene/life.ts).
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
import behind
import kit
from kit import OUT, material, mesh, tube

# ---------------------------------------------------------------- the view: in metres, the eye at 0

SEA = -46           # the top of the clouds
SUN = dict(azimuth=62, elevation=13, strength=math.pi, color=(1, 1, 1), angle=2.5)


def granite():
    """Joints run straight up; lichen and water leave dark streaks, moss lies on what is flat."""
    def build(n):
        p = n.add("ShaderNodeTexCoord").outputs["Object"]
        tall = n.vmath("MULTIPLY", p, (1, 1, .10))
        c = n.mix(n.noise(tall, .10, 6, .65), (.26, .235, .21), (.66, .59, .52))
        c = n.mix(n.smooth(n.noise(tall, .42, 4, .6), .54, .66), c, (.13, .125, .12))
        joint = n.smooth(n.noise(n.vmath("MULTIPLY", p, (1, 1, .035)), .34, 2), .40, .50)
        level = n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", n.noise(n.vmath("MULTIPLY", p, (.12, .12, 1)), .13, 2), .5)), .0, .018)
        return dict(color=c, rough=.95, normal=n.bump(n.math("ADD", joint, n.math("MULTIPLY", level, .5)), 1.6, .8))
    return material("Granite", build)


def slab(rng, out, x, y, foot, top, wide, deep, turn):
    """One block between its joints: flat faces, sharp corners, broken off askew. It ends in a ledge where another stands on it."""
    corners = []
    n = rng.choice((4, 4, 5))
    for k in range(n):
        a = turn + 2 * math.pi * (k + rng.uniform(-.16, .16)) / n
        corners.append((math.cos(a) * wide * .62, math.sin(a) * deep * .62))
    z, lean = foot, (rng.uniform(-.035, .035), rng.uniform(-.02, .02))
    cuts = [foot]
    while cuts[-1] < top:
        cuts.append(cuts[-1] + max(wide * .8, (top - foot) * rng.uniform(.18, .42)))
    cuts[-1] = top
    size = 1.0
    for a, b in zip(cuts, cuts[1:]):
        last = b == top
        sx, sy = rng.uniform(-.05, .05) * wide, rng.uniform(-.05, .05) * deep
        fall = Vector((rng.uniform(-.9, .9), rng.uniform(-.5, .5)))            # which way the head slopes
        low, high = [], []
        for cx, cy in corners:
            at = lambda z, s: (x + sx + cx * s + lean[0] * (z - foot), y + sy + cy * s + lean[1] * (z - foot), z)
            low.append(at(a, size))
            high.append(at(b - (wide * .55 * max(0, .55 + (cx * fall.x + cy * fall.y) / wide) if last else 0), size * (.66 if last else .97)))
        i = len(out[0])
        # a broken edge below the head
        rim = [tuple(l[j] + (h[j] - l[j]) * (1 - min(.5, wide * .32 / max(1, b - a))) for j in range(3)) for l, h in zip(low, high)] if last else []
        rim = [(x + sx + (r[0] - x - sx) * 1.10, y + sy + (r[1] - y - sy) * 1.10, r[2]) for r in rim]
        rings = [low, *([rim] if rim else []), high]
        for ring in rings:
            out[0].extend(ring)
        for r in range(len(rings) - 1):
            for k in range(n):
                q = (k + 1) % n
                out[1].append((i + r * n + k, i + r * n + q, i + (r + 1) * n + q, i + (r + 1) * n + k))
        out[1].append(tuple(i + (len(rings) - 1) * n + k for k in range(n)))
        size *= rng.uniform(.80, .97) if rng.random() < .6 else rng.uniform(1.0, 1.10)     # a ledge, or it hangs over


def peak(rng, mat, y, line, thick, grain, foot=-130, tall=.66):
    """`line`: the outline against the sky as [x, height]; slabs of about `grain` metres fill it. Returns where trees can stand."""
    out, heads = ([], []), []
    line = [(x, h * tall if h > 0 else h) for x, h in line]       # a phone held sideways shows no more above the horizon
    x0, x1 = line[0][0], line[-1][0]
    height = lambda x: next((a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]) for a, b in zip(line, line[1:]) if a[0] <= x <= b[0]), foot)
    rows = max(2, round(thick / grain))
    for r in range(rows):
        x = x0
        while x < x1:
            w = grain * rng.choice((rng.uniform(.4, .8), rng.uniform(.8, 1.5), rng.uniform(1.6, 2.7)))      # thin flakes beside broad walls
            d = r / (rows - 1) - .5                    # the front ones are lower, and so are the last
            top = height(min(x1, x + w / 2)) * rng.uniform(.93, 1.0) - (abs(d) * 2) ** 1.5 * (height(x) - SEA) * (.55 if d < 0 else .2) * rng.uniform(.5, 1.1)
            if top > foot + 10:
                yy = y + d * thick + rng.uniform(-.2, .2) * grain
                slab(rng, out, x + w / 2, yy, foot, top, w * 1.25, max(w * .7, grain * rng.uniform(.9, 1.5)), rng.uniform(-.35, .35) + math.pi / 4)
                heads.append((x + w / 2, yy - grain * .2, top - w * .35, w))
            x += w * .82
    ob = mesh("Rock", *out, mat, smooth=False)
    b = ob.modifiers.new("Worn", "BEVEL")
    b.width, b.segments, b.limit_method = grain * .035, 1, "ANGLE"
    return heads


def needles():
    return material("Pine", lambda n: dict(color=n.mix(n.random(), (.014, .070, .026), (.040, .145, .045)), rough=.8))


def pine(rng, x, y, z, h, bark, green, way=1, out=.5, wide=1.0):
    """One that grows from a crack: a bent trunk, bare below, and four or five flat storeys that all reach to one side."""
    at = lambda t: Vector((x + way * h * out * .55 * t ** 1.4, y, z + h * t))
    tube("Trunk", [Vector((x - way * h * .08, y, z - .2 * h))] + [at(t / 5) for t in range(6)], lambda t: h * .062 * (1 - .66 * t), bark, 3, 7)
    verts, faces = [], []
    for k, t in enumerate((.42, .58, .72, .86, 1.0)):
        if k == 0 and rng.random() < .4:
            continue
        r = h * wide * (.44 - .26 * k / 4) * rng.uniform(.85, 1.15)
        c = at(t) + Vector((way * r * (.75 if k < 4 else .15) * (1 if rng.random() < .85 else -.7), 0, 0))
        tube("Bough", [at(t - .05), at(t).lerp(c, .5), c], lambda t: h * .024 * (1 - .5 * t), bark, 2, 5)
        # a storey is made of pads, flat below and a little round above
        for _ in range(10):
            a, d = rng.uniform(0, 6.283), rng.random() ** .5 * .62
            px, py, pr = c.x + r * d * math.cos(a), c.y + .8 * r * d * math.sin(a), r * rng.uniform(.32, .50)
            for _ in range(170):
                b, e = rng.uniform(0, 6.283), rng.random() ** .5
                p = Vector((px + pr * e * math.cos(b), py + pr * e * math.sin(b), c.z + h * .085 * (1 - e * e) * rng.random()))
                s, q, i = h * .028, rng.uniform(0, 6.283), len(verts)
                side = Vector((math.cos(q) * s, math.sin(q) * s, 0))
                verts += [p + side, p - side, p + Vector((side.y * .6, -side.x * .6, s * 1.5))]
                faces.append((i, i + 1, i + 2))
    mesh("Pine", verts, faces, green, smooth=False)


def shrubs(rng, spots, green):
    """Small dark tufts in the joints and on the ledges."""
    verts, faces = [], []
    for x, y, z, w in spots:
        for _ in range(26):
            p = Vector((x + rng.gauss(0, w * .28), y + rng.gauss(0, w * .2), z + rng.uniform(-.1, .35) * w * .5))
            s, q, i = w * .09, rng.uniform(0, 6.283), len(verts)
            side = Vector((math.cos(q) * s, math.sin(q) * s, 0))
            verts += [p + side, p - side, p + Vector((0, 0, s * 1.6))]
            faces.append((i, i + 1, i + 2))
    mesh("Pine shrubs", verts, faces, green, smooth=False)


def land():
    """What stands above the clouds. In the game one sees a low strip of it between the players: each peak has its place there."""
    rock, green, bark = granite(), needles(), material("Bark", color=(.15, .10, .07), rough=.95)
    rng = random.Random(7)
    at = lambda d, x: x * d                            # x as the eye sees it, at the distance d
    # the one that counts: to the left of the middle, a broad back with a broken crown
    D = 1000
    main = [(-220, -100), (-196, -52), (-180, -34), (-168, -28), (-161, 14), (-152, 22), (-147, 62), (-138, 70), (-132, 101), (-122, 108), (-114, 90), (-107, 94), (-101, 46), (-90, 36), (-84, -12), (-70, -26), (-52, -50), (-36, -100)]
    heads = peak(rng, rock, D, main, 84, 12)
    top = sorted(heads, key=lambda h: -h[2])
    x, y, z, w = top[2]
    pine(rng, x, y, z - 1, 22, bark, green, 1, .8, 1.25)            # the one that everybody knows
    low = [h for h in heads if h[1] < D and SEA + 30 < h[2] < 44]
    for (x, y, z, w), h in zip(rng.sample(low, 6), (17, 15, 16, 13, 14, 12)):
        pine(rng, x, y - w * .4, z, h, bark, green, 1 if x > -120 else -1, .9, 1.7)
    shrubs(rng, [(x, y - w * .5, z - rng.uniform(4, 60), w) for x, y, z, w in heads for _ in range(2)], green)
    # the stone that flew here: a needle on a small foot
    E = 820
    out = ([], [])
    slab(rng, out, at(E, .135), E, -130, 2, 19, 17, .6)
    slab(rng, out, at(E, .150), E + 4, -130, -4, 17, 16, .9)
    slab(rng, out, at(E, .137), E, -14, 47, 10.5, 9, .75)
    b = mesh("Rock", *out, rock, smooth=False).modifiers.new("Worn", "BEVEL")
    b.width, b.segments, b.limit_method = .5, 1, "ANGLE"
    pine(rng, at(E, .153), E - 6, -12, 24, bark, green, 1, .9)
    # a step further back on the right
    for d, x0, line, thick, grain in (
        (1500, .255, [(-130, -100), (-100, -40), (-76, -20), (-66, 38), (-50, 56), (-38, 50), (-26, 116), (-8, 128), (2, 90), (20, 84), (30, 12), (58, 4), (70, -36), (110, -100)], 110, 15),
        (1900, -.36, [(-190, -130), (-140, -70), (-112, -34), (-94, 40), (-78, 92), (-56, 104), (-44, 34), (-18, 48), (-6, 150), (18, 168), (30, 84), (58, 62), (74, -20), (104, -62), (150, -130)], 130, 18),
        (2700, .02, [(-170, -60), (-130, 4), (-96, 44), (-80, 38), (-52, 92), (-30, 84), (-14, 60), (20, 66), (44, 30), (90, 34), (120, -60)], 130, 22),
        (3300, .47, [(-320, -60), (-240, 60), (-190, 72), (-150, 150), (-100, 140), (-60, 190), (-10, 176), (30, 110), (90, 124), (150, 60), (220, -60)], 200, 30),
        (4600, -.16, [(-420, -60), (-330, 50), (-250, 74), (-190, 150), (-120, 128), (-60, 180), (0, 110), (80, 130), (160, 60), (260, 70), (360, -60)], 240, 42),
        (6000, .24, [(-620, -60), (-460, 70), (-330, 120), (-240, 210), (-130, 170), (-20, 236), (90, 150), (220, 170), (340, 80), (560, -60)], 300, 60)):
        hs = peak(rng, rock, d, [(at(d, x0) + x, h) for x, h in line], thick, grain)
        if d < 2000:
            for x, y, z, w in rng.sample([h for h in hs if h[1] < d and SEA + 34 < h[2]], 6):
                pine(rng, x, y - w * .4, z - 1, rng.uniform(15, 21), bark, green, rng.choice((-1, -1, 1)), .9, 1.7)
        shrubs(rng, [(x, y - w * .5, z - rng.uniform(4, 70), w) for x, y, z, w in hs], green)
    # close by at both sides, only for wide windows and the first page
    for d, x0, line in ((430, -.86, [(-120, -60), (-118, 130), (-84, 152), (-70, 138), (-46, 142), (-38, 96), (-16, 88), (-8, 40), (14, 30), (22, -60)]),
                        (400, .84, [(-36, -60), (-28, 12), (-10, 22), (-4, 74), (14, 82), (22, 128), (44, 140), (60, 118), (110, 124), (116, -60)])):
        hs = peak(rng, rock, d, [(at(d, x0) + x, h) for x, h in line], 60, 11, tall=1)
        for (x, y, z, w), h in zip(sorted(hs, key=lambda h: -h[2])[::7], (24, 19, 21, 17, 18)):
            pine(rng, x, y - 3, z, h, bark, green, 1 if x0 < 0 else -1, .9)
        shrubs(rng, [(x, y - w * .5, z - rng.uniform(3, 60), w) for x, y, z, w in hs for _ in range(2)], green)


def sea(swallow=False):
    """True cloud: low swells to the horizon, heads here and there, and tongues that pour round the foot of the rocks.
    `swallow`: it takes light away and gives none back, to measure how much of it lies before a thing."""
    m = bpy.data.materials.new("Sea")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    n = kit.Nodes(t)
    p = n.add("ShaderNodeTexCoord").outputs["Object"]
    x, y, z = n.split(p)
    flat = n.join(x, n.math("MULTIPLY", y, .62), 0)
    swell = n.noise(flat, 1 / 420, 2, .5)
    heads = n.smooth(n.noise(n.vmath("ADD", flat, (900, 300, 0)), 1 / 260, 2), .46, .68)
    puff = n.noise(p, 1 / 62, 6, .58, .35)
    wisps = n.noise(p, 1 / 17, 4, .6)
    # it is driven against some of the rocks, and pours over their low shoulders
    for u, v, wide, high in ((-205, 960, 75, 46), (-60, 1030, 62, 40), (455, 1480, 120, 44), (300, 1560, 100, 36), (-860, 1800, 120, 24), (-590, 1840, 90, 18), (-330, 470, 120, 30), (300, 440, 110, 30)):
        d = n.math("ADD", n.math("POWER", n.math("DIVIDE", n.math("SUBTRACT", x, u), wide), 2), n.math("POWER", n.math("DIVIDE", n.math("SUBTRACT", y, v), wide * .9), 2))
        swell = n.math("ADD", swell, n.math("MULTIPLY", n.math("EXPONENT", n.math("MULTIPLY", d, -1)), high / 34))
    top = n.math("ADD", SEA - 30, n.math("ADD", n.math("MULTIPLY", swell, 34), n.math("ADD", n.math("MULTIPLY", n.math("MULTIPLY", heads, puff), 62), n.math("MULTIPLY", wisps, 7))))
    dense = n.smooth(n.math("SUBTRACT", top, z), 0, 15, 0, .085)
    # thinner again further down: nobody sees it, and light comes up from below
    a = n.add("ShaderNodeVolumeAbsorption" if swallow else "ShaderNodeVolumeScatter")
    n.put(a.inputs["Color"], (0, 0, 0) if swallow else (1, 1, 1))
    n.put(a.inputs["Density"], dense)
    if not swallow:
        a.inputs["Anisotropy"].default_value = .45
    out = n.add("ShaderNodeOutputMaterial")
    t.links.new(a.outputs[0], out.inputs["Volume"])
    o = behind.box(-14000, 14000, 60, 15000, SEA - 60, SEA + 42, m)
    o.name = "Sea"
    return o


def only_light(weight):
    """What `weight` says shines, all else is black: 0 to 1, or for the nearness of a thing a function of its nodes."""
    for o in bpy.data.objects:
        if o.type == "MESH" and o.name != "Sea":
            o.data.materials.clear()
            o.data.materials.append(behind.glow("Mask", weight(o.name), 1.0))


# ---------------------------------------------------------------- the table

def stone():
    """Three slabs of granite, cut by hand long ago. Somebody carved a chess board into the middle one, and sleeves have
    rubbed it almost flat. Moss lives in the joints, lichen where nobody leans."""
    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        bend = n.math("MULTIPLY", n.math("SUBTRACT", n.noise(p, 14, 4), .5), .010)
        dist = lambda a: n.math("ABSOLUTE", a)
        left = n.math("ADD", n.math("ADD", x, .300), n.math("ADD", n.math("MULTIPLY", y, .10), bend))
        right = n.math("ADD", n.math("SUBTRACT", x, .292), n.math("SUBTRACT", n.math("MULTIPLY", y, .07), bend))
        joint = n.math("MINIMUM", dist(left), dist(right))
        # the crystals
        cells = n.voronoi(p, 780, out="Color")
        r, g, b = n.split(cells)
        cloud = n.noise(p, 3.2, 6, .62, .6)
        c = n.mix(n.smooth(cloud, .30, .70), (.150, .146, .140), (.285, .268, .240))
        c = n.mix(n.smooth(left, -.002, .002), n.mix(.42, c, (.265, .215, .165)), c)       # each slab has its own tone
        c = n.mix(n.smooth(right, -.002, .002), c, n.mix(.45, c, (.135, .150, .155)))
        c = n.mix(n.smooth(r, .72, .90, 0, .34), c, (.40, .385, .36))
        c = n.mix(n.smooth(g, .84, .93, 0, .50), c, (.075, .073, .073))
        c = n.mix(n.smooth(b, .72, .90, 0, .24), c, (.31, .225, .18))
        # a vein of quartz goes through two of them
        vein = n.smooth(dist(n.math("SUBTRACT", n.noise(n.vmath("MULTIPLY", p, (1, 1.6, 1)), 1.9, 6, .58, 1.2), .52)), .010, .002)
        c = n.mix(n.math("MULTIPLY", vein, .07), c, (.52, .49, .44))
        # rain has left stains that run to the edge
        stain = n.smooth(n.noise(n.vmath("MULTIPLY", p, (1, .22, 1)), 9, 5, .6), .52, .70)
        c = n.mix(n.math("MULTIPLY", stain, .34), c, (.085, .082, .078))

        # the board: nine lines by ten, and the river
        step, mid = .052, .030
        fine = n.noise(p, 60, 3)
        wob = n.math("MULTIPLY", n.math("SUBTRACT", fine, .5), .0016)
        u, v = n.math("ADD", n.math("DIVIDE", n.math("ADD", x, wob), step), 50), n.math("ADD", n.math("DIVIDE", n.math("SUBTRACT", n.math("ADD", y, wob), mid), step), 50.5)
        near = lambda w: n.math("SUBTRACT", .5, dist(n.math("SUBTRACT", n.math("FRACT", w), .5)))
        wide = .0009 / step
        inside = lambda a, b, lim: n.math("MULTIPLY", n.smooth(dist(a), b + lim, b), 1.0)
        on_x, on_y = inside(x, 4 * step + .0008, .0006), inside(n.math("SUBTRACT", y, mid), 4.5 * step + .0008, .0006)
        river = n.smooth(dist(n.math("SUBTRACT", y, mid)), step * .5 - .0006, step * .5)
        rim = n.smooth(dist(x), 4 * step - .002, 4 * step - .0012)
        up = n.math("MULTIPLY", n.smooth(near(u), wide * 1.5, wide * .6), n.math("MAXIMUM", river, rim))
        across = n.smooth(near(v), wide * 1.5, wide * .6)
        lines = n.math("MAXIMUM", up, across)
        for s in (-1, 1):                                   # the palaces
            cy = n.math("SUBTRACT", n.math("SUBTRACT", y, mid), s * 3.5 * step)
            box = n.math("MULTIPLY", inside(x, step, .0006), inside(cy, step, .0006))
            for k in (-1, 1):
                lines = n.math("MAXIMUM", lines, n.math("MULTIPLY", box, n.smooth(dist(n.math("SUBTRACT", x, n.math("MULTIPLY", cy, k))), .0022, .0009)))
        rubbed = n.smooth(n.noise(p, 8, 4, .6), .36, .64, .05, 1.0)
        lines = n.math("MULTIPLY", n.math("MULTIPLY", lines, rubbed), n.math("MULTIPLY", on_x, on_y))
        c = n.mix(n.math("MULTIPLY", lines, .27), c, (.070, .066, .060))

        # the middle one is the largest: iron has coloured it in clouds, and the night has left a damp patch on it
        own = n.math("MULTIPLY", n.smooth(left, -.002, .002), n.smooth(right, .002, -.002))
        iron = n.smooth(n.noise(n.vmath("ADD", p, (3.1, 1.7, 0)), 4.6, 6, .62, .9), .44, .68)
        c = n.mix(n.math("MULTIPLY", n.math("MULTIPLY", iron, own), .46), c, (.335, .205, .110))
        damp = n.math("MULTIPLY", own, n.smooth(n.noise(n.vmath("ADD", p, (.37, .52, 0)), 3.4, 5, .55, .4), .525, .560))
        c = n.mix(n.math("MULTIPLY", damp, .50), c, n.vmath("MULTIPLY", c, (.42, .44, .50)))
        # fallen needles, two by two; they are only painted, so nothing can lie in them
        for turn, grid in ((.3, 9.5), (1.9, 7.3)):
            q = n.mapping(p, rot=(0, 0, turn), loc=(turn, turn * .7, 0))
            home = n.vmath("SUBTRACT", q, n.voronoi(q, grid, out="Position"))
            pick = n.split(n.voronoi(q, grid, out="Color"))
            hx, hy, _ = n.split(home)
            for lean_ in (-.07, .07):
                a = n.math("ADD", n.math("MULTIPLY", pick[0], 6.283), lean_)
                co, si = n.math("COSINE", a), n.math("SINE", a)
                la = n.math("ADD", n.math("MULTIPLY", hx, co), n.math("MULTIPLY", hy, si))
                lb = n.math("SUBTRACT", n.math("MULTIPLY", hy, co), n.math("MULTIPLY", hx, si))
                lb = n.math("ADD", lb, n.math("MULTIPLY", n.math("MULTIPLY", la, la), 2.2))
                there = n.math("MULTIPLY", n.smooth(pick[1], .66, .68), n.math("MULTIPLY", n.smooth(dist(n.math("SUBTRACT", la, .017)), .0172, .0162), n.smooth(dist(lb), .00062, .00034)))
                c = n.mix(n.math("MULTIPLY", there, .85), c, n.mix(n.smooth(pick[2], .45, .55), (.155, .075, .028), (.052, .088, .024)))
        # where sleeves lie it is smooth and a little lighter
        lean = n.smooth(n.vmath("LENGTH", n.vmath("MULTIPLY", p, (1, 1.15, 0))), .22, .46, 1, 0)
        c = n.mix(n.math("MULTIPLY", lean, .10), c, (.40, .37, .33))
        # lichen: round patches with a pale rim, more of them further out
        far = n.math("SUBTRACT", 1, lean)
        cell = n.vmath("ADD", p, n.vmath("MULTIPLY", n.noise(p, 34, 4, color=True), (.022, .022, 0)))
        spot = n.voronoi(cell, 15, out="Distance")
        which = n.split(n.voronoi(cell, 15, out="Color"))
        size = n.math("MULTIPLY", n.smooth(which[0], .30, 1, .12, .60), far)
        patch = n.smooth(n.math("SUBTRACT", size, spot), .0, .05)
        ring = n.math("MULTIPLY", patch, n.smooth(n.math("SUBTRACT", size, spot), .14, .05))
        crumb = n.smooth(n.noise(p, 330, 3), .36, .58, .35, 1)
        tone = n.mix(n.smooth(which[1], .58, .62), n.mix(n.smooth(which[1], .26, .30), (.33, .34, .27), (.245, .275, .150)), (.46, .255, .060))
        c = n.mix(n.math("MULTIPLY", n.math("MULTIPLY", patch, crumb), .74), c, tone)
        c = n.mix(n.math("MULTIPLY", n.math("MULTIPLY", ring, crumb), .55), c, (.50, .50, .42))
        # the joints
        moss = n.smooth(n.noise(p, 26, 4), .40, .56)
        c = n.mix(n.smooth(joint, .0052, .0020), c, n.mix(moss, (.030, .028, .024), (.050, .085, .022)))
        c = n.mix(n.math("MULTIPLY", n.smooth(joint, .013, .004), .30), c, (.40, .37, .33))
        pits = n.math("ADD", n.noise(p, 210, 4, .7), n.math("MULTIPLY", n.noise(p, 26, 4), 1.6))
        height = n.math("ADD", n.math("MULTIPLY", pits, n.math("SUBTRACT", 1, n.math("MULTIPLY", lean, .55))),
                        n.math("ADD", n.math("MULTIPLY", lines, -.38), n.math("ADD", n.math("MULTIPLY", n.smooth(joint, .009, .001), -3.2), n.math("MULTIPLY", patch, .35))))
        return dict(color=c, rough=n.mix(lean, (.78,) * 3, (.50,) * 3), spec=.4, normal=n.bump(height, .0016, .75))
    return material("Stone", build)


def steel(name="Steel", color=(.62, .62, .60)):
    return material(name, lambda n: dict(color=color, metal=1, rough=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (1, 1, 30)), 60, 3), (.26,) * 3, (.38,) * 3)))


def paint(name, color, bare=(.50, .49, .46)):
    """Enamel on steel, chipped."""
    def build(n):
        p = n.coord()
        chip = n.smooth(n.noise(p, 55, 5, .7), .70, .715)
        return dict(color=n.mix(chip, n.mix(n.noise(p, 20, 4), color, tuple(k * 1.35 for k in color)), bare), rough=.42, coat=.25, coat_rough=.15,
                    normal=n.bump(n.noise(p, 900, 2), .00015, .4))
    return material(name, build)


def flask(loc):
    """What one carries up at night, to have something hot at the top."""
    g = kit.empty(loc)
    green = paint("Green enamel", (.030, .085, .060))
    lathe = kit.lathe
    lathe("Flask", [(0, 0), (.036, 0), (.0385, .0015), (.0395, .005), (.0395, .104), (.0385, .110), (.033, .119), (.029, .1225), (0, .1225)], green, 5, 120, parent=g)
    lathe("Band", [(.0392, .004), (.0402, .005), (.0402, .012), (.0392, .013)], steel(), 2, 120, parent=g)
    lathe("Neck", [(.0285, .1215), (.0295, .123), (.0295, .129), (.028, .130), (0, .130)], steel(), 2, 100, parent=g)
    lathe("Stopper", [(.0235, .1295), (.0245, .131), (.0245, .143), (.0225, .1455), (0, .146)], material("Stopper", color=(.045, .043, .040), rough=.55), 4, 90, parent=g)
    tube("Strap", [(-.030, -.0345, .112), (-.050, -.040, .082), (-.058, -.036, .040), (-.050, -.042, .006), (-.020, -.060, .002), (.010, -.058, .002), (.024, -.046, .006)], .0034,
         material("Strap", lambda n: dict(color=n.mix(n.wave(n.coord(), 700), (.20, .145, .080), (.30, .225, .130)), rough=.9)), 10, 10, flat=2.2, parent=g)
    return g


def lid(loc, turn):
    """The lid of the flask is the cup: green outside, bare steel inside, green tea in it."""
    g = kit.empty(loc, (0, 0, turn), .86)
    kit.lathe("Lid", [(.0325, .050), (.0350, .0495), (.0352, .048), (.0345, .014), (.0325, .004), (.030, 0), (.025, .0012), (0, .0016)], paint("Green enamel", (.030, .085, .060)), 5, 110, parent=g)
    kit.lathe("Inside", [(0, .004), (.029, .005), (.0325, .014), (.0335, .0485), (.0328, .0502)], steel(), 5, 110, parent=g)
    tube("Ear", [(.0340, 0, .042), (.046, 0, .043), (.053, 0, .034), (.051, 0, .020), (.044, 0, .013), (.0335, 0, .014)], .0030, steel(), 12, 14, flat=1.6, parent=g)
    import things
    things.disc("Tea", .0332, .0400, material("Green tea", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 50, 3), .4, .6), (.36, .33, .085), (.50, .44, .15)), rough=.06, coat=.6)), g)
    for k in range(4):
        a = k * 1.9 + .4
        tube("Leaf", [(.018 * math.cos(a), .018 * math.sin(a), .0402), (.018 * math.cos(a) + .005, .018 * math.sin(a) + .004, .0407), (.018 * math.cos(a) + .010, .018 * math.sin(a) + .003, .0402)],
             lambda t: .0013 * math.sin(math.pi * min(.95, max(.08, t))) + .0002, material("Tea leaf", color=(.060, .085, .018), rough=.5), 6, 8, flat=2, parent=g)
    return g


def torch(a, b):
    """It lies there switched on. What it lights on the stone is drawn by the game, and goes out as the day comes."""
    a, b = Vector(a), Vector(b)
    g = kit.empty(a)
    g.rotation_mode = "QUATERNION"
    g.rotation_quaternion = (b - a).to_track_quat("Z", "Y")
    long = (b - a).length
    dark = material("Anodised", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 300, 3), .62, .70), (.040, .042, .045), (.20, .20, .20)), metal=.6, rough=.42))
    body = [(0, 0), (.0095, 0), (.0112, .0015), (.0112, .014)]
    for k in range(9):                                        # where one holds it
        z = .020 + k * (long - .070) / 9
        body += [(.0112, z), (.0103, z + .0012), (.0103, z + .0030), (.0112, z + .0042)]
    body += [(.0112, long - .046), (.0125, long - .040), (.0172, long - .028), (.0180, long - .024), (.0180, long - .002), (.0172, long), (.0160, long), (.0156, long - .004)]
    kit.lathe("Torch", body, dark, 2, 90, sharp=True, parent=g)
    kit.lathe("Head ring", [(.0178, long - .020), (.0188, long - .019), (.0188, long - .013), (.0178, long - .012)], steel(), 2, 90, parent=g)
    kit.lathe("Lens", [(0, long - .0040), (.0158, long - .0040)], behind.glow("Lens", (1.0, .80, .50), 2.4), 1, 60, parent=g)
    o = behind.box(-.0035, .0035, .0098, .0130, long - .066, long - .054, material("Switch", color=(.45, .060, .030), rough=.5), g)
    o.name = "Switch"
    return g


def cakes(loc):
    """Sesame cakes from the foot of the mountain, in brown paper."""
    g = kit.empty(loc)
    brown = material("Brown paper", lambda n: dict(color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (1, 8, 1)), 90, 4), (.34, .215, .115), (.47, .315, .180)), rough=.85, normal=n.bump(n.noise(n.coord(), 70, 5, .6), .0012, .6)))

    def crease(u, v):
        x, y = (u - .5) * .176, (v - .5) * .134
        edge = max(0, max(abs(u - .5), abs(v - .5)) - .36) / .14
        fold = abs(noise.noise(Vector((x * 26, y * 26, 5)))) * .0060 + abs(noise.noise(Vector((x * 60, y * 60, 1)))) * .0016
        return x + .006 * noise.noise(Vector((u * 5, v * 5, 9))), y + .006 * noise.noise(Vector((u * 5, v * 5, 3))), .0005 + fold * (.25 + edge) + .013 * edge ** 1.6
    o = kit.sheet("Paper", brown, 60, 46, crease, parent=g, thickness=.0004)
    o.rotation_euler = (0, 0, .32)

    def crust(n):
        p = n.coord()
        up = n.smooth(n.split(p)[2], -.006, .010)
        c = n.mix(n.noise(p, 75, 5, .6), (.44, .165, .032), (.72, .36, .095))
        c = n.mix(n.math("MULTIPLY", up, n.smooth(n.noise(p, 48, 4, .6), .50, .68)), c, (.24, .075, .018))
        return dict(color=n.mix(up, (.72, .50, .25), c), rough=.45, coat=.15, coat_rough=.3, normal=n.bump(n.noise(p, 260, 4), .0007, .7), sss=.08, sss_scale=.003)
    skin, seed = material("Crust", crust), material("Sesame", lambda n: dict(color=n.mix(n.random(), (.66, .50, .29), (.86, .74, .52)), rough=.5))
    rng = random.Random(4)
    for k, (x, y, z, a, b) in enumerate(((-.034, .016, 0, 0, 0), (.030, .024, 0, 0, 0), (.004, -.029, 0, 0, 0), (-.004, .010, .0165, .10, -.06))):
        size = rng.uniform(.0275, .0300)
        shape = lambda v, s=size, k=k: Vector((v.x * s * (1 + .05 * noise.noise(Vector((v.x * 2, v.y * 2, k)))), v.y * s * (1 + .05 * noise.noise(Vector((v.y * 2, v.x * 2, k + 5)))), (v.z * .0125 if v.z > 0 else v.z * .0055)))
        q = kit.empty((x, y, z + .0060), (a, b, k * 1.3))
        q.parent = g
        kit.ball("Cake", skin, shape, 56, 30, parent=q)
        verts, faces = [], []
        for _ in range(120):
            t, d = rng.uniform(0, 6.283), rng.random() ** .5 * .90
            v = Vector((d * math.cos(t), d * math.sin(t), math.sqrt(1 - d * d)))
            at, way = shape(v), Vector((v.x * .5, v.y * .5, 1)).normalized()
            s = Vector((math.cos(t * 7), math.sin(t * 7), 0))
            s = (s - way * s.dot(way)).normalized()
            e, i = way.cross(s), len(verts)
            verts += [at + s * .00175, at + e * .00095 - s * .0004, at - s * .00135, at - e * .00095 - s * .0004, at + way * .0007]
            faces += [(i, i + 1, i + 4), (i + 1, i + 2, i + 4), (i + 2, i + 3, i + 4), (i + 3, i, i + 4)]
        mesh("Sesame", verts, faces, seed, smooth=False, parent=q)
    return g


def cone(loc, turn, tilt, size=.021):
    """Of the pine of this mountain: short and wide, open. Its scales go round in spirals."""
    g = kit.empty(loc, (tilt, 0, turn))

    def look(n):
        v = n.split(n.coord("UV"))[1]
        c = n.mix(n.noise(n.coord(), 300, 3), (.13, .070, .035), (.24, .140, .075))
        return dict(color=n.mix(n.smooth(v, .66, .92), c, (.36, .245, .150)), rough=.75)
    m = material("Cone", look)
    kit.ball("Core", m, lambda v: Vector((v.x * size * .5, v.y * size * .5, (v.z + .1) * size)), 20, 14, parent=g)
    for k in range(74):
        t = (k + .5) / 74
        a, h = k * 2.39996, (-.75 + 1.95 * t) * size
        reach = size * (1.12 * math.sin(math.pi * (.16 + .80 * t)) ** .8)
        rise = -.35 + 1.25 * t
        wide = size * .36 * (1 - .45 * t)

        def scale(u, v, a=a, h=h, reach=reach, rise=rise, wide=wide):
            w = wide * (.35 + .65 * v) * (1 - .35 * max(0, v - .8) / .2) * (u - .5) * 2
            d = reach * (.30 + .70 * v)
            z = h + rise * reach * .55 * v + .0016 * (1 - (2 * u - 1) ** 2) * v + .0012 * max(0, v - .8) * 5
            return d * math.cos(a) - w * math.sin(a), d * math.sin(a) + w * math.cos(a), z
        kit.sheet("Scale", m, 4, 5, scale, parent=g, thickness=.0009)
    bpy.context.view_layer.update()
    return g


def sprig(a, b, seed=1, count=150):
    """A twig that the wind has broken off, with needles two by two."""
    rng = random.Random(seed)
    a, b = Vector(a), Vector(b)
    at = lambda t: a.lerp(b, t) + Vector((0, 0, .004 + .010 * math.sin(math.pi * t)))
    tube("Twig", [at(k / 6) + Vector((rng.uniform(-.002, .002), rng.uniform(-.002, .002), 0)) for k in range(7)], lambda t: .0026 * (1 - .5 * t), material("Twig", color=(.17, .095, .050), rough=.9), 4, 8)
    green = material("Needles", lambda n: dict(color=n.mix(n.random(), (.030, .095, .028), (.085, .190, .045)), rough=.5))
    verts, faces, along = [], [], (b - a).normalized()
    for k in range(count):
        t = .30 + .70 * rng.random() ** .8
        o, r = at(t), rng.uniform(.026, .042)
        q = rng.uniform(0, 6.283)
        side = Vector((-along.y, along.x, 0)) * math.cos(q) + Vector((0, 0, 1)) * abs(math.sin(q)) * .55
        for s in (-.05, .05):
            way = (along * rng.uniform(.55, 1.1) + side + Vector((s, -s, 0))).normalized()
            tip = o + way * r
            tip.z = max(.0006, tip.z - .008 * rng.random())
            w, i = way.cross(Vector((0, 0, 1))).normalized() * .00050, len(verts)
            verts += [o - w, o + w, o.lerp(tip, .6) + w * .9 + Vector((0, 0, .0012)), o.lerp(tip, .6) - w * .9 + Vector((0, 0, .0012)), tip]
            faces += [(i, i + 1, i + 2, i + 3), (i + 3, i + 2, i + 4)]
    mesh("Needles", verts, faces, green, smooth=False)


def stick(a, b):
    """Bamboo, to lean on along ten thousand steps."""
    a, b = Vector(a), Vector(b)

    def look(n):
        p = n.coord()
        c = n.mix(n.noise(n.vmath("MULTIPLY", p, (8, 8, 8)), 9, 4), (.44, .28, .105), (.62, .44, .19))
        return dict(color=n.mix(n.smooth(n.noise(p, 40, 4), .62, .72, 0, .6), c, (.20, .115, .045)), rough=.32, coat=.3)
    joints, steps = 6, 60
    tube("Stick", [a.lerp(b, k / steps) for k in range(steps + 1)], lambda t: .0098 * (1 + .16 * math.exp(-((t * joints % 1 - .5) / .030) ** 2)), material("Bamboo", look), 1, 24)


def place():
    from world import P, spare, table
    bake.DARK.add("summit")
    bake.TEXELS.update(flask=2048, lid=1024, torch=1024, cakes=2048, pines=2048, stick=1024)
    bake.BUDGET.update(flask=14000, lid=12000, torch=12000, cakes=20000, pines=30000, stick=5000)
    bake.PROJECTED.update({"pines"})
    # in the game it is drawn from the two pictures that `view` has made
    light, kind = (np.load(os.path.join(OUT, "summit-%s.npy" % k)).astype(np.float32) for k in ("light", "kind"))
    back = np.full((64, 160, 3), .02, np.float32)
    # the sun comes up behind the left end: it is low, and what stands there throws its shadow to the right and a little nearer
    lit = dict(azimuth=106, elevation=33, strength=6.6, color=(1.0, .74, .48), angle=1.4, leaves=0)
    kit.world_hdri("snowy_park_01", "4k", .66, turn=70, clamp=3.0, saturation=.5, tint=(.86, .95, 1.12))
    kit.sun(**{k: v for k, v in lit.items() if k != "leaves"})
    groups = {"table": table(stone(), worn=2.4)}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
        for o in groups[name]:
            if not o.data.uv_layers:
                o.data.uv_layers.new(name="UVMap")
    group("flask", lambda: flask(P(44.5, -27.0)))
    group("lid", lambda: lid(P(35.0, -19.5), math.radians(-150)))
    group("torch", lambda: torch(P(-40.5, -28.6, 1.85), P(-27.5, -29.6, 1.85)))
    group("cakes", lambda: cakes(P(-44.5, -20.0)))

    def pines():
        cone(P(37.5, -13.5, 1.9), .5, 1.25)
        cone(P(41.8, -10.6, 1.7), 2.6, 1.45, .0185)
        sprig(P(47.0, -16.5), P(34.0, -9.0), 2)
        sprig(P(-50.0, -9.5), P(-39.5, -5.5), 5, 110)
    group("pines", pines)
    group("stick", lambda: stick(P(57, -30, 1.1), P(45, 17, 1.1)))

    nut = kit.ball("nut", material("Pine nut", lambda n: dict(color=n.mix(n.noise(n.coord(), 260, 4), (.15, .070, .030), (.30, .165, .080)), rough=.45)), lambda v: Vector((v.x * .0062 * (1 - .25 * v.x), v.y * .0036, v.z * .0034)), 20, 12)
    import things
    groups["spare"] = spare(nut, things.leaf(P(0, 0), 0, "LeafSet006", (1, 0), .050, .8, .5, 3, .7))
    lit["sky"] = dict(distance=150, span=behind.placed(), picture=lambda sky: back, keep=True, layers={"light": light, "kind": kind})
    return groups, lit


def view():
    a = argparse.ArgumentParser()
    a.add_argument("--samples", type=int, default=96)
    a.add_argument("--size", type=float, default=1.0)
    a = a.parse_args(sys.argv[sys.argv.index("--") + 1:])
    behind.WIDE, behind.FAR = round(3072 * a.size / 4) * 4, 20000
    kit.reset()
    scene = kit.engine(a.samples)
    scene.cycles.volume_bounces = 5
    scene.cycles.max_bounces = 8
    land()
    water = sea()
    shot = lambda samples: behind.shot(samples, 0, 0.0)
    gray = lambda c: c[..., :3] @ np.array((.3, .5, .2), np.float32)
    scene.render.film_transparent = True
    kit.world_color((1, 1, 1), 1.0)
    sky = gray(shot(a.samples))
    print("SKY", sky.shape, flush=True)
    kit.world_color((0, 0, 0), 0)
    lamp = kit.sun(**SUN)
    sun = gray(shot(a.samples))
    print("SUN", float(np.quantile(sun, .99)), flush=True)
    for o in [o for o in bpy.data.objects if o.type == "LIGHT"] + [water]:
        bpy.data.objects.remove(o)
    scene.render.film_transparent = False
    sea(True)
    few = max(16, a.samples // 4)
    only_light(lambda name: (0, 0, 0))
    kit.world_color((1, 1, 1), 1.0)
    clear = gray(shot(few))
    kit.world_color((0, 0, 0), 0)
    only_light(lambda name: (1, 1, 1) if name.startswith(("Pine", "Trunk", "Bough")) else (0, 0, 0))
    wood = gray(shot(few))

    only_light(lambda name: (1, 1, 1))
    firm = gray(shot(few))

    def near(n):
        away = n.vmath("LENGTH", n.add("ShaderNodeNewGeometry").outputs["Position"])
        return n.vmath("MULTIPLY", (1, 1, 1), n.join(*(n.math("EXPONENT", n.math("DIVIDE", away, -3600)),) * 3))
    only_light(lambda name: near)
    close = gray(shot(few))
    solid = np.clip(1 - clear, 0, 1)
    light = np.stack([sky, sun, firm], -1)
    kind = np.stack([wood, close, clear], -1)
    for name, x in (("light", light), ("kind", kind)):
        np.save(os.path.join(OUT, "summit-%s.npy" % name), np.concatenate([x, np.ones_like(x[..., :1])], -1).astype(np.float16))
    print("VIEW", light.shape, "sky %.2f sun %.2f" % (np.quantile(sky, .98), np.quantile(sun, .98)))


if __name__ == "__main__":
    view()
