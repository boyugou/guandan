"""The things that lie on the tables, all modelled here."""
import math
import os
import random

import bpy
import numpy as np
from mathutils import Quaternion, Vector, noise

import kit
from kit import (ASSETS, Nodes, ball, copy, curve_points, empty, face_up, lathe, link, material, mesh, rest, sheet, through,
                 tube)

CACHE = {}


def once(make):
    """One material per scene."""
    def get(*args):
        key = (make.__name__,) + args
        if key not in CACHE:
            CACHE[key] = make(*args)
        return CACHE[key]
    return get


# ---------------------------------------------------------------- enamel mug

@once
def enamel():
    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        wob = n.noise(p, 90, 3)
        rim = n.smooth(n.math("ADD", z, n.math("MULTIPLY", wob, 0.0012)), 0.0768, 0.0774)
        # chips: a few at the rim and one on the wall, iron below with a rusty edge
        chip = n.noise(p, 42, 5, 0.55)
        need = n.smooth(z, 0.060, 0.080, 0.735, 0.655)
        # and the places where it was knocked: angle around the mug, height, size
        for a, h, size in ((-88, 0.0805, 0.0042), (-38, 0.0815, 0.0028), (-112, 0.0035, 0.0055), (-58, 0.030, 0.0030), (150, 0.081, 0.004)):
            c = (0.0420 * math.cos(math.radians(a)), 0.0420 * math.sin(math.radians(a)), h)
            q = n.vmath("ADD", p, n.vmath("MULTIPLY", n.vmath("SUBTRACT", n.noise(p, 260, 3, color=True), (0.5, 0.5, 0.5)), (size * 1.5,) * 3))
            d = n.math("DIVIDE", n.vmath("DISTANCE", q, c), size)
            need = n.math("MINIMUM", need, n.math("ADD", n.smooth(d, 0.35, 1.5, 0.36, 0.72), 0.0))
        iron = n.smooth(n.math("SUBTRACT", chip, need), 0.0, 0.006)
        halo = n.smooth(n.math("SUBTRACT", chip, need), -0.022, 0.0)
        rust = n.mix(n.noise(p, 400, 4), (0.055, 0.03, 0.022), (0.17, 0.06, 0.022))
        stain = n.smooth(n.noise(p, 30, 5), 0.5, 0.85, 0.0, 0.35)
        white = n.mix(stain, (0.80, 0.79, 0.74), (0.66, 0.60, 0.48))
        blue = n.mix(n.noise(p, 60, 3), (0.012, 0.045, 0.21), (0.02, 0.075, 0.30))
        color = n.mix(rim, white, blue)
        color = n.mix(n.math("MULTIPLY", halo, 0.55), color, (0.28, 0.12, 0.05))
        color = n.mix(iron, color, rust)
        rough = n.math("ADD", n.math("MULTIPLY", iron, 0.55), n.smooth(n.noise(p, 140, 5), 0.3, 0.8, 0.08, 0.2))
        h = n.math("ADD", n.math("MULTIPLY", iron, -1.0), n.math("MULTIPLY", n.noise(p, 28, 2), 0.6))
        return dict(color=color, rough=rough, coat=n.math("SUBTRACT", 0.6, n.math("MULTIPLY", iron, 0.6)),
                    coat_rough=0.05, normal=n.bump(h, 0.0004, 0.6))
    return material("Enamel", build)


@once
def tea_dark(radius=0.04, deep=(0.040, 0.0085, 0.002), edge=(0.24, 0.075, 0.014)):
    def build(n):
        r = n.vmath("LENGTH", n.coord())
        t = n.math("DIVIDE", r, radius)
        color = n.ramp(t, [(0.0, deep), (0.62, tuple(a * 0.75 + b * 0.25 for a, b in zip(deep, edge))),
                           (0.93, tuple(a * 0.35 + b * 0.65 for a, b in zip(deep, edge))), (1.0, edge)], "EASE")
        h = n.noise(n.coord(), 26, 1)
        return dict(color=color, rough=0.015, ior=1.333, coat=1.0, coat_rough=0.01, normal=n.bump(h, 0.0004, 0.06))
    return material("Tea", build)


def disc(name, radius, z, mat, parent=None, meniscus=0.0008):
    prof = [(radius, z + meniscus), (radius * 0.985, z + meniscus * 0.3), (radius * 0.955, z + meniscus * 0.04), (radius * 0.93, z), (radius * 0.90, z), (radius * 0.5, z), (0, z)]
    ob = lathe(name, [(r, h - z) for r, h in prof], mat, steps=3, turns=96, sharp=True, parent=parent)
    ob.location.z = z
    if ob.data.polygons[0].normal.z < 0:
        ob.data.flip_normals()
    return ob


def mug(loc, turn=0.0, tea=0.064):
    g = empty(loc, (0, 0, turn))
    e = enamel()
    lathe("Mug", [(0, 0.0022), (0.030, 0.0018), (0.0365, 0.0016), (0.0392, 0.0045), (0.0408, 0.0125), (0.0414, 0.040),
                  (0.0416, 0.074), (0.0424, 0.0782), (0.0431, 0.0796), (0.0430, 0.0810), (0.0420, 0.0816),
                  (0.0409, 0.0808), (0.0404, 0.0790), (0.0403, 0.074), (0.0401, 0.040), (0.0396, 0.0125),
                  (0.0378, 0.0058), (0.035, 0.0036), (0.0, 0.0036)], e, steps=6, turns=160, parent=g)
    tube("Handle", [(0.0405, 0, 0.066), (0.049, 0, 0.0685), (0.0605, 0, 0.0655), (0.0665, 0, 0.053),
                    (0.0640, 0, 0.037), (0.0545, 0, 0.0265), (0.0405, 0, 0.0225)],
         0.0047, e, steps=10, sides=20, flat=0.42, parent=g)
    disc("Tea", 0.0403, tea, tea_dark(), g)
    return g


# ---------------------------------------------------------------- porcelain

@once
def porcelain(rim, kind="blue"):
    """White porcelain with painted bands; `rim` is the radius of the bowl."""
    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        r = n.vmath("LENGTH", n.join(x, y, 0))
        w = n.math("MULTIPLY", n.math("SUBTRACT", n.noise(p, 55, 3), 0.5), 0.0016)
        r = n.math("DIVIDE", n.math("ADD", r, w), rim)

        def band(a, b, soft=0.006):
            return n.math("MULTIPLY", n.smooth(r, a - soft, a + soft), n.smooth(r, b + soft, b - soft))
        white = n.mix(n.noise(p, 24, 4), (0.74, 0.735, 0.69), (0.80, 0.79, 0.74))
        ink = n.mix(n.noise(p, 120, 4), (0.018, 0.045, 0.16), (0.07, 0.14, 0.34))
        if kind == "red":
            ink = n.mix(n.noise(p, 120, 4), (0.36, 0.02, 0.012), (0.5, 0.05, 0.03))
        lines = n.math("MAXIMUM", band(0.972, 1.2), n.math("MAXIMUM", band(0.905, 0.935), band(0.80, 0.812)))
        color = n.mix(n.math("MULTIPLY", lines, 0.92), white, ink)
        specks = n.smooth(n.noise(p, 520, 2), 0.745, 0.765)
        color = n.mix(n.math("MULTIPLY", specks, 0.5), color, (0.2, 0.13, 0.08))
        return dict(color=color, rough=0.16, coat=0.7, coat_rough=0.04, sss=0.06, sss_radius=(1, 1, 1), sss_scale=0.002,
                    normal=n.bump(n.noise(p, 30, 2), 0.0005, 0.35))
    return material("Porcelain", build)


def bowl(loc, radius=0.066, height=0.05, mat=None, turn=0.0):
    g = empty(loc, (0, 0, turn))
    r, h = radius, height
    lathe("Bowl", [(0, 0.004), (r * 0.36, 0.004), (r * 0.40, 0.0005), (r * 0.44, 0.0005), (r * 0.46, 0.006),
                   (r * 0.66, h * 0.27), (r * 0.86, h * 0.58), (r * 0.965, h * 0.88), (r * 0.995, h * 0.985),
                   (r * 0.985, h), (r * 0.968, h * 0.985), (r * 0.935, h * 0.88), (r * 0.83, h * 0.60),
                   (r * 0.62, h * 0.32), (r * 0.36, h * 0.19), (0, h * 0.17)],
          mat or porcelain(radius), steps=6, turns=160, parent=g, wobble=0.012, seed=3)
    return g


