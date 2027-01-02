"""A desk by the window, on an evening with rain. The eggs sit among the pencils. The window is made by behind.py."""
import math
import os
import random

import bpy
from mathutils import Vector, noise

import bake
import behind
import kit
import things as T
from kit import area, ball, lathe, material, mesh, sheet, tube, world_color


def mat():
    """A green cutting mat on a desk of pale wood: a fine grid in centimetres, rubbed away where one has worked."""
    from world import BACK
    x0, x1, far, near, thick = -.505, .505, -BACK / 100 - .035, -.47, .0

    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        # the desk
        q = n.vmath("MULTIPLY", p, (1.6, 14, 14))
        ring = n.wave(n.vmath("ADD", q, n.join(0, n.math("MULTIPLY", n.noise(p, 3.1, 3), 3.2), 0)), .55, 5.5, 4, "Y")
        fibre = n.noise(n.vmath("MULTIPLY", p, (9, 420, 1)), 1, 4, .6)
        wood = n.mix(ring, (.47, .28, .135), (.60, .385, .205))
        wood = n.mix(n.smooth(fibre, .48, .72, 0, .45), wood, (.34, .185, .080))
        # the mat
        worn = n.smooth(n.noise(p, 5.2, 5, .62), .40, .66)
        c = n.mix(n.noise(p, 2.3, 5, .6), (.014, .115, .088), (.022, .150, .112))
        c = n.mix(n.smooth(n.noise(p, 700, 2), .55, .7, 0, .25), c, (.035, .19, .150))

        def line(v, step, width):
            """1 on lines `step` apart."""
            t = n.math("ABSOLUTE", n.math("SUBTRACT", n.math("FRACT", n.math("ADD", n.math("DIVIDE", v, step), 50.5)), .5))
            return n.smooth(t, width / step, width / step * .55)
        fine = n.math("MAXIMUM", line(x, .01, .00016), line(y, .01, .00016))
        bold = n.math("MAXIMUM", line(x, .05, .00034), line(y, .05, .00034))
        ink = n.math("MAXIMUM", n.math("MULTIPLY", fine, .09), n.math("MULTIPLY", bold, .21))
        ink = n.math("MULTIPLY", ink, n.smooth(worn, 0, 1, .55, 1.0))
        # softest where cards are played: nothing there may be a stronger line than their edges
        mid = n.vmath("LENGTH", n.vmath("MULTIPLY", n.vmath("ADD", p, (0, -.05, 0)), (1, 1.25, 0)))
        ink = n.math("MULTIPLY", ink, n.smooth(mid, .10, .34, .45, 1.0))
        # two slanting lines, and the border
        slant = n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", y, n.math("MULTIPLY", n.math("ADD", x, .505), .577))), .0005, .0003)
        ink = n.math("MAXIMUM", ink, n.math("MULTIPLY", slant, .2))
        c = n.mix(ink, c, (.50, .66, .44))
        # cuts of the knife
        scars = n.noise(n.vmath("MULTIPLY", n.mapping(p, rot=(0, 0, .5)), (5, 260, 1)), 1.0, 2)
        scar = n.math("MULTIPLY", n.smooth(scars, .735, .76), n.smooth(n.noise(p, 9, 2), .5, .62))
        scars2 = n.noise(n.vmath("MULTIPLY", n.mapping(p, rot=(0, 0, -.9)), (4, 230, 1)), 1.0, 2)
        scar = n.math("MAXIMUM", scar, n.math("MULTIPLY", n.smooth(scars2, .745, .77), n.smooth(n.noise(p, 7, 2), .52, .64)))
        c = n.mix(n.math("MULTIPLY", scar, .5), c, (.06, .25, .20))
        # inside the mat?
        r = .012

        def inside(grow):
            """A rectangle with round corners."""
            cx, cy = (x0 + x1) / 2, (far + near) / 2
            a = n.math("MAXIMUM", n.math("SUBTRACT", n.math("ABSOLUTE", n.math("SUBTRACT", x, cx)), (x1 - x0) / 2 - r), 0)
            b = n.math("MAXIMUM", n.math("SUBTRACT", n.math("ABSOLUTE", n.math("SUBTRACT", y, cy)), (far - near) / 2 - r), 0)
            d = n.math("SQRT", n.math("ADD", n.math("MULTIPLY", a, a), n.math("MULTIPLY", b, b)))
            return n.smooth(d, r + grow + .0003, r + grow - .0003)
        on = inside(0)
        shade = n.math("MULTIPLY", n.math("SUBTRACT", inside(.0035), on), .55)
        wood = n.mix(shade, wood, (.10, .055, .028))
        c = n.mix(n.math("SUBTRACT", on, inside(-.0012)), c, (.10, .30, .24))
        height = n.math("ADD", n.math("MULTIPLY", on, 1.0), n.math("ADD", n.math("MULTIPLY", scar, -.25), n.math("MULTIPLY", n.noise(p, 1900, 2), .12)))
        return dict(color=n.mix(on, wood, c), rough=n.mix(on, n.mix(fibre, (.30,) * 3, (.44,) * 3), n.mix(worn, (.50,) * 3, (.34,) * 3)), spec=.45,
                    normal=n.bump(height, .0016, .55))
    return material("Desk", build)


