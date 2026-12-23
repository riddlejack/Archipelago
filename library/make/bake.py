"""Photographs foliage with Blender: Cycles, looking straight down on a spray laid flat, three times over.

    colour   what each point's own colour is, darker where the spray shades itself
    facing   which way it is turned, x and y
    what     twig, flower or leaf, 0 where there is nothing; its edge is the outline
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

import bpy

from leaves import Mesh


def begin(samples: int = 24) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.render.threads_mode, s.render.threads = "FIXED", 1  # pack.py runs one of these a core
    s.cycles.use_denoising = False
    s.render.use_persistent_data = True  # one twig is looked at from many sides
    s.cycles.use_adaptive_sampling = False
    s.cycles.max_bounces = 0
    s.cycles.pixel_filter_type = "GAUSSIAN"
    s.cycles.filter_width = 1.2
    s.render.film_transparent = True
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.render.image_settings.color_depth = "8"
    s.render.image_settings.compression = 0
    s.view_settings.view_transform = "Raw"
    s.view_settings.look = "None"
    s.sequencer_colorspace_settings.name = "sRGB"
    w = bpy.data.worlds.new("w")
    s.world = w
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.clip_end = 100
    s.collection.objects.link(cam)
    s.camera = cam


def put(m: Mesh, name: str = "foliage"):
    """A mesh of ours as an object of Blender's, with its colours and what it is made of."""
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(m.v))
    me.vertices.foreach_set("co", m.v.astype(np.float32).ravel())
    me.loops.add(len(m.f) * 3)
    me.loops.foreach_set("vertex_index", m.f.astype(np.int32).ravel())
    me.polygons.add(len(m.f))
    me.polygons.foreach_set("loop_start", np.arange(0, len(m.f) * 3, 3, dtype=np.int32))
    for key, kind, val in (("tint", "FLOAT_COLOR", np.column_stack([m.tint, np.ones(len(m.v))])), ("what", "FLOAT", m.what), ("along", "FLOAT", m.uv[:, 0]), ("across", "FLOAT", m.uv[:, 1])):
        a = me.attributes.new(key, kind, "POINT")
        a.data.foreach_set("color" if kind == "FLOAT_COLOR" else "value", np.asarray(val, np.float32).ravel())
    me.update()
    me.validate()
    me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def _nodes(mat):
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    out = t.nodes.new("ShaderNodeOutputMaterial")
    e = t.nodes.new("ShaderNodeEmission")
    t.links.new(e.outputs[0], out.inputs[0])

    def node(kind, *inputs, **props):
        n = t.nodes.new("ShaderNode" + kind)
        for k, v in props.items():
            setattr(n, k, v)
        for i, v in enumerate(inputs):
            if v is None:
                continue
            if hasattr(v, "links"):
                t.links.new(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v
        return n

    def math(op, *v):
        return node("Math", *v, operation=op).outputs[0]

    attr = lambda name: node("Attribute", attribute_name=name).outputs
    return t, e, node, math, attr


def looks(veins: float = 0, ribs: int = 8, shade: float = .55, reach: float = .12, under=(1, 1, 1), pleat: float = 0, rise: float = .27):
    """The three materials. veins: how much paler a leaf's midrib and `ribs` side veins are. under: a leaf's back, against its face.
    pleat: how high the blade rises between its ribs, in shares of the picture. rise: how far up the leaf a rib has climbed when it comes to the edge, in shares of the leaf."""
    mats, slant = {}, ribs * rise
    # colour
    m = mats["colour"] = bpy.data.materials.new("colour")
    t, e, node, math, attr = _nodes(m)
    tint, along, across, what = attr("tint")[0], attr("along")[2], attr("across")[2], attr("what")[2]
    leaf = math("LESS_THAN", math("ABSOLUTE", math("SUBTRACT", what, .70), 0.0), .1)
    off = math("ABSOLUTE", across)
    mid = math("SUBTRACT", 1.0, math("SMOOTH_MIN", math("DIVIDE", off, .055), 1.0, .2))
    bow = math("MULTIPLY", off, math("ADD", .72, math("MULTIPLY", off, .28)))  # a rib leaves the midrib and bends on toward the tip
    saw = math("PINGPONG", math("SUBTRACT", math("MULTIPLY", along, float(ribs)), math("MULTIPLY", bow, slant)), .5)
    fine = math("SUBTRACT", .060, math("MULTIPLY", off, .042))  # thinner and thinner on its way
    side = math("MULTIPLY", math("GREATER_THAN", fine, saw), .28)
    vein = math("MULTIPLY", math("MULTIPLY", math("MAXIMUM", math("MAXIMUM", mid, 0.0), side), leaf), veins)
    noise = node("TexNoise", None, None, 9.0, 3.0).outputs[0]
    blotch = math("ADD", .80, math("MULTIPLY", noise, .40))
    ao = node("AmbientOcclusion", None, reach, samples=2)
    ao.only_local = False
    dark = math("ADD", 1 - shade, math("MULTIPLY", ao.outputs[1], shade))
    k = math("MULTIPLY", math("MULTIPLY", blotch, dark), math("ADD", 1.0, vein))
    back = node("Mix", data_type="RGBA")
    t.links.new(math("MULTIPLY", node("NewGeometry").outputs["Backfacing"], leaf), back.inputs[0])
    back.inputs[6].default_value, back.inputs[7].default_value = (1, 1, 1, 1), (*under, 1)
    mix = node("VectorMath", node("VectorMath", tint, back.outputs[2], operation="MULTIPLY").outputs[0], None, operation="SCALE")
    t.links.new(k, mix.inputs["Scale"])
    gamma = node("Gamma", mix.outputs[0], 1 / 2.2)  # kept as the eye steps, so that eight bits are enough
    t.links.new(gamma.outputs[0], e.inputs[0])
    # facing
    m = mats["facing"] = bpy.data.materials.new("facing")
    t, e, node, math, attr = _nodes(m)
    faced = node("NewGeometry").outputs["Normal"]
    if pleat:  # the blade between two ribs is a low roof, and the midrib lies in a groove
        off = math("ABSOLUTE", attr("across")[2])
        roof = math("PINGPONG", math("SUBTRACT", math("MULTIPLY", attr("along")[2], float(ribs)), math("MULTIPLY", math("MULTIPLY", off, math("ADD", .72, math("MULTIPLY", off, .28))), slant)), .5)
        roof = math("SMOOTH_MIN", math("MULTIPLY", roof, 5.0), .8, .4)  # nearly flat between them, with a crease at each
        height = math("MULTIPLY", math("MULTIPLY", roof, math("MINIMUM", math("DIVIDE", off, .12), 1.0)), math("GREATER_THAN", .1, math("ABSOLUTE", math("SUBTRACT", attr("what")[2], .70))))
        bump = node("Bump")
        bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 1, pleat
        t.links.new(height, bump.inputs["Height"])
        faced = bump.outputs[0]
    n = node("VectorMath", faced, None, operation="SCALE")
    # Blender already turns the normal to whoever looks
    n.inputs["Scale"].default_value = .5
    h = node("VectorMath", n.outputs[0], (.5, .5, .5), operation="ADD")
    t.links.new(h.outputs[0], e.inputs[0])
    # what
    m = mats["what"] = bpy.data.materials.new("what")
    t, e, node, math, attr = _nodes(m)
    t.links.new(attr("what")[2], e.inputs[0])
    return mats


def shoot(obj, mats, box, px: tuple[int, int], tmp: Path, ways: list | None = None):
    """box: x0, y0, x1, y1 of what the picture takes in, seen from above. With `ways`, one set of pictures for each of them: how the thing is turned."""
    if ways is not None:
        import mathutils
        sets: list[dict] = [{} for _ in ways]
        for k, m in mats.items():
            for w, got in zip(ways, sets):
                obj.matrix_world = mathutils.Matrix(np.asarray(w).tolist())
                got |= shoot(obj, {k: m}, box, px, tmp)
        return sets
    s = bpy.context.scene
    cam = s.camera
    w, h = box[2] - box[0], box[3] - box[1]
    cam.location = ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, 10)
    cam.data.ortho_scale = max(w, h)
    s.render.resolution_x, s.render.resolution_y = px
    from PIL import Image
    out = {}
    many = s.cycles.samples
    for k, m in mats.items():
        obj.data.materials.clear()
        obj.data.materials.append(m)
        s.cycles.samples = many if k == "colour" else many // 2
        s.render.filepath = str(tmp / f"{k}.png")
        bpy.ops.render.render(write_still=True)
        out[k] = np.asarray(Image.open(s.render.filepath).convert("RGBA")).copy()
    s.cycles.samples = many
    return out


def drop(obj) -> None:
    me = obj.data
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(me)
