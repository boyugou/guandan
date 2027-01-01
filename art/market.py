"""Late at a stall: crayfish, beer and skewers on a table of steel that shows the signs of the street. That is made by behind.py."""
import math
import os
import random

import bpy
import numpy as np
from mathutils import Vector, noise

import bake
import behind
import kit
import things as T
from kit import area, ball, lathe, material, mesh, sheet, tube, world_hdri
from train import printed

RED = (.42, .014, .007)


def steel():
    """Brushed along its length, and wiped with a wet cloth ten thousand times."""
    def build(n):
        p = n.coord()
        brush = n.noise(n.vmath("MULTIPLY", p, (5, 900, 1)), 1, 4, .6)
        wide = n.noise(n.vmath("MULTIPLY", p, (1.2, 46, 1)), 1, 4, .6)
        smear = n.noise(n.vmath("ADD", p, n.vmath("MULTIPLY", n.noise(p, 5, 3, color=True), (.08, .05, 0))), 6.5, 5, .62)
        lines = None
        for k, (turn, gap) in enumerate(((.5, 31), (-.35, 23), (1.15, 17), (-1.0, 27), (.1, 37))):
            q = n.mapping(p, loc=(k * .37, k * .71, 0), rot=(0, 0, turn), scale=(3.1, gap, 1))
            v = n.noise(q, 1.0, 1)
            on = n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", v, .5)), .0024, .0006)
            on = n.math("MULTIPLY", on, n.smooth(n.noise(q, .5, 2), .50, .60))
            lines = on if lines is None else n.math("MAXIMUM", lines, on)
        c = n.mix(n.smooth(brush, .3, .7), (.205, .215, .235), (.33, .34, .365))
        c = n.mix(n.smooth(wide, .35, .7, 0, .35), c, (.15, .158, .175))
        c = n.mix(n.math("MULTIPLY", lines, .28), c, (.62, .63, .65))
        rough = n.smooth(smear, .36, .68, .19, .37)
        h = n.math("ADD", n.math("MULTIPLY", brush, .5), n.math("MULTIPLY", lines, -1.0))
        return dict(color=c, metal=.82, rough=n.math("ADD", rough, n.smooth(brush, .3, .7, -.03, .05)), normal=n.bump(h, .0003, .35, n.bump(n.noise(p, 2.2, 2), .012, .12)))
    return material("Steel", build)


@T.once
def shell():
    """Cooked red, in a glaze of oil and thirteen spices."""
    def build(n):
        p = n.coord()
        c = n.mix(n.smooth(n.noise(p, 130, 4), .35, .7), RED, (.66, .060, .012))
        c = n.mix(n.smooth(n.noise(p, 420, 3), .60, .72, 0, .7), c, (.14, .006, .004))
        c = n.mix(n.math("MULTIPLY", n.random(), .25), c, (.80, .13, .02))
        return dict(color=c, rough=.34, coat=.9, coat_rough=.07, sss=.12, sss_radius=(1, .2, .1), sss_scale=.003, normal=n.bump(n.noise(p, 900, 3), .0004, .6))
    return material("Shell", build)


