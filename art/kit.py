"""Shared tools for the places: scene, camera, light, materials, meshes, pictures.

Units are metres. A table lies in the plane z = 0; x runs right, y runs up in the
picture. Everything is seeded, so a picture comes out the same every time.
"""
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector, noise

sys.dont_write_bytecode = True

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.environ.get("GUANDAN_ASSETS") or os.path.expanduser("~/.cache/guandan-art")
FONTS = os.environ.get("GUANDAN_FONTS") or os.path.join(ASSETS, "fonts")
OUT = os.environ.get("GUANDAN_RENDERS") or os.path.join(ASSETS, "renders")


# ---------------------------------------------------------------- scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    return scene


def engine(samples=64, threads=6):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    c = scene.cycles
    c.device = "GPU"
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.008
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    c.denoising_prefilter = "ACCURATE"
    c.max_bounces = 10
    c.transparent_max_bounces = 24
    c.transmission_bounces = 10
    c.sample_clamp_indirect = 6
    c.caustics_refractive = False
    c.caustics_reflective = False
    c.blur_glossy = 0.6
    scene.render.threads_mode = "FIXED"
    scene.render.threads = threads
    return scene


def grade(exposure=0.0, look="AgX - Medium High Contrast", gamma=1.0, transform="AgX", temperature=None):
    v = bpy.context.scene.view_settings
    v.view_transform = transform
    try:
        v.look = look
    except TypeError:
        v.look = "None"
    v.exposure = exposure
    v.gamma = gamma
    if temperature:
        v.use_white_balance = True
        v.white_balance_temperature = temperature


def render(path, width, height, scale=1.0, depth="8"):
    r = bpy.context.scene.render
    r.resolution_x, r.resolution_y = width, height
    r.resolution_percentage = int(round(scale * 100))
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = depth
    r.dither_intensity = 1.0
    r.filepath = path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.render.render(write_still=True)


class Frame:
    """A table seen from straight above: turns picture fractions into metres."""

    def __init__(self, pixels, width, lens=160):
        self.px, self.py = pixels
        self.w = width
        self.h = width * self.py / self.px
        cam = bpy.data.cameras.new("Camera")
        cam.lens = lens
        cam.sensor_width = 36
        ob = bpy.data.objects.new("Camera", cam)
        ob.location = (0, 0, width * lens / 36)
        cam.clip_end = 100
        link(ob)
        bpy.context.scene.camera = ob
        self.camera = ob

    def at(self, u, v, z=0.0):
        return Vector(((u - 0.5) * self.w, (0.5 - v) * self.h, z))