# ---------------------------------------------------------------- eggs

def egg_shape(v):
    k = 1 - 0.13 * v.z
    return Vector((v.x * 0.0212 * k, v.y * 0.0212 * k, v.z * 0.0280))


@once
def tea_egg_skin(seed=0):
    """A peeled tea egg: brown tea has run along the cracks of the shell."""
    def build(n):
        p = n.mapping(n.coord(), loc=(seed * 3.1, seed * 1.7, seed * 0.9), scale=(1, 1, 0.9))
        warp = n.vmath("SUBTRACT", n.noise(p, 55, 4, 0.55, color=True), (0.5, 0.5, 0.5))
        scaled = n.add("ShaderNodeVectorMath", operation="SCALE")
        n.put(scaled.inputs[0], warp)
        scaled.inputs["Scale"].default_value = 0.010
        q = n.vmath("ADD", p, scaled.outputs[0])
        big = n.voronoi(q, 62, "DISTANCE_TO_EDGE", randomness=1.0)
        mid = n.voronoi(n.mapping(q, loc=(0.3, 0.1, 0.7)), 125, "DISTANCE_TO_EDGE")
        small = n.voronoi(q, 260, "DISTANCE_TO_EDGE")
        # cracks swell, thin out and stop
        width = n.smooth(n.noise(p, 75, 3), 0.30, 0.70, 0.006, 0.060)
        line = n.smooth(big, width, n.math("MULTIPLY", width, 0.2))
        line = n.math("MAXIMUM", line, n.math("MULTIPLY", n.smooth(mid, 0.050, 0.008), n.smooth(n.noise(p, 62, 3), 0.46, 0.60)))
        bleed = n.math("MAXIMUM", n.smooth(big, 0.24, 0.0), n.math("MULTIPLY", n.smooth(mid, 0.20, 0.0), 0.6))
        fine = n.math("MULTIPLY", n.smooth(small, 0.07, 0.01), n.smooth(n.noise(p, 85, 3), 0.46, 0.62))
        cloud = n.noise(p, 48, 5, 0.6)
        pale = n.mix(n.smooth(cloud, 0.34, 0.66), (0.53, 0.275, 0.105), (0.30, 0.118, 0.036))
        pale = n.mix(n.smooth(n.noise(p, 33, 3), 0.48, 0.72), pale, (0.185, 0.062, 0.019))
        color = n.mix(n.math("MULTIPLY", bleed, 0.72), pale, (0.15, 0.046, 0.013))
        color = n.mix(n.math("MULTIPLY", fine, 0.5), color, (0.11, 0.034, 0.010))
        color = n.mix(n.math("MULTIPLY", line, 0.88), color, (0.040, 0.012, 0.005))
        h = n.math("ADD", n.math("MULTIPLY", line, -0.5), n.math("MULTIPLY", n.noise(p, 90, 3), 0.5))
        return dict(color=color, rough=n.smooth(n.noise(p, 130, 3), 0.3, 0.7, 0.26, 0.42), spec=0.5,
                    sss=0.22, sss_radius=(1.0, 0.45, 0.2), sss_scale=0.004, coat=0.35, coat_rough=0.16,
                    normal=n.bump(h, 0.00035, 0.5))
    return material("Tea egg", build)


@once
def tea_egg_shell(seed=0):
    """A tea egg still in its cracked shell."""
    def build(n):
        p = n.mapping(n.coord(), loc=(seed * 2.3, 0, seed))
        warp = n.noise(p, 90, 3, color=True)
        q = n.mix(0.06, p, warp)
        cell = n.voronoi(q, 95, "DISTANCE_TO_EDGE")
        tint = n.voronoi(q, 95, "F1", "Color")
        line = n.smooth(cell, 0.055, 0.008)
        base = n.mix(n.split(tint)[0], (0.30, 0.125, 0.045), (0.46, 0.22, 0.095))
        color = n.mix(n.math("MULTIPLY", line, 0.85), base, (0.055, 0.017, 0.007))
        h = n.math("ADD", n.math("MULTIPLY", line, -1), n.math("MULTIPLY", n.split(tint)[1], 0.5))
        return dict(color=color, rough=0.42, coat=0.15, coat_rough=0.2, normal=n.bump(h, 0.0004, 0.8))
    return material("Tea egg shell", build)


def egg(loc, turn, tilt, mat, parent=None, scale=1.0):
    ob = ball("Egg", mat, egg_shape, 96, 64, parent=parent)
    ob.location = loc
    ob.rotation_mode = "XYZ"
    ob.rotation_euler = (math.radians(90 + tilt), 0, math.radians(turn))
    ob.scale = (scale,) * 3
    return ob


def egg_bowl(loc, turn=0.0, radius=0.07):
    g = bowl(loc, radius, 0.052, turn=turn)
    disc("Broth", radius * 0.80, 0.0265, tea_dark(radius * 0.80, (0.022, 0.006, 0.002), (0.085, 0.026, 0.006)), g)
    egg((-0.0235, 0.0165, 0.032), 35, 8, tea_egg_skin(1), g)
    egg((0.0225, 0.0190, 0.032), -48, -6, tea_egg_skin(2), g)
    egg((0.0015, -0.0255, 0.033), 84, 5, tea_egg_skin(3), g, 1.02)
    return g


@once
def plain_shell(color, dark, speck=0.25):
    def build(n):
        p = n.coord()
        c = n.mix(n.smooth(n.noise(p, 50, 4), 0.35, 0.7), color, dark)
        pores = n.noise(p, 900, 2)
        c = n.mix(n.math("MULTIPLY", n.smooth(n.noise(p, 420, 2), 0.70, 0.74), speck), c, tuple(x * 0.35 for x in color))
        return dict(color=c, rough=0.44, sss=0.12, sss_scale=0.003, spec=0.4, normal=n.bump(pores, 0.00012, 0.5))
    return material("Shell", build)


DUCK = ((0.60, 0.70, 0.66), (0.50, 0.61, 0.57))
RED = ((0.50, 0.016, 0.012), (0.34, 0.008, 0.008))


def cut_egg(loc, turn=0.0, scale=1.08):
    """Half a salted duck egg, cut lengthways, the cut face up."""
    g = empty(loc, (math.radians(4), math.radians(-5), turn), scale)
    a, b = 0.0300, 0.0222

    def rim(t):
        c, s = math.cos(t), math.sin(t)
        return Vector((a * c, b * s * (1 - 0.13 * c), 0))
    steps, rings = 128, 24
    verts, faces = [Vector((0, 0, -b))], []
    for i in range(1, rings + 1):
        f = math.sin(0.5 * math.pi * i / rings)
        for j in range(steps):
            e = rim(2 * math.pi * j / steps)
            verts.append(Vector((e.x * f, e.y * f, -b * math.cos(0.5 * math.pi * i / rings))))
    for j in range(steps):
        k = (j + 1) % steps
        faces.append((0, 1 + k, 1 + j))
        for i in range(rings - 1):
            p, q = 1 + i * steps, 1 + (i + 1) * steps
            faces.append((p + j, p + k, q + k, q + j))
    mesh("Half shell", verts, faces, plain_shell(*DUCK), parent=g)

    def face(n):
        x, y, z = n.split(n.coord())
        p = n.coord()
        wob = n.math("MULTIPLY", n.math("SUBTRACT", n.noise(p, 130, 3), 0.5), 0.05)
        ex = n.math("DIVIDE", x, a)
        ey = n.math("DIVIDE", y, n.math("MULTIPLY", b, n.math("SUBTRACT", 1, n.math("MULTIPLY", ex, 0.13))))
        r = n.vmath("LENGTH", n.join(ex, ey, 0))
        yx = n.math("DIVIDE", n.math("SUBTRACT", x, -0.0025), 0.0158)
        yy = n.math("DIVIDE", n.math("ADD", y, 0.0008), 0.0138)
        yr = n.math("ADD", n.vmath("LENGTH", n.join(yx, yy, 0)), wob)
        yolk = n.smooth(yr, 1.02, 0.97)
        white = n.mix(n.noise(p, 160, 4), (0.84, 0.845, 0.79), (0.76, 0.775, 0.71))
        grain = n.noise(p, 900, 4, 0.7)
        orange = n.mix(grain, (0.78, 0.17, 0.008), (0.92, 0.34, 0.02))
        orange = n.mix(n.smooth(yr, 0.75, 0.98), orange, (0.62, 0.095, 0.004))
        oil = n.smooth(yr, 1.20, 1.0)
        white = n.mix(n.math("MULTIPLY", oil, 0.45), white, (0.85, 0.50, 0.14))
        color = n.mix(yolk, white, orange)
        color = n.mix(n.smooth(r, 0.975, 0.985), color, (0.66, 0.74, 0.70))
        h = n.math("ADD", n.math("MULTIPLY", n.math("MULTIPLY", grain, yolk), 1.0), n.math("MULTIPLY", n.noise(p, 300, 2), 0.25))
        return dict(color=color, rough=n.math("SUBTRACT", 0.32, n.math("MULTIPLY", yolk, 0.05)), sss=0.25,
                    sss_radius=(1, 0.5, 0.25), sss_scale=0.003, coat=0.5, coat_rough=0.12,
                    normal=n.bump(h, 0.0006, 0.5))
    fm = material("Cut face", face)
    verts, faces = [Vector((0, 0, 0))], []
    for i in range(1, 41):
        f = i / 40
        for j in range(steps):
            e = rim(2 * math.pi * j / steps) * f
            yr = math.hypot((e.x + 0.0025) / 0.0158, (e.y + 0.0008) / 0.0138)
            dome = 0.0010 * max(0.0, 1 - yr ** 4) + 0.00035 * noise.noise(e * 260)
            verts.append(Vector((e.x, e.y, dome if i < 40 else 0)))
    for j in range(steps):
        k = (j + 1) % steps
        faces.append((0, 1 + j, 1 + k))
        for i in range(39):
            p, q = 1 + i * steps, 1 + (i + 1) * steps
            faces.append((p + j, q + j, q + k, p + k))
    mesh("Cut", verts, faces, fm, parent=g)
    g.location.z = loc[2] + b * scale * 0.985
    return g