def crayfish(seed=0, curl=1.0):
    """One of them, some 8 cm long, head towards +x. Its parts are one mesh, so that a heap of them stays cheap."""
    rng = random.Random(seed)
    m, black = shell(), material("Eye", color=(.006, .005, .005), rough=.12)
    parts = []
    add = lambda o: parts.append(o) or o

    def back(v):
        nose = max(0, v.x) ** 3
        groove = .05 * math.exp(-((v.x + .05 - .25 * abs(v.y)) / .05) ** 2)
        return Vector((v.x * .0205 + nose * .004, v.y * .0098 * (1 - .38 * nose) * (1 - groove), v.z * .0092 * (1 - .30 * nose) * (1 - groove)))
    add(ball("Carapace", m, back, 44, 28)).location = (.006, 0, .011)
    add(tube("Rostrum", [(.024, 0, .0135), (.031, 0, .0150), (.0355, 0, .0150)], lambda t: .0026 * (1 - .9 * t), m, 4, 8))
    # the tail, curled under
    x, z, a = -.0135, .0108, math.pi
    for k in range(6):
        r = .0092 - k * .00085
        o = add(ball("Ring", m, lambda v, r=r: Vector((v.x * .0062, v.y * r, v.z * r * .92 if v.z > 0 else v.z * r * .5)), 28, 18))
        o.location, o.rotation_euler = (x, 0, z), (0, -(a - math.pi), 0)
        a += .30 * curl
        x, z = x + math.cos(a) * .0071, z + math.sin(a) * .0071
    for k in range(5):       # the fan at its end
        b = (k - 2) * .42

        def fin(u, v, b=b):
            w = math.sin(min(1, .25 + .75 * v) * math.pi * .92) ** .5 * .0042
            d, s = .003 + .0125 * v, (u - .5) * 2 * w
            f, side = d * math.cos(b) - s * math.sin(b), d * math.sin(b) + s * math.cos(b)
            return x + math.cos(a) * f, side, z + math.sin(a) * f + .0012 * (1 - (2 * u - 1) ** 2)
        add(sheet("Fan", m, 6, 6, fin, thickness=.0006))
    for s in (-1, 1):
        # arm and claw
        reach, up = rng.uniform(.8, 1.15), rng.uniform(-.002, .008)
        p = [(.014, s * .008, .009), (.020, s * .019, .012 + up), (.032 * reach, s * .0235, .011 + up)]
        add(tube("Arm", p, lambda t: .0024 + .0012 * t, m, 5, 10))
        e = Vector(p[-1])
        d = Vector((1, -s * rng.uniform(.0, .5), rng.uniform(-.15, .15))).normalized()
        side = Vector((0, 0, 1)).cross(d).normalized()
        q = d.to_track_quat("X", "Z")
        palm = add(ball("Palm", m, lambda v: Vector((v.x * .0105, v.y * .0062 * (1 - .15 * v.x), v.z * .0042)), 24, 16))
        palm.location, palm.rotation_mode, palm.rotation_quaternion = e + d * .0085, "QUATERNION", q
        gape = rng.uniform(.0012, .0034)
        for f, thick in ((1, .0030), (-1, .0024)):
            o = e + d * .0165 + side * f * .0030
            add(tube("Finger", [o, o + d * .007 + side * f * gape * 1.3, o + d * .0155 + side * f * gape * .1], lambda t, k=thick: k * (1 - .86 * t ** 1.5), m, 5, 9))
        for k in range(4):   # legs
            bx, sp = .011 - k * .0062, rng.uniform(.9, 1.2)
            add(tube("Leg", [(bx, s * .007, .007), (bx + .003 - k * .002, s * .0165 * sp, .0115), (bx + .005 - k * .004, s * .0245 * sp, .002 + rng.uniform(0, .004))], lambda t: .0011 * (1 - .65 * t), m, 4, 6))
        tip = (.075 * rng.uniform(.75, 1.1), s * rng.uniform(.015, .05), rng.uniform(.004, .024))
        add(tube("Feeler", [(.029, s * .003, .0135), (.044, s * .011, .021), tip], lambda t: .00052 * (1 - .6 * t), m, 7, 5))
        add(ball("Eye", black, lambda v: v * .0017, 10, 8)).location = (.0265, s * .0050, .0158)
    bake.select(parts)
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.name = "Crayfish"
    return o


