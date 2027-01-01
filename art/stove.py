"""Tea by a little clay stove on the veranda, while it snows in the yard. The yard is made by behind.py."""
import math
import os
import random

import bpy
import numpy as np
from mathutils import Vector, noise

import bake
import behind
import kit
import places
import things as T
from kit import area, ball, lathe, material, mesh, sheet, tube, world_hdri


def planks():
    """Boards that have seen many winters: grey, with the brown still under it."""
    def tone(n, c):
        p = n.coord()
        c = n.hsv(c, hue=.495, sat=.95, val=.60)
        c = n.mix(.25, c, (.098, .066, .046))
        frost = n.smooth(n.noise(n.vmath("MULTIPLY", p, (1, 2, 1)), 3.4, 6, .62), .45, .78, 0, .24)
        return n.mix(frost, c, (.185, .185, .195))

    def extra(n, out):
        damp = n.smooth(n.noise(n.coord(), 3.1, 5, .6), .42, .62)
        return dict(rough=n.mix(damp, (.62,) * 3, (.27,) * 3), spec=.5)
    return places.photo("weathered_brown_planks", "4k", 1.5, (.22, .11), 90, tone, bump=.003, rough=(.35, .95), normal=1.0, extra=extra)


@T.once
def snow():
    def build(n):
        p = n.coord()
        glint = n.smooth(n.noise(p, 1500, 1), .68, .74)
        h = n.math("ADD", n.noise(p, 160, 5, .6), n.math("MULTIPLY", n.noise(p, 900, 2), .35))
        return dict(color=(.84, .87, .92), rough=n.mix(glint, (.72,) * 3, (.12,) * 3), sss=.35, sss_radius=(.6, .8, 1.0), sss_scale=.012, normal=n.bump(h, .0022, .8))
    return material("Snow", build)


def drift():
    """What the wind has blown onto the far edge of the table and into its corners."""
    from world import BACK, P

    def depth(x):
        far = 3.9 + 2.5 * noise.noise(Vector((x * .035, 1, 2))) + .8 * noise.noise(Vector((x * .16, 7, 2)))
        side = max(0, abs(x + 4) - 50)
        gap = 2.6 * math.exp(-((x - 17) / 9) ** 2) + 2.2 * math.exp(-((x + 15) / 7) ** 2)       # somebody has wiped here
        return far - gap + .52 * side

    def s(u, v):
        x = -112 + 224 * u
        d = depth(x)
        z = BACK - 1.2 + v * 30
        inside = d - (z - BACK)
        h = 0
        if inside > 0:
            h = min(1, inside / 2.6) ** .55 * (1.0 + .34 * inside ** .55) * (1 + .30 * noise.noise(Vector((x * .12, z * .16, 5))) + .10 * noise.noise(Vector((x * .5, z * .5, 1))))
        fall = max(0, BACK + .9 - z)              # it hangs over the edge a little
        return P(x, z, h - .25 * (inside <= .05) - 1.1 * fall ** 2)
    out = [kit.face_up(sheet("Drift", snow(), 420, 90, s))]
    me = out[0].data
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.z < -.002 and v.co.y < -(BACK + 1) / 100 for v in f.verts)], context="FACES")
    bm.to_mesh(me)
    bm.free()
    rng = random.Random(3)
    for _ in range(70):       # crumbs before it
        x = rng.uniform(-75, 75)
        z = BACK + depth(x) + abs(rng.gauss(0, 1.6)) + .3
        if abs(x) < 27 and z > -27:
            continue
        r = rng.uniform(.05, .26)
        o = ball("Crumb", snow(), lambda v: v * (1 + .3 * noise.noise(v * 1.7 + Vector((x, z, 0)))) * r / 100, 10, 7)
        o.scale.z = .6
        o.location = P(x, z, r * .25)
        out.append(o)
    return out