# ---------------------------------------------------------------- seeds and nuts

def seed_shape(length, width, thick):
    def shape(v):
        s = v.x
        w = (1 - 0.34 * s - 0.10 * s * s)
        return Vector((s * length / 2, v.y * width / 2 * w * 1.05, v.z * thick / 2 * w))
    return shape


@once
def sunflower():
    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        y = n.math("ADD", y, n.math("MULTIPLY", n.math("SUBTRACT", n.noise(n.vmath("MULTIPLY", p, (120, 900, 900)), 1, 3), 0.5), 0.0009))
        side = n.math("ABSOLUTE", y)
        edge = n.smooth(side, 0.0017, 0.0023)
        line = n.math("MULTIPLY", n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", side, 0.00095)), 0.00035, 0.00008), 0.65)
        pale = n.mix(n.noise(p, 700, 3), (0.52, 0.47, 0.38), (0.40, 0.35, 0.27))
        color = n.mix(n.math("MAXIMUM", edge, line, clamp=True), (0.020, 0.017, 0.015), pale)
        fibre = n.noise(n.vmath("MULTIPLY", p, (150, 2600, 2600)), 1, 3)
        return dict(color=color, rough=0.5, spec=0.35, normal=n.bump(fibre, 0.0003, 0.5))
    return material("Sunflower seed", build)


@once
def husk_inside():
    def build(n):
        return dict(color=n.mix(n.noise(n.coord(), 500, 3), (0.60, 0.50, 0.36), (0.44, 0.34, 0.22)), rough=0.6)
    return material("Husk inside", build)


@once
def kernel():
    def build(n):
        return dict(color=n.mix(n.noise(n.coord(), 400, 3), (0.62, 0.55, 0.43), (0.50, 0.42, 0.30)), rough=0.55,
                    sss=0.15, sss_scale=0.002)
    return material("Kernel", build)


def husk(mat, inside, length, width, thick):
    """Half an empty seed, a little open."""
    shape = seed_shape(length, width, thick)

    def s(u, v):
        a = math.pi * v
        t = -math.cos(math.pi * u)
        w = math.sin(math.pi * u)
        return shape(Vector((t, w * math.cos(a), -w * math.sin(a) * 1.05)))
    ob = sheet("Husk", mat, 24, 14, s, thickness=0.0004, mats=[inside])
    ob.modifiers[-1].material_offset = 1
    ob.modifiers[-1].material_offset_rim = 1
    return ob


def scatter_seeds(rng, spots, size=(0.0135, 0.0066, 0.0036), mat=None, husks=0.35, kernels=0.0):
    """`spots` is a list of points on the table."""
    mat = mat or sunflower()
    whole = ball("Seed", mat, seed_shape(*size), 32, 20)
    half = husk(mat, husk_inside(), *size)
    nut = ball("Kernel", kernel(), seed_shape(size[0] * 0.72, size[1] * 0.66, size[2] * 0.7), 28, 18)
    for p in spots:
        r = rng.random()
        turn = rng.uniform(0, 2 * math.pi)
        k = rng.uniform(0.9, 1.1)
        if r < husks:
            flip = rng.random() < 0.55
            o = copy(half, p, (rng.uniform(-0.25, 0.25) + (math.pi if flip else 0), rng.uniform(-0.12, 0.12), turn), k)
        elif r < husks + kernels:
            o = copy(nut, p, (rng.uniform(-0.1, 0.1), 0, turn), k)
        else:
            o = copy(whole, p, (rng.uniform(-0.2, 0.2), rng.uniform(-0.05, 0.05), turn), k)
        rest(o, p[2])
    for o in (whole, half, nut):
        bpy.data.objects.remove(o)


def heap(rng, center, radius, height, count, size, mat, parent=None):
    """Seeds piled in a bowl."""
    whole = ball("Seed", mat, seed_shape(*size), 24, 14)
    for i in range(count):
        f = math.sqrt((i + 0.5) / count)
        a = i * 2.39996 + rng.uniform(-0.3, 0.3)
        r = radius * f
        z = height * (1 - f * f)
        slope = Vector((math.cos(a) * f, math.sin(a) * f, 0)) * (height / radius)
        up = Vector((slope.x + rng.uniform(-0.4, 0.4), slope.y + rng.uniform(-0.4, 0.4), 1)).normalized()
        q = up.to_track_quat("Z", "X")
        o = copy(whole, Vector(center) + Vector((r * math.cos(a), r * math.sin(a), z + rng.uniform(-0.001, 0.0016))),
                 scale=rng.uniform(0.9, 1.1))
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = q @ Quaternion((0, 0, 1), rng.uniform(0, 6.28))
        o.parent = parent
    bpy.data.objects.remove(whole)


@once
def nut_shell():
    def build(n):
        p = n.coord()
        net = n.add("ShaderNodeAttribute", attribute_name="net").outputs["Fac"]
        low = n.mix(n.noise(p, 90, 4), (0.27, 0.145, 0.055), (0.20, 0.10, 0.038))
        high = n.mix(n.noise(p, 130, 4), (0.60, 0.41, 0.215), (0.48, 0.30, 0.14))
        color = n.mix(n.smooth(net, 0.1, 0.75), low, high)
        h = n.noise(n.vmath("MULTIPLY", p, (500, 1500, 1500)), 1, 4)
        return dict(color=color, rough=0.82, spec=0.2, normal=n.bump(h, 0.0004, 0.6))
    return material("Peanut shell", build)


@once
def nut_skin():
    def build(n):
        p = n.coord()
        vein = n.noise(n.vmath("MULTIPLY", p, (60, 420, 420)), 1, 4)
        return dict(color=n.mix(vein, (0.42, 0.12, 0.065), (0.24, 0.05, 0.03)), rough=0.5,
                    normal=n.bump(vein, 0.0004, 0.5))
    return material("Peanut skin", build)


def peanut(loc, turn=0.0, seed=0, scale=1.0, roll=0.0):
    nets = []
    rng = random.Random(seed)
    waist = rng.uniform(-0.12, 0.12)
    bend = rng.uniform(-0.0035, 0.0035)
    fat = rng.uniform(0.95, 1.08)

    def shape(v):
        s = v.z
        a = math.atan2(v.y, v.x)
        body = (max(0.0, 1 - abs(s) ** 2.6)) ** 0.5
        pinch = 1 - 0.20 * math.exp(-((s - waist) / 0.20) ** 2) + 0.05 * s
        # lengthwise ribs joined by short bridges
        k = 11
        wander = 0.35 * noise.noise(Vector((s * 4, math.cos(a), math.sin(a) + seed)))
        rib = abs(math.cos(0.5 * k * a + wander * 2)) ** 3
        cross = abs(math.cos(s * 19 + 2.2 * noise.noise(Vector((a * 1.6, s * 2, seed))) + (int(a * k / 6.283) % 2) * 1.57)) ** 8
        net = min(1.0, rib + 0.8 * cross)
        nets.append(net)
        r = 0.0070 * fat * body * pinch * (1 + 0.085 * (net - 0.5) * (1 - abs(s) ** 6))
        x = s * 0.0185
        return Vector((x, r * math.cos(a) + bend * (1 - s * s), r * math.sin(a)))
    ob = ball("Peanut", nut_shell(), shape, 200, 130)
    attr = ob.data.attributes.new("net", "FLOAT", "POINT")
    attr.data.foreach_set("value", nets)
    ob.scale = (scale,) * 3
    ob.location = loc
    ob.rotation_euler = (roll, 0, turn)
    return rest(ob, loc[2])


def nut_kernel(loc, turn=0.0, scale=1.0):
    def shape(v):
        return Vector((v.z * 0.0072, v.x * 0.0042 * (1 - 0.18 * v.z), v.y * 0.0040 * (1 - 0.18 * v.z)))
    ob = ball("Nut", nut_skin(), shape, 40, 28)
    ob.location = loc
    ob.scale = (scale,) * 3
    ob.rotation_euler = (0, 0, turn)
    return rest(ob, loc[2])


def nut_half(loc, turn=0.0, scale=1.0, up=True):
    """An opened shell, the smooth inside to the sky."""
    inner = material("Nut inside", lambda n: dict(
        color=n.mix(n.noise(n.coord(), 300, 4), (0.58, 0.43, 0.25), (0.42, 0.28, 0.14)), rough=0.7))

    def s(u, v):
        x = 2 * u - 1
        body = max(0.0, 1 - abs(x) ** 2.6) ** 0.5
        pinch = 1 - 0.20 * math.exp(-(x / 0.20) ** 2)
        a = math.pi * (1 + v)
        r = 0.0070 * body * pinch * (1 + 0.05 * noise.noise(Vector((x * 7, a * 4, 2))))
        return (x * 0.0185, r * math.cos(a), r * math.sin(a))
    ob = sheet("Half nut", nut_shell(), 60, 30, s, thickness=0.0009, mats=[inner])
    ob.modifiers[-1].material_offset = 1
    ob.modifiers[-1].material_offset_rim = 1
    ob.location = loc
    ob.scale = (scale,) * 3
    ob.rotation_euler = (0.25, 0.05, turn)
    return rest(ob, loc[2])


# ---------------------------------------------------------------- mandarin

@once
def peel():
    def build(n):
        p = n.coord()
        pores = n.voronoi(p, 620, "F1")
        big = n.noise(p, 45, 3)
        color = n.mix(big, (0.68, 0.165, 0.005), (0.78, 0.245, 0.010))
        h = n.math("ADD", n.smooth(pores, 0.0, 0.45), n.math("MULTIPLY", n.noise(p, 160, 3), 0.8))
        return dict(color=color, rough=0.36, spec=0.5, coat=0.25, coat_rough=0.25, sss=0.18,
                    sss_radius=(1, 0.4, 0.1), sss_scale=0.004, normal=n.bump(h, 0.0007, 0.55))
    return material("Peel", build)


@once
def pith():
    def build(n):
        p = n.coord()
        t = n.noise(p, 220, 5, 0.65)
        return dict(color=n.mix(t, (0.84, 0.70, 0.46), (0.78, 0.52, 0.22)), rough=0.85, sss=0.2,
                    sss_radius=(1, 0.5, 0.2), sss_scale=0.003, normal=n.bump(t, 0.0012, 0.7))
    return material("Pith", build)


@once
def flesh():
    def build(n):
        p = n.coord()
        net = n.noise(p, 75, 6, 0.62, 1.4)
        threads = n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", net, 0.5)), 0.026, 0.006)
        groove = n.add("ShaderNodeAttribute", attribute_name="groove").outputs["Fac"]
        color = n.mix(n.noise(p, 140, 3), (0.74, 0.225, 0.011), (0.68, 0.165, 0.006))
        pale = n.math("MAXIMUM", n.math("MULTIPLY", threads, 0.62), n.smooth(groove, 0.55, 1.0, 0, 0.5))
        color = n.mix(pale, color, (0.88, 0.70, 0.42))
        return dict(color=color, rough=0.42, sss=0.4, sss_radius=(1, 0.35, 0.08), sss_scale=0.006,
                    coat=0.1, coat_rough=0.3, normal=n.bump(threads, 0.0005, 0.6))
    return material("Flesh", build)


def mandarin(loc, turn=0.0, radius=0.030, leaf=True):
    """A whole one, seen from its stalk."""
    g = empty(loc, (math.radians(9), math.radians(7), turn))

    def shape(v):
        r = math.hypot(v.x, v.y)
        top = -0.17 * math.exp(-(r / 0.24) ** 2) if v.z > 0 else 0.10 * math.exp(-(r / 0.3) ** 2)
        a = math.atan2(v.y, v.x)
        lobes = 1 + 0.018 * math.cos(9 * a) * math.exp(-((r - 0.3) / 0.25) ** 2) + 0.02 * noise.noise(v * 1.4)
        return Vector((v.x * lobes, v.y * lobes, v.z * 0.80 + top)) * radius
    o = ball("Mandarin", peel(), shape, 128, 90, parent=g)
    o.location.z = radius * 0.78
    green = material("Calyx", color=(0.10, 0.14, 0.035), rough=0.6)
    for k in range(5):
        a = k * 2 * math.pi / 5
        tube("Calyx", [(0, 0, 0), (0.0022 * math.cos(a), 0.0022 * math.sin(a), 0.0003),
                       (0.0042 * math.cos(a), 0.0042 * math.sin(a), 0.0011)],
             lambda t: 0.0013 * (1 - t) + 0.0002, green, 4, 8, parent=g).location = (0, 0, radius * 1.405)
    tube("Stalk", [(0, 0, 0), (0.0006, 0.0004, 0.003), (0.002, 0.001, 0.006)], 0.0012, green, 4, 10,
         parent=g).location = (0, 0, radius * 1.40)
    return g


def peeled_mandarin(loc, turn=0.0, radius=0.0255, petals=5, seed=1):
    """The fruit sitting in its opened peel."""
    g = empty(loc, (0, 0, turn))
    rng = random.Random(seed)
    grooves = []
    k = 10

    def shape(v):
        a = math.atan2(v.y, v.x)
        r = math.hypot(v.x, v.y)
        c = abs(math.sin(0.5 * k * a + 0.4 * noise.noise(Vector((math.cos(a), math.sin(a), v.z)))))
        g_ = math.exp(-(c / 0.16) ** 2) * min(1, r * 4)
        grooves.append(g_)
        f = 1 - 0.075 * g_ + 0.018 * noise.noise(v * 2.5)
        top = -0.16 * math.exp(-(r / 0.22) ** 2) if v.z > 0 else 0
        return Vector((v.x * f, v.y * f, v.z * 0.80 * f + top)) * radius
    o = ball("Fruit", flesh(), shape, 200, 100, parent=g)
    at = o.data.attributes.new("groove", "FLOAT", "POINT")
    at.data.foreach_set("value", grooves)
    o.location.z = radius * 0.80 + 0.002
    for i in range(petals):
        a0 = 2 * math.pi * i / petals + rng.uniform(-0.12, 0.12)
        length = radius * rng.uniform(1.85, 2.15)
        lift = rng.uniform(0.25, 0.6)
        twist = rng.uniform(-0.18, 0.18)
        wide = rng.uniform(0.92, 1.06)

        def s(u, v, a0=a0, length=length, lift=lift, twist=twist, wide=wide, i=i):
            x = 2 * u - 1
            w = radius * 1.10 * wide * math.sin(math.pi * (0.13 + 0.87 * v ** 0.9)) ** 0.62 * (1 + 0.07 * noise.noise(Vector((v * 5, x, i))))
            d = v * length
            z = 0.0014 + 0.008 * lift * v ** 2.4 + 0.0075 * (x * x) * math.sin(math.pi * min(1, v * 0.95)) \
                + 0.0012 * noise.noise(Vector((u * 3, v * 4, i * 3)))
            e = a0 + twist * v
            return (d * math.cos(e) - x * w * math.sin(e), d * math.sin(e) + x * w * math.cos(e), z)
        p = sheet("Petal", pith(), 28, 36, s, parent=g, thickness=0.0024, mats=[peel()])
        p.modifiers[-1].material_offset = 1
        p.modifiers[-1].material_offset_rim = 0
        b = p.modifiers.new("Smooth", "SUBSURF")
        b.levels = b.render_levels = 1
    return g


# ---------------------------------------------------------------- glass and celadon

@once
def glass(color=(1, 1, 1), shade=0.82):
    """Clear glass that lets lamp light through to the table."""
    m = bpy.data.materials.new("Glass")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    n = Nodes(t)
    out = n.add("ShaderNodeOutputMaterial")
    g = n.add("ShaderNodeBsdfGlass")
    g.inputs["IOR"].default_value = 1.47
    g.inputs["Roughness"].default_value = 0.0
    g.inputs["Color"].default_value = (*color, 1)
    tr = n.add("ShaderNodeBsdfTransparent")
    face = n.add("ShaderNodeLayerWeight")
    face.inputs["Blend"].default_value = 0.35
    clear = n.mix(face.outputs["Facing"], tuple(c * shade for c in color), tuple(c * shade * 0.35 for c in color))
    n.put(tr.inputs[0], clear)
    lp = n.add("ShaderNodeLightPath")
    mix = n.add("ShaderNodeMixShader")
    n.put(mix.inputs[0], n.math("MAXIMUM", lp.outputs["Is Shadow Ray"], lp.outputs["Is Diffuse Ray"]))
    t.links.new(g.outputs[0], mix.inputs[1])
    t.links.new(tr.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs[0])
    return m


def tea_glass(loc, turn=0.0, tea=0.066, radius=0.036, height=0.092):
    g = empty(loc, (0, 0, turn))
    r, h = radius, height
    lathe("Glass", [(0, 0.0), (r * 0.72, 0.0), (r * 0.82, 0.0012), (r * 0.86, 0.006), (r * 0.90, h * 0.35),
                    (r * 0.965, h * 0.8), (r * 0.995, h * 0.985), (r * 0.985, h), (r * 0.965, h * 0.99),
                    (r * 0.925, h * 0.8), (r * 0.855, h * 0.35), (r * 0.805, 0.012), (r * 0.72, 0.0090), (0, 0.0082)],
          glass(), steps=6, turns=160, parent=g)
    f = tea / h

    def wall(z):
        t = z / h
        return r * (0.855 + (0.925 - 0.855) * (t - 0.35) / 0.45) if t > 0.35 else r * (0.805 + 0.05 * (z - 0.012) / (h * 0.35 - 0.012))
    liquid = glass((0.93, 0.50, 0.12), 0.86)
    for node in liquid.node_tree.nodes:
        if node.type == "BSDF_GLASS":
            node.inputs["IOR"].default_value = 1.333
    top = wall(tea) - 0.0002
    lathe("Liquid", [(0, 0.0086), (r * 0.70, 0.0094), (r * 0.795, 0.0125), (wall(0.03) - 0.0002, 0.03),
                     (wall(0.05) - 0.0002, 0.05), (top, tea + 0.0009), (top * 0.97, tea + 0.0001), (top * 0.9, tea),
                     (0, tea)], liquid, turns=160, sharp=True, parent=g)
    rng = random.Random(5)
    leaf = material("Tea leaf", color=(0.10, 0.085, 0.018), rough=0.5)
    for i in range(34):
        a, d = rng.uniform(0, 6.28), r * 0.66 * math.sqrt(rng.random())
        x, y = d * math.cos(a), d * math.sin(a)
        b = rng.uniform(0, 6.28)
        L = rng.uniform(0.004, 0.009)
        z = 0.0105 + rng.random() * 0.0035
        tube("Leaf", [(x, y, z), (x + L * math.cos(b), y + L * math.sin(b), z + rng.uniform(0, 0.002)),
                      (x + 2 * L * math.cos(b + 0.4), y + 2 * L * math.sin(b + 0.4), z)],
             lambda t: 0.0011 * math.sin(math.pi * (0.1 + 0.8 * t)), leaf, 4, 8, flat=0.4, parent=g)
    return g


@once
def celadon(lip=0.040):
    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        pool = n.noise(p, 45, 3)
        edge = n.add("ShaderNodeLayerWeight")
        edge.inputs["Blend"].default_value = 0.5
        color = n.mix(pool, (0.30, 0.44, 0.355), (0.40, 0.535, 0.43))
        color = n.mix(n.smooth(z, lip - 0.0015, lip + 0.0015), color, (0.56, 0.60, 0.46))
        crack = n.voronoi(n.mix(0.03, p, n.noise(p, 120, 3, color=True)), 140, "DISTANCE_TO_EDGE")
        color = n.mix(n.smooth(crack, 0.018, 0.004, 0, 0.16), color, (0.16, 0.19, 0.12))
        return dict(color=color, rough=0.2, coat=0.9, coat_rough=0.06, sss=0.15, sss_scale=0.004,
                    normal=n.bump(n.noise(p, 38, 2), 0.0008, 0.35))
    return material("Celadon", build)


def celadon_cup(loc, radius=0.038, height=0.042):
    g = empty(loc)
    r, h = radius, height
    lathe("Cup", [(0, 0.004), (r * 0.42, 0.004), (r * 0.45, 0.0), (r * 0.50, 0.0), (r * 0.52, 0.006), (r * 0.74, h * 0.28),
                  (r * 0.90, h * 0.6), (r * 0.975, h * 0.9), (r * 1.0, h * 0.985), (r * 0.985, h), (r * 0.955, h * 0.985),
                  (r * 0.925, h * 0.88), (r * 0.84, h * 0.60), (r * 0.66, h * 0.34), (r * 0.40, h * 0.20), (0, h * 0.18)],
          celadon(h * 0.95), steps=6, turns=160, parent=g, wobble=0.008)
    disc("Tea", r * 0.885, h * 0.72, tea_dark(r * 0.885, (0.27, 0.27, 0.055), (0.36, 0.42, 0.16)), g)
    return g


# ---------------------------------------------------------------- lotus and reed

def lotus_pod(loc, turn=0.0, tilt=0.35, radius=0.046, seed=2, dry=False):
    """The seed head of a lotus, seen mostly on its flat face."""
    g = empty(loc, (0, tilt, turn))
    rng = random.Random(seed)
    spots = []
    for ring, count in ((0.0, 1), (0.34, 6), (0.68, 12)):
        for i in range(count):
            a = 2 * math.pi * (i + 0.5 * (ring > 0.5)) / count + rng.uniform(-0.08, 0.08)
            d = ring * radius * rng.uniform(0.95, 1.04)
            spots.append((d * math.cos(a), d * math.sin(a), 0.0053 * rng.uniform(0.9, 1.1)))

    def skin(n):
        p = n.coord()
        t = n.noise(p, 60, 5, 0.6)
        color = n.mix(t, (0.215, 0.285, 0.075), (0.33, 0.36, 0.12))
        color = n.mix(n.smooth(n.noise(p, 28, 4), 0.55, 0.75), color, (0.30, 0.20, 0.075))
        if dry:
            color = n.mix(t, (0.095, 0.052, 0.026), (0.205, 0.120, 0.062))
        hole = n.add("ShaderNodeAttribute", attribute_name="hole").outputs["Fac"]
        color = n.mix(n.smooth(hole, 0.05, 0.9), color, (0.085, 0.09, 0.025))
        ring = n.math("MULTIPLY", n.smooth(hole, 0.0, 0.05), n.smooth(hole, 0.2, 0.06))
        color = n.mix(n.math("MULTIPLY", ring, 0.6), color, (0.46, 0.46, 0.20))
        h = n.noise(p, 420, 5, 0.65)
        return dict(color=color, rough=0.68, spec=0.3, sss=0.08, sss_scale=0.004, normal=n.bump(h, 0.0009, 0.55))
    skin_mat = material("Lotus pod", skin)
    rings, sides = 150, 360
    verts, faces, holes = [Vector((0, 0, 0))], [], [1.0]
    for i in range(1, rings + 1):
        for j in range(sides):
            a = 2 * math.pi * j / sides
            edge = radius * (1 + 0.030 * math.cos(12 * a + 0.5) + 0.02 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, 4))))
            f = i / rings
            x, y = edge * f * math.cos(a), edge * f * math.sin(a)
            z = 0.0035 * (1 - f * f) + 0.0011 * noise.noise(Vector((x * 70, y * 70, 1)))
            if f > 0.93:
                z -= 0.0045 * ((f - 0.93) / 0.07) ** 2
            deep = 0.0
            for hx, hy, hr in spots:
                d = math.hypot(x - hx, y - hy) / hr
                if d < 1.35:
                    deep = max(deep, 1 / (1 + math.exp((d - 1) * 22)))
                    z += 0.0008 * math.exp(-((d - 1.12) / 0.12) ** 2)
            holes.append(deep)
            verts.append(Vector((x, y, z - 0.0062 * deep)))
    for j in range(sides):
        k = (j + 1) % sides
        faces.append((0, 1 + j, 1 + k))
        for i in range(rings - 1):
            p, q = 1 + i * sides, 1 + (i + 1) * sides
            faces.append((p + j, q + j, q + k, p + k))
    # the cone below
    base = 1 + (rings - 1) * sides
    for s_ in range(1, 25):
        t = s_ / 24
        f = (1 - t) ** 0.75 * 0.9 + 0.10
        for j in range(sides):
            v = verts[base + j]
            a = 2 * math.pi * j / sides
            groove = 1 - 0.03 * (1 + math.cos(12 * a)) * math.sin(math.pi * t)
            bulge = 1 + 0.05 * math.sin(math.pi * min(1, t * 3))
            verts.append(Vector((v.x * f * groove * bulge, v.y * f * groove * bulge, v.z - t * radius * 1.05)))
            holes.append(0.0)
        for j in range(sides):
            k = (j + 1) % sides
            p = base + (0 if s_ == 1 else rings * sides - (rings - 1) * sides + (s_ - 2) * sides)
            q = base + sides + (s_ - 1) * sides
            faces.append((p + j, q + j, q + k, p + k))
    pod = mesh("Pod", verts, faces, skin_mat, parent=g)
    at = pod.data.attributes.new("hole", "FLOAT", "POINT")
    at.data.foreach_set("value", holes)

    def seedm(n):
        p = n.coord()
        c = n.mix(n.noise(p, 180, 3), (0.20, 0.26, 0.065), (0.13, 0.15, 0.04))
        c = n.mix(n.smooth(n.random(), 0.45, 0.9), c, (0.115, 0.065, 0.028))
        return dict(color=c, rough=0.38, coat=0.2, coat_rough=0.25)
    sm = material("Lotus seed", seedm)
    for hx, hy, hr in spots:
        o = ball("Lotus seed", sm, lambda v: Vector((v.x * 0.0041, v.y * 0.0041, v.z * 0.0052 + 0.0009 * max(0, v.z) ** 12)),
                 32, 24, parent=g)
        o.location = (hx + rng.uniform(-0.0006, 0.0006), hy + rng.uniform(-0.0006, 0.0006), -0.0035 + rng.uniform(0, 0.001))
        o.rotation_euler = (rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 0)
    stem = material("Stem", lambda n: dict(
        color=n.mix(n.noise(n.coord(), 90, 4), (0.20, 0.27, 0.07), (0.29, 0.26, 0.10)), rough=0.6,
        normal=n.bump(n.noise(n.coord(), 700, 3), 0.0008, 0.6)))
    z0 = -radius * 1.0
    tube("Stem", [(0, 0, z0 + 0.004), (0.004, 0.002, z0 - 0.020), (0.018, 0.006, z0 - 0.062), (0.05, 0.010, z0 - 0.12)],
         0.0036, stem, 10, 16, parent=g)
    return g


