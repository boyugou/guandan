"""The real-time 3D tables: modelled, lit and baked here.

blender -b -P art/world.py -- yard look [--scale 0.5] [--samples 64]   Cycles from the play camera, with stand-ins
blender -b -P art/world.py -- yard bake [--texels 1.0] [--samples 512] GLB, sky, environment, json

The game counts in centimetres, y up, z towards the player. Blender counts in
metres, z up. `P` takes the game's coordinates.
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
import places
import things as T
from kit import area, grade, link, material, rest, sheet, sun, world_hdri

CAMERA = dict(position=(0, 33, 42), target=(0, 1, -3), fov=34)
BACK = -34.5     # the far edge of the table
SIDE = 112
FRONT = 52


def P(x, z, y=0.0):
    return Vector((x / 100, -z / 100, y / 100))


def camera(aspect, position, target, fov, shift=0.0):
    data = bpy.data.cameras.new("Camera")
    data.sensor_fit = "VERTICAL"
    data.sensor_height = 24
    data.lens = 12 / math.tan(math.radians(fov) / 2)
    data.clip_start = 0.01
    data.shift_x = shift
    data.clip_end = 200
    ob = bpy.data.objects.new("Camera", data)
    a, b = P(position[0], position[2], position[1]), P(target[0], target[2], target[1])
    ob.location = a
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = (b - a).to_track_quat("-Z", "Y")
    link(ob)
    bpy.context.scene.camera = ob
    return ob


# ---------------------------------------------------------------- the table

INNER = (-48.0, 48.0, 26.0)    # left, right, front of the finely textured part


def wear(x):
    """How much of the far edge is gone at x, in centimetres."""
    n = noise.noise(Vector((x * 0.09, 3, 0))) * 0.28 + noise.noise(Vector((x * 0.35, 9, 0))) * 0.13
    dent = sum(d * math.exp(-((x - c) / w) ** 2) for c, w, d in ((-31, 1.1, 0.55), (9.5, 0.7, 0.40), (12, 1.6, 0.30), (41, 1.3, 0.6)))
    return 0.15 + n + dent


def table(mat, cloth=False, straight=False):
    """Two pieces that share one picture: the part one looks at, and the rest. `straight`: made by a machine."""
    x0, x1, zf = INNER
    edge = 0.9

    def profile(t, x):
        """From the lower back edge over the round to the front: t in 0..1 of arc length in centimetres."""
        d = t
        w = 0.0 if straight else wear(x) if not cloth else 0.25 * noise.noise(Vector((x * 0.06, 2, 7)))
        r = edge if straight else edge * (1 + 0.5 * noise.noise(Vector((x * 0.2, 5, 1))))
        arc = r * math.pi / 2
        if d < 2.0:
            return BACK + w, -(2.0 - d) - r
        d -= 2.0
        if d < arc:
            a = d / r
            return BACK + w + r * (1 - math.cos(a)), -r + r * math.sin(a)
        d -= arc
        return BACK + w + r + d, 0.0
    full = zf - BACK + 1.2

    def strip(name, xa, xb, columns, box):
        """From the far edge to the front, over the round. `box` is its place in the picture."""
        def along(v):
            # many rows at the round, few on the flat
            return v * 5 if v < 0.75 else 3.75 + (v - 0.75) / 0.25 * (full - 3.75)

        def fine(u, v):
            x = xa + (xb - xa) * u
            z, y = profile(along(v), x)
            return P(x, zf if v == 1 else z, y)
        ob = sheet(name, mat, columns, 28, fine)
        for loop in ob.data.loops:
            uv = ob.data.uv_layers[0].data[loop.index].uv
            uv.x, uv.y = box[0] + uv.x * (box[2] - box[0]), box[3] - along(uv.y) / full * (box[3] - box[1])
        flip(ob)
        return ob
    s, k = SIDE, 2600 / 4096
    low = 1 - k - 0.004

    def patch(xa, xb, za, zb, box):
        ob = sheet("Front", mat, 1, 1, lambda u, v: P(xa + (xb - xa) * u, za + (zb - za) * v))
        for loop in ob.data.loops:
            uv = ob.data.uv_layers[0].data[loop.index].uv
            uv.x, uv.y = box[0] + uv.x * (box[2] - box[0]), box[3] - uv.y * (box[3] - box[1])
        flip(ob)
        return ob
    # in front of that: fine where a tablet held upright shows it, coarse for the rest, which hardly anybody sees
    m, z = 25, 42
    front = [patch(-m, m, zf, z, (0.702, low - 0.095, 0.998, low)),
             patch(-s, -m, zf, FRONT, (0.702, low - 0.145, 0.848, low - 0.100)), patch(m, s, zf, FRONT, (0.852, low - 0.145, 0.998, low - 0.100)),
             patch(-m, m, z, FRONT, (0.702, low - 0.180, 0.848, low - 0.150))]
    return [strip("Table", x0, x1, 200, (0.0005, 1 - k, 0.9995, 0.9995)),
            strip("Left", -s, x0, 70, (0.002, 0.002, 0.348, low)),
            strip("Right", x1, s, 70, (0.352, 0.002, 0.698, low)), *front]


def flip(ob):
    if ob.data.polygons[-1].normal.z < 0:
        ob.data.flip_normals()


def board_wood():
    """The yard's planks, paler and splintered along the far edge."""
    m = places.old_wood(loc=(0.47, 0.44))
    t = m.node_tree
    n = kit.Nodes(t)
    bsdf = next(x for x in t.nodes if x.type == "BSDF_PRINCIPLED")
    socket = bsdf.inputs["Base Color"]
    color = socket.links[0].from_socket
    p = n.coord()
    y = n.split(p)[1]
    far = n.math("SUBTRACT", -BACK / 100, y)
    rough = n.math("MULTIPLY", n.noise(n.vmath("MULTIPLY", p, (30, 120, 1)), 1, 5, 0.65), 0.026)
    worn = n.smooth(n.math("SUBTRACT", far, rough), 0.004, -0.007)
    color = n.hsv(n.mix(n.math("MULTIPLY", worn, 0.72), color, (0.33, 0.215, 0.125)), hue=0.492, sat=0.94, val=1.24)
    # someone's wet cup stood here
    for x, z, r, k in ((18.5, -14.5, 4.15, 0.34), (20.8, -12.6, 4.15, 0.16)):
        c = P(x, z)
        d = n.vmath("DISTANCE", n.vmath("MULTIPLY", p, (1, 1, 0)), (c.x, c.y, 0))
        d = n.math("ADD", d, n.math("MULTIPLY", n.math("SUBTRACT", n.noise(p, 60, 3), 0.5), 0.002))
        ring = n.math("MULTIPLY", n.smooth(d, r / 100 - 0.0028, r / 100 - 0.0006), n.smooth(d, r / 100 + 0.0012, r / 100))
        ring = n.math("MULTIPLY", ring, n.smooth(n.noise(p, 26, 3), 0.36, 0.62, 0.15, 1.0))
        color = n.mix(n.math("MULTIPLY", ring, k * 1.6), color, (0.035, 0.016, 0.008))
    n.put(socket, color)
    return m