def basin(loc, radius=.085, height=.042):
    """A basin of them, in broth with chillies, garlic and coriander."""
    g = kit.empty(loc)
    r, h = radius, height
    white = material("Enamel", lambda n: dict(color=n.mix(n.smooth(n.split(n.coord())[2], h - .0035, h - .0028), (.66, .655, .62), (.012, .035, .115)), rough=.16, coat=.5, coat_rough=.05))
    lathe("Basin", [(0, .003), (r * .60, .003), (r * .63, 0), (r * .67, .001), (r * .80, h * .40), (r * .90, h * .80), (r * .96, h * .95), (r * 1.06, h), (r * 1.07, h + .0015), (r * 1.05, h + .0022), (r * .945, h + .0008), (r * .875, h * .80), (r * .775, h * .42), (r * .62, .0055), (0, .0055)], white, 4, 128, parent=g)
    broth = material("Broth", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 90, 4), .45, .6), (.30, .030, .006), (.60, .12, .012)), rough=.06, coat=1, coat_rough=.03, normal=n.bump(n.noise(n.coord(), 120, 3), .0012, .5)))
    T.disc("Broth", r * .84, h * .70, broth, g)
    rng = random.Random(4)
    forms = [crayfish(k, c) for k, c in ((1, 1.0), (2, 1.25), (3, .75))]
    spots = [(.052, a, h * .78, .25) for a in np.arange(0, 6.28, 6.28 / 6)] + [(.026, a + .4, h * 1.10, .1) for a in np.arange(0, 6.28, 6.28 / 4)] + [(.024, 1.2, h * 1.50, -.1), (.022, 3.9, h * 1.52, .1), (.002, .3, h * 1.90, 0)]
    for k, (d, a, z, lean) in enumerate(spots):
        o = kit.copy(forms[k % 3], (d * math.cos(a), d * math.sin(a), z - .004), (rng.uniform(-.35, .35), lean + rng.uniform(-.25, .25), a + rng.choice((0, 1.2, -1.1, 2.6)) + rng.uniform(-.3, .3)), rng.uniform(1.20, 1.38))
        o.parent = g
    for o in forms:
        bpy.data.objects.remove(o)
    chili = material("Chilli", lambda n: dict(color=n.mix(n.random(), (.26, .008, .005), (.50, .030, .010)), rough=.22, coat=.6))
    green = material("Coriander", lambda n: dict(color=n.mix(n.random(), (.040, .140, .018), (.11, .26, .035)), rough=.45))
    garlic = material("Garlic", color=(.74, .60, .36), rough=.4, sss=.3, sss_scale=.003)
    top = lambda d: h * (1.95 - 1.15 * (d / .07) ** 1.3) + .012
    for _ in range(15):
        d, a = rng.uniform(.0, .066), rng.uniform(0, 6.28)
        q, c = rng.uniform(0, 6.28), Vector((d * math.cos(a), d * math.sin(a), top(d)))
        l = rng.uniform(.009, .016)
        tube("Chilli", [c - Vector((math.cos(q), math.sin(q), .25)) * l, c, c + Vector((math.cos(q + .5), math.sin(q + .5), -.3)) * l], lambda t: .0029 * math.sin(min(1, t * .86 + .14) * math.pi) ** .6, chili, 5, 9, parent=g)
    for _ in range(26):
        d, a = rng.uniform(.0, .074), rng.uniform(0, 6.28)
        o = ball("Garlic", garlic, lambda v: Vector((v.x * .0026, v.y * .0020, v.z * .0016)), 8, 6, parent=g)
        o.location = (d * math.cos(a), d * math.sin(a), top(d) - .002)
    for _ in range(34):
        d, a, q = rng.uniform(.0, .060), rng.uniform(0, 6.28), rng.uniform(0, 6.28)
        c = Vector((d * math.cos(a), d * math.sin(a), top(d) + .002))
        s = rng.uniform(.004, .0075)
        sheet("Leaf", green, 5, 5, lambda u, v: c + Vector((((u - .5) * math.cos(q) - v * math.sin(q)) * s * (1.2 + .4 * math.sin(v * 9)), ((u - .5) * math.sin(q) + v * math.cos(q)) * s * 1.5, .002 * math.sin(u * 3 + v * 2 + q))), parent=g)
    return g


