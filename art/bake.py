"""From a lit Blender scene to the files the game loads."""
import json
import math
import os
import struct
import subprocess

import bpy
import numpy as np
from mathutils import Vector

import kit
from kit import OUT, link

DEST = os.environ.get("GUANDAN_WORLD") or os.path.join(os.path.dirname(kit.HERE), "src", "assets", "world")

# the brightest light a texture can hold; the game multiplies by it
RANGE = 3.0

# pixels of the square texture of each group
TEXELS = {"table": 4096, "mug": 2048, "bowl": 2048, "lantern": 2048, "pot": 2048, "glass": 1024, "nuts": 1024, "cup": 1024,
          "eggs": 2048, "pods": 2048, "thermos": 2048}
PROJECTED = {"seeds", "leaves", "fan", "nuts", "sweets", "melon", "reeds"}
BUDGET = {"fan": 24000, "seeds": 30000, "leaves": 10000, "mug": 16000, "bowl": 24000, "thermos": 14000, "lantern": 18000,
          "nuts": 32000, "fruit": 20000, "glass": 16000, "pot": 20000, "sweets": 26000, "melon": 30000, "pods": 40000, "eggs": 30000,
          "vase": 10000, "dish": 12000, "cup": 12000}


def select(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def join(name, obs):
    """One mesh out of many, with the attributes that the materials read."""
    for i, o in enumerate(obs):
        if o.data.users > 1:
            o.data = o.data.copy()
        rand = o.data.attributes.new("rand", "FLOAT", "POINT")
        rand.data.foreach_set("value", [(i * 0.6180339) % 1] * len(o.data.vertices))
        part = o.data.attributes.new("part", "INT", "FACE")
        part.data.foreach_set("value", [i] * len(o.data.polygons))
    bpy.context.view_layer.update()
    select(obs)
    bpy.ops.object.convert(target="MESH")
    obs = list(bpy.context.selected_objects)
    select(obs)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    if len(obs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def thin_out(o, most):
    count = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if count > most:
        select([o])
        m = o.modifiers.new("Less", "DECIMATE")
        m.ratio = most / count
        m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=m.name)


def project(o, eye):
    """The second UV map for groups of small or thin things: each is laid out as the camera sees it."""
    me = o.data
    layer = me.uv_layers.new(name="Bake")
    me.uv_layers.active = layer
    me.uv_layers["UVMap"].active_render = True
    part = np.empty(len(me.polygons), np.int32)
    me.attributes["part"].data.foreach_get("value", part)
    least = -0.3 if o.name == "fan" else 0.03
    hidden = np.array([p.normal.dot((eye - p.center).normalized()) < least for p in me.polygons])
    boxes, flat = [], {}
    for k in np.unique(part):
        faces = [me.polygons[i] for i in np.flatnonzero((part == k) & ~hidden)]
        if not faces:
            continue
        ids = sorted({v for p in faces for v in p.vertices})
        mid = sum((me.vertices[i].co for i in ids), Vector()) / len(ids)
        quat = (eye - mid).to_track_quat("Z", "Y").to_matrix().transposed()
        q = np.array([(quat @ (me.vertices[i].co - mid))[:2] for i in ids])
        # turned so that the box is as small as possible
        best = min(((lambda r: (np.prod(np.ptp(r, 0)), a))(q @ np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])), a)
                   for a in np.linspace(0, math.pi, 37))[1]
        q = q @ np.array([[math.cos(best), -math.sin(best)], [math.sin(best), math.cos(best)]])
        q -= q.min(0)
        if np.ptp(q[:, 0]) < np.ptp(q[:, 1]):
            q = np.stack([q[:, 1].max() - q[:, 1], q[:, 0]], 1)
        boxes.append((k, *q.max(0)))
        flat[k] = dict(zip(ids, q))
    boxes.sort(key=lambda b: -b[2])

    def shelves(scale, gap=0.0035):
        x = y = gap
        row, out = 0, {}
        for k, w, h in boxes:
            w, h = w * scale, h * scale
            if x + w + gap > 1:
                x, y, row = gap, y + row + gap, 0
            if x + w + gap > 1 or y + h + gap > 1:
                return None
            out[k] = (x, y)
            x += w + gap
            row = max(row, h)
        return out
    lo, hi = 0.0, 1000.0
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if shelves(mid) else (lo, mid)
    spots = shelves(lo)
    for p, h, k in zip(me.polygons, hidden, part):
        for i, v in zip(p.loop_indices, p.vertices):
            if h:
                layer.data[i].uv = (-0.5, -0.5)
            else:
                layer.data[i].uv = (flat[k][v][0] * lo + spots[k][0], flat[k][v][1] * lo + spots[k][1])
    me["hidden"] = [int(h) for h in hidden]
    print("UV", o.name, "%d parts, %.0f texels per cm at 1024" % (len(boxes), lo * 1024 / 100), flush=True)
    return o


