"""The collection for the new year: the lion, the fish lantern, candied haws on a stick, and the kumquat tree in its pot.

Each of the four is one idea, which the outline alone tells: an egg that looks out of the mouth of a lion, one with a lit
fish over its head, one that is the lowest haw on the stick, one that is the pot of the tree. Taken in by wardrobe.py.

What hangs is an object of its own, `swing…`, with its pivot where it hangs from (src/scene/eggs.ts).
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import characters as C
import eggs as E
from characters import EYE, S, TAU, ball, blend, egg_r, grid, hexrgb, lathe, normal_from, on_egg, periodic, tube
from wardrobe import X, Y, belt, cap, circle, clear_face, drawn, frame, lin, locks, on_ball, pompom, roll, round_, smooth, spot, tassel

T = Matrix.Translation
R = lambda deg, axis: Matrix.Rotation(math.radians(deg), 4, axis)
D = lambda x, y, z: Matrix.Diagonal((x, y, z, 1))


def egg_shaped(m, r, mat, tint, n=14, uv=(1, 1)):
    """A ball of three sizes, in a place of its own."""
    return ball((0, 0, 0), 1, mat, tint, n, uv).move(m @ D(*r))


def svg(name, w, h, body, width=1024):
    """A drawing as RGB; row 0 is its lower edge."""
    img = bpy.data.images.load(E.rasterise(name, f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>', width))
    return C.grab(img)[..., :3].astype(float)


# ---------------------------------------------------------------- shells

def scales(u, v, round_count, rows):
    """Scales as on a fish, each over the one below it. Gives how far from its middle to its edge a point lies, and which scale it is."""
    x, y = u * round_count, v * rows
    k = np.floor(y)
    far, which, free = np.ones_like(x), np.zeros_like(x), np.ones(x.shape, bool)
    for up in (1, 0, -1):
        j = k + up
        q = x + 0.5 * (j % 2)
        fx, fy = q % 1 - 0.5, (y - j - 0.75) / 1.28
        d = np.hypot(fx * 1.06, np.minimum(fy, 0)) / 0.62
        take = free & (d < 1) & (fy < 0.3)
        far = np.where(take, d, far)
        which = np.where(take, np.floor(q) % round_count * 7.13 + j * 3.31, which)
        free &= ~take
    return far, np.modf(np.abs(np.sin(which)) * 91.7)[0]


def round_belt(n=1024):
    u, v = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
    return u, v


def golden_scales():
    """The cloth of the lion: saffron silk with scales sewn on, and a hem of red and white."""
    _, lon, z = belt()
    u, v = round_belt()
    d, tone = scales(u + 0.5 / 26, v, 26, 21)
    face = smooth(clear_face(lon, z, 0.72, 0.8), 0.25, 0.7)
    c = blend("#f0a019", "#f9c63f", tone * 0.5 + 0.35 * (1 - d))
    c = blend(c, "#c8301c", smooth(d, 0.62, 0.7) * (1 - smooth(d, 0.78, 0.84)) * (1 - face))
    c = blend(c, "#fff0c4", smooth(d, 0.84, 0.9) * (1 - face))
    c = blend(c, "#f6b62c", face)
    # the hem, low enough to be seen above every stand
    zz = z[:, None] + 0.05 * np.abs(np.sin(lon[None] * 13))
    for a, b, t in ((1.1, 1.42, "#c8301c"), (1.42, 1.52, "#fff4d8"), (1.52, 1.66, "#2f8f63"), (1.66, 1.72, "#fff4d8")):
        c = blend(c, t, (zz > a) * (zz < b) * 1.0)
    silk = 0.5 + 0.5 * np.sin(TAU * (u * 220 + v * 260))
    h = (1 - d) * (1 - face) * 0.9
    return c * (0.985 + 0.015 * silk)[..., None], normal_from(C.blur_wrap(h, 1.0), 2.4), None


def koi():
    """White, with red laid on in clouds, as on the carp in a temple pond."""
    p, lon, z = belt()
    u, v = round_belt()
    rng = np.random.default_rng(12)
    warp = p + 0.05 * np.stack([E.soft_noise(p, rng, 9, 3) for _ in range(3)], -1)
    field = E.soft_noise(warp, rng, 1.9, 3) + 0.34 * (z[:, None] / S - 1)
    face = smooth(clear_face(lon, z, 0.86, 0.95), 0.2, 0.75)
    # nothing under the eyes either: there it looks like lips
    face = np.maximum(face, np.exp(-(lon[None] / 0.75) ** 4) * smooth(3.4 - z, 0, 0.3)[:, None])
    field = field - 0.9 * face
    red = smooth(field, 0.02, 0.06)
    d, tone = scales(u, v, 34, 28)
    edge = smooth(d, 0.72, 0.95)
    c = blend("#fbf6ec", "#f3e6d8", 0.5 + 0.4 * E.soft_noise(p, rng, 4, 3))
    c = blend(c, "#e6d3c4", edge * 0.45 * (1 - face))
    crimson = blend(blend("#e2401c", "#f2672a", tone * 0.7), "#b5240f", edge * 0.7)
    c = blend(c, crimson, red)
    # a little black, and only behind
    ink = smooth(E.soft_noise(warp, rng, 3.4, 3) - 0.3 - 2.0 * smooth(np.cos(lon), -0.35, 0.1)[None], 0.03, 0.08)
    c = blend(c, "#1d1a22", ink * 0.9)
    return c, normal_from(C.blur_wrap((1 - d) * (1 - face), 1.0), 0.9), None


def hawthorn():
    """The skin of a haw under boiled sugar: deep red, and its pale specks."""
    p, lon, z = belt()
    rng = np.random.default_rng(13)
    a = E.soft_noise(p, rng, 2.6, 3)
    c = blend("#8f0a10", "#bf1a14", 0.55 + 0.5 * a + 0.2 * (1 - np.abs(z[:, None] / S - 1)))
    c = blend(c, "#7a0a12", smooth(z[:, None] / S - 1, 0.55, 1.0) * 0.55 * np.ones_like(a))
    face = smooth(clear_face(lon, z, 0.62, 0.6), 0.3, 0.8)
    i = np.arange(300)
    h = 1 - 2 * (i + 0.5) / 300
    seeds = np.stack([np.cos(i * 2.39996) * np.sqrt(1 - h * h), np.sin(i * 2.39996) * np.sqrt(1 - h * h), h], -1) + rng.normal(size=(300, 3)) * 0.05
    speck = np.zeros_like(a)
    way = p / np.linalg.norm(p, axis=-1, keepdims=True)
    for s in seeds:
        s = s / np.linalg.norm(s)
        r = rng.uniform(0.012, 0.024)
        speck = np.maximum(speck, smooth(r + 0.004 - np.sqrt(np.maximum(2 - 2 * (way @ s), 0)), 0, 0.008))
    speck *= 1 - 0.85 * face
    c = blend(c, "#e9b184", speck * 0.9)
    return c, normal_from(0.25 * E.soft_noise(p, rng, 3.5, 2) - 0.25 * speck, 0.9), None


def gold_on_blue():
    """Deep blue glaze with flowers in gold, as on the good flower pot of the house."""
    o, gold = ['<rect width="2400" height="1700" fill="#000"/>'], 'fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"'

    def flower(x, y, q, turn=0):
        for ring, (k, n, w) in enumerate(((1.0, 8, 0.36), (0.62, 6, 0.3))):
            for i in range(n):
                a = (i + 0.5 * ring) * 360 / n + turn
                L, W = q * k, q * w
                o.append(f'<g transform="translate({x} {y}) rotate({a:.1f})"><path d="M0 {-L * .16:.0f}C{W} {-L * .3:.0f} {W} {-L * .86:.0f} {W * .24:.0f} {-L * .93:.0f}L0 {-L * .84:.0f}L{-W * .24:.0f} {-L * .93:.0f}C{-W} {-L * .86:.0f} {-W} {-L * .3:.0f} 0 {-L * .16:.0f}Z" fill="{"#000" if ring else "#fff"}" stroke="#fff" stroke-width="7"/>'
                         f'<path d="M0 {-L * .3:.0f}V{-L * .68:.0f}M{-W * .3:.0f} {-L * .36:.0f}L{-W * .42:.0f} {-L * .6:.0f}M{W * .3:.0f} {-L * .36:.0f}L{W * .42:.0f} {-L * .6:.0f}" {gold} stroke-width="6" style="stroke:{"#fff" if ring else "#000"}"/></g>')
        o.append(f'<circle cx="{x}" cy="{y}" r="{q * .17:.0f}" fill="#000" stroke="#fff" stroke-width="8"/><circle cx="{x}" cy="{y}" r="{q * .07:.0f}" fill="#fff"/>')

    def foliage(x, y, a, L):
        o.append(f'<path transform="translate({x:.0f} {y:.0f}) rotate({a:.0f})" d="M0 0C{L * .34:.0f} {-L * .25:.0f} {L * .3:.0f} {-L * .75:.0f} 0 {-L}C{-L * .3:.0f} {-L * .75:.0f} {-L * .34:.0f} {-L * .25:.0f} 0 0Z" fill="#fff"/><path transform="translate({x:.0f} {y:.0f}) rotate({a:.0f})" d="M0 {-L * .12:.0f}V{-L * .84:.0f}" {gold} stroke-width="5" style="stroke:#000"/>')

    for i, x in enumerate((1780, 2400, 0, 620)):
        y = 900
        for s in (-1, 1):
            o.append(f'<path d="M{x + s * 60} {y + 120}C{x + s * 190} {y + 330} {x + s * 330} {y + 60} {x + s * 250} {y - 120}C{x + s * 210} {y - 200} {x + s * 120} {y - 190} {x + s * 140} {y - 240}" {gold} stroke-width="11"/>')
            for dx, dy, a, L in ((170, 190, 130, 120), (270, 60, 60, 120), (275, -60, 100, 100), (215, -190, 20, 110), (120, 220, 190, 90)):
                foliage(x + s * dx, y + dy, a * s, L)
        flower(x, y, 205, 10 * i)
    # two small sprays below the face
    for s in (-1, 1):
        o.append(f'<path d="M{1200 + s * 20} 1330C{1200 + s * 110} 1360 {1200 + s * 200} 1310 {1200 + s * 290} 1220" {gold} stroke-width="9"/>')
        for dx, dy, a, L in ((90, 1345, 30, 76), (170, 1325, 140, 70), (220, 1290, 10, 80), (290, 1220, 50, 84)):
            foliage(1200 + s * dx, dy, a * s, L)
    flower(1200, 1318, 72)
    top, foot = float(Y(4.72)), float(Y(1.28))
    for y, h in ((top - 30, 14), (top + 128, 9), (foot, 14), (foot + 30, 7)):
        o.append(f'<rect y="{y:.0f}" width="2400" height="{h}" fill="#fff"/>')
    for i in range(20):  # lappets under the lip
        x = i * 120 + 60
        o.append(f'<path d="M{x - 52} {top - 12:.0f}C{x - 52} {top + 66:.0f} {x - 22} {top + 84:.0f} {x} {top + 116:.0f}C{x + 22} {top + 84:.0f} {x + 52} {top + 66:.0f} {x + 52} {top - 12:.0f}" {gold} stroke-width="9"/><circle cx="{x}" cy="{top + 32:.0f}" r="17" fill="#fff"/>')
    ink = drawn("goldblue", "".join(o))[..., 0]
    p, lon, z = belt()
    rng = np.random.default_rng(14)
    worn = 0.5 + 0.5 * E.soft_noise(p, rng, 26, 3)
    gold_ = ink * (0.86 + 0.14 * worn)
    c = blend("#0f1f63", "#1d3a92", 0.5 + 0.5 * E.soft_noise(p, rng, 2.5, 3))
    c = blend(c, "#eec168", gold_)
    return c, normal_from(C.blur_wrap(ink, 1.0), 1.0), gold_


def papercut():
    """Red paper cut with scissors and pasted on."""
    red, hole = 'fill="#c3201d"', "#faf3e6"
    o = [f'<rect width="2400" height="1700" fill="{hole}"/>']
    drop = lambda L, w: f"M0 0C{w} {-L * .35:.0f} {w * .7:.0f} {-L * .8:.0f} 0 {-L}C{-w * .7:.0f} {-L * .8:.0f} {-w} {-L * .35:.0f} 0 0Z"

    def put(x, y, a, d, fill, k=1.0):
        o.append(f'<path transform="translate({x:.0f} {y:.0f}) rotate({a:.1f}) scale({k})" d="{d}" fill="{fill}"/>')

    def window(x, y, q):
        """A round one for the window: a ring of saw teeth, a flower of eight, buds between its petals."""
        for i in range(40):
            put(x, y, i * 9, f"M-26 {-q * .92:.0f}L0 {-q * 1.06:.0f}L26 {-q * .92:.0f}Z", "#c3201d")
        o.append(f'<circle cx="{x}" cy="{y}" r="{q * .93:.0f}" {red}/><circle cx="{x}" cy="{y}" r="{q * .81:.0f}" fill="{hole}"/>')
        for i in range(8):
            a = i * 45
            o.append(f'<g transform="translate({x} {y}) rotate({a})"><path d="M0 {-q * .1:.0f}C{q * .34:.0f} {-q * .3:.0f} {q * .28:.0f} {-q * .74:.0f} 0 {-q * .84:.0f}C{-q * .28:.0f} {-q * .74:.0f} {-q * .34:.0f} {-q * .3:.0f} 0 {-q * .1:.0f}Z" {red}/>')
            for dx, L in ((0, .36), (-.1, .26), (.1, .26)):
                o.append(f'<path transform="translate({dx * q:.0f} {-q * .34:.0f}) rotate({dx * 120:.0f})" d="{drop(L * q, q * .045)}" fill="{hole}"/>')
            o.append("</g>")
            put(x + math.sin(math.radians(a + 22.5)) * q * .63, y - math.cos(math.radians(a + 22.5)) * q * .63, a + 22.5, drop(q * .22, q * .08), "#c3201d")
        o.append(f'<circle cx="{x}" cy="{y}" r="{q * .2:.0f}" fill="{hole}"/><circle cx="{x}" cy="{y}" r="{q * .14:.0f}" {red}/>')

    def carp(x, y, k, turn):
        o.append(f'<g transform="translate({x} {y}) scale({k} {abs(k)}) rotate({turn})"><path d="M-150 10C-120 -96 30 -110 110 -30L200 -110C196 -50 200 30 214 96L112 38C40 104 -110 100 -150 10Z" {red}/>'
                 f'<path d="M-40 -84Q20 -170 84 -120L64 -60Z" {red}/><path d="M-50 76Q-10 150 40 130L30 70Z" {red}/><circle cx="-98" cy="-10" r="17" fill="{hole}"/><circle cx="-98" cy="-10" r="8" {red}/>')
        for i, (cx, cy) in enumerate(((-46, -38), (-46, 0), (-46, 38), (-6, -46), (-6, -14), (-6, 20), (-6, 52), (34, -36), (34, 0), (34, 34), (72, -14), (72, 18))):
            o.append(f'<path transform="translate({cx} {cy})" d="M-13 -15C12 -14 12 14 -13 15C0 5 0 -5 -13 -15Z" fill="{hole}"/>')
        o.append(f'<path d="M132 -24L184 -70M138 4L188 0M130 28L186 62" stroke="{hole}" stroke-width="9" stroke-linecap="round"/></g>')

    for x in (690, 1710):
        window(x, 850, 255)
    window(0, 830, 250), window(2400, 830, 250)
    carp(985, 1290, 0.7, -12), carp(1415, 1290, -0.7, -12)
    for x in (330, 2070):
        for dy, a in ((1180, 0), (1180, 60), (1180, -60), (1180, 120), (1180, -120), (1180, 180)):
            put(x, dy, a, drop(105, 40), "#c3201d")
        o.append(f'<circle cx="{x}" cy="1180" r="20" fill="{hole}"/>')
    # a star on the crown and a border at the foot
    for i in range(12):
        x = i * 200 + 100
        put(x, 395, 0, f"M-88 -420L88 -420L60 -170C50 -70 26 -40 0 0C-26 -40 -50 -70 -60 -170Z", "#c3201d")
        put(x, 300, 0, drop(150, 34), hole)
        put(x + 100, 330, 180, drop(90, 26), "#c3201d")
    o.append(f'<rect y="1440" width="2400" height="40" {red}/>')
    for i in range(48):
        put(i * 50 + 25, 1444, 0, "M-22 4L0 -44L22 4Z", "#c3201d")
    px = drawn("papercut", "".join(o))[..., :3]
    p, lon, z = belt()
    face = smooth(clear_face(lon, z, 0.66, 0.72), 0.3, 0.6)
    on = smooth(px[..., 0] - px[..., 1], 0.25, 0.5) * (1 - face)
    pulp = periodic(1024, 191, 20, 200)
    c = blend(blend("#faf3e6", "#efe3cf", 0.5 + 0.3 * E.soft_noise(p, np.random.default_rng(15), 4, 3)), "#c3201d", on)
    return c * (1 + 0.02 * pulp)[..., None], normal_from(0.8 * C.blur_wrap(on, 1.0) + 0.008 * pulp, 1.6), None


SHELLS = {14: (golden_scales, dict(rough=0.5, sheen=("#7a5a20", 0.4))), 15: (koi, dict(rough=0.16, coat=0.6)), 16: (hawthorn, dict(rough=0.06, coat=1.0)),
          17: (gold_on_blue, dict(rough=0.12)), 18: (papercut, dict(rough=0.7))}


# ---------------------------------------------------------------- cloth of their own

def lion_picture(w=1024, h=512):
    """What is painted on the head of the lion, u round it with its face in the middle, v from the edge to the crown."""
    o = ['<defs><pattern id="s" width="86" height="60" patternUnits="userSpaceOnUse"><path d="M0 0A43 52 0 0 0 86 0M-43 30A43 52 0 0 0 43 30M43 30A43 52 0 0 0 129 30" fill="none" stroke="#d2521a" stroke-width="7"/><path d="M0 0A43 52 0 0 0 86 0M-43 30A43 52 0 0 0 43 30M43 30A43 52 0 0 0 129 30" fill="none" stroke="#fff0c0" stroke-width="2.5"/></pattern></defs>'
         '<rect width="2048" height="1024" fill="#f4a91d"/><rect width="2048" height="1024" fill="url(#s)"/>']
    flame = "M-150 0C-170 -130 -70 -150 -96 -270C-20 -210 0 -260 -8 -350C70 -280 40 -210 96 -190C150 -170 168 -90 150 0Z"
    for i in range(8):
        x = i * 256 + 128
        if 2 <= i <= 5:
            continue
        o.append(f'<g transform="translate({x} 1030)"><path d="{flame}" fill="#fff4dc"/><path transform="scale(.84)" d="{flame}" fill="#c8281b"/><path transform="scale(.5)" d="{flame}" fill="#f7c53a"/></g>')
    # the brow: a field of red with a white edge, clouds at its sides
    for k, c in ((1.0, "#fff4dc"), (0.95, "#1f7f5c"), (0.86, "#fff4dc"), (0.82, "#c8281b")):
        o.append(f'<path transform="translate(1024 1040) scale({k})" d="M-560 0C-600 -260 -480 -520 -300 -600C-180 -660 -80 -600 0 -690C80 -600 180 -660 300 -600C480 -520 600 -260 560 0Z" fill="{c}"/>')
    for s in (-1, 1):
        for x, y, q in ((150, 300, 46), (310, 410, 40), (400, 240, 36)):
            o.append(f'<path transform="translate({1024 + s * x} {y + 250}) scale({s * q / 40:.2f} {q / 40:.2f})" d="M-44 20C-60 -40 20 -62 34 -14C42 22 -8 34 -12 4C-12 -8 2 -14 10 -4" fill="none" stroke="#f9cf52" stroke-width="13" stroke-linecap="round"/>')
    px = svg("lion", 2048, 1024, "".join(o), w)
    return px * (1 + 0.02 * periodic(w, 192, 20, 160)[:h])[..., None]


def lantern_pictures(w=1024, h=512):
    """A fish of oiled paper on a frame of bamboo, with a light in it. The upper quarter is for its fins."""
    v, u = np.mgrid[0:h, 0:w].astype(float)
    u, v = (u + 0.5) / w, (v + 0.5) / h
    body = v < 0.74
    q = np.clip(v / 0.72, 0, 1)
    back = 1 - np.abs(q * 2 - 1)  # 1 along the back, 0 along the belly
    d, tone = scales((q * 1.0), 1 - u, 16, 24)
    c = blend("#fff0c0", "#ffa43c", smooth(back, 0.2, 0.66))
    c = blend(c, "#ea5220", smooth(back, 0.66, 0.97))
    head = smooth(u, 0.77, 0.775)
    edge = smooth(d, 0.74, 0.9) * (1 - head)
    c = blend(c, "#8e1c10", edge * smooth(back, 0.12, 0.35) * 0.85)
    c = blend(c, "#ffe29a", (d < 0.35) * 0.35 * (1 - head))
    gill = np.exp(-((u - 0.775 - 0.03 * np.cos((back - 0.5) * 3)) / 0.007) ** 2)
    c = blend(c, "#7f1a10", gill * 0.9)
    c = blend(c, "#e23a1c", head * smooth(back, 0.45, 0.6) * 0.9)
    c = blend(c, "#ffdf9a", head * np.exp(-((back - 0.35) / 0.1) ** 2) * 0.8)
    rib = np.exp(-(((u * 12.0) % 1 - 0.5) / 0.05) ** 2) * (u < 0.83)
    c = blend(c, "#8a3a14", rib * 0.45)
    # the fins: rays
    ray = np.abs(((u * 20) % 1) - 0.5) * 2
    f = np.clip((v - 0.76) / 0.24, 0, 1)
    fin = blend("#ffdc8a", "#e23a18", smooth(f, 0.1, 0.9))
    fin = blend(fin, "#8e1c10", smooth(ray, 0.84, 0.95) * 0.8)
    fin = blend(fin, "#fff0c8", smooth(f, 0.9, 0.95))
    c = np.where(body[..., None], c, fin)
    lit = np.where(body, 0.55 + 1.0 * (1 - back) + 0.1 * np.sin(u * math.pi), 0.6)[..., None]
    glow = c ** 1.1 * lit * np.array([1.0, 0.64, 0.2]) * np.where(body, 1 - 0.5 * rib, 1)[..., None]
    return c, glow


def lantern():
    def make():
        c, g = lantern_pictures()
        return C.picture("lantern", c), C.picture("lantern-glow", g)
    c, g = C.once("pic-lantern", make)
    return C.material("lantern", c, rough=0.55, emit=g, double=True)


C.MATERIALS.update({
    "lion": lambda: C.material("lion", C.once("pic-lion", lambda: C.picture("lion", lion_picture())), rough=0.5, sheen=("#5a3a20", 0.4), double=True),
    "lantern": lantern,
    "candy": lambda: C.material("candy", rough=0.05, coat=1.0),
    "amber": lambda: C.material("amber", rough=0.03, alpha=0.55, base=(0.95, 0.4, 0.05, 1), double=False),
})


# ---------------------------------------------------------------- on the head

def lion():
    """The head of a dancing lion, worn so that the egg looks out of its mouth."""
    rng = np.random.default_rng(61)
    rim = lambda l: 3.5 + 0.86 * np.exp(-(np.asarray(l) / 0.95) ** 4) + 0.06 * np.cos(l)
    hill = lambda l, z: 0.24 * np.exp(-(l / 0.9) ** 4 - ((z - 4.95) / 0.5) ** 2)
    off = lambda l, z, t: 0.2 + 0.2 * np.sin(np.clip(t * 1.1, 0, 1) * math.pi) + hill(l, z)
    n = 88
    g, p = cap(rim, off, "lion", (1, 1), n=n, rows=20)
    # the face of the picture is in its middle
    g.uv = [(a + 0.5, b) for a, b in g.uv]
    out, hang = [g], {}
    on = lambda l, z, more=0.0: on_egg(l, z, 0.2 + 0.2 + hill(np.asarray(l, float), np.asarray(z, float)) + more)

    # the lip: white wool over the brow of the egg and down its cheeks
    l = np.linspace(-1.95, 1.95, 52)
    e, en = on_egg(l, rim(l) + 0.02, 0.3)
    out.extend(roll(e, en, 0.17, "#fbf5e6", rng, 430, 0.48, 0.08, flow=(0, -0.1, -1)))
    # a second one of red behind it, higher, and round the back
    l2 = np.linspace(1.9, TAU - 1.9, 40)
    e, en = on_egg(l2, rim((l2 + math.pi) % TAU - math.pi) + 0.02, 0.28)
    out.extend(roll(e, en, 0.17, "#d23a22", rng, 150, 0.54, 0.105, flow=(0, 0, -1)))
    for s in (-1, 1):
        # eyes: white as an egg, rimmed with gold, under a lid of red
        c, nn = on(s * 0.43, 4.93, 0.05)
        m = frame(c, nn * [0.55, 1, 0.75])
        out.append(egg_shaped(m, (0.43, 0.3, 0.42), "glaze", "#fdf8ec", 20))
        out.append(egg_shaped(m @ T((-0.04 * s, 0.17, -0.04)), (0.25, 0.17, 0.25), "bead", "#120c0a", 18))
        out.append(egg_shaped(m @ T((-0.04 * s + 0.07, 0.335, 0.05)), (0.055, 0.03, 0.055), "glaze", "#ffffff", 8))
        k = circle(30)
        out.append(tube(np.stack([np.cos(k) * 0.44, 0 * k + 0.05, np.sin(k) * 0.43], -1), 0.055, "gilt", 6, tint="#eebb4c", closed=True).move(m))
        lid = [np.stack([np.cos(a) * 0.47 * math.cos(t), 0.345 * np.sin(a) * math.cos(t) + 0.0 * a, np.full(13, 0.46 * math.sin(t))], -1) for t in np.linspace(0.62, 1.5, 6) for a in [np.linspace(0, math.pi, 13)]]
        out.append(grid(lid, "paint", tint="#c8281b", closed=False).move(m @ R(-10 * s, "Y")))
        # brows of long white hair that turn up at their ends
        k = np.linspace(0, 1, 12)
        q, qn = on(s * (0.2 + 0.72 * k), 5.24 + 0.2 * np.sin(k * math.pi * 0.9) + 0.14 * k ** 3, 0.12)
        out.extend(roll(q, qn, 0.12 * np.sin(math.pi * (0.2 + 0.72 * k)) + 0.02, "#2f9a72", rng, 100, 0.42, 0.062, flow=(s, 0, 0.55)))
        # ears
        c, _ = on_egg(s * 1.28, 4.72, 0.36)
        ear = T(c) @ R(s * 30, "Z") @ R(s * 52, "Y")
        for w, h, t_, tint, mat, y in ((0.4, 0.66, 0.15, "#f4a91d", "felt", 0.0), (0.26, 0.48, 0.1, "#c8281b", "felt", -0.09)):
            out.append(egg_shaped(ear @ T((0, y, 0.42)), (w, t_, h), mat, tint, 18, (2, 1)))
        a = np.linspace(-0.5, math.pi + 0.5, 20)
        edge = np.stack([np.cos(a) * 0.4, 0 * a - 0.02, 0.42 + np.sin(a) * 0.66], -1)
        i = np.arange(96) % 20
        nn = np.stack([np.cos(a), 0 * a - 0.2, np.sin(a)], -1)[i]
        m = np.stack([0 * a, 0 * a - 1, 0 * a], -1)
        out.extend(q.move(ear) for q in [tube(edge, 0.09, "felt", 6, (5, 0.5), "#e9e2d2"), locks(edge[i] + rng.normal(size=(96, 3)) * 0.03, m[i], nn, 0.34, 0.066, "#fbf5e6", rng, lift=0.25, wild=0.3)])
        # balls of red wool at the corners of the mouth
        c, _ = on_egg(s * 1.02, 3.84, 0.52)
        out += pompom(c, 0.2, "#d23a22", 7, 48)
        # and two that nod on springs
        c, _ = on_egg(s * 0.62, 5.5, 0.38)
        top = np.array([s * 0.5, 0.02, 1.02])
        k = np.linspace(0, 1, 34)
        coil = top * k[:, None] + np.stack([np.cos(k * 44) * 0.06, np.sin(k * 44) * 0.06, 0 * k], -1)
        hang[f"swingT{'LR'[s > 0]}"] = ([q.move(T(c)) for q in [tube(coil, 0.02, "gilt", 3, tint="#e8b54a"), *pompom(top, 0.24, "#f7c53a" if s > 0 else "#4aa3c8", 9, 60)]], c)
    # the nose: broad, with two nostrils
    c, nn = on(0, 4.58, 0.06)
    m = frame(c, nn)
    out.append(egg_shaped(m, (0.27, 0.2, 0.19), "paint", "#1f8f66", 18))
    for s in (-1, 1):
        out.append(egg_shaped(m @ T((s * 0.2, 0.0, -0.05)), (0.15, 0.17, 0.14), "paint", "#25a376", 14))
        out.append(egg_shaped(m @ T((s * 0.14, 0.15, -0.1)), (0.055, 0.04, 0.045), "matte", "#0e2a20", 8))
    # the mirror on its brow, which frightens what is evil
    c, nn = on(0, 5.2, 0.12)
    m = frame(c, nn)
    out.append(egg_shaped(m, (0.24, 0.07, 0.24), "silver", "#e9edf2", 20))
    k = circle(24)
    out.append(tube(np.stack([np.cos(k) * 0.25, 0 * k + 0.03, np.sin(k) * 0.25], -1), 0.055, "gilt", 6, tint="#eebb4c", closed=True).move(m))
    # one horn
    k = np.linspace(0, 1, 11)
    horn = np.stack([0 * k, -0.42 - 0.12 * np.sin(k * math.pi) + 0.34 * k ** 2, 5.72 + 1.05 * k], -1)
    h = tube(horn, 0.3 * (1 - k ** 2.2 * 0.72), "paint", 14)
    h.tint[: 14 * 11] = np.repeat(np.array([lin("#c8281b") if i % 2 else lin("#f7c53a") for i in range(11)]), 14, 0)
    h.tint[14 * 11:] = lin("#f7c53a")
    out += [h, ball(tuple(horn[-1]), 0.1, "gilt", "#eebb4c", 10)]
    # a mane from the horn down the back
    for s, tint in ((-0.22, "#fbf6ea"), (0.0, "#d23a22"), (0.22, "#fbf6ea")):
        k = np.linspace(0, 1, 16)
        z = 5.86 - 2.1 * k ** 1.5
        y = np.interp(z, [3.6, 4.2, 4.8, 5.3, 5.75], [0, 0, 0, 0, 0])
        q, qn = on_egg(math.pi + s * (1.0 + 0.5 * (1 - k)), np.clip(z, 0, 5.62), 0.5)
        q[:, 2] += y
        out.extend(roll(q, qn, 0.15, tint, rng, 84, 0.58, 0.105, flow=(s * 1.5, 0.2, -1)))
    return {"hat": out, **hang}


def fish_lantern():
    """A carp of paper with a light in it, carried through the village on the fifteenth. It lies curled round the head,
    with its face to the front and its tail in the air."""
    n, rows = 28, 64
    k = np.linspace(0, 1, rows)
    t = circle(n)
    # from the tail on the right, round the back and the left, over the brow to the mouth; x, y, z and how thick
    way = np.array([(2.02, -0.42, 6.05, 0.2), (1.98, 0.3, 5.55, 0.34), (1.5, 1.35, 5.1, 0.52), (0.2, 2.05, 4.98, 0.66), (-1.25, 1.55, 5.1, 0.76), (-1.95, 0.3, 5.35, 0.84),
                    (-1.5, -1.05, 5.62, 0.9), (-0.62, -1.85, 5.5, 0.94), (-0.1, -2.35, 5.2, 0.9), (0.02, -2.72, 5.0, 0.7), (0.03, -2.95, 4.9, 0.36)])
    at = np.linspace(0, 1, len(way))
    way = np.stack([np.interp(k, at, way[:, c]) for c in range(4)], -1)
    for _ in range(14):
        way[1:-1] = (way[:-2] + 2 * way[1:-1] + way[2:]) / 4
    path, high = way[:, :3], way[:, 3].copy()
    head = k > 0.84
    high[head] = np.interp(k[head], [0.84, 0.9, 0.95, 0.985, 1], [high[~head][-1], 0.9, 0.76, 0.52, 0.26])
    # nothing of it is inside the egg
    z = np.linspace(2.8, 5.69, 120)
    for _ in range(3):
        for i, c in enumerate(path):
            q = math.hypot(c[0], c[1])
            r = np.array([float(egg_r(h)) for h in z])
            j = np.argmin((r - q) ** 2 + (z - c[2]) ** 2)
            near = np.array([c[0] / q * r[j], c[1] / q * r[j], z[j]])
            _, nn = on_egg(math.atan2(c[0], -c[1]), float(z[j]))
            gap = float(np.dot(c - near, nn))
            if gap < high[i] * 0.84:
                path[i] = c + np.array(nn) * (high[i] * 0.84 - gap)
        path[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
    unit = lambda x: x / np.linalg.norm(x, axis=-1, keepdims=True)
    along = unit(np.gradient(path, axis=0))
    out_ = np.stack([path[:, 0], path[:, 1], 0 * k], -1)
    up = unit(out_) * np.interp(k, [0, 0.55, 0.8, 1], [0.55, 0.5, 0.1, 0.0])[:, None] + [0, 0, 1]
    up = unit(up - (up * along).sum(-1, keepdims=True) * along)
    side = np.cross(up, along)
    wide = high * np.interp(k, [0, 0.3, 0.86, 1], [0.6, 0.88, 1.06, 1.1])
    # paper between the hoops falls in a little
    hollow = 1 - 0.06 * np.abs(np.cos(k * 12 * math.pi)) ** 0.7 * (k < 0.8)
    ring = path[:, None] - np.cos(t)[None, :, None] * up[:, None] * (high * hollow)[:, None, None] + np.sin(t)[None, :, None] * side[:, None] * (wide * hollow)[:, None, None]
    uvs = [[(x, 0.72 * i / n) for i in range(n + 1)] for x in k]
    out = [grid(ring, "lantern", uvs=uvs, cap0=True, cap1=True)]
    bamboo = "#8a4a20"
    for x in (np.arange(10) + 0.5) / 12:  # the hoops of its frame, and the long ribs
        i = int(round(x * (rows - 1)))
        out.append(tube(path[i] + (ring[i] - path[i]) * 1.012, 0.027, "wood", 5, (4, 0.1), bamboo, closed=True))
    for j in (4, 9, 14, 19, 24):
        rib = path[2:54] + (ring[2:54, j] - path[2:54]) * 1.01
        out.append(tube(rib[::2], 0.018, "wood", 4, (8, 0.1), bamboo))

    def fin(points, tips, bend, cols=12, deep=5):
        """Between a line on the fish and a line in the air."""
        points, tips = np.asarray(points, float), np.asarray(tips, float)
        q = np.linspace(0, 1, deep)
        x = np.linspace(0, len(points) - 1, cols)
        lay = lambda p: np.stack([np.interp(x, range(len(p)), p[:, c]) for c in range(3)], -1)
        A, B = lay(points), lay(tips)
        across = np.cross(A[-1] - A[0], (B - A).mean(0))
        wave = np.cos(np.arange(cols) * math.pi) * 0.035
        g = [A + (B - A) * f + np.array(bend) * f * f + across / (np.linalg.norm(across) + 1e-9) * (wave * f)[:, None] for f in q]
        return grid(g, "lantern", uvs=[[(i / (cols - 1) * 0.5, 0.78 + 0.2 * f) for i in range(cols)] for f in q], closed=False)

    I = lambda x: int(round(x * (rows - 1)))
    P = lambda x, h, w=0.0: path[I(x)] + up[I(x)] * high[I(x)] * h + side[I(x)] * wide[I(x)] * w
    back = np.linspace(0.36, 0.82, 12)
    sail = 0.62 * np.sin(np.linspace(0.12, 1, 12) * math.pi * 0.93) ** 0.7
    out.append(fin([P(x, 0.97) for x in back], [P(x - 0.02, 1) + up[I(x)] * d for x, d in zip(back, sail)], (0, 0, 0), 23))
    # the tail stands up, in two lobes like a flag, its broad side to the front
    root = path[0]
    for tips in (((0.04, 0, 0.4), (-0.26, -0.06, 0.72), (-0.68, -0.1, 0.9), (-1.1, -0.12, 0.84), (-1.26, -0.12, 0.44)), ((0.04, 0, 0.4), (0.34, -0.02, 0.72), (0.78, 0.02, 0.84), (1.14, 0.06, 0.66), (1.2, 0.06, 0.2))):
        s = np.sign(tips[-1][0])
        foot = [root + [0.01 * s, 0, 0.1], root + [0.06 * s, 0, 0.08], root + [0.12 * s, 0, 0.03], root + [0.17 * s, 0, -0.05], root + [0.2 * s, 0, -0.14]]
        out.append(fin(foot, [root + np.array(q) for q in tips], (0.06 * s, -0.12, 0), 19, 7))
    out.append(tube(round_(0.2, 0, 18) * [1, 1, 1] + root, 0.05, "yarn", 6, (6, 1), "#e9b044", closed=True))
    for s in (-1, 1):
        # fins at its breast, spread to both sides
        x = (0.78, 0.82, 0.86)
        out.append(fin([P(q, -0.25, s * 0.93) for q in x], [P(q, -0.25, s * 0.93) + np.array([s * a, b, c]) for q, (a, b, c) in zip(x, ((0.95, 0.35, 0.5), (1.12, 0.05, 0.06), (0.7, -0.05, -0.34)))] if s else [], (0, 0, -0.08), 10, 5))
        # eyes as large as coins, which look ahead
        i = I(0.925)
        c = P(0.925, 0.56, s * 0.8)
        m = frame(c, unit(np.array([s * 0.62, -0.86, 0.3])))
        for r, y, tint, mat in ((0.37, -0.02, "#f2b233", "gilt"), (0.315, 0.05, "#fff8e8", "glaze"), (0.185, 0.13, "#140d0b", "bead")):
            out.append(egg_shaped(m @ T((-s * 0.03 if mat == "bead" else 0, y, 0)), (r, 0.11, r), mat, tint, 18))
        # whiskers
        q = np.linspace(0, 1, 9)
        w = P(0.985, -0.5, s * 0.75) + np.stack([s * (0.5 * q + 0.1 * np.sin(q * 3)), -0.16 * np.sin(q * 3), -0.05 * q + 0.22 * q * q - 0.28 * np.sin(q * 3)], -1)
        out.append(tube(w, 0.042 * (1 - 0.6 * q), "yarn", 5, (4, 1), "#c8281b"))
    # an open mouth
    a_ = circle(20)
    mouth = path[-1] + along[-1] * 0.03
    out.append(tube(mouth + 0.27 * np.cos(a_)[:, None] * up[-1] + 0.33 * np.sin(a_)[:, None] * side[-1], 0.085, "paint", 8, tint="#c8281b", closed=True))
    out.append(egg_shaped(frame(mouth, along[-1]), (0.28, 0.03, 0.22), "matte", "#5a140c", 14))
    # a cord round the head holds it
    l = circle(56)
    e, _ = on_egg(l, 4.42 + 0.12 * np.cos(l), 0.06)
    out.append(tube(e, 0.07, "yarn", 7, (26, 1), "#e9b044", closed=True))
    hang = {}
    for name, x, y, L in (("swingL", -2.02, -0.1, 0.66), ("swingR", 2.02, 0.1, 0.66)):
        c = np.array([x, y, 4.42])
        hang[name] = ([tube([c, c - [0, 0, 0.2]], 0.025, "yarn", 5, (2, 1), "#e9b044"), ball(tuple(c - [0, 0, 0.27]), 0.11, "glaze", "#3aa57c", 12), *tassel(c - [0, 0, 0.34], L, "#c8281b", 3, 34)], c)
    return {"hat": out, **hang}


def haw(c, r, seed, spin=0.0, squash=0.92):
    """One candied haw with its crown, its specks, and the pale ring where it was cut."""
    rng = np.random.default_rng(seed)
    out = []
    g = ball((0, 0, 0), r, "candy", "#b81414", 24, squash=squash)
    # five soft ribs
    a = np.arctan2(g.v[:, 0], -g.v[:, 1])
    g.v[:, :2] *= (1 + 0.025 * np.cos(a * 5))[:, None]
    g.tint *= (0.8 + 0.45 * np.clip(0.5 + g.v[:, 2] / r * 0.5, 0, 1) + 0.12 * np.cos(a * 5))[:, None]
    out.append(g)
    for d in on_ball(46, rng):
        d = d * [1, 1, 0.8]
        d /= np.linalg.norm(d)
        p = d * [r, r, r * squash]
        out.append(egg_shaped(frame(p, d), (0.032, 0.012, 0.032), "glaze", "#f0c08e", 5))
    return [p.move(T(c) @ R(spin, "Z")) for p in out]


def haws():
    """Two more above the egg, which is the third."""
    lean = T((0, 0.05, 5.5)) @ R(7, "Y") @ R(-3, "X")
    out = []
    k = np.linspace(0, 1, 12)
    out.append(tube(np.stack([0 * k, 0 * k, -0.1 + 1.46 * k], -1), np.interp(k, [0, 0.93, 1], [0.085, 0.08, 0.02]), "wood", 8, (2, 0.15), "#ffe4b0"))
    for z, r, s in ((0.42, 0.56, 1), (1.1, 0.38, 2)):
        out += haw((0, 0, z), r, s, 30 * s)
        # the little star left of its flower
        for i in range(5):
            a = i * TAU / 5
            out.append(egg_shaped(T((math.sin(a) * 0.17, -math.cos(a) * 0.17, z + r * 0.9)) @ Matrix.Rotation(a, 4, "Z") @ R(35, "X"), (0.06, 0.15, 0.03), "matte", "#5a2a16", 6))
    # sugar that ran down and set: a skin over the crown of the egg with drops at its edge
    out = [p.move(lean) for p in out]
    drip = lambda l: 4.72 + 0.14 * np.cos(l) - 0.34 * np.clip(np.cos(l * 7 + 0.9 * np.sin(l * 2)), 0, 1) ** 3 + 0.05 * np.sin(l * 4)
    skin, _ = cap(drip, lambda l, z, t: 0.02 + 0.07 * np.clip(1 - t * 2.5, 0, 1) ** 0.5 * 0 + 0.07 * np.sin(np.clip(t * 6, 0, 1) * math.pi / 2), "amber", (1, 1), n=126, rows=12)
    out.append(skin)
    for l in (np.arange(7) * TAU / 7):
        fine = np.linspace(l - 0.25, l + 0.25, 41)
        q = fine[np.argmin(drip(fine))]
        p, nn = on_egg(q, drip(q) + 0.05, 0.05)
        out.append(egg_shaped(frame(p, nn), (0.09, 0.07, 0.13), "amber", "#ffffff", 10))
    return out


def small_leaf(L, W, tint, fold=0.25):
    rows = []
    for t, w in ((0, 0.12), (0.3, 0.9), (0.65, 0.85), (1, 0.04)):
        rows.append([(-w * W, fold * w * W - 0.18 * L * t * t, L * t), (0, -0.18 * L * t * t, L * t), (w * W, fold * w * W - 0.18 * L * t * t, L * t)])
    g = grid(rows, "leaf", closed=False)
    g.tint = np.array([lin(tint) * k for t in (0.75, 0.95, 1.1, 1.2) for k in (1.0, 1.5, 1.0)])
    return g


def kumquats():
    """Every house has one at the door in the first month: a round tree full of gold. The egg is its pot."""
    rng = np.random.default_rng(66)
    out, hang = [], {}
    rim = 4.84
    r = float(egg_r(rim))
    tilt = T((0, 0.03, rim)) @ R(-5, "X")
    # the lip of the pot and the earth in it, with moss
    out.append(lathe([(r - 0.02, -0.06), (r + 0.13, -0.03), (r + 0.25, 0.05), (r + 0.28, 0.16), (r + 0.2, 0.25), (r + 0.05, 0.26), (r - 0.04, 0.18)], "glaze", 56, tint="#1a3186").move(tilt))
    for q, z in ((r + 0.285, 0.12), (r + 0.1, 0.275)):
        out.append(tube(round_(q, z, 56), 0.035, "gilt", 5, tint="#eebb4c", closed=True).move(tilt))
    bed = [(r - 0.02, 0.16), (r - 0.3, 0.42), (r - 0.75, 0.68), (0.3, 0.9)]
    out.append(lathe(bed, "felt", 40, (5, 1.4), "#5d7f33", cap1=True).move(tilt))
    i = rng.uniform(0, 1, 420)
    a = rng.uniform(0, TAU, 420)
    q, z = np.interp(i, [0, .3, .7, 1], [b[0] for b in bed]), np.interp(i, [0, .3, .7, 1], [b[1] for b in bed])
    pts = np.stack([np.sin(a) * q, -np.cos(a) * q, z], -1)
    nn = np.stack([np.sin(a) * 0.5, -np.cos(a) * 0.5, 0 * a + 0.85], -1)
    out.append(locks(pts[:260], nn[:260] / np.linalg.norm(nn[:260], axis=1, keepdims=True), rng.normal(size=(260, 3)), 0.15, 0.07, "#7d9f3e", rng, lift=1.0, jitter=0.35).move(tilt))
    # a few white pebbles
    for a, q in ((0.35, 0.1), (0.62, 0.16), (-0.5, 0.12), (-0.2, 0.06), (1.3, 0.1), (-1.5, 0.14)):
        out.append(egg_shaped(tilt @ T((math.sin(a) * (r - 0.14), -math.cos(a) * (r - 0.14), 0.3 + q * 0.3)) @ Matrix.Rotation(a * 3, 4, "Z"), (0.13 + q * 0.3, 0.11, 0.08), "flesh", "#e9e4d8", 10))
    k = np.linspace(0, 1, 6)
    out.append(tube(np.stack([0.06 * np.sin(k * 4), 0 * k, 5.6 + 0.2 * k], -1), 0.13 - 0.03 * k, "wood", 8, (1, 0.4), "#8a6a4a"))
    # the crown: wider below than above
    mid = np.array([0, 0.05, 5.98])
    size = lambda d: np.array([1.74, 1.58, 0.74]) * (1 - 0.14 * d[..., 2:3])
    out.append(egg_shaped(T(mid), (1.4, 1.28, 0.58), "matte", "#16350f", 18))
    golden = lambda m, j=0.0: (lambda i: np.stack([np.cos(i * 2.39996) * np.sqrt(1 - (1 - 2 * (i + 0.5) / m) ** 2), np.sin(i * 2.39996) * np.sqrt(1 - (1 - 2 * (i + 0.5) / m) ** 2), 1 - 2 * (i + 0.5) / m], -1))(np.arange(m))
    for d in golden(300):
        d = d + rng.normal(size=3) * 0.1
        d /= np.linalg.norm(d)
        p = mid + d * size(d) * rng.uniform(0.78, 0.97)
        way = d * 0.7 + rng.normal(size=3) * 0.55 + [0, 0, 0.1]
        m = frame(p, d + rng.normal(size=3) * 0.35, rng.uniform(0, TAU)) @ R(float(rng.uniform(-50, -12)), "X")
        out.append(small_leaf(rng.uniform(0.4, 0.62), rng.uniform(0.12, 0.17), rng.choice(["#2f6a26", "#3d7f2c", "#4f9434", "#285c22"])).move(m))
    for d in golden(32):
        d = d + rng.normal(size=3) * 0.14
        d /= np.linalg.norm(d)
        if d[2] < -0.75:
            continue
        p = mid + d * size(d) * 0.98
        q = float(rng.uniform(0.2, 0.26))
        out.append(egg_shaped(T(p), (q, q, q * 1.14), "flesh", rng.choice(["#f58a12", "#f79a1c", "#ef7a0e", "#f9ab2c"]), 12))
        out.append(egg_shaped(T(p + [0, 0, q * 1.12]), (0.05, 0.05, 0.03), "leaf", "#4f7a2c", 6))
    # red envelopes, a gold coin printed on each
    for name, l, z, turn in (("swingA", -0.62, 5.95, -6), ("swingB", 0.5, 5.82, 8), ("swingC", 1.75, 5.95, 0), ("swingD", -1.9, 5.88, 0)):
        d = np.array([math.sin(l), -math.cos(l), 0])
        at = np.array([d[0] * 1.74, 0.05 + d[1] * 1.62, z])
        m = frame(at, d, math.radians(turn))
        w, h, t = 0.24, 0.38, 0.03
        box = lambda w, h, t, o=0.0: grid([[(-w, -t, -h + o), (w, -t, -h + o), (w, t, -h + o), (-w, t, -h + o)], [(-w, -t, h + o), (w, -t, h + o), (w, t, h + o), (-w, t, h + o)]], "paint", tint="#c81e1a", cap0=True, cap1=True, smooth=False)
        card = [box(w, h, t, -0.62).move(m), tube([(0, 0, 0), (0, 0, -0.22)], 0.018, "yarn", 4, (2, 1), "#e9b044").move(m),
                egg_shaped(m @ T((0, 0.035, -0.66)), (0.13, 0.014, 0.13), "gilt", "#f0c055", 16),
                tube([(-w, 0.034, -0.36), (0, 0.036, -0.46), (w, 0.034, -0.36)], 0.014, "gilt", 4, tint="#f0c055").move(m)]
        hang[name] = (card, at)
    return {"hat": out, **hang}


# ---------------------------------------------------------------- what it stands in

def drum():
    """The big drum that the lion dances to."""
    n = 64
    prof = [(2.3, 0.0), (2.4, 0.02), (2.44, 0.1), (2.56, 0.3), (2.6, 0.47), (2.56, 0.64), (2.44, 0.84), (2.4, 0.92)]
    fine = np.linspace(0, len(prof) - 1, 18)
    prof = [(float(np.interp(k, range(8), [q[0] for q in prof])), float(np.interp(k, range(8), [q[1] for q in prof]))) for k in fine]
    out = [lathe(prof, "paint", n, tint="#b81a16")]
    # the skin, drawn over the edge, and a little down where the egg stands
    hide = lathe([(2.47, 0.8), (2.475, 0.9), (2.42, 0.99), (2.3, 1.02), (2.05, 1.0), (1.85, 0.93), (1.4, 0.8)], "flesh", n, tint="#ecd9b0")
    hide.tint *= (1 + 0.05 * np.sin(np.arctan2(hide.v[:, 0], hide.v[:, 1]) * 9 + hide.v[:, 2] * 20))[:, None]
    out.append(hide)
    for z, r in ((0.84, 2.475), (0.12, 2.44)):
        for i in range(44):
            a = i * TAU / 44
            out.append(egg_shaped(T((math.sin(a) * r, -math.cos(a) * r, z)) @ Matrix.Rotation(a, 4, "Z"), (0.07, 0.045, 0.07), "gilt", "#eebb4c", 8))
    # clouds in gold round its belly
    for i in range(10):
        a = (i + 0.5) * TAU / 10
        for s in (-1, 1):  # a cloud: two scrolls that meet
            k = np.linspace(0, 1, 22)
            q = 0.17 * (1 - 0.72 * k)
            x, z = s * (0.2 + q * np.cos(k * 8.5 + 2.2)), 0.46 + q * np.sin(k * 8.5 + 2.2)
            r = np.interp(z, [p[1] for p in prof], [p[0] for p in prof]) + 0.01
            out.append(tube(np.stack([np.sin(a + x / r) * r, -np.cos(a + x / r) * r, z], -1), 0.03 * (1 - 0.3 * k), "gilt", 5, tint="#eebb4c"))
    for s in (-1, 1):  # rings to carry it
        a = s * math.pi / 2
        m = T((math.sin(a) * 2.66, -math.cos(a) * 2.66, 0.62)) @ Matrix.Rotation(a, 4, "Z")
        out.append(egg_shaped(m, (0.13, 0.1, 0.13), "gilt", "#d9a33a", 12))
        k = circle(22)
        out.append(tube(np.stack([np.cos(k) * 0.2, 0 * k - 0.1, -0.2 + np.sin(k) * 0.2], -1), 0.04, "gilt", 6, tint="#eebb4c", closed=True).move(m))
    return out


def waves():
    """Water as it is carved and painted: crests that curl over, white where they break."""
    out = []
    a = circle(72)
    bed = [(2.45, 0.0), (2.5, 0.06), (2.44, 0.22), (2.2, 0.36), (1.9, 0.44), (1.4, 0.4)]
    g = lathe(bed, "glaze", 72, tint="#1d5f9e")
    g.v[:, 2] += 0.05 * np.sin(np.arctan2(g.v[:, 0], g.v[:, 1]) * 12) * (g.v[:, 2] > 0.1)
    out.append(g)

    def crest(r, at, H, blue, foam, thick):
        """Rises from the water and rolls up, seen from the side as in an old picture."""
        k = np.linspace(0, 1, 26)
        t = np.clip((k - 0.3) / 0.7, 0, 1)
        q = 0.33 * H * (1 - 0.74 * t)
        turn = math.pi - t * math.pi * 1.95
        x = np.where(k < 0.3, -0.42 * H * np.maximum(0, 1 - k / 0.3) ** 1.5 - 0.33 * H, q * np.cos(turn) + 0.02 * H * t)
        z = np.where(k < 0.3, H * 0.52 * (k / 0.3), H * 0.52 + q * np.sin(turn) * 1.1)
        a = at + x / r
        out_ = r + 0.13 * np.sin(k * math.pi)
        pts = np.stack([np.sin(a) * out_, -np.cos(a) * out_, z + 0.08], -1)
        up = np.stack([np.sin(a), -np.cos(a), 0.25 + 0 * a], -1)
        w = thick * (0.3 + 0.7 * np.sin(np.clip(0.5 - k * 0.42, 0, 1) * math.pi)) * (1 - 0.3 * k)
        g = tube(pts, w, "glaze", 10, up=up, flat=0.8)
        white = smooth(k, 0.42, 0.72)
        # a white edge all along on the outer side
        ring = np.arange(10) / 10 * TAU
        edge = np.clip(np.cos(ring)[None] * 1.6 - 0.75, 0, 1)
        mix = np.clip(white[:, None] + edge, 0, 1)
        g.tint[: 260] = (lin(blue) * (0.8 + 0.5 * k)[:, None, None] * (1 - mix[..., None]) + lin(foam) * mix[..., None]).reshape(-1, 3)
        g.tint[260:] = lin(foam)
        side = np.stack([np.cos(a), np.sin(a), 0 * a], -1)
        drops = []
        for j, big in ((9, 0.1), (12, 0.12), (15, 0.1), (18, 0.08)):
            away = side[j] * math.cos(turn[j]) + np.array([0, 0, 1]) * math.sin(turn[j])
            drops.append(ball(tuple(pts[j] + away * (w[j] + big * 0.3) + up[j] * 0.03), big, "glaze", foam, 8))
        return [g, *drops]

    for i in range(9):
        out += crest(2.12, i * TAU / 9 + 0.2, 1.2 + 0.1 * math.sin(i * 2.3), "#2a6fb0", "#f6fbfb", 0.25)
    for i in range(10):
        out += crest(2.4, i * TAU / 10, 0.78 + 0.07 * math.sin(i * 1.7), "#1c4f96", "#ffffff", 0.19)
    return out


def straw_bundle():
    """What the man with the haws carries over his shoulder, set down: straw bound with red cord."""
    rng = np.random.default_rng(67)
    out = []
    out.append(lathe([(2.1, 0.0), (2.22, 0.05), (2.24, 0.5), (2.2, 0.86), (1.95, 0.9), (1.5, 0.8)], "yarn", 48, (30, 1), "#a9853f"))
    for i in range(150):
        a = i * TAU / 150 + rng.uniform(-0.02, 0.02)
        r = 2.27 + rng.uniform(-0.03, 0.06)
        lean, top = rng.uniform(-0.08, 0.08), rng.uniform(0.84, 1.04)
        k = np.array([0, 0.25, 0.5, 0.75, 1.0])
        rr = r + np.array([0.12, 0.02, -0.03, 0.02, 0.12]) + np.array([0, 0, 0, 0, 1]) * rng.uniform(-0.02, 0.05)
        q = a + lean * k
        out.append(tube(np.stack([np.sin(q) * rr, -np.cos(q) * rr, top * k + 0.01], -1), rng.uniform(0.045, 0.062), "yarn", 4, (1, 0.5), lin(rng.choice(["#dcb564", "#ecd08a", "#c89c48", "#e2c070"])), caps=True))
    for _ in range(140):  # the cut ends on top
        a, r = rng.uniform(0, TAU), rng.uniform(1.85, 2.3)
        out.append(tube([(math.sin(a) * r, -math.cos(a) * r, 0.78), (math.sin(a) * (r + 0.02), -math.cos(a) * (r + 0.02), rng.uniform(0.9, 1.04))], 0.045, "yarn", 4, (1, 0.5), lin(rng.choice(["#ecd08a", "#f3dfa8", "#d9b466"]))))
    for z in (0.3, 0.38, 0.64, 0.72):
        out.append(tube(round_(2.32, z, 48), 0.05, "yarn", 6, (30, 1), "#c3231b", closed=True))
    for s, l, tilt in ((-1, -1.45, -26), (1, 1.45, 26), (1, 1.95, 30)):  # small skewers left and right
        m = T((math.sin(l) * 2.25, -math.cos(l) * 2.25, 0.5)) @ Matrix.Rotation(l, 4, "Z") @ R(34, "X")
        out.append(tube([(0, 0, 0), (0, 0, 1.72)], [0.04, 0.03], "wood", 6, (1, 0.1), "#ffe4b0").move(m))
        for j, z in enumerate((0.72, 1.06, 1.38)):
            g = ball((0, 0, z), 0.2 - 0.012 * j, "candy", "#c81a16", 12, squash=0.9).move(m)
            out.append(g)
    return out


def sweet_box():
    """The round box of lacquer that is offered to guests, full: melon seeds, candied lotus, dates, sweets in paper."""
    rng = np.random.default_rng(68)
    n = 96
    out = [lathe([(2.45, 0.0), (2.58, 0.02), (2.62, 0.14), (2.68, 0.46), (2.69, 0.6), (2.66, 0.66), (2.57, 0.66), (2.54, 0.6), (2.52, 0.4)], "paint", n, tint="#8e1513")]
    for r, z, q in ((2.675, 0.64, 0.035), (2.64, 0.16, 0.03)):
        out.append(tube(round_(r, z, n), q, "gilt", 6, tint="#eebb4c", closed=True))
    out.append(lathe([(2.54, 0.4), (1.4, 0.4)], "paint", 64, tint="#5d0d0c"))
    out.append(lathe([(1.92, 0.4), (1.92, 0.74), (1.86, 0.78), (1.76, 0.74), (1.5, 0.5)], "paint", 64, tint="#8e1513"))
    out.append(tube(round_(1.9, 0.77, 64), 0.03, "gilt", 6, tint="#eebb4c", closed=True))
    for i in range(20):  # clouds and dots on its side
        a = i * TAU / 20
        k = np.linspace(0, 1, 12)
        rr = 2.655 + 0.012
        q = a + (k - 0.5) * 0.19
        out.append(tube(np.stack([np.sin(q) * rr, -np.cos(q) * rr, 0.38 + 0.09 * np.sin(k * TAU)], -1), 0.022, "gilt", 4, tint="#eebb4c"))
    cells = 8
    for i in range(cells):
        a = (i + 0.5) * TAU / cells
        wall = [[(-0.03, -2.55, 0.4), (0.03, -2.55, 0.4), (0.03, -2.55, 0.76), (-0.03, -2.55, 0.76)], [(-0.03, -1.9, 0.4), (0.03, -1.9, 0.4), (0.03, -1.9, 0.76), (-0.03, -1.9, 0.76)]]
        out.append(grid(wall, "paint", tint="#a51a16", smooth=False, flip=True).move(Matrix.Rotation(a, 4, "Z")))

    def scatter(i, count, low, high, make, edge=0.1):
        for _ in range(count):
            a, r = (i - 0.5 + rng.uniform(edge, 1 - edge)) * TAU / cells, rng.uniform(2.02, 2.44)
            m = T((math.sin(a) * r, -math.cos(a) * r, rng.uniform(low, high))) @ Matrix.Rotation(rng.uniform(0, TAU), 4, "Z") @ R(float(rng.uniform(-25, 25)), "X") @ R(float(rng.uniform(-25, 25)), "Y")
            out.extend(p.move(m) for p in make())

    seed = lambda: [egg_shaped(Matrix.Identity(4), (0.075, 0.125, 0.028), "bead", rng.choice(["#2a1512", "#1d0f0d", "#3a1d16"]), 6)]
    date = lambda: [egg_shaped(Matrix.Identity(4), (0.13, 0.19, 0.12), "candy", rng.choice(["#7d1712", "#931c14", "#6a120f"]), 8)]
    lotus = lambda: [egg_shaped(Matrix.Identity(4), (0.12, 0.13, 0.115), "flesh", "#f4ead2", 9), egg_shaped(T((0, 0, 0.1)), (0.03, 0.03, 0.03), "matte", "#8a6a3a", 5)]
    nut = lambda: [egg_shaped(T((0, 0.09 * s, 0)), (0.105, 0.13, 0.1), "felt", "#d9b478", 9) for s in (-1, 1)]

    def sweet():
        c = rng.choice(["#e0412f", "#f2b632", "#3f9f78", "#3f86c8"])
        ends = []
        for s in (-1, 1):
            a = circle(12)
            ends.append(grid([np.stack([np.full(12, s * x), np.cos(a) * r, np.sin(a) * r * 0.6 * (1 + 0.3 * np.cos(a * 4))], -1) for x, r in ((0.12, 0.05), (0.17, 0.05), (0.28, 0.13))], "paint", tint=c, flip=s > 0))
        return [egg_shaped(Matrix.Identity(4), (0.15, 0.11, 0.1), "paint", c, 10), *ends]

    for i in range(cells):
        kind, count, low, high = ((sweet, 9, 0.52, 0.76), (seed, 44, 0.44, 0.7), (lotus, 15, 0.5, 0.72), (date, 11, 0.5, 0.72))[i % 4] if i != 6 else (nut, 10, 0.5, 0.72)
        scatter(i, count, low, high, kind, 0.13)
    return out


# ---------------------------------------------------------------- small things

def fur_collar():
    """White wool round the neck with balls of red, as under the chin of the lion."""
    rng = np.random.default_rng(69)
    l = circle(56)
    p, n = on_egg(l, 1.78 - 0.14 * np.cos(l), 0.07)
    out = roll(p, n, 0.2, "#fbf5e6", rng, 560, 0.4, 0.074, flow=(0, 0, -1), closed=True, squash=0.7, lift=0.35)
    for a in (-0.62, -0.21, 0.21, 0.62):
        q, _ = on_egg(a, 1.6, 0.2)
        out += pompom(q, 0.135, "#d23a22", 4, 36)
    return out


def knot():
    """A knot of red cord for good luck, and its tassel."""
    p, _ = on_egg(circle(64), 2.06 - 0.1 * np.exp(-(((circle(64) + math.pi) % TAU - math.pi) / 0.7) ** 2), 0.07)
    red = "#c3231b"
    out = [tube(p, 0.06, "yarn", 7, (34, 1), "#9e1a15", closed=True)]
    c, n = on_egg(0, 1.66, 0.13)
    m = frame(c, n) @ D(1.45, 1, 1.45)
    # one cord woven into a square, over and under, with a loop at the end of each row
    w, q = 0.24, 4
    for turn in (0, 1):
        for i in range(q):
            x = (i - (q - 1) / 2) * 0.125
            k = np.linspace(-1, 1, 17)
            over = 0.03 * np.cos((k * w / 0.125 + i + turn) * math.pi)
            line = np.stack([np.full(17, x), over, k * w], -1)
            if turn:
                line = line[:, [2, 1, 0]]
            out.append(tube(line, 0.052, "yarn", 5, (5, 1), red).move(m @ R(45, "Y")))
    for i in range(q - 1):
        for side in range(4):
            a = np.linspace(0, math.pi, 8)
            big = 0.17 if i == 1 else 0.1
            loop = np.stack([(i - 1) * 0.125 + np.cos(a) * 0.0625, 0 * a, w + np.sin(a) * big], -1)
            out.append(tube(loop, 0.045, "yarn", 5, (3, 1), red).move(m @ R(45 + side * 90, "Y")))
    low = np.array(m @ Vector((0, 0.03, -0.52)))
    out.append(ball(tuple(low), 0.085, "glaze", "#3aa57c", 12))
    return {"neck": out, "swing": (tassel(low - [0, 0.0, 0.04], 0.42, red, 11, 30), low)}


def small_haws():
    """A short stick of candied haws behind the ear."""
    out = [tube(np.array([(-1.15, 0, 0), (1.45, 0, 0)]), [0.045, 0.03], "wood", 6, (1, 0.1), "#ffe4b0")]
    for j, x in enumerate((-0.15, 0.3, 0.72, 1.1)):
        out += [p.move(T((x, 0, 0)) @ R(90, "Y")) for p in [ball((0, 0, 0), 0.245 - 0.02 * j, "candy", "#c01512", 16, squash=0.86)]]
        out.append(egg_shaped(T((x + 0.05, -0.12, 0.17 - 0.015 * j)), (0.05, 0.03, 0.02), "glaze", "#ffe6d8", 6))
    return C.by_ear(out, off=0.38)


def little_lantern():
    """A red lantern with a tassel, hung beside the ear."""
    c, n = on_egg(1.28, 3.72, 0.16)
    at = c + n * [0.18, 0.18, 0]
    hook = np.stack([np.interp(np.linspace(0, 1, 6), [0, 1], [c[i], at[i]]) for i in range(3)], -1) + np.sin(np.linspace(0, math.pi, 6))[:, None] * [0, 0, 0.1]
    out = [tube(hook, 0.035, "gilt", 6, tint="#eebb4c"), ball(tuple(c), 0.08, "gilt", "#eebb4c", 10)]
    m = T(at + [0, 0, -0.66])
    a = circle(40)
    ribs = 1 - 0.05 * np.abs(np.sin(a * 5))
    rows = [np.stack([np.sin(a) * r * ribs, -np.cos(a) * r * ribs, np.full(40, z)], -1) for r, z in ((0.17, -0.34), (0.32, -0.27), (0.43, -0.12), (0.45, 0.02), (0.4, 0.17), (0.3, 0.28), (0.17, 0.34))]
    g = grid(rows, "glowred", tint="#c81c14", cap0=True, cap1=True)
    drop = [g.move(m), tube([at, at - [0, 0, 0.3]], 0.022, "yarn", 5, (2, 1), "#e9b044")]
    for z in (-0.36, 0.36):
        drop.append(lathe([(0.02, -0.04), (0.18, -0.04), (0.19, 0.0), (0.18, 0.04), (0.02, 0.04)], "gilt", 20, tint="#eebb4c", cap0=True, cap1=True).move(m @ T((0, 0, z))))
    drop += tassel(at - [0, 0, 1.03], 0.36, "#e9b044", 12, 26)
    return {"ear": out, "swing": (drop, at)}


def glow_red():
    m = C.material("glowred", rough=0.5)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Emission Color"].default_value = (0.5, 0.02, 0.005, 1)
    b.inputs["Emission Strength"].default_value = 0.55
    return m


C.MATERIALS["glowred"] = glow_red

PARTS = {
    "h17": lion, "h18": fish_lantern, "h19": haws, "h20": kumquats,
    "b17": drum, "b18": waves, "b19": straw_bundle, "b20": sweet_box,
    "n7": fur_collar, "n8": knot, "e5": small_haws, "e6": little_lantern,
}
THIN = {"h17": 0.5, "h20": 0.45, "b19": 0.5, "b20": 0.45, "n7": 0.7, "n8": 0.6, "e6": 0.6}
IVORY = {17}