def beer_bottle(loc, turn=0.0, h=.235, full=.62):
    g = kit.empty(loc, (0, 0, turn))
    r = .0315
    wall = [(r - .006, .0012), (r - .001, .0025), (r, .008), (r, .03), (r, .100), (r, .138), (r - .004, .158), (r - .0145, .186), (.0135, .204), (.0128, .222), (.0146, .2235), (.0146, .229), (.0132, .2305), (.0132, h)]
    green = T.glass((.12, .46, .13), .55)
    lathe("Bottle", [(0, .003)] + wall + [(.0105, h - .0004), (.0100, .222), (.0108, .204), (r - .0172, .186), (r - .0066, .158), (r - .0028, .138), (r - .0028, .008), (0, .0062)], green, 4, 96, parent=g)
    lathe("Beer", [(0, .0064), (r - .0031, .0084), (r - .0031, h * full), (0, h * full)], material("Lager", color=(.42, .30, .03), rough=.03, trans=.8, ior=1.34), 4, 80, parent=g, sharp=True)
    label = material("Label", lambda n: dict(color=n.mix(n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", n.split(n.coord())[2], .084)), .0225, .0230), (.74, .70, .58), (.50, .020, .014)), rough=.42))
    lathe("Label", [(r + .0002, .054), (r + .0005, .0545), (r + .0005, .1135), (r + .0002, .114)], label, 2, 96, parent=g)
    printed("冰啤", .0300, (-92, .084), r + .0005, material("Red ink", color=(.50, .016, .012), rough=.4), parent=g)
    return g


def beer_glass(loc, r=.034, h=.098):
    """Just poured."""
    g = kit.empty(loc)
    lathe("Glass", [(0, .006), (r * .72, .006), (r * .76, 0), (r * .80, .001), (r * .84, .010), (r * .92, h * .5), (r, h - .001), (r - .0008, h), (r - .0020, h - .001), (r * .92 - .0022, h * .5), (r * .84 - .0024, .014), (0, .012)], T.glass((1, 1, 1), .9), 4, 112, parent=g)
    lager = material("Beer", lambda n: dict(color=n.mix(n.smooth(n.voronoi(n.coord(), 480), .12, .2), (1.0, .72, .20), (.95, .47, .035)), rough=.05, trans=.35, ior=1.34, sss=.9, sss_radius=(1, .6, .12), sss_scale=.03))
    lathe("Beer", [(0, .0125), (r * .84 - .0027, .0142), (r * .92 - .0025, h * .5), (r - .0029, h * .80), (0, h * .80)], lager, 4, 96, parent=g)
    foam = material("Foam", lambda n: dict(color=(.90, .84, .68), rough=.7, sss=.6, sss_scale=.008, normal=n.bump(n.voronoi(n.coord(), 620), .0010, .7)))
    lathe("Foam", [(0, h * .795), (r - .0028, h * .795), (r - .0024, h - .002), (r - .0008, h + .0018), (r * .90, h + .0042), (r * .6, h + .0060), (0, h + .0064)], foam, 4, 96, parent=g, wobble=.03)
    drops = T.glass((1, 1, 1), 1.0)
    rng = random.Random(3)
    for _ in range(90):      # it is a warm night
        a, z = rng.uniform(math.pi * 1.0, math.pi * 2.0), rng.uniform(.010, h * .84)
        q = r * (.84 + .16 * z / h) + .0001
        s = rng.uniform(.0004, .0013)
        o = ball("Drop", drops, lambda v: Vector((v.x * s, v.y * s, v.z * s * (1.25 if v.z < 0 else .9))), 8, 6, parent=g)
        o.location = (q * math.cos(a), q * math.sin(a), z)
    return g


def skewers(loc, turn=0.0):
    """Mutton from the coals, with cumin and chilli, on a tin tray."""
    g = kit.empty(loc, (0, 0, turn))
    tin = material("Tin", lambda n: dict(color=(.56, .57, .58), metal=1, rough=n.smooth(n.noise(n.coord(), 90, 5), .3, .7, .2, .42)))
    from train import rounded
    w, d, h = .100, .062, .014

    def loop(k, z):
        return [(x, y, z) for x, y in rounded(-w + k, w - k, -d + k, d - k, max(.003, .018 - k), 7)]
    loops = [loop(.012, .0005), loop(.006, .004), loop(.001, h - .001), loop(-.002, h), loop(-.002, h + .0008), loop(.002, h - .0002), loop(.007, .005), loop(.0125, .0022)]
    n = len(loops[0])
    faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(loops) - 1) for i in range(n)]
    faces += [tuple(range(n))[::-1], tuple(range((len(loops) - 1) * n, len(loops) * n))]
    kit.outward(mesh("Tray", [q for l in loops for q in l], faces, tin, parent=g))

    def roast(n):
        p = n.coord()
        c = n.mix(n.smooth(n.noise(p, 95, 5), .32, .68), (.060, .018, .008), (.27, .095, .032))
        c = n.mix(n.smooth(n.noise(p, 900, 2), .62, .70), c, (.52, .050, .012))
        c = n.mix(n.smooth(n.noise(n.vmath("ADD", p, (1, 1, 1)), 700, 2), .65, .72), c, (.42, .28, .10))
        return dict(color=c, rough=.36, coat=.55, coat_rough=.16, sss=.1, sss_scale=.003, normal=n.bump(n.noise(p, 230, 5), .0016, .8))
    meat = material("Mutton", roast)
    cane = material("Stick", lambda n: dict(color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (30, 600, 600)), 1, 3), (.42, .26, .10), (.66, .46, .22)), rough=.6))
    rng = random.Random(9)
    for k in range(6):
        y, q, z = -.040 + k * .0158, rng.uniform(-.07, .07), .0115 + (.006 if k % 2 else 0)
        e = kit.empty((0, y, z), (0, 0, q))
        e.parent = g
        tube("Stick", [(-.085, 0, .0005), (.05, .0, .002), (.172, 0, .007)], lambda t: .0015, cane, 3, 8, parent=e)
        for i in range(5):
            s = rng.uniform(.0085, .0105)
            o = ball("Meat", meat, lambda v, i=i, k=k: Vector(tuple(math.copysign(abs(c) ** .62, c) for c in v)) * (1 + .30 * noise.noise(v * 1.5 + Vector((i * 2.3, k * 1.7, 0)))) * s, 20, 14, parent=e)
            o.scale = (.95, .86, .78)
            o.location, o.rotation_euler = (-.078 + i * .0205, rng.uniform(-.001, .001), rng.uniform(-.001, .002)), (rng.uniform(-.4, .4), rng.uniform(-.2, .2), rng.uniform(-.3, .3))
    return g