def link(ob, parent=None):
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def empty(loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    ob = bpy.data.objects.new("Group", None)
    ob.location = loc
    ob.rotation_euler = rot
    ob.scale = (scale,) * 3
    return link(ob)


def copy(ob, loc, rot=(0, 0, 0), scale=1.0):
    """A second object with the same mesh."""
    new = ob.copy()
    new.location = loc
    new.rotation_euler = rot
    new.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    return link(new)


# ---------------------------------------------------------------- light

def direction(azimuth, elevation):
    """Unit vector from the table to the light. Azimuth 0 is up in the picture,
    positive to the left."""
    a, e = math.radians(azimuth), math.radians(elevation)
    return Vector((-math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


def sun(azimuth=52, elevation=42, strength=4.0, color=(1, 0.86, 0.68), angle=0.55):
    data = bpy.data.lights.new("Sun", "SUN")
    data.energy = strength
    data.color = color
    data.angle = math.radians(angle)
    ob = bpy.data.objects.new("Sun", data)
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = direction(azimuth, elevation).to_track_quat("Z", "Y")
    return link(ob)


def area(loc, target, size, power, color=(1, 1, 1), size_y=None, spread=180):
    data = bpy.data.lights.new("Area", "AREA")
    data.energy = power
    data.color = color
    data.size = size
    data.spread = math.radians(spread)
    if size_y:
        data.shape = "RECTANGLE"
        data.size_y = size_y
    else:
        data.shape = "DISK"
    ob = bpy.data.objects.new("Area", data)
    ob.location = loc
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = (Vector(loc) - Vector(target)).to_track_quat("Z", "Y")
    return link(ob)


def no_blot(twins, table):
    """Two lamps in the same place: one for everything but the table, and one for the table alone, in which it is not mirrored."""
    for lamp, name, linked in zip(twins, ("but the table", "the table"), ("EXCLUDE", "INCLUDE")):
        only = bpy.data.collections.new(name)
        for o in table:
            only.objects.link(o)
        lamp.light_linking.receiver_collection = only
        for item in only.collection_objects:
            item.light_linking.link_state = linked
    twins[1].visible_glossy = False


def world_color(color, strength=1.0):
    w = bpy.context.scene.world
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength
    return bg


def world_hdri(name, res, strength=1.0, turn=0.0, tint=(1, 1, 1), clamp=None, saturation=1.0, path=None):
    bg = world_color((1, 1, 1), strength)
    t = bpy.context.scene.world.node_tree
    n = Nodes(t)
    env = t.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(path or os.path.join(ASSETS, "hdri", "%s_%s.hdr" % (name, res)), check_existing=True)
    coord = t.nodes.new("ShaderNodeTexCoord")
    mapping = n.mapping(coord.outputs["Generated"], rot=(0, 0, math.radians(turn)))
    t.links.new(mapping, env.inputs["Vector"])
    color = env.outputs["Color"]
    if clamp:  # takes the sun out of a panorama: the sun is a lamp of its own
        color = n.vmath("MINIMUM", color, (clamp,) * 3)
    color = n.hsv(color, sat=saturation)
    color = n.mix(1.0, color, (*tint, 1), "MULTIPLY")
    t.links.new(color, bg.inputs[0])
    return env


# ---------------------------------------------------------------- nodes

class Nodes:
    """Short words for shader nodes. Every method returns an output socket."""

    def __init__(self, tree):
        self.t = tree

    def add(self, kind, **props):
        node = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(node, k, v)
        return node

    def put(self, socket, value):
        if value is None:
            return
        if isinstance(value, bpy.types.NodeSocket):
            self.t.links.new(value, socket)
        else:
            if isinstance(value, (tuple, list)) and socket.type == "RGBA" and len(value) == 3:
                value = (*value, 1)
            socket.default_value = value

    def coord(self, which="Object"):
        """Places on the thing itself. Kept as a mesh attribute, so they survive joining for a bake."""
        if which == "Object":
            return self.add("ShaderNodeAttribute", attribute_name="pos").outputs["Vector"]
        if which == "UV":
            return self.add("ShaderNodeUVMap", uv_map="UVMap").outputs[0]
        return self.add("ShaderNodeTexCoord").outputs[which]

    def mapping(self, vector, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        m = self.add("ShaderNodeMapping")
        self.put(m.inputs["Vector"], vector)
        m.inputs["Location"].default_value = loc
        m.inputs["Rotation"].default_value = rot
        m.inputs["Scale"].default_value = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
        return m.outputs[0]

    def noise(self, vector=None, scale=5.0, detail=4.0, rough=0.5, distortion=0.0, color=False):
        n = self.add("ShaderNodeTexNoise")
        self.put(n.inputs["Vector"], vector)
        self.put(n.inputs["Scale"], scale)
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        n.inputs["Distortion"].default_value = distortion
        return n.outputs["Color" if color else 0]

    def voronoi(self, vector=None, scale=5.0, feature="F1", out="Distance", randomness=1.0):
        n = self.add("ShaderNodeTexVoronoi", feature=feature)
        self.put(n.inputs["Vector"], vector)
        self.put(n.inputs["Scale"], scale)
        n.inputs["Randomness"].default_value = randomness
        return n.outputs[out]

    def wave(self, vector=None, scale=5.0, distortion=0.0, detail=2.0, direction="X"):
        n = self.add("ShaderNodeTexWave", bands_direction=direction)
        self.put(n.inputs["Vector"], vector)
        n.inputs["Scale"].default_value = scale
        n.inputs["Distortion"].default_value = distortion
        n.inputs["Detail"].default_value = detail
        return n.outputs["Fac"]

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.add("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            self.put(n.inputs[i], v)
        return n.outputs[0]

    def vmath(self, op, a, b=None):
        n = self.add("ShaderNodeVectorMath", operation=op)
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        return n.outputs["Value" if op in ("LENGTH", "DOT_PRODUCT", "DISTANCE") else 0]

    def split(self, vector):
        n = self.add("ShaderNodeSeparateXYZ")
        self.put(n.inputs[0], vector)
        return n.outputs

    def join(self, x=0.0, y=0.0, z=0.0):
        n = self.add("ShaderNodeCombineXYZ")
        for i, v in enumerate((x, y, z)):
            self.put(n.inputs[i], v)
        return n.outputs[0]

    def smooth(self, value, lo, hi, to_lo=0.0, to_hi=1.0):
        n = self.add("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.put(n.inputs["Value"], value)
        for k, v in (("From Min", lo), ("From Max", hi), ("To Min", to_lo), ("To Max", to_hi)):
            self.put(n.inputs[k], v)
        return n.outputs[0]

    def ramp(self, value, stops, mode="LINEAR"):
        n = self.add("ShaderNodeValToRGB")
        n.color_ramp.interpolation = mode
        els = n.color_ramp.elements
        while len(els) < len(stops):
            els.new(0.5)
        for el, (pos, col) in zip(els, stops):
            el.position = pos
            el.color = (*col, 1) if len(col) == 3 else col
        self.put(n.inputs[0], value)
        return n.outputs[0]

    def mix(self, fac, a, b, blend="MIX"):
        n = self.add("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        ins = [s for s in n.inputs if s.type == "RGBA"]
        self.put(n.inputs[0], fac)
        self.put(ins[0], a)
        self.put(ins[1], b)
        return next(s for s in n.outputs if s.type == "RGBA")

    def hsv(self, color, hue=0.5, sat=1.0, val=1.0):
        n = self.add("ShaderNodeHueSaturation")
        self.put(n.inputs["Color"], color)
        self.put(n.inputs["Hue"], hue)
        self.put(n.inputs["Saturation"], sat)
        self.put(n.inputs["Value"], val)
        return n.outputs[0]

    def image(self, path, vector=None, data=False, extension="REPEAT"):
        n = self.add("ShaderNodeTexImage", extension=extension)
        n.image = bpy.data.images.load(path, check_existing=True)
        if data:
            n.image.colorspace_settings.name = "Non-Color"
        n.interpolation = "Cubic"
        self.put(n.inputs["Vector"], vector)
        return n

    def bump(self, height, distance=0.001, strength=1.0, normal=None):
        n = self.add("ShaderNodeBump")
        self.put(n.inputs["Height"], height)
        n.inputs["Distance"].default_value = distance
        n.inputs["Strength"].default_value = strength
        self.put(n.inputs["Normal"], normal)
        return n.outputs[0]

    def random(self):
        return self.add("ShaderNodeAttribute", attribute_name="rand").outputs["Fac"]

    def backfacing(self):
        return self.add("ShaderNodeNewGeometry").outputs["Backfacing"]


NAMES = {
    "color": "Base Color", "rough": "Roughness", "metal": "Metallic", "normal": "Normal", "alpha": "Alpha",
    "ior": "IOR", "coat": "Coat Weight", "coat_rough": "Coat Roughness", "spec": "Specular IOR Level",
    "sss": "Subsurface Weight", "sss_radius": "Subsurface Radius", "sss_scale": "Subsurface Scale",
    "trans": "Transmission Weight", "sheen": "Sheen Weight", "sheen_rough": "Sheen Roughness",
    "sheen_tint": "Sheen Tint",
}


def material(name, build=None, **props):
    """A Principled material. `build(nodes)` may return a dict of sockets or values."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    bsdf = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    n = Nodes(t)
    values = dict(props)
    if build:
        values.update(build(n) or {})
    for k, v in values.items():
        if k == "disp":
            out = next(x for x in t.nodes if x.type == "OUTPUT_MATERIAL")
            t.links.new(v, out.inputs["Displacement"])
            m.displacement_method = "BOTH"
        elif k == "surface":
            pass
        else:
            n.put(bsdf.inputs[NAMES[k]], v)
    return m


def texture_path(name, kind, res):
    return os.path.join(ASSETS, "tex", name, "%s_%s.jpg" % (kind, res))


def through(m, color, strength=1.0):
    """Lets light shine through thin things (leaves, paper)."""
    t = m.node_tree
    n = Nodes(t)
    out = next(x for x in t.nodes if x.type == "OUTPUT_MATERIAL")
    bsdf = next(x for x in t.nodes if x.type == "BSDF_PRINCIPLED")
    tr = n.add("ShaderNodeBsdfTranslucent")
    n.put(tr.inputs[0], color)
    mix = n.add("ShaderNodeMixShader")
    mix.inputs[0].default_value = strength
    t.links.new(bsdf.outputs[0], mix.inputs[1])
    t.links.new(tr.outputs[0], mix.inputs[2])
    alpha = bsdf.inputs["Alpha"]
    if alpha.is_linked:
        hole = n.add("ShaderNodeBsdfTransparent")
        cut = n.add("ShaderNodeMixShader")
        t.links.new(alpha.links[0].from_socket, cut.inputs[0])
        t.links.new(hole.outputs[0], cut.inputs[1])
        t.links.new(mix.outputs[0], cut.inputs[2])
        mix = cut
        bsdf.inputs["Alpha"].default_value = 1
        t.links.remove(alpha.links[0])
    t.links.new(mix.outputs[0], out.inputs["Surface"])
    return m


# ---------------------------------------------------------------- meshes

def mesh(name, verts, faces, mat=None, uvs=None, smooth=True, mats=None, parent=None, subdiv=0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    if uvs is not None:
        layer = me.uv_layers.new(name="UVMap")
        for loop in me.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    for m in ([mat] if mat else []) + (mats or []):
        me.materials.append(m)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()
    pos = me.attributes.new("pos", "FLOAT_VECTOR", "POINT")
    pos.data.foreach_set("vector", [c for v in me.vertices for c in v.co])
    ob = bpy.data.objects.new(name, me)
    if subdiv:
        s = ob.modifiers.new("Subdivision", "SUBSURF")
        s.levels = s.render_levels = subdiv
    return link(ob, parent)


def outward(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def curve_points(points, steps):
    """Catmull-Rom through the points."""
    p = [Vector(q) for q in points]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for k in range(steps):
            t = k / steps
            a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                              + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    return out


DETAIL = 1.0  # less for meshes that go into the game


def lathe(name, profile, mat, steps=6, turns=128, sharp=False, parent=None, wobble=0.0, seed=0):
    """Turns (radius, height) points around z. Radius 0 closes the form."""
    steps, turns = max(2, round(steps * DETAIL)), max(24, round(turns * DETAIL))
    pts = [Vector((r, z, 0)) for r, z in profile] if sharp else curve_points([(r, z, 0) for r, z in profile], steps)
    verts, faces, uvs, rings = [], [], [], []
    for k, p in enumerate(pts):
        if abs(p.x) < 1e-6:
            rings.append([len(verts)])
            verts.append((0, 0, p.y))
            uvs.append((0.5, k / (len(pts) - 1)))
            continue
        ring = []
        for i in range(turns):
            a = 2 * math.pi * i / turns
            f = 1 + wobble * noise.noise((math.cos(a) * 1.3 + seed, math.sin(a) * 1.3, p.y * 20)) if wobble else 1
            ring.append(len(verts))
            verts.append((p.x * f * math.cos(a), p.x * f * math.sin(a), p.y))
            uvs.append((i / turns, k / (len(pts) - 1)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(turns):
            j = (i + 1) % turns
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                faces.append((a[0], b[j], b[i]))
            elif len(b) == 1:
                faces.append((a[i], a[j], b[0]))
            else:
                faces.append((a[i], a[j], b[j], b[i]))
    ob = outward(mesh(name, verts, faces, mat, uvs, parent=parent))
    # an open form with a rolled lip can come out inside out, which only a bake shows
    if sum(p.area * (p.normal.x * p.center.x + p.normal.y * p.center.y) for p in ob.data.polygons) < 0:
        ob.data.flip_normals()
    return ob


def tube(name, points, radius, mat, steps=10, sides=16, flat=1.0, parent=None, ends=True):
    """A rod along a smooth line. `radius` is a number or a function of 0..1."""
    steps, sides = max(2, round(steps * DETAIL)), max(5, round(sides * DETAIL))
    pts = curve_points(points, steps)
    verts, faces = [], []
    side = None
    for k, p in enumerate(pts):
        d = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        side = (side - d * side.dot(d)).normalized() if side else d.orthogonal().normalized()
        up = d.cross(side)
        r = radius(k / (len(pts) - 1)) if callable(radius) else radius
        for i in range(sides):
            a = 2 * math.pi * i / sides
            verts.append(p + side * math.cos(a) * r + up * math.sin(a) * r * flat)
    for k in range(len(pts) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    if ends:
        faces.append(tuple(range(sides))[::-1])
        faces.append(tuple(range((len(pts) - 1) * sides, len(pts) * sides)))
    return outward(mesh(name, verts, faces, mat, parent=parent))


def ball(name, mat, shape=lambda v: v, u=64, v=40, parent=None):
    """A unit sphere pushed into shape."""
    u, v = max(10, round(u * DETAIL)), max(7, round(v * DETAIL))
    verts, faces, uvs = [Vector((0, 0, 1))], [], [(0.5, 1)]
    for i in range(1, v):
        t = math.pi * i / v
        for j in range(u):
            p = 2 * math.pi * j / u
            verts.append(Vector((math.sin(t) * math.cos(p), math.sin(t) * math.sin(p), math.cos(t))))
            uvs.append((j / u, 1 - i / v))
    verts.append(Vector((0, 0, -1)))
    uvs.append((0.5, 0))
    for j in range(u):
        k = (j + 1) % u
        faces.append((0, 1 + j, 1 + k))
        for i in range(v - 2):
            a, b = 1 + i * u, 1 + (i + 1) * u
            faces.append((a + j, b + j, b + k, a + k))
        a = 1 + (v - 2) * u
        faces.append((a + j, len(verts) - 1, a + k))
    return mesh(name, [shape(x) for x in verts], faces, mat, uvs, parent=parent)


def sheet(name, mat, nx, ny, shape, parent=None, mats=None, thickness=0.0):
    """A grid over 0..1 x 0..1 pushed into shape(u, v)."""
    nx, ny = (max(1, round(k * DETAIL)) if k > 8 else k for k in (nx, ny))
    verts, uvs, faces = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            verts.append(Vector(shape(i / nx, j / ny)))
            uvs.append((i / nx, j / ny))
    w = nx + 1
    for j in range(ny):
        for i in range(nx):
            faces.append((j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i))
    ob = mesh(name, verts, faces, mat, uvs, parent=parent, mats=mats)
    if thickness:
        s = ob.modifiers.new("Solid", "SOLIDIFY")
        s.thickness = thickness
        s.offset = 0
    return ob


def face_up(ob):
    """Turns a thin sheet so that its front looks to the sky."""
    if sum(p.normal.z * p.area for p in ob.data.polygons) < 0:
        ob.data.flip_normals()
    return ob


def rest(ob, z=0.0):
    """Sets a turned object down on the height z."""
    bpy.context.view_layer.update()
    low = min((ob.matrix_world @ v.co).z for v in ob.data.vertices)
    ob.location.z += z - low
    return ob
