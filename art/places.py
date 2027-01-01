"""The four tables, seen from straight above.

blender -b -P art/places.py -- yard wide [--scale 0.35] [--samples 48]
Writes <id>-<shape>.png into $GUANDAN_RENDERS; art/export.py makes the webp.
"""
import argparse
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import kit
import things as T
from kit import Frame, Nodes, area, grade, material, sheet, sun, texture_path, world_color, world_hdri

SHAPES = {"wide": ((2600, 1200), 0.90), "full": ((2400, 1700), 0.84)}


def table(f, mat, height=None):
    """The top of the table: a plane a good deal larger than the picture."""
    w, h = f.w * 1.5, f.h * 1.8
    n = 2 if height is None else 300
    z = height or (lambda x, y: 0.0)

    def s(u, v):
        x, y = (u - 0.5) * w, (v - 0.5) * h
        return x, y, z(x, y)
    return sheet("Table", mat, n, n, s)


def photo(name, res, size, loc=(0, 0), turn=0.0, tone=None, bump=0.0015, rough=(0.0, 1.0), normal=0.8, extra=None):
    """A photographed surface. `size` is the width of one tile in metres, `tone(n, color)` grades it."""
    def build(n):
        p = n.mapping(n.coord(), loc=(loc[0], loc[1], 0), rot=(0, 0, math.radians(turn)), scale=1 / size)
        color = n.image(texture_path(name, "diff", res), p).outputs[0]
        r = n.image(texture_path(name, "rough", res), p, True).outputs[0]
        h = n.image(texture_path(name, "disp", res), p, True).outputs[0]
        nm = n.add("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal
        n.put(nm.inputs["Color"], n.image(texture_path(name, "nor", res), p, True).outputs[0])
        out = dict(color=tone(n, color) if tone else color,
                   rough=n.smooth(r, 0, 1, *rough), normal=n.bump(h, bump, 0.6, nm.outputs[0]))
        if extra:
            out.update(extra(n, out) or {})
        return out
    return material(name, build)


def old_wood(loc=(0.47, 0.50), turn=0.0, size=1.45):
    """Planks that have been outside for years: dry, a little silvered, darker in the grain."""
    def tone(n, c):
        p = n.coord()
        c = n.hsv(c, sat=0.98, val=0.66)
        # evens out the difference from board to board so that cards read well
        c = n.mix(0.22, c, (0.150, 0.080, 0.036))
        silver = n.smooth(n.noise(n.vmath("MULTIPLY", p, (1.0, 2.4, 1)), 3.2, 5, 0.55), 0.35, 0.75, 0, 0.26)
        c = n.mix(silver, c, (0.155, 0.118, 0.085))
        fibre = n.noise(n.vmath("MULTIPLY", p, (9, 420, 1)), 1, 4, 0.6)
        c = n.mix(n.smooth(fibre, 0.46, 0.70, 0, 0.34), c, (0.062, 0.034, 0.019))
        c = n.mix(n.smooth(fibre, 0.46, 0.26, 0, 0.22), c, (0.25, 0.165, 0.10))
        ring = n.noise(p, 2.1, 3)
        return n.mix(n.smooth(ring, 0.35, 0.7, 0.0, 0.25), c, (0.075, 0.042, 0.024))
    return photo("wood_planks", "8k", size, loc, turn, tone, bump=0.004, rough=(0.30, 0.95), normal=1.0)


# ---------------------------------------------------------------- yard

def yard(f, shape):
    world_hdri("shady_patch", "4k", 0.50, turn=40, tint=(0.95, 1.0, 1.08), saturation=0.7)
    sun(54, 40, 6.2, (1.0, 0.80, 0.56), 0.6)
    table(f, old_wood())
    rng = random.Random(11)
    if shape == "wide":
        T.mug(f.at(0.034, 0.53), math.radians(-38))
        T.egg_bowl(f.at(0.706, 0.030), math.radians(20), 0.068)
        T.leaf(f.at(0.285, 0.035), 158, "LeafSet008", (1, 1), 0.078, 0.6, 0.5, 1)
        T.leaf(f.at(0.035, 0.955), 38, "LeafSet007", (2, 0), 0.070, 0.5, 0.45, 4, 0.8)
        spots = [f.at(0.958 + rng.gauss(0, 0.017), 0.885 + rng.gauss(0, 0.050)) for _ in range(24)]
        spots += [f.at(0.925, 0.79), f.at(0.975, 0.69), f.at(0.912, 0.955)]
        T.scatter_seeds(rng, spots)
    else:
        T.mug(f.at(0.040, 0.52), math.radians(-38))
        T.egg_bowl(f.at(0.705, 0.030), math.radians(20), 0.068)
        T.leaf(f.at(0.285, 0.030), 158, "LeafSet008", (1, 1), 0.078, 0.6, 0.5, 1)
        T.leaf(f.at(0.040, 0.945), 52, "LeafSet007", (2, 0), 0.072, 0.5, 0.45, 4, 0.8)
        spots = [f.at(0.958 + rng.gauss(0, 0.018), 0.925 + rng.gauss(0, 0.034)) for _ in range(26)]
        spots += [f.at(0.925, 0.845), f.at(0.975, 0.80), f.at(0.905, 0.965)]
        T.scatter_seeds(rng, spots)
    grade(0.0, "AgX - Medium High Contrast")


PLACES = {"yard": yard}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("place", choices=PLACES)
    a.add_argument("shape", choices=SHAPES)
    a.add_argument("--scale", type=float, default=1.0)
    a.add_argument("--samples", type=int, default=400)
    a.add_argument("--crop", help="u0,v0,u1,v1: only this part of the picture")
    a = a.parse_args(sys.argv[sys.argv.index("--") + 1:])
    scene = kit.reset()
    kit.engine(a.samples)
    pixels, width = SHAPES[a.shape]
    f = Frame(pixels, width)
    PLACES[a.place](f, a.shape)
    name = "%s-%s" % (a.place, a.shape)
    if a.crop:
        u0, v0, u1, v1 = map(float, a.crop.split(","))
        r = scene.render
        r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = u0, u1, 1 - v1, 1 - v0
        name += "-crop"
    kit.render(os.path.join(kit.OUT, name + ".png"), *pixels, scale=a.scale)


if __name__ == "__main__":
    main()
