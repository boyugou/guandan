"""Cuts the fonts down to the characters the game and the website use: npm run fonts.

The original comes from the Google Fonts repository into .cache/fonts. Run again after adding Chinese text;
tests/fonts.test.ts and site/build.mjs say when something is missing.
"""
import pathlib, string, subprocess, urllib.request
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache/fonts"
OUT = ROOT / "src/assets/fonts"
SITE = ROOT / "site/fonts"
BASE = "https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifsc/"
LETTERS = string.ascii_letters + string.digits + string.punctuation + " ·—…、。，！？：；“”‘’（）《》×"


def fetch(name, url):
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        urllib.request.urlretrieve(url, part)
        part.rename(path)
    return path


def cut(weight, text, family, out, even=""):
    font = TTFont(fetch("NotoSerifSC.ttf", BASE + "NotoSerifSC%5Bwght%5D.ttf"), recalcTimestamp=False)
    have = font.getBestCmap()
    text = "".join(sorted({c for c in text if ord(c) in have}))
    options = subset.Options(layout_features=["kern"], name_IDs=[0, 1, 2, 4, 6, 13, 14], notdef_outline=True, hinting=False)
    s = subset.Subsetter(options)
    s.populate(text=text)
    s.subset(font)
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
    font.flavor = "woff2"
    out.parent.mkdir(parents=True, exist_ok=True)
    font.save(out)
    print(f"{out.relative_to(ROOT)}  {len(text)} characters  {out.stat().st_size / 1024:.0f} KB")
    return text


def used():
    files = [ROOT / "index.html", *(f for f in (ROOT / "src").rglob("*") if f.suffix in {".ts", ".tsx", ".css"})]
    return {c for f in files for c in f.read_text("utf-8") if ord(c) > 0xA0}


text = cut(800, used() | set(LETTERS), "GD Display", OUT / "display.woff2")
(OUT / "letters.txt").write_text(text + "\n", "utf-8")
cut(900, "0123456789JQKA", "GD Index", OUT / "index.woff2", even="0123456789")
if (ROOT / "site/build.mjs").exists():
    headings = subprocess.run(["node", ROOT / "site/build.mjs", "--letters"], capture_output=True, text=True, check=True).stdout
    text = cut(800, set(headings) | set(LETTERS), "GD Display", SITE / "display.woff2")
    (SITE / "letters.txt").write_text(text + "\n", "utf-8")
fetch("NotoSerifSC-OFL.txt", BASE + "OFL.txt")
(ROOT / "licenses/noto-serif-sc.txt").write_bytes((CACHE / "NotoSerifSC-OFL.txt").read_bytes())
