"""The app icon: one of the players behind a fan of cards, on the wooden table at dusk.

  blender -b -P art/icon.py -- [--size 1024] [--samples 768] [--egg 0] [--layers 1] [--out DIR]

Writes art/icon-1024.png and, with --layers 1, art/icon-fore.png and art/icon-back.png.
Uses wardrobe.py, the helpers of eggs.py and art/back.svg.
"""
import math
import os
import subprocess
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import eggs as E
import numpy as np
import wardrobe as W

ART = os.path.dirname(os.path.abspath(__file__))
CARD_H = 2.75
CARD_W, THICK, CORNER = CARD_H * 0.72, 0.045, 0.19


def ace_svg():
    """An ace of hearts: no fonts, the A is drawn."""
    heart = "M0 42C-14 26 -46 6 -46 -20C-46 -38 -33 -48 -21 -48C-10 -48 -3 -41 0 -32C3 -41 10 -48 21 -48C33 -48 46 -38 46 -20C46 6 14 26 0 42Z"
    letter = ("M-7 -36L7 -36L30 28L38 28L38 36L9 36L9 28L17 28L11.5 11L-12 11L-17.5 28L-9 28L-9 36L-38 36L-38 28L-30 28Z"
              "M-9.5 3L9 3L-0.5 -25Z")
    corner = f'<g transform="translate(50 62) scale(.98)"><path d="{letter}" fill-rule="evenodd"/></g><path transform="translate(50 138) scale(.62)" d="{heart}"/>'
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 500"><rect width="360" height="500" fill="#fbf6ea"/>'
            f'<g fill="#c4261a">{corner}<g transform="rotate(180 180 250)">{corner}</g>'
            f'<path transform="translate(180 254) scale(1.9)" d="{heart}"/></g></svg>')


def card(name, picture, matrix):
    """A rounded slab with the picture on its upper side and a soft edge."""
    pts = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(13):
            a = math.radians(a0 + 90 * k / 12)
            pts.append((cx * (CARD_W / 2 - CORNER) + CORNER * math.cos(a), cy * (CARD_H / 2 - CORNER) + CORNER * math.sin(a)))
    n = len(pts)
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, y, 0) for x, y in pts] + [(x, y, THICK) for x, y in pts], [],
                   [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])
    uv = me.uv_layers.new(name="face")
    for loop in me.loops:
        x, y, _ = me.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = (x / CARD_W + 0.5, y / CARD_H + 0.5)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.matrix_world = matrix
    bevel = ob.modifiers.new("edge", "BEVEL")
    bevel.width, bevel.segments, bevel.limit_method = 0.014, 3, "ANGLE"

    m = E.Mat(name)
    tex = m.node("ShaderNodeTexImage", interpolation="Cubic")
    tex.image = bpy.data.images.load(picture)
    m.put(tex.inputs[0], m.node("ShaderNodeUVMap", uv_map="face").outputs[0])
    normal = m.split(m.node("ShaderNodeTexCoord").outputs["Normal"])
    top = m.math("GREATER_THAN", normal[2], 0.6)
    colour = m.mix(top, "#f1e9d6", tex.outputs[0])
    grain = m.bump(m.noise(60, 4), 0.05, 0.01)
    m.shell(Base_Color=colour, Roughness=0.42, Normal=grain, Coat_Weight=0.25, Coat_Roughness=0.3,
            Subsurface_Weight=0.1, Subsurface_Radius=(0.03, 0.02, 0.015), Subsurface_Scale=0.3)
    me.materials.append(m.m)
    return ob