def pencil(a, b, color, size=.0038, tip=True, rubber=False, parent=None):
    """From its end `a` to its point `b`. Where the sharpener has cut the six edges the paint ends in waves by itself."""
    a, b = Vector(a), Vector(b)
    long = (b - a).length
    lead, slope = .0011, .165

    def six(t):
        t = (t + math.pi / 6) % (math.pi / 3) - math.pi / 6
        return size * .93 / math.cos(t) * (1 - .05 * (abs(t) / (math.pi / 6)) ** 6)

    def cone(z):
        return .00015 + (long - z) * slope if tip else 1

    def look(n):
        x, y, z = n.split(n.coord())
        t = n.math("ARCTAN2", y, x)
        w = n.math("SUBTRACT", n.math("FLOORED_MODULO", n.math("ADD", t, math.pi / 6), math.pi / 3), math.pi / 6)
        edge = n.math("DIVIDE", size * .93, n.math("COSINE", w))
        cut = n.math("ADD", n.math("MULTIPLY", n.math("SUBTRACT", long, z), slope), .00015)
        painted = n.smooth(n.math("SUBTRACT", cut, edge), -.00005, .00008) if tip else 1.0
        grain = n.noise(n.vmath("MULTIPLY", n.coord(), (600, 600, 40)), 1, 3)
        wood = n.mix(grain, (.64, .38, .19), (.78, .54, .31))
        point = n.smooth(cut, lead * 1.15, lead * .95)
        c = n.mix(point, wood, tuple(k * .55 for k in color) if sum(color) > .25 else (.035, .035, .04))
        stripe = n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", z, .012)), .0022, .0019)
        coat = n.mix(stripe, color, (.78, .62, .30))
        return dict(color=n.mix(painted, c, coat), rough=n.mix(painted, (.7,) * 3, (.20,) * 3), coat=.3, coat_rough=.1)
    m = material("Pencil", look)
    m.name = "Pencil %.3f %.3f %.3f" % color
    sides = 48 if kit.DETAIL > .9 else 36
    far = long - size * 1.16 / slope
    zs = [0, .0004, far * .5, far - .001] + [far + (long - far) * k / 16 for k in range(17)] if tip else [0, .0004, long - .0004, long]
    verts, faces = [], []
    for k, z in enumerate(zs):
        for i in range(sides):
            t = 2 * math.pi * i / sides
            r = min(six(t), cone(z)) * (.93 if k == 0 or (not tip and k == len(zs) - 1) else 1)
            verts.append((r * math.cos(t), r * math.sin(t), z))
    for k in range(len(zs) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    faces += [tuple(range(sides))[::-1], tuple(range((len(zs) - 1) * sides, len(zs) * sides))]
    o = mesh("Pencil", verts, faces, m, parent=parent)
    o.location = a
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = (b - a).to_track_quat("Z", "Y")
    if rubber:
        g = lathe("Ferrule", [(0, -.012), (size * 1.02, -.012), (size * 1.08, -.010), (size * 1.0, -.008), (size * 1.08, -.006), (size * 1.0, -.004), (size * 1.06, .001), (0, .001)],
                  material("Ferrule", color=(.80, .62, .30), metal=1, rough=.25), sharp=True, turns=32, parent=o)
        lathe("Rubber", [(0, -.021), (size * .7, -.021), (size * .96, -.019), (size * .96, -.011), (0, -.011)], material("Pink", color=(.80, .30, .27), rough=.7), turns=32, parent=o)
        del g
    return o


PAINT = dict(red=(.62, .030, .022), yellow=(.86, .47, .030), blue=(.030, .16, .42), teal=(.02, .30, .28), orange=(.86, .20, .025), pink=(.80, .22, .30), green=(.10, .34, .07), violet=(.20, .09, .36), cream=(.80, .70, .50), black=(.022, .022, .026))


def globe(loc):
    """A ball of glass with a small house in the snow. What falls in it is drawn by the game: see life.ts."""
    from world import P
    g = kit.empty(loc)
    wood = material("Foot", lambda n: dict(color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (1, 1, 7)), 60, 4), (.16, .050, .022), (.27, .095, .040)), rough=.28, coat=.4))
    lathe("Foot", [(0, 0), (.034, 0), (.0375, .002), (.0375, .006), (.033, .009), (.0305, .014), (.0300, .019), (.0325, .0225), (.0310, .025), (0, .025)], wood, 5, 120, parent=g)
    lathe("Ring", [(.0300, .0232), (.0318, .0240), (.0312, .0262), (.0285, .0270), (.0285, .0232)], material("Brass", color=(.86, .60, .24), metal=1, rough=.22), 4, 120, parent=g)
    c, r = .0575, .0400
    snow = material("Snow", lambda n: dict(color=(.84, .88, .95), rough=.8, sss=.3, sss_radius=(.6, .8, 1), sss_scale=.004, normal=n.bump(n.noise(n.coord(), 700, 3), .0004, .6)))
    lip = c - .0185

    def hill(u, v):
        a, d = 2 * math.pi * u, v * math.sqrt(r * r - (c - lip) ** 2) * .985
        x, y = d * math.cos(a), d * math.sin(a)
        return x, y, lip - .006 * v ** 3 + .0030 * noise.noise(Vector((x * 55, y * 55, 3))) * (1 - v * v) + .003 * math.exp(-((x + .008) ** 2 + y * y) / .0001)
    kit.face_up(sheet("Hill", snow, 48, 14, hill, parent=g))
    wall = material("Wall", color=(.60, .20, .085), rough=.7)
    lit = behind.glow("Window", (1.0, .55, .17), 6.5)

    def block(x0, x1, y0, y1, z0, z1, m):
        o = behind.box(x0, x1, y0, y1, z0, z1, m, g)
        return o
    z = lip + .001
    block(-.0165, .0025, -.007, .007, z - .002, z + .0105, wall)
    for x in (-.0135, -.0040):
        block(x, x + .0042, -.0074, -.0070, z + .0038, z + .0080, lit)
    block(-.0085, -.0052, -.0074, -.0070, z - .001, z + .0070, material("Door", color=(.10, .22, .20), rough=.5))
    for s in (-1, 1):       # a roof with a thick load of snow
        def slope(u, v, s=s):
            return -.0190 + .0240 * u, s * (.0095 * (1 - v)), z + .0098 + .0090 * v + .0012 * math.sin(math.pi * u) * v
        sheet("Roof", snow, 10, 8, slope, parent=g, thickness=.0022)
    block(-.0020, .0006, -.002, .002, z + .012, z + .0215, wall)
    ball("Cap", snow, lambda v: Vector((v.x * .0021, v.y * .0028, v.z * .0012)), 12, 8, parent=g).location = (-.0007, 0, z + .0218)
    fir = material("Fir", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 420, 3), .46, .58), (.018, .085, .045), (.80, .86, .92)), rough=.8))
    for x, y, h in ((.0115, .004, .026), (.0195, -.005, .017), (-.0235, .003, .018), (.0055, .013, .020)):
        for k in range(4):
            q = h * (.18 + .21 * k)
            lathe("Fir", [(0, 0), (h * (.27 - .055 * k), -.0006), (h * (.20 - .045 * k), h * .07), (.0002, h * .30)], fir, 3, 18, parent=g, wobble=.14, seed=k).location = (x, y, z - .002 + q)
    clear = T.glass((1, 1, 1), .97)
    ball("Glass", clear, lambda v: v * r, 96, 64, parent=g).location = (0, 0, c)
    inner = ball("Inside", clear, lambda v: v * (r - .0012), 96, 64, parent=g)
    inner.location = (0, 0, c)
    inner.data.flip_normals()
    return g


