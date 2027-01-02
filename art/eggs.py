"""The players' eggs, photoreal, from Blender Cycles.

  blender -b -P art/eggs.py -- [--only 0,6,gold] [--size 512] [--samples 128] [--out DIR]

Without --out the pictures go to src/assets/eggs as 256 px WebP with alpha.
GD_EGG_ASSETS names the folder with the downloaded HDRI (art/SOURCES-eggs.md);
GD_EGG_WORK a folder for intermediate files.
"""
import math
import os
import random
import subprocess
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.environ.get("GD_EGG_ASSETS", os.path.join(tempfile.gettempdir(), "gd-egg-assets"))
WORK = os.environ.get("GD_EGG_WORK", os.path.join(tempfile.gettempdir(), "gd-egg-work"))
os.makedirs(WORK, exist_ok=True)

# ---------------------------------------------------------------- geometry

WIDTH = 0.75  # short semi-axis of an egg whose long semi-axis is 1
TAPER = 0.13


def radius(z):
    """Profile of a hen's egg, pointed end at z = 1."""
    return WIDTH * np.sqrt(np.clip(1 - z * z, 0, 1)) * (1 - TAPER * z - 0.03 * z * z)


def belt_table():
    z = -np.cos(np.linspace(0, math.pi, 4001))
    r = radius(z)
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(z), np.diff(r)))])
    return z, s / s[-1], s[-1]


BELT_Z, BELT_S, BELT_LENGTH = belt_table()


def egg_mesh(name="egg", n=150):
    """A cube blown up to an egg. UV maps: 'belt' runs round the long axis,
    'front' is an azimuthal map centred on local +X, the side the camera sees."""
    faces, verts, index = [], [], {}
    t = np.tan(np.linspace(-math.pi / 4, math.pi / 4, n + 1))
    frames = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, -1, 0), (0, 0, 1)),
              ((0, 1, 0), (-1, 0, 0), (0, 0, 1)), ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
              ((0, 0, 1), (0, 1, 0), (-1, 0, 0)), ((0, 0, -1), (0, 1, 0), (1, 0, 0))]
    for o, a, b in frames:
        o, a, b = map(np.array, (o, a, b))
        ids = np.zeros((n + 1, n + 1), int)
        for i in range(n + 1):
            for j in range(n + 1):
                p = o + a * t[i] + b * t[j]
                p = p / np.linalg.norm(p)
                k = tuple(np.round(p, 6) + 0.0)
                if k not in index:
                    index[k] = len(verts)
                    verts.append(p)
                ids[i, j] = index[k]
        for i in range(n):
            for j in range(n):
                faces.append((ids[i, j], ids[i + 1, j], ids[i + 1, j + 1], ids[i, j + 1]))
    s = np.array(verts)
    z = s[:, 2]
    rho = np.maximum(np.hypot(s[:, 0], s[:, 1]), 1e-9)
    r = radius(z)
    pos = np.stack([s[:, 0] / rho * r, s[:, 1] / rho * r, z], 1)
    me = bpy.data.meshes.new(name)
    me.from_pydata(pos.tolist(), [], [tuple(int(k) for k in f) for f in faces])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))

    loops = np.zeros(len(me.loops), int)
    me.loops.foreach_get("vertex_index", loops)
    lon = np.arctan2(s[:, 1], s[:, 0])[loops].reshape(-1, 4)
    lon = np.where(lon - lon[:, :1] > math.pi, lon - 2 * math.pi, lon)
    lon = np.where(lon - lon[:, :1] < -math.pi, lon + 2 * math.pi, lon).ravel()
    belt = np.stack([lon / (2 * math.pi) + 0.5, np.interp(z[loops], BELT_Z, BELT_S)], 1)
    ang = np.arccos(np.clip(s[:, 0], -1, 1))
    d = np.maximum(np.hypot(s[:, 1], s[:, 2]), 1e-9)
    front = np.stack([s[:, 1] / d * ang / math.pi * 0.5 + 0.5, s[:, 2] / d * ang / math.pi * 0.5 + 0.5], 1)
    for uvname, uv in (("belt", belt), ("front", front[loops])):
        layer = me.uv_layers.new(name=uvname)
        layer.data.foreach_set("uv", uv.astype(np.float32).ravel())
    me.update()
    return me


# ---------------------------------------------------------------- pictures used as maps

def rasterise(name, svg, width):
    src, dst = os.path.join(WORK, name + ".svg"), os.path.join(WORK, name + ".png")
    with open(src, "w") as f:
        f.write(svg)
    # letters come from the free fonts in .cache/fonts only, never from those of the computer
    fonts = os.path.join(WORK, "fonts.conf")
    with open(fonts, "w") as f:
        f.write(f'<?xml version="1.0"?><fontconfig><dir>{os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../.cache/fonts"))}</dir><cachedir>{WORK}/fontcache</cachedir></fontconfig>')
    subprocess.run(["rsvg-convert", "-w", str(width), "-o", dst, src], check=True, env={**os.environ, "FONTCONFIG_FILE": fonts})
    return dst


