"""A table at the window of a train through the spring fields of Jiangsu. The country outside is made by outside.py."""
import math
import os
import random

import bpy
import numpy as np
from mathutils import Vector

import bake
import kit
import places
import things as T
from kit import OUT, area, lathe, material, mesh, sheet, sun, tube, world_hdri

WALL = -46.0            # the inner face of the wall
LEFT, RIGHT, LOW, HIGH, ROUND = -77.0, 73.0, -2.6, 61.0, 8.0      # the window


def veneer():
    """Pale wood under hard lacquer, rubbed by many sleeves."""
    def tone(n, c):
        p = n.coord()
        c = n.hsv(c, hue=0.487, sat=1.62, val=0.47)
        c = n.mix(0.46, c, (0.215, 0.096, 0.032))
        broad = n.noise(n.vmath("MULTIPLY", p, (0.8, 3.0, 1)), 2.6, 4, 0.55)
        c = n.mix(n.smooth(broad, 0.35, 0.72, 0, 0.34), c, (0.105, 0.048, 0.019))
        return c

    def extra(n, out):
        p = n.coord()
        worn = n.noise(p, 7, 7, 0.66)
        fine = n.noise(n.vmath("MULTIPLY", p, (1, 0.25, 1)), 700, 2, 0.5)
        return dict(coat=0.32, coat_rough=n.smooth(worn, 0.35, 0.72, 0.12, 0.38), spec=0.4, rough=n.smooth(fine, 0.3, 0.7, 0.42, 0.6))
    return places.photo("natural_walnut_veneer", "4k", 1.25, (0.13, 0.31), 0, tone, bump=0.0004, rough=(0.3, 0.8), normal=0.5, extra=extra)


@T.once
def panel():
    def build(n):
        p = n.coord()
        grain = n.noise(p, 900, 2)
        return dict(color=n.mix(n.smooth(n.noise(p, 3, 4), .3, .8, 0, .25), (.60, .585, .55), (.50, .475, .43)), rough=.5, normal=n.bump(grain, .0003, .25))
    return material("Panel", build)


def rounded(x0, x1, y0, y1, r, steps=9):
    out = []
    for cx, cy, a in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)):
        for k in range(steps + 1):
            t = math.radians(a + 90 * k / steps)
            out.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return out


def ring(name, loops, mat):
    """Skin between closed loops of the same number of points (x, y, z of the game)."""
    from world import P
    n = len(loops[0])
    verts = [P(x, z, y) for loop in loops for x, y, z in loop]
    faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(loops) - 1) for i in range(n)]
    return mesh(name, verts, faces, mat)


def window(x0, x1, low=LOW, high=HIGH):
    """From the wall over a soft edge into the depth, a rubber lip, and the metal behind it."""
    def loop(d, z, r=ROUND):
        return [(x, y, z) for x, y in rounded(x0 + d, x1 - d, low + d, high - d, max(1, r - d))]
    rubber = material("Rubber", color=(.018, .019, .021), rough=.42)
    frame = material("Frame", color=(.50, .51, .52), rough=.34, metal=.85)
    out = [ring("Reveal", [loop(-2.2, WALL), loop(-1.2, WALL + .35), loop(-.4, WALL + .1), loop(0, WALL - .6), loop(.35, WALL - 3.2)], panel()),
           ring("Lip", [loop(.3, WALL - 3.0), loop(.9, WALL - 2.7), loop(1.35, WALL - 3.1), loop(1.4, WALL - 4.2)], rubber),
           ring("Metal", [loop(1.3, WALL - 3.9), loop(2.0, WALL - 3.9), loop(2.1, WALL - 4.6)], frame)]
    return out