def star(loc, turn, color, size=.0068, tilt=0.0):
    """Folded from a strip of paper: five soft points, thick in the middle."""
    def shape(v):
        a = math.atan2(v.y, v.x) if abs(v.x) + abs(v.y) > 1e-6 else 0
        flat = math.hypot(v.x, v.y)
        k = (a / (2 * math.pi / 5)) % 1
        point = abs(2 * k - 1)            # 1 at a tip, 0 between two
        r = size * (.66 + .36 * point ** 1.25)
        crease = .10 * abs(math.sin(5 * a / 2)) * flat
        return Vector((v.x * r, v.y * r, math.copysign(abs(v.z) ** .8, v.z) * size * (.50 - crease)))
    m = material("Star", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 600, 2), .6, .7, 0, .25), color, (.92, .86, .74)), rough=.42, coat=.15, coat_rough=.3))
    m.name = "Star %.2f %.2f %.2f" % color
    o = ball("Star", m, shape, 50, 14)
    o.location = Vector(loc) + Vector((0, 0, size * .48))
    o.rotation_euler = (tilt, tilt * .6, turn)
    return o


def crane(loc, turn, size, color):
    """The bird from the window, large: sharp folds, and paper that lets light through."""
    g = kit.empty(loc, (0, 0, turn), size)
    m = kit.through(material("Folded", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 9, 3), .4, .6, 0, .2), color, (.95, .90, .80)), rough=.7)), color, .25)
    fold = lambda verts, faces: mesh("Crane", verts, faces, m, smooth=False, parent=g)
    fold([(-.30, 0, .30), (.30, 0, .30), (.0, -.17, .02), (0, .17, .02), (0, 0, .46)], [(0, 2, 1), (0, 1, 3), (0, 4, 2), (1, 2, 4), (0, 3, 4), (1, 4, 3)])
    for s in (-1, 1):
        fold([(-.17, s * .03, .30), (.19, s * .03, .30), (.10, s * .40, .58), (.02, s * .82, .66), (-.13, s * .42, .55)], [(0, 1, 2, 4), (4, 2, 3)])
    for s in (-1, 1):
        fold([(.16, s * .030, .22), (.30, 0, .30), (.66, 0, .82), (.58, s * .020, .80)], [(0, 1, 2), (0, 2, 3)])
        fold([(-.16, s * .030, .22), (-.30, 0, .30), (-.84, 0, .86), (-.60, s * .012, .60)], [(0, 1, 2), (0, 2, 3)])
        fold([(.58, s * .020, .80), (.66, 0, .82), (.86, 0, .62)], [(0, 1, 2)])
    return g