def coals(rng, center, spread, count, parent, high=.004, strength=1.0):
    def glow(n):
        p = n.coord()
        heat = n.smooth(n.noise(n.vmath("ADD", p, n.join(n.math("MULTIPLY", n.random(), 9), 0, 0)), 75, 4, .6), .36, .66)
        return heat
    m = bpy.data.materials.new("Coal")
    m.use_nodes = True
    n = kit.Nodes(m.node_tree)
    bsdf = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    heat = glow(n)
    n.put(bsdf.inputs["Base Color"], n.mix(heat, (.16, .15, .15), (.03, .02, .02)))
    bsdf.inputs["Roughness"].default_value = .95
    n.put(bsdf.inputs["Emission Color"], n.ramp(heat, [(0, (.10, .004, .0)), (.45, (1.0, .07, .004)), (.8, (1.0, .24, .025)), (1, (1.0, .52, .12))]))
    n.put(bsdf.inputs["Emission Strength"], n.math("MULTIPLY", n.smooth(heat, .15, 1.0), 6.5 * strength))
    for k in range(count):
        a, d = rng.uniform(0, 6.28), rng.random() ** .6
        o = ball("Coal", m, lambda v, k=k: Vector((v.x, v.y * .8, v.z * .75)) * .0115 * (1 + .42 * noise.noise(v * 1.5 + Vector((k * 3.1, 0, 0)))), 18, 12, parent=parent)
        o.location = (center[0] + d * spread[0] * math.cos(a), center[1] + d * spread[1] * math.sin(a), center[2] + rng.uniform(0, high))
        o.rotation_euler = (rng.uniform(0, 6), rng.uniform(0, 6), rng.uniform(0, 6))


def clay_stove(loc, turn=0.0):
    """红泥小火炉: red clay, a mouth that glows, a grate, and on it an iron kettle and fruit."""
    g = kit.empty(loc, (0, 0, turn))

    def clay(n):
        p = n.coord()
        x, y, z = n.split(p)
        c = n.mix(n.noise(p, 24, 6, .62), (.215, .070, .034), (.40, .150, .078))
        soot = n.smooth(n.math("ADD", z, n.math("MULTIPLY", n.noise(p, 30, 4), .03)), .108, .142, 0, .75)
        near = n.vmath("DISTANCE", n.vmath("MULTIPLY", p, (1, 1, 1.0)), (0, -.092, .060))
        mouth = n.smooth(n.math("ADD", near, n.math("MULTIPLY", n.noise(p, 60, 4), .02)), .060, .036, 0, .85)
        c = n.mix(n.math("MAXIMUM", soot, mouth), c, (.022, .014, .012))
        c = n.mix(n.smooth(n.noise(p, 300, 3), .58, .72, 0, .5), c, (.46, .22, .13))
        ring = n.wave(p, 46, 1.5, 3, "Z")
        return dict(color=c, rough=.86, normal=n.bump(n.math("ADD", n.noise(p, 210, 5, .65), n.math("MULTIPLY", ring, .35)), .0016, .8))
    earth = material("Clay", clay)
    body = lathe("Stove", [(0, .006), (.060, .006), (.064, 0), (.070, 0), (.074, .006), (.084, .028), (.0905, .062), (.090, .098), (.085, .118), (.0875, .124), (.0935, .128), (.0945, .136), (.090, .140), (.081, .140), (.0775, .134), (.0765, .112), (.079, .09), (.078, .06), (.068, .030), (0, .026)],
                 earth, 5, 128, parent=None, wobble=.012, seed=2)
    # the mouth: an arch cut out of the front
    pts = [(-.031, .030), (.031, .030)] + [(.031 * math.cos(a), .052 + .030 * math.sin(a)) for a in np.linspace(0, math.pi, 15)]
    n = len(pts)
    cut = kit.outward(mesh("Cut", [(x, -.14, z) for x, z in pts] + [(x, -.045, z) for x, z in pts],
                           [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], earth, smooth=False))
    bpy.context.view_layer.update()
    b = body.modifiers.new("Mouth", "BOOLEAN")
    b.operation, b.object, b.solver = "DIFFERENCE", cut, "EXACT"
    bake.select([body])
    bpy.ops.object.modifier_apply(modifier=b.name)
    bpy.data.objects.remove(cut)
    body.parent = g
    rim = [(x, z) for x, z in pts]
    skin = lambda x, z: -math.sqrt(max(0, .0895 ** 2 - x * x)) - .0012
    tube("Lip", [(x * 1.06, skin(x, z), .030 + (z - .030) * 1.05) for x, z in rim[1:] + rim[:1]], .0042, earth, 4, 12, parent=g)
    for s in (-1, 1):
        tube("Ear", [(s * .088, 0, .118), (s * .106, -.004, .114), (s * .107, -.004, .096), (s * .090, 0, .088)], .0062, earth, 7, 14, parent=g)
    rng = random.Random(6)
    coals(rng, (0, -.030, .034), (.050, .040), 34, g, .012, 1.0)
    coals(rng, (0, 0, .108), (.062, .062), 46, g, .012, .8)
    iron = material("Wire", color=(.10, .095, .09), metal=.9, rough=.42)
    tube("Hoop", [(.118 * math.cos(a), .118 * math.sin(a), .1445) for a in np.linspace(0, 2 * math.pi, 30)], .0021, iron, 3, 8, parent=g)
    for k in range(-7, 8):
        q = k * .0152
        w = math.sqrt(max(0, .118 ** 2 - q * q))
        tube("Wire", [(-w, q, .1445), (w, q, .1445)], .0012, iron, 2, 6, parent=g)
        tube("Wire", [(q, -w, .1462), (q, w, .1462)], .0012, iron, 2, 6, parent=g)
    # the kettle
    cast = material("Iron", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 40, 5), .5, .8, 0, .6), (.030, .029, .030), (.090, .045, .028)), rough=.48, metal=.55,
                                              normal=n.bump(n.noise(n.coord(), 420, 3), .0008, .7)))
    k = kit.empty((-.018, .020, .1475), (0, 0, math.radians(-28)))
    k.parent = g
    lathe("Kettle", [(0, .001), (.040, .001), (.047, .006), (.060, .022), (.0635, .038), (.058, .056), (.042, .069), (.032, .0725), (.0315, .0745), (.029, .0745), (0, .0735)], cast, 6, 112, parent=k)
    lathe("Lid", [(.0300, .0745), (.030, .0765), (.024, .0810), (.010, .0835), (.0052, .0845), (.0048, .0875), (.0078, .0905), (.0074, .0940), (.0035, .0962), (0, .0965)], cast, 5, 80, parent=k)
    tube("Spout", [(.050, 0, .030), (.068, 0, .038), (.078, 0, .054), (.090, 0, .064)], lambda t: .0135 * (1 - t) ** 1.2 + .0056, cast, 10, 24, parent=k)
    tube("Handle", [(.040 * math.cos(a), 0, .068 + .066 * math.sin(a) ** .75) for a in np.linspace(0, math.pi, 13)], .0036, cast, 5, 12, parent=k)
    return g


