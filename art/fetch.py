"""Download the CC0 source material for the places into $GUANDAN_ASSETS.

Only Poly Haven and ambientCG are used, both CC0. Nothing that lands here goes
into the repository. Run with plain Python 3:  python3 art/fetch.py
"""
import json
import os
import sys
import urllib.request
import zipfile

ROOT = os.environ.get("GUANDAN_ASSETS") or os.path.expanduser("~/.cache/guandan-art")
AGENT = {"User-Agent": "Mozilla/5.0 asset-fetch"}

# id: (resolution, maps)
ALL = ("diff", "rough", "nor", "disp")
TEXTURES = {
    "wood_planks": ("8k", ALL),
    "wood_table_001": ("8k", ALL),
    "concrete_floor_worn_001": ("4k", ALL),
    "rough_linen": ("4k", ALL),
    "weathered_brown_planks": ("4k", ALL),
    "natural_walnut_veneer": ("4k", ALL),
}
MODELS = {"Lantern_01": "2k"}
HDRIS = {"shady_patch": "4k", "chinese_garden": "4k", "lythwood_room": "2k",
         "hansaplatz": "4k", "sunflowers": "4k", "snowy_park_01": "4k"}
LEAVES = {"LeafSet007": "2K", "LeafSet008": "2K", "LeafSet006": "2K"}

MAPS = {
    "diff": ("Diffuse", "diffuse", "col_01", "Color", "diff"),
    "rough": ("Rough", "rough"),
    "nor": ("nor_gl",),
    "disp": ("Displacement", "disp"),
}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=120).read()


def save(url, path):
    if os.path.exists(path):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    with open(path + ".part", "wb") as f:
        f.write(data)
    os.replace(path + ".part", path)
    print("%7d KB  %s" % (len(data) // 1024, os.path.relpath(path, ROOT)), flush=True)


def texture(name, res, maps):
    files = None
    for m in maps:
        out = os.path.join(ROOT, "tex", name, "%s_%s.jpg" % (m, res))
        if os.path.exists(out):
            continue
        files = files or json.loads(get("https://api.polyhaven.com/files/" + name))
        for key in MAPS[m]:
            if key in files:
                save(files[key][res]["jpg"]["url"], out)
                break
        else:
            print("no %s in %s: %s" % (m, name, list(files)))


def model(name, res):
    if os.path.exists(os.path.join(ROOT, "models", name, name + ".blend")):
        return
    entry = json.loads(get("https://api.polyhaven.com/files/" + name))["blend"][res]["blend"]
    base = os.path.join(ROOT, "models", name)
    for rel, item in entry.get("include", {}).items():
        path = os.path.normpath(os.path.join(base, rel))
        if not path.startswith(base + os.sep):
            raise SystemExit("unexpected path in " + name)
        save(item["url"], path)
    save(entry["url"], os.path.join(base, name + ".blend"))


def hdri(name, res):
    path = os.path.join(ROOT, "hdri", "%s_%s.hdr" % (name, res))
    if not os.path.exists(path):
        save(json.loads(get("https://api.polyhaven.com/files/" + name))["hdri"][res]["hdr"]["url"], path)


def leaves(name, res):
    base = os.path.join(ROOT, "leaves", name)
    if os.path.isdir(base):
        return
    zipped = os.path.join(ROOT, "zip", name + ".zip")
    save("https://ambientcg.com/get?file=%s_%s-JPG.zip" % (name, res), zipped)
    os.makedirs(base)
    with zipfile.ZipFile(zipped) as z:
        for item in z.namelist():
            if item.endswith(".jpg") and "/" not in item:
                with open(os.path.join(base, item), "wb") as f:
                    f.write(z.read(item))


def main():
    for name, (res, maps) in TEXTURES.items():
        texture(name, res, maps)
    for name, res in MODELS.items():
        model(name, res)
    for name, res in HDRIS.items():
        hdri(name, res)
    for name, res in LEAVES.items():
        leaves(name, res)


if __name__ == "__main__":
    sys.exit(main())
