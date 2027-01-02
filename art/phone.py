"""What a phone is sent first, smaller than for a large screen: uv run --no-project --with pillow --with numpy art/phone.py

Made from src/assets/world/faces.webp and yard.glb, so run it after either of them has changed; tests/phone.test.ts says when
that was forgotten. Needs cwebp. No pixel is lost by it that a phone would show: src/scene/stage.ts made both pictures this
small there before, after they had been downloaded.
"""
import hashlib, io, json, pathlib, struct, subprocess, tempfile
import numpy as np
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent.parent / "src/assets"
OUT = HERE / "phone"
# as wide as src/scene/stage.ts keeps them on a phone
FACES, PLACE = 2880, 2048


def webp(image, *how):
    with tempfile.TemporaryDirectory() as d:
        png, out = pathlib.Path(d, "a.png"), pathlib.Path(d, "a.webp")
        image.save(png)
        subprocess.run(["cwebp", "-quiet", "-exact", "-m", "6", "-sharp_yuv", *how, png, "-o", out], check=True)
        return out.read_bytes()


def faces():
    image = Image.open(HERE / "world/faces.webp").convert("RGB")
    return webp(image.resize((FACES, round(image.height * FACES / image.width)), Image.LANCZOS), "-q", "93")


def half(image):
    """Every four points become one, in light and not in numbers, and alpha for itself: it says how much sun there is."""
    a = np.asarray(image, np.float64) / 255
    a[..., :3] = np.where(a[..., :3] <= 0.04045, a[..., :3] / 12.92, ((a[..., :3] + 0.055) / 1.055) ** 2.4)
    a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    a[..., :3] = np.where(a[..., :3] <= 0.0031308, a[..., :3] * 12.92, 1.055 * a[..., :3] ** (1 / 2.4) - 0.055)
    return Image.fromarray(np.rint(a * 255).astype(np.uint8), image.mode)


def place(name):
    data = (HERE / f"world/{name}.glb").read_bytes()
    n = struct.unpack("<I", data[12:16])[0]
    doc, blob = json.loads(data[20:20 + n]), data[28 + n:]
    # a packed view lies where its extension says
    views = [v.get("extensions", {}).get("EXT_meshopt_compression", v) for v in doc["bufferViews"]]
    parts = [blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in views]
    for image in doc["images"]:
        picture = Image.open(io.BytesIO(parts[image["bufferView"]]))
        if picture.width > PLACE:
            while picture.width > PLACE:
                picture = half(picture)
            parts[image["bufferView"]] = webp(picture, "-q", "92", "-alpha_q", "60")
    out = b""
    for v, part in zip(views, parts):
        v["byteOffset"], v["byteLength"] = len(out), len(part)
        out += part + b"\0" * (-len(part) % 4)
    doc["buffers"][0]["byteLength"] = len(out)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    return struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + out


OUT.mkdir(exist_ok=True)
made = {"faces-phone.webp": ("faces.webp", faces()), "yard-phone.glb": ("yard.glb", place("yard"))}
for name, (_, data) in made.items():
    (OUT / name).write_bytes(data)
    print(f"{name:18} {len(data) // 1024:5} KB, was {(HERE / 'world' / made[name][0]).stat().st_size // 1024}")
(OUT / "from.json").write_text(json.dumps({source: hashlib.sha256((HERE / "world" / source).read_bytes()).hexdigest() for source, _ in made.values()}, indent=1) + "\n")