def rubber(loc, turn):
    g = kit.empty(loc, (0, 0, turn))

    def block(x0, x1, w, h, r, m, name):
        o = behind.box(x0, x1, -w, w, 0, h, m, g)
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments = r, 3
        o.name = name
        return o
    white = material("White rubber", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 90, 5), .55, .75, 0, .55), (.84, .83, .79), (.32, .32, .34)), rough=.75, sss=.15, sss_scale=.002))
    sleeve = material("Sleeve", lambda n: dict(color=n.ramp(n.split(n.coord())[0], [(0, (.030, .15, .42)), (.0075, (.80, .78, .72)), (.0125, (.62, .045, .030))], "CONSTANT"), rough=.5))
    block(-.022, .020, .0098, .0118, .0026, white, "Rubber")
    block(-.004, .0206, .0102, .0122, .0006, sleeve, "Sleeve")
    return g


def shaving(loc, turn, color, size=.011, seed=0):
    """What the sharpener leaves: a curled fan of thin wood with an edge of paint."""
    def look(n):
        v = n.split(n.coord("UV"))[1]
        return dict(color=n.mix(n.smooth(v, .84, .90), n.mix(n.noise(n.coord(), 500, 3), (.66, .42, .22), (.82, .60, .37)), color), rough=.7)
    m = material("Shaving", look)
    m.name = "Shaving %.2f %.2f" % color[:2]

    def f(u, v):
        a = -2.6 + 5.2 * u
        r = size * (.20 + .80 * v) * (1 + .05 * math.sin(a * 9 + seed))
        return r * math.cos(a), r * math.sin(a), size * (.62 * v + .05 * math.sin(a * 6) + .10 * a * .4)
    o = sheet("Shaving", m, 40, 5, f, thickness=.00035)
    o.location = loc
    o.rotation_euler = (.5 + .3 * math.sin(seed), .25 * math.cos(seed * 2), turn)
    bpy.context.view_layer.update()
    kit.rest(o)
    return o