@once
def blade_skin(a=(0.16, 0.23, 0.055), b=(0.34, 0.33, 0.12)):
    def build(n):
        p = n.coord("UV")
        x, y, z = n.split(p)
        veins = n.noise(n.join(n.math("MULTIPLY", x, 70), n.math("MULTIPLY", y, 2.0), 0), 1, 2)
        color = n.mix(n.noise(n.join(n.math("MULTIPLY", x, 3), n.math("MULTIPLY", y, 6), 0), 1, 4), a, b)
        color = n.mix(n.smooth(veins, 0.5, 0.8, 0, 0.5), color, tuple(c * 1.5 for c in b))
        rib = n.smooth(n.math("ABSOLUTE", n.math("SUBTRACT", x, 0.5)), 0.07, 0.02)
        color = n.mix(n.math("MULTIPLY", rib, 0.6), color, (0.46, 0.44, 0.22))
        return dict(color=color, rough=0.5, spec=0.35, normal=n.bump(veins, 0.0006, 0.6))
    return through(material("Blade", build), (0.35, 0.42, 0.08), 0.3)


def blade(points, width, mat=None, fold=0.25, parent=None, twist=0.0):
    """A long grass or reed leaf along the points."""
    pts = curve_points(points, 16)
    ny = len(pts) - 1

    def s(u, v):
        k = min(ny, int(round(v * ny)))
        p = pts[k]
        d = (pts[min(k + 1, ny)] - pts[max(k - 1, 0)]).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        x = 2 * u - 1
        w = width * 0.5 * (min(1, 0.45 + v * 4)) * (1 - v ** 3.2) + 0.0002
        t = twist * v
        return p + (side * math.cos(t) + Vector((0, 0, 1)) * math.sin(t)) * x * w + Vector((0, 0, abs(x) * w * fold))
    return sheet("Blade", mat or blade_skin(), 10, ny, s, parent=parent)


