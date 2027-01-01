"""Looks at src/assets/world/eggs.glb: the characters as the game sees them, close up, and the flat portraits.

  blender -b -P art/portraits.py -- --what table|close|flat [--glb file] [--out DIR] [--only 0,1] [--size 1400] [--samples 128]
"""
import math
import os
import subprocess
import sys

sys.dont_write_bytecode = True
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eggs as E


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    opt = dict(zip(args[::2], args[1::2]))
    what, size = opt.get("--what", "table"), int(opt.get("--size", 1400))
    only = [int(k) for k in opt.get("--only", "0,1,2,3,4,5,6,7").split(",")]
    out = opt.get("--out", E.WORK)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    E.use_gpu(scene)
    scene.cycles.samples = int(opt.get("--samples", 96))
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    bpy.ops.import_scene.gltf(filepath=opt.get("--glb", os.path.join(E.ROOT, "src", "assets", "world", "eggs.glb")))
    roots = {i: bpy.data.objects.get(f"egg{i}") for i in range(8)}
    cracks = bpy.data.objects["cracks"]
    cracks.hide_render = True

    bpy.ops.mesh.primitive_plane_add(size=400)
    table = bpy.context.object
    m = E.Mat("table")
    m.shell(Base_Color=m.ramp(m.noise(0.5, 6, 0.7, 2), [(0.3, "#6b4a32"), (0.7, "#8a6345")]), Roughness=0.5)
    table.data.materials.append(m.m)
    E.world(scene, "symmetrical_garden_02", 0.55, 120)
    sun = E.lamp("SUN", "sun", 3.0, (1.0, 0.92, 0.8), angle=math.radians(5))
    sun.location = (-5, -2.0, 6.5)
    E.aim(sun)
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.sensor_fit = "VERTICAL"
    cam.data.clip_end = 1000
    scene.render.image_settings.file_format = "PNG"
    for i, r in roots.items():
        if r:
            r.rotation_mode = "XYZ"

    def show(keep):
        for i, r in roots.items():
            if r:
                for c in r.children:
                    c.hide_render = i not in keep

    def shoot(name, w, h):
        scene.render.resolution_x, scene.render.resolution_y = w, h
        scene.render.filepath = os.path.join(out, name + ".png")
        bpy.ops.render.render(write_still=True)

    if what == "table":
        cam.location, cam.data.angle = (0, -42, 33), math.radians(34)
        E.aim(cam, (0, 3, 1))
        for k in range(0, len(only), 3):
            trio = only[k:k + 3]
            show(trio)
            for i, (x, y) in zip(trio, ((-25, 5), (0, 20), (25, 5))):
                roots[i].location = (x, y, 0)
                roots[i].rotation_euler = (0, 0, math.atan2(-x, y + 8) * (1 if y < 20 else 0))
                # the face is -Y: turn it to the middle of the table
                d = Vector((0, -4, 0)) - Vector((x, y, 0))
                roots[i].rotation_euler.z = math.atan2(d.x, -d.y)
            shoot(f"table{k // 3}", size, size * 10 // 16)
    elif what == "close":
        show(only)
        cols = (len(only) + 1) // 2 if len(only) > 4 else len(only)
        rows = (len(only) - 1) // cols + 1
        tilt = math.radians(float(opt.get("--pitch", 24)))
        for k, i in enumerate(only):
            roots[i].location = ((k % cols - (cols - 1) / 2) * 8.2, -(k // cols) * 15.0 + (rows - 1) * 7.5, 0)
            roots[i].rotation_euler.z = math.radians(float(opt.get("--turn", -12)))
        mid = Vector((0, 0, 3.0))
        cam.data.angle = math.radians(16)
        half = 4.9 * (1 if rows == 1 else 1.8)
        cam.location = mid + Vector((0, -math.cos(tilt), math.sin(tilt))) * half / math.tan(math.radians(8))
        E.aim(cam, mid)
        w = size
        shoot("close", w, int(w * 2 * half / (8.2 * cols + 1)))
    else:
        # one size and place for all: the egg, with room for the tallest hat
        scene.render.film_transparent = True
        table.visible_camera = False
        scene.render.image_settings.color_mode = "RGBA"
        tilt = math.radians(12)
        cam.data.angle = math.radians(14)
        mid = Vector((0, 0, 3.5))
        sun.data.energy = 3.6
        sun.location = (-5, -4.5, 6)
        E.aim(sun)
        E.world(scene, "symmetrical_garden_02", 0.8, 120)
        cam.location = mid + Vector((0, -math.cos(tilt), math.sin(tilt))) * 4.2 / math.tan(math.radians(7))
        E.aim(cam, mid)
        target = os.path.join(E.ROOT, "src", "assets", "eggs")
        os.makedirs(target, exist_ok=True)
        jobs = [(str(i), i) for i in only] + ([("gold", "gold"), ("cracked", "cracked")] if "--only" not in opt else [])
        for name, i in jobs:
            cracks.hide_render = True
            if i == "gold":
                show([5])
                shell = next(c for c in roots[5].children if "shell" in c.name)
                g = E.Mat("gold")
                g.shell(Base_Color=(1.0, 0.7, 0.3, 1), Metallic=1.0, Roughness=0.22)
                shell.data.materials[0] = g.m
                for c in roots[5].children:
                    if "hat" in c.name:
                        c.hide_render = True
                E.world(scene, "studio_small_09", 1.3, 200)
            elif i == "cracked":
                show([])
                cracks.hide_render = False
                E.world(scene, "symmetrical_garden_02", 0.55, 120)
            else:
                show([i])
                roots[i].rotation_euler.z = math.radians(-10)
            png = os.path.join(out, f"flat-{name}.png")
            shoot(f"flat-{name}", size, size)
            small = os.path.join(E.WORK, f"flat-{name}-256.png")
            subprocess.run(["magick", png, "-filter", "Lanczos", "-resize", "256x256", "-unsharp", "0x0.6+0.5+0", "-depth", "8", small], check=True)
            subprocess.run(["cwebp", "-quiet", "-q", "86", "-alpha_q", "95", "-m", "6", "-sharp_yuv", small, "-o", os.path.join(target, f"{name}.webp")], check=True)


if __name__ == "__main__":
    main()