def books(loc, turn):
    """Two exercise books and a thick one. No names on them."""
    g = kit.empty(loc, (0, 0, turn))
    paper = material("Pages", lambda n: dict(color=n.mix(n.wave(n.coord(), 900, direction="Z"), (.62, .56, .43), (.82, .77, .64)), rough=.9))
    z = 0
    for k, (w, d, h, color, a) in enumerate(((.078, .056, .0150, (.045, .13, .27), 0), (.070, .050, .0085, (.70, .33, .045), .10), (.066, .048, .0060, (.52, .060, .050), -.07))):
        q = kit.empty((0, 0, z), (0, 0, a))
        q.parent = g
        cover = material("Cover", lambda n, color=color: dict(color=n.mix(n.smooth(n.noise(n.coord(), 120, 4), .55, .75, 0, .3), color, tuple(min(1, c * 1.9 + .03) for c in color)), rough=.48, normal=n.bump(n.noise(n.coord(), 1500, 2), .0002, .5)))
        cover.name = "Cover %d" % k
        t = .0012
        behind.box(-w + .002, w - .0015, -d + .0018, d - .0018, t, h - t, paper, q)
        for a0, a1 in ((0, t), (h - t, h)):
            behind.box(-w, w, -d, d, a0, a1, cover, q)
        behind.box(-w - .0006, -w + .0016, -d, d, 0, h, cover, q)
        z += h + .0002
    return g, z


def milk_mug(loc, turn):
    """Yellow glaze over white, a little thinner at the lip, and hot milk tea."""
    g = kit.empty(loc, (0, 0, turn))

    def glaze(n):
        p = n.coord()
        z = n.split(p)[2]
        run = n.math("ADD", z, n.math("MULTIPLY", n.noise(n.vmath("MULTIPLY", p, (1, 1, .2)), 45, 3), .008))
        c = n.mix(n.smooth(run, .0245, .0262), (.80, .74, .62), n.mix(n.noise(p, 38, 4), (.80, .37, .050), (.90, .50, .095)))
        return dict(color=n.mix(n.smooth(z, .0755, .0785), c, (.62, .30, .10)), rough=.16, coat=.5, coat_rough=.05)
    m = material("Mug glaze", glaze)
    lathe("Mug", [(0, .0035), (.026, .0035), (.0275, 0), (.0305, 0), (.035, .004), (.0385, .013), (.0392, .045), (.0382, .0745), (.0388, .0785), (.0372, .0800), (.0352, .0785), (.0348, .0745), (.0356, .045), (.035, .015), (.029, .007), (0, .0065)], m, 6, 150, parent=g)
    tube("Handle", [(.036, 0, .064), (.052, 0, .066), (.063, 0, .052), (.061, 0, .032), (.050, 0, .020), (.036, 0, .019)], .0046, m, 12, 18, flat=1.35, parent=g)
    T.disc("Milk tea", .0350, .0690, material("Milk tea", lambda n: dict(color=n.mix(n.smooth(n.noise(n.coord(), 60, 4, .5, 1.5), .42, .62), (.52, .29, .14), (.66, .42, .235)), rough=.12, coat=.4)), g)
    return g