def wall():
    """What is left of the wall around the windows, as strips: no light has to get through it."""
    from world import P
    out = []

    def strip(x0, x1, y0, y1):
        out.append(sheet("Wall", panel(), 1, 1, lambda u, v: P(x0 + (x1 - x0) * u, WALL, y0 + (y1 - y0) * v)))
    m = 2.2
    openings = [(-250, LEFT - 13), (LEFT, RIGHT), (RIGHT + 13, 250)]
    for a, b in openings:
        out += window(a, b)
        strip(a - m, b + m, -40, LOW - m)
        strip(a - m, b + m, HIGH + m, 100)
        for cx, cy, dx, dy in ((a - m, LOW - m, 1, 1), (b + m, LOW - m, -1, 1), (a - m, HIGH + m, 1, -1), (b + m, HIGH + m, -1, -1)):   # the corners
            r = ROUND + m
            pts = [(cx, cy)] + [(cx + dx * r * (1 - math.cos(t)), cy + dy * r * (1 - math.sin(t))) for t in np.linspace(0, math.pi / 2, 9)]
            out.append(mesh("Corner", [P(x, WALL, y) for x, y in pts], [(0, k, k + 1) for k in range(1, len(pts) - 1)], panel(), smooth=False))
    for a, b in ((LEFT - 13 + m, LEFT - m), (RIGHT + m, RIGHT + 13 - m)):
        strip(a, b, -40, 100)
    # a ledge below the window, where the heating is
    grey = material("Ledge", color=(.30, .31, .32), rough=.38, metal=.5)
    out.append(sheet("Ledge", grey, 1, 6, lambda u, v: P(-250 + 500 * u, WALL + 5.2 * v ** 1.0, LOW - 3.1 - 1.2 * max(0, v - .7) ** 2 * 9)))
    for o in out:
        o.visible_shadow = False
    return out


def curtain(x0, x1, seed=0):
    from world import P
    from mathutils import noise
    cloth = kit.through(material("Curtain", lambda n: dict(color=n.mix(n.smooth(n.noise(n.vmath("MULTIPLY", n.coord(), (260, 260, 900)), 1, 2), .3, .7), (.030, .085, .110), (.055, .130, .160)), rough=.85, sheen=.25)), (.06, .19, .23), .30)

    def s(u, v):
        t = u * 5.5 + .35 * noise.noise(Vector((u * 5, v * 1.1, seed)))
        fold = math.sin(t * 2 * math.pi)
        tie = 1 - .22 * math.exp(-((v - .18) / .13) ** 2)         # a little closer together at the height of the strap
        mid = (x0 + x1) / 2
        x = mid + (x0 + (x1 - x0) * u - mid) * tie + .5 * math.cos(t * 2 * math.pi)
        return P(x, WALL + 2.6 + 1.5 * fold * tie, -3 + 70 * v)
    o = sheet("Curtain", cloth, 190, 26, s)
    o.visible_shadow = False
    return o


# ---------------------------------------------------------------- what one takes along

def printed(text, size, center, radius, mat, lift=0.0004, turn=0.0, parent=None, taper=0.0):
    """Letters around an upright cup: centre (angle in degrees, height)."""
    data = bpy.data.curves.new("Text", "FONT")
    data.body, data.size, data.align_x, data.align_y = text, size, "CENTER", "CENTER"
    data.font = bpy.data.fonts.load(os.path.join(kit.FONTS, FONT), check_existing=True)
    data.resolution_u = 5
    o = bpy.data.objects.new("Text", data)
    me = bpy.data.meshes.new_from_object(o)
    verts = []
    for v in me.vertices:
        a = math.radians(center[0]) + v.co.x / radius
        z = center[1] + v.co.y
        r = radius + taper * (z - center[1]) + lift
        verts.append((r * math.cos(a), r * math.sin(a), z))
    return mesh("Print", verts, [tuple(p.vertices) for p in me.polygons], mat, smooth=False, parent=parent)


FONT = "SmileySans-Oblique.otf"


