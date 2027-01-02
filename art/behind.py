"""What lies beyond the table in the places that have no photograph behind them: built here, in metres, and put out of focus.

blender -b -P art/behind.py -- stove [--samples 256]
Writes <place>-back.npy into $GUANDAN_RENDERS. The eye is 1.6 m above the ground and looks level: in the game the whole
picture is moved up and down, so that one sees the same from above the table and from beside it.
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

import kit
from kit import OUT, Nodes, lathe, material, mesh, sheet, tube

# the plane in the game: left, right, below and above the horizon, and its distance from the eye, in cm
SPAN = (-205, 205, -52, 112)
AWAY = 194
WIDE = 2048
FAR = 2000          # nothing further away is seen


def placed(drop=-40):
    """Where that plane lies for the camera that bakes, which looks down from above. The game moves it."""
    return SPAN[0], SPAN[1], SPAN[2] + drop, SPAN[3] + drop


def glow(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    n = Nodes(t)
    e, out = n.add("ShaderNodeEmission"), n.add("ShaderNodeOutputMaterial")
    n.put(e.inputs[0], color(n) if callable(color) else color)
    e.inputs[1].default_value = strength
    t.links.new(e.outputs[0], out.inputs[0])
    return m


def box(x0, x1, y0, y1, z0, z1, m, parent=None):
    v = [(a, b, c) for c in (z0, z1) for a, b in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    return mesh("Box", v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, smooth=False, parent=parent)


def shot(samples, blur, eye=1.6):
    import bake
    scene = bpy.context.scene
    x0, x1, y0, y1 = SPAN
    data = bpy.data.cameras.new("Back")
    cam = kit.link(bpy.data.objects.new("Back", data))
    cam.location = (0, 0, eye)
    cam.rotation_euler = (math.radians(90), 0, 0)
    data.sensor_width, data.sensor_fit = 36, "HORIZONTAL"
    data.lens = 36 * AWAY / (x1 - x0)
    data.shift_x, data.shift_y = (x0 + x1) / 2 / (x1 - x0), (y0 + y1) / 2 / (x1 - x0)
    data.clip_end = FAR
    scene.camera = cam
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = WIDE, round(WIDE * (y1 - y0) / (x1 - x0)), 100
    scene.cycles.samples = samples
    path = os.path.join(OUT, "behind.exr")
    r.image_settings.file_format, r.image_settings.color_mode = "OPEN_EXR", "RGB"
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(path, check_existing=False)
    return bake.lens_blur(bake.pixels(image)[..., :3].copy(), blur) if blur else bake.pixels(image)[..., :3].copy()


# ---------------------------------------------------------------- a yard in the snow, at the blue hour

def snow_white():
    return material("Snow", lambda n: dict(color=(.80, .84, .90), rough=.75, normal=n.bump(n.noise(n.coord(), 9, 5), .05, .4)))


def roof(x, y, width, depth, eaves, rise, tiles, snow, parent=None, turn=0.0):
    """Two curved slopes with corners that point up, and snow on them, dark tiles looking out below."""
    g = kit.empty((x, y, 0), (0, 0, turn))
    w, d = width / 2, depth / 2

    def slope(s, lift, cut):
        def f(u, v):
            a = 2 * u - 1
            corner = abs(a) ** 7 * (1 - v) ** 2
            z = eaves + rise * (v ** 1.45) + .75 * corner + lift
            return a * (w + .5 * corner * (1 if a else 0)) * (1 - .04 * v), s * (d * (1 - v) + cut * (1 - v)), z
        return f
    for s in (-1, 1):
        sheet("Tiles", tiles, 60, 14, slope(s, 0, 0), parent=g, thickness=.16)
        if not snow:
            continue
        bumps = lambda u, v, s=s: (lambda p: (p[0], p[1], p[2] + .05 * noise.noise(Vector((p[0] * 1.3, p[1] * 2, 1)))))(slope(s, .20, -.22)(u, v))
        sheet("Snow", snow, 90, 18, bumps, parent=g, thickness=.20)
    top = eaves + rise
    tube("Ridge", [(-w * .96, 0, top + .32), (-w * .6, 0, top + .22), (0, 0, top + .2), (w * .6, 0, top + .22), (w * .96, 0, top + .32)], .26, snow or tiles, 6, 10, parent=g)
    for s in (-1, 1):
        tube("Horn", [(s * w * .94, 0, top + .30), (s * w * 1.0, 0, top + .55), (s * w * 1.03, 0, top + .95)], lambda t: .17 - .08 * t, tiles, 4, 8, parent=g)
    return g


def lattice(x0, x1, z0, z1, y, wood, paper, panes=4):
    """A window of paper behind a grid of wood, lit from within."""
    box(x0, x1, y, y + .05, z0, z1, paper)
    w = .05
    for k in range(panes + 1):
        x = x0 + (x1 - x0) * k / panes
        box(x - .06, x + .06, y - .09, y, z0 - .05, z1 + .05, wood)
    for k in range(panes * 3 + 1):
        x = x0 + (x1 - x0) * k / (panes * 3)
        box(x - w / 2, x + w / 2, y - .05, y, z0, z1, wood)
    n = max(2, round((z1 - z0) / .3))
    for k in range(n + 1):
        z = z0 + (z1 - z0) * k / n
        box(x0, x1, y - .05, y, z - w / 2, z + w / 2, wood)


def red_lantern(x, y, z, r, strength=3.2, snowy=False):
    def paper(n):
        p = n.coord()
        a, b, c = n.split(p)
        ribs = n.wave(n.join(n.math("ARCTAN2", a, b), 0, 0), 1.3, direction="X")
        return n.mix(n.math("MULTIPLY", ribs, .4), (1.0, .085, .018), (.42, .016, .006))
    o = kit.ball("Lantern", glow("Lantern", paper, strength), lambda v: Vector((v.x * r, v.y * r, v.z * r * .82)), 32, 20)
    o.location = (x, y, z)
    gold = glow("Gold", (1.0, .50, .12), 1.0)
    for s in (-1, 1):
        q = lathe("Ring", [(0, 0), (r * .42, 0), (r * .42, .08), (0, .08)], gold, sharp=True, turns=20)
        q.location = (x, y, z + s * r * .80 - .04)
    tube("Tassel", [(x, y, z - r * .8), (x, y, z - r * 1.9)], .035, glow("Tassel", (.7, .04, .015), 1.0), 2, 6)
    if snowy:
        snow = kit.ball("Cap", snow_white(), lambda v: Vector((v.x * r * .62, v.y * r * .62, max(0, v.z) * r * .20 + r * .80)), 20, 12)
        snow.location = (x, y, z)


def bare_tree(rng, x, y, h, bark, snow):
    """Branches with snow on their upper side."""
    def grow(p, d, length, r, depth):
        pts = [p]
        q, v = Vector(p), Vector(d)
        for _ in range(4):
            v = (v + Vector((rng.gauss(0, .22), rng.gauss(0, .22), rng.gauss(.04, .14)))).normalized()
            q = q + v * length / 4
            pts.append(q.copy())
        tube("Branch", pts, lambda t: r * (1 - .45 * t), bark, 2, 6)
        if abs(v.z) < .93:
            tube("Load", [a + Vector((0, 0, r * .8)) for a in pts], lambda t: max(.022, r * .8 * (1 - .4 * t)), snow, 2, 6)
        if depth:
            for _ in range(rng.choice((2, 3, 3))):
                k = rng.randrange(1, 5)
                side = Vector((rng.gauss(0, 1), rng.gauss(0, .7), rng.uniform(.0, .9))).normalized()
                grow(pts[k], (v * .55 + side * .8).normalized(), length * rng.uniform(.55, .78), r * .58, depth - 1)
    grow(Vector((x, y, 0)), (.05, 0, 1), h * .42, h * .022, 5)


def stove(samples):
    kit.world_color((.085, .150, .330), .85)
    kit.sun(-35, 48, .30, (.55, .72, 1.0), 20)
    dusk = lambda n: n.ramp(n.smooth(n.split(n.coord())[2], 0, 75), [(0, (.20, .26, .44)), (.16, (.095, .155, .34)), (.55, (.030, .060, .165)), (1, (.012, .026, .085))])
    mesh("Sky", [(-400, 130, -5), (400, 130, -5), (400, 130, 120), (-400, 130, 120)], [(0, 1, 2, 3)], glow("Sky", dusk, 1.0), smooth=False)
    snow = snow_white()
    tiles = material("Tiles", lambda n: dict(color=n.mix(n.wave(n.coord(), 2.4, direction="X"), (.018, .020, .026), (.055, .060, .070)), rough=.6))
    wood = material("Beam", color=(.085, .022, .014), rough=.6)
    lime = material("Lime", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), .6, 5), .35, .75), (.42, .42, .42), (.28, .28, .29)), rough=.9))
    paper = glow("Paper", lambda n: n.mix(n.smooth(n.noise(n.coord(), .5, 2), .3, .7), (1.0, .50, .16), (1.0, .66, .30)), 2.3)
    rng = random.Random(9)

    def ground(u, v):
        x, y = (u - .5) * 90, 2 + v ** 1.6 * 80
        path = math.exp(-((x + 1.5 + .12 * y) / 1.2) ** 2)
        return x, y, .16 * noise.noise(Vector((x * .25, y * .25, 0))) + .05 * noise.noise(Vector((x, y, 4))) - .13 * path
    sheet("Ground", snow, 300, 200, ground)
    # the hall
    Y, c = 21.0, -4.0
    box(c - 9.5, c + 9.5, Y - .2, Y + 9, -.2, .45, lime)
    box(c - 8.6, c + 8.6, Y + 1.5, Y + 8, .45, 4.2, lime)
    for k in range(6):
        x = c - 8.5 + k * 3.4
        lathe("Column", [(0, .45), (.2, .45), (.2, 4.2), (0, 4.2)], wood, sharp=True, turns=20).location = (x, Y + .3, 0)
    for k in range(5):
        x = c - 8.5 + k * 3.4
        lattice(x + .35, x + 3.05, 1.15 if k != 2 else .5, 3.35, Y + 1.45, wood, paper)
        kit.area((x + 1.7, Y + 1.0, 2.2), (x + 1.7, Y - 4, .3), 2.4, 70, (1.0, .58, .24), 1.8)
    box(c - 9, c + 9, Y + .15, Y + .5, 3.75, 4.25, wood)
    roof(c, Y + 4.6, 21.5, 11.5, 4.3, 3.6, tiles, snow)
    for k in (0, 1, 3, 4):
        red_lantern(c - 6.8 + k * 3.4, Y - .1, 3.15, .36, snowy=True)
    # a wall with a round gate to the next yard, where there is light as well
    wx, wy, gx, gr = 6.2, 24.0, 11.2, 1.45
    pts, n = [], 48
    for k in range(n):
        a = -math.pi / 2 + 2 * math.pi * k / n
        pts.append((gx + gr * math.cos(a), 1.62 + gr * math.sin(a)))
    outer = [(min(26, max(wx, gx + 30 * math.cos(-math.pi / 2 + 2 * math.pi * k / n))), min(3.5, max(-.3, 1.62 + 30 * math.sin(-math.pi / 2 + 2 * math.pi * k / n)))) for k in range(n)]
    mesh("Wall", [(x, wy, z) for x, z in pts + outer], [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], lime, smooth=False)
    mesh("Frame", [(gx + (x - gx) * q, wy + d, 1.62 + (z - 1.62) * q) for q, d in ((1.0, .35), (1.0, -.06), (1.07, -.06), (1.07, 0)) for x, z in pts],
         [(j * n + k, j * n + (k + 1) % n, (j + 1) * n + (k + 1) % n, (j + 1) * n + k) for j in range(3) for k in range(n)], material("Stone", color=(.10, .105, .11), rough=.7))
    sheet("Coping", snow, 60, 8, lambda u, v: (wx + 20 * u, wy + (v - .5) * 1.1, 3.5 + .38 * math.sin(v * math.pi) + .05 * noise.noise(Vector((u * 30, v, 0)))), thickness=.1)
    kit.area((gx + 2.5, wy + 5, 3), (gx, wy + 1, .4), 1.5, 260, (1.0, .55, .22))
    lattice(gx - 3, gx + 4, .9, 3.0, wy + 9, wood, paper, 6)
    red_lantern(gx - 2.35, wy - .35, 2.55, .30, snowy=True)
    red_lantern(gx + 2.35, wy - .35, 2.55, .30, snowy=True)
    bark = material("Bark", color=(.030, .024, .022), rough=.9)
    bare_tree(rng, 5.6, 15.5, 8.5, bark, snow)
    bare_tree(rng, -15.5, 15, 8, bark, snow)
    bare_tree(rng, 16.5, 20, 9, bark, snow)
    for x, y, s in ((-12, 14, .9), (7.6, 17.5, .7), (3.3, 19.2, .5), (14.5, 17, 1.0), (-17, 19, 1.2)):      # bushes under the snow
        o = kit.ball("Bush", snow, lambda v, s=s, x=x: v * (1 + .25 * noise.noise(v * 2.2 + Vector((x, 0, 0)))) * s, 40, 26)
        o.location = (x, y, s * .25)
    # a stone lantern beside the way
    stone = material("Stone lamp", color=(.16, .165, .17), rough=.85)
    for prof, m, z in (([(0, 0), (.16, 0), (.12, .2), (.12, .75), (.28, .85), (.28, .93), (0, .93)], stone, 0), ([(0, 0), (.2, 0), (.2, .34), (0, .34)], glow("Flame", (1.0, .50, .13), 7.0), .93),
                       ([(0, 0), (.42, .02), (.30, .14), (.06, .32), (0, .36)], stone, 1.27), ([(0, .05), (.40, .06), (.31, .2), (.10, .38), (0, .42)], snow, 1.29)):
        o = lathe("Lamp", prof, m, sharp=True, turns=24)
        o.location = (1.0, 11.5, z)
    kit.area((1.0, 11.1, 1.1), (1.0, 9, 0), .3, 14, (1.0, .55, .2))
    for k in range(5):       # roofs further away
        roof(-34 + k * 17 + rng.uniform(-3, 3), 48 + rng.uniform(0, 12), 15, 9, 4 + rng.uniform(0, 1.5), 3.2, tiles, snow)
    return shot(samples, 5)


# ---------------------------------------------------------------- a street at night, after a shower

FONT = "ZCOOLQingKeHuangYou-Regular.ttf"


def neon(text, size, at, color, strength, turn=0.0, width=.006, upright=False, board=None):
    """Letters that shine, thin enough to be read out of focus, on a board or in the air."""
    data = bpy.data.curves.new("Neon", "FONT")
    data.body = "\n".join(text) if upright else text
    data.size, data.align_x, data.align_y, data.space_line = size, "CENTER", "CENTER", .95
    data.font = bpy.data.fonts.load(os.path.join(kit.FONTS, FONT), check_existing=True)
    data.fill_mode, data.offset, data.resolution_u = "BOTH", -width * size, 4
    me = bpy.data.meshes.new_from_object(bpy.data.objects.new("Neon", data))
    me.materials.clear()
    o = mesh("Neon", [v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons], glow("Tube", color, strength))
    o.location, o.rotation_euler = at, (math.radians(90), 0, math.radians(turn))
    if board:
        xs, zs = [v.co.x for v in me.vertices], [v.co.y for v in me.vertices]
        m = size * .25
        box(at[0] + min(xs) - m, at[0] + max(xs) + m, at[1] + .08, at[1] + .2, at[2] + min(zs) - m, at[2] + max(zs) + m, board)
    return o


def person(rng, x, y, cloth, h=1.68):
    """Somebody, so far out of focus that a coat and a head will do."""
    wool, skin, hair = material("Coat", color=cloth, rough=.9), material("Skin", color=(.45, .26, .17), rough=.6), material("Hair", color=(.012, .010, .010), rough=.6)
    lean = rng.uniform(-.06, .06)
    kit.ball("Coat", wool, lambda v: Vector((v.x * .25 * (1 - .25 * v.z), v.y * .17, v.z * .42))).location = (x + lean, y, h * .66)
    for s in (-1, 1):
        tube("Leg", [(x + s * .10, y, h * .48), (x + s * .12, y + rng.uniform(-.1, .1), 0)], .085, material("Cloth", color=(.02, .022, .03), rough=.9), 2, 10)
        tube("Arm", [(x + lean + s * .22, y, h * .82), (x + s * .33, y - .08, h * .64), (x + s * .20, y - .28, h * .60)], .055, wool, 4, 10)
    kit.ball("Head", skin, lambda v: Vector((v.x * .095, v.y * .11, v.z * .125))).location = (x + lean * 1.6, y, h * .93)
    kit.ball("Hair", hair, lambda v: Vector((v.x * .108, v.y * .12, max(-.02, v.z) * .135))).location = (x + lean * 1.6, y + .02, h * .955)


PINK, CYAN, AMBER, GREEN, RED = (1.0, .045, .30), (.03, .62, 1.0), (1.0, .40, .05), (.10, 1.0, .32), (1.0, .05, .025)


def street():
    kit.world_color((.020, .018, .055), .8)
    rng = random.Random(21)
    wet = material("Asphalt", lambda n: dict(color=(.018, .018, .021), rough=n.smooth(n.noise(n.coord(), .55, 5, .6), .40, .62, .05, .42), spec=.6, normal=n.bump(n.noise(n.coord(), 42, 3), .004, .25)))
    sheet("Road", wet, 1, 1, lambda u, v: ((u - .5) * 120, .5 + 60 * v, 0))
    plaster = material("House", lambda n: dict(color=n.mix(n.noise(n.coord(), .7, 5), (.055, .050, .060), (.13, .115, .11)), rough=.9))
    dark = material("Dark", color=(.020, .018, .022), rough=.6)
    Y = 14.0
    box(-60, 60, Y + 3, Y + 12, 0, 14, plaster)
    # flats above the shops
    for k in range(-16, 17):
        for s in range(3):
            x, z = k * 2.3 + rng.uniform(-.2, .2), 5.1 + s * 3.0
            lit = rng.random()
            m = glow("Flat", rng.choice(((1.0, .58, .25), (.75, .85, 1.0), (1.0, .72, .42))), rng.uniform(.10, .42)) if lit < .34 else dark
            box(x - .55, x + .55, Y + 2.93, Y + 3, z, z + 1.35, m)
            if rng.random() < .5:
                box(x + .75, x + 1.35, Y + 2.5, Y + 3, z + .1, z + .75, material("Cooler", color=(.32, .32, .34), rough=.6))
    # stalls: a counter, somebody behind it, a lit back wall, an awning
    x = -19.0
    names = [("烧烤", AMBER), ("小龙虾", RED), ("冰啤酒", CYAN), ("大排档", PINK), ("砂锅", AMBER), ("夜宵", PINK), ("炒面", AMBER), ("十三香", RED), ("烤串", CYAN)]
    for k, (text, color) in enumerate(names):
        w = rng.uniform(3.4, 4.6)
        a, b, mid = x + .15, x + w - .15, x + w / 2
        warm = rng.choice(((1.0, .50, .18), (1.0, .60, .28), (1.0, .40, .13)))
        box(a, b, Y + 2.4, Y + 2.5, 0, 2.75, glow("Shop", lambda n, warm=warm: n.mix(n.smooth(n.split(n.coord())[2], .3, 2.5), tuple(c * .25 for c in warm), warm), .20))
        # a menu of paper strips, pots on the stove, a few things on one shelf
        for i in range(rng.choice((4, 5, 6))):
            q = a + .35 + i * .30
            box(q, q + .20, Y + 2.25, Y + 2.35, 1.70, 2.35 - rng.uniform(0, .12), material("Paper", color=rng.choice(((.62, .05, .03), (.70, .60, .40), (.66, .42, .06))), rough=.8))
        for i in range(rng.choice((2, 3))):
            q, r = b - .5 - i * .62, rng.uniform(.17, .25)
            lathe("Pot", [(0, 0), (r, 0), (r * 1.04, .24), (r * 1.1, .25), (r * .6, .31), (0, .33)], material("Alu", color=(.5, .5, .52), metal=1, rough=.3), turns=24).location = (q, Y + .35, .92)
        for i in range(rng.choice((3, 5, 7))):
            q = rng.uniform(a + 2.0, b - .3)
            box(q, q + rng.uniform(.08, .22), Y + 2.2, Y + 2.35, 1.72, 1.72 + rng.uniform(.14, .36), material("Ware", color=rng.choice(((.35, .05, .03), (.05, .25, .10), (.45, .30, .08), (.06, .10, .30))), rough=.4))
        box(a, b, Y - .1, Y + .6, 0, .92, material("Counter", color=rng.choice(((.30, .30, .32), (.32, .03, .02), (.04, .12, .24))), rough=.35))
        stripe = rng.choice(((.45, .02, .018), (.02, .10, .34), (.03, .22, .12)))
        awning = material("Awning", lambda n, stripe=stripe: dict(color=n.mix(n.smooth(n.math("SINE", n.math("MULTIPLY", n.split(n.coord())[0], 15)), -.15, .15), stripe, (.55, .52, .48)), rough=.8))
        sheet("Awning", kit.through(awning, (.5, .3, .2), .3), 1, 8, lambda u, v: (x + w * u, Y + 2.2 - 2.9 * v, 3.05 - .62 * v ** 1.3), thickness=.02)
        kit.area((mid, Y + 1.2, 2.6), (mid, Y, 0), w * .7, 48, warm, .5)
        bulb = glow("Bulb", (1.0, .62, .28), 26)
        for i in range(3):
            o = kit.ball("Bulb", bulb, lambda v: v * .055, 12, 8)
            o.location = (a + (i + .5) * (b - a) / 3, Y - .5, 2.30)
        flat = glow("Sign", tuple(c * .10 for c in color), 1.0)
        neon(text, rng.uniform(.56, .80), (mid + rng.uniform(-.3, .3), Y - .78 - rng.uniform(0, .5), 3.0 + rng.uniform(-.05, .45)), color, 5.5, rng.uniform(-3, 3), board=flat)
        for _ in range(rng.choice((1, 2))):
            person(rng, rng.uniform(a + .4, b - .4), Y + 1.3, rng.choice(((.55, .53, .50), (.30, .04, .03), (.05, .10, .22))))
        x += w
    # signs that stand out over the pavement, one above the other
    for x, y, z, text, color, size in ((-16.2, 11.5, 4.4, "火锅", RED, .74), (-10.6, 12.6, 4.7, "水果", GREEN, .58), (-1.2, 12.2, 4.6, "奶茶", PINK, .60), (1.9, 13.0, 5.4, "夜市", AMBER, .95),
                                       (5.6, 13.1, 4.2, "面馆", CYAN, .52), (11.8, 11.6, 4.5, "茶楼", GREEN, .66), (16.8, 12.4, 4.8, "酒", RED, 1.0)):
        neon(text, size, (x, y, z), color, 6, rng.uniform(-12, 12), upright=True, board=glow("Sign", tuple(c * .07 for c in color), 1.0))
    for x, color in ((-13, PINK), (-5, CYAN), (1, AMBER), (6, PINK), (12, CYAN)):
        kit.area((x, 11.5, 4.2), (x + rng.uniform(-2, 2), 8, 0), 1.6, 130, color)
    leaf = material("Leaf", lambda n: dict(color=n.mix(n.random(), (.012, .035, .010), (.05, .10, .02)), rough=.5))
    from outside import crown
    for x, y, h in ((-7.6, 12.6, 5.6), (9.0, 12.3, 5.9), (19, 12, 5.8)):       # plane trees
        crown("Crown", rng, leaf, [((x + rng.gauss(0, 1.1), y + rng.gauss(0, .5), h + rng.gauss(0, .55)), (.9, .7, .55)) for _ in range(14)], 190, .13)
        tube("Trunk", [(x, y, 0), (x + .1, y, h)], .13, dark, 2, 8)
    # those who eat, at low tables
    for tx, ty in ((-9.5, 9.6), (-3.2, 10.6), (4.4, 9.2), (9.8, 10.4), (-15, 10.2), (15, 9.8)):
        red = material("Plastic", color=rng.choice(((.42, .025, .020), (.03, .12, .36))), rough=.35)
        lathe("Top", [(0, .70), (.48, .70), (.48, .73), (0, .73)], red, sharp=True, turns=40).location = (tx, ty, 0)
        tube("Foot", [(tx, ty, 0), (tx, ty, .7)], .05, red, 2, 8)
        for s in range(rng.choice((2, 3, 3))):
            a = rng.uniform(0, 6.28)
            person(rng, tx + .85 * math.cos(a), ty + .7 * math.sin(a), rng.choice(((.6, .58, .55), (.36, .05, .04), (.05, .12, .30), (.42, .30, .05), (.05, .2, .14))), 1.32)
        for s in range(3):
            o = lathe("Bottle", [(0, 0), (.035, 0), (.035, .16), (.014, .21), (.014, .26), (0, .26)], material("Green", color=(.02, .16, .05), rough=.15), turns=12)
            o.location = (tx + rng.uniform(-.3, .3), ty + rng.uniform(-.2, .2), .73)
    # lamps on strings over the street, and large signs on the front
    for y0, sag in ((7.5, .8), (11.2, .7)):
        for k in range(-9, 9):
            for i in range(7):
                t = i / 7
                o = kit.ball("String", glow("String", (1.0, .50, .16), 14), lambda v: v * .038, 10, 7)
                o.location = ((k + t) * 3.4, y0, 3.55 - sag * 4 * t * (1 - t) * .55)


def market(samples):
    """Two signs are photographed apart from the rest, lit and alone: in the game they buzz."""
    def signs():
        return [neon("龙虾", 1.35, (-4.6, 12.0, 4.15), RED, 8, upright=False), neon("营业中", .55, (3.4, 12.0, 3.66), CYAN, 8), neon("老地方", .85, (8.0, 11.9, 3.95), PINK, 8)]
    from outside import soften
    out = []
    for only in (False, True):
        kit.reset()
        kit.engine(samples)
        street()
        lights = signs()
        if only:
            for m in bpy.data.materials:
                if m.name.startswith(("Flat", "Shop", "Bulb", "Sign", "Tube", "String")) and m not in [o.data.materials[0] for o in lights]:
                    next(n for n in m.node_tree.nodes if n.type == "EMISSION").inputs[1].default_value = 0
            for o in bpy.data.objects:
                if o.type == "LIGHT":
                    o.hide_render = True
            kit.world_color((0, 0, 0), 0)
        else:
            for o in lights:
                o.hide_render = True
        a = shot(samples, 4)
        out.append(a + .20 * soften(np.minimum(a, 5), 38))       # the air is full of smoke
    np.save(os.path.join(OUT, "market-neon.npy"), out[1][::2, ::2].astype(np.float16))
    return out[0]


# ---------------------------------------------------------------- a farmhouse late on a day in autumn

def written(text, size, at, mat, upright=False, turn=0.0):
    """Letters written on something, facing the one who looks."""
    data = bpy.data.curves.new("Ink", "FONT")
    data.body = "\n".join(text) if upright else text
    data.size, data.align_x, data.align_y, data.space_line = size, "CENTER", "CENTER", .95
    data.font = bpy.data.fonts.load(os.path.join(kit.FONTS, FONT), check_existing=True)
    data.resolution_u = 3
    me = bpy.data.meshes.new_from_object(bpy.data.objects.new("Ink", data))
    me.materials.clear()
    o = mesh("Ink", [v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons], mat)
    o.location, o.rotation_euler = at, (math.radians(90), math.radians(turn), 0)
    return o


def brickwork(a, b, mortar):
    """Bricks in courses, each of its own grey, washed by many summers of rain."""
    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        t = n.add("ShaderNodeTexBrick")
        n.put(t.inputs["Vector"], n.join(n.math("ADD", x, y), z, 0))
        for key, value in (("Scale", 1.0), ("Brick Width", .26), ("Row Height", .075), ("Mortar Size", .007), ("Mortar Smooth", .3), ("Bias", 0.0)):
            t.inputs[key].default_value = value
        for key, c in (("Color1", a), ("Color2", b), ("Mortar", mortar)):
            t.inputs[key].default_value = (*c, 1)
        c = n.mix(n.smooth(n.noise(p, .9, 6, .62), .42, .72, 0, .6), t.outputs[0], tuple(k * .5 for k in a))
        c = n.mix(n.smooth(n.noise(n.vmath("MULTIPLY", p, (3, 1, .35)), 1.1, 5), .55, .75, 0, .35), c, (.36, .33, .28))
        return dict(color=c, rough=.9)
    return material("Bricks", build)


def round_gate(x0, x1, y, gx, gr, high, lime, stone):
    """A wall with a round hole that one walks through."""
    pts, n = [], 64
    angle = [-math.pi / 2 + 2 * math.pi * k / n for k in range(n)]
    pts = [(gx + gr * math.cos(a), gr + .12 + gr * math.sin(a)) for a in angle]
    outer = [(min(x1, max(x0, gx + 40 * math.cos(a))), min(high, max(-.3, gr + .12 + 40 * math.sin(a)))) for a in angle]
    mesh("Wall", [(x, y, z) for x, z in pts + outer], [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], lime, smooth=False)
    mid = gr + .12
    mesh("Frame", [(gx + (x - gx) * q, y + d, mid + (z - mid) * q) for q, d in ((1.0, .40), (1.0, -.07), (1.09, -.07), (1.09, 0)) for x, z in pts],
         [(j * n + k, j * n + (k + 1) % n, (j + 1) * n + (k + 1) % n, (j + 1) * n + k) for j in range(3) for k in range(n)], stone)


def wheel(x, y, z, r, m, steel):
    ring = [(x + r * math.cos(a), y, z + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 33)]
    tube("Tyre", ring, .022, m, 2, 8)
    for k in range(12):
        a = math.pi * k / 6
        tube("Spoke", [(x, y, z), (x + r * math.cos(a), y, z + r * math.sin(a))], .0035, steel, 1, 4)


def bicycle(x, y, black, steel, leather):
    """The one every family had, with two bars."""
    r = .34
    a, b = (x - .55, y, r), (x + .55, y, r)
    crank, seat, head = (x - .08, y, .30), (x - .22, y, .86), (x + .36, y, .88)
    wheel(*a, r, black, steel)
    wheel(*b, r, black, steel)
    for p, q in ((a, crank), (a, seat), (crank, seat), (crank, head), (seat, head), ((x - .19, y, .76), (x + .38, y, .78)), (head, b)):
        tube("Bar", [p, q], .016, black, 1, 8)
    tube("Handle", [(head[0], y - .28, 1.02), (head[0] + .08, y - .1, 1.06), (head[0], y, 1.05), (head[0] + .08, y + .1, 1.06), (head[0], y + .28, 1.02)], .013, steel, 4, 8)
    tube("Stem", [head, (head[0] - .03, y, 1.05)], .014, steel, 1, 8)
    kit.ball("Saddle", leather, lambda v: Vector((v.x * .14, v.y * .085, v.z * .04))).location = (seat[0], y, .92)
    tube("Rack", [(seat[0], y, .72), (x - .86, y, .72)], .05, steel, 1, 6)
    for p in (a, b):
        arc = [(p[0] + .37 * math.cos(t), y, r + .37 * math.sin(t)) for t in np.linspace(.25, math.pi - .1, 12)]
        tube("Guard", arc, .022, black, 2, 6)


def strings(rng, x, y, top, count, length, spread, kinds, shape):
    """Chillies or cobs tied to a cord, one above the other."""
    verts, faces, rand = [], [], []
    for k in range(count):
        t = k / count
        a = rng.uniform(0, 6.28)
        d = Vector((math.cos(a) * .7, math.sin(a) * .7, -1 + rng.uniform(-.1, .25))).normalized()
        o = Vector((x + math.cos(a) * spread * .35, y + math.sin(a) * spread * .35, top - t * length))
        side = d.orthogonal().normalized()
        up = d.cross(side)
        base = len(verts)
        long, r = shape[0] * rng.uniform(.8, 1.15), shape[1]
        for s, w in ((0, .5), (.25, 1), (.65, .8), (1, .1)):
            for q in range(6):
                b = q * math.pi / 3
                verts.append(o + d * long * s + (side * math.cos(b) + up * math.sin(b)) * r * w)
                rand.append(t * .2 + rng.random() * .01 + .8 * (k * .618 % 1))
        for j in range(3):
            for q in range(6):
                faces.append((base + j * 6 + q, base + j * 6 + (q + 1) % 6, base + j * 6 + 6 + (q + 1) % 6, base + j * 6 + 6 + q))
    o = mesh("String", verts, faces, kinds)
    o.data.attributes.new("rand", "FLOAT", "POINT").data.foreach_set("value", rand)


def calico(seed, blue=(.022, .060, .185), pale=(.66, .70, .74)):
    """Cloth from Nantong: indigo, with the pattern kept white by a paste of soy and lime."""
    def build(n):
        x, _, z = n.split(n.coord("UV"))
        x, y, _ = n.split(n.coord("UV"))
        u, v = n.math("MULTIPLY", x, 7), n.math("MULTIPLY", y, 7)
        cell = n.join(n.math("SUBTRACT", n.math("FRACT", u), .5), n.math("SUBTRACT", n.math("FRACT", v), .5), 0)
        a, b, _ = n.split(cell)
        r = n.math("SQRT", n.math("ADD", n.math("MULTIPLY", a, a), n.math("MULTIPLY", b, b)))
        t = n.math("ARCTAN2", b, a)
        petal = n.math("ADD", .25, n.math("MULTIPLY", n.math("COSINE", n.math("MULTIPLY", t, 6)), .10))
        flower = n.smooth(n.math("SUBTRACT", petal, r), -.01, .02)
        heart = n.smooth(r, .06, .085)
        edge = n.math("MAXIMUM", n.math("ABSOLUTE", n.math("SUBTRACT", x, .5)), n.math("ABSOLUTE", n.math("SUBTRACT", y, .5)))
        band = n.math("MULTIPLY", n.smooth(edge, .445, .45), n.smooth(edge, .475, .47))
        return dict(color=n.mix(n.math("MAXIMUM", n.math("MULTIPLY", flower, heart), band), blue, pale), rough=.95)
    return kit.through(material("Calico", build), tuple(k * .9 for k in blue), .25)


def cloth(x, y, top, wide, high, mat, seed):
    def f(u, v):
        z = top - high * v
        fold = .05 * math.sin(u * 17 + seed) * (.3 + v) + .03 * math.sin(u * 41 + seed * 2) * v
        return x + wide * u + .02 * math.sin(v * 5 + seed), y + fold - .08 * v, z + .02 * math.sin(u * 9 + seed) * v
    return sheet("Cloth", mat, 60, 30, f, thickness=.006)


def farm():
    """Everything in the yard. Returns nothing: what the wind moves is called Crown, Vine or Cloth."""
    from outside import crown, leaves_of
    rng = random.Random(31)
    # the sky low in the west, and the sun that comes in beside the house
    sky = lambda n: n.ramp(n.smooth(n.split(n.coord())[2], 0, 90), [(0, (1.30, .82, .40)), (.16, (.98, .76, .50)), (.45, (.52, .60, .68)), (1, (.20, .36, .66))])
    mesh("Sky", [(-400, 130, -5), (400, 130, -5), (400, 130, 160), (-400, 130, 160)], [(0, 1, 2, 3)], glow("Sky", sky, 1.0), smooth=False)
    grey = brickwork((.185, .172, .158), (.315, .275, .230), (.42, .38, .32))
    lime = material("Lime", lambda n: dict(color=n.mix(n.smooth(n.noise(n.vmath("MULTIPLY", n.coord(), (1, 1, .5)), .8, 6, .6), .40, .78), (.62, .575, .49), (.36, .33, .28)), rough=.9))
    tiles = material("Tiles", lambda n: dict(color=n.mix(n.wave(n.coord(), 1.3, direction="X"), (.050, .048, .048), (.125, .115, .105)), rough=.8))
    stone = material("Stone", lambda n: dict(color=n.mix(n.noise(n.coord(), 2, 5), (.14, .135, .12), (.27, .25, .22)), rough=.85))
    wood = material("Door", lambda n: dict(color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (14, 1, .8)), 2.5, 5), (.105, .030, .016), (.20, .068, .034)), rough=.55))
    teal = material("Frame", color=(.050, .145, .125), rough=.5)
    pane = material("Pane", lambda n: dict(color=n.mix(n.smooth(n.split(n.coord())[2], 1.2, 2.3), (.065, .050, .034), (.018, .020, .022)), rough=.12, spec=.7))
    red = material("Paper", color=(.62, .030, .018), rough=.8)
    ink = material("Ink", color=(.95, .62, .16), rough=.5)
    bamboo = material("Cane", lambda n: dict(color=n.mix(n.noise(n.coord(), 9, 3), (.34, .24, .085), (.48, .36, .15)), rough=.45))
    earth = material("Earth", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), .7, 6, .6), .36, .68), (.30, .205, .125), (.42, .31, .20)), rough=.95, normal=n.bump(n.noise(n.coord(), 7, 5), .03, .5)))
    sheet("Ground", earth, 120, 60, lambda u, v: ((u - .5) * 70, 1 + 34 * v, .05 * noise.noise(Vector((u * 40, v * 20, 0)))))

    # the house: bricks, a door with the paper of New Year still on it, two windows, a roof that reaches over
    Y = 12.6
    box(-10.5, 5.6, Y, Y + 6, 0, 3.55, grey)
    box(-10.6, 5.7, Y - .10, Y, 0, .42, stone)
    roof(-2.45, Y + 2.4, 18.0, 7.6, 3.15, 2.5, tiles, None)
    box(-30, -10.5, 14.2, 14.6, 0, 2.5, lime)
    sheet("Coping", tiles, 90, 8, lambda u, v: (-30 + 19.5 * u, 14.4 + (v - .5) * .9, 2.47 + .30 * math.sin(v * math.pi)), thickness=.08)
    for k in range(-26, 15):        # rafters
        box(k * .4 - .05, k * .4 + .05, Y - 1.25, Y, 3.16, 3.26, wood)
    dx = -1.35
    box(dx - 1.02, dx + 1.02, Y - .06, Y + .02, 0, 2.62, wood)
    for s in (-1, 1):
        box(dx + s * .44 - .41, dx + s * .44 + .41, Y - .11, Y - .05, .16, 2.18, wood)
        box(dx + s * 1.28 - .15, dx + s * 1.28 + .15, Y - .07, Y - .02, .62, 2.36, red)
        written("五谷丰登年" if s < 0 else "六畜兴旺家", .33, (dx + s * 1.28, Y - .08, 1.49), ink, True)
        mesh("Fu", [(dx + s * .44 + a * .27, Y - .125, 1.52 + b * .27) for a, b in ((0, -1), (1, 0), (0, 1), (-1, 0))], [(0, 1, 2, 3)], red, smooth=False)
        written("福", .30, (dx + s * .44, Y - .14, 1.52), ink)
    box(dx - .95, dx + .95, Y - .10, Y - .05, 2.28, 2.56, red)
    written("春满人间", .25, (dx, Y - .11, 2.42), ink)
    box(dx - 1.1, dx + 1.1, Y - .55, Y, 0, .16, stone)
    for a, b in ((-5.9, -4.1), (1.45, 3.25)):
        box(a - .12, b + .12, Y - .12, Y, .98, 1.08, stone)
        lattice(a, b, 1.10, 2.38, Y - .05, teal, pane, 3)
        box(a - .15, b + .15, Y - .08, Y, 2.44, 2.58, stone)
    # what hangs under the eaves to dry
    chilli = material("Chilli", lambda n: dict(color=n.mix(n.random(), (.42, .012, .008), (.78, .045, .014)), rough=.25))
    corn = material("Corn", lambda n: dict(color=n.mix(n.random(), (.72, .36, .035), (.95, .60, .10)), rough=.45))
    for x in (-3.55, -3.25, .28, .55, 3.75):
        strings(rng, x, Y - .42, 2.95, 150, 1.25, .10, chilli, (.13, .017))
    for x in (-6.55, -6.25, -3.9, .92, 4.10, 4.42):
        strings(rng, x, Y - .45, 2.98, 54, 1.05, .16, corn, (.19, .034))
    # baskets with the harvest on a rack in the sun
    for x, z, m in ((-8.5, .98, corn), (-7.35, 1.08, chilli), (-6.2, .98, material("Persimmon", lambda n: dict(color=n.mix(n.random(), (.75, .17, .02), (.88, .30, .04)), rough=.35)))):
        y = 10.9
        tray = lathe("Tray", [(0, 0), (.50, .0), (.54, .09), (.51, .09), (.48, .03), (0, .03)], bamboo, turns=40)
        tray.location, tray.rotation_euler = (x, y, z), (math.radians(24), 0, 0)
        fruit, where = [], tray.rotation_euler.to_matrix()
        big = m.name.startswith("Persimmon")
        for _ in range(46 if big else 240):
            a, r = rng.uniform(0, 6.28), .45 * math.sqrt(rng.random())
            fruit.append(Vector((x, y, z)) + where @ Vector((r * math.cos(a), r * math.sin(a), .05 + .03 * rng.random())))
        for p in fruit[:]:
            if big:
                kit.ball("Fruit", m, lambda v: Vector((v.x * .055, v.y * .055, v.z * .042)), 12, 8).location = p
            else:
                d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), 0)).normalized() * (.05 if m is chilli else .07)
                tube("Fruit", [p - d, p + d], .014 if m is chilli else .030, m, 1, 6)
        for s in (-.45, .45):
            tube("Post", [(x + s, y - .5, 0), (x + s, y - .42, z - .18)], .025, bamboo, 1, 8)
            tube("Post", [(x + s, y + .5, 0), (x + s, y + .42, z + .2)], .025, bamboo, 1, 8)
    box(1.5, 2.3, Y + 2.9, Y + 3.5, 4.6, 6.35, grey)          # somebody cooks
    box(1.42, 2.38, Y + 2.82, Y + 3.58, 6.35, 6.45, stone)
    bicycle(4.55, Y - .32, material("Black", color=(.012, .013, .015), rough=.3), material("Chrome", color=(.55, .55, .56), metal=1, rough=.25), material("Leather", color=(.12, .045, .018), rough=.5))
    # a vat of glazed clay for the rain, and pots of chrysanthemums along the wall
    glaze = material("Glaze", lambda n: dict(color=n.mix(n.noise(n.coord(), 4, 5), (.085, .034, .014), (.20, .085, .030)), rough=.18, spec=.6))
    lathe("Vat", [(0, 0), (.36, 0), (.52, .30), (.56, .55), (.50, .78), (.54, .84), (.50, .86), (.46, .78), (0, .74)], glaze, turns=60).location = (-3.2, Y - .95, 0)
    clay = material("Pot", color=(.36, .125, .062), rough=.8)
    stem = leaves_of("Herb", (.090, .155, .045))
    for k, (x, c) in enumerate(((1.25, (.92, .52, .03)), (1.85, (.78, .10, .16)), (2.5, (.95, .80, .62)), (3.15, (.92, .48, .03)), (-5.6, (.80, .12, .15)), (-5.0, (.94, .56, .05)), (-4.4, (.72, .25, .52)), (.35, (.95, .78, .55)))):
        y, h = Y - .55 - .25 * (k % 2), rng.uniform(.26, .34)
        lathe("Pot", [(0, 0), (.13, 0), (.19, h), (.21, h), (.21, h + .04), (.16, h + .04), (0, h)], clay, turns=30).location = (x, y, 0)
        crown("Herb", rng, stem, [((x, y, h + .24), (.25, .22, .20))], 240, .045)
        petals = material("Petals", lambda n, c=c: dict(color=n.mix(n.random(), tuple(q * .62 for q in c), c), rough=.7))
        crown("Bloom", rng, petals, [((x + rng.gauss(0, .15), y - .08 + rng.gauss(0, .10), h + .36 + rng.gauss(0, .07)), (.055, .055, .045)) for _ in range(17)], 46, .030)
    # cloth on a cane
    for x in (2.9, 6.7):
        tube("Cane", [(x - .32, 9.75, 0), (x + .07, 9.8, 2.12)], .028, bamboo, 1, 8)
        tube("Cane", [(x + .32, 9.85, 0), (x - .07, 9.8, 2.12)], .028, bamboo, 1, 8)
    tube("Cane", [(2.3, 9.8, 2.02), (4.8, 9.8, 1.99), (7.3, 9.8, 2.03)], .030, bamboo, 4, 10)
    cloth(3.10, 9.77, 2.05, 1.25, 1.22, calico(1), 1)
    cloth(4.45, 9.77, 2.04, .78, .95, kit.through(material("Linen", color=(.74, .68, .57), rough=.95), (.5, .42, .3), .35), 3)
    cloth(5.35, 9.77, 2.05, 1.15, 1.30, calico(2, (.035, .105, .27)), 5)

    # the wall of the garden, its gate, and bamboo in full light behind it
    round_gate(5.6, 30, 14.4, 9.6, 1.28, 2.75, lime, stone)
    sheet("Coping", tiles, 90, 8, lambda u, v: (5.6 + 24 * u, 14.4 + (v - .5) * .9, 2.72 + .30 * math.sin(v * math.pi)), thickness=.08)
    fresh, deep, gold = leaves_of("Fresh", (.185, .265, .050)), leaves_of("Deep", (.085, .150, .040)), leaves_of("Gold", (.52, .33, .045))
    for _ in range(46):
        x, y, h = rng.uniform(5.5, 24), rng.uniform(17, 22), rng.uniform(4.2, 7.0)
        lean = rng.gauss(0, .5)
        tube("Stalk", [(x, y, 0), (x + lean * .3, y, h * .6), (x + lean, y - .3, h)], .03, material("Stalk", color=(.22, .30, .085), rough=.5), 3, 6)
        crown("Crown", rng, rng.choice((fresh, fresh, deep)), [((x + lean * t + rng.gauss(0, .3), y + rng.gauss(0, .3), h * (.3 + .75 * t)), (.55, .5, .42)) for t in (.1, .35, .6, .8, 1)], 110, .11)
    sheet("Lawn", material("Grass", color=(.20, .28, .06), rough=.95), 1, 1, lambda u, v: (4 + 26 * u, 14.6 + 16 * v, .06))
    # a trumpet vine over the wall
    vine = [((x + rng.gauss(0, .2), 14.15 + rng.gauss(0, .08), 2.75 - rng.expovariate(2.6)), (.34, .16, .24)) for x in np.linspace(11.6, 16, 44)]
    crown("Vine", rng, deep, vine, 90, .075)
    crown("Vine", rng, material("Trumpet", lambda n: dict(color=n.mix(n.random(), (.80, .13, .015), (.95, .32, .05)), rough=.6)), [((a + rng.gauss(0, .2), b - .18, c + rng.gauss(0, .15)), (.06, .05, .06)) for (a, b, c), _ in vine], 15, .055)
    # an old tree at the left, its branches over the whole yard, the sun in them; others behind the roof
    bark = material("Bark", lambda n: dict(color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (5, 5, 1)), 2, 5), (.045, .032, .022), (.13, .095, .065)), rough=.95))
    tube("Trunk", [(-9.9, 9.4, -.2), (-9.6, 9.3, 1.6), (-9.1, 9.1, 3.2), (-8.2, 8.9, 4.6)], lambda t: .34 - .14 * t, bark, 6, 14)
    for q in (((-9.1, 9.1, 3.2), (-6.4, 8.6, 4.3), (-3.6, 8.3, 4.75), (-.8, 8.2, 4.7)), ((-8.2, 8.9, 4.6), (-10.5, 8.5, 6), (-12, 8.4, 6.6)), ((-9.4, 9.2, 2.6), (-11.4, 8.8, 3.6), (-13.5, 8.6, 4))):
        tube("Branch", list(q), lambda t: .15 - .11 * t, bark, 6, 10)
    blobs = []
    for _ in range(72):
        x = rng.uniform(-14, 1.8)
        low = 4.15 + .25 * math.sin(x * 1.7) + .02 * (x + 6) ** 2 * (x > -6)
        blobs.append(((x, 8.4 + rng.gauss(0, .55), low + rng.expovariate(.9)), (.80, .60, .36)))
    crown("Crown", rng, gold, blobs[::2], 300, .085)
    crown("Crown", rng, fresh, blobs[1::2], 300, .085)
    for x, y, h, m in ((-13, 24, 8.5, deep), (-6.5, 27, 9.6, fresh), (1, 25, 8.8, gold), (6.5, 27, 9.2, deep), (13, 30, 9.5, fresh), (20, 28, 9, gold), (-20, 24, 9, gold), (27, 27, 9, deep)):
        crown("Crown", rng, m, [((x + rng.gauss(0, 1.6), y + rng.gauss(0, 1), h * rng.uniform(.45, 1)), (1.15, 1.1, .8)) for _ in range(34)], 420, .15)
        tube("Trunk", [(x, y, 0), (x, y, h * .6)], .2, bark, 1, 8)
    # a path of old slabs to the door, and grass where nobody walks
    for k in range(9):
        y = 11.7 - k * .85
        x = dx + .05 * k * k + rng.uniform(-.06, .06)
        sheet("Slab", stone, 1, 1, lambda u, v: (x + (u - .5) * 1.5, y + (v - .5) * .74, .055), thickness=.05)
    tufts = [((x, y, .05), (.34, .22, .09)) for x, y in ((rng.uniform(-13, 14), rng.uniform(6, 14)) for _ in range(300)) if abs(x - dx) > 1.3 and (y > 11.6 or noise.noise(Vector((x * .35, y * .5, 3))) > .12)]
    crown("Grass", rng, fresh, tufts, 80, .035)
    fallen = material("Fallen", lambda n: dict(color=n.mix(n.random(), (.46, .20, .025), (.72, .46, .07)), rough=.8))
    crown("Fallen", rng, fallen, [((rng.uniform(-12, 6), rng.uniform(5, 12), .05), (.9, .7, .012)) for _ in range(60)], 9, .05)


def only(weight):
    """Everything black but what `weight` says: how much of it the wind moves."""
    dark = glow("Dark", (0, 0, 0), 0)
    full = glow("Full", (1, 1, 1), 1)
    hang = glow("Hang", lambda n: n.mix(n.smooth(n.split(n.coord())[2], 2.02, 1.0), (0, 0, 0), (1, 1, 1)), 1)
    for o in bpy.data.objects:
        if o.type == "MESH" and o.data.materials:
            k = weight(o.name)
            m = dark if not k else hang if k == "hang" else full
            o.data.materials.clear()
            o.data.materials.append(m)


def yard(samples):
    from outside import soften
    light = dict(azimuth=138, elevation=19, strength=10.5, color=(1.0, .72, .41), angle=3.5)
    farm()
    kit.world_color((.46, .58, .88), .60)
    lamp = kit.sun(**light)
    full = shot(samples, 0)
    lamp.hide_render = True
    dim = shot(max(32, samples // 3), 0)
    only(lambda name: "hang" if name.startswith("Cloth") else name.startswith(("Crown", "Vine", "Herb", "Bloom")))
    kit.world_color((0, 0, 0), 0)
    moves = shot(16, 0)
    import bake
    blur = 6
    share = np.clip(1 - dim.mean(-1, keepdims=True) / np.maximum(full.mean(-1, keepdims=True), 1e-3), 0, 1)
    out = bake.lens_blur(full, blur)
    # red: what sways; green: what the sun gives; both a little wider than the thing itself
    mask = np.concatenate([bake.lens_blur(np.clip(moves[..., :1], 0, 1).repeat(3, -1), 9)[..., :1], bake.lens_blur(share.repeat(3, -1), 7)[..., :1]], -1)
    np.save(os.path.join(OUT, "yard-mask.npy"), mask[::4, ::4].astype(np.float16))
    # the air is full of light
    return out + np.float32([.030, .022, .011]) + .07 * soften(np.minimum(out, 2.5), 45)



# ---------------------------------------------------------------- hens, chicks and sparrows, as pictures that the game moves

def bird(kind, pose, m):
    """Looks to the left and stands on the ground at 0. `pose`: 0 and 1 walk, 2 picks, 3 looks up. About 1 unit high."""
    down = {0: .12, 1: .0, 2: 1.0, 3: -.12}[pose]
    plump = {"hen": 1.0, "chick": .92, "sparrow": .86}[kind]
    tip = -.10 - .42 * (pose == 2)        # the body tilts with the head
    c = Vector((.06, 0, .47 * plump))

    def turned(x, z):
        return Vector((c.x + x * math.cos(tip) - z * math.sin(tip) * -1, 0, c.z + x * math.sin(tip) * -1 + z * math.cos(tip)))
    long = {"hen": .30, "chick": .25, "sparrow": .27}[kind]
    body = kit.ball("Body", m["body"], lambda v: Vector((v.x * long, v.y * .20, v.z * (.215 + .03 * v.x))), 40, 26)
    body.location, body.rotation_euler = c, (0, tip, 0)
    for s in (-1, 1):
        w = kit.ball("Wing", m["wing"], lambda v: Vector((v.x * long * .72, v.y * .05, v.z * .125 * (1 - .4 * v.x))), 24, 16)
        w.location, w.rotation_euler = c + Vector((.05, s * .175, .02)), (0, tip - .12, 0)
    neck = turned(-long * .72, .08)
    if kind == "hen":
        head = neck + (Vector((-.20, 0, -.30)) if pose == 2 else Vector((-.13 - .05 * down, 0, .32 - .12 * down)))
        tube("Neck", [turned(-.10, .06), neck, neck.lerp(head, .6) + Vector((-.02, 0, 0)), head], lambda t: .165 - .10 * t, m["neck"], 8, 14)
        r = .075
        for k in range(5):
            a = -.5 + k * .33
            tube("Tail", [turned(.18, .05), turned(.33, .22 + .05 * k), turned(.46 - .05 * k, .30 + .10 * k)], lambda t: .070 * (1 - .55 * t), m["tail"], 6, 8, flat=.35)
        for k in range(3):
            kit.ball("Comb", m["red"], lambda v: v * .034, 10, 8).location = head + Vector((-.045 + .045 * k, 0, .085 - .010 * abs(k - 1)))
        kit.ball("Wattle", m["red"], lambda v: Vector((v.x * .024, v.y * .02, v.z * .042)), 10, 8).location = head + Vector((-.055, 0, -.085))
    else:
        r = .165 if kind == "chick" else .145
        head = neck + (Vector((-.10, 0, -.14)) if pose == 2 else Vector((-.03, 0, .20 - .05 * down)))
        if kind == "sparrow":
            kit.ball("Cap", m["wing"], lambda v: Vector((v.x * .135, v.y * .13, max(v.z, -.1) * .10)), 20, 12).location = head + Vector((.015, 0, .06))
            tube("Tail", [turned(.18, .0), turned(.42, .07), turned(.60, .12)], .055, m["wing"], 4, 8, flat=.4)
            kit.ball("Bib", m["tail"], lambda v: Vector((v.x * .06, v.y * .08, v.z * .07)), 12, 8).location = head + Vector((-.085, 0, -.09))
    kit.ball("Head", m["neck"], lambda v: v * r, 24, 16).location = head
    d = Vector((-.55, 0, -.83)) if pose == 2 else Vector((-1, 0, -.12))
    tube("Beak", [head + d * r * .8, head + d * (r + .085)], lambda t: .035 * (1 - .85 * t), m["beak"], 3, 8)
    for s in (-1, 1):
        kit.ball("Eye", m["eye"], lambda v: v * (.016 if kind == "hen" else .024), 8, 6).location = head + Vector((-r * .45, s * r * .86, .012))
        step = {0: .10, 1: -.10}.get(pose, .03) * s
        foot = Vector((.06 + step, s * .075, 0))
        tube("Leg", [(.08, s * .075, .36), (.10 + step * .4, s * .075, .17), foot + Vector((0, 0, .015))], .018, m["beak"], 3, 6)
        for a in (-.5, 0, .5):
            tube("Toe", [foot + Vector((0, 0, .012)), foot + Vector((-.085 * math.cos(a), .085 * math.sin(a), .01))], .011, m["beak"], 1, 5)


def flock(samples):
    """Four pictures of a hen; two of a chick and two of a sparrow."""
    from outside import soften, straight
    feather = lambda a, b, size: (lambda n: dict(color=n.mix(n.smooth(n.voronoi(n.coord(), size), .1, .6), a, b), rough=.8, normal=n.bump(n.voronoi(n.coord(), size), .01, .4)))
    eye, beak, red = material("Eye", color=(.01, .01, .01), rough=.1), material("Beak", color=(.62, .33, .06), rough=.5), material("Comb", color=(.70, .025, .015), rough=.5)
    hen = dict(body=material("Hen", feather((.60, .25, .055), (.34, .115, .025), 16)), wing=material("Wing", feather((.48, .17, .035), (.22, .07, .018), 13)), neck=material("Neck", feather((.78, .40, .09), (.55, .22, .04), 24)),
               tail=material("Tail", color=(.030, .026, .022), rough=.45), red=red, beak=beak, eye=eye)
    down = material("Down", color=(.95, .66, .14), rough=.95, sss=.3, sss_scale=.05)
    chick = dict(body=down, wing=material("Wing2", color=(.84, .50, .09), rough=.95), neck=down, tail=down, red=red, beak=beak, eye=eye)
    brown = material("Brown", feather((.24, .115, .045), (.085, .042, .020), 9))
    sparrow = dict(body=material("Breast", color=(.52, .42, .31), rough=.9), wing=brown, neck=material("Cheek", color=(.66, .57, .46), rough=.9), tail=eye, red=red, beak=material("Dark beak", color=(.05, .035, .025), rough=.5), eye=eye)
    kit.world_color((.42, .58, .95), .55)
    kit.sun(azimuth=133, elevation=21, strength=8.6, color=(1.0, .69, .36), angle=.8)
    scene = bpy.context.scene
    data = bpy.data.cameras.new("Cell")
    data.type, data.ortho_scale = "ORTHO", 1.34
    cam = kit.link(bpy.data.objects.new("Cell", data))
    cam.location, cam.rotation_euler = (.03, -6, .59), (math.radians(90), 0, 0)
    scene.camera = cam
    r = scene.render
    r.film_transparent = True
    r.resolution_x, r.resolution_y, r.resolution_percentage = 256, 256, 100
    r.image_settings.file_format, r.image_settings.color_mode = "OPEN_EXR", "RGBA"
    scene.cycles.samples = samples
    import bake
    cells = []
    for kind, pose, m in (*(("hen", k, hen) for k in range(4)), ("chick", 0, chick), ("chick", 2, chick), ("sparrow", 3, sparrow), ("sparrow", 2, sparrow)):
        before = set(bpy.data.objects)
        bird(kind, pose, m)
        r.filepath = os.path.join(OUT, "cell.exr")
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(r.filepath, check_existing=False)
        cells.append(np.array(image.pixels[:], np.float32).reshape(256, 256, 4))
        bpy.data.images.remove(image)
        for o in set(bpy.data.objects) - before:
            bpy.data.objects.remove(o)
    # each cell on its own, or a beak would run over into the next one
    # as far out of focus as what stands beside them
    cells = [straight(soften(c, s)) for c, s in zip(cells, (4, 4, 4, 4, 6, 6, 7, 7))]
    a = np.concatenate([np.concatenate(cells[4:], 1), np.concatenate(cells[:4], 1)], 0)
    np.save(os.path.join(OUT, "yard-flock.npy"), a.astype(np.float16))
    return a[..., :3] * a[..., 3:4] + .25 * (1 - a[..., 3:4])



# ---------------------------------------------------------------- a lake on a summer morning

MORNING = dict(azimuth=128, elevation=17, strength=7.4, color=(1.0, .76, .50), angle=3.0)


def willow(rng, x, y, h, leaf, bark, wide=1.0, grain=1.0):
    """A trunk that leans, and hair that hangs down to the water."""
    lean = rng.uniform(-.6, .6)
    tube("Trunk", [(x, y, -.2), (x + lean * .4, y, h * .35), (x + lean, y, h * .72)], lambda t: h * (.040 - .022 * t), bark, 5, 10)
    verts, faces, rand = [], [], []
    for _ in range(int(150 * wide)):
        a, r = rng.uniform(0, 6.28), math.sqrt(rng.random()) * h * .46 * wide
        sx, sy = x + lean + r * math.cos(a), y + r * math.sin(a) * .8
        top = h * (.98 - .30 * (r / (h * .46 * wide)) ** 2) + rng.gauss(0, h * .03)
        length = h * rng.uniform(.30, .66)
        bend, tone = rng.gauss(0, .03) * h, rng.random()
        n = int(length / (.085 * grain)) + 2
        for k in range(n):
            t = k / n
            for s in (-1, 1):
                c = Vector((sx + bend * t * t + s * .03 * grain, sy, top - length * t))
                d = Vector((s * rng.uniform(.3, .8), rng.uniform(-.6, .6), -1)).normalized() * .095 * grain
                w = Vector((.7, rng.uniform(-.7, .7), .1)).normalized() * .021 * grain
                b = len(verts)
                verts += [c, c + d * .5 + w, c + d, c + d * .5 - w]
                faces.append((b, b + 1, b + 2, b + 3))
                rand += [min(1, max(0, tone * .6 + rng.random() * .4))] * 4
    o = mesh("Crown", verts, faces, leaf, smooth=False)
    o.data.attributes.new("rand", "FLOAT", "POINT").data.foreach_set("value", rand)


def lotus(rng, x, y, r, z, leaf, stalk):
    """One leaf on its stalk, a shallow bowl with a wavy edge."""
    a0, tilt = rng.uniform(0, 6.28), rng.uniform(-.28, .28)

    def f(u, v):
        a = u * 2 * math.pi
        q = r * v * (1 + .05 * math.sin(a * 7 + a0) * v)
        lift = .30 * r * v ** 2.2 + .07 * r * math.sin(a * 5 + a0) * v ** 3
        return x + q * math.cos(a), y + q * math.sin(a), z + lift + tilt * q * math.cos(a + a0)
    sheet("Herb", leaf, 36, 7, f)
    tube("Stalk", [(x + .1, y, -.3), (x, y, z)], .012, stalk, 2, 6)


def blossom(rng, x, y, z, s, petal, heart, stalk):
    tube("Stalk", [(x + .05, y, -.3), (x, y, z)], .013, stalk, 2, 6)
    for ring, (count, open_, long) in enumerate(((6, .30, .95), (7, .75, 1.05), (8, 1.15, 1.0))):
        for k in range(count):
            a = 2 * math.pi * (k + .5 * ring) / count + rng.uniform(-.1, .1)
            lean = open_ + rng.uniform(-.1, .1)

            def f(u, v, a=a, lean=lean, long=long):
                w = .34 * s * math.sin(math.pi * min(1, v * .97 + .03)) ** .7 * (u - .5) * 2
                out = s * long * v
                cup = .25 * s * (u - .5) ** 2 * 4 * math.sin(math.pi * v)
                up, along = out * math.cos(lean * (.55 + .45 * v)) + cup, out * math.sin(lean * (.55 + .45 * v)) + .04 * s
                return x + along * math.cos(a) - w * math.sin(a), y + along * math.sin(a) + w * math.cos(a), z + up
            sheet("Bloom", petal, 6, 8, f)
    lathe("Heart", [(0, 0), (.10 * s, 0), (.17 * s, .25 * s), (0, .26 * s)], heart, turns=16).location = (x, y, z)


def pavilion(x, y, tiles, wood, stone):
    """Six posts under a roof that points up at every corner."""
    lathe("Base", [(0, -.6), (2.6, -.6), (2.5, .35), (0, .35)], stone, sharp=True, turns=6).location = (x, y, 0)
    for k in range(6):
        a = math.pi * k / 3 + .26
        tube("Post", [(x + 1.95 * math.cos(a), y + 1.95 * math.sin(a), .3), (x + 1.95 * math.cos(a), y + 1.95 * math.sin(a), 3.0)], .085, wood, 1, 10)
        b = a + math.pi / 3
        p, q = (x + 1.95 * math.cos(a), y + 1.95 * math.sin(a)), (x + 1.95 * math.cos(b), y + 1.95 * math.sin(b))
        for z, r in ((2.75, .07), (2.45, .035), (.85, .04), (.62, .03)):
            tube("Rail", [(*p, z), (*q, z)], r, wood, 1, 6)
        tube("Horn", [(x + t * 3.1 * math.cos(a), y + t * 3.1 * math.sin(a), 2.72 + 2.0 * max(0, 1 - t) ** 1.6 + .75 * t ** 7) for t in np.linspace(.03, 1.08, 14)], .075, tiles, 1, 8)

    def f(u, v):
        a = u * 2 * math.pi + .26
        k = (a - .26) % (math.pi / 3) - math.pi / 6
        corner = abs(k / (math.pi / 6)) ** 4
        r = 3.0 * v * (math.cos(math.pi / 6) / math.cos(k))
        return x + r * math.cos(a), y + r * math.sin(a), 2.70 + 2.0 * (1 - v) ** 1.6 + .62 * corner * v ** 6
    sheet("Roof", tiles, 96, 14, f, thickness=.10)
    lathe("Tip", [(0, 0), (.16, 0), (.10, .16), (.17, .32), (.05, .55), (0, .85)], tiles, turns=16).location = (x, y, 4.65)


def bridge(x, y, span, rise, stone, dark):
    """A moon bridge of pale stone: with its picture in the water the arch closes into a circle."""
    half, deck, r = span / 2, lambda u: .75 + rise * (.5 + .5 * math.cos(math.pi * max(-1, min(1, u)))) ** .85, rise * .74
    n = 60
    top, low = [], []
    for k in range(n + 1):
        u = -1 + 2 * k / n
        q = u * half
        top.append((x + q, deck(u)))
        low.append((x + q, math.sqrt(max(0, r * r - q * q)) if abs(q) < r else -.5))
    for d in (0, 2.6):
        mesh("Side", [(a, y + d, z) for a, z in low + top], [(k, k + 1, n + 2 + k, n + 1 + k) for k in range(n)], stone, smooth=False)
    mesh("Under", [(a, y + d, z) for d in (0, 2.6) for a, z in low], [(k, k + 1, n + 2 + k, n + 1 + k) for k in range(n)], dark)
    mesh("Deck", [(a, y + d, z) for d in (0, 2.6) for a, z in top], [(k, k + 1, n + 2 + k, n + 1 + k) for k in range(n)], stone)
    tube("Arch", [(x + r * 1.05 * math.cos(a), y - .05, r * 1.05 * math.sin(a)) for a in np.linspace(0, math.pi, 31)], .11, stone, 1, 6)
    for d in (0, 2.6):
        tube("Rail", [(a, y + d, z + .78) for a, z in top], .09, stone, 1, 6)
        for a, z in top[::4]:
            box(a - .09, a + .09, y + d - .09, y + d + .09, z - .05, z + .98, stone)


def shore():
    """Everything by the lake. The wind moves Crown, Herb and Bloom; Water is the lake."""
    from outside import crown, leaves_of, pagoda
    rng = random.Random(12)

    def sky(n):
        p = n.coord()
        c = n.ramp(n.smooth(n.split(p)[2], 0, 900), [(0, (1.28, .80, .48)), (.08, (1.10, .76, .55)), (.24, (.74, .68, .66)), (.55, (.30, .44, .62)), (1, (.15, .28, .52))])
        # thin clouds in long rows, lit from below
        veil = n.smooth(n.noise(n.vmath("MULTIPLY", p, (.0016, 0, .0085)), 1, 7, .58), .47, .74, 0, .75)
        return n.mix(veil, c, (1.22, .88, .68))
    mesh("Sky", [(-3200, 1500, -50), (3200, 1500, -50), (3200, 1500, 1500), (-3200, 1500, 1500)], [(0, 1, 2, 3)], glow("Sky", sky, 1.0), smooth=False)
    # hills behind hills, each paler than the one before it, with mist at their feet
    for k, (y, h, rough, c, seed) in enumerate(((1200, 190, .0022, (.62, .60, .62), 3), (820, 128, .0034, (.38, .46, .50), 8), (480, 62, .0060, (.185, .285, .285), 5), (290, 26, .012, (.095, .170, .125), 1))):
        def ridge(u, v, y=y, h=h, rough=rough, seed=seed):
            x = (u - .5) * y * 2.7
            q = noise.noise(Vector((x * rough, seed, 0))) + .5 * noise.noise(Vector((x * rough * 2.1, seed, 5))) + .12 * noise.noise(Vector((x * rough * 11, seed, 9)))
            return x, y + 30 * v, max(0, h * (.52 + .62 * q)) * v
        mist = glow("Hill", lambda n, c=c, h=h, k=k: n.mix(n.smooth(n.split(n.coord())[2], 0, h * .60, .88 - .10 * k, 0), n.mix(n.noise(n.coord(), .05 + .05 * k, 6, .7), tuple(q * .72 for q in c), tuple(min(1, q * 1.25) for q in c)), (1.0, .84, .68)), 1.0)
        sheet("Hill", mist, 320, 10, ridge)
    pagoda(118, 285, .92)
    sheet("Hill", glow("Hill", lambda n: n.mix(n.smooth(n.split(n.coord())[2], 0, 22, .55, 0), n.mix(n.noise(n.coord(), .3, 6, .7), (.055, .110, .070), (.120, .205, .110)), (1.0, .84, .68)), 1.0), 80, 20,
          lambda u, v: (118 + (u - .5) * 190, 276 + 9 * v, 19 * math.exp(-((u - .5) * 3.6) ** 2) * v ** .6 * (1 + .16 * noise.noise(Vector((u * 14, 1, 2))))))
    for m in ("Brick", "Eaves"):        # far off: the air lies over it
        next(n for n in bpy.data.materials[m].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (.34, .25, .20, 1)
    for o in bpy.data.objects:
        if o.name.startswith(("Floor", "Eave", "Tip")):
            o.location.z += 16

    def waves(n):
        p = n.vmath("MULTIPLY", n.coord(), (.55, 1.6, 1))
        h = n.math("ADD", n.noise(p, 1.5, 4, .55), n.math("MULTIPLY", n.noise(p, .25, 2), 1.6))
        return dict(color=(.020, .062, .052), rough=.045, spec=.6, normal=n.bump(h, .020, .55))
    sheet("Water", material("Water", waves), 1, 1, lambda u, v: ((u - .5) * 2600, 1.5 + 1180 * v, 0))

    stone = material("Stone", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 1.3, 6, .6), .36, .72), (.50, .46, .40), (.30, .28, .24)), rough=.85))
    dark = material("Under", color=(.16, .15, .13), rough=.9)
    tiles = material("Tiles", color=(.052, .058, .060), rough=.6)
    red = material("Post", color=(.33, .045, .022), rough=.5)
    bark = material("Bark", color=(.060, .045, .032), rough=.95)
    bank = material("Bank", lambda n: dict(color=n.mix(n.noise(n.coord(), .8, 5), (.12, .17, .045), (.25, .29, .085)), rough=.95))
    hair, hair2 = leaves_of("Willow", (.205, .300, .055)), leaves_of("Willow2", (.125, .215, .045))
    bush = leaves_of("Bush", (.070, .140, .040))

    # the causeway, its bridge, and its willows
    Y = 56
    bridge(-12.5, Y, 15, 3.3, stone, dark)
    for a, b in ((-90, -19.6), (-5.4, 110)):
        sheet("Bank", bank, 60, 6, lambda u, v: (a + (b - a) * u, Y - .6 + 4.4 * v, .85 * math.sin(math.pi * v) ** .4 - .15 + .12 * noise.noise(Vector((u * 40, v * 3, 2)))))
        box(a, b, Y - .75, Y - .45, -.5, .42, stone)
    for x in (-46, -38.5, -31, -24.5, -20.6, -3.6, 1.5, 7.0, 12.0, 20.5, 31, 40, 49):
        willow(rng, x + rng.uniform(-1, 1), Y + 1.5 + rng.uniform(-.5, 1.2), rng.uniform(6.6, 8.6), rng.choice((hair, hair, hair2)), bark, 1.0, 2.0)
    crown("Crown", rng, bush, [((rng.choice((rng.uniform(-60, -21), rng.uniform(-4, 60))), Y + 1.5 + rng.gauss(0, .6), .95), (.9, .6, .5)) for _ in range(70)], 150, .14)
    # an islet with a pavilion
    rock = material("Rock", lambda n: dict(color=n.mix(n.noise(n.coord(), 3, 5), (.10, .10, .09), (.25, .24, .21)), rough=.9))
    sheet("Bank", bank, 40, 10, lambda u, v: (11.5 + 5.6 * v * math.cos(u * 6.2832), 31 + 3.6 * v * math.sin(u * 6.2832), .55 * (1 - v ** 3) - .12))
    for _ in range(26):
        a = rng.uniform(0, 6.28)
        o = kit.ball("Rock", rock, lambda v: v * (1 + .3 * noise.noise(v * 1.6)) * .42, 12, 8)
        o.location, o.scale = (11.5 + 5.3 * math.cos(a), 31 + 3.4 * math.sin(a), .0), (rng.uniform(.6, 1.5), 1, rng.uniform(.5, 1.0))
    pavilion(10.9, 31, tiles, red, stone)
    willow(rng, 15.0, 31.4, 6.4, hair, bark, .8, 1.25)
    crown("Crown", rng, bush, [((7.6 + rng.gauss(0, .5), 31 + rng.gauss(0, .5), .7), (.6, .5, .45)) for _ in range(9)], 200, .10)

    # lotus near the shore, left and right, and open water between
    pad = leaves_of("Pad", (.085, .205, .095))
    stalk = material("Stalk", color=(.12, .20, .06), rough=.6)
    petal = kit.through(material("Petal", lambda n: dict(color=n.ramp(n.split(n.coord("UV"))[1], [(0, (.95, .80, .74)), (.45, (.95, .50, .56)), (1, (.86, .12, .30))]), rough=.6)), (1.0, .35, .42), .35)
    heart = material("Heart", color=(.80, .58, .10), rough=.7)
    for _ in range(330):
        y = rng.uniform(5.2, 17)
        side = rng.choice((-1, 1, 1))
        x = side * (rng.uniform(.16, .95) ** .8) * y * 1.05 + (.6 if side > 0 else -.5)
        if noise.noise(Vector((x * .42, y * .42, 4))) < -.12:
            continue
        high = rng.random() < .62
        lotus(rng, x, y, rng.uniform(.20, .38), rng.uniform(.22, .72) if high else .03, pad, stalk)
        if rng.random() < .17:
            blossom(rng, x + rng.uniform(-.2, .2), y - .1, rng.uniform(.72, 1.08), rng.uniform(.17, .25), petal, heart, stalk)
    # the nearest willow: some of its hair hangs into the picture
    for x0, count, low in ((-5.6, 60, 1.7), (-3.4, 26, 3.0), (5.9, 40, 2.2), (1.2, 10, 3.6)):
        verts, faces, rand = [], [], []
        for _ in range(count):
            sx, sy, end, tone = x0 + rng.gauss(0, .75), 5.6 + rng.gauss(0, .5), low + abs(rng.gauss(0, .75)), rng.random()
            z, k, bend = 7.5, 0, rng.gauss(0, .12)
            while z > end:
                for s in (-1, 1):
                    t = (7.5 - z) / 5
                    c = Vector((sx + bend * t * t, sy, z))
                    d = Vector((s * rng.uniform(.35, .8), rng.uniform(-.5, .5), -1)).normalized() * .115
                    w = Vector((.8, rng.uniform(-.6, .6), .1)).normalized() * .0115
                    b = len(verts)
                    verts += [c, c + d * .5 + w, c + d, c + d * .5 - w]
                    faces.append((b, b + 1, b + 2, b + 3))
                    rand += [min(1, tone * .6 + rng.random() * .4)] * 4
                z -= .052
        o = mesh("Crown", verts, faces, hair, smooth=False)
        o.data.attributes.new("rand", "FLOAT", "POINT").data.foreach_set("value", rand)


def lake(samples):
    from outside import soften
    import bake
    shore()
    kit.world_color((.50, .62, .84), .55)
    kit.sun(**MORNING)
    eye = 2.6
    full = bake.lens_blur(shot(samples, 0, eye), 5)
    kit.world_color((0, 0, 0), 0)
    only(lambda name: name.startswith(("Crown", "Herb", "Bloom")))
    moves = shot(16, 0, eye)
    only(lambda name: name.startswith("Water"))
    wet = shot(16, 0, eye)
    grey = lambda a: np.clip(a[..., :1], 0, 1).repeat(3, -1)
    mask = np.concatenate([bake.lens_blur(grey(moves), 8)[..., :1], bake.lens_blur(grey(wet), 4)[..., :1]], -1)
    np.save(os.path.join(OUT, "lake-mask.npy"), mask[::4, ::4].astype(np.float16))
    return full + .08 * soften(np.minimum(full, 2.5), 50)



# ---------------------------------------------------------------- what swims on the lake: a boat with a black awning, ducks, an egret

def boat():
    hull = material("Hull", lambda n: dict(color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (1, 6, 6)), 3, 4), (.055, .036, .024), (.13, .085, .05)), rough=.5))
    mat = material("Awning", lambda n: dict(color=n.mix(n.wave(n.coord(), 5, direction="X"), (.016, .016, .017), (.060, .056, .050)), rough=.5))
    inside = material("Inside", color=(.16, .095, .045), rough=.8)

    def f(u, v):
        x, a = (u - .5) * 5.2, math.pi * v
        w = .66 * max(0, math.sin(math.pi * (.03 + .94 * u))) ** .55
        sheer = .34 + .34 * abs(2 * u - 1) ** 3
        return x, w * math.cos(a), sheer - (sheer + .30) * math.sin(a) ** .8
    sheet("Hull", hull, 60, 20, f, thickness=.04)
    sheet("Floor", inside, 30, 2, lambda u, v: ((u - .5) * 4.6, (v - .5) * 1.1 * max(.1, math.sin(math.pi * (.06 + .88 * u))) ** .55, .24))
    for x, h in ((-.95, .0), (-.05, .06), (.85, .0)):
        sheet("Awning", mat, 10, 24, lambda u, v: (x + (u - .5) * .98, .60 * math.cos(math.pi * v), .30 + (.92 + 2 * h) * math.sin(math.pi * v) ** .8), thickness=.03)
    old = set(bpy.data.objects)
    person(random.Random(4), 1.95, 0, (.055, .10, .20), 1.55)
    lathe("Hat", [(0, .22), (.06, .20), (.36, 0), (.35, -.01), (0, .16)], material("Straw", color=(.62, .44, .17), rough=.8), turns=30).location = (1.95, 0, 1.46)
    for o in set(bpy.data.objects) - old:
        o.location.z += .30
    tube("Oar", [(1.55, -.30, 1.35), (2.2, -.5, .75), (3.0, -.75, -.1)], .03, inside, 2, 8)


def duck(kind, m):
    """Swims to the left; the water is at 0."""
    dives = kind == "dives"
    small = .72 if kind == "duckling" else 1
    b = kit.ball("Body", m["body"], lambda v: Vector((v.x * .33 * small, v.y * .18 * small, (v.z * (.155 + .02 * v.x) + .07 * max(0, v.x) ** 2) * small)), 40, 26)
    b.location, b.rotation_euler = ((.05, 0, .06), (0, -1.05, 0)) if dives else ((.06, 0, .12), (0, 0, 0))
    if dives:
        tube("Tail", [(.20, 0, .30), (.26, 0, .44)], lambda t: .06 * (1 - .8 * t), m["wing"], 3, 8)
        return
    for s in (-1, 1):
        w = kit.ball("Wing", m["wing"], lambda v: Vector((v.x * .22 * small, v.y * .03, v.z * .085 * small)), 20, 12)
        w.location, w.rotation_euler = (.12 * small, s * .165 * small, .16 * small), (0, -.14, 0)
    tube("Tail", [(.30 * small, 0, .19 * small), (.46 * small, 0, .29 * small)], lambda t: .06 * (1 - .8 * t), m["tail"], 3, 8)
    head = Vector((-.27 * small, 0, .46 * small))
    tube("Neck", [(-.14 * small, 0, .14 * small), (-.24 * small, 0, .25 * small), (-.25 * small, 0, .36 * small), head], lambda t: (.105 - .045 * t) * small, m["neck"], 6, 12)
    kit.ball("Head", m["head"], lambda v: Vector((v.x * .095, v.y * .08, v.z * .085)) * (1.05 if small < 1 else 1), 20, 14).location = head
    kit.ball("Beak", m["beak"], lambda v: Vector((v.x * .085, v.y * .042, v.z * .024)) * small, 14, 8).location = head + Vector((-.135 * small, 0, -.02))
    for s in (-1, 1):
        kit.ball("Eye", m["eye"], lambda v: v * .017, 8, 6).location = head + Vector((-.045, s * .072, .02))


def egret():
    white, legs = material("White", color=(.86, .84, .80), rough=.8), material("Legs", color=(.02, .02, .018), rough=.5)
    b = kit.ball("Body", white, lambda v: Vector((v.x * .21, v.y * .09, v.z * (.10 - .02 * v.x))), 30, 20)
    b.location, b.rotation_euler = (.06, 0, .47), (0, .30, 0)
    tube("Tail", [(.18, 0, .42), (.33, 0, .33)], lambda t: .06 * (1 - .8 * t), white, 3, 8, flat=.5)
    tube("Neck", [(-.08, 0, .52), (-.17, 0, .58), (-.10, 0, .70), (-.13, 0, .83), (-.19, 0, .86)], lambda t: .050 - .020 * t, white, 10, 12)
    tube("Beak", [(-.21, 0, .86), (-.37, 0, .82)], lambda t: .017 * (1 - .8 * t), material("Beak", color=(.55, .33, .04), rough=.5), 2, 8)
    for s in (-1, 1):
        tube("Leg", [(.05, s * .03, .42), (.08, s * .03, .22), (.05, s * .03, 0)], .010, legs, 2, 6)


def fleet(samples):
    """One row: the boat and the egret; the other: a drake, a duck, one that looks for something below, a duckling."""
    from outside import soften, straight
    import bake
    speck = lambda a, b: (lambda n: dict(color=n.mix(n.smooth(n.voronoi(n.coord(), 15), .1, .6), a, b), rough=.7))
    eye = material("Eye", color=(.01, .01, .01), rough=.1)
    yellow = material("Yellow", color=(.72, .42, .04), rough=.5)
    brown, wing = material("Brown", speck((.22, .125, .060), (.42, .28, .15))), material("Wing", speck((.10, .060, .034), (.26, .165, .085)))
    drake = dict(body=material("Flank", speck((.50, .47, .43), (.66, .63, .58))), wing=wing, tail=eye, neck=material("Neck", lambda n: dict(color=n.mix(n.smooth(n.split(n.coord())[2], .25, .29), (.17, .065, .032), (.010, .125, .060)), rough=.3)),
                 head=material("Green", color=(.010, .125, .060), rough=.25), beak=yellow, eye=eye)
    female = dict(body=brown, wing=wing, tail=wing, neck=brown, head=brown, beak=material("Dull", color=(.42, .22, .05), rough=.5), eye=eye)
    down = material("Down", color=(.95, .68, .16), rough=.95)
    young = dict(body=down, wing=material("Wing2", color=(.55, .33, .08), rough=.95), tail=down, neck=down, head=down, beak=yellow, eye=eye)
    kit.world_color((.50, .62, .84), .65)
    kit.sun(**MORNING)
    scene = bpy.context.scene
    data = bpy.data.cameras.new("Cell")
    data.type, data.sensor_fit = "ORTHO", "HORIZONTAL"
    cam = kit.link(bpy.data.objects.new("Cell", data))
    cam.rotation_euler = (math.radians(90), 0, 0)
    scene.camera = cam
    r = scene.render
    r.film_transparent, r.resolution_percentage = True, 100
    r.image_settings.file_format, r.image_settings.color_mode = "OPEN_EXR", "RGBA"
    scene.cycles.samples = samples
    cells = []
    for make, px, wide, blur in ((boat, 768, 6.9, 4), (egret, 256, 1.0, 6), *((lambda k=k, m=m: duck(k, m), 256, 1.08, 5) for k, m in (("drake", drake), ("duck", female), ("dives", female), ("duckling", young)))):
        before = set(bpy.data.objects)
        make()
        data.ortho_scale, r.resolution_x, r.resolution_y = wide, px, 256
        cam.location = (0, -9, wide * 128 / px)
        r.filepath = os.path.join(OUT, "cell.exr")
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(r.filepath, check_existing=False)
        cells.append(straight(soften(np.array(image.pixels[:], np.float32).reshape(256, px, 4), blur)))
        bpy.data.images.remove(image)
        for o in set(bpy.data.objects) - before:
            bpy.data.objects.remove(o)
    a = np.concatenate([np.concatenate(cells[2:], 1), np.concatenate(cells[:2], 1)], 0)
    np.save(os.path.join(OUT, "lake-fleet.npy"), a.astype(np.float16))
    return a[..., :3] * a[..., 3:4] + .25 * (1 - a[..., 3:4])



# ---------------------------------------------------------------- a town on a canal, at night

def town():
    """Houses on the other bank with people still up, a bridge, the moon; Water is the canal."""
    from outside import crown, leaves_of
    rng = random.Random(17)
    sky = lambda n: n.ramp(n.smooth(n.split(n.coord())[2], 0, 110), [(0, (.085, .100, .165)), (.3, (.030, .050, .115)), (1, (.007, .014, .045))])
    mesh("Sky", [(-400, 130, -5), (400, 130, -5), (400, 130, 160), (-400, 130, 160)], [(0, 1, 2, 3)], glow("Sky", sky, 1.0), smooth=False)
    moon = glow("Moon", lambda n: n.mix(n.smooth(n.noise(n.coord(), .55, 4), .42, .66), (1.0, .88, .66), (.62, .52, .40)), 1.9)
    kit.ball("Moon", moon, lambda v: v * 3.1, 40, 26).location = (-9, 120, 47)
    stars = [glow("Star", (.92, .94, 1.0), k) for k in (1.2, 2.2, 4.5)]
    for _ in range(64):
        kit.ball("Star", rng.choice(stars), lambda v, r=rng.uniform(.04, .09): v * r, 6, 4).location = (rng.uniform(-130, 130), 125, rng.uniform(28, 95))
    lime = material("Lime", lambda n: dict(color=n.mix(n.smooth(n.noise(n.vmath("MULTIPLY", n.coord(), (1, 1, .4)), .9, 6, .62), .38, .74), (.60, .60, .58), (.24, .24, .24)), rough=.9))
    tiles = material("Tiles", lambda n: dict(color=n.mix(n.wave(n.coord(), 1.3, direction="X"), (.020, .021, .025), (.070, .070, .075)), rough=.7))
    wood = material("Beam", lambda n: dict(color=n.mix(n.noise(n.coord(), 3, 4), (.070, .028, .014), (.13, .055, .026)), rough=.6))
    stone = material("Stone", lambda n: dict(color=n.mix(n.noise(n.coord(), 1.4, 6), (.12, .12, .115), (.26, .25, .23)), rough=.85))
    dark = material("Under", color=(.05, .05, .05), rough=.9)
    asleep = glow("Asleep", (.030, .036, .060), 1.0)
    awake = [glow("Awake", lambda n, c=c: n.mix(n.smooth(n.noise(n.coord(), .8, 2), .3, .7), c, tuple(k * .62 for k in c)), s) for c, s in (((1.0, .50, .16), 1.9), ((1.0, .58, .24), 1.5), ((1.0, .42, .11), 1.6))]

    def water(n):
        p = n.vmath("MULTIPLY", n.coord(), (.7, 1.7, 1))
        h = n.math("ADD", n.noise(p, 2.2, 4, .55), n.math("MULTIPLY", n.noise(p, .5, 2), 1.3))
        return dict(color=(.006, .010, .016), rough=.05, spec=.7, normal=n.bump(h, .016, .55))
    sheet("Water", material("Water", water), 1, 1, lambda u, v: ((u - .5) * 300, 1.5 + 75 * v, 0))

    Y = 26.0
    box(-80, 80, Y - 1.5, Y + 40, -.5, .75, stone)
    for x in (-15.5, -4.2, 7.5, 20.5):          # steps down to the water
        for k in range(5):
            box(x - .9, x + .9, Y - 1.5 - .28 * (k + 1), Y - 1.5 - .28 * k, -.5, .62 - .14 * k, stone)
    x = -50.0
    while x < 48:
        w, two = rng.uniform(4.2, 6.6), rng.random() < .62
        h = rng.uniform(5.0, 5.7) if two else rng.uniform(3.0, 3.4)
        y = Y + rng.uniform(0, .7)
        mid = x + w / 2
        box(x, x + w, y, y + 7, .7, .7 + h, lime)
        # the roof, with its front side to the water
        sheet("Tiles", tiles, 30, 8, lambda u, v: (x - .25 + (w + .5) * u, y - .75 + 4.2 * v, .7 + h - .08 + 1.9 * v ** 1.15), thickness=.14)
        tube("Ridge", [(x - .3, y + 3.45, h + 2.68), (mid, y + 3.45, h + 2.60), (x + w + .3, y + 3.45, h + 2.68)], .13, tiles, 4, 8)
        for s in (x, x + w):                    # walls that stand above the roof like the head of a horse
            if rng.random() < .55:
                for j, (a, b, t) in enumerate(((-.5, .9, .55), (.9, 2.4, 1.35), (2.4, 4.4, 2.1))):
                    box(s - .11, s + .11, y + a, y + b, .7, .7 + h + t, lime)
                    box(s - .24, s + .24, y + a - .1, y + b + .1, .7 + h + t, .7 + h + t + .12, tiles)
        # below: a shop of wooden boards, or a door and a window; above: a row of windows
        lit = rng.random() < .74
        n = max(2, int(w / 1.25))
        for floor in range(2 if two else 1):
            z = .7 + floor * 2.55
            box(x + .1, x + w - .1, y - .06, y, z + .02, z + 2.35, wood)
            for i in range(n):
                a = x + .25 + (w - .5) * i / n
                b = a + (w - .5) / n
                on = lit and rng.random() < (.82 if floor == 0 else .6)
                m = rng.choice(awake) if on else asleep
                lattice(a + .08, b - .08, z + (.75 if floor or i % 3 else .15), z + 2.0, y - .10, wood, m, 2)
            if lit:
                kit.area((mid, y - .5, z + 1.5), (mid, y - 4, -.5), w * .5, 62, (1.0, .55, .22), 1.0)
        if two:
            sheet("Tiles", tiles, 24, 4, lambda u, v: (x + w * u, y - .95 + .95 * v, 3.02 + .42 * v), thickness=.08)
        if lit:
            for q in ((x + .55, x + w - .55) if w > 5 else (mid,)):
                red_lantern(q, y - 1.05, 2.45, .24, 2.1)
                kit.area((q, y - 1.35, 2.3), (q, y - 3, .2), .3, 9, (1.0, .20, .06))
        x += w + (rng.uniform(.0, .25) if rng.random() < .8 else 1.5)
    for x in np.linspace(-54, 54, 30):           # roofs behind, and a few lights far up
        h = rng.uniform(6, 9)
        sheet("Tiles", tiles, 10, 4, lambda u, v: (x + 4 * (u - .5) * 1.1, Y + 12 + 4 * v, h + 1.8 * v), thickness=.12)
        box(x - 2, x + 2, Y + 13, Y + 16, 0, h + .4, lime)
        if rng.random() < .5:
            box(x - .4, x + .4, Y + 12.9, Y + 13, h - 1.6, h - .5, rng.choice(awake))
    # a bridge at the left, another boatman's light under it, trees between the houses
    bridge(-15.5, 18.0, 13.5, 2.9, stone, dark)
    kit.area((-15.5, 15.4, 3.4), (-15.5, 18, .8), 2.0, 150, (1.0, .62, .32))
    for a in (-20.4, -10.6):
        red_lantern(a, 17.7, 2.45, .24, 2.1)
        tube("Post", [(a, 17.85, .6), (a, 17.85, 2.90), (a, 17.6, 2.87)], .035, wood, 2, 6)
    leaf = leaves_of("Night", (.050, .085, .030))
    for x in (2.6, 18.5, 31, -28):
        willow(rng, x, 25.0, 6.4, leaf, dark, .8, 1.5)
        kit.area((x - .9, 22.8, .9), (x, 25, 4), .8, 60, (1.0, .60, .28))


def lamp(samples):
    from outside import soften
    import bake
    town()
    for o in bpy.data.objects:          # the water is to show windows, not our lamps
        if o.type == "LIGHT":
            o.visible_glossy = False
    kit.world_color((.10, .16, .34), .62)
    kit.sun(azimuth=-20, elevation=35, strength=.16, color=(.55, .70, 1.0), angle=3)
    eye = 2.2
    full = shot(samples, 0, eye)
    full = bake.lens_blur(full, 5)
    kit.world_color((0, 0, 0), 0)
    only(lambda name: name.startswith("Crown"))
    moves = shot(16, 0, eye)
    only(lambda name: name.startswith("Water"))
    wet = shot(16, 0, eye)
    grey = lambda a: np.clip(a[..., :1], 0, 1).repeat(3, -1)
    mask = np.concatenate([bake.lens_blur(grey(moves), 8)[..., :1], bake.lens_blur(grey(wet), 4)[..., :1]], -1)
    np.save(os.path.join(OUT, "lamp-mask.npy"), mask[::4, ::4].astype(np.float16))
    return 1.25 * full + .20 * soften(np.minimum(full, 4), 40)       # a little mist over the water



# ---------------------------------------------------------------- New Year's Eve: the doors stand open to the yard

def child(x, y, h, coat, arm):
    """A child in a padded coat, one arm stretched out with a sparkler in it."""
    cloth, skin, hair = material("Coat", color=coat, rough=.9), material("Skin", color=(.62, .36, .24), rough=.6), material("Hair", color=(.012, .010, .010), rough=.6)
    kit.ball("Coat", cloth, lambda v: Vector((v.x * .24 * h, v.y * .20 * h, v.z * .27 * h))).location = (x, y, .46 * h)
    for s in (-1, 1):
        tube("Leg", [(x + s * .09 * h, y, .26 * h), (x + s * .10 * h, y, 0)], .075 * h, hair, 2, 10)
        a = (x + s * .20 * h, y, .60 * h)
        b = (x + arm * .52 * h, y - .1, .78 * h) if s == arm else (x + s * .30 * h, y - .1, .36 * h)
        tube("Arm", [a, b], .068 * h, cloth, 2, 10)
    kit.ball("Head", skin, lambda v: v * .150 * h).location = (x, y, .86 * h)
    kit.ball("Cap", cloth, lambda v: Vector((v.x * .165 * h, v.y * .17 * h, max(-.1, v.z) * .17 * h))).location = (x, y + .01, .90 * h)
    kit.ball("Ball", material("Wool", color=(.9, .86, .78), rough=.95), lambda v: v * .05 * h).location = (x, y, 1.08 * h)
    at = (x + arm * .74 * h, y - .14, .98 * h)
    tube("Wire", [(x + arm * .52 * h, y - .1, .78 * h), at], .008, hair, 1, 5)
    kit.ball("Spark", glow("Spark", (1.0, .70, .32), 24), lambda v: v * .045, 10, 8).location = at
    kit.area((at[0], at[1] - .1, at[2]), (x, y, .7 * h), .2, 9, (1.0, .66, .30))


def eve():
    from outside import crown
    rng = random.Random(23)
    sky = lambda n: n.ramp(n.smooth(n.split(n.coord())[2], 0, 110), [(0, (.088, .062, .100)), (.25, (.040, .045, .105)), (1, (.008, .012, .045))])
    mesh("Sky", [(-400, 130, -5), (400, 130, -5), (400, 130, 160), (-400, 130, 160)], [(0, 1, 2, 3)], glow("Sky", sky, 1.0), smooth=False)
    red = material("Lacquer", lambda n: dict(color=n.mix(n.noise(n.coord(), 1.5, 4), (.24, .020, .012), (.36, .040, .020)), rough=.32, spec=.5))
    wood = material("Beam", lambda n: dict(color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (8, 1, 1)), 2, 4), (.085, .026, .013), (.15, .052, .026)), rough=.45))
    paper = material("Paper", color=(.62, .024, .014), rough=.75)
    gold = material("Gold", color=(.95, .58, .13), rough=.35, metal=.6)
    warm = material("Plaster", lambda n: dict(color=n.mix(n.noise(n.coord(), .9, 4), (.52, .32, .19), (.62, .41, .25)), rough=.9))
    tiles = material("Tiles", lambda n: dict(color=n.mix(n.wave(n.coord(), 1.3, direction="X"), (.020, .020, .024), (.075, .070, .072)), rough=.7))
    stone = material("Stone", lambda n: dict(color=n.mix(n.noise(n.coord(), 1.5, 5), (.20, .17, .15), (.32, .28, .24)), rough=.45))
    sheet("Floor", stone, 1, 1, lambda u, v: ((u - .5) * 80, 1 + 40 * v, 0))

    # the wall of the room: in the middle six doors stand open, beside them lattice windows and what hangs there
    Y = 9.0
    for s in (-1, 1):
        a, b = sorted((s * 6.1, s * 24))
        box(a, b, Y, Y + .3, 0, 5.6, warm)
        box(a, b, Y - .06, Y, 0, 1.0, wood)
        box(a, b, Y - .10, Y, .98, 1.08, wood)
        for x in (6.1, 11.4, 16.7):
            lathe("Column", [(0, 0), (.24, 0), (.20, .1), (.20, 5.6), (0, 5.6)], red, sharp=True, turns=24).location = (s * x, Y - .12, 0)
        x = s * 6.1
        box(x - .17, x + .17, Y - .40, Y - .35, 1.05, 3.45, paper)
        written("一夜连双岁" if s < 0 else "五更分二年", .40, (x, Y - .42, 2.25), gold, True)
        # a scroll with the one character, and a cabinet with a clock, oranges and a vase
        x = s * 8.75
        mesh("Fu", [(x + q * .86, Y - .07, 2.55 + r * .86) for q, r in ((0, -1), (1, 0), (0, 1), (-1, 0))], [(0, 1, 2, 3)], paper, smooth=False)
        written("福", .98, (x, Y - .09, 2.55), gold)
        box(x - 1.45, x + 1.45, Y - .75, Y - .1, 0, 1.02, wood)
        for k in range(3):
            box(x - 1.36 + k * .93, x - .50 + k * .93, Y - .78, Y - .74, .16, .88, red)
            kit.ball("Knob", gold, lambda v: v * .035, 10, 8).location = (x - .58 + k * .93, Y - .80, .55)
        orange = material("Orange", color=(.90, .30, .03), rough=.45)
        for p in ((-.17, 0, .09), (0, 0, .09), (.17, 0, .09), (-.085, 0, .23), (.085, 0, .23), (0, 0, .37)):
            kit.ball("Orange", orange, lambda v: v * .092, 16, 10).location = (x + s * .8 + p[0], Y - .45, 1.02 + p[2])
        vase = material("Vase", color=(.70, .71, .74), rough=.15)
        lathe("Vase", [(0, 0), (.09, 0), (.15, .18), (.13, .32), (.05, .44), (.07, .50), (0, .5)], vase, turns=24).location = (x - s * .85, Y - .45, 1.02)
        for _ in range(7):
            q = Vector((x - s * .85, Y - .45, 1.5))
            e = q + Vector((rng.gauss(0, .30), rng.gauss(0, .1), rng.uniform(.45, .85)))
            tube("Twig", [q, q.lerp(e, .5) + Vector((rng.gauss(0, .05), 0, 0)), e], .012, wood, 3, 5)
            crown("Bud", rng, material("Plum", color=(.85, .06, .10), rough=.7), [(tuple(q.lerp(e, t)), (.05, .05, .05)) for t in (.5, .7, .85, 1)], 9, .030)
        kit.area((x, Y - 1.6, 4.6), (x, Y, 1.9), 1.0, 78, (1.0, .66, .34))
    box(-24, 24, Y - .1, Y + .3, 5.50, 5.95, red)
    box(-24, 24, Y - .05, Y + .25, 5.95, 10, warm)
    box(-1.65, 1.65, Y - .16, Y - .11, 5.53, 5.92, paper)
    written("阖家团圆", .38, (0, Y - .18, 5.72), gold)
    kit.area((0, Y - 2.5, 4.2), (0, Y, 6.2), 5, 130, (1.0, .66, .34), 1.0)
    for s in (-1, 1):                 # the leaves of the door, folded back
        for k in range(3):
            g = kit.empty((s * (5.75 - k * .10), Y + .25 + k * .05, 0), (0, 0, s * math.radians(-58 + k * 7)))
            before = set(bpy.data.objects)
            lattice(0, 1.35, 1.25, 3.95, 0, red, material("Silk", color=(.75, .62, .45), rough=.9), 3)
            box(-.03, 1.38, -.06, .02, .0, 1.22, red)
            for o in set(bpy.data.objects) - before:
                o.parent = g
                if s > 0:
                    o.scale.x = -1
    # the veranda with its lanterns, and the yard with its people
    for x in (-5.0, -3.0, -1.0, 1.0, 3.0, 5.0):
        red_lantern(x, Y + 1.5, 4.10 + .12 * abs(x), .36, 2.0)
        tube("Cord", [(x, Y + 1.5, 4.4 + .12 * abs(x)), (x, Y + 1.5, 6.4)], .018, wood, 1, 5)
        kit.area((x, Y + 1.4, 3.0), (x, Y + 2.4, 0), .5, 20, (1.0, .24, .07))
    kit.area((0, Y + 1.2, 4.0), (0, Y + 7, 0), 7, 330, (1.0, .60, .28), 1.0)
    child(-3.55, 14.2, 1.16, (.62, .035, .030), 1)
    child(3.1, 13.4, 1.02, (.82, .42, .05), -1)
    child(4.25, 14.6, 1.24, (.05, .16, .40), -1)
    person(rng, -4.6, 15.4, (.10, .11, .16), 1.66)
    person(rng, 5.4, 15.8, (.34, .05, .07), 1.58)
    # a plum tree in flower, houses around the yard with lights in them
    bark = material("Bark", color=(.045, .030, .022), rough=.9)
    flower = kit.through(material("Plum", lambda n: dict(color=n.mix(n.random(), (.62, .035, .075), (.92, .16, .22)), rough=.7)), (.9, .1, .15), .3)
    for x, y, h in ((-7.4, 16.5, 4.6), (1.0, 19.0, 4.0), (8.0, 17.5, 4.8)):
        tips = []

        def grow(p, d, length, r, depth):
            q, v, pts = Vector(p), Vector(d), [Vector(p)]
            for _ in range(4):
                v = (v + Vector((rng.gauss(0, .24), rng.gauss(0, .24), rng.gauss(.05, .15)))).normalized()
                q = q + v * length / 4
                pts.append(q.copy())
            tube("Branch", pts, lambda t: r * (1 - .45 * t), bark, 2, 6)
            if depth < 3:
                tips.extend(pts[1:])
            if depth:
                for _ in range(3):
                    side = Vector((rng.gauss(0, 1), rng.gauss(0, .7), rng.uniform(.0, .8))).normalized()
                    grow(pts[rng.randrange(1, 5)], (v * .5 + side * .8).normalized(), length * rng.uniform(.55, .78), r * .58, depth - 1)
        grow((x, y, 0), (.05, 0, 1), h * .44, h * .024, 4)
        crown("Crown", rng, flower, [(tuple(p), (.10, .10, .09)) for p in tips], 6, .050)
        kit.area((x - .5, y - 2.0, .4), (x, y, h * .7), .8, 95, (1.0, .66, .38))
    lit = glow("Awake", lambda n: n.mix(n.smooth(n.noise(n.coord(), .7, 2), .3, .7), (1.0, .50, .16), (1.0, .66, .30)), 1.7)
    for c, y, w in ((-17, 27, 15), (0, 38, 24), (18, 27, 15)):
        box(c - w * .45, c + w * .45, y, y + 6, 0, 3.3, material("Brick", color=(.11, .10, .10), rough=.9))
        roof(c, y + 2.5, w, 8, 3.1, 2.3, tiles, None)
        for k in range(4):
            a = c - w * .40 + k * w * .205
            lattice(a, a + w * .17, 1.0, 2.6, y - .05, wood, lit, 3)
        for k in (-1, 0, 1):
            red_lantern(c + k * w * .30, y - 1.3, 2.75, .28, 2.0)


def feast(samples):
    from outside import soften
    import bake
    eve()
    for o in bpy.data.objects:
        if o.type == "LIGHT":
            o.visible_glossy = False
    kit.world_color((.10, .13, .30), .45)
    eye = 1.9
    full = bake.lens_blur(shot(samples, 0, eye), 5)
    kit.world_color((0, 0, 0), 0)
    only(lambda name: name.startswith(("Lantern", "Ring", "Tassel", "Crown")))
    moves = shot(16, 0, eye)
    only(lambda name: name.startswith("Sky"))
    open_ = shot(16, 0, eye)
    grey = lambda a: np.clip(a[..., :1], 0, 1).repeat(3, -1)
    mask = np.concatenate([bake.lens_blur(grey(moves), 9)[..., :1], bake.lens_blur(grey(open_), 5)[..., :1]], -1)
    np.save(os.path.join(OUT, "feast-mask.npy"), mask[::4, ::4].astype(np.float16))
    return full + .10 * soften(np.minimum(full, 4), 40)



# ---------------------------------------------------------------- a window over the town, on an evening with rain

def lights_of_town():
    """What is outside: blocks of flats with people at home, the street far below. Everything is far out of focus."""
    rng = random.Random(12)
    cloud = lambda n: n.math("MULTIPLY", n.math("SUBTRACT", n.noise(n.vmath("MULTIPLY", n.coord(), (1, 1, 2.6)), .016, 5, .6), .5), 70)
    sky = lambda n: n.ramp(n.smooth(n.math("ADD", n.split(n.coord())[2], cloud(n)), -12, 95), [(0, (.30, .21, .25)), (.22, (.145, .17, .29)), (.6, (.055, .095, .21)), (1, (.030, .055, .14))])
    mesh("Sky", [(-260, 170, -60), (260, 170, -60), (260, 170, 130), (-260, 170, 130)], [(0, 1, 2, 3)], glow("Sky", sky, 1.0), smooth=False)
    wall = [material("Flat %d" % k, color=c, rough=.9) for k, c in enumerate(((.050, .060, .088), (.072, .070, .088), (.040, .054, .082)))]
    warm = [glow("Lit %d" % k, c, e) for k, (c, e) in enumerate((((1.0, .55, .20), 2.6), ((1.0, .70, .38), 3.2), ((1.0, .42, .13), 2.0), ((.72, .86, 1.0), 1.7)))]
    for x, y, w, top in ((-62, 88, 26, 21), (-30, 112, 22, 33), (-7, 96, 15, 12), (14, 125, 24, 28), (38, 92, 20, 17), (64, 100, 26, 30), (-96, 120, 30, 27), (98, 125, 30, 20)):
        box(x - w / 2, x + w / 2, y, y + 12, -45, top, rng.choice(wall))
        for i in range(int(w / 3.1)):
            for k in range(int((top + 24) / 3.3)):
                if rng.random() < .34:
                    a, b = x - w / 2 + 1.1 + i * 3.1, top - 2.9 - k * 3.3
                    mesh("Window", [(a, y - .1, b), (a + 1.6, y - .1, b), (a + 1.6, y - .1, b + 1.7), (a, y - .1, b + 1.7)], [(0, 1, 2, 3)], rng.choices(warm, (5, 4, 3, 1))[0], smooth=False)
    # lamps along a street, and cars: they become discs of light
    street = [glow("Lamp", (1.0, .50, .15), 34), glow("Front", (1.0, .90, .72), 26), glow("Rear", (1.0, .045, .02), 20), glow("Green", (.06, 1.0, .48), 13)]
    for k in range(15):
        y = 44 + 5.2 * k
        for s in (-1, 1):
            kit.ball("Lamp", street[0], lambda v: v * .30, 10, 8).location = (-13 + .36 * (y - 44) + s * (8 - .03 * y), y, -5.4)
    for k in range(34):
        y = rng.uniform(42, 110)
        side = rng.choice((-1, 1))
        for d in (-.75, .75):
            kit.ball("Car", street[1 if side > 0 else 2], lambda v: v * .17, 8, 6).location = (-13 + .36 * (y - 44) - side * 2.6 + d, y, -9.6)
    for x, y, z, c in ((-3, 70, -5, 3), (17, 74, -6, 2), (-38, 66, -4, 0), (30, 60, -6.5, 0), (-25, 58, -7, 1), (44, 70, -4.5, 3), (52, 64, -7, 0), (-52, 74, -5, 2)):
        kit.ball("Light", street[c], lambda v: v * .34, 10, 8).location = (x, y, z)


def crane(at, turn, size, mat):
    """A bird folded from paper, on a thread."""
    g = kit.empty(at, (math.radians(6), 0, turn), size)
    body = [(0, 0, -.34), (-.16, 0, .06), (.16, 0, .06), (0, .07, .12), (0, -.07, .12)]
    mesh("Crane", body, [(0, 1, 3), (0, 3, 2), (0, 2, 4), (0, 4, 1)], mat, smooth=False, parent=g)
    for s in (-1, 1):
        mesh("Crane", [(-.15, s * .02, .05), (.15, s * .02, .05), (.05, s * .62, .50), (-.10, s * .60, .46)], [(0, 1, 2, 3)], mat, smooth=False, parent=g)
    mesh("Crane", [(.06, .02, -.2), (.06, -.02, -.2), (.56, 0, .42), (.15, .02, .03)], [(0, 1, 2), (0, 2, 3), (1, 3, 2)], mat, smooth=False, parent=g)
    mesh("Crane", [(.50, .015, .36), (.50, -.015, .36), (.56, 0, .42), (.74, 0, .26)], [(0, 1, 3), (0, 3, 2), (1, 2, 3)], mat, smooth=False, parent=g)
    mesh("Crane", [(-.06, .02, -.2), (-.06, -.02, -.2), (-.66, 0, .50), (-.15, .02, .03)], [(0, 1, 2), (0, 2, 3), (1, 3, 2)], mat, smooth=False, parent=g)


def room():
    """The near side: the frame, the sill and what stands on it, curtains, birds of paper on threads."""
    rng = random.Random(4)
    Y, L, R, LOW, TOP = 2.60, -1.98, 1.98, 1.36, 3.35
    paint = material("Paint", lambda n: dict(color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (1, 1, 9)), 2.2, 4), (.60, .51, .40), (.74, .65, .52)), rough=.45))
    plaster = material("Plaster", lambda n: dict(color=n.mix(n.noise(n.coord(), 1.2, 4), (.40, .46, .40), (.48, .53, .46)), rough=.9))
    mesh("Pane", [(L, Y + .02, LOW), (R, Y + .02, LOW), (R, Y + .02, TOP), (L, Y + .02, TOP)], [(0, 1, 2, 3)], glow("Pane", (1, 1, 1), 1.0), smooth=False)
    box(-4, L - .08, Y - .04, Y + .2, 0, 4, plaster)
    box(R + .08, 4, Y - .04, Y + .2, 0, 4, plaster)
    box(-4, 4, Y - .04, Y + .2, 0, LOW - .10, plaster)
    for x in (L - .04, -.68, .68, R + .04):
        box(x - .045, x + .045, Y - .06, Y + .05, LOW - .1, TOP, paint)
    for x in (L + .05, -.58, -.78, .58, .78, R - .05):
        box(x - .020, x + .020, Y - .025, Y + .03, LOW, TOP, paint)
    box(L - .1, R + .1, Y - .05, Y + .05, LOW - .1, LOW, paint)
    box(L, R, Y - .05, Y + .04, 2.72, 2.79, paint)
    box(L - .28, R + .28, Y - .40, Y, LOW - .15, LOW - .095, paint)
    top = LOW - .095
    cloth = kit.through(material("Curtain", lambda n: dict(color=n.mix(n.smooth(n.wave(n.coord(), 2.6, direction="Z"), .44, .52), (.58, .37, .16), (.66, .52, .33)), rough=.95)), (.9, .62, .3), .35)
    for s in (-1, 1):
        def fold(u, v, s=s):
            x = s * (1.72 + .98 * u + .10 * (1 - v) * (1 - u))
            return x, Y - .20 + .055 * math.sin(u * 44 + 1.2 * math.sin(v * 3)) + .03 * math.sin(u * 17), .62 + 3.0 * v
        sheet("Curtain", cloth, 170, 30, fold)
    # plants: one that hangs over the edge, one with upright leaves, a small cactus
    clay, white, blue = material("Pot", color=(.46, .17, .075), rough=.8), material("White pot", color=(.72, .70, .65), rough=.3), material("Blue pot", color=(.075, .18, .30), rough=.25)
    green = kit.through(material("Leaf", lambda n: dict(color=n.mix(n.random(), (.055, .15, .035), (.17, .29, .070)), rough=.45)), (.3, .6, .1), .3)

    def leaf(at, way, size, droop=.4):
        way, side = Vector(way).normalized(), Vector(way).cross(Vector((0, 0, 1))).normalized()
        def f(u, v):
            w = math.sin(math.pi * min(1, v ** .62)) * .44
            p = Vector(at) + way * v * size + side * (u - .5) * 2 * w * size
            return p.x, p.y, p.z - droop * size * v * v + .16 * size * abs(u - .5)
        sheet("Leaf", green, 4, 8, f)
    x = -1.22
    lathe("Pot", [(0, 0), (.085, 0), (.125, .17), (.135, .17), (.135, .205), (.115, .205), (.105, .18), (0, .18)], white, turns=40).location = (x, Y - .22, top)
    for k in range(46):
        a, d = rng.uniform(0, 6.28), rng.uniform(.02, .12)
        leaf((x + d * math.cos(a), Y - .22 + d * math.sin(a) * .8, top + .19 + rng.uniform(0, .14)), (math.cos(a), math.sin(a) * .7, rng.uniform(.2, 1.1)), rng.uniform(.09, .16))
    for k in range(4):
        q = Vector((x - .1 + .08 * k, Y - .34, top + .19))
        for j in range(rng.choice((5, 7, 8))):
            leaf(q, (rng.choice((-1, 1)), -.6, rng.uniform(-.2, .3)), rng.uniform(.07, .11), .6)
            q = q + Vector((rng.gauss(0, .025), -.012, -.055))
    x = .16
    lathe("Pot", [(0, 0), (.060, 0), (.085, .11), (.092, .11), (.092, .135), (.078, .135), (0, .12)], clay, turns=36).location = (x, Y - .24, top)
    ball = kit.ball("Cactus", material("Cactus", lambda n: dict(color=n.mix(n.noise(n.coord(), 20, 3), (.045, .13, .055), (.09, .22, .08)), rough=.7)), lambda v: Vector((v.x, v.y, v.z * 1.15)) * .085 * (1 + .07 * math.cos(11 * math.atan2(v.y, v.x))), 90, 30)
    ball.location = (x, Y - .24, top + .205)
    kit.ball("Flower", material("Flower", color=(.85, .12, .22), rough=.6), lambda v: v * .024, 12, 8).location = (x + .02, Y - .25, top + .305)
    x = 1.13
    lathe("Pot", [(0, 0), (.075, 0), (.10, .05), (.108, .15), (.098, .19), (.088, .19), (0, .17)], blue, turns=40).location = (x, Y - .22, top)
    for k in range(13):
        a = rng.uniform(0, 6.28)
        tip = Vector((x + .10 * math.cos(a), Y - .22 + .05 * math.sin(a), top + rng.uniform(.42, .68)))
        foot = Vector((x + .035 * math.cos(a), Y - .22 + .03 * math.sin(a), top + .15))
        w = rng.uniform(.020, .030)
        sheet("Leaf", green, 2, 12, lambda u, v: tuple(foot.lerp(tip, v) + Vector(((u - .5) * 2 * w * (1 - v ** 3) + .02 * math.sin(v * 5 + a), 0, 0))))
    papers = [material("Paper %d" % k, color=c, rough=.8) for k, c in enumerate(((.80, .16, .10), (.90, .58, .10), (.16, .42, .52), (.86, .80, .68), (.84, .36, .38)))]
    thread = material("Thread", color=(.5, .45, .38), rough=.9)
    for x, long in ((-.36, .62), (-.02, .92), (.36, .50), (1.52, .80), (-1.66, .74)):
        tube("Thread", [(x, Y - .16, 3.6), (x, Y - .16, 3.05 - long)], .0016, thread, 1, 4)
        for k in range(3 if long > .6 else 2):
            crane((x, Y - .16, 3.05 - long + .24 * k), rng.uniform(-.7, .7) + (math.pi if rng.random() < .5 else 0), .105, papers[rng.randrange(5)])
    # the lamp on the desk lights it from below at the right, the sky a little from outside
    kit.area((1.5, .35, 1.75), (.2, Y, 1.7), .30, 30, (1.0, .66, .34))
    kit.area((0, Y + .5, 2.7), (0, Y - .4, 1.3), 2.6, 9, (.36, .56, 1.0))


def desk(samples):
    """The pane is left out of the picture of the room: what is outside is put in behind it, far more out of focus. The
    mask says in red where there is glass for the rain to run down, in green what hangs and sways."""
    import bake
    lights_of_town()
    kit.world_color((.05, .08, .18), .6)
    outside = bake.lens_blur(shot(samples, 0), 21)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    room()
    kit.world_color((.20, .24, .36), .22)
    pane = next(o for o in bpy.data.objects if o.name.startswith("Pane"))
    pane.hide_render = True
    # black where one looks out
    lights = [o for o in bpy.data.objects if o.type == "LIGHT"]
    bpy.context.scene.render.film_transparent = True
    inside = bake.lens_blur(shot(samples, 0), 6)
    bpy.context.scene.render.film_transparent = False
    pane.hide_render = False
    for o in lights:
        o.hide_render = True
    kit.world_color((0, 0, 0), 0)
    only(lambda name: name.startswith("Pane"))
    glass = shot(16, 0)
    only(lambda name: name.startswith(("Curtain", "Crane", "Thread")))
    hangs = shot(16, 0)
    grey = lambda a: np.clip(a[..., :1], 0, 1).repeat(3, -1)
    glass = bake.lens_blur(grey(glass), 6)[..., :1]
    mask = np.concatenate([glass, bake.lens_blur(grey(hangs), 9)[..., :1]], -1)
    np.save(os.path.join(OUT, "desk-mask.npy"), mask[::2, ::2].astype(np.float16))
    return inside + glass * outside


def main():
    p = argparse.ArgumentParser()
    p.add_argument("place")
    p.add_argument("--samples", type=int, default=256)
    p = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
    os.makedirs(OUT, exist_ok=True)
    kit.reset()
    kit.engine(p.samples)
    a = globals()[p.place](p.samples)
    np.save(os.path.join(OUT, p.place + "-back.npy"), a.astype(np.float16))
    import bake
    print("BEHIND", p.place, a.shape, "max", a.max(), "mean", a.mean((0, 1)), flush=True)
    bake.picture(p.place + "-back-look", a)


if __name__ == "__main__":
    main()
