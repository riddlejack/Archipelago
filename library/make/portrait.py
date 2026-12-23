"""Pictures of a tree as it ships: `python library/make/portrait.py TREE.glb OUT.jpg [whole|crown|twig|trunk|below ...]`.

It opens the very .glb that `photocopy library` hands out and renders it with Cycles in plain daylight, so that what is judged beside a
photograph is what people get. Each view named is one picture, side by side.
"""

from __future__ import annotations

import math
import os
import sys
import tempfile

if os.environ.get("BPY"):
    sys.path.append(os.environ["BPY"])

import bpy
import mathutils
import numpy as np
from PIL import Image


def stage(path: str, samples: int = int(os.environ.get('SAMPLES', 40))):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device, s.cycles.samples, s.cycles.use_denoising = "CPU", samples, True
    s.cycles.max_bounces, s.cycles.diffuse_bounces, s.cycles.transparent_max_bounces, s.cycles.use_adaptive_sampling = 6, 4, 48, True  # light finds its way through many leaves' cut edges
    s.view_settings.view_transform = "AgX"
    s.view_settings.look, s.view_settings.exposure = "AgX - Base Contrast", .75
    w = bpy.data.worlds.new("sky")
    s.world, w.use_nodes = w, True
    w.node_tree.nodes["Background"].inputs[0].default_value = (.42, .58, .86, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = .85
    l = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    l.data.energy, l.data.angle, l.data.color = 4.6, .009, (1, .94, .84)
    l.rotation_euler = mathutils.Vector((-.62, -.50, .66)).to_track_quat("Z", "Y").to_euler()
    s.collection.objects.link(l)
    for m in bpy.data.materials:  # leaves let light through; glTF has no common way to say so
        if m.name.startswith("Leaves"):
            t = m.node_tree
            b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
            c = b.inputs["Base Color"].links[0].from_socket
            tr, mix, lit = t.nodes.new("ShaderNodeBsdfTranslucent"), t.nodes.new("ShaderNodeMixShader"), t.nodes.new("ShaderNodeHueSaturation")
            lit.inputs["Hue"].default_value, lit.inputs["Value"].default_value, lit.inputs["Saturation"].default_value = .485, 1.7, 1.15
            t.links.new(c, lit.inputs["Color"]); t.links.new(lit.outputs[0], tr.inputs[0])
            mix.inputs[0].default_value = .38
            out, cut = b.outputs[0].links[0].to_socket, b.inputs["Alpha"].links[0]
            clear, hole, edge = t.nodes.new("ShaderNodeBsdfTransparent"), t.nodes.new("ShaderNodeMixShader"), t.nodes.new("ShaderNodeMath")
            edge.operation, edge.inputs[1].default_value = "GREATER_THAN", .45
            t.links.new(cut.from_socket, edge.inputs[0])
            t.links.remove(cut)
            b.inputs["Alpha"].default_value = 1
            t.links.new(b.outputs[0], mix.inputs[1]); t.links.new(tr.outputs[0], mix.inputs[2])
            if m.use_backface_culling:  # a leaf with a back of its own is two sheets, and each is there only from its own side
                side, seen = t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeMath")
                seen.operation = "SUBTRACT"
                t.links.new(edge.outputs[0], seen.inputs[0]); t.links.new(side.outputs["Backfacing"], seen.inputs[1])
                edge = seen
            t.links.new(edge.outputs[0], hole.inputs[0]); t.links.new(clear.outputs[0], hole.inputs[1]); t.links.new(mix.outputs[0], hole.inputs[2]); t.links.new(hole.outputs[0], out)
    bpy.ops.mesh.primitive_circle_add(vertices=64, radius=600, fill_type="NGON")
    g = bpy.data.materials.new("ground")
    g.use_nodes = True
    g.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.15, .145, .085, 1)
    g.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
    bpy.context.object.data.materials.append(g)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    return s