def noodles(loc, turn=0.0):
    """A cup of instant noodles while one waits: the lid is held down by the fork."""
    g = kit.empty(loc, (0, 0, turn))
    top, low, h = .0520, .0385, .098
    slope = (top - low) / h

    def paper(n):
        p = n.coord()
        x, y, z = n.split(p)
        a = n.math("ARCTAN2", y, x)
        swing = n.math("ADD", n.math("MULTIPLY", n.math("SINE", n.math("ADD", n.math("MULTIPLY", a, 2.0), .6)), .009), .034)
        red = n.mix(n.smooth(z, .02, .09), (.42, .012, .010), (.60, .022, .012))
        c = n.mix(n.smooth(n.math("SUBTRACT", z, swing), -.0004, .0004), (.88, .47, .06), red)
        c = n.mix(n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", z, n.math("ADD", swing, .0026))), .0011, .0007), c, (.90, .84, .70))
        c = n.mix(n.smooth(z, .0905, .0909), c, (.86, .83, .76))
        return dict(color=c, rough=.34, coat=.25, coat_rough=.2)
    card = material("Cup paper", paper)
    lathe("Cup", [(0, .003), (low - .002, .003), (low - .001, 0), (low, .001), (low + .0006, .004), (top - .0006, h - .003), (top + .0015, h - .001), (top + .0022, h), (top + .0012, h + .0016), (top - .0008, h + .0008), (top - .0012, h - .004), (0, h - .004)], card, 3, 96, parent=g)
    white, gold = material("White ink", color=(.88, .84, .76), rough=.4), material("Gold ink", color=(.90, .58, .12), rough=.35)
    for t, size, at in (("牛", .030, (-128, .060)), ("肉", .030, (-94, .060)), ("面", .030, (-60, .060))):
        printed(t, size, at, low + slope * at[1], white, parent=g, taper=slope)
    printed("热汤", .0125, (-94, .0195), low + slope * .0195, material("Red ink", color=(.45, .02, .012), rough=.4), parent=g, taper=slope)
    # the lid: paper with foil beneath, pulled up at one side
    foil = material("Lid", lambda n: dict(color=n.mix(n.smooth(n.vmath("LENGTH", n.vmath("MULTIPLY", n.coord(), (1, 1, 0))), .0335, .0338), (.60, .025, .014), (.88, .80, .62)), rough=.3, coat=.3))

    def lid(u, v):
        a, r = u * 2 * math.pi, v * (top + .0022)
        x, y = r * math.cos(a), r * math.sin(a)
        up = max(0, x * math.cos(.6) + y * math.sin(.6) - .012)
        return x, y, h + .0022 + 5.2 * up ** 2 + .0006 * math.sin(a * 5) * v
    sheet("Lid", foil, 72, 16, lid, parent=g, thickness=.0005)
    sheet("Tab", foil, 6, 6, lambda u, v: ((top + .001 + .016 * v) * math.cos(3.75) - (u - .5) * .018 * (1 - .4 * v) * math.sin(3.75) * -1, (top + .001 + .016 * v) * math.sin(3.75) + (u - .5) * .018 * (1 - .4 * v) * -math.cos(3.75), h + .0022 - .006 * v ** 2), parent=g, thickness=.0005)
    for t, x, y, s in (("牛肉面", -.001, .001, .0185),):
        data = bpy.data.curves.new("Lid text", "FONT")
        data.body, data.size, data.align_x, data.align_y, data.extrude = t, s, "CENTER", "CENTER", .0001
        data.font = bpy.data.fonts.load(os.path.join(kit.FONTS, FONT), check_existing=True)
        me = bpy.data.meshes.new_from_object(bpy.data.objects.new("Lid text", data))
        q = -turn
        vs = []
        for v in me.vertices:
            X, Y = x + v.co.x * math.cos(q) - v.co.y * math.sin(q), y + v.co.x * math.sin(q) + v.co.y * math.cos(q)
            up = max(0, X * math.cos(.6) + Y * math.sin(.6) - .012)
            vs.append((X, Y, h + .0029 + 5.2 * up ** 2 + v.co.z))
        mesh("Lid text", vs, [tuple(p.vertices) for p in me.polygons], white, smooth=False, parent=g)
    # a fork of clear plastic through the rim
    plastic = material("Fork", color=(.93, .94, .93), rough=.16, trans=.35, ior=1.46, spec=.6)
    f = kit.empty((-.030, -.040, h + .0035), (0, math.radians(-9), math.radians(212)))
    f.parent = g
    sheet("Handle", plastic, 30, 6, lambda u, v: (-.030 + .088 * u, (v - .5) * (.0085 - .003 * math.sin(u * 3.1)), .0035 * u - .0016 * (2 * v - 1) ** 2 + .0014), parent=f, thickness=.0012)
    for k in range(4):
        y = (k - 1.5) * .0042
        tube("Prong", [(.055, y * .7, .0045), (.066, y * 1.15, .004), (.078, y * 1.15, .001), (.092, y, .003)], lambda t: .0013 * (1 - .5 * t), plastic, 5, 8, parent=f)
    return g


def steel_cup(loc, turn=0.0, h=.215, r=.0335):
    """The bottle with hot water that everybody has along."""
    g = kit.empty(loc, (0, 0, turn))
    paint = material("Lacquer", lambda n: dict(color=n.mix(n.smooth(n.split(n.coord())[2], .01, .15), (.010, .045, .070), (.018, .085, .115)), rough=n.smooth(n.noise(n.coord(), 1600, 2), .3, .7, .30, .44), metal=.35, coat=.5, coat_rough=.14,
                                                  normal=n.bump(n.noise(n.coord(), 1900, 2), .0002, .3)))
    steel = material("Steel", lambda n: dict(color=(.66, .65, .63), metal=1, rough=n.smooth(n.noise(n.vmath("MULTIPLY", n.coord(), (1, 1, 160)), 14, 3), .3, .7, .16, .34)))
    lathe("Foot", [(0, .0008), (r - .004, .0008), (r - .001, .002), (r - .0006, .012), (r - .001, .013)], steel, 4, 96, parent=g)
    lathe("Body", [(r - .002, .0125), (r, .0135), (r, .05), (r, h - .062), (r - .001, h - .056), (r - .0055, h - .049), (r - .0065, h - .046)], paint, 5, 96, parent=g)
    lathe("Neck", [(r - .0066, h - .047), (r - .0066, h - .040), (r - .0052, h - .0395), (r - .005, h - .037), (r - .0066, h - .0365)], steel, 3, 96, parent=g)
    lathe("Cap", [(r - .006, h - .0358), (r - .003, h - .0352), (r - .0028, h - .006), (r - .005, h - .001), (r - .010, h), (0, h)], steel, 4, 96, parent=g)
    printed("一路平安", .0150, (-103, .092), r, material("White paint", color=(.80, .78, .70), rough=.45), lift=.0002, parent=g)
    return g


def lunch_box(loc, turn=0.0):
    """An old aluminium box with the eggs from home."""
    g = kit.empty(loc, (0, 0, turn))
    tin = material("Aluminium", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 60, 5), .45, .75, 0, .5), (.66, .66, .65), (.48, .48, .47)), metal=1, rough=n.smooth(n.noise(n.coord(), 130, 6, .7), .3, .75, .24, .50),
                                             normal=n.bump(n.noise(n.coord(), 36, 3), .0014, .35)))
    w, d, h = .082, .056, .040

    def loop(k, z, r=.022):
        return [(x, y, z) for x, y in rounded(-w + k, w - k, -d + k, d - k, max(.002, r - k), 7)]
    loops = [loop(.012, .0006), loop(.005, .0012), loop(.0015, .005), loop(.0008, .03), loop(0, h - .004), loop(-.0022, h - .0035), loop(-.0026, h - .0015), loop(-.0018, h), loop(.0004, h), loop(.0014, h - .004), loop(.0022, .03), loop(.003, .006), loop(.007, .0028)]
    n = len(loops[0])
    v = [q for l in loops for q in l]
    faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(loops) - 1) for i in range(n)]
    faces += [tuple(range(n))[::-1], tuple(range((len(loops) - 1) * n, len(loops) * n))]
    kit.outward(mesh("Box", v, faces, tin, parent=g))
    for x, y, z, t, tilt, skin in ((-.050, .018, .028, 30, 8, T.tea_egg_skin(0)), (-.046, -.026, .028, 110, -6, T.tea_egg_shell(1)), (.004, .022, .029, -40, 10, T.tea_egg_shell(2)),
                                   (.000, -.024, .028, 75, 4, T.tea_egg_skin(3)), (.050, .006, .030, 10, -14, T.tea_egg_shell(4))):
        T.egg((x, y, z), t, tilt, skin, g, .98)
    return g


