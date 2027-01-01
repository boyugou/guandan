"""The eight players: real eggs with tiny hand-made things on. Writes src/assets/world/eggs.glb.

  blender -b -P art/characters.py -- [--only 0,3] [--out file.glb] [--fast 1]

1 unit is 1 cm. In the file y is up and every character looks along +z.
Shells are baked from the materials of eggs.py; cloth, wool, straw and paper are
small repeating pictures made here with numpy. Contact shade is in the vertex colours.
"""
import json
import math
import os
import random
import struct
import sys

sys.dont_write_bytecode = True
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eggs as E

S = 2.85  # half the height of an egg
TAU = 2 * math.pi
WORK = E.WORK


# ---------------------------------------------------------------- the egg as a place to put things

def egg_r(z):
    """Radius at height z above the table, pointed end up."""
    return S * E.radius(np.clip(np.asarray(z, float) / S - 1, -1, 1))


def on_egg(lon, z, off=0.0):
    """Points `off` above the shell. lon 0 is the face, growing to the viewer's right."""
    lon, z, off = np.broadcast_arrays(*(np.asarray(v, float) for v in (lon, z, off)))
    zc = np.clip(z, 1e-4, 2 * S - 1e-4)
    r = egg_r(zc)
    dr = (egg_r(zc + 1e-3) - egg_r(zc - 1e-3)) / 2e-3
    n = np.stack([np.sin(lon), -np.cos(lon), -dr], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return np.stack([np.sin(lon) * r, -np.cos(lon) * r, zc], -1) + n * off[..., None], n


# ---------------------------------------------------------------- mesh pieces

class Piece:
    def __init__(self, verts, faces, uvs, mat, tint="#ffffff", smooth=True):
        self.v = np.asarray(verts, float)
        self.f = faces
        self.uv = uvs  # one (u, v) per corner, face by face
        self.mat = mat
        t = np.array(E.lin(tint)[:3]) if isinstance(tint, str) else np.asarray(tint, float)
        self.tint = np.broadcast_to(t, self.v.shape).copy()
        self.smooth = smooth
        self.n = None  # normals of its own, for fibres that should shade like the ball they make
        self.ao = None  # shade of its own, where a bake on single triangles would be wrong

    def move(self, m):
        m = np.array(m)
        if self.n is not None:
            self.n = self.n @ np.linalg.inv(m[:3, :3])
        self.v = self.v @ m[:3, :3].T + m[:3, 3]
        return self


def grid(points, mat, uv=(1, 1), tint="#ffffff", closed=True, cap0=False, cap1=False, smooth=True, uvs=None, flip=False):
    """points[row][column]; closed joins the last column to the first. Rows are v."""
    p = np.asarray(points, float)
    nv, nu = p.shape[:2]
    cols = nu if closed else nu - 1
    faces, uvc = [], []
    for j in range(nv - 1):
        for i in range(cols):
            k = (i + 1) % nu
            f = [j * nu + i, j * nu + k, (j + 1) * nu + k, (j + 1) * nu + i]
            c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if flip:
                f, c = f[::-1], c[::-1]
            faces.append(f)
            for a, b in c:
                uvc.append(uvs[b][a] if uvs is not None else (a / cols * uv[0], b / (nv - 1) * uv[1]))
    verts = p.reshape(-1, 3)
    for cap, row in ((cap0, 0), (cap1, nv - 1)):
        if cap:
            verts = np.vstack([verts, p[row].mean(0)])
            m = len(verts) - 1
            for i in range(cols):
                f = [row * nu + (i + 1) % nu, row * nu + i, m]
                if (row != 0) != flip:
                    f = [f[1], f[0], m]
                faces.append(f)
                uvc += [((i + 1) / cols * uv[0], row / (nv - 1) * uv[1]), (i / cols * uv[0], row / (nv - 1) * uv[1]), ((i + .5) / cols * uv[0], row / (nv - 1) * uv[1])]
    return Piece(verts, faces, uvc, mat, tint, smooth)


def lathe(profile, mat, n=48, uv=(1, 1), tint="#ffffff", **kw):
    """Turned on the vertical axis; profile is (radius, height) from below to above on the outside."""
    a = np.arange(n) / n * TAU
    pts = [[(r * math.sin(t), -r * math.cos(t), z) for t in a] for r, z in profile]
    length = np.concatenate([[0], np.cumsum([math.hypot(b[0] - c[0], b[1] - c[1]) for b, c in zip(profile, profile[1:])])])
    length = length / length[-1] * uv[1]
    uvs = [[(i / n * uv[0], length[j]) for i in range(n + 1)] for j in range(len(profile))]
    return grid(pts, mat, tint=tint, uvs=uvs, **kw)


def tube(path, radius, mat, sides=6, uv=(1, 1), tint="#ffffff", closed=False, up=None, flat=1.0, caps=True, along=False):
    """A cord along a path. `up` gives the direction of the thin side when it is flat."""
    p = np.asarray(path, float)
    n = len(p)
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    rad = np.broadcast_to(np.asarray(radius, float), n)
    if up is None:
        v = np.zeros((n, 3))
        ref = np.array([0, 0, 1.0]) if abs(t[0][2]) < 0.9 else np.array([1.0, 0, 0])
        for i in range(n):
            ref = ref - t[i] * (ref @ t[i])
            ref /= max(np.linalg.norm(ref), 1e-9)
            v[i] = ref
    else:
        v = np.asarray(up, float)
        v = v - t * (v * t).sum(1, keepdims=True)
        v /= np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    w = np.cross(t, v)
    a = np.arange(sides) / sides * TAU
    ring = p[:, None] + rad[:, None, None] * (np.cos(a)[None, :, None] * w[:, None] + flat * np.sin(a)[None, :, None] * v[:, None])
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    if closed:
        ring = np.concatenate([ring, ring[:1]])
        length = np.append(length, length[-1] + np.linalg.norm(p[0] - p[-1]))
    length = length / length[-1]
    uvs = [[(length[j] * uv[0], i / sides * uv[1]) for i in range(sides + 1)] for j in range(len(ring))]
    if along:  # the picture's v follows the cord
        uvs = [[(v, u) for u, v in row] for row in uvs]
    g = grid(ring, mat, tint=tint, uvs=uvs, cap0=caps is True and not closed, cap1=bool(caps) and not closed, flip=True)
    if closed:  # weld the last ring onto the first
        last = (len(ring) - 1) * sides
        g.f = [[i - last if i >= last else i for i in f] for f in g.f]
        g.v, g.tint = g.v[:last], g.tint[:last]
    return g


def ball(centre, r, mat, tint="#ffffff", n=16, uv=(1, 1), squash=1.0):
    prof = [(r * math.sin(a), -r * squash * math.cos(a)) for a in np.linspace(0.02, math.pi - 0.02, n // 2 + 1)]
    return lathe(prof, mat, n, uv, tint, cap0=True, cap1=True).move(Matrix.Translation(centre))


def strands(roots, tips, width, mat, tint, rng, jitter=0.12):
    """One thin triangle for each loose fibre."""
    roots, tips = np.asarray(roots, float), np.asarray(tips, float)
    d = tips - roots
    side = np.cross(d, rng.normal(size=d.shape))
    side *= width / 2 / np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    v = np.stack([roots - side, roots + side, tips], 1).reshape(-1, 3)
    f = [[3 * i, 3 * i + 1, 3 * i + 2] for i in range(len(roots))]
    uv = [(0.2, 0.2), (0.24, 0.2), (0.22, 0.5)] * len(roots)
    p = Piece(v, f, uv, mat, tint)
    p.tint *= np.repeat(rng.uniform(1 - jitter, 1 + jitter, (len(roots), 1)), 3, 0)
    out = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    p.n = np.repeat(out, 3, 0)
    p.ao = np.tile([0.45, 0.45, 1.0], len(roots))
    return p


def build(name, pieces, parent=None, pivot=None, sharp=None):
    """One mesh object from pieces, one material slot for each material."""
    verts = np.concatenate([p.v for p in pieces])
    tint = np.concatenate([p.tint for p in pieces])
    faces, uvs, slots, smooth, mats, base = [], [], [], [], [], 0
    for p in pieces:
        if p.mat not in mats:
            mats.append(p.mat)
        for f in p.f:
            faces.append(tuple(int(i) + base for i in f))
            slots.append(mats.index(p.mat))
            smooth.append(p.smooth)
        uvs += list(p.uv)
        base += len(p.v)
    if pivot is not None:
        verts = (verts - np.array(pivot.translation)) @ np.array(pivot.to_3x3())
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], faces)
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.asarray(uvs, np.float32).ravel())
    for m in mats:
        me.materials.append(MATERIALS[m]())
    me.polygons.foreach_set("material_index", slots)
    me.polygons.foreach_set("use_smooth", smooth)
    if sharp:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    me.update()
    if any(p.n is not None for p in pieces):
        nrm = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("normal", nrm)
        nrm = nrm.reshape(-1, 3)
        at = 0
        for p in pieces:
            if p.n is not None:
                nrm[at:at + len(p.v)] = p.n / np.maximum(np.linalg.norm(p.n, axis=1, keepdims=True), 1e-9)
            at += len(p.v)
        me.normals_split_custom_set_from_vertices(nrm.tolist())
    AO[name] = np.concatenate([p.ao if p.ao is not None else np.full(len(p.v), np.nan) for p in pieces])
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = col
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if pivot is not None:
        ob.matrix_world = pivot
    TINTS[name] = tint
    return ob