def pot(loc):
    """A jar full of pencils, the points up."""
    g = kit.empty(loc)
    blue = material("Jar", lambda n: dict(color=n.mix(n.smooth(n.wave(n.coord(), 48, 0, 0, "Z"), .55, .70), (.70, .69, .64), (.055, .17, .36)), rough=.20, coat=.4, coat_rough=.06))
    lathe("Jar", [(0, .004), (.038, .004), (.040, 0), (.043, .001), (.046, .008), (.0465, .090), (.0475, .094), (.0455, .0955), (.0435, .094), (.0430, .012), (.036, .008), (0, .008)], blue, 6, 140, parent=g)
    rng = random.Random(9)
    for k, name in enumerate(("red", "yellow", "teal", "orange", "blue", "pink", "green", "cream", "violet")):
        a = k * 2 * math.pi / 9 + .3
        r = .030 if k % 3 else .012
        foot = Vector((-.020 * math.cos(a), -.020 * math.sin(a), .010))
        rim = Vector((r * math.cos(a), r * math.sin(a), .094))
        way = (rim - foot).normalized()
        pencil(foot, foot + way * rng.uniform(.150, .182), PAINT[name], parent=g)
    return g


def place():
    from world import P, spare, table
    bake.TEXELS.update(globe=2048, jar=2048, pencils=2048, books=2048, milk=1024, stars=1024, crane=1024, bits=1024)
    bake.BUDGET.update(globe=34000, jar=26000, pencils=14000, books=12000, milk=14000, stars=30000, crane=3000, bits=16000)
    bake.PROJECTED.update({"stars", "bits"})
    bake.DARK.add("desk")
    from world import seen_behind
    back, mask = seen_behind("desk")
    at = (-46, 58, 10)          # the lamp over the desk, out of the picture
    power, color = 7.4, (1.0, .78, .52)
    world_color((.085, .13, .26), .42)
    area(P(at[0], at[2], at[1]), P(0, -6), .13, power, color, spread=104)
    area(P(0, -120, 62), P(0, -12), 1.7, 5.4, (.34, .55, 1.0), size_y=.9)      # the window
    groups = {"table": table(mat(), straight=True)}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
        for o in groups[name]:
            if not o.data.uv_layers:       # boxes and folded paper
                o.data.uv_layers.new(name="UVMap")
    lie = .0038
    group("globe", lambda: globe(P(-14.5, -30)))

    def read():
        g, z = books(P(16.5, -28.5), math.radians(8))
        milk_mug(P(17.0, -28.3, z * 100), math.radians(-28))
    group("milk", read)
    group("jar", lambda: pot(P(38.0, -24.5)))

    def pencils():
        pencil(P(-53, -25.5, lie * 100), P(-33.5, -19.2, lie * 100), PAINT["red"], rubber=True)
        pencil(P(-36, -30.0, lie * 100), P(-49.5, -13.5, lie * 500), PAINT["yellow"], rubber=True)
        pencil(P(44.5, 8.5, lie * 100), P(33.5, 1.5, lie * 100), PAINT["blue"])
        pencil(P(-39.5, 13.5, lie * 100), P(-32.2, 2.0, lie * 100), PAINT["teal"])
    group("pencils", pencils)
    group("crane", lambda: crane(P(37.5, -6.0), math.radians(215), .060, (.86, .26, .20)))

    def stars():
        rng = random.Random(21)
        for k in range(17):
            a, d = rng.uniform(0, 6.28), 4.6 * rng.random() ** .6
            star(P(36.5 + d * math.cos(a), -15.0 + .62 * d * math.sin(a), 0 if k < 13 else .62), rng.uniform(0, 6), PAINT[rng.choice(("red", "yellow", "pink", "teal", "cream", "orange", "blue"))], rng.uniform(.0060, .0074), 0 if k < 13 else rng.uniform(-.3, .3))
    group("stars", stars)

    def bits():
        rubber(P(-35.0, -11.0), math.radians(24))
        for k, (x, z, name) in enumerate(((-38.5, -8.4, "red"), (-35.6, -6.9, "yellow"), (-41.0, -5.6, "red"), (-32.0, -14.4, "teal"))):
            shaving(P(x, z), k * 1.9, PAINT[name], .0100, k)
    group("bits", bits)
    groups["spare"] = spare(star(P(0, 0), 0, PAINT["yellow"], .0060), shaving(P(0, 0), 0, PAINT["red"], .0090))
    d = Vector(at).normalized()
    dist = Vector(at).length / 100
    light = dict(azimuth=math.degrees(math.atan2(-d.x, -d.z)), elevation=math.degrees(math.asin(d.y)), strength=power / math.pi / dist ** 2, color=color, angle=10, leaves=0,
                 sky=dict(distance=150, span=behind.placed(), picture=lambda sky: back, keep=True, layers={"mask": mask}))
    return groups, light
