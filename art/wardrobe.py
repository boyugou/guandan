"""Everything an egg can be and wear. Writes src/assets/parts (models and their cloth) and src/assets/looks (flat pictures).

  blender -b -P art/wardrobe.py -- sheet h9,h10,b9 [--out file.png] [--on s5]   # a look at some of it
  blender -b -P art/wardrobe.py -- sheet s5h9b9+s2h1b3g1                        # whole eggs
  blender -b -P art/wardrobe.py -- models [ids]
  blender -b -P art/wardrobe.py -- pictures [ids]

A part is a letter for its place and a number, as in src/looks.ts: s shell, h on the head, b what it stands in, g glasses,
f face, n neck, e behind the ear. Numbers that were once given stay: they are kept in games and sent to others.
All shells have one profile, and every part is made to sit on it: hats end above z = 4.05 in front, what is round the neck lies
between 1.1 and 2.2, what the egg stands in ends at 1.05.
"""
import base64
import json
import math
import os
import random
import subprocess
import sys

sys.dont_write_bytecode = True
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.modules["wardrobe"] = sys.modules[__name__]  # the collections take their tools from here
import characters as C
import eggs as E
from characters import EYE, MATERIALS, S, TAU, ball, blend, grid, hexrgb, lathe, on_egg, egg_r, periodic, strands, tiled, tube, normal_from

lin = lambda c: np.array(E.lin(c)[:3])


# ---------------------------------------------------------------- places on the egg

def frame(p, n, roll=0.0):
    """x to the viewer's right, y out of the shell, z up along it."""
    n = Vector(n).normalized()
    up = (Vector((0, 0, 1)) - n * n.z).normalized() if abs(n.z) < 0.999 else Vector((0, 1, 0))
    m = Matrix((up.cross(n) * -1, n, up)).transposed().to_4x4()
    if m.determinant() < 0:
        m = Matrix((up.cross(n), n, up)).transposed().to_4x4()
    m.translation = Vector(p)
    return m @ Matrix.Rotation(roll, 4, "Y")


def spot(lon, z, off=0.0, roll=0.0):
    p, n = on_egg(lon, z, off)
    return frame(p, n, roll)


def circle(n):
    return np.arange(n) / n * TAU


def round_(r, z, n):
    a = circle(n)
    return np.stack([np.sin(a) * r, -np.cos(a) * r, np.broadcast_to(z, n)], -1)


def cap(rim, off, mat, uv, tint="#ffffff", n=72, rows=18, puff=0.0, top=math.pi - 0.03, **kw):
    """A close cap from a rim, a function of the longitude, over the top of the egg."""
    lon = (circle(n) + math.pi) % TAU - math.pi
    a0 = np.arccos(np.clip(1 - rim(lon) / S, -1, 1))
    t = np.linspace(0, 1, rows)
    z = S * (1 - np.cos(a0[None] + (top - a0[None]) * t[:, None]))
    q = off(lon[None], z, t[:, None]) if callable(off) else off + puff * np.sin(np.clip(t * 1.1, 0, 1) * math.pi)[:, None]
    p, _ = on_egg(lon[None], z, np.broadcast_to(q, z.shape))
    return grid(p, mat, uv, tint, cap1=True, **kw), p


def petal(L, W, cup, curl, inner, outer, mat="petal", nu=7, nv=7, notch=0.0, vein=0.0):
    """Grows along +z from the origin and opens towards +y."""
    rows, tints = [], []
    for t in np.linspace(0, 1, nv):
        u = np.linspace(-1, 1, nu)
        w = W * (0.3 + 0.7 * math.sin(min(1, t * 1.25) * math.pi / 2)) * max(0.05, 1 - max(0, (t - 0.62) / 0.38) ** 2.4) ** 0.5
        z = L * t - notch * L * np.exp(-(u / 0.3) ** 2) * t ** 6
        y = curl * t * t - cup * (1 - u * u) * math.sin(math.pi * min(1, t * 0.9 + 0.1))
        rows.append(np.stack([u * w, np.broadcast_to(y, nu), z], -1))
        k = np.clip(t + vein * np.cos(u * 9) * t, 0, 1)
        tints.append(lin(inner) + (lin(outer) - lin(inner)) * np.broadcast_to(k, nu)[:, None])
    g = grid(rows, mat, closed=False)
    g.tint = np.concatenate(tints)
    return g


def peony(R, inner, outer, seed=0, rings=((0.25, 5, 0.62), (0.6, 7, 0.82), (1.0, 8, 1.0))):
    """A full flower that looks towards +y."""
    rng, out = np.random.default_rng(seed), []
    for k, (open_, count, size) in enumerate(rings):
        for i in range(count):
            a = (i + 0.5 * (k % 2)) * TAU / count + rng.uniform(-0.12, 0.12)
            p = petal(R * size * rng.uniform(0.92, 1.05), R * 0.47 * size, R * 0.13, R * 0.16 * (1 - open_), inner, outer, notch=0.12, vein=0.08)
            # lies back more, the further out
            out.append(p.move(Matrix.Rotation(a, 4, "Y") @ Matrix.Translation((0, R * 0.16 * (1 - open_), R * 0.08)) @ Matrix.Rotation(math.radians(74 - 82 * open_), 4, "X").inverted()))
    for i in range(9):
        a, q = i * 2.4, R * 0.05 * math.sqrt(i)
        out.append(ball((math.cos(a) * q, R * 0.3, math.sin(a) * q), R * 0.05, "petal", "#f2b92e", 6))
    return out


def leaf(L, W, tint="#3f7a2c", light="#a9c564", bend=0.3, nv=9):
    rows, tints = [], []
    for t in np.linspace(0, 1, nv):
        u = np.linspace(-1, 1, 7)
        w = W * math.sin(math.pi * min(1, t ** 0.8)) ** 0.9 + 0.006
        rows.append(np.stack([u * w, bend * L * t * t + 0.25 * np.abs(u) * w, np.full(7, L * t)], -1))
        vein = np.exp(-(u / 0.16) ** 2) + 0.3 * (np.sin(t * 30 - np.abs(u) * 5) > 0.6)
        tints.append(lin(tint) + (lin(light) - lin(tint)) * np.clip(vein * 0.7, 0, 1)[:, None])
    g = grid(rows, "leaf", closed=False)
    g.tint = np.concatenate(tints)
    return g


def fur(points, normals, length, width, tint, rng, lean=(0, 0, 0), jitter=0.25, mat="hair", wild=0.3):
    """Short hair on a surface. Each hair turns its broad side outwards and is lit as the surface is."""
    n = len(points)
    d = normals * 0.8 + rng.normal(size=(n, 3)) * wild + np.array(lean)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    tips = points + d * length * rng.uniform(0.6, 1.15, (n, 1))
    # across the hair, so that it is seen from outside
    out = normals + rng.normal(size=(n, 3)) * 0.5
    flat = out - d * (out * d).sum(1, keepdims=True)
    side = np.cross(d, flat)
    side *= width / 2 / np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    v = np.stack([points - side, points + side, tips], 1).reshape(-1, 3)
    face = np.cross(2 * side, tips - points)
    f = [[3 * i, 3 * i + 1, 3 * i + 2] if face[i] @ flat[i] > 0 else [3 * i + 1, 3 * i, 3 * i + 2] for i in range(n)]
    p = C.Piece(v, f, [(0.2, 0.2), (0.24, 0.2), (0.22, 0.5)] * n, mat, tint)
    p.tint *= np.repeat(rng.uniform(1 - jitter, 1 + jitter * 0.6, (n, 1)), 3, 0)
    p.n = np.repeat(normals * 0.9 + d * 0.25, 3, 0)
    p.ao = np.tile([0.62, 0.62, 1.0], n)
    return p


def locks(points, normals, flow, length, r, tint, rng, lift=0.5, curl=0.35, jitter=0.1, wild=0.25, root=0.62, mat="hair"):
    """Wool in locks: each thick at its root, lying the way of `flow`, and turned up a little at its end. Read from afar as one
    soft mass, where single hairs glitter like tinsel. The light falls on them mostly as on the thing that they cover."""
    pts, nn = np.asarray(points, float), np.asarray(normals, float)
    n = len(pts)
    flow = np.broadcast_to(np.asarray(flow, float), pts.shape) + rng.normal(size=(n, 3)) * wild
    flow = flow - nn * (flow * nn).sum(1, keepdims=True)
    flow /= np.maximum(np.linalg.norm(flow, axis=1, keepdims=True), 1e-9)
    side = np.cross(nn, flow)
    size = rng.uniform(0.72, 1.2, (n, 1))
    L, R0 = length * size, np.broadcast_to(np.asarray(r, float).reshape(-1, 1), (n, 1)) * size
    bend = rng.normal(size=(n, 1)) * curl
    k = np.array([0.0, 0.3, 0.68])
    thick = np.array([0.85, 1.0, 0.66])
    spine = lambda t: pts + flow * L * t + nn * L * lift * np.sin(min(1, t) * math.pi * 0.62) * 0.75 + side * L * bend * t * t
    a = np.arange(3) / 3 * TAU + math.pi / 2
    v, nrm = [], []
    for t, w in zip(k, thick):
        c = spine(t)
        for q in a:
            o = side * math.cos(q) + nn * math.sin(q) * 0.72
            v.append(c + o * R0 * w)
            nrm.append(nn * 0.85 + o * 0.6)
    v.append(spine(1.0))
    nrm.append(nn * 0.8 + flow * 0.5)
    v, nrm = np.stack(v, 1).reshape(-1, 3), np.stack(nrm, 1).reshape(-1, 3)
    f, uv = [], []
    for i in range(n):
        o = i * 10
        for j in range(2):
            for q in range(3):
                e = (q + 1) % 3
                f.append([o + j * 3 + q, o + j * 3 + e, o + j * 3 + 3 + e, o + j * 3 + 3 + q])
        for q in range(3):
            f.append([o + 6 + q, o + 6 + (q + 1) % 3, o + 9])
    # the right way out
    x, y, z = v[f[0][0]], v[f[0][1]], v[f[0][2]]
    if np.cross(y - x, z - x) @ (x - spine(0.0)[0]) < 0:
        f = [q[::-1] for q in f]
    p = C.Piece(v, f, [(0.2, 0.2)] * sum(len(q) for q in f), mat, tint)
    shade = np.concatenate([np.full(3, root), np.full(3, 0.5 + root / 2), np.full(3, 1.0), [1.12]])
    p.tint *= np.repeat(rng.uniform(1 - jitter, 1 + jitter * 0.5, (n, 1)), 10, 0) * np.tile(shade, n)[:, None]
    p.n, p.ao = nrm, np.ones(len(v))
    return p


def roll(path, normals, r, tint, rng, count, length, lock=0.075, flow=None, closed=False, squash=0.8, lift=0.5, **kw):
    """A roll of wool along a path. The locks lie away from its middle line on both sides, or the way of `flow`."""
    pts, nn = np.asarray(path, float), np.asarray(normals, float)
    rad = np.broadcast_to(np.asarray(r, float), len(pts))
    out = [tube(pts, rad, "felt", 7, (8, 0.6), lin(tint) * 0.8, up=nn, flat=squash, closed=closed)]
    m = len(pts) if closed else len(pts) - 1
    k = (np.arange(count) + rng.uniform(0, 1, count)) / count * m
    i = np.minimum(k.astype(int), m - 1)
    f, j = (k - i)[:, None], (i + 1) % len(pts)
    c, u = pts[i] * (1 - f) + pts[j] * f, nn[i] * (1 - f) + nn[j] * f
    along = pts[j] - pts[i]
    along /= np.maximum(np.linalg.norm(along, axis=1, keepdims=True), 1e-9)
    across = np.cross(along, u)
    a = rng.uniform(-1.35, 1.35, count)[:, None]
    o = across * np.sin(a) + u * np.cos(a)
    q = (rad[i] * (1 - f[:, 0]) + rad[j] * f[:, 0])[:, None]
    way = across * np.sign(a) * 0.9 + along * 0.35 if flow is None else np.broadcast_to(np.asarray(flow, float), c.shape) + across * np.sin(a) * 0.5
    out.append(locks(c + (across * np.sin(a) + u * np.cos(a) * squash) * q * 0.8, o, way, length, np.minimum(lock, q[:, 0] * 0.9), tint, rng, lift=lift, **kw))
    return out


def on_ball(n, rng):
    d = rng.normal(size=(n, 3))
    return d / np.linalg.norm(d, axis=1, keepdims=True)


def pompom(c, r, tint, seed=1, count=64):
    rng = np.random.default_rng(seed)
    d = on_ball(count, rng)
    return [ball(tuple(c), r * 0.8, "felt", tint, 12), locks(np.array(c) + d * r * 0.62, d, rng.normal(size=(count, 3)), r * 0.4, r * 0.27, tint, rng, lift=1.3, jitter=0.15, root=0.7)]


def tassel(at, L, tint, seed=0, count=34):
    """Hangs down from a point."""
    rng, at = np.random.default_rng(seed), np.array(at, float)
    out = [tube([at, at - [0, 0, 0.08], at - [0, 0, 0.2]], [0.05, 0.11, 0.1], "yarn", 8, (1, 2), tint)]
    for _ in range(count):
        b, q = rng.uniform(0, TAU), rng.uniform(0.02, 0.09)
        o = np.array([math.cos(b) * q, math.sin(b) * q, 0])
        out.append(tube([at + o - [0, 0, 0.16], at + o * 1.5 - [0, 0, 0.16 + L * 0.5], at + o * 1.9 - [0, 0, 0.16 + L * rng.uniform(0.9, 1.05)]], [0.022, 0.022, 0.012], "yarn", 3, (2, 1), lin(tint) * rng.uniform(0.7, 1.25), caps=False))
    return out


# ---------------------------------------------------------------- more cloth, wood and skin

def cotton_tile(n=512, count=30):
    """Plain weave."""
    y, x = np.mgrid[0:n, 0:n] / n * count
    over = (np.floor(x) + np.floor(y)) % 2
    a, b = np.sin(math.pi * (x % 1)) ** 0.5, np.sin(math.pi * (y % 1)) ** 0.5
    h = np.where(over > 0, a * (0.55 + 0.45 * np.sin(math.pi * (y % 1))), b * (0.55 + 0.45 * np.sin(math.pi * (x % 1))))
    h += 0.07 * periodic(n, 21, 8, 60)
    return 0.8 + 0.17 * np.clip(h, 0, 1) + 0.012 * periodic(n, 22, 1, 6), normal_from(h, 1.6)


def bamboo_tile(n=512, rows=6):
    """Split bamboo laid one strip above the other, a node here and there."""
    y, x = np.mgrid[0:n, 0:n] / n
    row = np.floor(y * rows)
    fy = y * rows - row - 0.5
    grain = periodic(n, 33, 6, 120, 0.0, 30)
    h = np.sqrt(np.clip(1 - (fy * 2.04) ** 4, 0, 1))
    tone = np.modf(np.abs(np.sin(row * 7.3 + 1)) * 43.7)[0]
    c = blend("#c69a52", "#ecd49a", tone * 0.6 + 0.2 + 0.07 * grain)
    node = np.exp(-(((x - (row * 0.37 + 0.2) % 1) / 0.008) ** 2))
    c = blend(c, "#8a602a", node * 0.55)
    c = blend(hexrgb("#5d3c17")[None, None], c, np.clip(0.1 + h * 1.1, 0, 1))
    return c, normal_from(h + 0.03 * grain + 0.14 * node, 5)