def save_grey(name, *channels):
    """Up to three grey maps in one picture, row 0 at the bottom (v = 0)."""
    h, w = channels[0].shape
    px = np.ones((h, w, 4), np.float32)
    for i in range(3):
        px[..., i] = channels[min(i, len(channels) - 1)]
    img = bpy.data.images.new(name, w, h, float_buffer=False, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = os.path.join(WORK, name + ".png")
    img.file_format = "PNG"
    img.save()
    return img.filepath_raw


def belt_points(w, h):
    u = (np.arange(w) + 0.5) / w
    v = (np.arange(h) + 0.5) / h
    z = np.interp(v, BELT_S, BELT_Z)
    lon = (u - 0.5) * 2 * math.pi
    r = radius(z)[:, None]
    return np.stack([np.cos(lon)[None] * r, np.sin(lon)[None] * r, np.repeat(z[:, None], w, 1)], -1)


def soft_noise(p, rng, freq, octaves=3):
    """Cheap smooth noise: a sum of randomly turned sine waves."""
    out = np.zeros(p.shape[:-1])
    amp, total = 1.0, 0.0
    for _ in range(octaves):
        for _ in range(7):
            k = rng.normal(size=3)
            k *= freq / np.linalg.norm(k)
            out += amp * np.sin(p @ k + rng.uniform(0, 6.283))
        total += amp * 2.0
        freq *= 2.1
        amp *= 0.5
    return out / total


def shell_cells(seed, hits, count, gaps, warp=(0.07, 0.012), w=3000, h=1700):
    """Cracked shell: Voronoi cells, small where the egg was knocked.
    Returns the points, the distance to the nearest crack, a random number for
    each flake and one for each crack."""
    rng = np.random.default_rng(seed)
    p = belt_points(w, h)
    q = p.copy()
    for a in range(3):
        q[..., a] += warp[0] * soft_noise(p, rng, 4, 2) + warp[1] * soft_noise(p, rng, 32, 2)
    seeds = []
    for _ in range(40000):
        if len(seeds) >= count:
            break
        c = rng.normal(size=3)
        c /= np.linalg.norm(c)
        r, rho = float(radius(np.array(c[2]))), math.hypot(c[0], c[1])
        c = np.array([c[0] / rho * r, c[1] / rho * r, c[2]])
        near = min(np.linalg.norm(c - np.array(hp)) / hr for hp, hr in hits)
        gap = (gaps[0] + (gaps[1] - gaps[0]) * min(near, 1.3)) * rng.uniform(0.5, 1.15)
        if all(np.linalg.norm(c - s) > gap for s in seeds):
            seeds.append(c)
    d1 = np.full((h, w), 9.0, np.float32)
    d2 = d1.copy()
    one = np.zeros((h, w), np.int64)
    two = one.copy()
    for i, s in enumerate(seeds):
        d = np.sqrt(((q - s) ** 2).sum(-1)).astype(np.float32)
        first, second = d < d1, (d >= d1) & (d < d2)
        two = np.where(first, one, np.where(second, i, two))
        d2 = np.where(first, d1, np.where(second, d, d2))
        one = np.where(first, i, one)
        d1 = np.where(first, d, d1)
    pair = np.minimum(one, two) * 4099 + np.maximum(one, two)
    crack = np.modf(np.abs(np.sin(pair * 12.9898)) * 43758.5453)[0]
    return p, d2 - d1, rng.random(len(seeds))[one], crack, rng


def tea_maps():
    hits = [((0.5, 0.3, 0.3), 0.55), ((0.5, -0.4, -0.3), 0.6), ((0.35, 0.35, -0.65), 0.4), ((-0.6, 0, 0), 0.9)]
    p, edge, cell, crack, rng = shell_cells(11, hits, 260, (0.07, 0.3))
    # a few wide cracks, many hairlines
    wide = 0.003 + 0.024 * crack ** 2.2
    line = np.exp(-(edge / wide) ** 2) * (0.45 + 0.55 * crack)
    _, edge2, _, crack2, _ = shell_cells(12, hits, 700, (0.035, 0.22))
    here = np.clip(0.9 * soft_noise(p, rng, 4, 2) + 0.35, 0, 1)
    fine = np.exp(-(edge2 / 0.0045) ** 2) * (crack2 > 0.35) * here * 0.75
    line = np.maximum(line, fine)
    # tea creeps under the shell from every crack, here far, there hardly
    reach = 0.012 + 0.11 * np.clip(0.35 + 0.9 * soft_noise(p, rng, 6, 3), 0, 1) * (0.3 + crack)
    creep = np.maximum(np.exp(-edge / reach), 0.5 * np.exp(-edge2 / 0.02) * here)
    return save_grey("tea", line, creep, cell)


def crack_maps():
    """One blow on the upper left: shattered there, a few long cracks beyond."""
    hit = np.array((0.36, 0.60, 0.20))
    p, edge, cell, crack, _ = shell_cells(5, [(tuple(hit), 0.75)], 240, (0.05, 0.42), (0.1, 0.014))
    far = np.linalg.norm(p - hit, axis=-1)
    keep = crack > np.clip((far - 0.3) * 1.25, 0, 0.93)
    strength = np.clip(1.25 - far * 0.75, 0.2, 1)
    line = np.exp(-(edge / (0.006 + 0.016 * strength * (0.35 + 0.65 * crack))) ** 2) * keep
    line *= np.clip((0.56 - p[..., 2]) / 0.12, 0, 1)  # not up where the hats sit
    lip = np.roll(line, -6, axis=1)
    sunk = np.clip(cell * 1.6 - 0.7, 0, 1) * np.clip(1 - far / 0.34, 0, 1) ** 0.6 * np.clip((0.56 - p[..., 2]) / 0.12, 0, 1)
    return save_grey("cracks", line, lip, sunk)


def crystals_svg():
    """Pine-needle crystals of a century egg: small ferns of frost."""
    rng = random.Random(8)
    out = []

    def fern(x, y, angle, length, width, level, alpha):
        bend = rng.uniform(-0.25, 0.25)
        pts, a = [(x, y)], angle
        steps = 9
        for _ in range(steps):
            a += bend / steps + rng.uniform(-0.04, 0.04)
            pts.append((pts[-1][0] + math.cos(a) * length / steps, pts[-1][1] + math.sin(a) * length / steps))
        for i in range(steps):
            w = width * (1 - 0.8 * i / steps)
            (x0, y0), (x1, y1) = pts[i], pts[i + 1]
            out.append(f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke-width="{w:.2f}" stroke-opacity="{alpha * (1 - 0.45 * i / steps):.2f}"/>')
        if level:
            for i in range(1, steps):
                for side in (-1, 1):
                    if rng.random() < 0.9:
                        here = math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0])
                        size = length * (0.44 if level > 1 else 0.3) * (1 - i / (steps + 1.5)) * rng.uniform(0.75, 1.15)
                        fern(*pts[i], here + side * rng.uniform(0.65, 0.85), size, width * 0.62, level - 1, alpha * 0.85)

    spots = []
    while len(spots) < 60:
        r, t = 680 * math.sqrt(rng.random()), rng.uniform(0, 6.283)
        x, y = 1000 + r * math.cos(t), 1000 + r * math.sin(t)
        big = rng.choice([1, 0.8, 0.6, 0.45])
        if all(math.hypot(x - a, y - b) > 84 * (big + c) for a, b, c in spots):
            spots.append((x, y, big))
        elif rng.random() < 0.002:
            break
    for x, y, big in spots:
        arms = rng.choice([4, 5, 6])
        first = rng.uniform(0, 6.283)
        for i in range(arms):
            if rng.random() < 0.88:
                fern(x, y, first + i * 6.283 / arms + rng.uniform(-0.25, 0.25), 150 * big * rng.uniform(0.6, 1.2), 5.0 * big, 2, 0.95)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 2000"><rect width="2000" height="2000" fill="#000"/>'
            '<g stroke="#fff" fill="none" stroke-linecap="round">' + "".join(out) + "</g></svg>")