def unwrap(o, eye, everything=False):
    """A second UV map for the light. Faces that the camera never sees get no room."""
    me = o.data
    layer = me.uv_layers.new(name="Bake")
    me.uv_layers.active = layer
    me.uv_layers["UVMap"].active_render = True
    hidden = []
    for p in me.polygons:
        to = (eye - p.center).normalized()
        hidden.append(not everything and p.normal.dot(to) < -0.42)
        p.select = not hidden[-1]
    for v in me.vertices:
        v.select = False
    select([o])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    for p, h in zip(me.polygons, hidden):
        p.select = not h
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.003, margin_method="FRACTION", rotate=True, rotate_method="ANY",
                            shape_method="CONCAVE", scale=True, merge_overlap=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    layer = me.uv_layers["Bake"]
    for p, h in zip(me.polygons, hidden):
        if h:
            for i in p.loop_indices:
                layer.data[i].uv = (-0.5, -0.5)
    used = 0.0
    for p, h in zip(me.polygons, hidden):
        if not h:
            q = [layer.data[i].uv for i in p.loop_indices]
            used += abs(sum(q[i - 1].cross(q[i]) for i in range(len(q)))) / 2
    print("UV", o.name, "%.0f%% of the picture used, %d of %d faces seen" % (used * 100, hidden.count(False), len(hidden)))
    me["hidden"] = [int(h) for h in hidden]
    return o


def cut_hidden(o):
    import bmesh
    hidden = list(o.data.get("hidden", []))
    if not any(hidden):
        return
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i, h in enumerate(hidden) if h], context="FACES")
    bm.to_mesh(o.data)
    bm.free()


def pixels(image):
    w, h = image.size
    a = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def light(o, size, samples, kind="COMBINED"):
    """Bakes what the camera would see of every point."""
    image = bpy.data.images.new(o.name + kind, size, size, float_buffer=True, alpha=False)
    image.colorspace_settings.name = "Linear Rec.709"
    nodes = []
    for m in o.data.materials:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = image
        m.node_tree.nodes.active = n
        nodes.append((m, n))
    if "Bake" in o.data.uv_layers:
        o.data.uv_layers.active = o.data.uv_layers["Bake"]
    scene = bpy.context.scene
    scene.cycles.samples = samples
    b = scene.render.bake
    b.view_from = "ACTIVE_CAMERA"
    b.margin = 12 if size > 2000 else 6
    b.margin_type = "EXTEND"
    b.use_clear = True
    b.use_pass_direct = b.use_pass_indirect = kind == "COMBINED"
    if kind != "COMBINED":
        b.use_pass_color = True
    select([o])
    bpy.ops.object.bake(type=kind)
    out = pixels(image)[..., :3].copy()
    for m, n in nodes:
        m.node_tree.nodes.remove(n)
    bpy.data.images.remove(image)
    return out


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def picture(name, linear, sunny=None, seed=1):
    """An 8-bit picture with a little dither against banding. Alpha says how much of the light
    came from the sun (1 = none, 0.25 = all of it), so that moving shade can darken only that."""
    h, w = linear.shape[:2]
    a = np.ones((h, w, 4), np.float32)
    a[..., :3] = srgb(linear) + (np.random.default_rng(seed).random((h, w, 1)) - 0.5) / 255
    if sunny is not None:
        a[..., 3] = 1 - 0.75 * sunny
    image = bpy.data.images.new(name, w, h, alpha=sunny is not None)
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(np.clip(a, 0, 1).ravel())
    image.filepath_raw = os.path.join(OUT, name + ".png")
    image.file_format = "PNG"
    image.save()
    return image


