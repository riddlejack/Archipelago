"""Open a Photocopy GLB in Blender, ready to render.

    blender --python open_in_blender.py -- place.glb

or open this file in Blender's Scripting tab and run it with the GLB beside it. It imports the place, puts the photo
behind the camera that took it (look through the camera and slide its opacity: the place lies under it line for line),
sets the render to the photo's shape, and lights the sky from where the sun stood. Needs nothing but Blender 3.6 or later.
"""

import json
import math
import struct
import sys
from pathlib import Path

import bpy


def find() -> Path:
    given = [a for a in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []) if a.lower().endswith(".glb")]
    if given:
        return Path(given[0]).resolve()
    here = Path(bpy.path.abspath(bpy.context.space_data.text.filepath) if getattr(bpy.context, "space_data", None) and getattr(bpy.context.space_data, "text", None) else __file__).parent
    found = sorted(here.glob("*.glb"), key=lambda f: -f.stat().st_mtime)
    if not found:
        raise SystemExit("no .glb beside this script; pass one after --")
    return found[0]


def read(path: Path):
    raw = path.read_bytes()
    n = struct.unpack("<I", raw[12:16])[0]
    return json.loads(raw[20:20 + n]), raw[28 + n:]


def photo(doc, data, index: int):
    """One of the GLB's pictures as a Blender image, packed into the .blend."""
    im = doc["images"][index]
    v = doc["bufferViews"][im["bufferView"]]
    a = v.get("byteOffset", 0)
    f = Path(bpy.app.tempdir) / f"{im['name']}{'.png' if 'png' in im['mimeType'] else '.jpg'}"
    f.write_bytes(data[a:a + v["byteLength"]])
    out = bpy.data.images.load(str(f))
    out.pack()
    return out


def sky(world_extras):
    s = world_extras.get("sun") or {}
    if s.get("alt", -9) < -2:
        return
    w = bpy.data.worlds.new("Sky")
    bpy.context.scene.world = w
    w.use_nodes = True
    t, out = w.node_tree, next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    n = t.nodes.new("ShaderNodeTexSky")
    for kind in ("MULTIPLE_SCATTERING", "NISHITA"):  # its name since Blender 5, and before
        try:
            n.sky_type = kind
            break
        except TypeError:
            continue
    n.sun_disc = False  # the imported sun lamp is the sun
    n.sun_elevation = math.radians(max(s["alt"], 0))
    n.sun_rotation = math.radians(s["az"])
    t.links.new(n.outputs[0], out.inputs["Color"])
    out.inputs["Strength"].default_value = 0.14


def main():
    path = find()
    doc, data = read(path)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    bpy.ops.import_scene.gltf(filepath=str(path))
    scene = bpy.context.scene
    cams = sorted((o for o in scene.objects if o.type == "CAMERA"), key=lambda o: o.name)
    first = None
    for node in (n for n in doc["nodes"] if "camera" in n):
        cam = next((c for c in cams if c.name == node["name"] or c.name.startswith(node["name"][:50])), None)
        if cam is None:
            continue
        x = node.get("extras", {})
        w, h = x["width"], x["height"]
        cam.data.clip_start, cam.data.clip_end = 0.1, 200000
        # a cropped photo's lens looks through a point off its middle; glTF cannot say so, Blender can
        cam.data.shift_x, cam.data.shift_y = -x["shift"][0] * w / max(w, h), x["shift"][1] * h / max(w, h)
        if "photo" in x:
            cam.data.show_background_images = True
            b = cam.data.background_images.new()
            b.image, b.alpha, b.display_depth, b.frame_method = photo(doc, data, x["photo"]), 0.5, "FRONT", "STRETCH"
        if first is None:
            first = cam
            scene.camera = cam
            k = min(1, 1920 / max(w, h))
            scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = round(w * k), round(h * k), 100
    for o in scene.objects:
        if o.name.startswith("Photo card"):
            o.hide_render = True
            o.hide_set(True)
        if o.type == "EMPTY" and o.parent and o.parent.name.startswith("Names"):
            o.show_name = True
            o.empty_display_size = 40
    sky(next((n["extras"] for n in doc["nodes"] if n.get("extras", {}).get("photocopy") == "world"), {}))
    for s in ("AgX", "Filmic"):
        try:
            scene.view_settings.view_transform = s
            break
        except TypeError:
            continue
    scene.view_settings.exposure = 0.8
    for window in bpy.context.window_manager.windows if bpy.context.window_manager else []:
        for area in window.screen.areas:
            if area.type == "VIEW_3D":
                v = area.spaces.active
                v.clip_start, v.clip_end = 0.1, 200000
                v.region_3d.view_perspective = "CAMERA"
                v.shading.type = "MATERIAL"
    print(f"{path.name}: {len(cams)} camera(s); press numpad 0 to look through the photo's own")


main()