def porcelain_svg(face=False):
    """Blue and white: a lotus on a scrolling vine between bands of waves and lappets.
    Dark is much cobalt. Width is the way round the egg, height the way along it."""
    W, H = 2400, round(2400 * BELT_LENGTH / (2 * math.pi * WIDTH))
    cx, cy = W / 2, H * 0.53
    o = []

    def petal(x, y, a, length, width, tone, edge, sw, tip=0.0):
        """A petal with a wash that gathers towards the tip, and veins."""
        g = f'transform="translate({x:.1f} {y:.1f}) rotate({math.degrees(a):.1f})"'
        L, w = length, width
        shape = f"M0 0C{L*.18:.1f} {-w*.75:.1f} {L*.62:.1f} {-w:.1f} {L*.86:.1f} {-w*.42:.1f}Q{L*.95:.1f} {-w*.16:.1f} {L*(1.06+tip):.1f} 0Q{L*.95:.1f} {w*.16:.1f} {L*.86:.1f} {w*.42:.1f}C{L*.62:.1f} {w:.1f} {L*.18:.1f} {w*.75:.1f} 0 0Z"
        o.append(f'<g {g}><path d="{shape}" fill="#fff"/><path d="{shape}" fill="url(#{tone})" stroke="#000" stroke-opacity="{edge}" stroke-width="{sw}" stroke-linejoin="round"/>')
        for k in (-0.4, 0, 0.4):
            o.append(f'<path d="M{L*.3:.1f} {w*k*.55:.1f}Q{L*.55:.1f} {w*k:.1f} {L*.78:.1f} {w*k*.7:.1f}" fill="none" stroke="#000" stroke-opacity="{edge*.55:.2f}" stroke-width="{sw*.55:.1f}" stroke-linecap="round"/>')
        o.append("</g>")

    def leaf(x, y, a, L, flip=1):
        g = f'transform="translate({x:.1f} {y:.1f}) rotate({math.degrees(a):.1f}) scale(1 {flip})"'
        w = L * 0.3
        shape = f"M0 0C{L*.2:.1f} {-w*1.3:.1f} {L*.55:.1f} {-w*1.1:.1f} {L:.1f} {-w*.1:.1f}C{L*.7:.1f} {w*.5:.1f} {L*.3:.1f} {w*.7:.1f} 0 0Z"
        o.append(f'<path {g} d="{shape}" fill="#000" fill-opacity=".72" stroke="#000" stroke-width="5" stroke-linejoin="round"/>')

    def vine(points, width):
        d = f"M{points[0][0]:.1f} {points[0][1]:.1f}" + "".join(f"L{x:.1f} {y:.1f}" for x, y in points[1:])
        o.append(f'<path d="{d}" fill="none" stroke="#000" stroke-opacity=".88" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>')

    def curl(x, y, a, size, turn):
        """A tendril that rolls up, with a bead at its end."""
        pts, r = [(x, y)], a
        n = 46
        for i in range(n):
            r += turn * (0.03 + 0.2 * (i / n) ** 1.6)
            step = size / n * (1 - 0.55 * i / n) * 1.6
            pts.append((pts[-1][0] + math.cos(r) * step, pts[-1][1] + math.sin(r) * step))
        vine(pts, 9)
        o.append(f'<circle cx="{pts[-1][0]:.1f}" cy="{pts[-1][1]:.1f}" r="12" fill="#000" fill-opacity=".9"/>')

    def flower(x, y, R, petals=11):
        for i in range(petals):
            petal(x, y, (i + 0.5) * 2 * math.pi / petals, R, R * 0.27, "wash1", 0.95, 7, 0.06)
        for i in range(petals - 2):
            petal(x, y, i * 2 * math.pi / (petals - 2) + 0.2, R * 0.68, R * 0.22, "wash2", 1, 6)
        for i in range(6):
            petal(x, y, i * math.pi / 3, R * 0.36, R * 0.16, "wash1", 1, 5)
        o.append(f'<circle cx="{x}" cy="{y}" r="{R*.13:.1f}" fill="#fff" stroke="#000" stroke-width="6"/><circle cx="{x}" cy="{y}" r="{R*.06:.1f}" fill="#000"/>')

    # the vine: one long wave round the egg, a flower in every bow
    period, amp = W / 5, H * 0.135
    if face:  # on a character the vine hangs low in front, under the eyes
        cy, period, amp = H * 0.585, W / 5, H * 0.1
    wave = [(x, cy + amp * math.cos((x - cx) / period * math.pi)) for x in np.linspace(-60, W + 60, 260)]
    for off in (0,):
        vine([(x, y + off) for x, y in wave], 12)
    for k in range(-2, 3):
        fx = cx + k * period
        s = 1 if k % 2 == 0 else -1
        for side in (-1, 1):
            base = (fx + side * period * 0.36, cy + s * amp * math.cos(0.36 * math.pi))
            curl(*base, -s * math.pi / 2 + side * 0.9, 330, side * s)
            curl(*base, s * math.pi / 2 - side * 0.2, 250, -side * s)
            for t, L, a in ((0.5, 104, 1.0), (0.5, 96, -1.0), (0.44, 90, 0.4), (0.38, 100, -1.3), (0.34, 92, 1.5), (0.57, 84, -0.2)):
                px = fx + side * period * t
                py = cy + s * amp * math.cos(t * math.pi)
                leaf(px, py, (0 if side > 0 else math.pi) + a, L, 1 if a > 0 else -1)
        R, fy = 232 if k % 2 == 0 else 176, cy - s * 18
        if face:
            R, fy = (128, cy + 62) if k % 2 == 0 else (212, cy - 92)
        o.append(f'<circle cx="{fx}" cy="{fy}" r="{R * 0.86:.0f}" fill="#fff"/>')
        flower(fx, fy, R)

    def ring(y, w):
        o.append(f'<rect x="-10" y="{y - w / 2:.1f}" width="{W + 20}" height="{w}" fill="#000" fill-opacity=".92"/>')

    # pointed end (v = 1 is the top of the picture)
    y = H * 0.235
    ring(y, 12)
    ring(y - 26, 6)
    n = 16
    for i in range(n):
        petal((i + 0.5) * W / n, y - 40, -math.pi / 2, H * 0.1, W / n * 0.5, "wash2", 1, 9)
    ring(H * 0.09, 16)
    # blunt end: breaking waves, overlapping scales
    y = H * 0.81
    ring(y, 12)
    ring(y + 24, 6)
    n = 20
    for row in range(3):
        for i in range(-1, n + 1):
            x = (i + (row % 2) * 0.5) * W / n
            yy = y + 92 + row * 42
            for r, op in ((62, 0), (62, 1), (44, 0.9), (26, 0.8)):
                if op == 0:
                    o.append(f'<circle cx="{x:.1f}" cy="{yy}" r="{r}" fill="#fff"/>')
                else:
                    o.append(f'<circle cx="{x:.1f}" cy="{yy}" r="{r}" fill="#000" fill-opacity=".09" stroke="#000" stroke-opacity="{op}" stroke-width="8"/>')
    o.append(f'<rect x="-10" y="{y + 218}" width="{W + 20}" height="{H}" fill="#fff"/>')
    ring(y + 222, 16)
    defs = ('<defs><linearGradient id="wash1"><stop offset="0" stop-opacity=".62"/><stop offset=".45" stop-opacity=".16"/><stop offset="1" stop-opacity=".5"/></linearGradient>'
            '<linearGradient id="wash2"><stop offset="0" stop-opacity=".9"/><stop offset=".55" stop-opacity=".5"/><stop offset="1" stop-opacity=".78"/></linearGradient></defs>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">{defs}<rect width="{W}" height="{H}" fill="#fff"/>{"".join(o)}</svg>'


# ---------------------------------------------------------------- materials

def lin(hexcolour):
    c = [int(hexcolour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)


class Mat:
    """Short names for the few shader nodes needed."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()
        self.out = self.t.nodes.new("ShaderNodeOutputMaterial")
        self.pos = self.node("ShaderNodeTexCoord").outputs["Object"]

    def node(self, kind, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def put(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.t.links.new(value, socket)
        elif isinstance(value, str):
            socket.default_value = lin(value)
        else:
            socket.default_value = value

    def noise(self, scale, detail=4, rough=0.55, warp=0.0, vector=None):
        n = self.node("ShaderNodeTexNoise")
        self.put(n.inputs["Vector"], vector or self.pos)
        for k, v in (("Scale", scale), ("Detail", detail), ("Roughness", rough), ("Distortion", warp)):
            n.inputs[k].default_value = v
        return n.outputs["Fac"] if "Fac" in n.outputs else n.outputs[0]

    def voronoi(self, scale, feature="F1", vector=None, out="Distance", jitter=1.0):
        n = self.node("ShaderNodeTexVoronoi", feature=feature)
        self.put(n.inputs["Vector"], vector or self.pos)
        n.inputs["Scale"].default_value = scale
        n.inputs["Randomness"].default_value = jitter
        return n.outputs[out]

    def ramp(self, value, stops, smooth=False):
        n = self.node("ShaderNodeValToRGB")
        n.color_ramp.interpolation = "EASE" if smooth else "LINEAR"
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for el, (p, c) in zip(e, stops):
            el.position = p
            el.color = lin(c) if isinstance(c, str) else (c, c, c, 1)
        self.put(n.inputs[0], value)
        return n.outputs[0]

    def mix(self, fac, a, b, blend="MIX"):
        n = self.node("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        self.put(n.inputs[0], fac)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def math(self, op, a, b=0.0):
        n = self.node("ShaderNodeMath", operation=op)
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        return n.outputs[0]

    def image(self, path, uv, vector=None):
        n = self.node("ShaderNodeTexImage", interpolation="Cubic", extension="EXTEND")
        n.image = bpy.data.images.load(path, check_existing=True)
        n.image.colorspace_settings.name = "Non-Color"
        self.put(n.inputs[0], vector or self.node("ShaderNodeUVMap", uv_map=uv).outputs[0])
        return n.outputs[0]

    def split(self, colour):
        n = self.node("ShaderNodeSeparateColor")
        self.put(n.inputs[0], colour)
        return n.outputs

    def bump(self, height, strength, distance=0.01, normal=None):
        n = self.node("ShaderNodeBump")
        self.put(n.inputs["Height"], height)
        n.inputs["Strength"].default_value = strength
        n.inputs["Distance"].default_value = distance
        if normal:
            self.put(n.inputs["Normal"], normal)
        return n.outputs[0]

    def shell(self, **inputs):
        """Principled surface; names with _ for spaces."""
        n = self.node("ShaderNodeBsdfPrincipled")
        for k, v in inputs.items():
            self.put(n.inputs[k.replace("_", " ")], v)
        self.t.links.new(n.outputs[0], self.out.inputs["Surface"])
        return n

    def pores(self, strength=0.22):
        """The fine pitting of an eggshell over a very slight unevenness."""
        pits = self.ramp(self.voronoi(34), [(0.0, 0.0), (0.32, 1.0)], True)
        broad = self.bump(self.noise(5, 2), 0.12, 0.05)
        return self.bump(pits, strength, 0.006, broad)


SKIN = dict(Subsurface_Weight=0.25, Subsurface_Radius=(0.1, 0.05, 0.03), Subsurface_Scale=0.25)


def tea():
    m = Mat("tea")
    line, creep, cell = m.split(m.image(tea_maps(), "belt"))[:3]
    cloud = m.noise(3.2, 5, 0.6, 0.6)
    # every flake of shell has taken the tea a little differently
    flake = m.ramp(m.math("ADD", m.math("MULTIPLY", cell, 0.55), m.math("MULTIPLY", cloud, 0.5)),
                   [(0.15, "#e6c08c"), (0.5, "#cb9159"), (0.95, "#8d5229")])
    soaked = m.mix(m.math("MULTIPLY", creep, 0.85), flake, "#54260c")
    colour = m.mix(line, soaked, "#1f0b03")
    height = m.math("SUBTRACT", m.math("MULTIPLY", cell, 0.25), line)
    fine = m.pores(0.16)
    m.shell(Base_Color=colour, Roughness=m.ramp(cloud, [(0.2, 0.3), (0.8, 0.46)]), Normal=m.bump(height, 0.5, 0.022, fine),
            Coat_Weight=0.35, Coat_Roughness=0.2, Specular_IOR_Level=0.5)
    return m.m


def plain(name, light, dark, rough=0.5, patch=0.5, specks=None, pits=0.22):
    m = Mat(name)
    colour = m.ramp(m.noise(1.7, 5, 0.6, 0.5), [(0.5 - patch / 2, dark), (0.5 + patch / 2, light)], True)
    if specks:
        dots = m.ramp(m.voronoi(15), [(0.05, 1.0), (0.17, 0.0)], True)
        some = m.ramp(m.noise(4.2, 2), [(0.48, 0.0), (0.62, 1.0)], True)
        colour = m.mix(m.math("MULTIPLY", m.math("MULTIPLY", dots, some), 0.55), colour, specks)
    m.shell(Base_Color=colour, Roughness=rough, Normal=m.pores(pits), **SKIN)
    return m.m


def duck():
    return plain("duck", "#c2d8d0", "#9dbcb4", 0.36, 0.6, pits=0.1)


def white():
    return plain("white", "#efe9de", "#e3dace", 0.46, 0.6)


def brown():
    return plain("brown", "#d79a68", "#bd7743", 0.45, 0.7, "#7d4320")


def quail():
    m = Mat("quail")
    shift = m.node("ShaderNodeVectorMath", operation="ADD")
    m.put(shift.inputs[0], m.pos)
    shift.inputs[1].default_value = (3.7, 1.9, 5.2)
    m.pos = shift.outputs[0]
    ground = m.ramp(m.noise(2.2, 4), [(0.3, "#d8c69f"), (0.7, "#efe3c6")], True)
    wash = m.ramp(m.noise(3.1, 5, 0.55, 1.2), [(0.54, 0.0), (0.62, 1.0)], True)
    blot = m.ramp(m.noise(4.3, 5, 0.52, 0.25), [(0.615, 0.0), (0.632, 1.0)])
    small = m.ramp(m.noise(11, 3, 0.5, 0.2), [(0.6, 0.0), (0.62, 1.0)])
    dots = m.ramp(m.noise(27, 2, 0.5), [(0.66, 0.0), (0.69, 1.0)])
    c = m.mix(m.math("MULTIPLY", wash, 0.35), ground, "#a98658")
    ink = m.ramp(m.noise(7, 3), [(0.35, "#2a160b"), (0.7, "#5a3418")])
    spots = m.math("MAXIMUM", m.math("MAXIMUM", blot, small), dots)
    c = m.mix(spots, c, ink)
    m.shell(Base_Color=c, Roughness=0.42, Normal=m.pores(0.15), **SKIN)
    return m.m


def red():
    m = Mat("red")
    c = m.ramp(m.noise(2.4, 6, 0.62, 0.9), [(0.3, "#870c12"), (0.52, "#ac1518"), (0.75, "#c2301f")], True)
    # the dye gathers in the pores and has run off in a few places
    pits = m.ramp(m.voronoi(21), [(0.04, 1.0), (0.2, 0.0)], True)
    c = m.mix(m.math("MULTIPLY", pits, 0.5), c, "#6d060c")
    thin = m.ramp(m.noise(5.5, 7, 0.7, 1.5), [(0.64, 0.0), (0.76, 1.0)], True)
    c = m.mix(m.math("MULTIPLY", thin, 0.4), c, "#ea7a62")
    m.shell(Base_Color=c, Roughness=0.5, Normal=m.pores(0.22))
    return m.m


def century():
    m = Mat("century")
    frost = m.image(rasterise("crystals", crystals_svg(), 3000), "front")
    jelly = m.node("ShaderNodeBsdfPrincipled")
    for k, v in dict(Base_Color=(1, 0.93, 0.8, 1), Roughness=0.05, IOR=1.38, Transmission_Weight=1.0).items():
        m.put(jelly.inputs[k.replace("_", " ")], v)
    ice = m.node("ShaderNodeBsdfPrincipled")
    for k, v in dict(Base_Color="#e8c98a", Roughness=0.35, Coat_Weight=1.0, Coat_Roughness=0.05).items():
        m.put(ice.inputs[k.replace("_", " ")], v)
    mixer = m.node("ShaderNodeMixShader")
    m.put(mixer.inputs[0], m.math("MULTIPLY", frost, 0.5))
    m.put(mixer.inputs[1], jelly.outputs[0])
    m.put(mixer.inputs[2], ice.outputs[0])
    m.put(m.out.inputs["Surface"], mixer.outputs[0])
    dark, glow, both = (m.node(k) for k in ("ShaderNodeVolumeAbsorption", "ShaderNodeVolumeScatter", "ShaderNodeAddShader"))
    m.put(dark.inputs["Color"], (0.72, 0.24, 0.03, 1))
    dark.inputs["Density"].default_value = 2.4
    m.put(glow.inputs["Color"], (1.0, 0.5, 0.12, 1))
    glow.inputs["Density"].default_value = 0.6
    glow.inputs["Anisotropy"].default_value = 0.6
    m.put(both.inputs[0], dark.outputs[0])
    m.put(both.inputs[1], glow.outputs[0])
    m.put(m.out.inputs["Volume"], both.outputs[0])
    return m.m


def yolk():
    m = Mat("yolk")
    m.shell(Base_Color=m.ramp(m.noise(4, 4), [(0.3, "#1b2420"), (0.7, "#3b463a")]), Roughness=0.6)
    return m.m


def porcelain(face=False):
    m = Mat("porcelain")
    # the brush: edges tremble, and the cobalt pools and thins
    uv = m.node("ShaderNodeUVMap", uv_map="belt").outputs[0]
    n = m.node("ShaderNodeTexNoise")
    m.put(n.inputs["Vector"], m.pos)
    n.inputs["Scale"].default_value = 13
    shake = m.node("ShaderNodeVectorMath", operation="MULTIPLY_ADD")
    m.put(shake.inputs[0], n.outputs["Color"])
    shake.inputs[1].default_value = (0.006, 0.006, 0)
    sub = m.node("ShaderNodeVectorMath", operation="SUBTRACT")
    m.put(sub.inputs[0], uv)
    sub.inputs[1].default_value = (0.003, 0.003, 0)
    m.put(shake.inputs[2], sub.outputs[0])
    paper = m.image(rasterise("porcelain", porcelain_svg(face), 3600), None, shake.outputs[0])
    ink = m.math("SUBTRACT", 1.0, paper)
    pool = m.ramp(m.noise(6, 5, 0.6), [(0.25, 0.62), (0.7, 1.0)], True)
    ink = m.math("MULTIPLY", ink, pool)
    c = m.ramp(ink, [(0.0, "#f4f5f2"), (0.3, "#8ea9d6"), (0.62, "#2c50a8"), (1.0, "#0d1f63")])
    m.shell(Base_Color=c, Roughness=0.3, Coat_Weight=1.0, Coat_Roughness=0.03, Coat_IOR=1.5,
            Normal=m.bump(m.noise(4, 2), 0.06, 0.05), Subsurface_Weight=0.1, Subsurface_Radius=(0.05, 0.05, 0.06), Subsurface_Scale=0.1)
    return m.m


def gold():
    m = Mat("gold")
    wear = m.noise(3.5, 6, 0.65, 0.4)
    m.shell(Base_Color=(1.0, 0.7, 0.3, 1), Metallic=1.0,
            Roughness=m.ramp(wear, [(0.3, 0.2), (0.72, 0.32)], True),
            Normal=m.bump(m.ramp(m.voronoi(5.5, "SMOOTH_F1"), [(0.0, 0.0), (0.6, 1.0)], True), 0.1, 0.05))
    return m.m


def cracked():
    """Only the cracks: a dark gap, and the lit lip of shell beside it."""
    m = Mat("cracked")
    gap, lip, sunk = m.split(m.image(crack_maps(), "belt"))[:3]
    dark, light, clear = (m.node(k) for k in ("ShaderNodeEmission", "ShaderNodeEmission", "ShaderNodeBsdfTransparent"))
    m.put(dark.inputs[0], "#1a0d07")
    m.put(light.inputs[0], "#fff6e4")
    back = m.node("ShaderNodeNewGeometry").outputs["Backfacing"]
    front = m.math("SUBTRACT", 1.0, back)
    lower = m.node("ShaderNodeMixShader")
    m.put(lower.inputs[0], m.math("MULTIPLY", m.math("MULTIPLY", lip, 0.55), front))
    m.put(lower.inputs[1], clear.outputs[0])
    m.put(lower.inputs[2], light.outputs[0])
    upper = m.node("ShaderNodeMixShader")
    m.put(upper.inputs[0], m.math("MULTIPLY", m.math("MAXIMUM", m.math("MULTIPLY", gap, 0.92), m.math("MULTIPLY", sunk, 0.3)), front))
    m.put(upper.inputs[1], lower.outputs[0])
    m.put(upper.inputs[2], dark.outputs[0])
    m.put(m.out.inputs["Surface"], upper.outputs[0])
    return m.m


EGGS = {"0": tea, "1": duck, "2": quail, "3": red, "4": white, "5": brown, "6": century, "7": porcelain,
        "cracked": cracked, "gold": gold}

# ---------------------------------------------------------------- scene

def use_gpu(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    scene.cycles.device = "GPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4


def world(scene, name, strength, turn):
    w = bpy.data.worlds.new(name)
    w.use_nodes = True
    t = w.node_tree
    bg = t.nodes["Background"]
    env = t.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(os.path.join(ASSETS, name + ".hdr"))
    mp = t.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, 0, math.radians(turn))
    tc = t.nodes.new("ShaderNodeTexCoord")
    t.links.new(tc.outputs["Generated"], mp.inputs[0])
    t.links.new(mp.outputs[0], env.inputs[0])
    t.links.new(env.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = strength
    scene.world = w


def lamp(kind, name, energy, colour, **props):
    data = bpy.data.lights.new(name, kind)
    data.energy, data.color = energy, colour
    for k, v in props.items():
        setattr(data, k, v)
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    return ob


def aim(ob, at=(0, 0, 0)):
    ob.rotation_euler = (Vector(at) - ob.location).to_track_quat("-Z", "Y").to_euler()


TILT = 24  # degrees of the camera off the vertical
TURN = 52  # the long axis against the picture's horizontal


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    use_gpu(scene)
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 16
    scene.cycles.transmission_bounces = 12
    scene.cycles.volume_bounces = 4
    scene.cycles.blur_glossy = 0.3

    # pointed end to the upper right; lying, so it dips where the egg is thin
    axis = Vector((math.cos(math.radians(TURN)), math.sin(math.radians(TURN)), -0.1)).normalized()
    view = Vector((0, -math.sin(math.radians(TILT)), math.cos(math.radians(TILT))))
    x = (view - axis * view.dot(axis)).normalized()
    y = axis.cross(x)
    turn = Matrix((x, y, axis)).transposed()
    egg = bpy.data.objects.new("egg", egg_mesh())
    scene.collection.objects.link(egg)
    egg.matrix_world = turn.to_4x4()
    pts = np.array([v.co for v in egg.data.vertices]) @ np.array(turn).T
    low = pts[:, 2].min()

    inner = bpy.data.objects.new("yolk", egg_mesh("yolk", 40))
    scene.collection.objects.link(inner)
    inner.matrix_world = Matrix.Translation(turn @ Vector((-0.1, 0, -0.14))) @ turn.to_4x4() @ Matrix.Diagonal((0.62, 0.62, 0.5, 1))
    inner.data.materials.append(yolk())
    inner.hide_render = True

    # the table gives back warm light, but is not in the picture
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, low))
    table = bpy.context.object
    m = Mat("table")
    m.shell(Base_Color=(0.33, 0.2, 0.115, 1), Roughness=0.6)
    table.data.materials.append(m.m)
    table.visible_camera = False

    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = "ORTHO"
    up = Vector((0, math.cos(math.radians(TILT)), math.sin(math.radians(TILT))))
    px, py = pts[:, 0], pts @ np.array(up)
    centre = Vector(((px.max() + px.min()) / 2, 0, 0)) + up * float((py.max() + py.min()) / 2)
    cam.location = centre + view * 12
    cam.rotation_euler = (math.radians(TILT), 0, 0)
    cam.data.ortho_scale = float(max(np.ptp(px), np.ptp(py))) * 256 / 244

    world(scene, "symmetrical_garden_02", 0.5, 120)
    sun = lamp("SUN", "sun", 2.5, (1.0, 0.93, 0.82), angle=math.radians(14))
    sun.location = (-5, 4.2, 7)
    aim(sun)
    return scene, egg, inner


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = dict(zip(args[::2], args[1::2]))
    names = opt.get("--only", ",".join(EGGS)).split(",")
    size, samples = int(opt.get("--size", 1024)), int(opt.get("--samples", 512))
    out = opt.get("--out")
    target = out or os.path.join(ROOT, "src", "assets", "eggs")
    os.makedirs(target, exist_ok=True)
    scene, egg, inner = build()
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.cycles.samples = samples
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    for name in names:
        egg.data.materials.clear()
        egg.data.materials.append(EGGS[name]())
        inner.hide_render = name != "6"
        # metal is nothing but its surroundings: a room with soft windows
        if name == "gold":
            world(scene, "studio_small_09", 1.3, 200)
        bpy.data.objects["Plane"].visible_glossy = name != "gold"
        png = os.path.join(out or WORK, f"{name}.png")
        scene.render.filepath = png
        bpy.ops.render.render(write_still=True)
        if not out:
            small = os.path.join(WORK, f"{name}-256.png")
            subprocess.run(["magick", png, "-filter", "Lanczos", "-resize", "256x256", "-unsharp", "0x0.6+0.5+0", "-depth", "8", small], check=True)
            subprocess.run(["cwebp", "-quiet", "-q", "86", "-alpha_q", "95", "-m", "6", "-sharp_yuv", small, "-o", os.path.join(target, f"{name}.webp")], check=True)


if __name__ == "__main__":
    main()