# ---------------------------------------------------------------- yard

def strewn(rng, count, cx, cz, sx, sz, keep):
    out = []
    while len(out) < count:
        x, z = rng.gauss(cx, sx), rng.gauss(cz, sz)
        if keep(x, z):
            out.append(P(x, z))
    return out


def spare(seed, leaf):
    """Loose things that the game throws about: with plain textures, no light in them."""
    seed.name, leaf.name = "seed", "leaf"
    for o in (seed, leaf):
        for x in [o] + list(o.children):
            x.hide_render = True
    return [seed, leaf]


def free(x, z):
    """True where the game needs no room."""
    if math.hypot(x, z + 2) < 20 or z > 8 and abs(x) < 27:
        return False
    return all(math.hypot(x - a, z - b) > 7.5 for a, b in ((0, -22), (-25, -8), (25, -8)))


def yard():
    """A farmhouse in autumn, late in the day. What lies behind the table is made by behind.py: `yard` and `flock`."""
    import behind
    back, mask, flock = (np.load(os.path.join(kit.OUT, "yard-%s.npy" % k)).astype(np.float32) for k in ("back", "mask", "flock"))
    mask = np.concatenate([mask, np.zeros_like(mask[..., :1]), np.ones_like(mask[..., :1])], -1)
    light = dict(azimuth=84, elevation=37, strength=9.0, color=(1.0, 0.80, 0.55), angle=0.6,
                 sky=dict(distance=150, span=behind.placed(), picture=lambda sky: back, keep=True, layers={"mask": mask, "flock": flock}))
    world_hdri("chinese_garden", "4k", 1.05, turn=62, clamp=6.0, saturation=0.55, tint=(0.96, 1.0, 1.10))
    sun(**{k: v for k, v in light.items() if k != "sky"})
    groups = {"table": table(board_wood())}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    rng = random.Random(21)
    group("mug", lambda: T.mug(P(-15.5, -28.5), math.radians(-28)))
    group("bowl", lambda: T.egg_bowl(P(15.5, -27.5), math.radians(25), 0.070))
    group("thermos", lambda: T.thermos(P(37, -25.5), math.radians(150)))
    group("fan", lambda: T.fan(P(-50, -21.5), math.radians(24), 0.15, (0.02, 0.03)))

    def seeds():
        heap = strewn(rng, 46, 35.5, -12.5, 1.9, 1.5, free)
        loose = strewn(rng, 15, 33, -11, 5.5, 4.0, free)
        T.scatter_seeds(rng, loose, husks=0.55)
        for i, p in enumerate(heap):
            p.z = max(0.0, 0.0085 * (1 - (math.hypot(p.x - 0.355, p.y - 0.125) / 0.030) ** 2)) * rng.random()
        T.scatter_seeds(rng, heap, husks=0.25)
    group("seeds", seeds)

    def leaves():
        T.leaf(P(-27, -28), 200, "LeafSet008", (1, 1), 0.080, 0.8, 0.6, 1)
        T.leaf(P(27.5, -31), -25, "LeafSet007", (2, 0), 0.072, 0.7, 0.5, 4, 0.8)
        T.leaf(P(-31.5, 7.5), 35, "LeafSet008", (2, 0), 0.085, 1.1, 0.8, 6)
        T.leaf(P(-35.5, 10.5), -50, "LeafSet006", (0, 0), 0.085, 0.7, 0.7, 9)
    group("leaves", leaves)
    groups["spare"] = spare(kit.ball("seed", T.sunflower(), T.seed_shape(0.0135, 0.0066, 0.0036), 20, 12),
                            T.leaf(P(0, 0), 0, "LeafSet007", (1, 0), 0.070, 0.8, 0.5, 3, 0.85))
    return groups, light


