"""Cuts the fonts down to the characters the game and the website use: npm run fonts.

Oswald comes from the Google Fonts repository and Smiley Sans from its releases, into .cache/fonts. Run again after adding Chinese text;
tests/fonts.test.ts and site/build.mjs say when something is missing.
"""
import pathlib, re, string, subprocess, urllib.request, zipfile
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache/fonts"
OUT = ROOT / "src/assets/fonts"
SITE = ROOT / "site/fonts"
BASE = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
SMILEY = "https://github.com/atelier-anchor/smiley-sans/releases/download/v2.0.1/smiley-sans-v2.0.1.zip"
DISPLAY = ("SmileySans-Oblique.ttf", SMILEY)
INDEX = ("Oswald.ttf", BASE + "oswald/Oswald%5Bwght%5D.ttf")
LETTERS = string.ascii_letters + string.digits + string.punctuation + " ·—…、。，！？：；“”‘’（）《》×"


def fetch(name, url):
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        urllib.request.urlretrieve(url, part)
        if url.endswith(".zip"):
            with zipfile.ZipFile(part) as z:
                data = z.read(name)
            part.write_bytes(data)
        part.rename(path)
    return path


def cut(source, weight, text, family, out, even=""):
    font = TTFont(fetch(*source), recalcTimestamp=False)
    have = font.getBestCmap()
    text = "".join(sorted({c for c in text if ord(c) in have}))
    options = subset.Options(layout_features=["kern"], name_IDs=[0, 1, 2, 4, 6, 13, 14], notdef_outline=True, hinting=False)
    s = subset.Subsetter(options)
    s.populate(text=text)
    s.subset(font)
    if weight:
        font = instancer.instantiateVariableFont(font, {"wght": weight})
    for id, name in {1: family, 2: "Regular", 4: family, 6: family.replace(" ", "")}.items():
        font["name"].setName(name, id, 3, 1, 0x409)
    # Characters of one width each, drawn in the middle of it.
    hmtx, glyf, cmap = font["hmtx"], font["glyf"], font.getBestCmap()
    for group in [g for g in even.split() if g]:
        names = [cmap[ord(c)] for c in group]
        width = max(hmtx[n][0] for n in names)
        for n in names:
            old, left = hmtx[n]
            by = (width - old) // 2
            if by:
                glyf[n].coordinates.translate((by, 0))
                glyf[n].recalcBounds(glyf)
            hmtx[n] = (width, left + by)
    # Of a covered card only the upper part is seen: with its tail below the line, a Q would look like a zero.
    if even:
        q, top = glyf[cmap[ord("Q")]], glyf[cmap[ord("J")]].yMax
        s = top / (top - q.yMin)
        q.coordinates.scale((1, s))
        q.coordinates.translate((0, top * (1 - s)))
        q.coordinates.toInt()
        q.recalcBounds(glyf)
    font.flavor = "woff2"
    out.parent.mkdir(parents=True, exist_ok=True)
    font.save(out)
    print(f"{out.relative_to(ROOT)}  {len(text)} characters  {out.stat().st_size / 1024:.0f} KB")
    return text


def used():
    files = [ROOT / "index.html", *(f for f in (ROOT / "src").rglob("*") if f.suffix in {".ts", ".tsx", ".css"})]
    return {c for f in files for c in f.read_text("utf-8") if ord(c) > 0xA0}


# What only long texts have, or panels that somebody opens, is a file of its own, fetched when the table stands. A browser asks for
# it when such a character is to be shown in this face, so a character on the wrong side of the line costs a moment, no more.
LATER = {"practice", "session", "settings", "ending", "wardrobe", "privacy", "licenses", "notices", "safety", "book", "replace", "seats", "share", "picture",
         "rules", "place", "paste", "choosing", "together", "talk", "way", "sorter", "voice"}


def soon():
    """Titles, buttons, calls: short, and without the marks of a sentence."""
    out = set()
    for f in (ROOT / "src").rglob("*.ts*"):
        if f.stem in LATER or f.parent.name == "lang":
            continue
        for a, b in re.findall(r"'([^'\n]*)'|`([^`]*)`", f.read_text("utf-8")):
            han = {c for c in a or b if "\u3400" <= c <= "\u9fff"}
            if len(han) <= 12 and not re.search("[。，？！；]", a or b):
                out |= han
    return out


everything, first = used() | set(LETTERS), soon()
rest = {c for c in everything if "\u3400" <= c <= "\u9fff"} - first
text = cut(DISPLAY, None, everything - rest, "GD Display", OUT / "display.woff2")
more = cut(DISPLAY, None, rest, "GD Display", OUT / "display-more.woff2")
(OUT / "letters.txt").write_text(text + "\n" + more + "\n", "utf-8")
(ROOT / "src/fonts-more.css").write_text(f"""/* Written by scripts/fonts.py: what only long texts have, and panels that come after the table. It is asked for when it is needed. */
@font-face {{
  font-family: 'GD Display';
  src: url('./assets/fonts/display-more.woff2') format('woff2');
  font-weight: 100 900;
  font-display: block;
  unicode-range: {', '.join(f'U+{ord(c):X}' for c in more)};
}}
""", "utf-8")
cut(INDEX, 600, "0123456789JQKA", "GD Index", OUT / "index.woff2", even="0123456789")
if (ROOT / "site/build.mjs").exists():
    headings = subprocess.run(["node", ROOT / "site/build.mjs", "--letters"], capture_output=True, text=True, check=True).stdout
    text = cut(DISPLAY, None, set(headings) | set(LETTERS), "GD Display", SITE / "display.woff2")
    (SITE / "letters.txt").write_text(text + "\n", "utf-8")
for name, url in {"smiley-sans": "https://raw.githubusercontent.com/atelier-anchor/smiley-sans/v2.0.1/LICENSE", "oswald": BASE + "oswald/OFL.txt"}.items():
    (ROOT / f"licenses/{name}.txt").write_bytes(fetch(f"{name}-OFL.txt", url).read_bytes())