def weave_tile(n=512, count=8):
    """A basket lid: strips of bamboo over two and under two."""
    y, x = np.mgrid[0:n, 0:n] / n * count
    i, j = np.floor(x), np.floor(y)
    over = ((i + j) % 4) < 2
    fx, fy = x % 1 - 0.5, y % 1 - 0.5
    warp = np.sqrt(np.clip(1 - (fx * 2.1) ** 4, 0, 1)) * (0.62 + 0.38 * np.cos(fy * 2.2))
    weft = np.sqrt(np.clip(1 - (fy * 2.1) ** 4, 0, 1)) * (0.62 + 0.38 * np.cos(fx * 2.2))
    h = np.where(over, warp, weft)
    tone = np.modf(np.abs(np.sin(np.where(over, i * 5.1 + 3, j * 9.7))) * 77.1)[0]
    g = np.where(over, periodic(n, 34, 6, 120, math.pi / 2, 20), periodic(n, 35, 6, 120, 0, 20))
    c = blend("#c8994d", "#efd9a2", tone * 0.7 + 0.15 + 0.07 * g)
    return blend(hexrgb("#4f3212")[None, None], c, np.clip(h * 1.25 - 0.08, 0, 1)), normal_from(h + 0.02 * g, 6)


def brocade_tile(n=512):
    """Red silk with round flowers and clouds in gold thread."""
    flower = "".join(f'<ellipse cx="0" cy="-34" rx="15" ry="24" transform="rotate({k * 60})"/>' for k in range(6))
    cloud = '<path d="M-46 12a20 20 0 0 1 14-34a26 26 0 0 1 50 2a18 18 0 0 1 12 32z" fill="none" stroke-width="9"/>'
    o = []
    for dx, dy in ((128, 128), (384, 384)):
        o.append(f'<g transform="translate({dx} {dy})"><circle r="84" fill="none" stroke-width="7"/><circle r="72" fill="none" stroke-width="3"/>{flower}<circle r="11" fill="#000"/></g>')
    for dx, dy in ((384, 128), (128, 384)):
        o.append(f'<g transform="translate({dx} {dy})">{cloud}</g>')
    path = E.rasterise("brocade", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#000"/><g fill="#fff" stroke="#fff" stroke-linejoin="round">{"".join(o)}</g></svg>', n)
    g = C.grab(bpy.data.images.load(path))[..., 0].astype(float)
    y, x = np.mgrid[0:n, 0:n] / n
    twill = 0.5 + 0.5 * np.sin(TAU * (x * 64 + y * 64))
    thread = 0.5 + 0.5 * np.sin(TAU * (x * 90 - y * 30))
    c = blend(blend("#8e1414", "#b8231c", twill), blend("#b5812c", "#f6d98a", thread), g)
    return c, normal_from(0.5 * C.blur_wrap(g, 1.5) + 0.05 * twill + 0.08 * thread * g, 5)


def melon_picture(w=1024, h=512):
    """The rind of a watermelon, u round it, v from the cut to the stalk."""
    v, u = np.mgrid[0:h, 0:w].astype(float)
    u, v = u / w, v / h
    wob = 0.16 * periodic(1024, 41, 2, 14)[:h] + 0.1 * periodic(1024, 42, 14, 60)[:h]
    band = np.abs(((u * 11 + wob * (1 - v * 0.5)) % 1) - 0.5) * 2
    dark = np.clip((0.52 - band + 0.1 * periodic(1024, 43, 20, 120)[:h]) / 0.14, 0, 1)
    vein = np.exp(-((periodic(1024, 44, 6, 40)[:h]) / 0.1) ** 2)
    c = blend("#6fa544", "#a8c96a", 0.5 + 0.25 * periodic(1024, 45, 4, 30)[:h])
    c = blend(c, "#4f8a35", vein * 0.5)
    return blend(c, blend("#123a17", "#1f5522", 0.5 + 0.3 * periodic(1024, 46, 6, 50)[:h]), dark)


def cake_tile(n=512):
    """Baked crust, brushed with egg."""
    a, b = periodic(n, 47, 2, 12), periodic(n, 48, 40, 160)
    return blend("#a3561b", "#d8943f", 0.55 + 0.2 * a + 0.04 * b), normal_from(0.6 * a + 0.16 * b, 0.6)


def bowl_picture(w=1024, h=256):
    """Blue and white, for the outside of a bowl: fishes between waves. v from the foot to the rim."""
    o = ['<rect width="2048" height="512" fill="#fff"/>']
    for y, t in ((10, 20), (40, 7), (452, 7), (478, 14)):
        o.append(f'<rect y="{y - t / 2}" width="2048" height="{t}" fill="#000"/>')
    for i in range(32):
        for k, r in enumerate((30, 20, 10)):
            o.append(f'<circle cx="{i * 64 + 32}" cy="452" r="{r}" fill="{"#fff" if not k else "none"}" stroke="#000" stroke-width="5"/>')
    for i in range(6):
        x = i * 2048 / 6 + 170
        o.append(f'<g transform="translate({x} 215) scale({-1.25 if i % 2 else 1.25} 1.25) rotate(-8)">'
                 '<path d="M-96 0C-60 -52 20 -56 62 -12L104 -48C98 -16 98 16 108 52L62 12C18 48 -62 46 -96 0Z" fill="#000" fill-opacity=".5" stroke="#000" stroke-width="7" stroke-linejoin="round"/>'
                 '<circle cx="-66" cy="-7" r="8" fill="#fff" stroke="#000" stroke-width="5"/><path d="M-44 -32Q-28 0 -44 30M-18 -38Q0 0 -18 38M10 -36Q26 0 10 34M36 -24Q48 0 36 24" fill="none" stroke="#000" stroke-width="6"/>'
                 '<path d="M-20 -46Q6 -84 38 -66L30 -36ZM-10 42Q8 70 30 64L24 36Z" fill="#000" fill-opacity=".8"/></g>')
        o.append(f'<path d="M{x + 165} 330c-10 -40 -4 -90 12 -130M{x + 165} 330c10 -30 24 -50 40 -62M{x + 165} 330c-14 -24 -26 -36 -40 -44" fill="none" stroke="#000" stroke-width="9" stroke-linecap="round"/>')
    img = bpy.data.images.load(E.rasterise("bowl", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 512">{"".join(o)}</svg>', w))
    img.colorspace_settings.name = "Non-Color"
    ink = 1 - C.grab(img)[::-1][..., 0].astype(float)
    return C.cobalt(ink[::-1] * (0.86 + 0.09 * periodic(w, 82, 3, 20)[:h]))


def rouge_picture(n=128):
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    r = np.hypot(x, y)
    return np.ones((n, n, 3)) * hexrgb("#e0392f"), np.clip(1.25 * np.exp(-(r / 0.5) ** 2) - 0.03, 0, 1) * (r < 0.98) * 0.72


one_picture = lambda name, make, **kw: lambda: C.material(name, C.once("pic-" + name, lambda: C.picture(name, make())), **kw)
MATERIALS.update({
    "cotton": tiled("cotton", cotton_tile, rough=0.9, sheen=("#3a3530", 0.5), double=True),
    "bamboo": tiled("bamboo", bamboo_tile, rough=0.5, double=True),
    "weave": tiled("weave", weave_tile, rough=0.55, double=True),
    "brocade": tiled("brocade", brocade_tile, rough=0.42, sheen=("#6a3020", 0.35), double=True),
    "melon": one_picture("melon", melon_picture, rough=0.32, double=True),
    "cake": tiled("cake", cake_tile, rough=0.34, coat=0.25),
    "bowl": one_picture("bowl", bowl_picture, rough=0.09),
    "hair": lambda: C.material("hair", rough=0.85, sheen=("#4a453e", 0.5), double=True),
    "petal": lambda: C.material("petal", rough=0.6, sheen=("#4a3a38", 0.4), double=True),
    "flesh": lambda: C.material("flesh", rough=0.3, double=True),
    "gilt": lambda: C.material("gilt", rough=0.2, metal=1.0),
    "silver": lambda: C.material("silver", rough=0.5, metal=0.9),
    "locket": lambda: locket_material(),
    "rouge": lambda: C.material("rouge", C.once("pic-rouge", lambda: C.picture("rouge", *(lambda c, a: (c, True, a))(*rouge_picture()))), rough=0.6, alpha="picture"),
    "drop": lambda: C.material("drop", rough=0.02, alpha=0.35, base=(0.8, 0.95, 0.9, 1)),
})


# ---------------------------------------------------------------- more shells

def belt(n=1024):
    """For each point of the picture where it is on the egg, its longitude and its height."""
    p = E.belt_points(n, n)
    v = (np.arange(n) + 0.5) / n
    return p, ((np.arange(n) + 0.5) / n - 0.5) * TAU, S * (1 + np.interp(v, E.BELT_S, E.BELT_Z))


def clear_face(lon, z, wide=0.78, high=0.95):
    """1 round the eyes, 0 elsewhere."""
    return np.exp(-((lon[None] / wide) ** 4 + ((z[:, None] - EYE[1] + 0.05) / high) ** 4))


def drawn(name, svg, n=1024):
    """A drawing that is laid round the egg, W = 2400 units round and 1700 from pole to pole, as RGBA."""
    img = bpy.data.images.load(E.rasterise(name, f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 1700" width="{n * 2}" height="{n * 2}" preserveAspectRatio="none">{svg}</svg>', n * 2))
    px = C.grab(img).astype(float)
    return px.reshape(n, 2, n, 2, 4).mean((1, 3))


def X(lon):
    return 1200 + lon / TAU * 2400


def Y(z):
    return 1700 * (1 - np.interp(z / S - 1, E.BELT_Z, E.BELT_S))


def smooth(a, lo, hi):
    return np.clip((a - lo) / (hi - lo), 0, 1)


def braised():
    """Hours in soy sauce: dark where it lay on the bottom of the pot, and a pale band where the egg beside it touched."""
    p, lon, z = belt()
    rng = np.random.default_rng(3)
    a, b, c = E.soft_noise(p, rng, 3, 4), E.soft_noise(p, rng, 9, 3), E.soft_noise(p, rng, 50, 2)
    tone = 0.42 + 0.42 * a + 0.1 * b + 0.04 * c + 0.22 * (z[:, None] / S - 1)
    col = blend("#3f1a09", "#9c5420", smooth(tone, -0.05, 0.9))
    col = blend(col, "#d99a4e", smooth(E.soft_noise(p, rng, 2.2, 3), 0.28, 0.6) * 0.75)
    pits = smooth(E.soft_noise(p, rng, 34, 2), 0.3, 0.9)
    return blend(col, "#35150a", pits * 0.25), normal_from(0.25 * b + 0.25 * c, 0.9), None


def crackle():
    """Celadon whose glaze has crazed twice: wide dark lines, and fine golden ones between them."""
    hits = [((9, 9, 9), 1.0)]
    p, e1, _, k1, rng = E.shell_cells(21, hits, 120, (0.3, 0.3), (0.1, 0.01), 1024, 1024)
    _, e2, _, k2, _ = E.shell_cells(22, hits, 620, (0.11, 0.11), (0.06, 0.01), 1024, 1024)
    tone = E.soft_noise(p, rng, 3, 3)
    c = blend("#8fb8ab", "#c4dccf", 0.5 + 0.55 * tone)
    fine = np.exp(-(e2 / 0.0065) ** 2) * (0.35 + 0.5 * k2)
    wide = np.exp(-(e1 / (0.005 + 0.007 * k1)) ** 2) * (0.6 + 0.4 * k1)
    c = blend(c, "#a5793d", fine * 0.75)
    c = blend(c, "#8fb3a4", np.exp(-e1 / 0.03) * 0.35)
    return blend(c, "#35251a", wide * 0.92), normal_from(-0.5 * wide - 0.2 * fine, 1.0), None


def cloisonne():
    """Enamel between gold wires: lotus on scrolls, a band of clouds and one of lappets."""
    gold = 'stroke="#e9b94f" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"'
    o = ['<rect width="2400" height="1700" fill="#1c77a8"/>']
    rng = random.Random(5)
    for i in range(330):
        x, y, a = rng.uniform(0, 2400), rng.uniform(420, 1400), rng.uniform(0, 360)
        o.append(f'<path transform="translate({x:.0f} {y:.0f}) rotate({a:.0f})" d="M-16 6C-16 -14 12 -14 12 2C12 12 -2 12 -2 4" fill="none" stroke="#d9a945" stroke-width="5" stroke-linecap="round"/>')

    def lotus(x, y, R, tones):
        for ring, (k, n, w) in enumerate(((1.0, 9, 0.3), (0.66, 7, 0.27), (0.36, 6, 0.2))):
            for i in range(n):
                a = (i + 0.5 * (ring % 2)) * 360 / n
                L, W = R * k, R * w
                o.append(f'<g transform="translate({x} {y}) rotate({a:.1f})"><path d="M0 0C{W} {-L * .3:.0f} {W} {-L * .75:.0f} 0 {-L:.0f}C{-W} {-L * .75:.0f} {-W} {-L * .3:.0f} 0 0Z" fill="{tones[ring]}" {gold}/>'
                         f'<path d="M0 {-L * .35:.0f}C{W * .4:.0f} {-L * .5:.0f} {W * .4:.0f} {-L * .7:.0f} 0 {-L * .82:.0f}C{-W * .4:.0f} {-L * .7:.0f} {-W * .4:.0f} {-L * .5:.0f} 0 {-L * .35:.0f}Z" fill="#fff" fill-opacity=".28"/></g>')
        o.append(f'<circle cx="{x}" cy="{y}" r="{R * .14:.0f}" fill="#f0c33c" {gold}/>')

    red, pink, green = ("#b3202a", "#e0685c", "#f2b8a0"), ("#c95f86", "#eba6b4", "#f8e3d8"), "#2f8f5b"
    for k in range(5):
        x = 1200 + (k - 2) * 480
        low = k % 2 == 0
        y = 1130 if low else 860
        for s in (-1, 1):
            o.append(f'<path d="M{x} {y}C{x + s * 120} {y + (-190 if low else 190)} {x + s * 250} {y + (-40 if low else 40)} {x + s * 240} {1000}" fill="none" {gold}/>')
            for t, a in ((95, 40), (165, 120), (205, 200)):
                o.append(f'<path transform="translate({x + s * t} {y + (-95 if low else 95)}) rotate({a * s})" d="M0 0C24 -30 24 -62 0 -92C-24 -62 -24 -30 0 0Z" fill="{green}" {gold}/>')
        if not (low and k == 2):
            lotus(x, y, 150 if low else 190, red if k % 2 == 0 else pink)
        else:
            lotus(x, 1215, 110, red)
    for y0, h, fill in ((250, 130, "#b3202a"), (1400, 110, "#1f8f8a")):
        o.append(f'<rect x="-10" y="{y0}" width="2420" height="{h}" fill="{fill}" {gold}/>')
        for i in range(24):
            x = i * 100 + 50
            o.append(f'<path d="M{x - 40} {y0 + h * .68}C{x - 46} {y0 + h * .3} {x - 14} {y0 + h * .2} {x} {y0 + h * .46}C{x + 14} {y0 + h * .2} {x + 46} {y0 + h * .3} {x + 40} {y0 + h * .68}C{x + 20} {y0 + h * .86} {x + 8} {y0 + h * .6} {x} {y0 + h * .78}C{x - 8} {y0 + h * .6} {x - 20} {y0 + h * .86} {x - 40} {y0 + h * .68}Z" fill="#f4e7c4" {gold.replace("9", "6", 1)}/>')
    o.append(f'<rect x="-10" y="-10" width="2420" height="262" fill="#123f7a" {gold}/><rect x="-10" y="1510" width="2420" height="200" fill="#123f7a" {gold}/>')
    px = drawn("cloisonne", "".join(o))
    _, lon, z = belt()
    face = clear_face(lon, z)
    c = blend(px[..., :3], "#2a86b4", smooth(face, 0.3, 0.75))
    metal = smooth(c[..., 0] - c[..., 2], 0.28, 0.42) * smooth(c[..., 1], 0.5, 0.62)
    speck = periodic(1024, 91, 60, 300)
    c = c * (1 + 0.025 * speck * (1 - metal))[..., None]
    return c, normal_from(C.blur_wrap(metal, 1.0), 1.6), metal


def clay():
    """Purple clay as of Yixing: unglazed, rubbed by many hands, with a bamboo cut into it."""
    rng = random.Random(6)
    o = []

    def spray(x, y, a, flip):
        for L, b in ((330, 0), (250, 26), (210, -24)):
            t = math.radians(a + b * flip)
            x1, y1 = x + math.sin(t) * L, y - math.cos(t) * L
            o.append(f'<path d="M{x:.0f} {y:.0f}Q{(x + x1) / 2 + 20 * flip:.0f} {(y + y1) / 2:.0f} {x1:.0f} {y1:.0f}" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round"/>')
            for k in (0.55, 0.78, 1.0):
                px, py = x + (x1 - x) * k, y + (y1 - y) * k
                for d in (-62, -24, 20, 58):
                    g, q = a + b * flip + d + 150 * flip + rng.uniform(-9, 9), rng.uniform(95, 135)
                    o.append(f'<path transform="translate({px:.0f} {py:.0f}) rotate({g:.0f})" d="M0 0C15 {-q * .3:.0f} 12 {-q * .7:.0f} 0 {-q:.0f}C-10 {-q * .6:.0f} -11 {-q * .25:.0f} 0 0Z" fill="#fff"/>')

    spray(1420, 1420, 42, 1)
    spray(985, 1430, -44, -1)
    spray(1720, 1190, 20, 1)
    spray(690, 1210, -22, -1)
    spray(2330, 1200, 10, 1)
    spray(70, 1200, -10, -1)
    for y, t in ((330, 9), (356, 4), (1452, 9)):
        o.append(f'<rect width="2400" y="{y}" height="{t}" fill="#fff"/>')
    cut = drawn("clay", f'<rect width="2400" height="1700" fill="#000"/>{"".join(o)}')[..., 0]
    p, lon, z = belt()
    r = np.random.default_rng(7)
    a, sand = E.soft_noise(p, r, 3, 3), periodic(1024, 92, 90, 400)
    c = blend("#643225", "#8b4a36", 0.5 + 0.6 * a + 0.05 * sand)
    c = blend(c, "#c69a6c", smooth(periodic(1024, 93, 200, 420), 2.3, 3.0) * 0.7)
    c = blend(c, "#3a1a13", cut * 0.72)
    return c, normal_from(0.05 * sand - 0.9 * C.blur_wrap(cut, 1.2), 2.2), None


def opera():
    """Painted as for the stage: a design of our own, of nobody's role."""
    ex, ey = X(EYE[0]) - 1200, float(Y(EYE[1]))
    o = ['<rect width="2400" height="1700" fill="#f3ece0"/>']
    for s in (-1, 1):
        g = f'transform="translate(1200 {ey:.0f}) scale({s} 1)"'
        # the flames of the brows, the field of the eye, the cheek
        o.append(f'<g {g}>'
                 f'<path d="M34 250C60 120 60 60 92 24C150 -44 250 -52 330 -150C420 -260 520 -250 560 -330C560 -190 500 -120 440 -60C520 -80 560 -110 600 -160C590 -40 500 40 400 84C330 118 270 120 210 190C150 262 90 290 34 250Z" fill="#14100f"/>'
                 f'<path d="M60 224C86 120 92 72 118 46C170 -6 262 -14 340 -90C400 -146 446 -170 486 -212C466 -130 410 -84 352 -38C420 -50 470 -74 520 -100C480 -20 410 36 340 62C270 86 226 106 176 168C136 214 100 240 60 224Z" fill="#c4231d"/>'
                 f'<ellipse cx="{ex:.0f}" cy="0" rx="86" ry="96" fill="#f3ece0" stroke="#14100f" stroke-width="13"/>'
                 f'<path d="M26 -150C60 -330 210 -420 380 -430C300 -380 240 -330 220 -250C300 -330 380 -350 470 -360C330 -290 250 -200 120 -130C80 -108 40 -110 26 -150Z" fill="#1c6a78" stroke="#14100f" stroke-width="12" stroke-linejoin="round"/>'
                 f'<path d="M150 330C240 260 360 250 470 180C440 300 360 390 250 420C190 430 150 400 150 330Z" fill="#e2887a"/>'
                 f'<path d="M560 60C660 20 720 -40 760 -130M560 130C680 110 760 60 820 -20M540 200C660 210 760 180 850 110" fill="none" stroke="#14100f" stroke-width="20" stroke-linecap="round"/></g>')
    o.append(f'<path d="M1200 {ey - 120:.0f}C1150 {ey - 210:.0f} 1152 {ey - 320:.0f} 1200 {ey - 430:.0f}C1248 {ey - 320:.0f} 1250 {ey - 210:.0f} 1200 {ey - 120:.0f}Z" fill="#c4231d" stroke="#14100f" stroke-width="12"/><circle cx="1200" cy="{ey - 245:.0f}" r="27" fill="#e9b94f"/>'
             f'<path d="M1200 {ey + 40:.0f}C1176 {ey + 130:.0f} 1160 {ey + 190:.0f} 1130 {ey + 230:.0f}C1170 {ey + 262:.0f} 1230 {ey + 262:.0f} 1270 {ey + 230:.0f}C1240 {ey + 190:.0f} 1224 {ey + 130:.0f} 1200 {ey + 40:.0f}Z" fill="#14100f"/>'
             f'<path d="M1080 {ey + 330:.0f}Q1200 {ey + 400:.0f} 1320 {ey + 330:.0f}Q1200 {ey + 460:.0f} 1080 {ey + 330:.0f}Z" fill="#c4231d" stroke="#14100f" stroke-width="10" stroke-linejoin="round"/>')
    # behind, where the face ends: a collar of clouds
    o.append('<rect y="1440" width="2400" height="18" fill="#14100f"/><rect y="1474" width="2400" height="60" fill="#c4231d"/><rect y="1550" width="2400" height="12" fill="#e9b94f"/>')
    for i in range(-3, 4):
        if abs(i) > 2:
            x = 1200 + i * 400
            o.append(f'<path d="M{x - 130} 1000C{x - 150} 860 {x - 40} 820 {x} 900C{x + 40} 820 {x + 150} 860 {x + 130} 1000C{x + 60} 1070 {x + 30} 980 {x} 1040C{x - 30} 980 {x - 60} 1070 {x - 130} 1000Z" fill="#1c6a78" stroke="#14100f" stroke-width="12"/>')
    px = drawn("opera", "".join(o))[..., :3]
    p, _, _ = belt()
    r = np.random.default_rng(8)
    stroke = E.soft_noise(p * np.array([1, 1, 0.3]), r, 40, 2)
    return px * (0.97 + 0.05 * stroke)[..., None], normal_from(0.05 * stroke, 0.5), None


def jade():
    """Pale green with clouds in it, and a flank of russet skin."""
    p, lon, z = belt()
    r = np.random.default_rng(9)
    warp = p + 0.16 * np.stack([E.soft_noise(p, r, 4, 3) for _ in range(3)], -1)
    a, b = E.soft_noise(warp, r, 3, 4), E.soft_noise(warp, r, 10, 3)
    c = blend("#4f9a72", "#b9dcb9", 0.5 + 0.6 * a + 0.2 * b)
    c = blend(c, "#eef3e2", np.exp(-(E.soft_noise(warp, r, 5, 3) / 0.055) ** 2) * 0.55)
    skin = smooth(E.soft_noise(warp, r, 2.4, 4) + 0.55 * np.cos(lon[None] - 2.2) - 0.25, 0.1, 0.5) * (1 - clear_face(lon, z))
    c = blend(c, blend("#8a4a1c", "#c98a3c", 0.5 + b), skin * 0.9)
    dark = smooth(E.soft_noise(warp, r, 14, 3), 0.25, 1.0)
    return blend(c, "#2e6a4c", dark * 0.5 * (1 - skin)), normal_from(0.3 * b, 0.4), None


COLLECTIONS = []
NEW_SHELLS = {8: (braised, dict(rough=0.2, coat=0.5)), 9: (crackle, dict(rough=0.09)), 10: (cloisonne, dict(rough=0.2, coat=0.6)),
              11: (clay, dict(rough=0.55)), 12: (opera, dict(rough=0.4, coat=0.2)), 13: (jade, dict(rough=0.14, coat=0.6, sheen=("#3f7a58", 0.4)))}
C.EYE_SIZE.update({12: 0.3})


def new_shell(i):
    make, how = NEW_SHELLS[i]
    c, n, metal = make()
    m = C.material(f"shell{i}", C.picture(f"shell{i}", c), C.picture(f"shell{i}-n", n, False), **how)
    if metal is not None:
        img = C.picture(f"shell{i}-m", np.stack([np.ones_like(metal), np.full_like(metal, 0.9), metal], -1), False)
        t = m.node_tree
        tex, sep = t.nodes.new("ShaderNodeTexImage"), t.nodes.new("ShaderNodeSeparateColor")
        tex.image = img
        t.links.new(tex.outputs[0], sep.inputs[0])
        t.links.new(sep.outputs[2], t.nodes["Principled BSDF"].inputs["Metallic"])
    return m


import newyear
COLLECTIONS.append(newyear)
for _c in COLLECTIONS:
    NEW_SHELLS.update(_c.SHELLS)
for _i in NEW_SHELLS:
    MATERIALS[f"shell{_i}"] = (lambda k: lambda: C.once(f"shell{k}", lambda: new_shell(k)))(_i)


# ---------------------------------------------------------------- on the head

def tiger_hat():
    """What small children wear at the new year: a tiger of yellow cloth, sewn with love and not much likeness."""
    rng = np.random.default_rng(31)
    rim = lambda l: 3.66 + 0.84 * np.exp(-(l / 0.9) ** 4) + 0.1 * np.cos(l)
    body, _ = cap(rim, 0.13, "cotton", (9, 4), "#ea9a1a", puff=0.14)
    out = [body]
    top = lambda l, z, o=0.0: spot(l, z, 0.24 + o)
    # a roll of white fur round the face
    l = (circle(64) + math.pi) % TAU - math.pi
    edge, n = on_egg(l, rim(l), 0.17)
    out += roll(edge, n, 0.15, "#faf5e8", rng, 460, 0.28, 0.07, closed=True, lift=0.7)

    def sewn(points, r, tint, off=0.03, mat="yarn"):
        """A cord laid on the hat; points are (longitude, height)."""
        q = np.array(points, float)
        k = np.linspace(0, len(q) - 1, 6 * len(q))
        a, z = (np.interp(k, range(len(q)), q[:, c]) for c in (0, 1))
        p, nn = on_egg(a, z, 0.25 + off)
        out.append(tube(p, r, mat, 6, (4, 1), tint, up=nn, flat=0.7))

    # the sign for king on its brow
    for z, w in ((5.27, 0.3), (5.1, 0.24), (4.91, 0.32)):
        sewn([(-w, z), (0, z + 0.02), (w, z)], 0.055, "#1b1513")
    sewn([(0, 5.27), (0, 4.91)], 0.055, "#1b1513")
    for s in (-1, 1):  # stripes at the sides and behind
        for a, z, w in ((1.45, 4.85, 0.3), (1.5, 4.5, 0.4), (1.55, 4.15, 0.45)):
            sewn([(s * (a - w * 0.5), z + 0.12), (s * a, z), (s * (a + w * 0.6), z + 0.16)], 0.06, "#1b1513")
        # eyes that look a little upwards, white felt and a black button
        m = top(s * 0.42, 4.72, 0.02)
        for r, t, y, dx in ((0.25, "#c8321f", 0.0, 0), (0.205, "#fbf6ea", 0.05, 0), (0.115, "#17110f", 0.1, -0.035 * s)):
            out.append(ball((0, 0, 0), 1, "felt" if r > 0.15 else "bead", t, 18, (0.5, 0.5)).move(m @ Matrix.Translation((dx, y, 0.02 if dx else 0)) @ Matrix.Diagonal((r, 0.075, r, 1))))
        # thick eyebrows of white wool
        q, qn = on_egg(s * np.linspace(0.18, 0.72, 9), 4.98 + 0.1 * np.sin(np.linspace(0, math.pi, 9)) - 0.06 * np.linspace(0, 1, 9), 0.33)
        out.append(tube(q, 0.07, "felt", 6, (1, 0.3), "#fbf6ea", up=qn))
        # ears: round, upright, pink within
        c, _ = on_egg(s * 0.92, 5.0, 0.12)
        e = Matrix.Translation(c) @ Matrix.Rotation(s * 0.5, 4, "Z") @ Matrix.Rotation(s * math.radians(16), 4, "Y")
        for w, h, t, tint, mat, y in ((0.52, 0.74, 0.17, "#ea9a1a", "cotton", 0.0), (0.36, 0.52, 0.1, "#e0707a", "felt", -0.11)):
            out.append(ball((0, 0, 0), 1, mat, tint, 22, (2, 1)).move(e @ Matrix.Translation((0, y, 0.34)) @ Matrix.Diagonal((w, t, h, 1))))
        a = np.linspace(-0.3, math.pi + 0.3, 24)
        rim_ = np.stack([np.cos(a) * 0.5, 0 * a - 0.04, 0.34 + np.sin(a) * 0.72], -1)
        i = np.arange(120) % 24
        nn = np.stack([np.cos(a), 0 * a - 0.25, np.sin(a)], -1)[i]
        out += [q.move(e) for q in (tube(rim_, 0.085, "felt", 6, (5, 0.5), "#eee6d4"), locks(rim_[i] + rng.normal(size=(120, 3)) * 0.03, np.array([[0.0, -1, 0]] * 120), nn, 0.24, 0.05, "#faf5e8", rng, lift=0.3))]
        # red tassels where it would be tied
        p, _ = on_egg(s * 1.3, 3.72, 0.56)
        out += pompom(p, 0.22, "#d23a25", 5)
        out += tassel(p - [0, 0, 0.14], 0.62, "#c8321f", 6)
    out.append(ball((0, 0, 0), 1, "felt", "#c8321f", 14, (0.5, 0.5)).move(top(0, 4.66, 0.04) @ Matrix.Diagonal((0.15, 0.1, 0.1, 1))))
    return out


def chef_hat():
    """Starched white, and blown up by pride."""
    n = 120
    a = circle(n)
    band = [(1.86, 0.0), (1.90, -0.01), (1.93, 0.03), (1.90, 0.5), (1.87, 0.92), (1.84, 0.95)]
    out = [lathe(band, "cotton", 64, (9, 0.8), "#f4f1ea")]
    pleat = np.cos(a * 20)
    rows = []
    for r, z, w in ((1.80, 0.86, 0.02), (1.86, 1.0, 0.07), (2.12, 1.22, 0.10), (2.42, 1.52, 0.10), (2.5, 1.86, 0.08), (2.34, 2.14, 0.07), (1.95, 2.32, 0.07), (1.35, 2.42, 0.06), (0.7, 2.44, 0.035), (0.12, 2.40, 0.0)):
        soft = 0.06 * np.sin(a * 3 + z * 2) + 0.05 * np.sin(a * 5 - z * 3 + 1)
        q = r * (1 + w * pleat * 0.45) + soft * min(1, r)
        rows.append(np.stack([np.sin(a) * q, -np.cos(a) * q, z + 0.10 * np.sin(a * 2 + 0.7) * (z - 0.9) + 0.03 * pleat * w * 8], -1))
    rows = np.array(rows)
    fine = np.array([[np.interp(k, range(len(rows)), rows[:, i, c]) for c in range(3)] for k in np.linspace(0, len(rows) - 1, 24) for i in range(n)]).reshape(24, n, 3)
    out.append(grid(fine, "cotton", (11, 4), "#f7f5ef", cap1=True))
    m = Matrix.Translation((0.03, 0.10, 4.2)) @ Matrix.Rotation(math.radians(-9), 4, "X") @ Matrix.Rotation(math.radians(5), 4, "Y")
    return [p.move(m) for p in out]


def lotus_leaf():
    """Picked from the pond against the rain, upside down."""
    n, rows = 126, 26
    a = circle(n)
    ribs = 21
    t = np.linspace(0, 1, rows)
    R = 2.95
    pts, tints = [], []
    for k in t:
        r = 0.06 + R * k
        vein = np.abs(np.sin(a * ribs / 2))
        wave = (0.20 * np.sin(a * 3 + 0.4) + 0.15 * np.sin(a * 5 + 2) + 0.07 * np.sin(a * 8)) * k ** 3
        z = 5.86 - 0.02 * math.exp(-k * 20) - 0.98 * k ** 2.1 - 0.5 * k ** 6 + wave * 1.3 + 0.045 * vein * k ** 0.6 * (1 - 0.3 * k)
        q = r * (1 + 0.035 * np.sin(a * 7 + 1) * k ** 2)
        pts.append(np.stack([np.sin(a) * q, -np.cos(a) * q, z], -1))
        rib = np.exp(-(vein / 0.16) ** 2) * (1 - 0.45 * k)
        side = 0.35 * (np.abs(((k * 9 + vein * 1.6) % 1) - 0.5) < 0.07) * (k > 0.2)
        base = lin("#3c7a3e") + (lin("#6f9f4b") - lin("#3c7a3e")) * np.clip(0.35 + 0.3 * np.sin(a * 2 + 1) * k + 0.5 * k ** 5, 0, 1)[:, None]
        tints.append(base + (lin("#b9cf86") - base) * np.clip(rib + side, 0, 0.85)[:, None])
    pts, tints = np.array(pts)[::-1], np.array(tints)[::-1]
    g = grid(pts, "leaf", cap1=True)
    g.tint = np.vstack([tints.reshape(-1, 3), lin("#c5d796")[None]])
    under = pts.copy()
    under[..., 2] -= 0.035
    u = grid(under, "leaf", flip=True)
    u.tint = (tints * 0.55 + lin("#a9bd8a") * 0.45).reshape(-1, 3)
    rimline = tube(pts[0], 0.03, "leaf", 5, tint="#8a9a4a", closed=True)
    k = np.linspace(0, 1, 9)
    stem = np.stack([0.14 * k ** 2, 0.05 * k, 5.8 + 0.95 * k], -1)
    out = [g, u, rimline, tube(stem, 0.12 - 0.015 * k, "leaf", 9, tint="#7d9a4d"), ball(tuple(stem[-1]), 0.105, "flesh", "#dfe3b4", 9, squash=0.25)]
    for l, r, s in ((0.5, 1.5, 0.11), (-0.35, 2.0, 0.14), (-0.75, 1.1, 0.08), (0.15, 2.35, 0.09), (1.9, 1.7, 0.12), (-2.3, 1.6, 0.1)):
        i, j = int(l / TAU * n) % n, int((1 - (r - 0.06) / R) * (rows - 1))
        out.append(ball(tuple(pts[j][i] + [0, 0, s * 0.35]), s, "drop", "#ffffff", 12, squash=0.6))
    return [p.move(Matrix.Translation((0.03, 0.1, 0.06)) @ Matrix.Translation((0, 0, 5)) @ Matrix.Rotation(math.radians(-7), 4, "X") @ Matrix.Rotation(math.radians(4), 4, "Y") @ Matrix.Translation((0, 0, -5))) for p in out]


def melon_hat():
    """Half a watermelon, eaten empty in the yard and put on the head."""
    teeth, n = 12, 144
    l = (circle(n) + math.pi) % TAU - math.pi
    zig = np.abs(((l / TAU * teeth) % 1) - 0.5) * 2
    rim = 4.02 + 0.36 * np.cos(l) + 0.42 * (zig - 0.4)
    a0 = np.arccos(np.clip(1 - rim / S, -1, 1))

    def skin(off, count, t1=1.0):
        t = np.linspace(0, t1, count)
        z = S * (1 - np.cos(a0[None] + (math.pi - 0.03 - a0[None]) * t[:, None]))
        return on_egg(l[None], z, off + 0.16 * np.sin(np.clip(t, 0, 1) * math.pi * 0.5)[:, None])[0], t

    p, t = skin(0.42, 20)
    uvs = [[(i / n, v) for i in range(n + 1)] for v in t]
    out = [grid(p, "melon", uvs=uvs, cap1=True)]
    # the cut: a line of green, white, and what is left of the red
    def ring(off, down):
        z = S * (1 - np.cos(a0)) + down
        return on_egg(l, z, off)[0]
    steps = [(0.42, 0.0, "#2c6a2a"), (0.41, -0.035, "#cfe0a8"), (0.37, -0.075, "#f3f4de"), (0.32, -0.115, "#f6cabb"), (0.27, -0.15, "#e2483f"), (0.06, -0.13, "#d8322e"), (0.02, 0.3, "#d8322e")]
    cut = grid([ring(o, d) for o, d, _ in steps], "flesh", flip=True)
    cut.tint = np.repeat([lin(c) for *_, c in steps], n, 0)
    out.append(cut)
    k = np.linspace(0, 1, 14)
    top = p[-1].mean(0)
    curl = np.stack([0.22 * np.sin(k * 7) * k, 0.1 + 0.2 * np.cos(k * 7) * k - 0.1, top[2] - 0.03 + 0.42 * k], -1)
    out.append(tube(curl, 0.085 * (1 - 0.6 * k), "leaf", 7, tint="#7d8f45"))
    out.append(ball((0, 0, top[2] - 0.02), 0.17, "leaf", "#64803a", 10, squash=0.45))
    rng = np.random.default_rng(4)
    for i in range(6):  # a few seeds stick to the cut
        j = rng.integers(0, n)
        out.append(ball((0, 0, 0), 1, "bead", "#1a0f0c", 8).move(Matrix.Translation(ring(0.21, 0.0)[j]) @ Matrix.Rotation(rng.uniform(0, 3), 4, "Z") @ Matrix.Diagonal((0.05, 0.07, 0.035, 1))))
    return out


def fur_hat():
    """For the deep winter: padded cotton and fur, the flaps tied up on top."""
    rng = np.random.default_rng(17)
    rim = lambda l: 4.2 + 0.22 * np.cos(l)
    quilt = lambda l, z, t: 0.16 + 0.15 * np.sin(np.clip(t * 1.1, 0, 1) * math.pi) + 0.03 * np.abs(np.sin(l * 6)) ** 0.5
    body, p = cap(rim, quilt, "cotton", (10, 3.4), "#2f4a5f", n=96)
    out = [body]

    def furry(centre, outward, up, w, h, thick, count, tint="#a9744a"):
        """A flap: a padded board with fur on its outside."""
        centre, o, u = np.array(centre), np.array(outward, float), np.array(up, float)
        o /= np.linalg.norm(o)
        u = u - o * (u @ o)
        u /= np.linalg.norm(u)
        s = np.cross(u, o)
        m = Matrix((s, o, u)).transposed().to_4x4()
        m.translation = Vector(centre)
        a = circle(28)
        sq = lambda c: np.sign(c) * np.abs(c) ** 0.6
        rows = [np.stack([sq(np.cos(a)) * w * k, np.full(28, y), sq(np.sin(a)) * h * k], -1) for k, y in ((0.1, -thick * 0.5), (0.9, -thick * 0.5), (1, 0), (0.92, thick * 0.6), (0.5, thick), (0.05, thick * 1.05))]
        out.append(grid(rows, "felt", (2, 1), tint, cap0=True, cap1=True, flip=True).move(m))
        x, z = rng.uniform(-1, 1, count), rng.uniform(-1, 1, count)
        keep = np.abs(x) ** 3.3 + np.abs(z) ** 3.3 < 1
        x, z = x[keep], z[keep]
        e = np.maximum(np.abs(x), np.abs(z)) ** 4
        pts = np.stack([x * w * 0.97, thick * (1.0 - 0.9 * e), z * h * 0.97], -1)
        nn = np.stack([x * e * 1.4, 1 - 0.5 * e, z * e * 1.4], -1)
        nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        mm = np.array(m)
        out.append(locks(pts @ mm[:3, :3].T + mm[:3, 3], nn @ mm[:3, :3].T, -u + np.array([0, 0, -0.2]), 0.32, 0.075, tint, rng, lift=0.45, jitter=0.22))

    # fur all round the edge
    l = (circle(72) + math.pi) % TAU - math.pi
    edge, en = on_egg(l, rim(l) + 0.1, 0.24)
    out += roll(edge, en, 0.2, "#a9744a", rng, 440, 0.34, 0.078, flow=(0, 0, -1), closed=True, jitter=0.22)
    q, qn = on_egg(0.0, 4.78, 0.42)
    furry(q, qn + [0, -0.1, -0.1], (0, 0, 1), 0.92, 0.42, 0.16, 300)
    for s in (-1, 1):
        q, qn = on_egg(s * math.pi / 2, 5.0, 0.44)
        furry(q, qn, (0, 0, 1), 0.72, 0.72, 0.15, 320)
    # the cords meet in a bow
    top = p[-1].mean(0)
    for s in (-1, 1):
        q, _ = on_egg(s * math.pi / 2, 5.5, 0.55)
        k = np.linspace(0, 1, 8)[:, None]
        out.append(tube(q + (top + [0, 0, 0.12] - q) * k + np.sin(k * math.pi) * [0, 0, 0.12], 0.045, "yarn", 5, (6, 1), "#d9c9a5"))
        a = np.linspace(0.3, TAU - 0.3, 14)
        out.append(tube(top + np.stack([s * (0.28 - 0.28 * np.cos(a)), 0.02 * np.sin(a) - 0.05, 0.14 + 0.14 * np.sin(a)], -1), 0.045, "yarn", 5, (6, 1), "#d9c9a5"))
        out.append(tube(top + np.array([[0, 0, 0.14], [s * 0.16, -0.16, 0.16], [s * 0.24, -0.36, 0.02]]), [0.045, 0.045, 0.05], "yarn", 5, (2, 1), "#d9c9a5"))
    out.append(ball(tuple(top + [0, 0, 0.14]), 0.09, "yarn", "#d9c9a5", 8))
    return out


def hoop(r, z0, z1, thick, tint="#ffffff", uv=(6, 0.33), mat="bamboo", n=64):
    return lathe([(r - thick, z0), (r, z0), (r + 0.012, (z0 + z1) / 2), (r, z1), (r - thick, z1)], mat, n, uv, tint)


def steamer_hat():
    """The smallest steamer in the shop, with its lid on and one bun too many."""
    out = []
    R = 1.78
    out.append(hoop(R, 0.0, 0.72, 0.12, "#f0dfb8", (5, 0.5)))
    for z0, z1 in ((-0.03, 0.16), (0.56, 0.75)):
        out.append(hoop(R + 0.075, z0, z1, 0.08, "#cfa25c", (5, 0.17)))
    for a in (0.5, 2.6, 4.7):  # the cane that holds the hoop
        for q in (-0.03, 0.03):
            x = lambda z, o: [math.sin(a + q) * (R + o), -math.cos(a + q) * (R + o), z]
            out.append(tube([x(-0.05, 0.1), x(0.35, 0.05), x(0.77, 0.1)], 0.028, "yarn", 5, (3, 1), "#a8743a"))
    # the lid, a little lifted in front by a bun that did not fit
    lid = []
    a = circle(56)
    rows, uvs = [], []
    for k in np.linspace(0, 1, 10):
        r = (R + 0.08) * (1 - k) + 0.03
        rows.append(np.stack([np.sin(a) * r, -np.cos(a) * r, np.full(56, 0.1 + 0.62 * math.sin(k * math.pi / 2) ** 1.2)], -1))
        uvs.append([(0.5 + math.sin(t) * r * 0.42, 0.5 + math.cos(t) * r * 0.42) for t in np.append(a, TAU)])
    lid.append(grid(rows, "weave", uvs=uvs, cap1=True))
    lid.append(hoop(R + 0.1, 0.0, 0.17, 0.12, "#d9b06a", (5, 0.17)))
    k = np.linspace(0, math.pi, 12)
    lid.append(tube(np.stack([np.cos(k) * 0.34, 0 * k, 0.66 + np.sin(k) * 0.34], -1), 0.06, "yarn", 7, (4, 1), "#b98a44"))
    lift = Matrix.Translation((0, 1.8, 0.72)) @ Matrix.Rotation(math.radians(-11), 4, "X") @ Matrix.Translation((0, -1.8, 0))
    out += [p.move(lift) for p in lid]
    bun = []
    b = circle(40)
    for k in np.linspace(0.05, 1, 12):
        q = k * math.pi * 0.62
        fold = 1 + 0.035 * np.cos(b * 14 + k * 3) * max(0, 1 - k * 1.5) * 1.6
        r = 0.46 * math.sin(q) * fold
        bun.append(np.stack([np.sin(b) * r, -np.cos(b) * r, np.full(40, 0.42 * math.cos(q))], -1))
    out.append(grid(bun[::-1], "flesh", tint="#f6efe0", cap1=True).move(Matrix.Translation((0.3, -0.85, 0.5)) @ Matrix.Rotation(0.75, 4, "X") @ Matrix.Scale(1.5, 4)))
    knot = [ball((0.3 + 0.07 * math.cos(t), -1.02 - 0.2 + 0.07 * math.sin(t), 1.1), 0.075, "flesh", "#f3ead8", 8) for t in (0, 2.1, 4.2)]
    out += knot
    out.append(lathe([(1.42, -0.02), (R - 0.05, -0.02), (R - 0.05, 0.05), (1.42, 0.05)], "bamboo", 48, (4, 0.4), "#d9bb80"))
    a = circle(60)
    roll = np.stack([np.sin(a) * 1.52, -np.cos(a) * 1.52, -0.19 + 0.02 * np.sin(a * 5)], -1)
    out.append(tube(roll, 0.25 + 0.02 * np.sin(a * 7), "cotton", 10, (9, 1.6), "#e9e4d6", closed=True))
    out.append(tube(roll * [1.01, 1.01, 1], 0.262 + 0.02 * np.sin(a * 7), "cotton", 10, (9, 1.6), "#e9e4d6", closed=True))
    for w in (0.9, 1.15):
        out.append(tube(roll[int(w * 9.5):int(w * 9.5) + 2] * [1.02, 1.02, 1], 0.272, "cotton", 10, (0.2, 1), "#3a6ea5"))
    m = Matrix.Translation((0.0, 0.12, 4.94)) @ Matrix.Rotation(math.radians(-5), 4, "X") @ Matrix.Rotation(math.radians(-4), 4, "Y")
    return [p.move(m) for p in out]


def flower_wreath():
    """As the women of the southern coast wear them: rings of blossoms round a comb of pearls."""
    out = []
    kinds = [("#f7d6d2", "#d3475f"), ("#fff4dc", "#f2c24a"), ("#fbe3ea", "#f4f0ea"), ("#f8c9b0", "#e2683c")]
    rng = np.random.default_rng(23)
    for ring, (z0, count, size) in enumerate(((4.62, 11, 0.56), (5.3, 7, 0.52))):
        for i in range(count):
            l = (i + 0.5 * ring) * TAU / count
            z = z0 + (0.2 if not ring else 0.05) * math.cos(l)
            m = spot(l, z, 0.24, rng.uniform(0, 1))
            inner, outer = kinds[(i + ring * 2) % 4]
            out += [p.move(m) for p in peony(size * rng.uniform(0.94, 1.1), inner, outer, i + ring * 20, ((0.3, 5, 0.66), (0.95, 7, 1.0)))]
            for s in (-1, 1):
                out.append(leaf(0.5, 0.17, bend=0.2).move(spot(l + 0.27, z - 0.05 + 0.1 * s, 0.14) @ Matrix.Rotation(s * 1.0 + math.pi * (s < 0) * 0.3, 4, "Y") @ Matrix.Rotation(-0.5, 4, "X")))
    out += [p.move(Matrix.Translation((0, 0, 2 * S + 0.16)) @ Matrix.Rotation(math.pi / 2, 4, "X")) for p in peony(0.72, *kinds[0], 99)]
    for i in range(34):  # a string of pearls along the brow
        l = i * TAU / 34
        p, _ = on_egg(l, 4.28 + 0.16 * math.cos(l), 0.1)
        out.append(ball(tuple(p), 0.095, "glaze", "#f3ead8", 8))
    return out


def chick():
    """It thinks that this is its mother."""
    rng = np.random.default_rng(13)
    out = []
    yellow, top = "#ffd452", 2 * S - 0.3
    for c, r, squash, count in (((0, 0.12, top + 0.62), 1.0, 0.8, 430), ((0, -0.2, top + 1.62), 0.7, 0.95, 290)):
        c = np.array(c)
        out.append(ball(tuple(c), r * 0.95, "felt", "#f5bd35", 20, (3, 2), squash))
        d = on_ball(count, rng)
        q = c + d * [r * 0.9, r * 0.9, r * 0.9 * squash]
        keep = q[:, 2] > top - 0.15 - 0.16 * (q[:, 0] ** 2 + q[:, 1] ** 2)
        out.append(locks(q[keep], d[keep], (0, 0.5, -1), 0.27, 0.105, yellow, rng, lift=0.55, jitter=0.1, root=0.75))
    h = np.array([0, -0.2, top + 1.62])
    for s in (-1, 1):
        d = np.array([s * 0.5, -0.82, 0.12])
        d /= np.linalg.norm(d)
        out.append(ball((0, 0, 0), 0.115, "bead", "#0b0706", 12).move(Matrix.Translation(h + d * 0.77)))
        d = np.array([s * 0.72, -0.6, -0.16])
        d /= np.linalg.norm(d)
        w = Matrix.Translation((s * 0.94, 0.2, top + 0.7)) @ Matrix.Rotation(s * math.radians(-24), 4, "Y") @ Matrix.Rotation(math.radians(28), 4, "X")
        out.append(ball((0, 0, 0), 1, "felt", "#e5a824", 14, (1, 1)).move(w @ Matrix.Diagonal((0.14, 0.5, 0.34, 1))))
        e = on_ball(150, rng)
        e = e[e[:, 0] * s > -0.1]
        mw = np.array(w)
        out.append(locks((e * [0.14, 0.5, 0.34]) @ mw[:3, :3].T + mw[:3, 3], (e * [1, 0.3, 0.4]) @ mw[:3, :3].T, (0, 1, -0.5), 0.26, 0.07, "#f4bb38", rng, lift=0.3))
    for up, t in ((1, "#e8872a"), (-1, "#d06f1d")):
        beak = [np.stack([np.sin(a_) * 0.16 * k, np.full(10, -0.2 * (1 - k)), np.cos(a_) * 0.08 * k], -1) for k in (1, 0.6, 0.06) for a_ in [circle(10)]]
        out.append(grid(beak, "flesh", tint=t, cap1=True).move(Matrix.Translation(h + [0, -0.72, 0.0 + up * 0.045]) @ Matrix.Scale(1.25, 4) @ Matrix.Rotation(up * 0.16, 4, "X")))
    for k in range(3):  # the tuft on its head
        a = np.linspace(0, 1, 5)
        out.append(tube(h + np.stack([(k - 1) * 0.1 * a, 0.1 * a * a, 0.64 + 0.3 * a], -1), 0.05 * (1 - a * 0.8), "yarn", 4, (1, 1), yellow))
    # a little straw under it, which lies on the shell
    top_z = np.linspace(2 * S, 1.4 * S, 60)
    top_r = egg_r(top_z)
    for _ in range(96):
        a0, span = rng.uniform(0, TAU), rng.uniform(0.7, 1.5)
        s = np.linspace(0, 1, 6)
        a, r = a0 + span * s, rng.uniform(0.78, 1.14)
        z = np.interp(r, top_r, top_z) + rng.uniform(0.02, 0.34) + rng.uniform(-0.03, 0.06) * s
        out.append(tube(np.stack([np.sin(a) * r, -np.cos(a) * r, z], -1), rng.uniform(0.035, 0.06), "yarn", 4, (2, 1), lin(rng.choice(["#9a7a4c", "#c4a468", "#b08b50"]))))
    return out


# ---------------------------------------------------------------- what it stands in

R_ = lambda z: float(egg_r(z))


def steamer_base():
    out, r = [], 2.44
    out.append(hoop(r, 0.0, 0.84, 0.14, "#f0dfb8", (8, 0.5)))
    for z0, z1 in ((-0.0, 0.2), (0.66, 0.88)):
        out.append(hoop(r + 0.085, z0, z1, 0.09, "#cfa25c", (8, 0.17)))
    for a in (0.35, 1.9, 3.3, 4.9):
        for q in (-0.025, 0.025):
            x = lambda z, o: [math.sin(a + q) * (r + o), -math.cos(a + q) * (r + o), z]
            out.append(tube([x(0.02, 0.12), x(0.44, 0.06), x(0.9, 0.12)], 0.032, "yarn", 5, (3, 1), "#a8743a"))
    # a leaf of cabbage under the egg
    n, a = 110, circle(110)
    rows, tints = [], []
    for k in np.linspace(0, 1, 9):
        q = 1.12 + (1.24 + 0.08 * np.sin(a * 3)) * k
        z = 0.4 + 0.3 * k ** 1.5 + (0.1 * np.sin(a * 11) + 0.08 * np.sin(a * 17 + 1) + 0.05 * np.sin(a * 29)) * k ** 2
        rows.append(np.stack([np.sin(a) * q, -np.cos(a) * q, z], -1))
        vein = np.abs(np.sin(a * 8)) < 0.16
        base = lin("#e4ecc0") + (lin("#8fb455") - lin("#e4ecc0")) * k ** 1.3
        tints.append(np.where(vein[:, None], lin("#eef2d4"), np.broadcast_to(base, (n, 3))))
    g = grid(rows[::-1], "leaf")
    g.tint = np.concatenate(tints[::-1])
    return out + [g]


def mooncake():
    """Baked in a wooden mould: lobes round the side, a wreath and a line of beads on top."""
    n, lobes = 216, 18
    a = circle(n)
    lobe = np.abs(np.cos(a * lobes / 2)) ** 0.45
    rows, tints = [], []
    prof = [(2.50, 0.0, 0.6), (2.72, 0.06, 1), (2.76, 0.3, 1), (2.75, 0.62, 1), (2.68, 0.78, 0.9), (2.56, 0.84, 0.5), (2.48, 0.80, 0.2), (2.42, 0.78, 0.1), (1.78, 0.79, 0), (1.66, 0.76, 0), (1.5, 0.66, 0), (1.3, 0.5, 0)]
    for r, z, w in prof:
        relief = 0
        if 1.95 < r < 2.45:
            relief = 0.0
        q = r - 0.17 * (1 - lobe) * w
        rows.append(np.stack([np.sin(a) * q, -np.cos(a) * q, np.full(n, z) + relief], -1))
        k = 0.45 if z < 0.1 else 1.0 if z < 0.7 else 0.72 if r > 2.5 else 1.0
        tints.append(np.repeat([[k, k * 0.92, k * 0.85]], n, 0))
    g = grid(rows, "cake", (6, 1.6))
    g.tint = np.concatenate(tints)
    out = [g]
    for i in range(36):
        t = i * TAU / 36
        out.append(ball((math.sin(t) * 2.41, -math.cos(t) * 2.41, 0.79), 0.06, "cake", "#e8c8a0", 8, (0.1, 0.1)))
    for i in range(18):  # petals pressed into the top
        t = (i + 0.5) * TAU / 18
        m = Matrix.Rotation(t + math.pi, 4, "Z") @ Matrix.Translation((0, 2.1, 0.775))
        out.append(ball((0, 0, 0), 1, "cake", "#f0c890", 10, (0.2, 0.2)).move(m @ Matrix.Diagonal((0.15, 0.22, 0.07, 1))))
        out.append(ball((0, 0, 0), 1, "cake", "#e8b878", 8, (0.2, 0.2)).move(m @ Matrix.Rotation(TAU / 36, 4, "Z") @ Matrix.Translation((0, -0.05, 0)) @ Matrix.Diagonal((0.06, 0.06, 0.05, 1))))
    return out


def ingot(tint="#f2c14e"):
    """A shoe of gold, with a dent where the egg sits."""
    n = 96
    a = circle(n)
    c, s = np.sin(a), -np.cos(a)
    ends = np.abs(c) ** 2.6
    rim = lambda x, y, z0, up: np.stack([c * (x * 0.97 + 0.2 * ends), np.sign(s) * np.abs(s) ** 0.9 * y, z0 + up * ends], -1)
    rows = [rim(1.9, 1.5, 0.0, 0.0), rim(2.25, 1.78, 0.02, 0.05), rim(2.5, 2.0, 0.18, 0.28), rim(2.68, 2.2, 0.42, 0.66), rim(2.74, 2.28, 0.66, 1.0), rim(2.72, 2.26, 0.78, 1.16), rim(2.62, 2.18, 0.82, 1.18),
            rim(2.5, 2.06, 0.78, 1.08), rim(2.24, 1.9, 0.72, 0.7), rim(1.85, 1.72, 0.66, 0.2), rim(1.5, 1.5, 0.58, 0.0), rim(1.15, 1.15, 0.38, 0)]
    fine = []
    for k in np.linspace(0, len(rows) - 1, 30):
        i = min(int(k), len(rows) - 2)
        f = k - i
        p0, p1, p2, p3 = rows[max(i - 1, 0)], rows[i], rows[i + 1], rows[min(i + 2, len(rows) - 1)]
        fine.append(0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3))
    return [grid(fine, "gilt", tint=tint)]


def lotus_base():
    out = [lathe([(1.5, 0.0), (2.0, 0.0), (2.06, 0.08), (2.0, 0.3), (1.85, 0.54), (1.6, 0.68), (1.3, 0.5)], "glaze", 48, tint="#6f9f5a")]
    for ring, (r, count, tilt, L, W, z) in enumerate(((2.0, 12, 44, 1.02, 0.6, 0.12), (2.02, 12, 20, 0.84, 0.56, 0.26))):
        for i in range(count):
            p = petal(L, W, 0.26, 0.34, "#fbf0ea" if ring else "#fdf3ee", "#dd5f86" if not ring else "#e986a0", "glaze", 9, 11, vein=0.05)
            t = (i + 0.5 * ring) * TAU / count
            # thick as porcelain
            back = petal(L, W, 0.26, 0.34, "#f3dcd6", "#d0567c", "glaze", 9, 11)
            back.v[:, 1] += 0.05
            back.f = [f[::-1] for f in back.f]
            back.uv = [u for k in range(0, len(back.uv), 4) for u in back.uv[k:k + 4][::-1]]
            m = Matrix.Rotation(t, 4, "Z") @ Matrix.Translation((0, -r + 0.16, z)) @ Matrix.Rotation(math.radians(tilt), 4, "X") @ Matrix.Rotation(math.pi, 4, "Z")
            m2 = Matrix.Rotation(t, 4, "Z") @ Matrix.Translation((0, -r + 0.16, z)) @ Matrix.Rotation(math.radians(tilt), 4, "X") @ Matrix.Rotation(math.pi, 4, "Z")
            out += [p.move(m), back.move(m2)]
    return out


def bamboo_base():
    """A piece of green bamboo, sawn off above a joint."""
    n, a = 72, circle(72)
    out = []
    rows, tints = [], []
    rng = np.random.default_rng(3)
    grain = np.interp(np.arange(n), np.arange(0, n + 1, 2), (lambda v: np.append(v, v[0]))(rng.uniform(-1, 1, n // 2)))
    for r, z, c in ((2.3, 0.0, "#6f9440"), (2.34, 0.03, "#7fa54a"), (2.34, 0.14, "#86ad4e"), (2.37, 0.19, "#c9cf9a"), (2.44, 0.24, "#a8b77a"), (2.40, 0.29, "#5f8a38"), (2.33, 0.36, "#73a043"), (2.32, 0.6, "#7cab4a"), (2.33, 0.84, "#86b052"), (2.31, 0.87, "#d8d79c")):
        rows.append(round_(r, z, n))
        tints.append(lin(c) * (1 + 0.1 * grain)[:, None])
    g = grid(rows, "leaf")
    g.tint = np.concatenate(tints)
    out.append(g)
    cut = [(2.31, 0.87, "#d8d79c"), (2.22, 0.88, "#f0e8bd"), (2.06, 0.88, "#f3ecc8"), (1.98, 0.85, "#ded49c"), (1.9, 0.66, "#c9bb80"), (1.5, 0.62, "#e0d5a2"), (1.3, 0.5, "#c9bb80")]
    c = grid([round_(r, z, n) for r, z, _ in cut], "flesh")
    c.tint = np.concatenate([lin(t) * (1 + 0.05 * grain)[:, None] for *_, t in cut])
    out.append(c)
    # a young twig that never noticed
    k = np.linspace(0, 1, 8)
    at = np.array([math.sin(1.0) * 2.38, -math.cos(1.0) * 2.38, 0.28])
    way = np.array([math.sin(1.0), -math.cos(1.0), 0])
    twig = at + way * (0.5 * k ** 0.7)[:, None] + np.array([0, 0, 1.0]) * (0.75 * k ** 1.3)[:, None]
    out.append(tube(twig, 0.05 * (1 - 0.5 * k), "leaf", 6, tint="#6c9038"))
    for j, turn, L in ((7, 0.2, 0.95), (7, -1.0, 0.8), (5, 1.3, 0.75), (4, -0.9, 0.6)):
        out.append(leaf(L, 0.12, "#4b8a34", "#8fba55", 0.25).move(Matrix.Translation(twig[j]) @ Matrix.Rotation(1.0, 4, "Z") @ Matrix.Rotation(turn, 4, "Y") @ Matrix.Rotation(math.radians(38), 4, "X")))
    return out


def cushion():
    """Red brocade, well stuffed, with a tassel at each corner."""
    n, a = 96, circle(96)
    e = 0.5
    sq = lambda v: np.sign(v) * np.abs(v) ** e
    x, y = sq(np.sin(a + math.pi / 4 * 0)), sq(-np.cos(a))
    corner = (np.abs(np.sin(2 * a))) ** 6
    rows, uvs = [], []
    for k in np.linspace(0, 1, 26):
        t = -math.pi / 2 + k * math.pi
        r = 2.44 * math.cos(t) ** 0.42 if abs(t) < math.pi / 2 - 1e-6 else 0.02
        z = 0.44 + 0.42 * math.sin(t) * (1 - 0.0)
        dent = 0.3 * math.exp(-(r / 1.9) ** 6) if t > 0 else 0
        q = r * (1 + 0.06 * corner)
        rows.append(np.stack([x * q, y * q, z - dent - 0.16 * corner * (r / 2.44) ** 3 * math.sin(t)], -1))
        uvs.append([(x[i % n] * r * 0.28, y[i % n] * r * 0.28) for i in range(n + 1)])
    spin = Matrix.Rotation(math.radians(45), 4, "Z")
    out = [grid(rows, "brocade", uvs=uvs)]
    edge = rows[13].copy()
    edge[:, 2] = 0.45
    out.append(tube(edge * [1.01, 1.01, 1], 0.075, "yarn", 7, (34, 1), "#e0a93c", closed=True))
    for i in range(4):
        t = math.pi / 4 + i * math.pi / 2
        p = np.array([math.sin(t) * 3.1, -math.cos(t) * 3.1, 0.42])
        out.append(ball(tuple(p), 0.15, "yarn", "#e0a93c", 10, (2, 1)))
        out += [q.move(Matrix.Translation(p) @ Matrix.Rotation(t, 4, "Z") @ Matrix.Rotation(math.radians(-58), 4, "X")) for q in tassel((0, 0, 0), 0.5, "#e0a93c", i, 30)]
    return out


def rice_bowl():
    """Egg on rice, in blue and white."""
    rng = np.random.default_rng(37)
    outside = [(1.35, 0.0), (1.40, 0.02), (1.40, 0.13), (1.66, 0.17), (2.2, 0.32), (2.56, 0.62), (2.74, 1.02)]
    uvz = np.linspace(0, 1, len(outside))
    k = np.linspace(0, len(outside) - 1, 22)
    prof = [(float(np.interp(j, range(len(outside)), [q[0] for q in outside])), float(np.interp(j, range(len(outside)), [q[1] for q in outside]))) for j in k]
    g = lathe(prof, "bowl", 64, (1, 1))
    lip = lathe([(2.74, 1.02), (2.76, 1.06), (2.72, 1.08), (2.66, 1.05), (2.5, 0.74)], "glaze", 64, tint="#f1f2ee")
    line = tube(round_(2.735, 1.065, 64), 0.03, "glaze", 5, tint="#1f3f8f", closed=True)
    hill = lambda q: 1.0 - 0.3 * np.clip((q - 2.0) / 0.55, 0, 1) ** 2
    bed = lathe([(2.58, 0.8), (2.4, 0.86), (2.2, 0.92), (1.9, 0.94), (1.5, 0.8)], "flesh", 48, tint="#e3ddcd", flip=False)
    out = [g, lip, line, bed]
    for _ in range(620):
        t, q = rng.uniform(0, TAU), math.sqrt(rng.uniform(1.7 ** 2, 2.5 ** 2))
        m = Matrix.Translation((math.sin(t) * q, -math.cos(t) * q, float(hill(q)) - rng.uniform(0.0, 0.07))) @ Matrix.Rotation(rng.uniform(0, TAU), 4, "Z") @ Matrix.Rotation(rng.uniform(-0.6, 0.6), 4, "Y")
        grain = [np.stack([np.full(5, x), r * np.cos(circle(5)), r * np.sin(circle(5))], -1) for x, r in ((-0.12, 0.012), (-0.06, 0.042), (0.05, 0.045), (0.12, 0.012))]
        out.append(grid(grain, "flesh", tint=lin("#fbf8ee") * rng.uniform(0.93, 1.0), flip=True).move(m))
    for i in range(7):  # and some spring onion
        t, q = rng.uniform(-1.3, 1.3), rng.uniform(2.0, 2.35)
        m = Matrix.Translation((math.sin(t) * q, -math.cos(t) * q, float(hill(q)) + 0.05)) @ Matrix.Rotation(rng.uniform(0, 3), 4, "Z") @ Matrix.Rotation(rng.uniform(0.2, 1.2), 4, "X")
        out.append(lathe([(0.055, -0.05), (0.085, -0.05), (0.085, 0.05), (0.055, 0.05), (0.055, -0.05)], "leaf", 12, tint="#6faa3c").move(m))
    return out


def coin(tint="#b98a45"):
    """Round as the sky, with a hole square as the earth. Lies in the plane z = 0."""
    n = 24
    a = circle(n) + math.pi / 4
    c, s = np.cos(a), np.sin(a)
    sq = np.stack([c, s], -1) / np.maximum(np.abs(c), np.abs(s))[:, None]
    ring = lambda k, z: np.column_stack([c * k, s * k, np.full(n, z)])
    hole = lambda k, z: np.column_stack([sq * k, np.full(n, z)])
    h = 0.075
    rows = [hole(0.15, -h), hole(0.21, -h), ring(0.3, -h * 0.55), ring(0.53, -h * 0.55), ring(0.56, -h), ring(0.64, -h), ring(0.66, 0), ring(0.64, h), ring(0.56, h), ring(0.53, h * 0.55), ring(0.3, h * 0.55), hole(0.21, h), hole(0.15, h), hole(0.15, -h)]
    out = [grid(rows, "coin", tint=tint)]
    for k in range(4):  # four signs that nobody can read any more
        m = Matrix.Rotation(k * math.pi / 2, 4, "Z") @ Matrix.Translation((0, 0.41, h * 0.6))
        for dx, dy, w, l in ((0, 0.03, 0.17, 0.045), (-0.02, 0.0, 0.045, 0.17)):
            x, y = w / 2, l / 2
            out.append(grid([[(dx + a * x * q, dy + b * y * q, h_) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for q, h_ in ((1, -0.02), (0.8, 0.02))], "coin", tint="#d9ab62", cap1=True).move(m))
    return out


def coins():
    """A string of old coins laid round, and the red cord through them."""
    out, rng = [], np.random.default_rng(41)
    count = 26
    for i in range(count):
        t = i * TAU / count
        shade_ = lin(rng.choice(["#b98a45", "#a67a3c", "#8f7a4a", "#c2964f"]))
        m = Matrix.Rotation(t, 4, "Z") @ Matrix.Translation((0, -2.12, 0.7)) @ Matrix.Rotation(math.radians(90 + 0), 4, "X") @ Matrix.Rotation(math.radians(64), 4, "Y") @ Matrix.Rotation(rng.uniform(0, 1.5), 4, "Z") @ Matrix.Scale(0.98, 4)
        for p in coin():
            p.tint = np.broadcast_to(shade_ * (1.25 if len(p.v) < 60 else 1), p.v.shape).copy()
            out.append(p.move(m))
    a = circle(60)
    out.append(tube(np.stack([np.sin(a) * 2.12, -np.cos(a) * 2.12, 0.7 + 0.02 * np.sin(a * 15)], -1), 0.07, "yarn", 6, (30, 1), "#b3201a", closed=True))
    out.append(lathe([(1.9, 0.0), (1.9, 0.2), (1.82, 0.42), (1.6, 0.6), (1.3, 0.48)], "wood", 48, (4, 0.4), "#7a4a2c"))
    # its ends, in a knot before the egg
    p = np.array([math.sin(-0.75) * 2.72, -math.cos(-0.75) * 2.72, 0.6])
    out.append(ball(tuple(p), 0.16, "yarn", "#b3201a", 10, (2, 1)))
    for s in (-1, 1):
        k = np.linspace(0.25, TAU - 0.25, 14)
        out.append(tube(p + np.stack([s * (0.3 - 0.3 * np.cos(k)), 0.0 * k, 0.16 * np.sin(k)], -1), 0.05, "yarn", 6, (5, 1), "#c8321f"))
        out += [q.move(Matrix.Translation(p + [s * 0.08, -0.06, -0.05]) @ Matrix.Rotation(math.radians(-62), 4, "X") @ Matrix.Rotation(s * 0.3, 4, "Y")) for q in tassel((0, 0, 0), 0.4, "#c8321f", 3 + s, 22)]
    return out


MATERIALS["coin"] = lambda: C.material("coin", rough=0.42, metal=1.0)


# ---------------------------------------------------------------- small things

def square_glasses():
    """Thick frames of brown horn."""
    wire, glass, ends = [], [], []
    for s in (-1, 1):
        c, nrm = on_egg(s * EYE[0] * 1.06, EYE[1] + 0.1, 0.25)
        n = np.array([nrm[0] * 0.6, nrm[1], nrm[2] + 0.12])
        n /= np.linalg.norm(n)
        side = np.cross([0, 0, 1.0], n)
        side /= np.linalg.norm(side)
        up = np.cross(n, side)
        if side[0] < 0:
            side = -side
        a = circle(48)
        sq = lambda v: np.sign(v) * np.abs(v) ** 0.55
        ring = lambda k, d: c + n * d + k * (0.72 * sq(np.cos(a))[:, None] * side + (0.56 * sq(np.sin(a)) + 0.06 * (np.sin(a) > 0) * np.cos(a) * s)[:, None] * up)
        horn = np.repeat((blend("#3a1c0e", "#8a4a1e", 0.5 + 0.5 * np.sin(a * 5 + s) * np.sin(a * 3)) ** 2.2), 8, 0)
        g = tube(ring(1, 0), 0.1, "horn", 8, closed=True, up=np.repeat(n[None], 48, 0), flat=0.6)
        g.tint = horn.copy()
        wire.append(g)
        glass.append(grid([ring(k, 0.05 * (1 - k * k)) for k in (0.98, 0.66, 0.33, 0.04)], "glass", cap1=True))
        ends.append(c - s * side * 0.72)
        ear = np.linspace(s * (EYE[0] * 1.06 + 0.42), s * 1.75, 14)
        k = np.linspace(0, 1, 14)
        leg = np.array([on_egg(x, EYE[1] + 0.3 + 0.05 * q, 0.07 + 0.22 * (1 - q))[0] for q, x in zip(k, ear)])
        wire.append(tube(np.vstack([c + s * side * 0.74 + up * 0.25, leg]), 0.07, "horn", 7, tint="#4a2512"))
    t = np.linspace(0, 1, 9)
    wire.append(tube(ends[0] + (ends[1] - ends[0]) * t[:, None] + np.sin(t * math.pi)[:, None] * [0, -0.08, 0.08] + [0, 0, 0.1], 0.08, "horn", 8, tint="#5a2f16"))
    return {"glasses": wire, "lenses": glass}


MATERIALS["horn"] = lambda: C.material("horn", rough=0.18, coat=0.6)


def moustache(tint="#e9e4d8"):
    """Two long wings of wool under where a nose would be."""
    rng, out = np.random.default_rng(51), []
    for s in (-1, 1):
        k = np.linspace(0, 1, 13)
        lon, z = s * (0.03 + 0.52 * k), 2.4 + 0.07 * np.sin(k * math.pi) - 0.2 * k + 0.3 * k ** 4
        p, n = on_egg(lon, z, 0.09)
        out.append(tube(p, 0.21 * np.sin(math.pi * (0.16 + 0.82 * k)) ** 0.8, "felt", 8, (2, 0.6), tint, up=n, flat=0.75))
        i = rng.uniform(0, 0.97, 300)
        at = lambda q: np.stack([np.interp(q, k, p[:, c]) for c in range(3)], 1)
        nn = np.stack([np.interp(i, k, n[:, c]) for c in range(3)], 1)
        base = at(i) + nn * 0.08 + np.array([0, 0, 1]) * (rng.uniform(-0.12, 0.1, 300) * np.sin(math.pi * (0.16 + 0.82 * i)))[:, None]
        tip = base + (at(np.clip(i + 0.06, 0, 1)) - at(np.clip(i - 0.06, 0, 1))) * rng.uniform(1.2, 2.2, (300, 1)) + nn * 0.05 - [0, 0, 0.02]
        h = strands(base, tip, 0.06, "hair", tint, rng, 0.1, normals=nn)
        h.n, h.ao = np.repeat(nn, 3, 0), np.tile([0.85, 0.85, 1.0], 300)
        out.append(h)
    return out


def black_brows():
    return {"brow" + k: C.tuft_brow(s, EYE, "#17110f", 0.74, 0.8, -0.16, 0.16, 3, "felt", 90) for s, k in ((-1, "L"), (1, "R"))}


def rouge():
    """Two round cheeks, as on a doll for the new year."""
    out = []
    for s in (-1, 1):
        u = np.linspace(-1, 1, 9)
        p = [[on_egg(s * 0.68 + 0.27 * a, 2.44 + 0.52 * b, 0.014)[0] for a in u] for b in u]
        out.append(grid(p, "rouge", closed=False))
    return out


def necklace(z0, off, drop=0.34):
    """A line round the neck that hangs lower in front. Gives points and where it is lowest."""
    l = (circle(64) + math.pi) % TAU - math.pi
    z = z0 - drop * np.exp(-(l / 0.7) ** 2)
    return on_egg(l, z, off)


def lock_edge(a):
    """How far the edge of the lock is from its middle, in each direction: a cloud of five lobes, flat below."""
    return 1 + 0.085 * np.abs(np.cos(a * 2.5)) ** 0.8 - 0.05 * np.exp(-((np.abs((a + math.pi) % TAU - math.pi) - math.pi) / 0.5) ** 2)


def locket():
    """The face of the silver lock: a long life in four signs, flowers beside them, a ground of fine rings; dark where it is cut."""
    w, h = 1300, 975
    o = [f'<rect width="{w}" height="{h}" fill="#fff"/>']
    for y in range(20, h, 34):
        for x in range(20 + (y // 34 % 2) * 17, w, 34):
            o.append(f'<circle cx="{x}" cy="{y}" r="9" fill="none" stroke="#9a9a9a" stroke-width="4"/>')
    o.append('<rect x="395" y="205" width="510" height="565" rx="70" fill="#fff" stroke="#3a3a3a" stroke-width="15"/>')
    for x, y, sign in ((650, 445, "长命"), (650, 695, "百岁")):
        o.append(f'<text x="{x}" y="{y}" text-anchor="middle" font-family="Noto Serif SC" font-weight="900" font-size="225" fill="#111">{sign}</text>')
    for x in (255, 1045):
        for i in range(8):
            o.append(f'<path transform="translate({x} 490) rotate({i * 45})" d="M0 -26C52 -60 44 -128 0 -150C-44 -128 -52 -60 0 -26Z" fill="#fff" stroke="#222" stroke-width="13"/>')
        o.append(f'<circle cx="{x}" cy="490" r="25" fill="#fff" stroke="#222" stroke-width="12"/>')
    o.append('<path d="M430 150Q650 60 870 150M470 840Q650 905 830 840" fill="none" stroke="#333" stroke-width="15" stroke-linecap="round"/>')
    return C.grab(bpy.data.images.load(E.rasterise("locket", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{"".join(o)}</svg>', 1024)))[..., 0].astype(float)


def locket_material():
    def make():
        cut = locket()
        return C.picture("locket", C.blend("#57534d", "#dfdbd1", cut)), C.picture("locket-n", C.normal_from(cut, 2.2), colour=False)
    c, n = C.once("pic-locket", make)
    return C.material("locket", c, n, rough=0.52, metal=0.85)


def lucky_lock():
    """A silver lock for a long life, on a ring, with three bells."""
    out = []
    p, n = necklace(2.12, 0.13, 0.1)
    out.append(tube(p, 0.075, "silver", 8, tint="#dcd8cf", closed=True))
    m = spot(0, 1.56, 0.2) @ Matrix.Diagonal((1.42, 1.3, 1.5, 1))
    a = circle(64)
    # the shape of a cloud; its face is engraved, which is a picture
    c, s = np.sin(a), np.cos(a)
    q = lock_edge(a)
    outline = lambda k, y: np.stack([c * 0.54 * q * k, np.full(64, y), s * 0.37 * q * k], -1)
    out.append(grid([outline(0.9, -0.07), outline(1, -0.02), outline(1, 0.03), outline(0.95, 0.07), outline(0.9, 0.07), outline(0.87, 0.045)], "silver", tint="#dcd8cf").move(m))
    face = [outline(k, 0.045 + 0.03 * (1 - k * k)) for k in (0.88, 0.6, 0.3, 0.02)]
    out.append(grid(face, "locket", uvs=[[(0.5 - p[i % 64][0] / 1.3, 0.5 + p[i % 64][2] / 0.975) for i in range(65)] for p in face], cap1=False).move(m))
    for x in (-0.26, 0, 0.26):
        top = np.array(m @ Vector((x, 0.0, -0.3)))
        out.append(tube([top, top - [0, -0.0, 0.14]], 0.022, "silver", 5, tint="#dfe0e2"))
        out.append(ball(tuple(top - [0, 0.0, 0.2]), 0.085, "silver", "#e6e7ea", 10))
    for s_ in (-1, 1):
        q = np.array(m @ Vector((s_ * 0.44, 0.0, 0.2)))
        e, _ = on_egg(s_ * 0.36, 2.03, 0.14)
        out.append(tube([q, (q + e) / 2 + [0, -0.03, 0], e], 0.03, "silver", 6, tint="#dfe0e2"))
    return out


def bell():
    """A red cord and a brass bell, so that one hears who comes."""
    p, n = necklace(2.1, 0.1, 0.12)
    out = [tube(p, 0.085, "yarn", 8, (30, 1), "#b3201a", closed=True)]
    c, nn = on_egg(0, 1.64, 0.44)
    m = Matrix.Translation(c)
    a = np.linspace(0.06, math.pi - 0.06, 15)
    out.append(lathe([(0.34 * math.sin(t) * (1 + 0.03 * (abs(t - 1.75) < 0.12)), -0.34 * math.cos(t)) for t in a], "gilt", 28, tint="#e8b54a", cap0=True, cap1=True).move(m))
    for dz in (-0.05, 0.05):
        out.append(tube(round_(0.345, dz, 28), 0.028, "gilt", 6, tint="#d9a33a", closed=True).move(m))
    out.append(ball((0, 0, 0), 1, "matte", "#1d120a", 12).move(m @ Matrix.Translation((0, -0.285, -0.17)) @ Matrix.Diagonal((0.16, 0.05, 0.035, 1))))
    for s in (-1, 1):
        out.append(ball((0, 0, 0), 0.05, "matte", "#1d120a", 10).move(m @ Matrix.Translation((s * 0.15, -0.265, -0.17))))
    k = circle(14)
    out.append(tube(np.stack([0 * k, np.cos(k) * 0.07, 0.38 + np.sin(k) * 0.09], -1), 0.03, "gilt", 6, tint="#e8b54a", closed=True).move(m))
    for s in (-1, 1):  # the bow it hangs from
        k = np.linspace(0.2, TAU - 0.2, 14)
        out.append(tube(np.array(c) + np.stack([s * (0.26 - 0.26 * np.cos(k)), 0.06 + 0.05 * np.sin(k), 0.46 + 0.13 * np.sin(k)], -1), 0.055, "yarn", 6, (5, 1), "#c8321f"))
    return out


def beads():
    """Dark wood, polished by counting; one of jade."""
    p, n = necklace(2.12, 0.15, 0.3)
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([p, p[:1]]), axis=0), axis=1))])
    count = 34
    out = []
    for i in range(count):
        d = i / count * length[-1]
        q = np.array([np.interp(d, length, np.append(p[:, c], p[0, c])) for c in range(3)])
        front = i == 0
        out.append(ball(tuple(q), 0.22 if front else 0.175, "glaze" if front else "wood", "#3f9a70" if front else "#8a4a30", 14, (0.6, 0.3)))
    lo, _ = on_egg(0, 1.55, 0.24)
    return out + tassel(lo + [0, -0.08, 0.1], 0.5, "#b3201a", 8, 30)


def bow_tie():
    """For the spring gala of the village."""
    p, n = necklace(2.0, 0.07, 0.1)
    out = [tube(p, 0.13, "cotton", 7, (12, 0.5), "#1f1b22", closed=True, up=n, flat=0.35)]
    m = spot(0, 1.86, 0.15)
    for s in (-1, 1):
        rows, uvs = [], []
        for k in np.linspace(0, 1, 11):
            a = circle(24)
            h = 0.12 + 0.4 * k ** 0.8
            fold = 1 + 0.16 * np.cos(a * 4) * (1 - k)
            t = 0.1 + 0.07 * math.sin(k * math.pi) - 0.03 * k
            rows.append(np.stack([np.full(24, s * (0.08 + 0.9 * k)) + 0.07 * s * np.cos(a) ** 2 * k, np.sin(a) * t * fold - 0.14 * k * k, np.cos(a) * h * fold], -1))
        out.append(grid(rows, "brocade", (0.7, 0.45), flip=s < 0, cap1=True).move(m))
    out.append(ball((0, 0, 0), 1, "brocade", "#d8c8c8", 14, (0.4, 0.3)).move(m @ Matrix.Translation((0, 0.06, 0)) @ Matrix.Diagonal((0.17, 0.15, 0.2, 1))))
    return out


def ear_flower():
    m = spot(1.2, 3.3, 0.42, 0.3)
    out = [p.move(m) for p in peony(0.78, "#f7c9c4", "#c9304a", 7, ((0.2, 5, 0.55), (0.5, 6, 0.75), (1.0, 8, 1.0)))]
    for a in (1.9, 2.6, -2.3):
        out.append(leaf(0.85, 0.27, bend=0.12).move(spot(1.2, 3.3, 0.26) @ Matrix.Rotation(a, 4, "Y") @ Matrix.Translation((0, 0, 0.25))))
    return out


def brush():
    """For the accounts, with ink still on it."""
    c = lambda r, x: np.stack([np.full(12, x), r * np.cos(circle(12)), r * np.sin(circle(12))], -1)
    shaft = grid([c(0.085, -1.25), c(0.09, -0.6), c(0.085, 0.55)], "paint", tint="#b98544", cap0=True)
    ring = grid([c(0.085, 0.5), c(0.125, 0.55), c(0.125, 0.78), c(0.11, 0.8)], "paint", tint="#241a16")
    hair = grid([c(0.11, 0.78), c(0.15, 0.95), c(0.13, 1.15), c(0.07, 1.35), c(0.008, 1.52)], "yarn", (1, 1), "#efe6d2", cap1=True)
    hair.tint[24:] = lin("#1a1719")
    loop = tube(np.stack([-1.33 + 0.1 * np.cos(circle(12)), 0 * circle(12), 0.1 * np.sin(circle(12))], -1), 0.022, "yarn", 5, (3, 1), "#b3201a", closed=True)
    return C.by_ear([shaft, ring, hair, loop], size=1.4)


def onion():
    """Straight from the market."""
    k = np.linspace(0, 1, 12)
    x = -1.0 + 1.75 * k
    stalk = tube(np.stack([x, 0 * k, 0 * k], -1), 0.12 + 0.05 * np.exp(-((k - 0.0) / 0.12) ** 2), "leaf", 10)
    stalk.tint = np.vstack([np.repeat(lin("#f4f3e2") + (lin("#86b04a") - lin("#f4f3e2")) * np.clip((k - 0.35) / 0.5, 0, 1)[:, None], 10, 0), np.repeat([lin("#f4f3e2"), lin("#86b04a")], 1, 0)])
    out = [stalk]
    for dy, dz, L in ((0.0, 0.5, 1.0), (-0.5, 0.05, 1.15), (0.4, -0.1, 0.9), (-0.15, -0.5, 0.85)):
        t = np.linspace(0, 1, 9)
        p = np.stack([0.66 + L * t, dy * t ** 1.5, dz * t ** 1.4], -1)
        g = tube(p, 0.095 * (1 - 0.85 * t ** 2), "leaf", 8)
        g.tint = np.vstack([np.repeat(lin("#7dab45") + (lin("#3c7a33") - lin("#7dab45")) * t[:, None], 8, 0), lin("#3c7a33")[None], lin("#3c7a33")[None]])
        out.append(g)
    rng = np.random.default_rng(2)
    for _ in range(14):
        d = np.array([-1, rng.normal() * 0.6, rng.normal() * 0.6])
        t = np.linspace(0, 1, 5)[:, None]
        out.append(tube(np.array([-1.02, 0, 0]) + d * t * 0.34 + rng.normal(size=3) * 0.05 * t ** 2, 0.014, "leaf", 4, tint="#e5dcc0"))
    return C.by_ear(out, tilt=-28, size=1.12)


# ---------------------------------------------------------------- the list

white_brows = lambda: {"brow" + k: C.tuft_brow(s, EYE, "#f4efe4", 0.62, 0.95, 0.12, 0.125, 1) for s, k in ((-1, "L"), (1, "R"))}
straw_brows = lambda: {"brow" + k: C.tuft_brow(s, EYE, "#b9a06a", 0.5, 0.64, 0.06, 0.075, 5, "felt", 0) for s, k in ((-1, "L"), (1, "R"))}
wire_glasses = lambda: dict(zip(("glasses", "lenses"), C.glasses(EYE)))

PARTS = {
    **{f"h{i + 1}": f for i, f in enumerate((C.scholar_cap, C.straw_hat, C.sprout, C.hair_bun, C.paper_hat, lambda: C.bobble_hat("#b23a26", "#efe3ca", "#2c5f6b"), C.crust, C.jar_lid,
                                             tiger_hat, chef_hat, lotus_leaf, melon_hat, fur_hat, steamer_hat, flower_wreath, chick))},
    **{f"b{i + 1}": (lambda k: lambda: C.ring_cup(k))(i) for i in range(8)},
    **{f"b{i + 9}": f for i, f in enumerate((steamer_base, mooncake, ingot, lotus_base, bamboo_base, cushion, rice_bowl, coins))},
    "g1": wire_glasses, "g2": square_glasses,
    "f1": white_brows, "f2": straw_brows, "f3": black_brows, "f4": moustache, "f5": rouge,
    "n1": lambda: C.scarf("#d08a22", "#f2e6c8"), "n2": lucky_lock, "n3": bell, "n4": beads, "n5": bow_tie, "n6": lambda: C.scarf("#a8281f", "#efe3ca"),
    "e1": C.pencil, "e2": ear_flower, "e3": brush, "e4": onion,
}
for _c in COLLECTIONS:
    PARTS.update(_c.PARTS)
SHELLS = [f"s{i}" for i in range(8 + len(NEW_SHELLS))]
# the eight players, as in src/looks.ts
SETS = ["s0h1b1g1f1", "s1h2b2", "s2h3b3n1", "s3h4b4", "s4h5b5e1", "s5h6b6", "s6h7b7f2", "s7h8b8"]


def pieces_of(key):
    p = PARTS[key]()
    return p if isinstance(p, dict) else {{"h": "hat", "b": "base", "n": "neck", "e": "ear", "f": "face"}[key[0]]: p}


def split(look):
    """s5h9b9 -> s5, h9, b9"""
    import re
    return re.findall(r"[a-z]\d+", look)


def built(called, name, pieces, pivot=None, sharp=None):
    """Tint and shade are kept with the object, whatever Blender calls it."""
    ob = C.build(called, pieces, pivot=pivot, sharp=sharp)
    C.TINTS[ob.name], C.AO[ob.name] = C.TINTS[called], C.AO[called]
    ob["part"] = name
    return ob


def make(key):
    """The objects of a part, by their names. What swings comes with the point that it hangs from."""
    out = {}
    for name, pieces in pieces_of(key).items():
        pivot = None
        if name.startswith("swing"):
            pieces, at = pieces
            pivot = Matrix.Translation(Vector(at))
            hangs = [round(float(v), 4) for v in (at[0], at[2], -at[1])]  # as in the file, where y is up
        if name.startswith("brow"):
            pivot = Matrix.Translation(on_egg((-1 if name[-1] == "L" else 1) * EYE[0], EYE[1] + 0.6, 0.05)[0])
        out[name] = built(f"{key}_{name}", name, pieces, pivot, 40 if key in ("e1", "b16") else None)
        if name.startswith("swing"):
            out[name]["at"] = hangs
    return out


def shell(i, name=None):
    ob = built(name or f"s{i}_shell", "shell", [C.shell_piece(f"shell{i}")])
    eyes = {}
    for s, k in ((-1, "L"), (1, "R")):
        pieces, m = C.eye(i, s)
        eyes["eye" + k] = built(f"s{i}_eye{k}", "eye" + k, pieces, m)
    return {"shell": ob, **eyes}


C.IVORY.update({12}, *(c.IVORY for c in COLLECTIONS))


# ---------------------------------------------------------------- a look at it

def studio(samples, sky=0.55):
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.render.image_settings.file_format = "PNG"
    E.world(scene, "symmetrical_garden_02", sky, 120)
    sun = E.lamp("SUN", "sun", 3.0, (1.0, 0.92, 0.8), angle=math.radians(5))
    sun.location = (-5, -4.5, 6)
    E.aim(sun)
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.sensor_fit = "VERTICAL"
    cam.data.clip_end = 1000
    return scene, sun, cam


def sheet(what, opt):
    """Parts on an egg, or whole eggs, side by side."""
    on = opt.get("--on", "s5")
    looks = what.split("+") if "+" in what or len(split(what.split(",")[0])) > 1 else [k if k[0] == "s" else on + k + ("" if k[0] == "b" else "b6") for k in what.split(",")]
    scene, sun, cam = studio(int(opt.get("--samples", 48)))
    cols = int(opt.get("--cols", min(4, len(looks))))
    rows = -(-len(looks) // cols)
    wide, high = 8.4, float(opt.get("--high", 9.2))
    tilt = math.radians(float(opt.get("--pitch", 14)))
    for k, look in enumerate(looks):
        root = bpy.data.objects.new(look, None)
        scene.collection.objects.link(root)
        every = {}
        for key in split(look):
            every.update({key + n: o for n, o in (shell(int(key[1:])) if key[0] == "s" else make(key)).items()})
        for n, o in every.items():
            paint(o, np.ones(len(o.data.vertices)))
            w = o.matrix_world.copy()
            o.parent = root
            o.matrix_world = w
        root.location = ((k % cols - (cols - 1) / 2) * wide, 0, ((rows - 1) / 2 - k // cols) * high * 1.0)
        root.rotation_euler.z = math.radians(float(opt.get("--turn", -14)))
        bpy.ops.mesh.primitive_plane_add(size=1, location=(root.location.x, 1.0, root.location.z))
        t = bpy.context.object
        t.scale = (wide, 9, 1)
        t.visible_shadow = False
        m = C.once("sheet-table", lambda: E.Mat("table"))
        if not t.data.materials:
            if not m.out.inputs["Surface"].links:
                m.shell(Base_Color=m.ramp(m.noise(0.5, 6, 0.7, 2), [(0.3, "#6b4a32"), (0.7, "#8a6345")]), Roughness=0.5)
            t.data.materials.append(m.m)
    mid = Vector((0, 0, float(opt.get("--mid", 3.5))))
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.ortho_scale = cols * wide
    cam.location = mid + Vector((0, -math.cos(tilt), math.sin(tilt))) * 60
    E.aim(cam, mid)
    w = int(opt.get("--size", 480))
    scene.render.resolution_x, scene.render.resolution_y = w * cols, int(w * high / wide * rows)
    scene.render.filepath = opt.get("--out", os.path.join(E.WORK, "sheet.png"))
    bpy.ops.render.render(write_still=True)


def paint(ob, ao):
    """Tint times shade into the vertex colours."""
    px = np.ones((len(ob.data.vertices), 4), np.float32)
    px[:, :3] = np.clip(C.TINTS[ob.name] * np.stack([ao ** 0.88, ao, ao ** 1.1], -1), 0, 1)
    ob.data.color_attributes["Col"].data.foreach_set("color", px.ravel())


# ---------------------------------------------------------------- files

MODELS = os.path.join(E.ROOT, "src", "assets", "parts")
LOOKS = os.path.join(E.ROOT, "src", "assets", "looks")


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def sky(ob, others=(), samples=96):
    """How much sky each point of a mesh sees beside these others."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.world.light_settings.distance = 3.0
    for o in bpy.data.objects:
        o.hide_render = o is not ob and o not in others
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    buf = np.empty(len(ob.data.vertices) * 4, np.float32)
    ob.data.color_attributes["Col"].data.foreach_get("color", buf)
    return np.clip(buf.reshape(-1, 4)[:, 0], 0, 1) ** 0.8


ROUND, DOWN = 48, 25


def grid_of(egg, dim):
    """Values at the points of the shell as a small picture: round it, from behind, and from its top to its foot, in equal
    angles. So they do not depend on the order of the points, which packing changes."""
    from mathutils.kdtree import KDTree
    tree = KDTree(len(egg.data.vertices))
    for v in egg.data.vertices:
        tree.insert(v.co, v.index)
    tree.balance()
    out = []
    for j in range(DOWN):
        z = S * (1 + math.cos(math.pi * j / (DOWN - 1)))
        for i in range(ROUND):
            lon = (i / ROUND - 0.5) * TAU
            rad = float(egg_r(min(max(z, 1e-4), 2 * S - 1e-4)))
            near = tree.find_n(Vector((math.sin(lon) * rad, -math.cos(lon) * rad, z)), 4)
            w = [1 / (d + 0.02) ** 2 for *_, d in near]
            out.append(sum(dim[k] * q for (_, k, _), q in zip(near, w)) / sum(w))
    return base64.b64encode((np.clip(out, 0, 1) * 255).round().astype(np.uint8).tobytes()).decode()


def export(path, objects):
    for o in bpy.data.objects:
        o.hide_render = False
        o.select_set(o in objects)
    # cloth is shared by many parts and lies beside them as pictures
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True, export_extras=True, export_image_format="NONE",
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_cameras=False, export_lights=False)


def cloth(name, m):
    """The pictures of a material, each under the name by which src/scene/workshop.ts looks for it."""
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")

    def behind(socket, depth=0):
        for l in socket.links:
            if l.from_node.type == "TEX_IMAGE":
                return l.from_node.image
            if depth < 3:
                for i in l.from_node.inputs:
                    got = behind(i, depth + 1)
                    if got:
                        return got
        return None

    for socket, mark, q in (("Base Color", "", 84), ("Normal", "-n", 72), ("Emission Color", "-e", 80), ("Metallic", "-m", 70)):
        img = behind(b.inputs[socket])
        if img:
            src = bpy.path.abspath(img.filepath_raw or img.filepath)
            subprocess.run(["cwebp", "-quiet", "-q", str(q), "-alpha_q", "90", "-m", "6", "-sharp_yuv", src, "-o", os.path.join(MODELS, f"{name}{mark}.webp")], check=True)


THIN = {"h14": 0.5, "h15": 0.72, "h16": 0.5, "h13": 0.55, "h9": 0.35, "b12": 0.6, "b15": 0.75, "b16": 0.4, "n2": 0.6, "n5": 0.75, "e1": 0.5, "e2": 0.72, "e3": 0.5, "f4": 0.6, "h11": 0.4}
for _c in COLLECTIONS:
    THIN.update(_c.THIN)


def models(keys):
    os.makedirs(MODELS, exist_ok=True)
    raw = os.path.join(E.WORK, "parts")
    os.makedirs(raw, exist_ok=True)
    used = set()
    if not keys or "shell" in keys:
        # one shell for all, and a crumb of every material it may have
        body = shell(4, "shell")
        for n, o in body.items():
            paint(o, np.ones(len(o.data.vertices)))
            o.name = n
        for n, o in list(shell(6, "other").items())[1:]:
            paint(o, np.ones(len(o.data.vertices)))
            o.name = "ivory" + n[3:]
            o["part"] = o.name
            body[o.name] = o
        # all eyes in one size, which is then made that of the shell
        for n, o in body.items():
            if n != "shell":
                k = 0.33 / C.EYE_SIZE[4 if n.startswith("eye") else 6]
                for v in o.data.vertices:
                    v.co *= k
        decal = built("cracks", "cracks", [C.shell_piece("cracks", 0.012)])
        paint(decal, np.ones(len(decal.data.vertices)))
        crumbs = []
        for i in range(len(SHELLS)):
            c = built(f"crumb{i}", f"crumb{i}", [C.Piece([(0, 0, 0), (0.001, 0, 0), (0, 0, 0.001)], [[0, 1, 2]], [(0, 0), (1, 0), (0, 1)], f"shell{i}")])
            paint(c, np.ones(3))
            c["eye"], c["ivory"] = C.EYE_SIZE.get(i, 0.33), i in C.IVORY
            crumbs.append(c)
        bpy.data.objects.remove(next(o for o in bpy.data.objects if o.name.startswith("other")))
        export(os.path.join(raw, "shell.glb"), [*body.values(), decal, *crumbs])
        used |= {f"shell{i}" for i in range(len(SHELLS))} | {"cracks", "bead"}
    for key in keys or PARTS:
        if key == "shell":
            continue
        clear()
        egg = built("shell", "shell", [C.shell_piece("matte")])
        parts = make(key)
        every = [egg, *parts.values()]
        for n, o in parts.items():
            if n == "lenses" or key == "f5":
                ao = np.ones(len(o.data.vertices))
            else:
                ao = sky(o, every)
                own = C.AO[o.name]
                ao = np.where(np.isnan(own), ao, own)
                # what is thin or lies close together would be as dark as its dark side
                ao = THIN.get(key, 0.15) + (1 - THIN.get(key, 0.15)) * ao
            paint(o, ao)
        # what the part keeps from the shell: clear glass and paint keep nothing
        casts = [o for n, o in parts.items() if n != "lenses" and key != "f5"]
        dim = sky(egg, casts) / np.maximum(sky(egg), 0.05) if casts else np.ones(len(egg.data.vertices))
        first = next(iter(parts.values()))
        first["shade"] = grid_of(egg, dim)
        used |= {m.name for o in parts.values() for m in o.data.materials}
        export(os.path.join(raw, f"{key}.glb"), list(parts.values()))
        print("DONE", key, sum(len(p.vertices) - 2 for o in parts.values() for p in o.data.polygons), "triangles")
    for name in sorted(used):
        cloth(name, MATERIALS[name]())


def pictures(keys, opt):
    """One layer for each part, all from one camera, to be laid one upon the other. What the shell hides is left out, and the
    shadow that a part throws on the shell comes along with it."""
    os.makedirs(LOOKS, exist_ok=True)
    size = int(opt.get("--size", 512))
    scene, sun, cam = studio(int(opt.get("--samples", 72)), 0.8)
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.resolution_x = scene.render.resolution_y = size
    sun.data.energy = 3.6
    bpy.ops.mesh.primitive_plane_add(size=400)
    table = bpy.context.object
    m = E.Mat("table")
    m.shell(Base_Color=m.ramp(m.noise(0.5, 6, 0.7, 2), [(0.3, "#6b4a32"), (0.7, "#8a6345")]), Roughness=0.5)
    table.data.materials.append(m.m)
    table.visible_camera = False
    stay = {table, sun, cam}
    tilt, mid = math.radians(12), Vector((0, 0, 3.72))
    cam.data.angle = math.radians(14)
    cam.location = mid + Vector((0, -math.cos(tilt), math.sin(tilt))) * 4.65 / math.tan(math.radians(7))
    E.aim(cam, mid)
    grey = E.Mat("grey")
    grey.shell(Base_Color=(0.6, 0.6, 0.6, 1), Roughness=1.0)

    def shoot(name):
        path = os.path.join(E.WORK, f"look-{name}.png")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path)
        px = C.grab(img).astype(float)
        bpy.data.images.remove(img)
        return px

    def keep(name, px):
        img = bpy.data.images.new("out", size, size, alpha=True)
        img.alpha_mode = "STRAIGHT"
        img.pixels.foreach_set(px.astype(np.float32).ravel())
        path = os.path.join(E.WORK, f"look-{name}-out.png")
        img.filepath_raw, img.file_format = path, "PNG"
        img.save()
        bpy.data.images.remove(img)
        subprocess.run(["cwebp", "-quiet", "-q", "84", "-alpha_q", "92", "-m", "6", "-sharp_yuv", path, "-o", os.path.join(E.ROOT, "src", "assets", "eggs", f"{name[3:]}.webp") if name.startswith("set") else os.path.join(LOOKS, f"{name}.webp")], check=True)
        print("DONE", name, flush=True)

    def turned(objects):
        root = bpy.data.objects.new("root", None)
        scene.collection.objects.link(root)
        for o in objects:
            w = o.matrix_world.copy()
            o.parent = root
            o.matrix_world = w
        root.rotation_euler.z = math.radians(-10)

    def wipe():
        for o in list(bpy.data.objects):
            if o not in stay:
                bpy.data.objects.remove(o)

    bare = None
    for key in keys or [*(f"set{i}" for i in range(8)), *SHELLS, "gold", "cracked", *PARTS]:
        wipe()
        if key.startswith("set"):  # one of the eight, whole
            names = split(SETS[int(key[3:])])
            every = [*shell(int(names[0][1:])).values(), *(o for n in names[1:] for o in make(n).values())]
            for o in every:
                paint(o, np.ones(len(o.data.vertices)))
            turned(every)
            keep(key, shoot(key))
            continue
        if key[0] == "s" or key == "gold":
            every = shell(5 if key == "gold" else int(key[1:]))
            for o in every.values():
                paint(o, np.ones(len(o.data.vertices)))
            if key == "gold":
                g = E.Mat("gold")
                g.shell(Base_Color=(1.0, 0.7, 0.3, 1), Metallic=1.0, Roughness=0.22)
                every["shell"].data.materials[0] = g.m
                E.world(scene, "studio_small_09", 1.3, 200)
            turned(every.values())
            keep(key, shoot(key))
            if key == "gold":
                E.world(scene, "symmetrical_garden_02", 0.8, 120)
            continue
        if key == "cracked":
            o = built("cracks", "cracks", [C.shell_piece("cracks", 0.012)])
            paint(o, np.ones(len(o.data.vertices)))
            E.world(scene, "symmetrical_garden_02", 0.55, 120)
            # the eyes do not crack
            eyes = [v for k, v in shell(6).items() if k != "shell"]
            for e in eyes:
                e.is_holdout = True
            bpy.data.objects.remove(next(x for x in bpy.data.objects if x.name.startswith("s6_shell")))
            turned([o, *eyes])
            keep(key, shoot(key))
            E.world(scene, "symmetrical_garden_02", 0.8, 120)
            continue
        egg = built("shell", "shell", [C.shell_piece("matte")])
        egg.data.materials[0] = grey.m
        parts = make(key)
        for o in parts.values():
            paint(o, np.ones(len(o.data.vertices)))
        turned([egg, *parts.values()])
        egg.is_holdout = True
        own = shoot(key)
        egg.is_holdout = False
        if key != "f5":
            for o in parts.values():
                o.visible_camera = False
            under = shoot(key + "-under")
            for o in parts.values():
                o.hide_render = True
            if bare is None:
                bare = shoot("bare")
            on = bare[..., 3] > 0.5
            lum = lambda p: p[..., :3].mean(-1)
            # pictures hold display values, and a dark film over them has to be as strong as the light is less
            dark = np.where(on, 1 - np.clip(lum(under) / np.maximum(lum(bare), 1e-3), 0, 1), 0)
            dark = np.clip((dark - 0.02) * 1.02, 0, 0.9)
            a = own[..., 3]
            alpha = a + dark * (1 - a)
            own[..., :3] = own[..., :3] * (a / np.maximum(alpha, 1e-4))[..., None] + np.array([0.07, 0.025, 0.01]) * (dark * (1 - a) / np.maximum(alpha, 1e-4))[..., None]
            own[..., 3] = alpha
        keep(key, own)


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    rest = [a for i, a in enumerate(args) if not a.startswith("--") and not (i and args[i - 1].startswith("--"))]
    opt = {a: args[i + 1] for i, a in enumerate(args) if a.startswith("--")}
    C.setup()
    keys = rest[1].split(",") if len(rest) > 1 else []
    if rest[0] == "sheet":
        sheet(rest[1], opt)
    elif rest[0] == "models":
        models(keys)
    elif rest[0] == "pictures":
        pictures(keys, opt)


if __name__ == "__main__":
    main()