# ---------------------------------------------------------------- lamp

def dark_wood():
    """Walnut rubbed with oil for a generation."""
    def tone(n, c):
        p = n.coord()
        c = n.hsv(c, hue=0.512, sat=0.74, val=1.30)
        c = n.mix(0.25, c, (0.062, 0.026, 0.013))
        return n.mix(n.smooth(n.noise(n.vmath("MULTIPLY", p, (1, 2.6, 1)), 3, 5, 0.55), 0.4, 0.75, 0, 0.35), c, (0.030, 0.013, 0.008))

    def extra(n, out):
        p = n.coord()
        return dict(coat=0.35, coat_rough=n.smooth(n.noise(p, 12, 6, 0.65), 0.3, 0.75, 0.16, 0.42), spec=0.45)
    return places.photo("wood_table_001", "8k", 1.15, (0.18, 0.62), 90, tone, bump=0.0010, rough=(0.25, 0.9), normal=0.9, extra=extra)


def lamp():
    """Night outside. A lamp hangs on the left, out of the picture; a storm lantern stands behind."""
    world_hdri("hansaplatz", "4k", 0.10, turn=90, clamp=12.0, saturation=0.5, tint=(0.55, 0.80, 1.35))
    at = (-32, 60, -4)
    power = 6.6
    color = (1.0, 0.70, 0.43)
    area(P(at[0], at[2], at[1]), P(2, -6), 0.075, power, color, spread=150)
    groups = {"table": table(dark_wood())}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    rng = random.Random(8)
    group("lantern", lambda: T.lantern(P(-27, -27.5), math.radians(28)))
    group("glass", lambda: T.tea_glass(P(14.5, -28)))

    def nuts():
        T.saucer(P(33, -23.5), 0.066, T.porcelain(0.066))
        k = 0
        for x, z, y in ((31, -25, 0.65), (35, -25, 0.65), (33, -22.3, 0.65), (36, -21.6, 0.75), (30, -22.2, 0.75), (33.2, -26.6, 0.8),
                        (32, -24, 1.9), (34.6, -23.4, 1.95), (33.2, -25.4, 2.0), (33.3, -23.6, 3.0)):
            o = T.peanut(P(x, z, y), rng.uniform(0, 6.28), k, 1.0, rng.uniform(-0.3, 0.3))
            k += 1
        for x, z in ((36.5, -11.5), (40.5, -14.5)):
            T.peanut(P(x, z), rng.uniform(0, 6.28), 20 + k)
            k += 1
        T.nut_half(P(33.5, -9.5), 0.9)
        T.nut_half(P(38.8, -8.5), 2.4, 0.95)
        for x, z in ((35.3, -8.0), (36.8, -6.6), (33.2, -6.9)):
            T.nut_kernel(P(x, z), rng.uniform(0, 6.28))
    group("nuts", nuts)

    def fruit():
        T.mandarin(P(-37.5, -17.5), math.radians(20), 0.031)
        T.peeled_mandarin(P(-36.5, -9.0), math.radians(25), 0.0255)
        T.mandarin(P(-43, -12.5), math.radians(100), 0.029)
    group("fruit", fruit)
    groups["spare"] = spare(T.nut_kernel(P(0, 0)), T.nut_half(P(0, 0), 0))
    groups["spare"][0].name, groups["spare"][1].name = "seed", "leaf"
    d = Vector(at).normalized()
    dist = Vector(at).length / 100
    light = dict(azimuth=math.degrees(math.atan2(-d.x, -d.z)), elevation=math.degrees(math.asin(d.y)),
                 strength=power / math.pi / dist ** 2, color=color, angle=8.5, leaves=0,
                 lamp=dict(position=at, candela=power / math.pi * 1e4), sky=dict(lift=70, blur=17, gain=1.2, bright=5.0, tint=(2.0, 0.96, 0.36), saturation=1.35, top=1.7,
                          haze=(0.005, 0.010, 0.019)))
    return groups, light