def soda(loc, turn=0.0, h=.205):
    """Orange pop in a bottle that goes back to the shop."""
    g = kit.empty(loc, (0, 0, turn))
    r = .0295
    wall = [(r - .006, .0012), (r - .001, .0025), (r, .008), (r, .03), (r - .0012, .05), (r, .07), (r, .100), (r - .003, .118), (r - .011, .142), (.0128, .165), (.0120, .190), (.0136, .192), (.0140, .196), (.0132, .2), (.0138, .2025), (.0126, h)]
    clear = T.glass((.93, .98, .95), .9)
    lathe("Bottle", [(0, .003)] + wall + [(.0105, h - .0005), (.0098, .19), (.0100, .166), (r - .0138, .142), (r - .0058, .118), (r - .0028, .1), (r - .0028, .008), (0, .0062)], clear, 4, 96, parent=g)
    pop = material("Pop", color=(1.0, .27, .010), rough=.05, trans=.45, ior=1.34, sss=.9, sss_radius=(1.0, .42, .05), sss_scale=.03)
    lathe("Drink", [(0, .0064), (r - .0031, .0084), (r - .0031, .1), (r - .0061, .118), (r - .0125, .137), (r - .0128, .1385), (0, .138)], pop, 4, 96, parent=g)
    printed("桔子汽水", .0150, (-92, .063), r - .0006, material("Enamel", color=(.90, .88, .82), rough=.35), lift=.0004, parent=g)
    for q in (.0455, .081):
        lathe("Line", [(r - .0006, q), (r + .0004, q + .0002), (r + .0004, q + .0014), (r - .0006, q + .0016)], material("Enamel 2", color=(.88, .86, .80), rough=.35), 2, 96, parent=g)
    stripes = material("Straw", lambda n: dict(color=n.mix(n.smooth(n.math("SINE", n.math("ADD", n.math("MULTIPLY", n.split(n.coord())[2], 420), n.math("ARCTAN2", n.split(n.coord())[1], n.split(n.coord())[0]))), -.1, .1), (.85, .83, .78), (.62, .03, .02)), rough=.4))
    s = tube("Straw", [(.004, 0, .012), (-.003, .002, .15), (-.0085, .004, .215), (-.022, .008, .250)], .0027, stripes, 8, 14, parent=g)
    return g


