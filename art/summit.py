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
SUN = dict(azimuth=47, elevation=13, strength=math.pi, color=(1, 1, 1), angle=2.5)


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


def pine(rng, x, y, z, h, bark, green, way=1, out=.5):
    """One that grows from a crack: a bent trunk, bare below, and four or five flat storeys that all reach to one side."""
    at = lambda t: Vector((x + way * h * out * .55 * t ** 1.4, y, z + h * t))
    tube("Trunk", [Vector((x - way * h * .08, y, z - .2 * h))] + [at(t / 5) for t in range(6)], lambda t: h * .062 * (1 - .66 * t), bark, 3, 7)
    verts, faces = [], []
    for k, t in enumerate((.42, .58, .72, .86, 1.0)):
        if k == 0 and rng.random() < .4:
            continue
        r = h * (.44 - .26 * k / 4) * rng.uniform(.85, 1.15)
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
    for (x, y, z, w), h, way in zip(top[::9], (30, 24, 21, 22), (1, -1, 1, -1)):
        pine(rng, x, y, z, h, bark, green, way)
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
            for x, y, z, w in sorted(hs, key=lambda h: -h[2])[::11][:3]:
                pine(rng, x, y, z, rng.uniform(24, 32), bark, green, rng.choice((-1, -1, 1)))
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
    """Granite, cut by hand: coarse crystals of grey, white and black, lichen in rings, smooth where people lean."""
    def build(n):
        p = n.coord()
        c = n.mix(n.noise(p, 3.2, 5, .6), (.190, .182, .170), (.275, .262, .242))
        cells = n.voronoi(p, 780, out="Color")
        r, g, b = n.split(cells)
        c = n.mix(n.smooth(r, .72, .90, 0, .34), c, (.40, .385, .36))
        c = n.mix(n.smooth(g, .84, .93, 0, .50), c, (.075, .073, .073))
        c = n.mix(n.smooth(b, .72, .90, 0, .26), c, (.31, .225, .18))
        lichen = n.math("MULTIPLY", n.smooth(n.noise(p, 7.5, 5, .7), .60, .66), n.smooth(n.noise(p, 90, 3), .38, .55))
        c = n.mix(n.math("MULTIPLY", lichen, .55), c, (.24, .27, .18))
        worn = n.smooth(n.noise(p, 2.4, 3), .42, .62)
        pits = n.math("ADD", n.noise(p, 210, 4, .7), n.math("MULTIPLY", n.noise(p, 26, 4), 1.4))
        return dict(color=c, rough=n.mix(worn, (.72,) * 3, (.46,) * 3), spec=.4, normal=n.bump(pits, .0016, .7))
    return material("Stone", build)


def place():
    from world import table
    bake.DARK.add("summit")
    # in the game it is drawn from the two pictures that `view` has made
    light, kind = (np.load(os.path.join(OUT, "summit-%s.npy" % k)).astype(np.float32) for k in ("light", "kind"))
    back = np.full((64, 160, 3), .02, np.float32)
    lit = dict(azimuth=58, elevation=27, strength=6.5, color=(1.0, .74, .48), angle=1.2, leaves=0)
    kit.world_hdri("snowy_park_01", "4k", .62, turn=70, clamp=3.0, saturation=.5, tint=(.86, .95, 1.12))
    kit.sun(**{k: v for k, v in lit.items() if k != "leaves"})
    groups = {"table": table(stone())}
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