# ---------------------------------------------------------------- feast

def red_cloth():
    """Heavy linen dyed red: the weave shows, the folds from the chest have not quite gone."""
    def tone(n, c):
        p = n.coord()
        v = n.vmath("DOT_PRODUCT", c, (0.33, 0.34, 0.33))
        t = n.smooth(v, 0.24, 0.52)
        red = n.mix(t, (0.062, 0.0028, 0.0045), (0.262, 0.0115, 0.0125))
        return n.mix(n.smooth(n.noise(p, 2.4, 4), 0.3, 0.75, 0, 0.35), red, (0.105, 0.0042, 0.0070))

    def extra(n, out):
        p = n.coord()
        x, y, _ = n.split(n.vmath("ADD", p, n.vmath("MULTIPLY", n.noise(p, 3, 2, color=True), (0.010, 0.010, 0))))
        soft = n.math("MULTIPLY", n.noise(n.vmath("MULTIPLY", p, (1.0, 1.7, 1)), 5.5, 3, 0.45, 0.6), 1.0)

        def crease(c, at, up):
            d = n.math("SUBTRACT", c, at)
            return n.math("MULTIPLY", n.smooth(n.math("ABSOLUTE", d), 0.012, 0.0), up)
        folds = n.math("ADD", crease(x, -0.235, 0.16), n.math("ADD", crease(x, 0.305, -0.14), crease(y, 0.085, 0.13)))
        h = n.math("ADD", soft, folds)
        return dict(sheen=0.22, sheen_rough=0.4, sheen_tint=(1.0, 0.30, 0.24), spec=0.2,
                    normal=n.bump(h, 0.020, 0.75, out["normal"]))
    return places.photo("rough_linen", "4k", 0.155, (0, 0), 0, tone, bump=0.0012, rough=(0.55, 1.0), normal=1.5, extra=extra)


