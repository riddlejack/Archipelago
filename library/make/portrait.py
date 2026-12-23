"""A picture of one whole tree, every leaf in place, rendered with Cycles: for the catalogue, and to judge a recipe by."""

from __future__ import annotations

import math

import numpy as np

import bpy
import mathutils

import bake
import leaves
from crowns import Tree
from leaves import linear


def stage(sun=(-.55, .62, .56), samples: int = 32, size=(700, 900)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.cycles.transparent_max_bounces = 8
    s.render.resolution_x, s.render.resolution_y = size
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    w = bpy.data.worlds.new("sky")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (.46, .60, .82, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = .75
    l = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    l.data.energy, l.data.angle, l.data.color = 4.2, .01, (1, .95, .86)
    d = mathutils.Vector((sun[0], -sun[2], sun[1]))  # y up to z up
    l.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    s.collection.objects.link(l)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    return s


def _leafy(tone: float = 1):
    m = bpy.data.materials.new("leaf")
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    a = t.nodes.new("ShaderNodeAttribute")
    a.attribute_name = "tint"
    info = t.nodes.new("ShaderNodeObjectInfo")
    vary = t.nodes.new("ShaderNodeHueSaturation")
    ramp = t.nodes.new("ShaderNodeMapRange")
    ramp.inputs[3].default_value, ramp.inputs[4].default_value = .72 * tone, 1.28 * tone
    t.links.new(info.outputs["Random"], ramp.inputs[0])
    t.links.new(ramp.outputs[0], vary.inputs["Value"])
    t.links.new(a.outputs[0], vary.inputs["Color"])
    t.links.new(vary.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = .55
    b.inputs["Specular IOR Level"].default_value = .35
    tr = t.nodes.new("ShaderNodeBsdfTranslucent")
    t.links.new(vary.outputs[0], tr.inputs[0])
    mix = t.nodes.new("ShaderNodeMixShader")
    mix.inputs[0].default_value = .35
    t.links.new(b.outputs[0], mix.inputs[1])
    t.links.new(tr.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], t.nodes["Material Output"].inputs[0])
    return m


def _bark(sp):
    m = bpy.data.materials.new("bark")
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    n = t.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 9
    c = t.nodes.new("ShaderNodeTexCoord")
    k = t.nodes.new("ShaderNodeMapping")
    k.inputs["Scale"].default_value = (1, 1, .22)
    r = t.nodes.new("ShaderNodeMix")
    r.data_type = "RGBA"
    r.inputs[6].default_value, r.inputs[7].default_value = (*linear(sp["bark"][1]), 1), (*linear(sp["bark"][0]), 1)
    t.links.new(c.outputs["Object"], k.inputs[0])
    t.links.new(k.outputs[0], n.inputs[0])
    t.links.new(n.outputs[0], r.inputs[0])
    t.links.new(r.outputs[2], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = .95
    return m


Z = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)  # y up to z up


def stand(sp: dict, tree: Tree, sprays: list[leaves.Mesh], at=(0, 0), fronds: bool = False) -> None:
    """Put a tree on the stage, each card replaced by the twig it is a picture of."""
    s = bpy.context.scene
    leaf, bark = _leafy(), _bark(sp)
    wood = [leaves.rod(*tree.trunk, [.2] * 3, 14)] + [leaves.rod(p, r, [.2] * 3, 6) for p, r in tree.limbs]
    m = leaves.join(wood)
    m.v = (m.v @ Z.T + [at[0], at[1], 0]).astype(np.float32)
    o = bake.put(m, "wood")
    o.data.materials.append(bark)
    kinds = []
    for q in sprays:
        o = bake.put(q, "spray")
        o.data.materials.append(leaf)
        o.hide_render = True
        kinds.append(o.data)
        s.collection.objects.unlink(o)
    for c, u, v, tone, sway, pic, part, out in tree.cards:
        x, y = 2 * u, 2 * v
        n = np.cross(u, v)
        n = n / max(np.linalg.norm(n), 1e-9) * np.linalg.norm(y) * (1 if part == 0 else .3)
        if part:  # one fifth of a frond
            f = _slice(kinds, sprays, pic, part, leaf)
            M = np.column_stack([x, y, n])
            o4 = np.eye(4); o4[:3, :3] = Z @ M; o4[:3, 3] = Z @ (c - y / 2) + [at[0], at[1], 0]
            ob = bpy.data.objects.new("f", f)
        else:
            M = np.column_stack([x, y, n])
            o4 = np.eye(4); o4[:3, :3] = Z @ M; o4[:3, 3] = Z @ (c - y / 2) + [at[0], at[1], 0]
            ob = bpy.data.objects.new("s", kinds[pic % len(kinds)])
        s.collection.objects.link(ob)
        ob.matrix_world = mathutils.Matrix(o4.tolist())


_cut: dict = {}


def _slice(kinds, sprays, pic, part, leaf):
    key = (id(sprays), pic, part)
    if key not in _cut:
        q = sprays[pic % len(sprays)]
        mid = q.v[q.f].mean(1)[:, 1]
        f = q.f[(mid >= (part - 1) / 5) & (mid < part / 5)]
        v = q.v.copy()
        v[:, 1] = v[:, 1] * 5 - (part - 1)
        o = bake.put(leaves.Mesh(v, f, q.uv, q.tint, q.what), "slice")
        o.data.materials.append(leaf)
        bpy.context.scene.collection.objects.unlink(o)
        _cut[key] = o.data
    return _cut[key]


def ground(tone=(.17, .16, .11)):
    bpy.ops.mesh.primitive_circle_add(vertices=64, radius=400, fill_type="NGON")
    o = bpy.context.object
    m = bpy.data.materials.new("ground")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*tone, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
    o.data.materials.append(m)


def look(x: float, z: float, wide: float, tall: float, back: float = 0) -> None:
    """Point the camera at a box `wide` by `tall` standing at x."""
    s = bpy.context.scene
    cam = s.camera
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = math.radians(24)
    aspect = s.render.resolution_x / s.render.resolution_y
    need = max(tall, wide / aspect) * 1.08 / 2 / math.tan(math.radians(12)) + back
    cam.location = (x, -need, max(1.6, z * .7))
    d = mathutils.Vector((x, 0, z)) - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def save(path: str) -> None:
    s = bpy.context.scene
    s.render.image_settings.file_format = "JPEG"
    s.render.image_settings.quality = 90
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