def shots(path: str, out: str, views: list[str], px: int = int(os.environ.get('PX', 900))) -> None:
    s = stage(path)
    samples, s.render.use_persistent_data = s.cycles.samples, True  # the tree is made ready for drawing once, not for each view
    tree = [o for o in bpy.data.objects if o.type == "MESH" and any(m and m.name.startswith(("Bark", "Leaves", "Twigs")) for m in o.data.materials)]

    def where(o):
        v = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get("co", v)
        M = np.array(o.matrix_world)
        return v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]

    P = np.vstack([where(o) for o in tree])
    W = np.vstack([where(o) for o in tree if any(m and m.name.startswith("Bark") for m in o.data.materials)] or [P])
    lo, hi = P.min(0), P.max(0)
    H, R = hi[2], max(hi[0] - lo[0], hi[1] - lo[1]) / 2
    cam, ims = s.camera, []
    mid = mathutils.Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0))
    leafy = P[np.linalg.norm(P[:, :2], axis=1) > R * .55]
    leafy = leafy[leafy[:, 1] < -R * .3] if (leafy[:, 1] < -R * .3).any() else leafy
    for v in views:
        fine = float(os.environ.get("FINE", 2)) if v in ("twig", "crown") else 1  # needles are thinner than a pixel, and what takes the grain out would smear them together
        s.render.resolution_x = s.render.resolution_y = round(px * fine)
        s.cycles.samples = max(4, round(samples / 2)) if fine > 1 else samples
        cam.data.clip_start = .1
        cam.data.sensor_fit = "VERTICAL"
        if v == "whole":
            cam.data.angle = math.radians(28)
            far = max(H, 2 * R) * 1.10 / 2 / math.tan(math.radians(14))
            at, to = mid + mathutils.Vector((0, -far, 1.7)), mid + mathutils.Vector((0, 0, H * .5))
        elif v == "crown":
            cam.data.angle = math.radians(30)
            to = mid + mathutils.Vector((R * .25, 0, H * .72))
            at = to + mathutils.Vector((-.2, -1, -.25)).normalized() * (R + max(5, R * 1.3))
        elif v == "twig":
            # the outermost leaves on the sunny side, at arm's length and a little below the eye's own height in the crown
            cam.data.angle = math.radians(40)
            look = np.array([-.48, -.86, .10])
            some = leafy[(leafy[:, 2] > np.percentile(leafy[:, 2], 15)) & (leafy[:, 2] < np.percentile(leafy[:, 2], 60))]
            some = some if len(some) else leafy
            to = mathutils.Vector(some[np.argsort(some @ look)[int(len(some) * .985)]])
            at = to + mathutils.Vector(look) * 1.7
        elif v == "trunk":
            cam.data.angle = math.radians(40)
            foot = W[(W[:, 2] > .15) & (W[:, 2] < .6) & (np.linalg.norm(W[:, :2], axis=1) < R * .5)]
            low = W[(W[:, 2] > 1) & (W[:, 2] < 2) & (np.linalg.norm(W[:, :2], axis=1) < R * .6)]
            if len(foot):  # the trunk, and not a low bough
                mid = np.median(foot[:, :2], 0)
                near = low[np.linalg.norm(low[:, :2] - mid, axis=1) < 1.8 * np.median(np.linalg.norm(foot[:, :2] - mid, axis=1)) + .1]
                low = near if len(near) else foot
            r = np.median(np.linalg.norm(low[:, :2] - np.median(low[:, :2], 0), axis=1)) if len(low) else .3
            to = mathutils.Vector((*np.median(low[:, :2], 0), 1.6)) if len(low) else mathutils.Vector((0, 0, 1.6))
            at = to + mathutils.Vector((-.4, -1, .05)).normalized() * (r + 1.4 + r * 1.6)
            cam.data.clip_start = (r + 1.4 + r * 1.6) - r * 1.8 - .25  # as if one had stepped in under the boughs that hang before it
        else:
            cam.data.angle = math.radians(60)
            at, to = mathutils.Vector((R * .45, -R * .45, 1.7)), mathutils.Vector((0, 0, H * .75))
        cam.location = at
        cam.rotation_euler = (to - at).to_track_quat("-Z", "Y").to_euler()
        with tempfile.TemporaryDirectory() as tmp:
            s.render.image_settings.file_format = "PNG"
            s.render.filepath = tmp + "/a.png"
            bpy.ops.render.render(write_still=True)
            ims.append(Image.open(s.render.filepath).convert("RGB").resize((px, px), Image.Resampling.LANCZOS))
    im = Image.new("RGB", (px * len(ims), px))
    for i, q in enumerate(ims):
        im.paste(q, (i * px, 0))
    im.save(out, quality=92)


if __name__ == "__main__":
    shots(sys.argv[1], sys.argv[2], sys.argv[3:] or ["whole", "crown", "twig", "trunk"])
