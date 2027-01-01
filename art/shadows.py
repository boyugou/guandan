"""Moving shadows for the page: foliage over the yard and the lake, a window with bamboo for the feast.

blender -b -P art/shadows.py -- leaves|window [--scale 1] [--samples 256]
Writes a grey picture of the light that arrives; art/export.py turns it into alpha.
"""
import argparse
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mathutils import Vector

import bpy
import kit
from kit import Frame, direction, material, mesh, sheet, sun, tube, world_color


def leaf_mesh(mat):
    """An elm leaf, one unit long, stalk at the origin, pointing along x."""
    def s(u, v):
        teeth = 1 + 0.05 * math.sin(v * 60)
        w = 0.50 * math.sin(math.pi * v ** 0.72) ** 0.85 * teeth
        x = 2 * u - 1
        return (v, x * w / 2, 0.10 * x * x * w - 0.16 * v * v)
    return sheet("Leaf", mat, 4, 20, s)


def spray(rng, leaf, root, heading, length, mat, size):
    """A twig with leaves on both sides in one plane, as elms carry them."""
    droop = rng.uniform(0.05, 0.35)
    bend = rng.uniform(-0.5, 0.5)
    pts = []
    for i in range(7):
        t = i / 6
        a = heading + bend * t
        pts.append(Vector(root) + Vector((math.cos(a) * length * t, math.sin(a) * length * t, -droop * length * t * t))
                   + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * 0.05 * length * t)
    tube("Twig", pts, lambda t: 0.0045 * (1 - t) + 0.0012, mat, 4, 6)
    count = int(length / (size * 0.42))
    for i in range(count):
        t = (i + 0.7) / count
        k = min(5, int(t * 6))
        p = pts[k].lerp(pts[k + 1], t * 6 - k)
        side = 1 if i % 2 else -1
        a = heading + bend * t + side * rng.uniform(0.7, 1.15) * (1 - 0.55 * t)
        o = kit.copy(leaf, p, (rng.uniform(-0.55, 0.55), rng.uniform(0.0, 0.7), a), size * rng.uniform(0.7, 1.15) * (1 - 0.3 * abs(t - 0.5)))
        o.name = "L"


def leaves(f):
    """Two storeys of an elm: far boughs melt into round spots of sun, near ones keep their edge.
    Everything stands nine times, one picture apart, so the shadow repeats without a seam."""
    az, el = 82, 40
    sun(az, el, math.pi / 0.9 / math.sin(math.radians(el)), (1, 1, 1), 0.60)
    d = direction(az, el)
    dark = material("Dark", color=(0, 0, 0), rough=1, spec=0)
    leaf = leaf_mesh(dark)
    rng = random.Random(SEED)
    before = set(bpy.data.objects)
    for dist, boughs, per, size in STOREYS:
        for b in range(boughs):
            c = d * (dist + rng.uniform(-0.5, 0.5)) + Vector((rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), 0))
            h = rng.uniform(-0.8, 0.6) + (math.pi if rng.random() < 0.3 else 0)
            run = Vector((math.cos(h), math.sin(h), rng.uniform(-0.1, 0.1)))
            # crooked: a straight bough far up draws a band with hard edges
            way = [c + run * t + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * 0.035 for t in (-0.45, -0.3, -0.15, 0, 0.15, 0.3)]
            tube("Bough", way, lambda t: 0.0045 * (1 - 0.8 * t), dark, 8, 8)
            for k in range(per):
                t = rng.uniform(-0.4, 0.3)
                spray(rng, leaf, c + run * t, h + rng.choice((-1, 1)) * rng.uniform(0.35, 1.2), rng.uniform(0.18, 0.40), dark, size)
    for o in [o for o in bpy.data.objects if o not in before]:
        for x in (-1, 0, 1):
            for y in (-1, 0, 1):
                if x or y:
                    n = o.copy()
                    n.location.x += x
                    n.location.y += y
                    kit.link(n)
    leaf.location = (0, 0, -50)


SEED = 7
# distance along the light, boughs, sprays on each, length of a leaf
STOREYS = [(4.6, 11, 5, 0.085), (2.4, 3, 4, 0.075)]