def soy_pod(loc, turn=0.0, seed=0, scale=1.0):
    """毛豆, boiled in the pod."""
    rng = random.Random(seed)
    n, bend = rng.choice((2, 3, 3)), rng.uniform(-.004, .004)
    skin = T.once(lambda: material("Pod", lambda n: dict(color=n.mix(n.noise(n.coord(), 160, 4), (.085, .185, .022), (.20, .32, .060)), rough=.42, sss=.25, sss_radius=(.5, 1, .2), sss_scale=.003, normal=n.bump(n.noise(n.coord(), 600, 3), .0005, .6))))()

    def shape(v):
        x = v.x * .027
        k = sum(math.exp(-((x - (i - (n - 1) / 2) * .0150) / .0058) ** 2) for i in range(n))
        end = max(0, 1 - abs(v.x) ** 3) ** .5
        m = math.hypot(v.y, v.z) or 1
        return Vector((x, v.y / m * (.0042 + .0028 * k) * end + bend * (x / .027) ** 2, v.z / m * (.0026 + .0036 * k) * end))
    o = ball("Pod", skin, lambda v: shape(Vector((math.copysign(abs(v.z) ** .9, v.z), v.x, v.y))), 20, 44)
    o.location, o.rotation_euler, o.scale = Vector(loc) + Vector((0, 0, .0058 * scale)), (rng.uniform(-.4, .4), 0, turn), (scale,) * 3
    return o


def wet(rng):
    """Rings and drops of beer, where a glass has stood."""
    from world import P
    water = T.glass((1, 1, 1), 1.0)
    for x, z, r in ((-20.5, -25.0, 3.3), (30.0, -22.5, 3.1)):
        for k in range(46):
            a = k / 46 * 2 * math.pi
            if noise.noise(Vector((math.cos(a) * 1.4, math.sin(a) * 1.4, x))) < -.12:
                continue
            s = rng.uniform(.10, .24)
            o = ball("Ring", water, lambda v: Vector((v.x * s, v.y * s, max(0, v.z) * .07)) / 100, 10, 6)
            o.location = P(x + r * math.cos(a), z + r * math.sin(a), .0)
    for _ in range(36):
        x, z, s = rng.gauss(-24, 5), rng.gauss(-24, 3.4), rng.uniform(.05, .28)
        o = ball("Drop", water, lambda v: Vector((v.x * s, v.y * s, max(0, v.z) * s * .36)) / 100, 12, 7)
        o.location = P(x, z)