def denoise(a):
    """Open Image Denoise, by way of the compositor."""
    scene = bpy.context.scene
    h, w = a.shape[:2]
    raw, clean = os.path.join(OUT, "raw.exr"), os.path.join(OUT, "clean.exr")
    image = bpy.data.images.new("raw", w, h, float_buffer=True, alpha=False)
    image.colorspace_settings.name = "Linear Rec.709"
    b = np.ones((h, w, 4), np.float32)
    a = a * np.minimum(1, 9 / np.maximum(a.max(-1, keepdims=True), 9))    # sparks
    b[..., :3] = a
    image.pixels.foreach_set(b.ravel())
    image.filepath_raw, image.file_format = raw, "OPEN_EXR"
    image.save()
    bpy.data.images.remove(image)
    image = bpy.data.images.load(raw)
    t = bpy.data.node_groups.new("Denoise", "CompositorNodeTree")
    t.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    i, d, o = (t.nodes.new(k) for k in ("CompositorNodeImage", "CompositorNodeDenoise", "NodeGroupOutput"))
    i.image = image
    t.links.new(i.outputs[0], d.inputs[0])
    t.links.new(d.outputs[0], o.inputs[0])
    other = bpy.data.scenes.new("Denoise")
    other.compositing_node_group = t
    cam = bpy.data.objects.new("Denoise", bpy.data.cameras.new("Denoise"))
    other.collection.objects.link(cam)
    other.camera = cam
    r = other.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    r.image_settings.file_format, r.image_settings.color_mode = "OPEN_EXR", "RGB"
    r.filepath = clean
    bpy.ops.render.render(write_still=True, scene=other.name)
    bpy.data.scenes.remove(other)
    bpy.data.images.remove(image)
    image = bpy.data.images.load(clean)
    out = pixels(image)[..., :3].copy()
    bpy.data.images.remove(image)
    return 0.88 * out + 0.12 * a


def sun_share(o, total, size, samples):
    """What part of the light on every point is the sun's, with its bounces."""
    suns = [x for x in bpy.data.objects if x.type == "LIGHT" and not x.get("still")]
    for x in suns:
        x.hide_render = True
    shade = denoise(light(o, size, samples))
    for x in suns:
        x.hide_render = False
    f = 1 - shade.mean(-1) / np.maximum(total.mean(-1), 1e-4)
    f = np.clip(f, 0, 1).astype(np.float32)
    # a small box blur against grain: shade has no fine detail
    for axis in (0, 1):
        f = (np.roll(f, 1, axis) + f + np.roll(f, -1, axis)) / 3
    return f