def bamboo(rng, root, height, lean, mat):
    top = Vector(root) + Vector((lean[0], lean[1], height))
    mid = Vector(root).lerp(top, 0.5) + Vector((lean[0] * -0.15, 0, 0))
    tube("Cane", [root, mid, top], 0.011, mat, 12, 10)
    for i in range(14):
        t = rng.uniform(0.15, 1.0)
        p = Vector(root).lerp(top, t)
        a = rng.uniform(0, 2 * math.pi)
        end = p + Vector((math.cos(a), math.sin(a), rng.uniform(-0.1, 0.5))) * rng.uniform(0.18, 0.42)
        tube("Twig", [p, p.lerp(end, 0.5) + Vector((0, 0, 0.03)), end], 0.0022, mat, 5, 6)
        for k in range(rng.randint(4, 8)):
            q = p.lerp(end, rng.uniform(0.45, 1.0))
            b = a + rng.uniform(-1.0, 1.0)
            L, W = rng.uniform(0.10, 0.19), rng.uniform(0.013, 0.022)
            along = Vector((math.cos(b), math.sin(b), rng.uniform(-0.9, 0.0))).normalized()
            side = along.cross(Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), 1))).normalized()

            def s(u, v):
                w = W * math.sin(math.pi * min(1, 0.06 + v ** 0.75 * 0.94))
                return q + along * (v * L) + side * ((u - 0.5) * w) + Vector((0, 0, -0.25 * L * v * v))
            sheet("Leaf", mat, 2, 10, s)


def window(f):
    """Bars of an old lattice window, and bamboo standing outside."""
    el, az = 40, 50
    sun(az, el, math.pi / 0.9 / math.sin(math.radians(el)), (1, 1, 1), 0.60)
    d = direction(az, el)
    dark = material("Dark", color=(0.02, 0.02, 0.02))
    # a pane across the light, 1.5 m away: axes along the picture's x and y after projection
    c = d * 1.5
    ux, uy = Vector((1, 0, 0)), Vector((0.10, 1, 0)).normalized()

    def bar(x0, y0, x1, y1, w):
        a, b = c + ux * x0 + uy * y0, c + ux * x1 + uy * y1
        t = (b - a).normalized()
        s = Vector((0, 0, 1)).cross(t) * w / 2
        mesh("Bar", [a - s, b - s, b + s, a + s], [(0, 1, 2, 3)], dark, smooth=False)
    W, H, thin = 0.40, 0.56, 0.017
    for i in (-2, -1, 0, 1):
        for j in (-2, -1, 0, 1):
            x, y = i * W + 0.10, j * H + 0.12
            bar(x, y, x + W, y, 0.030)
            bar(x, y, x, y + H, 0.030)
            m, n_ = 0.085, 0.085
            bar(x + m, y, x + m, y + H, thin)
            bar(x + W - m, y, x + W - m, y + H, thin)
            bar(x, y + n_, x + W, y + n_, thin)
            bar(x, y + H - n_, x + W, y + H - n_, thin)
            bar(x + W / 2, y, x + W / 2, y + n_, thin)
            bar(x + W / 2, y + H - n_, x + W / 2, y + H, thin)
            bar(x, y + H / 2, x + m, y + H / 2, thin)
            bar(x + W - m, y + H / 2, x + W, y + H / 2, thin)
    rng = random.Random(4)
    for i in range(7):
        x = rng.uniform(-0.9, 0.7)
        y = rng.uniform(-0.55, 0.55)
        o = d * rng.uniform(2.4, 3.3) + Vector((x, y, -0.9))
        bamboo(rng, o, rng.uniform(1.4, 1.9), (rng.uniform(-0.25, 0.25), rng.uniform(-0.2, 0.2)), dark)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("which", choices=("leaves", "window"))
    a.add_argument("--scale", type=float, default=1.0)
    a.add_argument("--samples", type=int, default=256)
    a = a.parse_args(sys.argv[sys.argv.index("--") + 1:])
    kit.reset()
    scene = kit.engine(a.samples)
    scene.cycles.max_bounces = 0
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    world_color((0, 0, 0), 0)
    size = (1024, 1024) if a.which == "leaves" else (1400, 1000)
    f = Frame(size, 1.0)
    f.camera.data.type = "ORTHO"
    f.camera.data.ortho_scale = 1.0
    f.camera.location.z = 0.5
    sheet("Table", material("White", color=(0.9, 0.9, 0.9), rough=1, spec=0), 1, 1,
          lambda u, v: ((u - 0.5) * 3, (v - 0.5) * 3, 0))
    globals()[a.which](f)
    kit.grade(0, "None", transform="Raw")
    kit.render(os.path.join(kit.OUT, a.which + ".png"), *size, a.scale, depth="16")


if __name__ == "__main__":
    main()