def ticket(loc, turn, front=True):
    """Blue and thin; where it goes is the joke of the evening before."""
    g = kit.empty(loc, (0, 0, turn))
    w, h = .0860, .0540

    def face(n):
        p = n.coord()
        x, y, z = n.split(p)
        fine = n.wave(p, 210, 3, 2, "DIAGONAL")
        c = n.mix(n.smooth(y, -.027, .027), (.045, .130, .200), (.130, .240, .290))
        c = n.mix(n.math("MULTIPLY", fine, .22), c, (.04, .12, .20))
        return dict(color=c, rough=.45)
    blue = material("Ticket", face)
    from mathutils import noise
    o = sheet("Ticket", blue, 24, 16, lambda u, v: ((u - .5) * w, (v - .5) * h, .0009 + .0035 * max(0, u - .55) ** 2 * 4 + .0006 * noise.noise(Vector((u * 2, v * 2, 3)))), parent=g, thickness=.0003)
    ink, red = material("Ink", color=(.02, .022, .028), rough=.5), material("Red", color=(.62, .05, .03), rough=.5)

    def write(t, size, x, y, mat):
        data = bpy.data.curves.new("T", "FONT")
        data.body, data.size, data.align_x, data.align_y = t, size, "CENTER", "CENTER"
        data.font = bpy.data.fonts.load(os.path.join(kit.FONTS, FONT), check_existing=True)
        me = bpy.data.meshes.new_from_object(bpy.data.objects.new("T", data))
        mesh("T", [(v.co.x + x, v.co.y + y, .0016 + .0035 * max(0, (v.co.x + x) / w + .5 - .55) ** 2 * 4) for v in me.vertices], [tuple(q.vertices) for q in me.polygons], mat, smooth=False, parent=g)
    write("淮安", .0195, -.0255, .009, ink)
    write("南京", .0195, .0255, .009, ink)
    write("掼888", .0070, 0, .0105, ink)
    write("08 车 08 号", .0062, -.021, -.003, ink)
    write("靠窗", .0062, .024, -.003, ink)
    write("8888", .0058, -.030, .0225, red)
    for i in range(7):       # the little square that the gate reads
        for j in range(7):
            if (i * 3 + j * 5 + i * j) % 3:
                x, y = .024 + i * .0019, -.0225 + j * .0019
                mesh("Dot", [(x, y, .00175), (x + .0019, y, .00175), (x + .0019, y + .0019, .00175), (x, y + .0019, .00175)], [(0, 1, 2, 3)], ink, smooth=False, parent=g)
    return g


# ---------------------------------------------------------------- the country