def on_the_grate(loc, turn):
    from world import P
    g = kit.empty(loc, (0, 0, turn))
    for x, y, r in ((.070, -.058, .0225), (.090, -.008, .0235), (-.082, -.052, .022)):
        m = T.mandarin((x, y, .147), x * 40, r)
        m.parent = g
    for k, (x, y) in enumerate(((.022, -.088), (-.010, -.094), (-.040, -.084), (.046, -.090))):
        p = T.peanut((x, y, .147), k * 1.3, k, 1.0)
        p.parent = g


def persimmon(loc, turn=0.0, r=.033, seed=0):
    """Ripe and a little flat, with four dry leaves on top."""
    g = kit.empty(loc, (0, 0, turn))

    def skin(n):
        p = n.coord()
        c = n.mix(n.noise(p, 30, 5), (.72, .125, .008), (.88, .235, .016))
        bloom = n.smooth(n.noise(p, 55, 6, .7), .42, .75, 0, .22)
        return dict(color=n.mix(bloom, c, (.86, .52, .34)), rough=.30, sss=.5, sss_radius=(1, .28, .05), sss_scale=.008, coat=.3, coat_rough=.22)
    m = material("Persimmon", skin)

    def shape(v):
        a = math.atan2(v.y, v.x)
        k = 1 + .035 * math.cos(4 * a + seed) * (1 - abs(v.z))
        dip = .16 * math.exp(-((1 - v.z) / .09)) if v.z > .5 else 0
        return Vector((v.x * k, v.y * k, v.z * .76 - dip)) * r
    o = ball("Persimmon", m, shape, 72, 44, parent=g)
    o.location.z = r * .74
    dry = material("Calyx", lambda n: dict(color=n.mix(n.noise(n.coord(), 120, 4), (.16, .12, .045), (.33, .25, .10)), rough=.8))
    for k in range(4):
        a = k * math.pi / 2 + .3

        def leaf(u, v, a=a):
            w = math.sin(min(1, v * 1.1 + .12) * math.pi) ** .7 * .42
            d, s = v * .56 * r, (u - .5) * w * r * 1.6
            z = r * (.74 + .62 + .05 * v + .16 * v * v * math.sin(v * 3 + seed)) + .0006 + .06 * r * abs(u - .5)
            return d * math.cos(a) - s * math.sin(a), d * math.sin(a) + s * math.cos(a), z
        sheet("Leaf", dry, 8, 10, leaf, parent=g, thickness=.0007)
    tube("Stalk", [(0, 0, r * 1.34), (.001, 0, r * 1.50)], .0024, dry, 3, 8, parent=g)
    return g