TINTS, AO = {}, {}


# ---------------------------------------------------------------- small repeating pictures

def periodic(n, seed, low, high, angle=None, stretch=1.0, aspect=1):
    """Tileable noise with waves between `low` and `high` per picture, drawn out along an angle."""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.normal(size=(n, n)))
    ky, kx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing="ij")
    if angle is not None:
        c, s = math.cos(angle), math.sin(angle)
        kx, ky = (kx * c + ky * s) * stretch, -kx * s + ky * c
    k = np.hypot(kx, ky)
    f *= np.exp(-(k / high) ** 2) * (1 - np.exp(-(k / low) ** 2))
    x = np.real(np.fft.ifft2(f))
    return x / x.std()


def fibres(n, seed, density=8, thin=90, long=7):
    """Matted wool."""
    out = np.zeros((n, n))
    for i in range(density):
        out = np.maximum(out, periodic(n, seed + i, thin / 4, thin, math.pi * i / density + 0.1, long))
    out -= out.min()
    return out / out.max()


def normal_from(height, strength):
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def picture(name, rgb, colour=True, alpha=None):
    """Row 0 is v = 0. Values are display values (sRGB) for colours."""
    h, w = rgb.shape[:2]
    if rgb.ndim == 2:
        rgb = np.repeat(rgb[..., None], 3, -1)
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    if alpha is not None:
        px[..., 3] = np.clip(alpha, 0, 1)
    img = bpy.data.images.new(name, w, h, alpha=alpha is not None)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    img.alpha_mode = "CHANNEL_PACKED" if alpha is not None else "NONE"
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = os.path.join(WORK, f"tile-{name}.png")
    img.file_format = "PNG"
    img.save()
    return img


def grab(img):
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def hexrgb(c):
    return np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def blend(a, b, t):
    a, b = (hexrgb(c) if isinstance(c, str) else np.asarray(c, float) for c in (a, b))
    return a + (b - a) * np.clip(t, 0, 1)[..., None]