# ---------------------------------------------------------------- leaves

# place of every leaf in its atlas: centre and size in fractions, stalk to the left
ATLAS = {(r, c): (0.262 + 0.476 * c, 1 - (0.205, 0.532, 0.828)[r]) for r in range(3) for c in range(2)}


@once
def leaf_skin(atlas, dark=1.0):
    path = os.path.join(ASSETS, "leaves", atlas, atlas + "_2K-JPG_%s.jpg")

    def build(n):
        uv = n.coord("UV")
        color = n.hsv(n.image(path % "Color", uv).outputs[0], sat=0.92, val=dark)
        nm = n.add("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 1.2
        n.put(nm.inputs["Color"], n.image(path % "NormalGL", uv, True).outputs[0])
        return dict(color=color, rough=0.55, spec=0.3, normal=nm.outputs[0])
    m = material("Leaf " + atlas, build)
    t = m.node_tree
    tex = next(x for x in t.nodes if x.type == "HUE_SAT").outputs[0]
    return through(m, tex, 0.3)


@once
def leaf_edges(atlas, cell, columns):
    """The outline of a leaf in its picture: for each column the lowest and highest place that belongs to it."""
    image = bpy.data.images.load(os.path.join(ASSETS, "leaves", atlas, atlas + "_2K-JPG_Opacity.jpg"), check_existing=True)
    w, h = image.size
    a = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[..., 0]
    u0, v0 = ATLAS[cell]
    x0, x1 = int((u0 - DU / 2) * w), int((u0 + DU / 2) * w)
    y0, y1 = int((v0 - DV / 2) * h), int((v0 + DV / 2) * h)
    part = a[y0:y1, x0:x1] > 0.8
    # only the largest connected run counts, dust beside the leaf does not
    runs = []
    for x in range(part.shape[1]):
        ys = np.flatnonzero(part[:, x])
        if len(ys) < 3:
            runs.append(None)
            continue
        cuts = np.flatnonzero(np.diff(ys) > 24)
        starts, ends = np.r_[0, cuts + 1], np.r_[cuts, len(ys) - 1]
        k = np.argmax(ends - starts)
        runs.append((ys[starts[k]] + 1.5, ys[ends[k]] - 1.5))
    first = next(i for i, r in enumerate(runs) if r and runs[min(i + 12, len(runs) - 1)])
    last = len(runs) - 1 - next(i for i, r in enumerate(reversed(runs)) if r and runs[max(len(runs) - 13 - i, 0)])
    out, old = [], runs[first]
    for i in range(columns + 1):
        x = first + (last - first) * i / columns
        old = runs[int(round(x))] or old
        out.append(((x + x0) / w, (old[0] + y0) / h, (old[1] + y0) / h))
    return out


DU, DV = 0.478, 0.25


def leaf(loc, turn, atlas="LeafSet008", cell=(1, 1), length=0.075, curl=0.5, cup=0.35, seed=0, dark=0.9, tilt=(0, 0)):
    u0, v0 = ATLAS[cell]
    nx = max(24, round(110 * kit.DETAIL))
    edges = leaf_edges(atlas, cell, nx)
    places = []

    def s(u, v):
        pu, lo, hi = edges[round(u * nx)]
        pv = lo + (hi - lo) * v
        places.append((pu, pv))
        x, y = (pu - u0) / DU, (pv - v0) / DU
        z = curl * 0.35 * x * x + cup * 1.6 * y * y * (1 - 0.6 * x) + 0.035 * noise.noise(Vector((x * 5, y * 9, seed)))
        z += 0.05 * curl * math.sin(x * 5 + seed)
        return Vector((x, y, z)) * length / 0.92
    detail, kit.DETAIL = kit.DETAIL, 1.0
    ob = face_up(sheet("Leaf", leaf_skin(atlas, dark), nx, 8, s))
    kit.DETAIL = detail
    layer = ob.data.uv_layers[0].data
    for loop in ob.data.loops:
        layer[loop.index].uv = places[loop.vertex_index]
    ob.location = loc
    ob.rotation_euler = (tilt[0], tilt[1], math.radians(turn))
    rest(ob, loc[2])
    ob.location.z -= 0.0002
    return ob


# ---------------------------------------------------------------- sweets

@once
def wrapper(kind):
    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        crumple = n.noise(n.vmath("MULTIPLY", p, (1, 1, 1)), 260, 5, 0.6, 0.8)
        if kind == "gold":
            return dict(color=(0.83, 0.52, 0.17), metal=1.0, rough=0.24, normal=n.bump(crumple, 0.0011, 0.75))
        paper = (0.80, 0.72, 0.56) if kind == "cream" else (0.42, 0.018, 0.016)
        mark = (0.52, 0.03, 0.02) if kind == "cream" else (0.78, 0.50, 0.17)
        ax = n.math("ABSOLUTE", x)
        bands = n.math("MAXIMUM",
                       n.math("MULTIPLY", n.smooth(ax, 0.0074, 0.0077), n.smooth(ax, 0.0098, 0.0095)),
                       n.math("MULTIPLY", n.smooth(ax, 0.0150, 0.0153), n.smooth(ax, 0.0163, 0.0160)))
        return dict(color=n.mix(bands, paper, mark), rough=0.38, coat=0.35, coat_rough=0.12,
                    normal=n.bump(crumple, 0.0009, 0.6))
    return material("Wrapper", build)


def candy(loc, turn=0.0, kind="gold", seed=0, scale=1.0):
    rng = random.Random(seed)
    tw = rng.uniform(0.5, 1.4)

    def s(u, v):
        x = (2 * u - 1) * 0.0285
        ax = abs(x)
        a = 2 * math.pi * v
        body, neck = 0.0078, 0.0021
        if ax < 0.0095:
            r = body * (1 - 0.06 * (ax / 0.0095) ** 2)
        elif ax < 0.0150:
            t = (ax - 0.0095) / 0.0055
            t = t * t * (3 - 2 * t)
            r = body * 0.94 * (1 - t) + neck * t
        else:
            r = neck + (ax - 0.0150) * 0.62
        wing = max(0.0, (ax - 0.0125) / 0.016)
        pleat = math.sin(7 * a + tw * 2 * x / 0.01 + seed) * 0.5 + math.sin(4 * a + seed * 2) * 0.35
        r *= 1 + min(1, wing * 2.2) * 0.42 * pleat + 0.02 * noise.noise(Vector((x * 300, math.cos(a) * 2, math.sin(a) * 2 + seed)))
        flat = 1 - 0.62 * min(1, wing * 1.6)
        ragged = 1 + 0.05 * wing * math.sin(9 * a + seed)
        return (x * ragged, r * math.cos(a), r * math.sin(a) * flat)
    ob = sheet("Candy", wrapper(kind), 150, 160, s)
    # open at both ends, so which side is out has to be told from the axis
    if sum(p.normal.y * p.center.y + p.normal.z * p.center.z for p in ob.data.polygons if abs(p.center.x) < 0.009) < 0:
        ob.data.flip_normals()
    ob.location = loc
    ob.scale = (scale,) * 3
    ob.rotation_euler = (rng.uniform(0, 1), 0, turn)
    return rest(ob, loc[2])


@once
def melon_seed():
    def build(n):
        p = n.coord()
        return dict(color=n.mix(n.noise(p, 300, 3), (0.018, 0.012, 0.010), (0.05, 0.028, 0.020)), rough=0.26, coat=0.4,
                    coat_rough=0.15)
    return material("Melon seed", build)


# ---------------------------------------------------------------- things only the 3D tables use

def fan(loc, turn=0.0, size=0.15, tilt=(0, 0)):
    """A palm-leaf fan as grandparents use in summer: pleats run from the handle to a stitched rim."""
    g = empty(loc, (tilt[0], tilt[1], turn))
    k = 46
    apex = -0.66 * size    # the pleats start low, where the handle is bound in
    spread = 2.45

    def outline(a):
        """From the apex along the angle to the edge of a round leaf."""
        r = size * (1 + 0.035 * math.cos(3 * a))
        b = apex * math.cos(a)
        return -b + math.sqrt(max(0.0, b * b - apex * apex + r * r))

    def s(u, v):
        a = (2 * u - 1) * spread
        r = (0.03 + 0.97 * v) * outline(a)
        pleat = abs(((u * k) % 1) - 0.5) * 2
        h = 0.0045 * pleat * min(1, v * 2.2) * (1 - 0.6 * max(0, (v - 0.88) / 0.12))
        x, y = apex + r * math.cos(a), r * math.sin(a)
        d = math.hypot(x, y) / size
        cupped = 0.016 * d * d + 0.006 * math.sin(a * 1.7 + 0.6) * d + 0.005 * noise.noise(Vector((x * 12, y * 12, 2)))
        return (x, y, h + cupped + 0.001)

    def skin(n):
        p = n.coord("UV")
        u, v, _ = n.split(p)
        fibre = n.noise(n.join(n.math("MULTIPLY", u, 900), n.math("MULTIPLY", v, 3.0), 0), 1, 3)
        rib = n.noise(n.join(n.math("MULTIPLY", u, 46), n.math("MULTIPLY", v, 1.2), 0), 1, 2)
        color = n.mix(rib, (0.48, 0.345, 0.17), (0.62, 0.49, 0.285))
        color = n.mix(n.smooth(fibre, 0.4, 0.8, 0, 0.55), color, (0.36, 0.235, 0.105))
        color = n.mix(n.smooth(n.noise(n.coord(), 16, 5, 0.6), 0.52, 0.8, 0, 0.6), color, (0.30, 0.17, 0.07))
        return dict(color=color, rough=0.55, spec=0.35, normal=n.bump(fibre, 0.0005, 0.7))
    mat = through(material("Palm leaf", skin), (0.55, 0.38, 0.16), 0.22)
    face_up(sheet("Fan", mat, k * 6, 22, s, parent=g))
    rim = material("Fan rim", lambda n: dict(color=n.mix(n.noise(n.coord(), 300, 3), (0.36, 0.22, 0.09), (0.52, 0.36, 0.17)),
                                             rough=0.6, normal=n.bump(n.noise(n.coord(), 900, 2), 0.0008, 0.7)))
    pts = [Vector(s(i / 60, 1.0)) * 1.0 for i in range(61)]
    tube("Rim", pts, 0.0024, rim, 3, 10, parent=g)
    z = s(0.5, 0.05)[2]
    tube("Handle", [(apex + size * 0.42, 0, z + 0.004), (apex + size * 0.1, 0, z + 0.004), (apex - size * 0.45, 0, 0.011),
                    (apex - size * 1.15, 0.005, 0.0075)],
         lambda t: 0.0012 + 0.0055 * min(1, t * 3), rim, 12, 14, flat=0.75, parent=g)
    return g


@once
def painted_tin(color, worn=(0.10, 0.08, 0.07)):
    def build(n):
        p = n.coord()
        x, y, z = n.split(p)
        c = n.mix(n.noise(p, 9, 4), color, tuple(k * 0.78 for k in color))
        cream = n.math("MAXIMUM",
                       n.math("MULTIPLY", n.smooth(z, 0.0285, 0.0288), n.smooth(z, 0.0402, 0.0399)),
                       n.math("MULTIPLY", n.smooth(z, 0.0432, 0.0434), n.smooth(z, 0.0458, 0.0456)))
        c = n.mix(cream, c, (0.66, 0.58, 0.42))
        scratch = n.smooth(n.noise(n.vmath("MULTIPLY", p, (60, 60, 25)), 1, 7, 0.7), 0.655, 0.68)
        scratch = n.math("MAXIMUM", scratch, n.smooth(n.math("ADD", z, n.math("MULTIPLY", n.noise(p, 130, 4), 0.006)), 0.0062, 0.0050))
        c = n.mix(scratch, c, worn)
        return dict(color=c, rough=n.math("ADD", 0.20, n.math("MULTIPLY", scratch, 0.35)), coat=0.5, coat_rough=0.07,
                    normal=n.bump(n.noise(p, 30, 2), 0.0007, 0.4))
    return material("Painted tin", build)


def thermos(loc, turn=0.0, color=(0.018, 0.10, 0.092)):
    """A big vacuum flask of painted tin, as stood in every kitchen."""
    g = empty(loc, (0, 0, turn))
    tin = painted_tin(color)
    alu = material("Aluminium", lambda n: dict(color=(0.62, 0.61, 0.58), metal=1.0,
                                               rough=n.smooth(n.noise(n.coord(), 60, 4), 0.3, 0.7, 0.24, 0.42)))
    lathe("Flask", [(0, 0.002), (0.054, 0.002), (0.0600, 0.0), (0.0612, 0.003), (0.0602, 0.0075), (0.0592, 0.010),
                    (0.0590, 0.10), (0.0590, 0.20), (0.0590, 0.243), (0.0578, 0.252)], tin, 6, 128, parent=g)
    lathe("Shoulder", [(0.0585, 0.250), (0.0592, 0.254), (0.056, 0.262), (0.044, 0.276), (0.032, 0.286), (0.0285, 0.295),
                       (0.0285, 0.302), (0.031, 0.304), (0.031, 0.352), (0.0285, 0.357), (0, 0.358)], alu, 5, 128, parent=g)
    tube("Grip", [(0.058, 0, 0.225), (0.082, 0, 0.232), (0.098, 0, 0.205), (0.099, 0, 0.14), (0.094, 0, 0.085),
                  (0.078, 0, 0.066), (0.058, 0, 0.068)], 0.0085, tin, 8, 14, flat=0.35, parent=g)
    return g


def lantern(loc, turn=0.0, glow=30.0, color=(1.0, 0.50, 0.17)):
    """A storm lantern (Lantern_01 of Poly Haven) with a flame of our own."""
    g = empty(loc, (0, 0, turn))
    path = os.path.join(ASSETS, "models", "Lantern_01", "Lantern_01.blend")
    with bpy.data.libraries.load(path) as (src, dst):
        dst.objects = list(src.objects)
    low = {}
    for o in dst.objects:
        if o.type != "MESH":
            continue
        link(o, g)
        o.data.uv_layers[0].name = "UVMap"
        if o.name.endswith("glass"):
            o.data.materials.clear()
            o.data.materials.append(glass((1, 0.97, 0.9), 0.95))
            zs = [v.co.z for v in o.data.vertices]
            low["z"] = min(zs) + 0.30 * (max(zs) - min(zs))
    flame = bpy.data.materials.new("Flame")
    flame.use_nodes = True
    t = flame.node_tree
    t.nodes.clear()
    n = Nodes(t)
    e = n.add("ShaderNodeEmission")
    z = n.split(n.coord())[2]
    n.put(e.inputs[0], n.ramp(n.smooth(z, -0.011, 0.018), [(0, (1.0, 0.30, 0.05)), (0.35, (1.0, 0.62, 0.22)), (1, (1.0, 0.42, 0.10))]))
    e.inputs[1].default_value = glow
    out = n.add("ShaderNodeOutputMaterial")
    t.links.new(e.outputs[0], out.inputs[0])
    f = ball("Flame", flame, lambda v: Vector((v.x * 0.0052 * (1 - 0.55 * v.z), v.y * 0.0030 * (1 - 0.55 * v.z), v.z * 0.0135 + 0.004)), 24, 24, parent=g)
    f.location.z = low["z"] + 0.006
    f.visible_shadow = False
    data = bpy.data.lights.new("Flame", "POINT")
    data.energy = glow * 0.05
    data.color = color
    data.shadow_soft_size = 0.008
    o = link(bpy.data.objects.new("Flame", data), g)
    o.location = f.location
    o["still"] = 1      # the moving shade does not touch its light
    return g


def saucer(loc, radius=0.062, mat=None):
    """A low dish."""
    g = empty(loc)
    r = radius
    lathe("Saucer", [(0, 0.003), (r * 0.5, 0.003), (r * 0.54, 0.0), (r * 0.58, 0.0005), (r * 0.62, 0.004), (r * 0.85, 0.0095),
                     (r * 0.99, 0.0165), (r, 0.0175), (r * 0.985, 0.0178), (r * 0.84, 0.0118), (r * 0.6, 0.0068), (0, 0.0060)],
          mat or porcelain(radius), turns=144, parent=g, wobble=0.006)
    return g


@once
def white_ware():
    def build(n):
        p = n.coord()
        return dict(color=n.mix(n.noise(p, 20, 3), (0.76, 0.745, 0.69), (0.82, 0.805, 0.755)), rough=0.14, coat=0.8,
                    coat_rough=0.03, sss=0.08, sss_radius=(1, 0.9, 0.8), sss_scale=0.003, normal=n.bump(n.noise(p, 30, 2), 0.0005, 0.3))
    return material("White ware", build)


def teapot(loc, turn=0.0, scale=1.0):
    """A plain round white pot with a bamboo handle over the top."""
    g = empty(loc, (0, 0, turn), scale)
    w = white_ware()
    lathe("Pot", [(0, 0.002), (0.030, 0.002), (0.033, 0.0), (0.036, 0.002), (0.049, 0.014), (0.0585, 0.035), (0.0585, 0.054),
                  (0.050, 0.072), (0.036, 0.083), (0.0325, 0.0865), (0.0315, 0.0865), (0.0305, 0.084), (0, 0.083)], w, 7, 144, parent=g)
    lathe("Lid", [(0.0308, 0.0855), (0.0312, 0.0875), (0.027, 0.0925), (0.014, 0.0965), (0.0065, 0.0985), (0.0058, 0.1015),
                  (0.0085, 0.1055), (0.0080, 0.1095), (0.004, 0.1118), (0, 0.1122)], w, 6, 112, parent=g)
    tube("Spout", [(0.046, 0, 0.032), (0.064, 0, 0.040), (0.076, 0, 0.058), (0.083, 0, 0.078), (0.092, 0, 0.090)],
         lambda t: 0.0155 * (1 - t) ** 1.3 + 0.0066, w, 12, 28, parent=g)
    cane = material("Cane", lambda n: dict(
        color=n.mix(n.noise(n.vmath("MULTIPLY", n.coord(), (300, 300, 60)), 1, 3), (0.42, 0.25, 0.09), (0.60, 0.40, 0.17)),
        rough=0.42, coat=0.2, coat_rough=0.2))
    pts = [(0.041 * math.cos(a), 0, 0.083 + 0.078 * math.sin(a) ** 0.8) for a in [math.pi * i / 14 for i in range(15)]]
    tube("Hoop", pts, 0.0046, cane, 6, 16, parent=g)
    for k in range(1, 14, 2):
        x, _, z = pts[k]
        ring = ball("Knot", cane, lambda v: Vector((v.x * 0.0058, v.y * 0.0058, v.z * 0.0024)), 20, 10, parent=g)
        ring.location = (x, 0, z)
        ring.rotation_euler = (0, -math.atan2(pts[k + 1][2] - pts[k - 1][2], pts[k + 1][0] - pts[k - 1][0]) + math.pi / 2, 0)
    return g


def vase(loc, height=0.20, turn=0.0):
    """A celadon bottle with a dry lotus pod and a reed in it."""
    g = empty(loc, (0, 0, turn))
    h = height
    lathe("Vase", [(0, 0.004), (0.030, 0.004), (0.033, 0.0), (0.036, 0.001), (0.038, 0.008), (0.050, h * 0.16), (0.0575, h * 0.34),
                   (0.050, h * 0.53), (0.030, h * 0.68), (0.0175, h * 0.80), (0.0165, h * 0.91), (0.0225, h * 0.985),
                   (0.0215, h), (0.0185, h * 0.985), (0.0135, h * 0.91), (0.014, h * 0.80), (0, h * 0.70)],
          celadon(h * 0.978), 6, 144, parent=g)
    return g