def dark_cup(loc, radius=.040, height=.044):
    """Jian ware: iron glaze with silver hare's fur, brown where it ran thin at the lip."""
    g = kit.empty(loc)

    def glaze(n):
        p = n.coord()
        x, y, z = n.split(p)
        a = n.math("ARCTAN2", y, x)
        fur = n.noise(n.join(n.math("MULTIPLY", a, 26), n.math("MULTIPLY", z, 55), 0), 1.6, 3, .6)
        c = n.mix(n.smooth(fur, .50, .66), (.0075, .008, .012), (.17, .135, .105))
        c = n.mix(n.smooth(z, height * .78, height * .99), c, (.24, .095, .030))
        foot = n.smooth(z, height * .17, height * .13)
        return dict(color=n.mix(foot, c, (.065, .040, .030)), rough=n.smooth(z, height * .13, height * .17, .8, .13), coat=.4, coat_rough=.06)
    r, h = radius, height
    lathe("Cup", [(0, .004), (r * .42, .004), (r * .45, 0), (r * .50, 0), (r * .52, .006), (r * .74, h * .28), (r * .92, h * .62), (r * .965, h * .86), (r * 1.0, h * .985), (r * .985, h), (r * .955, h * .985),
                  (r * .915, h * .86), (r * .86, h * .60), (r * .66, h * .34), (r * .4, h * .20), (0, h * .18)], material("Jian", glaze), 6, 160, parent=g, wobble=.010)
    T.disc("Tea", r * .885, h * .74, T.tea_dark(r * .885, (.14, .035, .006), (.38, .14, .025)), g)
    return g


def plum(loc, height=.20):
    """Branches of winter plum in a bottle of white porcelain."""
    g = kit.empty(loc)
    white = T.white_ware()
    h = .115
    lathe("Bottle", [(0, .004), (.022, .004), (.025, 0), (.028, .001), (.036, .012), (.044, h * .30), (.043, h * .48), (.030, h * .68), (.0155, h * .82), (.0135, h * .92), (.0175, h * .99), (.0165, h), (.0140, h * .99), (.0108, h * .92), (.0118, h * .82), (0, h * .74)], white, 6, 128, parent=g)
    rng = random.Random(15)
    bark = material("Bark", lambda n: dict(color=n.mix(n.noise(n.coord(), 200, 4), (.030, .018, .014), (.095, .055, .040)), rough=.85, normal=n.bump(n.noise(n.coord(), 320, 3), .0008, .8)))
    petal = kit.through(material("Petal", lambda n: dict(color=n.mix(n.random(), (.62, .030, .065), (.80, .085, .130)), rough=.55)), (.95, .16, .20), .35)
    yellow = material("Stamen", color=(.86, .55, .12), rough=.5)
    spots = []

    def grow(p, d, length, r, depth):
        pts, q, v = [Vector(p)], Vector(p), Vector(d)
        for _ in range(5):
            v = (v + Vector((rng.gauss(0, .26), rng.gauss(0, .16), rng.gauss(.02, .20)))).normalized()
            q = q + v * length / 5
            pts.append(q.copy())
        tube("Twig", pts, lambda t: r * (1 - .55 * t), bark, 4, 8, parent=g)
        for a, b in zip(pts[1:], pts[2:] + [pts[-1] + v * .004]):
            if depth < 2 or rng.random() < .25:
                spots.append((a.copy(), (b - a).normalized()))
        if depth:
            for k in (2, 3, 4)[:rng.choice((2, 3))]:
                side = (v.cross(Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))))).normalized()
                grow(pts[k], (v * .7 + side * .75 + Vector((0, 0, .15))).normalized(), length * rng.uniform(.5, .72), r * .62, depth - 1)
    grow((0, 0, h * .9), (.38, .05, 1), .125, .0036, 2)
    grow((0, 0, h * .9), (-.62, .0, .8), .100, .0030, 2)

    def flower(at, d, size, bud):
        out = (Vector((rng.gauss(0, 1), rng.gauss(0, 1) - 1.1, rng.gauss(0, 1) + .3))).normalized()
        e = kit.empty(at + out * .0018)
        e.rotation_mode = "QUATERNION"
        e.rotation_quaternion = out.to_track_quat("Z", "Y")
        e.parent = g
        if bud:
            ball("Bud", petal, lambda v: Vector((v.x * .0026, v.y * .0026, v.z * .0030 + .002)), 12, 8, parent=e)
            return
        for k in range(5):
            a = k * 2 * math.pi / 5

            def leaf(u, v, a=a):
                w = math.sin(min(1, .10 + v * .97) * math.pi) ** .55
                s, r = (u - .5) * size * 1.0 * w, size * (.08 + .92 * v)
                return r * math.cos(a) - s * math.sin(a), r * math.sin(a) + s * math.cos(a), size * (.50 * v ** 1.7 + .5 * (2 * u - 1) ** 2 * .22 * w)
            sheet("Petal", petal, 6, 6, leaf, parent=e)
        for k in range(9):
            a, r = rng.uniform(0, 6.28), rng.uniform(.1, .32) * size
            ball("Dot", yellow, lambda v: v * .00042, 6, 5, parent=e).location = (r * math.cos(a), r * math.sin(a), size * rng.uniform(.28, .42))
    for at, d in spots:
        if rng.random() < .74:
            flower(at, d, rng.uniform(.0068, .0090), rng.random() < .26)
    return g