def plain(name, image, rough=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    bsdf = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    tex = t.nodes.new("ShaderNodeTexImage")
    tex.image = image
    t.links.new(tex.outputs[0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 1.0 if rough is None else rough
    return m


FACTORS = {}


def brightest(a):
    """A texture is scaled to its own highlights, so dark wood keeps its fine steps."""
    return float(np.clip(np.percentile(a.max(-1)[::3, ::3], 99.97), 0.05, RANGE))


def dress(o, image, unlit=True, rough=None, factor=1.0):
    """Only the baked picture stays. `factor` is its brightest value as a share of RANGE."""
    me = o.data
    if "Bake" in me.uv_layers:
        me.uv_layers.remove(me.uv_layers["UVMap"])
        me.uv_layers["Bake"].name = "UVMap"
    me.materials.clear()
    FACTORS[o.name] = factor
    me.materials.append(plain(("unlit_" if unlit else "") + o.name, image, rough))
    me.polygons.foreach_set("material_index", [0] * len(me.polygons))
    for a in [a.name for a in me.attributes if a.name in ("pos", "rand", "net", "groove", "hole", "part")]:
        me.attributes.remove(me.attributes[a])


def export(path, obs, quality):
    for o in obs:
        me = o.data
        for v in me.vertices:
            v.co *= 100
        me.update()
    select(obs)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_image_format="JPEG", export_image_quality=30, export_normals=True,
                              export_apply=False, export_animations=False, export_lights=False, export_cameras=False,
                              export_extras=False)
    finish(path, quality)


def finish(path, quality):
    """Marks the baked materials as unlit, drops their normals and puts the pictures in as WebP."""
    data = open(path, "rb").read()
    n = struct.unpack("<I", data[12:16])[0]
    doc = json.loads(data[20:20 + n])
    blob = data[28 + n:]
    used = set(doc.get("extensionsUsed", []))
    for m in doc["materials"]:
        m.pop("doubleSided", None)
        if m["name"].startswith("unlit_"):
            m["name"] = m["name"][6:]
            m["extensions"] = {"KHR_materials_unlit": {}}
            k = FACTORS[m["name"]]
            m.setdefault("pbrMetallicRoughness", {})["baseColorFactor"] = [k, k, k, 1]
            used.add("KHR_materials_unlit")
    used.add("EXT_texture_webp")
    chunks = {}
    for i, v in enumerate(doc["bufferViews"]):
        chunks[i] = blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
    for image in doc["images"]:
        source = os.path.join(OUT, image["name"] + ".png")
        target = source[:-4] + ".webp"
        q = quality.get(image["name"].split("-")[-1], 84)
        how = ["-lossless"] if q > 100 else ["-q", str(q), "-alpha_q", "60", "-sharp_yuv"]
        subprocess.run(["cwebp", "-quiet", "-exact", "-m", "6", *how, source, "-o", target], check=True)
        chunks[image["bufferView"]] = open(target, "rb").read()
        image["mimeType"] = "image/webp"
        print("PICTURE %-16s %4d KB" % (image["name"], len(chunks[image["bufferView"]]) // 1024))
    for t in doc["textures"]:
        t["extensions"] = {"EXT_texture_webp": {"source": t.pop("source")}}
    flat = {m for m in range(len(doc["materials"])) if "extensions" in doc["materials"][m]}
    gone = set()
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            if p["material"] in flat:
                gone.add(p["attributes"].pop("NORMAL", None))
    gone = {doc["accessors"][g]["bufferView"] for g in gone if g is not None}
    out = b""
    for i, v in enumerate(doc["bufferViews"]):
        part = b"" if i in gone else chunks[i]
        v["byteOffset"], v["byteLength"] = len(out), len(part)
        out += part + b"\0" * (-len(part) % 4)
    drop(doc, gone)
    doc["buffers"][0]["byteLength"] = len(out)
    doc["extensionsUsed"] = doc["extensionsRequired"] = sorted(used)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text)
        f.write(struct.pack("<I4s", len(out), b"BIN\0") + out)


def drop(doc, views):
    """Takes out buffer views, and the accessors on them, and counts the rest anew."""
    accessors = [i for i, a in enumerate(doc["accessors"]) if a["bufferView"] not in views]
    new_a = {old: k for k, old in enumerate(accessors)}
    kept = [i for i in range(len(doc["bufferViews"])) if i not in views]
    new_v = {old: k for k, old in enumerate(kept)}
    doc["accessors"] = [doc["accessors"][i] for i in accessors]
    doc["bufferViews"] = [doc["bufferViews"][i] for i in kept]
    for a in doc["accessors"]:
        a["bufferView"] = new_v[a["bufferView"]]
    for image in doc["images"]:
        image["bufferView"] = new_v[image["bufferView"]]
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            p["indices"] = new_a[p["indices"]]
            p["attributes"] = {k: new_a[v] for k, v in p["attributes"].items()}


def factor_of(path, material):
    data = open(path, "rb").read()
    doc = json.loads(data[20:20 + struct.unpack("<I", data[12:16])[0]])
    m = next(m for m in doc["materials"] if m["name"] == material)
    return m.get("pbrMetallicRoughness", {}).get("baseColorFactor", [1])[0]


def environment(path, center=(0, 0, 0.06)):
    """What an egg in the middle of the table sees, without the sun."""
    scene = bpy.context.scene
    data = bpy.data.cameras.new("Panorama")
    data.type = "PANO"
    data.panorama_type = "EQUIRECTANGULAR"
    data.clip_start = 0.001
    cam = link(bpy.data.objects.new("Panorama", data))
    cam.location = center
    cam.rotation_euler = (math.radians(90), 0, math.radians(-90))    # the middle looks along +x
    keep = scene.camera
    scene.camera = cam
    suns = [o for o in bpy.data.objects if o.type == "LIGHT"]
    for o in suns:
        o.visible_camera = False
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = 256, 128, 100
    scene.cycles.samples = 1024
    f = r.image_settings
    f.file_format = "HDR"
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    f.file_format = "PNG"
    scene.camera = keep


def backdrop(name, view, distance, span, blur, gain=0.8, lift=0.0, bright=1.0, tint=(1, 1, 1), saturation=1.0, top=None, floor=1.0, haze=(0, 0, 0), scenery=None):
    """The garden beyond the table as a picture on a big plane, out of focus."""
    from mathutils import Matrix
    scene = bpy.context.scene
    hidden = [o for o in bpy.data.objects if o.type == "MESH" and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    painted = scenery() if scenery else []
    x0, x1, y0, y1 = span          # game coordinates on the plane z = -distance
    px, py, pz = view["position"]
    data = bpy.data.cameras.new("Back")
    cam = link(bpy.data.objects.new("Back", data))
    cam.location = (px / 100, -pz / 100, py / 100)
    cam.rotation_euler = (math.radians(90), 0, 0)
    depth = distance + pz
    w, h = x1 - x0, y1 - y0
    data.sensor_width = 36
    data.sensor_fit = "HORIZONTAL"
    data.lens = 36 * depth / w
    data.shift_x = ((x0 + x1) / 2 - px) / w
    data.shift_y = ((y0 + y1) / 2 - py + lift) / w    # lift: the horizon is pulled down by so many cm
    data.clip_end = 1000
    keep = scene.camera
    scene.camera = cam
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = 2048, int(round(2048 * h / w)), 100
    scene.cycles.samples = 64
    path = os.path.join(OUT, name + "-sky.exr")
    f = r.image_settings
    f.file_format = "OPEN_EXR"
    f.color_mode = "RGB"
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    f.file_format = "PNG"
    scene.camera = keep
    for o in hidden:
        o.hide_render = False
    for o in painted:
        bpy.data.objects.remove(o)
    image = bpy.data.images.load(path)
    a = pixels(image)[..., :3].copy()
    # lights count for more than they do in an 8-bit memory of a garden: that makes the discs
    lum = a.mean(-1, keepdims=True)
    a = a * np.float32(tint) * bright
    a = a + np.float32(haze)
    grey = a.mean(-1, keepdims=True)
    a = np.maximum(grey + (a - grey) * saturation, 0)
    if top:      # white walls in the sun stay below the brightest discs
        a *= (top / np.maximum(a.max(-1, keepdims=True), top)) ** 0.8
    return lens_blur(a * (1 + gain * np.clip(lum / 0.6, 0, 3) ** 2), blur)


def behind(name, view, sky):
    """`picture` in `sky` makes it in a way of its own, `layers` go into the file as well."""
    sky = {k: v for k, v in sky.items() if k != "layers"}
    return sky["picture"](sky) if "picture" in sky else backdrop(name, view, **sky)


def lens_blur(a, radius):
    """A round aperture: bright points turn into discs. Done by FFT."""
    h, w = a.shape[:2]
    r = radius
    pad = int(r * 2 + 4)
    even = [next(n for n in range(k + 2 * pad, 2 * k + 9 * pad) if n % 128 == 0) - k - pad for k in (h, w)]
    b = np.pad(a, ((pad, even[0]), (pad, even[1]), (0, 0)), mode="reflect")
    H, W = b.shape[:2]
    y, x = np.mgrid[0:H, 0:W]
    d = np.hypot(np.minimum(y, H - y), np.minimum(x, W - x))
    k = np.clip(r - d + 0.5, 0, 1) * (1 + 0.25 * np.clip(d / r, 0, 1) ** 4)
    k /= k.sum()
    K = np.fft.rfft2(k)
    out = np.stack([np.fft.irfft2(np.fft.rfft2(b[..., c]) * K, s=(H, W)) for c in range(3)], -1)
    return np.maximum(out[pad:pad + h, pad:pad + w], 0).astype(np.float32)


# the weave of a cloth is dear in bytes
QUALITY = {"feast": 72, "yard": 75}
# lossy colours fall into blocks where a background is nearly black
DARK = {"lamp", "feast"}
SKY = dict(distance=150, span=(-300, 300, -190, 150), blur=16)


def sky_plane(sky):
    x0, x1, y0, y1 = (k / 100 for k in sky["span"])
    z = sky["distance"] / 100
    return kit.mesh("sky", [(x0, z, y0), (x1, z, y0), (x1, z, y1), (x0, z, y1)], [(0, 1, 2, 3)],
                    uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], smooth=False)


def show_sky(sky, back):
    """The background in its place, for the camera and for what looks through glass."""
    top = max(float(back.max()), 1e-3)
    plane = sky_plane(sky)
    m = bpy.data.materials.new("sky")
    m.use_nodes = True
    n = kit.Nodes(m.node_tree)
    m.node_tree.nodes.clear()
    tex, e, out = n.add("ShaderNodeTexImage"), n.add("ShaderNodeEmission"), n.add("ShaderNodeOutputMaterial")
    tex.image = picture("sky-look", back / top)
    e.inputs[1].default_value = top
    m.node_tree.links.new(tex.outputs[0], e.inputs[0])
    m.node_tree.links.new(e.outputs[0], out.inputs[0])
    plane.data.materials.append(m)
    for k in ("diffuse", "glossy", "shadow"):
        setattr(plane, "visible_" + k, k == "glossy" and "mirror" in sky)
    return plane


def run(name, groups, sunlight, view, texels, samples, sky=None, reuse=()):
    os.makedirs(DEST, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    eye = Vector((view["position"][0] / 100, -view["position"][2] / 100, view["position"][1] / 100))
    spare = groups.pop("spare", None)
    meshes = {}
    for key, obs in groups.items():
        o = join(key, obs)
        if key != "table":
            thin_out(o, BUDGET.get(key, 8000))
            (project if key in PROJECTED else unwrap)(o, eye)
        meshes[key] = o
    sky = {**SKY, **(sky or {})}
    x0, x1, y0, y1 = sky["span"]
    back = behind(name, view, sky)
    plane = show_sky(sky, back)
    if spare:
        for o in spare:
            o.hide_render = True
    out = []
    for key, o in meshes.items():
        size = int(TEXELS.get(key, 1024) * texels)
        kept = os.path.join(OUT, "%s-%s" % (name, key))
        if key in reuse:
            a = np.load(kept + ".npy").astype(np.float32)
        else:
            a = denoise(light(o, size, samples))
            np.save(kept + ".npy", a.astype(np.float16))
        if sunlight.get("leaves") == 0:     # nothing moves before this light
            f = None
        elif key in reuse:
            f = np.load(kept + "-sun.npy").astype(np.float32)
        else:
            f = sun_share(o, a, size, max(48, samples // 4))
            np.save(kept + "-sun.npy", f.astype(np.float16))
        print("BAKED", key, size, "tris", sum(len(p.vertices) - 2 for p in o.data.polygons),
              "max %.2f p99 %.2f mean %.3f" % (a.max(), np.percentile(a, 99.5), a.mean()), flush=True)
        out.append((o, a, f))
    environment(os.path.join(DEST, name + "-env.hdr"))
    final = []
    for o, a, f in out:
        cut_hidden(o)
        top = brightest(a)
        dress(o, picture("%s-%s" % (name, o.name), a / top, f), factor=top / RANGE)
        final.append(o)
    top = brightest(back)
    dress(plane, picture(name + "-sky", back / top), factor=top / RANGE)
    if "picture" not in sky or sky.get("keep"):
        final.append(plane)
    # Pictures that the game moves by itself. Their alpha is what one sees through.
    for key, a in sky.get("layers", {}).items():
        o = kit.mesh("layer-" + key, [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [(0, 1, 2, 3)], uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], smooth=False)
        top = brightest(a[..., :3] * (a[..., 3:4] > 0.5))
        image = picture("%s-%s" % (name, key), a[..., :3] / top, (1 - a[..., 3]) / 0.75)
        dress(o, image, factor=top / RANGE)
        final.append(o)
    if spare:
        for o, rough in zip(spare, (0.5, 0.6)):
            o.hide_render = False
            key = o.name
            o = join(key, [o])
            thin_out(o, 1500)
            unwrap(o, eye, everything=True)
            a = light(o, 256, 64, "DIFFUSE")
            dress(o, picture("%s-%s" % (name, key), a), unlit=False, rough=rough)
            final.append(o)
    path = os.path.join(DEST, name + ".glb")
    export(path, final, {"table": QUALITY.get(name, 80), "sky": 101 if name in DARK else 95})
    d = kit.direction(sunlight["azimuth"], sunlight["elevation"])
    sunlight = dict(sunlight)
    lamp, leaves = sunlight.pop("lamp", None), sunlight.pop("leaves", None)
    json.dump({
        "sun": {"direction": [round(d.x, 4), round(d.z, 4), round(-d.y, 4)], "color": list(sunlight["color"]),
                "intensity": sunlight["strength"], "light": sunlight},
        "bakeScale": RANGE, "toneMapping": bpy.context.scene.view_settings.view_transform, "exposure": 1.0,
        "camera": view, "sky": {"z": -sky["distance"], "x": [x0, x1], "y": [y0, y1]},
        **({"leaves": leaves} if leaves is not None else {}),
        **({"lamp": lamp} if lamp else {}),
    }, open(os.path.join(DEST, name + ".json"), "w"), indent=1)
    tris = sum(len(p.vertices) - 2 for o in final for p in o.data.polygons)
    print("DONE %s %d KB, %d triangles, %d meshes" % (path, os.path.getsize(path) // 1024, tris, len(final)))