def lattice_and_lanterns():
    """What one guesses at behind the New Year's table: a window at the blue hour, red lanterns, small lights.
    Painted with lamps on the plane of the sky; x and y are the game's."""
    def glow(name, color, strength):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        n = kit.Nodes(t)
        e, out = n.add("ShaderNodeEmission"), n.add("ShaderNodeOutputMaterial")
        n.put(e.inputs[0], color(n) if callable(color) else color)
        e.inputs[1].default_value = strength
        t.links.new(e.outputs[0], out.inputs[0])
        return m
    out = []

    def rect(x0, y0, x1, y1, z, m):
        o = kit.mesh("Scenery", [(x / 100, 1.5 - z / 100, y / 100) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))],
                     [(0, 1, 2, 3)], m, smooth=False)
        out.append(o)
        return o

    def wall(n):
        p = n.coord()
        x, y, z = n.split(p)
        c = n.mix(n.smooth(z, -1.2, 0.9), (0.024, 0.008, 0.007), (0.110, 0.030, 0.019))
        return n.mix(n.smooth(n.noise(p, 2.2, 3), 0.35, 0.7, 0, 0.5), c, (0.15, 0.042, 0.022))
    rect(-400, -260, 400, 260, -6, glow("Wall", wall, 1.0))
    bar = glow("Bars", (0.085, 0.020, 0.012), 1.0)

    def pane(n):
        x, y, z = n.split(n.coord())
        return n.mix(n.smooth(z, -0.3, 0.9), (0.74, 0.60, 0.46), (0.22, 0.40, 0.74))
    sky = glow("Pane", pane, 0.9)
    for left in (18, 232, -300):
        w, low, high = 112, -24, 130
        rect(left, low, left + w, high, -4, sky)
        rect(left - 5, low - 6, left + w + 5, low, -2, bar)
        step = 14
        for i in range(0, w + 1, step):
            rect(left + i - (2.6 if i in (0, w) or i == w // 2 else 1.1), low, left + i + (2.6 if i in (0, w) or i == w // 2 else 1.1), high, -2, bar)
        for j in range(0, high - low, step * 2):
            rect(left, low + j - 1.1, left + w, low + j + 1.1, -2, bar)

    def paper(n):
        p = n.coord()
        x, y, z = n.split(p)
        edge = n.add("ShaderNodeLayerWeight")
        edge.inputs[0].default_value = 0.55
        ribs = n.wave(n.join(n.math("ARCTAN2", x, y), 0, 0), 1.3, direction="X")
        c = n.mix(edge.outputs["Facing"], (1.0, 0.115, 0.022), (0.36, 0.010, 0.006))
        return n.mix(n.math("MULTIPLY", ribs, 0.25), c, (0.55, 0.03, 0.012))
    red, gold = glow("Lantern", paper, 1.5), glow("Gold", (0.85, 0.42, 0.10), 0.9)
    for x, y, r in ((-76, 44, 15), (57, 27, 12), (98, 35, 14), (-165, 24, 15), (190, 22, 15)):
        o = kit.ball("Lantern", red, lambda v, r=r: Vector((v.x * r, v.y * r, v.z * r * 0.80)) / 100, 40, 24)
        o.location = (x / 100, 1.35, y / 100)
        out.append(o)
        for dy, hw in ((0.80, 0.42), (-0.80, 0.42)):
            rect(x - r * hw, y + r * dy - 1.2, x + r * hw, y + r * dy + 1.2, 30, gold)
        rect(x - 0.7, y - r * 2.2, x + 0.7, y - r * 0.85, 30, glow("Tassel", (0.42, 0.022, 0.012), 1.0))
        rect(x - 0.4, y + r * 0.8, x + 0.4, 200, 1, bar)
    rng = random.Random(12)
    bulbs = [glow("Bulb", c, 1.0) for c in ((60, 27, 7), (48, 15, 3), (62, 34, 12), (40, 6, 2))]
    for sweep in range(7):
        x0, y0 = -300 + sweep * 88, -33 + rng.uniform(-3, 4)
        for i in range(8):
            t = i / 8
            o = kit.ball("Bulb", rng.choice(bulbs), lambda v: v * 0.0062, 10, 8)
            o.location = ((x0 + 88 * t + rng.uniform(-3, 3)) / 100, 1.3, (y0 - 13 * 4 * t * (1 - t) + rng.uniform(-2.5, 2.5)) / 100)
            out.append(o)
    return out


def feast():
    """New Year: red linen, window light from the left, lanterns far behind."""
    world_hdri("lythwood_room", "2k", 0.55, turn=100, clamp=4.0, saturation=0.7)
    light = dict(azimuth=80, elevation=43, strength=5.0, color=(1.0, 0.84, 0.66), angle=6.0, leaves=0,
                 sky=dict(blur=15, gain=0.0, scenery=lattice_and_lanterns))
    sun(**{k: light[k] for k in ("azimuth", "elevation", "strength", "color", "angle")})
    groups = {"table": table(red_cloth(), cloth=True)}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    rng = random.Random(5)

    def eggs():
        g = T.bowl(P(15.5, -27.5), 0.068, 0.050, T.porcelain(0.068, "red"))
        for x, y, turn, tilt in ((-0.0235, 0.017, 30, 9), (0.0235, 0.016, -52, -6), (0.001, -0.025, 85, 6)):
            T.egg((x, y, 0.0305), turn, tilt, T.plain_shell(*T.RED, 0.0), g)
        e = T.egg((0.001, 0.004, 0.061), 15, 4, T.plain_shell(*T.RED, 0.0), g)
    group("bowl", eggs)
    group("pot", lambda: T.teapot(P(-16.5, -28.5), math.radians(205)))

    def sweets():
        for x, z, turn, kind in ((33.5, -13.5, 20, "gold"), (37.5, -15.5, 75, "cream"), (36.8, -10.8, -30, "red"),
                                 (41.5, -12.5, 10, "gold"), (33.0, -8.0, 110, "cream"), (40.5, -7.2, 145, "gold")):
            T.candy(P(x, z), math.radians(turn), kind, int(x * 10), 1.15)
        T.candy(P(37.4, -13.0, 1.4), math.radians(50), "gold", 77, 1.15)
    group("sweets", sweets)

    group("dish", lambda: T.bowl(P(38.5, -27), 0.060, 0.040, T.porcelain(0.060, "red"), 1.0))

    def melon():
        g = kit.empty(P(38.5, -27))
        T.disc("Floor", 0.040, 0.022, T.melon_seed(), g)
        T.heap(rng, (0, 0, 0.0255), 0.0405, 0.014, 200, (0.0125, 0.0078, 0.0030), T.melon_seed(), g)
    group("melon", melon)

    def fruit():
        T.mandarin(P(-37.5, -19.5), math.radians(20), 0.032)
        T.mandarin(P(-44.0, -17.0), math.radians(140), 0.030)
        T.mandarin(P(-41.0, -24.5), math.radians(70), 0.031)
    group("fruit", fruit)
    groups["spare"] = spare(kit.ball("seed", T.melon_seed(), T.seed_shape(0.0125, 0.0078, 0.0030), 20, 12),
                            T.candy(P(0, 0), 0, "cream", 3, 1.1))
    return groups, light


# ---------------------------------------------------------------- lake

def slab():
    """A grey-green stone, rubbed smooth by sleeves, still a little damp."""
    def tone(n, c):
        p = n.coord()
        v = n.vmath("DOT_PRODUCT", c, (0.33, 0.34, 0.33))
        cloud = n.noise(p, 3.0, 6, 0.6, 0.7)
        t = n.math("ADD", n.smooth(v, 0.035, 0.20, 0, 0.7), n.smooth(cloud, 0.3, 0.7, 0, 0.3))
        c = n.mix(t, (0.072, 0.098, 0.090), (0.205, 0.248, 0.222))
        vein = n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", n.noise(p, 2.1, 7, 0.62, 1.8), 0.5)), 0.012, 0.001)
        c = n.mix(n.math("MULTIPLY", vein, 0.15), c, (0.30, 0.35, 0.32))
        grit = n.noise(p, 950, 2)
        c = n.mix(n.smooth(grit, 0.60, 0.72, 0, 0.35), c, (0.030, 0.040, 0.040))
        return n.mix(n.smooth(grit, 0.38, 0.27, 0, 0.35), c, (0.27, 0.32, 0.30))

    def extra(n, out):
        p = n.coord()
        damp = n.smooth(n.noise(p, 4.2, 5, 0.6), 0.50, 0.66)
        pits = n.smooth(n.noise(p, 170, 3), 0.66, 0.76)
        return dict(rough=n.mix(damp, (0.48,) * 3, (0.27,) * 3), spec=0.45,
                    normal=n.bump(n.math("MULTIPLY", pits, -1.0), 0.0010, 0.6, out["normal"]))
    return places.photo("concrete_floor_worn_001", "4k", 1.7, (0.3, 0.2), 0, tone, bump=0.0012, normal=0.8, extra=extra)


def lake():
    """Early on a summer morning. The water is made by behind.py: `lake` and `fleet`."""
    import behind
    back, mask, fleet = (np.load(os.path.join(kit.OUT, "lake-%s.npy" % k)).astype(np.float32) for k in ("back", "mask", "fleet"))
    mask = np.concatenate([mask, np.zeros_like(mask[..., :1]), np.ones_like(mask[..., :1])], -1)
    light = dict(azimuth=82, elevation=40, strength=8.8, color=(1.0, 0.87, 0.73), angle=0.7, leaves=0.45,
                 sky=dict(distance=150, span=behind.placed(), picture=lambda sky: back, keep=True, layers={"mask": mask, "fleet": fleet}))
    world_hdri("chinese_garden", "4k", 1.45, turn=325, clamp=6.0, saturation=0.32, tint=(1.05, 1.0, 1.10))
    sun(**{k: v for k, v in light.items() if k not in ("sky", "leaves")})
    groups = {"table": table(slab())}

    def group(name, make):
        before = set(bpy.data.objects)
        make()
        groups[name] = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    group("cup", lambda: T.celadon_cup(P(-14.5, -28), 0.040, 0.048))

    def eggs():
        T.saucer(P(15.5, -27), 0.075, T.white_ware())
        T.cut_egg(P(13.0, -24.6, 0.55), math.radians(20))
        T.cut_egg(P(18.6, -26.0, 0.60), math.radians(-35))
        for x, z, turn in ((13.2, -29.6, 70), (18.2, -30.4, 115)):
            T.egg(P(x, z, 3.0), turn, 5, T.plain_shell(*T.DUCK), None, 1.08)
    group("eggs", eggs)
    group("vase", lambda: T.vase(P(38, -26.5), 0.21))
    group("pods", lambda: (T.lotus_pod(P(-36, -21.5, 4.4), math.radians(-62), 0.85, 0.046, 2),
                           T.lotus_pod(P(38.5, -12, 3.6), math.radians(-115), 0.95, 0.038, 5, True)))

    def reeds():
        T.blade([P(-66, -30, 1.0), P(-52, -28, 4.5), P(-38, -29.5, 3.2), P(-25, -32, 0.6)], 0.022)
        T.blade([P(-64, -12, 0.5), P(-52, -12, 3.5), P(-41, -9, 2.2), P(-34, -5.5, 0.3)], 0.019, twist=0.5)
        T.blade([P(-50, 16, 1.0), P(-42, 13, 3.0), P(-34.5, 9.5, 0.4)], 0.018)
    group("reeds", reeds)
    groups["spare"] = spare(kit.ball("seed", T.material("Lotus seed", color=(0.16, 0.21, 0.055), rough=0.4),
                                     lambda v: Vector((v.x * 0.0068, v.y * 0.0052, v.z * 0.0052)), 20, 12),
                            T.leaf(P(0, 0), 0, "LeafSet006", (1, 0), 0.070, 0.8, 0.5, 3, 0.9))
    return groups, light


def elsewhere(name):
    """A place that has a file of its own."""
    return lambda: __import__(name).place()


WORLDS = {"yard": yard, "lamp": lamp, "feast": feast, "lake": lake, **{k: elsewhere(k) for k in ("train", "stove", "market")}}


# ---------------------------------------------------------------- looking

def stand_ins():
    """Grey eggs and white cards, to judge scale and light."""
    clay = material("Clay", color=(0.55, 0.42, 0.33), rough=0.45, sss=0.1, sss_scale=0.004)
    for x, z in ((0, -22), (-25, -8), (25, -8)):
        o = kit.ball("Player", clay, lambda v: Vector((v.x * 0.0212 * (1 - 0.13 * v.z), v.y * 0.0212 * (1 - 0.13 * v.z), v.z * 0.028)))
        o.location = P(x, z, 2.75)
    card = material("Card", color=(0.84, 0.80, 0.71), rough=0.45)
    red = material("Ink", color=(0.55, 0.03, 0.015), rough=0.5)

    def put(x, z, turn, y=0.05, lean=0.0):
        g = kit.empty(P(x, z, y), (math.radians(lean), 0, math.radians(turn)))
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.object
        o.scale = (0.058, 0.084, 0.0005)
        o.data.materials.append(card)
        o.parent = g
        b = o.modifiers.new("b", "BEVEL")
        b.width = 0.0001
        bpy.ops.mesh.primitive_plane_add(size=0.018, location=(-0.016, 0.028, 0.0004))
        q = bpy.context.object
        q.data.materials.append(red)
        q.parent = g
    for i in range(5):
        put(-7 + i * 3.2, -1 + 0.2 * i, 4 - 2 * i, 0.05 + 0.05 * i)
    for i in range(13):
        put(-18 + i * 3.0, 16.5, 3 - 0.5 * i, 2.6 + 0.05 * i, 55)


def load_back(name):
    """The exported files as the game shows them: textures unlit, stand-ins lit by the sun and the panorama."""
    import json
    import bake
    info = json.load(open(os.path.join(bake.DEST, name + ".json")))
    bpy.ops.import_scene.gltf(filepath=os.path.join(bake.DEST, name + ".glb"))
    for o in list(bpy.data.objects):
        if o.parent is None:
            # a packed file has a scale of its own there
            o.scale *= 0.01
            o.location *= 0.01
        if o.type != "MESH" or o.name in ("seed", "leaf"):
            continue
        for m in o.data.materials:
            t = m.node_tree
            tex = next(x for x in t.nodes if x.type == "TEX_IMAGE")
            k = bake.factor_of(os.path.join(bake.DEST, name + ".glb"), m.name) * info["bakeScale"]
            t.nodes.remove(next(x for x in t.nodes if x.type == "OUTPUT_MATERIAL"))
            e = t.nodes.new("ShaderNodeEmission")
            e.inputs[1].default_value = k
            out = t.nodes.new("ShaderNodeOutputMaterial")
            t.links.new(tex.outputs[0], e.inputs[0])
            t.links.new(e.outputs[0], out.inputs[0])
    kit.world_hdri("", "", path=os.path.join(bake.DEST, name + "-env.hdr"), turn=0)
    s = info["sun"]
    light = dict(s["light"])
    sun(**light)
    return light


def main():
    a = argparse.ArgumentParser()
    a.add_argument("world", choices=WORLDS)
    a.add_argument("what", choices=("look", "bake", "check"))
    a.add_argument("--scale", type=float, default=0.5)
    a.add_argument("--texels", type=float, default=1.0)
    a.add_argument("--samples", type=int, default=64)
    a.add_argument("--shape", default="wide")
    a.add_argument("--reuse", default="", help="groups whose last light is good enough, such as table")
    a.add_argument("--bare", action="store_true")
    a = a.parse_args(sys.argv[sys.argv.index("--") + 1:])
    kit.reset()
    kit.engine(a.samples)
    kit.DETAIL = 0.7 if a.what == "bake" else 1.0
    if a.what == "check":
        groups, light = {}, load_back(a.world)
    else:
        groups, light = WORLDS[a.world]()
    size, view = VIEWS[a.shape]
    camera(size[0] / size[1], **view)
    grade(0.0, "None", transform=TONE)
    if a.what in ("look", "check"):
        if a.what == "look":
            import bake
            sky = {**bake.SKY, **light.get("sky", {})}
            bake.show_sky(sky, bake.behind(a.world, CAMERA, sky))
            kit.engine(a.samples)
        if not a.bare:
            stand_ins()
        kit.render(os.path.join(kit.OUT, "%s-%s-%s.png" % (a.world, a.what, a.shape)), *size, scale=a.scale)
    else:
        import bake
        bake.run(a.world, groups, {k: v for k, v in light.items() if k != "sky"}, CAMERA, a.texels, a.samples, light.get("sky"),
                 [k for k in a.reuse.split(",") if k])


# the pictures of the game: playing, arranging the seats, the title
VIEWS = {
    "wide": ((1688, 780), CAMERA),
    "full": ((1440, 1080), dict(position=(0, 33, 43), target=(0, 0.5, -4), fov=45.6)),
    "room": ((1688, 780), dict(position=(0, 46, 60), target=(0, 1, -6), fov=34, shift=0.175)),
    "home": ((1688, 780), dict(position=(0, 15, 44), target=(0, 6.2, -6), fov=30, shift=0.17)),
    "home-full": ((1440, 1080), dict(position=(0, 15, 44), target=(0, 3.4, -6), fov=31.8)),
}

TONE = os.environ.get("TONE", "Khronos PBR Neutral")

if __name__ == "__main__":
    main()
