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
    data.clip_end = 2000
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
    """Two curved slopes with corners that point up, snow on them, dark tiles looking out below."""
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
        bumps = lambda u, v, s=s: (lambda p: (p[0], p[1], p[2] + .05 * noise.noise(Vector((p[0] * 1.3, p[1] * 2, 1)))))(slope(s, .20, -.22)(u, v))
        sheet("Snow", snow, 90, 18, bumps, parent=g, thickness=.20)
    top = eaves + rise
    tube("Ridge", [(-w * .96, 0, top + .32), (-w * .6, 0, top + .22), (0, 0, top + .2), (w * .6, 0, top + .22), (w * .96, 0, top + .32)], .26, snow, 6, 10, parent=g)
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


def red_lantern(x, y, z, r, strength=3.2):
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
        red_lantern(c - 6.8 + k * 3.4, Y - .1, 3.15, .36)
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
    red_lantern(gx - 2.35, wy - .35, 2.55, .30)
    red_lantern(gx + 2.35, wy - .35, 2.55, .30)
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