def layer(name):
    return np.load(os.path.join(OUT, "train-%s.npy" % name)).astype(np.float32)


EYE, DROP = 7.0, -.318       # the railway lies on a bank; seen from above the table, the horizon is lower than it is


def country(sky):
    """What the game draws, at one moment and for its camera while playing: for glass and steel to show."""
    from outside import STRIPS
    x0, x1, y0, y1 = sky["span"]
    h, w = 1160, 2048
    X, Y = np.meshgrid(np.linspace(x0, x1, w), np.linspace(y0, y1, h))
    depth = sky["distance"] + 42
    dx, dy = X / depth, (Y - 33) / depth - DROP
    clouds, field = layer("sky"), layer("ground")

    def pick(a, u, v):
        return a[np.clip((v * a.shape[0]).astype(int), 0, a.shape[0] - 1), ((u % 1) * a.shape[1]).astype(int)]
    look_up = lambda e: pick(clouds, dx * .16 + .18, np.clip(e, 0, 1) / .84)[..., :3]
    out = look_up(np.arctan(np.maximum(dy, 0)))

    def strips(out, dy, names):
        for name in names:
            period, high, _, away = STRIPS[name]
            v = (EYE + dy * away) / high if name != "mirror" else 0
            c = pick(layer(name), dx * away / period, np.clip(v, 0, .999))
            a = c[..., 3:4] * ((v > 0) & (v < 1))[..., None]
            out = out * (1 - a) + c[..., :3] * a
        return out
    out = strips(out, dy, ("far",))
    down = np.maximum(-dy, 1e-4)
    away = EYE / down
    g = pick(field, dx * away / 170, (away / 170) % 1)
    water = look_up(np.arctan(down)) * .8
    g = np.where(g[..., 3:4] > .5, g[..., :3], water)
    out = np.where((dy < 0)[..., None], g, out)
    return strips(out, dy, ("mid", "near")).astype(np.float32)


def place():
    import world
    from world import P, free, spare, strewn, table
    bake.TEXELS.update(wall=2048, noodles=2048, box=2048, soda=1024, steel=1024, tickets=1024)
    bake.BUDGET.update(wall=16000, noodles=26000, box=30000, soda=16000, steel=12000, tickets=9000, curtain=9000)
    bake.PROJECTED.update({"tickets", "curtain"})
    light = dict(azimuth=57, elevation=40, strength=6.6, color=(1.0, 0.86, 0.66), angle=0.7, leaves=.72,
                 sky=dict(span=(-300, 300, -190, 150), picture=country, layers={k: layer(k) for k in ("far", "mid", "near", "ground", "sky")}))
    world_hdri("lythwood_room", "2k", 0.50, turn=100, clamp=3.0, saturation=0.25, tint=(.74, .95, 1.25))
    sun(**{k: light[k] for k in ("azimuth", "elevation", "strength", "color", "angle")})
    day = area(P(0, WALL - 2, 30), P(0, -5, 0), 1.45, 15, (.72, .86, 1.0), .6, spread=160)
    day["still"] = 1
    day.visible_camera = day.visible_glossy = False
    groups = {"table": table(veneer(), straight=True)}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    rng = random.Random(4)
    group("wall", wall)
    group("curtain", lambda: curtain(56, 74))
    group("noodles", lambda: noodles(P(-15.5, -27.5), math.radians(8)))
    group("box", lambda: lunch_box(P(15.5, -27.0), math.radians(-7)))
    group("steel", lambda: steel_cup(P(37, -25.5), math.radians(6)))
    group("soda", lambda: soda(P(-41, -24.5), math.radians(-14)))
    group("tickets", lambda: (ticket(P(38, -11.5, .02), math.radians(-16)), ticket(P(40.5, -14, .16), math.radians(-31))))
    group("seeds", lambda: T.scatter_seeds(rng, strewn(rng, 22, -35.5, -11, 2.6, 2.2, free) + strewn(rng, 8, -33, -9, 5, 4, free), husks=.5))
    groups["spare"] = spare(kit.ball("seed", T.sunflower(), T.seed_shape(0.0135, 0.0066, 0.0036), 20, 12),
                            T.leaf(P(0, 0), 0, "LeafSet007", (1, 0), 0.070, 0.8, 0.5, 3, 0.85))
    return groups, light