def place():
    from world import P, spare, table
    bake.TEXELS.update(basin=2048, bottles=2048, beer=1024, skewers=2048, pods=1024, wet=1024)
    bake.BUDGET.update(basin=90000, bottles=22000, beer=22000, skewers=30000, pods=14000, wet=9000)
    bake.PROJECTED.update({"wet"})
    bake.DARK.add("market")
    back = np.load(os.path.join(kit.OUT, "market-back.npy")).astype(np.float32)
    lit = np.load(os.path.join(kit.OUT, "market-neon.npy")).astype(np.float32)
    at = (-30, 64, 6)          # a bare bulb over the table, out of the picture
    power, color = 7.4, (1.0, .925, .81)
    world_hdri("hansaplatz", "4k", .10, turn=90, clamp=12.0, saturation=.7, tint=(.62, .66, 1.25))
    bulbs = [area(P(at[0], at[2], at[1]), P(2, -6), .055, power, color, spread=150) for _ in range(2)]
    # the signs of the street, as large soft lights from behind: pink from the left, blue from the right
    for x, y, z, w, h, p, c in ((-88, 40, -96, 70, 26, 5.6, (1.0, .07, .36)), (84, 44, -92, 70, 26, 6.2, (.05, .50, 1.0)), (5, 62, -120, 60, 14, 4.0, (1.0, .50, .12))):
        o = area(P(x, z, y), P(x * .1, -14), w / 100, p, c, h / 100)
        o.visible_camera = False
    groups = {"table": table(steel(), straight=True)}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    rng = random.Random(12)
    group("basin", lambda: basin(P(16.0, -27.0)))
    group("bottles", lambda: (beer_bottle(P(37, -25.5), math.radians(-34)), beer_bottle(P(45.5, -29.5), math.radians(-62), full=.30)))
    group("beer", lambda: beer_glass(P(-15, -27.5)))
    group("skewers", lambda: skewers(P(-43, -19.5), math.radians(24)))

    def pods():
        for k, (x, z, a) in enumerate(((34.5, -9.5, .5), (38.2, -8.2, -.7), (41.0, -11.4, 1.3), (36.0, -5.4, 2.0), (43.0, -7.0, .1), (38.6, -12.6, 2.6))):
            soy_pod(P(x, z), a, k, 1.05)
        o = crayfish(5, .9)     # one that got away
        o.location, o.rotation_euler = P(-37.5, -5.5), (0, 0, math.radians(-38))
    group("pods", pods)
    group("wet", lambda: wet(rng))
    groups["spare"] = spare(ball("seed", material("Bean", color=(.18, .34, .05), rough=.35), lambda v: Vector((v.x * .0062, v.y * .0048, v.z * .0044)), 20, 12), T.nut_half(P(0, 0), 0))
    groups["spare"][1].name = "leaf"
    # Glass and shells sparkle in the bulb. In the steel it would be a white blot where one's own cards lie.
    for bulb, name, linked in zip(bulbs, ("but the table", "the table"), ("EXCLUDE", "INCLUDE")):
        only = bpy.data.collections.new(name)
        for o in groups["table"]:
            only.objects.link(o)
        bulb.light_linking.receiver_collection = only
        for item in only.collection_objects:
            item.light_linking.link_state = linked
    bulbs[1].visible_glossy = False
    d = Vector(at).normalized()
    dist = Vector(at).length / 100
    light = dict(azimuth=math.degrees(math.atan2(-d.x, -d.z)), elevation=math.degrees(math.asin(d.y)), strength=power / math.pi / dist ** 2, color=color, angle=5.0, leaves=0,
                 sky=dict(distance=150, span=behind.placed(), picture=lambda sky: back, keep=True, mirror=True, layers={"neon": np.concatenate([lit, np.ones_like(lit[..., :1])], -1)}))
    return groups, light