def knit_tile(n=512, count=6):
    """Stocking stitch: two slanted loops of plied yarn for each stitch."""
    y, x = np.mgrid[0:n, 0:n] / n * count
    x = x + 0.03 * periodic(n, 3, 1, 5)
    y = y + 0.03 * periodic(n, 4, 1, 5)
    h = np.zeros((n, n))
    for row in (-1, 0, 1):
        for side in (-1, 1):
            fx, fy = x - np.floor(x) - 0.5, y - np.floor(y) - row
            # from the foot in the middle up and outwards
            ax, ay, bx, by = side * 0.1, -0.22, side * 0.3, 0.98
            t = np.clip(((fx - ax) * (bx - ax) + (fy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
            bow = side * 0.06 * np.sin(t * math.pi)
            dx = fx - (ax + (bx - ax) * t) - bow
            dy = fy - (ay + (by - ay) * t)
            d = np.hypot(dx, dy) / (0.235 + 0.02 * np.sin(t * math.pi))
            body = np.sqrt(np.clip(1 - d * d, 0, 1)) * (0.72 + 0.28 * np.sin(np.clip(t * 1.15, 0, 1) * math.pi))
            ply = 0.5 + 0.5 * np.sin(TAU * (t * 3.2 + side * dx * 3.4))
            h = np.maximum(h, body * (0.86 + 0.14 * ply) - 0.0 * row)
    h += 0.07 * (fibres(n, 40, 8, 120, 6) - 0.3) * (h > 0.05)
    shade = 0.36 + 0.64 * np.clip(h, 0, 1) ** 0.75
    shade *= 0.95 + 0.05 * periodic(n, 9, 2, 9)
    return shade * 0.97, normal_from(h, n / count / 7.5)


def felt_tile(n=512):
    f = fibres(n, 70, 12, 130, 9)
    lump = periodic(n, 90, 2, 9)
    return 0.78 + 0.17 * f + 0.02 * lump, normal_from(f + 0.3 * lump, 2.4)


def straw_tile(n=512, rows=4, count=8):
    """Plaited straw braids sewn one above the other."""
    y, x = np.mgrid[0:n, 0:n] / n
    yy = y * rows
    row = np.floor(yy)
    fy = yy - row - 0.5
    u = x * count + 0.5 * (row % 2)
    best, colour = np.full((n, n), -1.0), np.zeros((n, n))
    for s in (-1, 1):
        q = u + s * fy * 1.6
        strand = np.floor(q * 2)
        f = (q * 2 - strand) - 0.5
        over = np.sin(math.pi * (u * 2 - s * fy * 3.2 + (0 if s > 0 else 1)))
        h = np.sqrt(np.clip(1 - (f * 2.15) ** 2, 0, 1)) * (0.6 + 0.35 * over) * (1 + 0.06 * np.sin(f * 40))
        new = h > best
        best = np.where(new, h, best)
        colour = np.where(new, np.modf(np.abs(np.sin(np.mod(strand, count * 2) * 7.31 + row * 3.7 + s)) * 91.7)[0], colour)
    edge = np.sqrt(np.clip(1 - (fy * 1.93) ** 6, 0, 1))
    h = best * edge + 0.25 * (fy + 0.5)
    c = blend("#c99a4c", "#efd690", colour * 0.8 + 0.12 * periodic(n, 12, 10, 70) + 0.1)
    c = blend(hexrgb("#6e4a1c")[None, None], c, np.clip(0.12 + best * edge * 1.25, 0, 1))
    return c, normal_from(h, 9)


def yarn_tile(n=256):
    """u along the cord, v round it."""
    y, x = np.mgrid[0:n, 0:n] / n
    p = np.abs(np.sin(math.pi * (x * 4 + y * 3)))
    f = periodic(n, 31, 12, 60, -0.9, 5)
    h = np.sqrt(p) + 0.1 * f
    return np.clip(0.42 + 0.5 * np.sqrt(p) + 0.045 * f, 0, 1), normal_from(h, 5)


def wood_tile(n=512):
    g = periodic(n, 51, 3, 60, 0.0, 16)
    ring = np.sin(TAU * (np.mgrid[0:n, 0:n][0] / n * 5) + 0.9 * periodic(n, 52, 1, 4, 0.0, 4))
    v = 0.8 + 0.06 * g + 0.08 * ring
    return blend("#8a5a36", "#d9aa78", v * 1.3 - 0.55), normal_from(g, 0.5)


def husk_picture(w=1024, h=1024):
    """Clay with rice husks pressed in, for the crust of the century egg."""
    rng = random.Random(4)
    o = [f'<rect width="{w}" height="{h}" fill="#808080"/>']
    height = ['<rect width="100%" height="100%" fill="#555"/>']
    for i in range(1500):
        x, y, a, L = rng.uniform(0, w), rng.uniform(0, h), rng.uniform(0, 360), rng.uniform(24, 46)
        c = rng.choice(["#cfae6a", "#dcc188", "#b88f4c", "#e6d2a0", "#a67c3f"])
        for dx in (-w, 0, w):
            if not -60 < x + dx < w + 60:
                continue
            t = f'transform="translate({x + dx:.0f} {y:.0f}) rotate({a:.0f})"'
            shape = f"M{-L/2:.0f} 0Q0 {-L*.21:.1f} {L/2:.0f} 0Q0 {L*.21:.1f} {-L/2:.0f} 0Z"
            o.append(f'<path {t} d="{shape}" fill="{c}" stroke="#4a3418" stroke-width="2"/><path {t} d="M{-L/2:.0f} 0L{L/2:.0f} 0" stroke="#7d5c2a" stroke-width="1.6"/>')
            height.append(f'<path {t} d="{shape}" fill="#{rng.choice(["bbb","ccc","ddd"])}"/><path {t} d="M{-L/2:.0f} 0L{L/2:.0f} 0" stroke="#fff" stroke-width="2"/>')
    head = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">'
    a = bpy.data.images.load(E.rasterise("husk", head + "".join(o) + "</svg>", w))
    b = bpy.data.images.load(E.rasterise("husk-height", head + "".join(height) + "</svg>", w))
    b.colorspace_settings.name = "Non-Color"
    c, z = grab(a)[..., :3].astype(float), grab(b)[..., 0].astype(float)
    clay = np.abs(c - 0.502).max(-1) < 0.02
    lump = periodic(w, 61, 4, 40)
    c = np.where(clay[..., None], blend("#5d4a38", "#8b745a", 0.5 + 0.25 * lump), c * (0.97 + 0.04 * lump)[..., None])
    return c, normal_from(z + 0.05 * lump, 3.0)


def glyphs(text):
    """Outlines of a few characters as SVG path data, 1 unit = 1 em, y down."""
    font = os.path.join(E.ROOT, ".cache", "fonts", "HuangYou.ttf")
    if not os.path.exists(font):
        return ""
    cu = bpy.data.curves.new("t", "FONT")
    cu.body = text
    cu.font = bpy.data.fonts.load(font)
    ob = bpy.data.objects.new("t", cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    d = "".join("M" + "L".join(f"{me.vertices[i].co.x:.4f} {-me.vertices[i].co.y:.4f}" for i in p.vertices) + "Z" for p in me.polygons)
    bpy.data.objects.remove(ob)
    return d


def letters(text):
    """A <defs> block with one symbol for each character, and a writer."""
    defs = "".join(f'<path id="g{k}" d="{glyphs(c)}"/>' for k, c in enumerate(text))
    return f"<defs>{defs}</defs>"


def news_picture(w=1024):
    """A page of a small paper: a headline, columns, a picture of an egg."""
    rng = random.Random(3)
    o = ['<rect width="1024" height="1024" fill="#e9e2d0"/>']

    body = "天下大同一手好牌炸弹出得早不如巧东风南北西对家先走头游二三末级数升到红心配打过河拆"
    o.append(letters(body))

    def lines(x, y, width, count, size=13, gap=17):
        for i in range(count):
            n = int(width / size)
            for k in range(n if i < count - 1 else n // 2):
                if rng.random() < 0.94:
                    o.append(f'<use href="#g{rng.randrange(len(body))}" transform="translate({x + k * size:.1f} {y + i * gap + size:.1f}) scale({size * 1.02:.1f})" fill="#26241f" fill-opacity=".82"/>')

    title = glyphs("掼蛋报")
    for oy in (0, 512):
        o.append(f'<rect x="20" y="{oy + 18}" width="984" height="3" fill="#26241f"/><rect x="20" y="{oy + 150}" width="984" height="2" fill="#26241f"/>')
        for ox in (300, 812):
            o.append(f'<path transform="translate({ox - 250} {oy + 128}) scale(150)" d="{title}" fill="#a92a1b"/>')
        for c in range(6):
            x = 24 + c * 166
            if c in (1, 4):
                o.append(f'<rect x="{x}" y="{oy + 166}" width="150" height="120" fill="#8d877a"/><ellipse cx="{x + 75}" cy="{oy + 232}" rx="34" ry="44" fill="#ddd6c4"/><rect x="{x}" y="{oy + 268}" width="150" height="18" fill="#4b473f"/>')
                lines(x, oy + 300, 150, 11)
            else:
                lines(x, oy + 166, 150, 2, 36, 42) if c % 2 else None
                lines(x, oy + (258 if c % 2 else 168), 150, 14 if c % 2 else 19)
    img = bpy.data.images.load(E.rasterise("news", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{"".join(o)}</svg>', w))
    c = grab(img)[::-1, :, :3][::-1].astype(float)
    crumple = periodic(w, 71, 2, 14)
    pulp = periodic(w, 72, 30, 200)
    return c * (0.985 + 0.012 * crumple + 0.012 * pulp)[..., None], normal_from(crumple * 2.4 + 0.06 * pulp, 1.0)


def lid_picture(w=1024, h=512):
    """Brushwork for the lid on the porcelain egg, v from the rim to the knob."""
    o = ['<rect width="2048" height="1024" fill="#fff"/>']
    for y, t in ((1000, 30), (950, 9), (560, 9), (532, 9), (250, 16), (40, 90)):
        o.append(f'<rect width="2048" y="{y - t / 2}" height="{t}" fill="#000"/>')
    n = 16
    for i in range(n):
        x = (i + 0.5) * 2048 / n
        o.append(f'<path d="M{x-58} 934C{x-62} 760 {x-34} 660 {x} 590C{x+34} 660 {x+62} 760 {x+58} 934Z" fill="#000" fill-opacity=".34" stroke="#000" stroke-width="11"/>'
                 f'<path d="M{x-26} 934C{x-28} 820 {x-12} 740 {x} 700C{x+12} 740 {x+28} 820 {x+26} 934Z" fill="#000" fill-opacity=".8"/>')
    for i in range(10):
        x = (i + 0.5) * 204.8
        o.append(f'<path d="M{x-90} 392Q{x-45} 300 {x} 392T{x+90} 392" fill="none" stroke="#000" stroke-width="13" stroke-linecap="round"/><circle cx="{x+6}" cy="{320}" r="15"/><circle cx="{x-20}" cy="462" r="12"/>')
    img = bpy.data.images.load(E.rasterise("lid", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 1024">{"".join(o)}</svg>', w))
    img.colorspace_settings.name = "Non-Color"
    ink = 1 - grab(img)[..., 0].astype(float)
    return cobalt(ink * (0.86 + 0.09 * periodic(max(w, h), 81, 3, 20)[:h, :w]))


def cobalt(ink):
    stops = [0, 0.3, 0.62, 1]
    cols = np.array([hexrgb(c) for c in ("#f1f2ee", "#8ea9d6", "#2c50a8", "#0d1f63")])
    return np.stack([np.interp(ink, stops, cols[:, k]) for k in range(3)], -1)


# ---------------------------------------------------------------- materials for the file

CACHE = {}


def once(key, make):
    if key not in CACHE:
        CACHE[key] = make()
    return CACHE[key]


def material(name, colour=None, normal=None, rough=0.8, metal=0.0, scale=1.0, sheen=None, coat=0.0, alpha=None, base=None, emit=None, double=False, ior=1.5):
    """Picture × vertex colour, in a form the glTF exporter understands."""
    def make():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        t = m.node_tree
        b = t.nodes["Principled BSDF"]
        col = t.nodes.new("ShaderNodeVertexColor")
        col.layer_name = "Col"
        if colour:
            tex = t.nodes.new("ShaderNodeTexImage")
            tex.image = colour
            mix = t.nodes.new("ShaderNodeMix")
            mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
            mix.inputs[0].default_value = 1
            t.links.new(tex.outputs[0], mix.inputs[6])
            t.links.new(col.outputs[0], mix.inputs[7])
            t.links.new(mix.outputs[2], b.inputs["Base Color"])
            if alpha == "picture":
                t.links.new(tex.outputs[1], b.inputs["Alpha"])
        elif base:
            b.inputs["Base Color"].default_value = base
        else:
            t.links.new(col.outputs[0], b.inputs["Base Color"])
        if isinstance(alpha, float):
            b.inputs["Alpha"].default_value = alpha
        if alpha is not None:
            m.surface_render_method = "BLENDED"
        if normal:
            tex = t.nodes.new("ShaderNodeTexImage")
            tex.image = normal
            nm = t.nodes.new("ShaderNodeNormalMap")
            nm.inputs["Strength"].default_value = scale
            t.links.new(tex.outputs[0], nm.inputs["Color"])
            t.links.new(nm.outputs[0], b.inputs["Normal"])
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        b.inputs["IOR"].default_value = ior
        if sheen:
            b.inputs["Sheen Weight"].default_value = 1
            b.inputs["Sheen Tint"].default_value = E.lin(sheen[0])
            b.inputs["Sheen Roughness"].default_value = sheen[1]
        if coat:
            b.inputs["Coat Weight"].default_value = coat
            b.inputs["Coat Roughness"].default_value = 0.04
        if emit:
            tex = t.nodes.new("ShaderNodeTexImage")
            tex.image = emit
            t.links.new(tex.outputs[0], b.inputs["Emission Color"])
            b.inputs["Emission Strength"].default_value = 1
        m.use_backface_culling = not double
        return m
    return once("mat-" + name, make)


def tiled(name, maker, **kw):
    def get():
        def pics():
            c, n = maker()
            return picture(name, c), picture(name + "-n", n, False)
        c, n = once("pic-" + name, pics)
        return material(name, c, n, **kw)
    return get


MATERIALS = {
    "knit": tiled("knit", knit_tile, rough=0.95, sheen=("#3a3530", 0.5)),
    "felt": tiled("felt", felt_tile, rough=0.95, sheen=("#3a3530", 0.5), double=True),
    "straw": tiled("straw", straw_tile, rough=0.62, double=True),
    "yarn": tiled("yarn", yarn_tile, rough=0.92, sheen=("#3a3530", 0.5), double=True),
    "wood": tiled("wood", wood_tile, rough=0.48),
    "crust": tiled("crust", husk_picture, rough=0.95, double=True),
    "news": tiled("news", news_picture, rough=0.9, double=True),
    "lid": lambda: material("lid", once("pic-lid", lambda: picture("lid", lid_picture())), rough=0.09),
    "paint": lambda: material("paint", rough=0.35, coat=0.6, double=True),
    "matte": lambda: material("matte", rough=0.8, double=True),
    "leaf": lambda: material("leaf", rough=0.42, double=True),
    "glaze": lambda: material("glaze", rough=0.09),
    "brass": lambda: material("brass", rough=0.24, metal=1.0),
    "glass": lambda: material("glass", rough=0.03, alpha=0.05, base=(0.03, 0.03, 0.03, 1), double=True),
    "bead": lambda: material("bead", rough=0.07, coat=1.0),
}


# ---------------------------------------------------------------- shells

def bake_shell(key):
    """Base colour and, where it tells, the normal map of an egg from eggs.py."""
    path = os.path.join(WORK, f"shell-{key}")
    if os.path.exists(path + "-c.png") and "--rebake" not in sys.argv:
        out = [bpy.data.images.load(path + "-c.png")]
        if os.path.exists(path + "-n.png"):
            out.append(bpy.data.images.load(path + "-n.png"))
            out[1].colorspace_settings.name = "Non-Color"
        return out + [None] * (2 - len(out))
    scene = bpy.context.scene
    mat = E.EGGS[key]() if key != "7" else E.porcelain(face=True)
    ob = bpy.data.objects.new("bake", E.egg_mesh("bake", 90))
    scene.collection.objects.link(ob)
    ob.data.uv_layers.active = ob.data.uv_layers["belt"]
    ob.data.uv_layers["belt"].active_render = True
    ob.data.materials.append(mat)
    t = mat.node_tree
    shader = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    target = t.nodes.new("ShaderNodeTexImage")
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    scene.cycles.samples = 16
    scene.render.bake.margin = 4
    out = []

    def bake(kind, suffix, colour):
        img = bpy.data.images.new("bake-" + suffix, 1024, 1024, float_buffer=False, alpha=False)
        img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        target.image = img
        t.nodes.active = target
        bpy.ops.object.bake(type=kind)
        img.filepath_raw, img.file_format = f"{path}-{suffix}.png", "PNG"
        img.save()
        out.append(img)

    if key in "01235" or key == "4":
        bake("NORMAL", "n", False)
    emit = t.nodes.new("ShaderNodeEmission")
    t.links.new(shader.inputs["Base Color"].links[0].from_socket, emit.inputs[0])
    t.links.new(emit.outputs[0], next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    bake("EMIT", "c", True)
    bpy.data.objects.remove(ob)
    return (out[::-1] + [None])[:2]


def blur_wrap(a, sigma):
    """Gaussian blur of a grey picture, round in both directions."""
    h, w = a.shape
    ky, kx = np.meshgrid(np.fft.fftfreq(h), np.fft.fftfreq(w), indexing="ij")
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (math.pi * sigma) ** 2 * (kx ** 2 + ky ** 2))))


def century_pictures(n=1024):
    """Dark amber jelly, lighter where it is thin, with crystals at two depths."""
    img = bpy.data.images.load(E.rasterise("crystals", E.crystals_svg(), 2400))
    img.colorspace_settings.name = "Non-Color"
    frost = grab(img)[..., 0].astype(float)
    u, v = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
    z = np.interp(v, E.BELT_S, E.BELT_Z)
    lon = (u - 0.5) * TAU

    def sample(turn, grow):
        """The flat drawing laid round the egg twice, half a turn apart."""
        q = (lon + turn + math.pi / 2) % math.pi - math.pi / 2
        s = np.sqrt(1 - z * z)
        x, y = s * np.cos(q), s * np.sin(q)
        ang, d = np.arccos(np.clip(x, -1, 1)), np.maximum(np.hypot(y, z), 1e-9)
        px = (y / d * ang / math.pi * 0.5 * grow + 0.5) * frost.shape[1]
        py = (z / d * ang / math.pi * 0.5 * grow + 0.5) * frost.shape[0]
        return frost[np.clip(py, 0, frost.shape[0] - 1).astype(int), np.clip(px, 0, frost.shape[1] - 1).astype(int)]

    near = blur_wrap(sample(0.25, 1.0), 0.7)
    face = np.exp(-((lon / 0.75) ** 2 + ((z - 0.12) / 0.42) ** 4))  # keep the eyes clear
    near *= 1 - 0.85 * face
    deep = blur_wrap(sample(1.3, 1.25), 2.6)
    cloud = periodic(n, 15, 1, 7)
    thin = np.clip(0.16 - z * 0.36 + 0.06 * cloud, 0, 1)
    jelly = blend("#140604", "#6a270a", thin)
    c = jelly + (hexrgb("#6b5a2c") - jelly) * (0.55 * deep)[..., None]
    c = c + (hexrgb("#d8c68a") - c) * (0.62 * near)[..., None]
    glow = blend("#000000", "#331003", np.clip(thin * 1.25 - 0.2, 0, 1)) * (1 - 0.6 * near)[..., None]
    return picture("century", c), picture("century-glow", glow)


def shell_material(i):
    key = str(i)
    if i == 6:
        c, g = century_pictures()
        return material("shell6", c, rough=0.1, coat=1.0, emit=g, sheen=("#8f430f", 0.3), ior=1.38)
    c, n = bake_shell(key)
    if i == 0:  # paler round the eyes, or the black beads are lost in the marbling
        px = grab(c)
        h, w = px.shape[:2]
        u, v = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
        lon, z = (u - 0.5) * TAU, S * (1 + np.interp(v, E.BELT_S, E.BELT_Z))
        pale = sum(np.exp(-(((lon - s * EYES[0][0]) * 2.1) ** 2 + (z - EYES[0][1]) ** 2) / 0.62 ** 2) for s in (-1, 1))
        c = picture("tea-face", blend(px[..., :3].astype(float), "#efd6a8", 0.62 * np.clip(pale, 0, 1)))
    rough = {0: 0.42, 1: 0.38, 2: 0.45, 3: 0.52, 4: 0.5, 5: 0.48, 7: 0.1}[i]
    return material("shell" + key, c, n, rough=rough, coat=0.0, scale=1.0)


def shell_piece(mat, off=0.0, nu=44, nv=30):
    t = np.linspace(0, math.pi, nv + 1)[1:-1]
    z = S * (1 - np.cos(t))
    lon = -math.pi + np.arange(nu) / nu * TAU
    p, _ = on_egg(lon[None], z[:, None], off)
    rows = np.interp(z / S - 1, E.BELT_Z, E.BELT_S)
    uvs = [[(i / nu, v) for i in range(nu + 1)] for v in rows]
    g = grid(p, mat, uvs=uvs)
    for top in (False, True):  # the two ends
        g.v = np.vstack([g.v, [0, 0, 2 * S + off if top else -off]])
        g.tint = np.vstack([g.tint, [1, 1, 1]])
        m, row = len(g.v) - 1, (nv - 2) * nu if top else 0
        for i in range(nu):
            a, b = row + i, row + (i + 1) % nu
            g.f.append([a, b, m] if top else [b, a, m])
            e, r = (1.0, rows[-1]) if top else (0.0, rows[0])
            uv = [(i / nu, r), ((i + 1) / nu, r), ((i + .5) / nu, e)]
            g.uv += uv if top else [uv[1], uv[0], uv[2]]
    return g


def cracks_material():
    def make():
        data = grab(bpy.data.images.load(E.crack_maps()))
        h, w = data.shape[:2]
        # down to 1024 by area
        ys, xs = np.linspace(0, h, 1025).astype(int), np.linspace(0, w, 1025).astype(int)
        small = np.add.reduceat(np.add.reduceat(data, ys[:-1], 0), xs[:-1], 1) / (np.diff(ys)[:, None, None] * np.diff(xs)[None, :, None])
        gap, lip, sunk = (small[..., k].astype(float) for k in range(3))
        gap, lip = np.clip(gap * 1.7 - 0.25, 0, 1), np.clip(lip * 0.6, 0, 1)
        sunk = sunk * 0.34
        dark = 1 - (1 - gap) * (1 - sunk)
        a = dark + lip * (1 - dark)
        c = blend(hexrgb("#fff4de")[None, None], "#170b06", dark / np.maximum(a, 1e-4))
        return material("cracks", picture("cracks-rgba", c, True, a), rough=0.8, alpha="picture")
    return once("cracks", make)


MATERIALS["cracks"] = cracks_material
for _i in range(8):
    MATERIALS[f"shell{_i}"] = (lambda k: lambda: once(f"shell{k}", lambda: shell_material(k)))(_i)


# ---------------------------------------------------------------- things to wear

def cap_points(z0, tilt, back, off, n=48, rows=14, puff=0.0):
    """A close cap: from a tilted rim over the top of the egg."""
    lon = np.arange(n) / n * TAU
    rim = z0 + tilt * np.cos(lon - back)
    t = np.linspace(0, 1, rows)
    a0 = np.arccos(np.clip(1 - rim / S, -1, 1))  # angle from the bottom
    ang = a0[None] + (math.pi - 0.03 - a0[None]) * t[:, None]
    z = S * (1 - np.cos(ang))
    swell = off + puff * np.sin(np.clip(t * 1.1, 0, 1) * math.pi)[:, None]
    p, nrm = on_egg(lon[None], z, swell)
    return lon, rim, t, p, nrm


def scholar_cap():
    """A bookkeeper's close cap of six felt panels, with a stiff band and a knot of red silk."""
    blue, n = "#35507a", 72
    lon = np.arange(n) / n * TAU
    rim = np.full(n, 4.3)
    r0 = egg_r(4.3) + 0.09
    # each panel bulges a little between its seams
    seam = np.abs(((lon / TAU * 6 + 0.5) % 1) - 0.5) * 2
    gore = 1 - 0.07 * np.exp(-(seam / 0.13) ** 2) - 0.02 * np.exp(-(seam / 0.4) ** 2)
    rows = []
    for a in np.linspace(0, 1, 18):
        q = a * math.pi / 2
        rows.append(np.stack([np.sin(lon) * (r0 + 0.10) * math.cos(q) ** 0.8 * (1 + (gore - 1) * min(1, 0.4 + a * 2)),
                              -np.cos(lon) * (r0 + 0.10) * math.cos(q) ** 0.8 * (1 + (gore - 1) * min(1, 0.4 + a * 2)),
                              rim + 0.45 + 1.42 * math.sin(q) * (1 - 0.25 * (1 - gore))], -1))
    out = [grid(rows, "felt", (5, 2), blue, cap1=True)]
    band = [(r0 - 0.05, 0.05), (r0 + 0.06, -0.02), (r0 + 0.17, 0.03), (r0 + 0.19, 0.25), (r0 + 0.17, 0.50), (r0 + 0.10, 0.55), (r0 - 0.02, 0.53)]
    out.append(lathe(band, "felt", 56, (6, 0.7), "#22324f").move(Matrix.Translation((0, 0, 4.3))))
    top = 4.3 + 0.45 + 1.42
    a = np.arange(18) / 18 * TAU
    out.append(tube(np.stack([np.sin(a) * 0.2, -np.cos(a) * 0.2, top + 0.02 + 0 * a], -1), 0.07, "yarn", 6, (4, 1), "#a81e16", closed=True))
    for k in range(3):  # the knot: three turns of cord
        t = k * math.pi / 3
        ring = np.stack([np.cos(a) * math.cos(t) * 0.17, np.cos(a) * math.sin(t) * 0.17, top + 0.2 + np.sin(a) * 0.17], -1)
        out.append(tube(ring, 0.095, "yarn", 7, (4, 1), "#c02418", closed=True))
    # a small jade in the band
    out.append(ball((0, 0, 0), 0.2, "glaze", "#4faa86", 16).move(Matrix.Translation((0, -(r0 + 0.19), 4.57)) @ Matrix.Diagonal((1.0, 0.45, 1.15, 1))))
    tilt = Matrix.Translation((0, 0.05, 4.3)) @ Matrix.Rotation(math.radians(-10), 4, "X") @ Matrix.Translation((0, 0, -4.3))
    return [p.move(tilt) for p in out]


def glasses(eye):
    """Round wire glasses. Returns the wire and the lenses."""
    wire, glass = [], []
    lon0, z0 = eye
    ends = []
    for s in (-1, 1):
        c, nrm = on_egg(s * lon0 * 1.04, z0 + 0.16, 0.24)
        n = np.array([nrm[0] * 0.6, nrm[1], nrm[2] + 0.12])
        n /= np.linalg.norm(n)
        side = np.cross([0, 0, 1.0], n)
        side /= np.linalg.norm(side)
        up = np.cross(n, side)
        a = np.arange(40) / 40 * TAU
        R = 0.69
        ring = c + R * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * up)
        wire.append(tube(ring, 0.05, "brass", 7, tint="#d9a441", closed=True))
        disc = [c + R * k * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * up) + n * 0.07 * (1 - k * k) for k in (1.0, 0.66, 0.33, 0.04)]
        glass.append(grid(disc, "glass", cap1=True))
        ends.append((c, side if side[0] * s < 0 else -side, R))
        outer = c - ends[-1][1] * R
        ear = np.linspace(s * (lon0 * 1.04 + 0.42), s * 1.75, 14)
        leg = np.array([on_egg(x, z0 + 0.2 + 0.10 * k, 0.06 + 0.2 * (1 - k))[0] for k, x in zip(np.linspace(0, 1, 14), ear)])
        leg = np.vstack([outer, leg])
        wire.append(tube(leg, 0.042, "brass", 6, tint="#d9a441"))
    (c0, d0, R), (c1, d1, _) = ends
    p0, p1 = c0 + d0 * R * 0.93 + [0, 0, 0.16], c1 + d1 * R * 0.93 + [0, 0, 0.16]
    t = np.linspace(0, 1, 11)
    arch = p0 + (p1 - p0) * t[:, None] + np.sin(t * math.pi)[:, None] * np.array([0, -0.12, 0.13])
    wire.append(tube(arch, 0.05, "brass", 7, tint="#d9a441"))
    return wire, glass


def tuft_brow(s, eye, tint, length=0.62, lift=0.62, turn=0.25, thick=0.13, seed=0, mat="felt", fluffy=60):
    rng = np.random.default_rng(seed + (s > 0))
    k = np.linspace(-1, 1, 9)
    lon = s * (eye[0] + k * length * 0.27)
    z = eye[1] + lift + (-turn * k - 0.16 * k * k)
    p, n = on_egg(lon, z, 0.07)
    out = [tube(p, thick * np.sqrt(np.clip(1.02 - k * k * 0.85, 0.05, 1)), mat, 8, (1, 0.5), tint, up=n, flat=0.7)]
    if fluffy:
        i = rng.uniform(-0.95, 0.95, fluffy)
        base = np.stack([np.interp(i, k, p[:, c]) for c in range(3)], 1)
        nn = np.stack([np.interp(i, k, n[:, c]) for c in range(3)], 1)
        d = nn * rng.uniform(0.3, 1, (fluffy, 1)) + np.stack([s * (0.5 + i), 0 * i, rng.uniform(-0.5, 0.9, fluffy)], 1)
        hairs = strands(base, base + d * rng.uniform(0.12, 0.24, (fluffy, 1)), 0.035, mat, tint, rng)
        hairs.n, hairs.ao = np.repeat(nn, 3, 0), np.ones(3 * fluffy)
        out.append(hairs)
    return out


def straw_hat():
    """A farmer's cone of plaited straw, worn a little to the back."""
    n, R, H = 64, 2.55, 1.75
    lon = np.arange(n) / n * TAU
    prof = []
    for t in np.linspace(0, 1, 13):
        r = R * (1 - t) + 0.02
        z = H * (t ** 0.92) - 0.10 * math.sin(t * math.pi) + 0.06 * math.exp(-t * 14)
        prof.append((r, z))
    wave = lambda r: 0.045 * np.sin(lon * 3 + 0.6) * (r / R) ** 3
    top = [np.stack([np.sin(lon) * r, -np.cos(lon) * r, z + wave(r)], -1) for r, z in prof]
    under = [np.stack([np.sin(lon) * r * 0.985, -np.cos(lon) * r * 0.985, z - 0.11 + wave(r)], -1) for r, z in prof[:9]]
    out = [grid(top, "straw", (6, 2.6)), grid(under, "straw", (6, 1.8), "#a5927a", flip=True)]
    rim = np.stack([np.sin(lon) * R, -np.cos(lon) * R, prof[0][1] - 0.05 + wave(R)], -1)
    out.append(tube(rim, 0.085, "yarn", 7, (26, 1), "#c79a52", closed=True))
    out.append(ball((0, 0, H + 0.0), 0.13, "yarn", "#b98a44", 10, (1, 1), 0.8))
    m = Matrix.Translation((0.05, 0.22, 4.5)) @ Matrix.Rotation(math.radians(-15), 4, "X") @ Matrix.Rotation(math.radians(6), 4, "Y")
    for p in out:
        p.move(m)
    # the cord under the chin
    for s in (-1, 1):
        k = np.linspace(0, 1, 18)
        lon2 = s * (1.35 - 0.42 * k ** 1.5)
        pts, _ = on_egg(lon2, 4.35 - 2.95 * k, 0.05)
        out.append(tube(pts, 0.04, "yarn", 5, (14, 1), "#8c2f22"))
    k = np.linspace(-0.93, 0.93, 22)
    pts, _ = on_egg(k, 1.4 - 0.22 * np.cos(k / 0.93 * math.pi / 2), 0.05)
    out.append(tube(pts, 0.04, "yarn", 5, (14, 1), "#8c2f22"))
    return out


def sprout():
    """Two leaves and a bud: the smallest one at the table."""
    out = []
    k = np.linspace(0, 1, 12)
    stem = np.stack([0.10 * np.sin(k * 2.4), 0.05 * k, 5.62 + 1.0 * k], -1)
    out.append(tube(stem, 0.075 - 0.02 * k, "leaf", 8, tint="#8fae52"))
    tip = stem[-1]
    for s, L, W, rise, droop, turn in ((1, 1.95, 0.56, 0.95, 1.25, -12), (-1, 1.6, 0.5, 1.1, 0.95, 18)):
        nu, nv = 13, 17
        rows, tints = [], []
        for t in np.linspace(0, 1, nv):
            w = W * math.sin(math.pi * min(1, t ** 0.72)) ** 0.85 * (1 - 0.15 * t) + 0.012
            u = np.linspace(-1, 1, nu)
            x = L * (t - 0.10 * t * t)
            z = rise * t - droop * t * t + 0.26 * np.abs(u) * (w / W) ** 1.2 + 0.03 * np.sin(t * 14 + np.abs(u) * 3) * np.abs(u)
            rows.append(np.stack([np.full(nu, x), u * w, z], -1))
            vein = np.exp(-(u / 0.09) ** 2) + 0.35 * np.exp(-((np.mod(t * 7 - np.abs(u) * 1.6, 1) - 0.5) / 0.1) ** 2)
            tints.append(blend(E.lin("#4f8a2b")[:3], E.lin("#b8d072")[:3], np.clip(vein * 0.8 + 0.1 * t, 0, 1)))
        g = grid(rows, "leaf", closed=False)
        g.tint = np.concatenate(tints)
        m = Matrix.Translation(tip) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ (Matrix.Identity(4) if s > 0 else Matrix.Rotation(math.pi, 4, "Z"))
        out.append(g.move(m))
    out.append(ball(tuple(tip + [0, 0, 0.1]), 0.12, "leaf", "#a9c564", 10, squash=1.6))
    return out


def scarf(tint, stripe, z0=1.5):
    """A knitted scarf once round, with a knot at the side and two fringed ends."""
    rng = np.random.default_rng(2)
    n = 60
    lon = np.arange(n) / n * TAU
    z = z0 + 0.12 * np.cos(lon + 0.6) + 0.03 * np.sin(lon * 5)
    p, nrm = on_egg(lon, z, 0.12 + 0.03 * np.sin(lon * 4 + 1))
    out = [tube(p, 0.46 + 0.03 * np.sin(lon * 7), "knit", 14, (13, 2), tint, closed=True, up=nrm, flat=0.42, along=True)]
    knot, kn = on_egg(0.62, z0 - 0.02, 0.27)
    k = np.linspace(-1, 1, 9)
    side = np.array([math.cos(0.62), math.sin(0.62), 0])
    pts = knot + np.outer(k * 0.42, [side[0] * 0.25, side[1] * 0.25, 1]) + np.outer(1 - k * k, kn * 0.1)
    out.append(tube(pts, 0.36 * np.sqrt(np.clip(1.05 - k * k * 0.6, 0.1, 1)), "knit", 10, (0.9, 1.6), tint, up=np.repeat(kn[None], 9, 0), flat=0.55, along=True))
    for lo, L, lean in ((0.50, 1.25, -0.10), (0.84, 1.0, 0.16)):
        k = np.linspace(0, 1, 12)
        pts, nn = on_egg(lo + lean * k, z0 - 0.2 - L * k * 0.93, 0.14 + 0.12 * np.sin(k * math.pi) + 0.16 * k)
        g = tube(pts, 0.31 + 0.05 * k, "knit", 10, (1.6, 1.5), tint, up=nn, flat=0.3, along=True)
        band = (np.repeat((k > 0.62) & (k < 0.86), 10))
        g.tint[:120][band] = E.lin(stripe)[:3]
        out.append(g)
        end, en = pts[-1], nn[-1]
        across = np.cross(en, pts[-1] - pts[-2])
        across /= np.linalg.norm(across)
        down = (pts[-1] - pts[-2]) / np.linalg.norm(pts[-1] - pts[-2])
        for f in np.linspace(-0.3, 0.3, 7):
            a = end + across * f
            out.append(tube([a, a + down * 0.14 + en * 0.02, a + down * rng.uniform(0.25, 0.32) + across * rng.uniform(-0.04, 0.04)], [0.042, 0.04, 0.03], "yarn", 4, (1, 1), tint))
    return out


def bobble_hat(main, second, stripe):
    """Knitted, ribbed brim turned up, two stripes, a proper pompom."""
    rng = np.random.default_rng(5)
    n = 64
    lon, rim, t, p, nrm = cap_points(4.02, 0.20, 0.0, 0.1, n, 18, 0.16)
    # it comes to a soft point above the egg
    lift = np.clip((t - 0.55) / 0.45, 0, 1) ** 1.6
    p[..., 2] += 0.62 * lift[:, None]
    p[..., :2] *= (1 + 0.10 * np.sin(t * math.pi))[:, None, None]
    body = grid(p, "knit", (6, 2.35), main, cap1=True)
    rows = np.repeat(t, n)
    for a, b, c in ((0.24, 0.33, second), (0.33, 0.45, stripe), (0.45, 0.54, second)):
        sel = np.append((rows >= a) & (rows < b), False)
        body.tint[sel] = E.lin(c)[:3]
    out = [body]
    ribs = 36
    m = ribs * 4
    lon = np.arange(m) / m * TAU
    rim = 4.02 + 0.20 * np.cos(lon)
    cuff = []
    wave = 0.045 * np.cos(lon * ribs)
    for off, dz in ((0.03, -0.12), (0.16, -0.17), (0.27, -0.08), (0.31, 0.12), (0.31, 0.38), (0.27, 0.55), (0.17, 0.62), (0.08, 0.55)):
        q, _ = on_egg(lon, rim + dz, off + wave * (1 if off > 0.1 and dz < 0.5 else 0.35))
        cuff.append(q)
    out.append(grid(cuff, "knit", (21, 1.2), second))
    top = np.array([0, 0, p[-1][:, 2].mean() + 0.46])
    out.append(ball(tuple(top), 0.5, "yarn", second, 14, (4, 3)))
    # the pompom: cut ends of thick wool, each a tuft of its own length
    for k in range(260):
        h = 1 - 2 * (k + 0.5) / 260
        a = k * 2.39996
        d = np.array([math.cos(a) * math.sqrt(1 - h * h), math.sin(a) * math.sqrt(1 - h * h), h]) + rng.normal(size=3) * 0.07
        d /= np.linalg.norm(d)
        L = 0.69 + 0.045 * rng.normal()
        g = tube([top + d * 0.44, top + d * L + rng.normal(size=3) * 0.035], [0.055, 0.095],
                 "yarn", 4, (0.6, 1), np.array(E.lin(second)[:3]) * rng.uniform(0.82, 1.06), caps="end")
        g.ao = np.append(np.repeat([0.4, 0.97], 4), [1.0])
        out.append(g)
    return out


def hair_bun(tint="#17110f"):
    """Hair of dark wool, parted in the middle, with a bun and a toothpick through it."""
    rng = np.random.default_rng(8)
    out = []
    lon, rim, t, p, nrm = cap_points(3.55, 0, 0.0, 0.05, 48, 12)
    # the hairline: high over the forehead, low at the back
    hair = lambda x: 2.75 + 1.95 * np.exp(-(x / 0.62) ** 2) + 0.15 * np.cos(x)
    L = (np.arange(48) / 48 * TAU + math.pi) % TAU - math.pi
    a0 = np.arccos(np.clip(1 - hair(L) / S, -1, 1))
    ang = a0[None] + (math.pi - 0.03 - a0[None]) * np.linspace(0, 1, 12)[:, None]
    q, _ = on_egg(L[None], S * (1 - np.cos(ang)), 0.045)
    out.append(grid(q, "yarn", (10, 3), tint, cap1=True))
    bun_at = np.array([0, 0.62, 5.95])
    for s in (-1, 1):
        count = 11
        for i in range(count):
            f = (i + 0.3) / count
            # from the parting on top down the side and round to the nape
            k = np.linspace(0, 1, 12)
            lon0 = s * (0.03 + 0.10 * f)
            lon1 = s * (0.72 + 2.25 * f)
            x = lon0 + (lon1 - lon0) * k ** 0.8
            z0 = 4.72 + 0.72 * f
            z1 = hair(np.array(lon1)) + 0.05
            z = z0 + (z1 - z0) * k ** 1.5 + 0.35 * np.sin(k * math.pi) * (1 - f) * 0.5
            pts, _ = on_egg(x, np.clip(z, 0, 5.66), 0.09 + 0.05 * np.sin(k * math.pi))
            shade = np.array(E.lin(tint)[:3]) * rng.uniform(0.7, 1.9)
            out.append(tube(pts, 0.145 * (1 - 0.35 * k ** 4), "yarn", 5, (5, 1), shade))
    # the bun: wool wound round and round
    out.append(ball(tuple(bun_at), 0.66, "yarn", tint, 16, (5, 3), 0.86))
    for i in range(12):
        ax = np.array([rng.normal() * 0.5, rng.normal() * 0.5, 1.0])
        ax /= np.linalg.norm(ax)
        u = np.cross(ax, [1, 0.2, 0])
        u /= np.linalg.norm(u)
        v = np.cross(ax, u)
        h = (i / 11 - 0.5) * 1.15
        r = math.sqrt(max(0.05, 0.72 ** 2 - h * h))
        a = np.arange(20) / 20 * TAU
        ring = bun_at + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v) * r + ax * h * 0.86
        shade = np.array(E.lin(tint)[:3]) * rng.uniform(0.7, 2.0)
        out.append(tube(ring, 0.12, "yarn", 5, (7, 1), shade, closed=True))
    a, b = bun_at + [-1.45, -0.28, 0.42], bun_at + [1.35, 0.22, -0.34]
    k = np.linspace(0, 1, 9)
    out.append(tube(a + (b - a) * k[:, None], np.interp(k, [0, .1, .85, 1], [0.065, 0.075, 0.07, 0.012]), "wood", 8, (1, 0.15), "#ffe9c2"))
    d = (a - b) / np.linalg.norm(a - b)
    out.append(ball(tuple(a + d * 0.05), 0.19, "glaze", "#2f9a6c", 16))
    out.append(ball(tuple(a + d * 0.27), 0.09, "brass", "#e0ad4c", 10))
    return out


def paper_hat():
    """Folded from a page of the evening paper."""
    n = 64
    out = []
    a = np.arange(n) / n * TAU
    # a lens with its corners left and right
    X = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 1.15
    Y = -np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 1.5

    def lens(rx, ry, z, sag=0.0, off=0.0):
        return np.stack([X * (rx + off), Y * ry + np.sign(Y) * off * (1 - np.abs(X)), z + sag * X * X], -1)

    rows, uvs = [], []
    for t in np.linspace(0, 1, 13):
        rx, ry = 2.5 * (1 - t) ** 0.85 + 0.03, 1.9 * (1 - t) ** 0.62 + 0.015
        rows.append(lens(rx, ry, 2.35 * t, 0.16 * (1 - t)))
        uvs.append([(0.5 + 0.19 * (X[i % n] * rx) * (1 if Y[i % n] < 0 else -1) * 1.0, 0.44 + 0.36 * t) for i in range(n + 1)])
    out.append(grid(rows, "news", uvs=uvs, cap1=True))
    band, buv = [], []
    for off, z in ((0.02, 0.02), (0.05, -0.03), (0.09, 0.0), (0.13, 0.35), (0.15, 0.72), (0.145, 0.735), (0.11, 0.72), (0.05, 0.4)):
        k = z / 1.95
        band.append(lens(2.5 * (1 - k * 0.45) + 0.05, 1.9 * (1 - k * 0.36), z, 0.16, off))
        buv.append([(0.5 + 0.19 * X[i % n] * 2.5, 0.06 + 0.2 * z) for i in range(n + 1)])
    out.append(grid(band, "news", uvs=buv))
    m = Matrix.Translation((0, 0.12, 4.3)) @ Matrix.Rotation(math.radians(-10), 4, "X") @ Matrix.Rotation(math.radians(-5), 4, "Y")
    return [p.move(m) for p in out]


def pencil():
    """A stub behind the ear."""
    hexa = np.arange(6) / 6 * TAU
    ring = lambda r, x: np.stack([np.full(6, x), r * np.cos(hexa), r * np.sin(hexa)], -1)
    circle = lambda r, x: ring(r, x)
    out = [grid([ring(0.14, -1.0), ring(0.14, 0.75)], "paint", tint="#c8321f", cap0=True, smooth=False, flip=False),
           grid([circle(0.14, 0.75), circle(0.05, 1.12)], "wood", (0.4, 0.3), "#ffe2b8", smooth=False),
           grid([circle(0.05, 1.12), circle(0.008, 1.24)], "matte", tint="#26242a", cap1=True, smooth=False)]
    p, n = on_egg(1.28, 3.95, 0.2)
    m = Matrix.Translation(p) @ Matrix.Rotation(math.radians(-58), 4, "Z") @ Matrix.Rotation(math.radians(14), 4, "Y")
    m = Matrix.Translation(p) @ Matrix.Rotation(1.28 + math.radians(-90), 4, "Z") @ Matrix.Rotation(math.radians(-16), 4, "Y")
    return [q.move(m) for q in out]


def crust():
    """What is left of the clay and rice husks, worn like a helmet."""
    rng = np.random.default_rng(12)
    n = 72
    lon = np.arange(n) / n * TAU
    jag = np.interp(np.arange(n), np.arange(0, n + 1, 4), (lambda v: np.append(v, v[0]))(rng.uniform(-0.2, 0.2, n // 4))) + rng.uniform(-0.07, 0.07, n)
    edge = 3.95 - 0.42 * np.cos(lon - math.pi) * 1 + jag
    lump = lambda l, z: 0.05 * np.sin(l * 5 + z * 3) + 0.04 * np.sin(l * 9 - z * 5 + 1)
    rows, t = [], np.linspace(0, 1, 15)
    a0 = np.arccos(np.clip(1 - edge / S, -1, 1))
    for k in t:
        z = S * (1 - np.cos(a0 + (math.pi - 0.03 - a0) * k))
        rows.append(on_egg(lon, z, 0.27 + lump(lon, z) + rng.uniform(-0.02, 0.02, n))[0])
    inner = [on_egg(lon, edge + d, o)[0] for o, d in ((0.02, 0.1), (0.03, 0.0), (0.17, -0.06))]
    uvs = [[(i / n * 2, v) for i in range(n + 1)] for v in np.concatenate([[-0.12, -0.08, -0.04], t * 0.8])]
    out = [grid(inner + rows, "crust", uvs=uvs, cap1=True)]
    # loose husks
    count = 170
    l = rng.uniform(0, TAU, count)
    e = np.interp(l, lon, edge, period=TAU)
    z = e + (2 * S - 0.02 - e) * rng.uniform(0, 1, count) ** 1.3
    for i in range(count):
        p, nn = on_egg(l[i], z[i], 0.3)
        d = np.cross(nn, rng.normal(size=3))
        d = d / np.linalg.norm(d) + nn * rng.uniform(0.05, 0.75)
        d /= np.linalg.norm(d)
        w = np.cross(d, nn + rng.normal(size=3) * 0.5)
        w /= np.linalg.norm(w)
        h = np.cross(w, d)
        L = rng.uniform(0.26, 0.42)
        c = E.lin(rng.choice(["#dcc188", "#cfae6a", "#eadbb0", "#b88f4c"]))[:3]
        v = [p - d * L / 2, p + w * L * 0.17, p + d * L / 2, p - w * L * 0.17, p + h * L * 0.13]
        out.append(Piece(v, [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], [(0.1, 0.1)] * 12, "matte", c))
    return out


def jar_lid():
    """The lid of a ginger jar with a knob, and a silk tassel."""
    rng = np.random.default_rng(6)
    prof = [(1.50, 0.02), (1.90, 0.0), (1.99, 0.05), (2.0, 0.16), (1.95, 0.26), (1.80, 0.33), (1.68, 0.42), (1.60, 0.62), (1.46, 0.84), (1.2, 1.04), (0.86, 1.18), (0.5, 1.26), (0.30, 1.30),
            (0.22, 1.36), (0.21, 1.42), (0.30, 1.50), (0.37, 1.60), (0.36, 1.72), (0.27, 1.84), (0.12, 1.93), (0.03, 1.96)]
    g = lathe(prof, "lid", 64, cap1=True)
    m = Matrix.Translation((0, 0.08, 4.2)) @ Matrix.Rotation(math.radians(-8), 4, "X") @ Matrix.Rotation(math.radians(5), 4, "Y")
    out = [g]
    # cord round the neck of the knob and over the rim
    a = np.arange(20) / 20 * TAU
    red = "#b3201a"
    out.append(tube(np.stack([np.sin(a) * 0.26, -np.cos(a) * 0.26, 1.39 + 0 * a], -1), 0.055, "yarn", 6, (5, 1), red, closed=True))
    dirn = np.array([math.sin(0.95), -math.cos(0.95), 0])
    path = [(0.27, 1.40), (0.5, 1.33), (0.9, 1.24), (1.25, 1.09), (1.52, 0.86), (1.68, 0.60), (1.82, 0.42), (2.02, 0.30), (2.1, 0.12), (2.1, -0.18)]
    k = np.linspace(0, len(path) - 1, 24)
    r, z = (np.interp(k, range(len(path)), [q[c] for q in path]) for c in (0, 1))
    pts = np.outer(r, dirn) + np.outer(z, [0, 0, 1])
    out.append(tube(pts, 0.05, "yarn", 6, (9, 1), red))
    end = pts[-1]
    out.append(ball(tuple(end - [0, 0, 0.1]), 0.15, "glaze", "#2f9a6c", 14))
    out.append(tube([end - [0, 0, 0.22], end - [0, 0, 0.30], end - [0, 0, 0.42]], [0.07, 0.13, 0.12], "yarn", 10, (1, 2), red))
    for i in range(60):
        b = rng.uniform(0, TAU)
        q = rng.uniform(0.02, 0.1)
        o = np.array([math.cos(b) * q, math.sin(b) * q, 0])
        out.append(tube([end + o - [0, 0, 0.36], end + o * 1.5 - [0, 0, 0.8], end + o * 1.9 - [0, 0, rng.uniform(1.12, 1.24)]], [0.022, 0.022, 0.014], "yarn", 3, (2, 1), np.array(E.lin(red)[:3]) * rng.uniform(0.7, 1.25), caps=False))
    return [p.move(m) for p in out]


# ---------------------------------------------------------------- what each one stands in

def ring_cup(i):
    r = lambda z: float(egg_r(z))
    if i in (0, 5, 7):  # turned wood
        tint = {0: "#7a5a48", 5: "#fff0d8", 7: "#7c4a3c"}[i]
        prof = [(r(0.1) + 0.02, 0.06), (r(0.30) + 0.03, 0.30), (r(0.58) + 0.02, 0.60), (r(0.62) + 0.10, 0.68), (r(0.62) + 0.24, 0.66), (r(0.62) + 0.30, 0.56), (r(0.62) + 0.24, 0.45),
                (r(0.62) + 0.16, 0.38), (r(0.62) + 0.20, 0.28), (r(0.62) + 0.38, 0.17), (r(0.62) + 0.42, 0.08), (r(0.62) + 0.38, 0.0)][::-1]
        out = [lathe(prof, "wood", 56, (3, 0.5), tint)]
        if i == 7:  # four small feet, as under a vase
            for k in range(4):
                a = (k + 0.5) * TAU / 4
                out.append(ball((math.sin(a) * 2.02, -math.cos(a) * 2.02, 0.12), 0.2, "wood", tint, 10, (0.5, 0.3), 0.6))
        return out
    if i == 1:  # a coil of straw rope
        out = []
        for z, e in ((0.14, 0.10), (0.38, 0.13), (0.6, 0.15)):
            a = np.arange(48) / 48 * TAU
            q = r(z + 0.05) + e + 0.03
            out.append(tube(np.stack([np.sin(a) * q, -np.cos(a) * q, z + 0.012 * np.sin(a * 7 + z * 9)], -1), 0.145, "yarn", 8, (14, 1), "#d8b267", closed=True))
        return out
    if i == 2:  # a little nest
        rng = np.random.default_rng(3)
        out = []
        for k in range(46):
            a0, span = rng.uniform(0, TAU), rng.uniform(1.1, 2.3)
            s = np.linspace(0, 1, 9)
            a = a0 + span * s
            z = 0.12 + rng.uniform(0, 0.55) + rng.uniform(-0.18, 0.18) * s
            q = egg_r(np.clip(z, 0.05, 1)) + rng.uniform(0.07, 0.36) + 0.12 * (2 * s - 1) ** 2 * rng.uniform(-0.3, 1.3)
            c = np.array(E.lin(rng.choice(["#9a7a4c", "#c4a468", "#6d4e2e", "#b08b50"]))[:3])
            out.append(tube(np.stack([np.sin(a) * q, -np.cos(a) * q, np.maximum(z, 0.06)], -1), rng.uniform(0.035, 0.06), "yarn", 5, (2, 1), c))
        return out
    if i == 6:  # clay
        rng = np.random.default_rng(9)
        prof = [(r(0.1) + 0.02, 0.05), (r(0.5) + 0.02, 0.52), (r(0.55) + 0.14, 0.6), (r(0.55) + 0.3, 0.5), (r(0.55) + 0.42, 0.25), (r(0.55) + 0.42, 0.0)][::-1]
        g = lathe(prof, "crust", 56, (3, 0.45))
        g.v[:, :2] *= 1 + 0.018 * np.sin(np.arctan2(g.v[:, 0], g.v[:, 1]) * 5)[:, None]
        return [g]
    body, line = {3: ("#1a1210", "#e0ad4c"), 4: ("#f3f1ea", "#1f3f8f")}[i]  # lacquer, enamel
    prof = [(r(0.1) + 0.02, 0.05), (r(0.35) + 0.02, 0.36), (r(0.62) + 0.02, 0.62), (r(0.68) + 0.06, 0.70), (r(0.68) + 0.13, 0.69), (r(0.68) + 0.16, 0.62), (r(0.68) + 0.10, 0.45), (r(0.68) + 0.12, 0.25), (r(0.68) + 0.22, 0.10), (r(0.68) + 0.22, 0.0)][::-1]
    out = [lathe(prof, "glaze", 56, tint=body)]
    a = np.arange(56) / 56 * TAU
    q = r(0.68) + 0.10
    out.append(tube(np.stack([np.sin(a) * q, -np.cos(a) * q, 0.69 + 0 * a], -1), 0.07, "brass" if i == 3 else "glaze", 6, tint=line, closed=True))
    return out


# ---------------------------------------------------------------- who they are

EYES = {  # longitude, height, size; high and large, for they are seen from above and from afar
    0: (0.41, 2.98, 0.32), 1: (0.40, 3.18, 0.33), 2: (0.42, 3.30, 0.36), 3: (0.40, 3.12, 0.32),
    4: (0.38, 3.28, 0.32), 5: (0.40, 3.12, 0.335), 6: (0.41, 3.18, 0.365), 7: (0.40, 3.24, 0.315),
}


def eye(i, s):
    lon, z, size = EYES[i]
    c, n = on_egg(s * lon, z, -0.03)
    n = Vector(n)
    up = (Vector((0, 0, 1)) - n * n.z).normalized()
    side = up.cross(n) * -1
    # local axes: x to the side, y into the egg, z up along the shell
    m = Matrix((side, -n, up)).transposed().to_4x4()
    if m.determinant() < 0:
        m = Matrix((-side, -n, up)).transposed().to_4x4()
    m.translation = Vector(c)
    shape = Matrix.Diagonal((size, size * 0.62, size * 1.1, 1))
    bead = ball((0, 0, 0), 1, "bead", "#0b0706", 18)
    out = [bead]
    if i == 6:  # black would be lost on the dark jelly: ivory with a black centre
        bead.tint[:] = E.lin("#e6cf98")[:3]
        front = ball((0, 0, 0), 1, "bead", "#0b0706", 18).move(Matrix.Translation((0, -0.26, 0)) @ Matrix.Diagonal((0.84, 0.84, 0.84, 1)))
        out.append(front)
    return [p.move(m @ shape) for p in out], m


def character(i):
    parts = {"shell": [shell_piece(f"shell{i}")], "cup": ring_cup(i)}
    e = EYES[i][:2]
    if i == 0:
        parts["hat"] = scholar_cap()
        parts["glasses"], parts["lenses"] = glasses(e)
        for s, k in ((-1, "L"), (1, "R")):
            parts["brow" + k] = tuft_brow(s, e, "#f4efe4", 0.62, 0.95, 0.12, 0.125, 1)
    elif i == 1:
        parts["hat"] = straw_hat()
    elif i == 2:
        parts["hat"], parts["scarf"] = sprout(), scarf("#d08a22", "#f2e6c8")
    elif i == 3:
        parts["hat"] = hair_bun()
    elif i == 4:
        parts["hat"], parts["pencil"] = paper_hat(), pencil()
    elif i == 5:
        parts["hat"] = bobble_hat("#b23a26", "#efe3ca", "#2c5f6b")
    elif i == 6:
        parts["hat"] = crust()
        for s, k in ((-1, "L"), (1, "R")):
            parts["brow" + k] = tuft_brow(s, e, "#b9a06a", 0.5, 0.64, 0.06, 0.075, 5, "felt", 0)
    elif i == 7:
        parts["hat"] = jar_lid()
    root = bpy.data.objects.new(f"egg{i}", None)
    bpy.context.scene.collection.objects.link(root)
    out = []
    for name, pieces in parts.items():
        pivot = None
        if name.startswith("brow"):
            s = -1 if name[-1] == "L" else 1
            pivot = Matrix.Translation(on_egg(s * e[0], e[1] + 0.6, 0.05)[0])
        out.append((name, build(f"egg{i}_{name}", pieces, pivot=pivot, sharp=40 if name in ("pencil",) else None)))
    for s, k in ((-1, "L"), (1, "R")):
        pieces, m = eye(i, s)
        out.append(("eye" + k, build(f"egg{i}_eye{k}", pieces, pivot=m)))
    for name, ob in out:
        w = ob.matrix_world.copy()
        ob.parent = root
        ob.matrix_world = w
        ob["part"] = name
    return root, dict(out)


def shade(parts):
    """Bakes how much sky each point sees into the vertex colours, times the tint."""
    scene = bpy.context.scene
    scene.cycles.samples = 24 if "--fast" in sys.argv else 128
    scene.world.light_settings.distance = 3.0
    for name, ob in parts.items():
        me = ob.data
        # eyes move and glass is clear: neither may leave a shadow on the shell
        for k, other in parts.items():
            other.hide_render = (k.startswith("eye") and k != name) or (k == "lenses" and k != name)
        for o in bpy.context.selected_objects:
            o.select_set(False)
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        col = me.color_attributes["Col"]
        if name.startswith("eye") or name == "lenses":
            ao = np.ones(len(me.vertices))
        else:
            bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
            buf = np.empty(len(me.vertices) * 4, np.float32)
            col.data.foreach_get("color", buf)
            ao = np.clip(buf.reshape(-1, 4)[:, 0], 0, 1) ** 0.8
            own = AO[ob.name]
            ao = np.where(np.isnan(own), ao, own)
        px = np.ones((len(me.vertices), 4), np.float32)
        warm = np.stack([ao ** 0.88, ao, ao ** 1.1], -1)  # shade between warm things is warm
        px[:, :3] = np.clip(TINTS[ob.name] * warm, 0, 1)
        col.data.foreach_set("color", px.ravel())
    for other in parts.values():
        other.hide_render = False


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    E.use_gpu(scene)
    scene.world = bpy.data.worlds.new("w")
    return scene


def report(path):
    with open(path, "rb") as f:
        data = f.read()
    n = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20:20 + n])
    tri = lambda m: sum(g["accessors"][p["indices"]]["count"] // 3 for p in g["meshes"][m]["primitives"])
    for node in g["nodes"]:
        if "children" in node:
            kids = [g["nodes"][c] for c in node["children"]]
            print("GLB", node["name"], sum(tri(k["mesh"]) for k in kids if "mesh" in k), "triangles:", ", ".join(f"{k['name'].split('_')[-1]} {tri(k['mesh'])}" for k in kids if "mesh" in k))
    print("GLB", round(len(data) / 1e6, 2), "MB; extensions", g.get("extensionsUsed"), "; textures", len(g.get("images", [])),
          "; attributes", sorted({a for m in g["meshes"] for p in m["primitives"] for a in p["attributes"]}))
    for im in g.get("images", []):
        print("GLB   ", im["name"], im["mimeType"], g["bufferViews"][im["bufferView"]]["byteLength"] // 1024, "KB")


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = dict(zip(args[::2], args[1::2]))
    which = [int(k) for k in opt.get("--only", "0,1,2,3,4,5,6,7").split(",")]
    out = opt.get("--out", os.path.join(E.ROOT, "src", "assets", "world", "eggs.glb"))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    setup()
    made = []
    for i in which:
        root, parts = character(i)
        for _, others in made:
            for ob in others.values():
                ob.hide_render = True
        shade(parts)
        made.append((root, parts))
    for _, parts in made:
        for ob in parts.values():
            ob.hide_render = False
    decal = build("cracks", [shell_piece("cracks", 0.012)])
    decal["part"] = "cracks"
    col = decal.data.color_attributes["Col"]
    col.data.foreach_set("color", np.ones(len(decal.data.vertices) * 4, np.float32))
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True, export_apply=True, export_extras=True,
                              export_image_format="WEBP", export_image_quality=84, export_vertex_color="ACTIVE",
                              export_all_vertex_colors=False, export_animations=False, export_cameras=False, export_lights=False)
    report(out)


if __name__ == "__main__":
    main()
