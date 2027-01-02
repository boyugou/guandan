"""Outlines of whole words in Smiley Sans for the cards of other languages, into words.json. `npm run fonts` fetches the font first.

    uv run --no-project --with fonttools art/faces/words.py
"""
import json, pathlib
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = pathlib.Path(__file__).resolve().parent
# What the cards say, by language: two halves of the title, the joker, the mark of the wild card, and the menu in the order of menu.mjs.
WORDS = {"en": {"title": ["GUAN", "DAN"], "joker": "JOKER", "wild": "W", "menu": ["VS ROBOTS", "CONTINUE", "FRIENDS", "TABLE", "SETTINGS", "JOIN", "PRACTICE"]}}

font = TTFont(HERE.parent.parent / ".cache/fonts/SmileySans-Oblique.ttf")
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()


def word(text):
    def draw(pen, dx=0, dy=0):
        x = 0
        for c in text:
            g = glyphs[cmap[ord(c)]]
            g.draw(TransformPen(pen, (1, 0, 0, -1, x + dx, dy)))
            x += g.width
    b = BoundsPen(glyphs)
    draw(b)
    x0, y0, x1, y1 = b.bounds
    p = SVGPathPen(glyphs, ntos=lambda v: f"{v:.0f}")
    draw(p, -x0, -y0)
    return {"w": round(x1 - x0), "h": round(y1 - y0), "d": p.getCommands()}


out = {lang: {k: [word(w) for w in v] if isinstance(v, list) else word(v) for k, v in all.items()} for lang, all in WORDS.items()}
(HERE / "words.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