def ground():
    """Boards of dark wood, and far behind them a soft dark wall for the light to fall on."""
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    ob = bpy.context.object
    m = E.Mat("ground")
    mp = m.node("ShaderNodeMapping")
    m.put(mp.inputs[0], m.pos)
    mp.inputs["Scale"].default_value = (0.05, 0.05, 0.05)
    maps = {}
    for k in ("diff", "rough", "nor_gl"):
        t = m.node("ShaderNodeTexImage")
        t.image = bpy.data.images.load(os.path.join(E.ASSETS, f"dark_wood_{k}.jpg"))
        if k != "diff":
            t.image.colorspace_settings.name = "Non-Color"
        m.put(t.inputs[0], mp.outputs[0])
        maps[k] = t.outputs[0]
    nm = m.node("ShaderNodeNormalMap")
    m.put(nm.inputs["Color"], maps["nor_gl"])
    m.put(nm.inputs["Strength"], 0.6)
    m.shell(Base_Color=m.mix(1.0, maps["diff"], (0.5, 0.36, 0.30, 1), "MULTIPLY"), Roughness=m.math("MULTIPLY", m.split(maps["rough"])[0], 0.8), Normal=nm.outputs[0])
    ob.data.materials.append(m.m)
    bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 29, 0), rotation=(math.pi / 2, 0, 0))
    wall = bpy.context.object
    w = E.Mat("wall")
    w.shell(Base_Color=w.ramp(w.noise(0.08, 3), [(0.3, "#2c4a36"), (0.7, "#4f6a45")]), Roughness=0.9)
    wall.data.materials.append(w.m)
    return [ob, wall]


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = dict(zip(args[::2], args[1::2]))
    size = int(opt.get("--size", 1024))
    out = opt.get("--out", ART)
    os.makedirs(out, exist_ok=True)

    W.C.setup()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    E.use_gpu(scene)
    scene.cycles.samples = int(opt.get("--samples", 768))
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.render.resolution_x = scene.render.resolution_y = size

    names = W.split(W.SETS[int(opt.get("--egg", "0"))])
    root = bpy.data.objects.new("egg", None)
    scene.collection.objects.link(root)
    for ob in [*W.shell(int(names[0][1:])).values(), *(o for n in names[1:] for o in W.make(n).values())]:
        W.paint(ob, np.ones(len(ob.data.vertices)))
        at = ob.matrix_world.copy()
        ob.parent = root
        ob.matrix_world = at
    root.rotation_mode = "XYZ"
    root.rotation_euler = (math.radians(-3), math.radians(4), math.radians(float(opt.get("--turn", -9))))

    table = ground()
    back = os.path.join(E.WORK, "icon-back-card.png")
    subprocess.run(["rsvg-convert", "-w", "2160", "-o", back, os.path.join(ART, "back.svg")], check=True)
    ace = E.rasterise("icon-ace", ace_svg(), 2160)
    # the fan: turned about a point at the foot, leaning back against the egg
    lean = Matrix.Translation((0.12, -2.75, 0.02)) @ Matrix.Rotation(math.radians(76), 4, "X")
    for k, (picture, turn) in enumerate(((back, 40), (back, -43), (ace, -4))):
        card(f"card{k}", picture, lean @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Translation((0, CARD_H / 2 - 0.02, k * (THICK + 0.03))))

    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.angle = math.radians(20)
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 0.35
    at = Vector((0.05, 0, float(opt.get("--mid", 2.95))))
    tilt = math.radians(17)
    cam.location = at + Vector((0, -math.cos(tilt), math.sin(tilt))) * float(opt.get("--far", 27.5))
    cam.data.dof.focus_distance = (cam.location - Vector((0, -2.2, 3))).length
    E.aim(cam, at)

    E.world(scene, "symmetrical_garden_02", 0.3, 120)
    key = E.lamp("AREA", "key", 2600, (1.0, 0.87, 0.68), shape="DISK", size=5)
    key.location = (-9, -7.5, 11)
    E.aim(key, (0, 0, 3))
    eyes = E.lamp("AREA", "eyes", 260, (1.0, 0.95, 0.88), shape="DISK", size=2.2)  # a light in both eyes
    eyes.location = (-3.5, -16, 9)
    E.aim(eyes, (0, 0, 3))
    rim = E.lamp("AREA", "rim", 2600, (1.0, 0.72, 0.42), shape="DISK", size=3.5)
    rim.location = (9, 9, 9)
    E.aim(rim, (0, 0, 3.5))
    glow = E.lamp("SPOT", "glow", 42000, (1.0, 0.66, 0.34), spot_size=math.radians(70), spot_blend=1.0)
    glow.location = (-2, 12, 9)
    E.aim(glow, (0.5, 29, 1))

    def shoot(name):
        scene.render.filepath = os.path.join(out, name + ".png")
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA" if scene.render.film_transparent else "RGB"
        bpy.ops.render.render(write_still=True)

    shoot("icon-1024")
    if opt.get("--layers") == "1":
        scene.render.film_transparent = True
        for ob in table:
            ob.is_shadow_catcher = True
        shoot("icon-fore")
        scene.render.film_transparent = False
        for ob in scene.objects:
            if ob.type == "MESH":
                ob.hide_render = ob not in table
        for ob in table:
            ob.is_shadow_catcher = False
        shoot("icon-back")


if __name__ == "__main__":
    main()