def place():
    from world import P, free, spare, table
    bake.TEXELS.update(drift=2048, hearth=2048, kaki=2048, cup=1024, plum=2048, grate=1024, nuts=1024)
    bake.BUDGET.update(drift=26000, hearth=36000, kaki=20000, cup=10000, plum=42000, grate=14000, nuts=26000)
    bake.PROJECTED.update({"plum", "nuts"})
    bake.DARK.add("stove")
    back = np.load(os.path.join(kit.OUT, "stove-back.npy")).astype(np.float32)
    at = (-34, 62, 4)          # a lantern under the eaves, out of the picture
    power, color = 7.6, (1.0, .80, .58)
    world_hdri("snowy_park_01", "4k", .17, turn=70, clamp=3.0, saturation=.5, tint=(.42, .66, 1.35))
    area(P(at[0], at[2], at[1]), P(2, -6), .11, power, color, spread=150)
    groups = {"table": table(planks())}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    rng = random.Random(8)
    group("drift", drift)
    group("hearth", lambda: clay_stove(P(38.5, -24.5), math.radians(-24)))
    group("grate", lambda: on_the_grate(P(38.5, -24.5), math.radians(-24)))
    group("cup", lambda: dark_cup(P(-15, -27.5)))

    def fruit():
        T.saucer(P(15.5, -27), .078, T.white_ware())
        persimmon(P(11.8, -25.6, .75), .4, .0315, 0)
        persimmon(P(19.0, -25.4, .75), 2.1, .0300, 2)
        persimmon(P(15.6, -30.3, .75), 1.2, .0310, 4)
        persimmon(P(15.4, -27.2, 5.0), 3.0, .0280, 1)
    group("kaki", fruit)
    group("plum", lambda: plum(P(-38, -25)))

    def nuts():
        for k, (x, z) in enumerate(((34.5, -9.5), (37.8, -7.9), (40.8, -10.4), (36.2, -5.6))):
            T.peanut(P(x, z), rng.uniform(0, 6.28), 20 + k)
        T.nut_half(P(32.6, -6.9), .9)
        T.nut_half(P(38.8, -4.5), 2.4, .95)
        for x, z in ((34.6, -5.4), (33.8, -11.4), (39.4, -6.2)):
            T.nut_kernel(P(x, z), rng.uniform(0, 6.28))
        T.peeled_mandarin(P(-37, -9.5), math.radians(25), .0250)
    group("nuts", nuts)
    groups["spare"] = spare(T.nut_kernel(P(0, 0)), T.nut_half(P(0, 0), 0))
    groups["spare"][0].name, groups["spare"][1].name = "seed", "leaf"
    d = Vector(at).normalized()
    dist = Vector(at).length / 100
    light = dict(azimuth=math.degrees(math.atan2(-d.x, -d.z)), elevation=math.degrees(math.asin(d.y)), strength=power / math.pi / dist ** 2, color=color, angle=9.5, leaves=0,
                 sky=dict(distance=150, span=behind.placed(), picture=lambda sky: back, keep=True))
    return groups, light
