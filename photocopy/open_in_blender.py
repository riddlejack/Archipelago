"""Open a Photocopy GLB in Blender, ready to render.

    blender --python open_in_blender.py -- place.glb
    blender -b --python open_in_blender.py -- place.glb --save place.blend --still place.jpg --film place.mp4

or open this file in Blender's Scripting tab and run it with the GLB beside it. It imports the place, puts the photo
behind the camera that took it (look through the camera and slide its opacity: the place lies under it line for line),
sets the render to the photo's shape, and lights it with the sun and the sky of that hour. It puts air between things,
so that far hills go pale, light through the leaves, and waves on the water. A second camera, "Film", starts from
the photo's own frame, rises and flies round: press space to play it, Ctrl+F12 to render it.

    --save FILE.blend   keep the scene, everything packed inside
    --still FILE.jpg    render the photo's view          --film FILE.mp4   render the flight
    --seconds 10        how long the flight is           --size 1920       how wide a picture is
    --samples 64        how clean                        --engine cycles   or eevee, which is faster and plainer

Needs nothing but Blender 4.2 or later.
"""

import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Vector


def given() -> tuple[Path, dict]:
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    how, files = {}, []
    while args:
        a = args.pop(0)
        if a.startswith("--"):
            how[a[2:]] = args.pop(0) if args else ""
        else:
            files.append(a)
    if files:
        return Path(files[0]).resolve(), how
    here = Path(bpy.path.abspath(bpy.context.space_data.text.filepath) if getattr(bpy.context, "space_data", None) and getattr(bpy.context.space_data, "text", None) else __file__).parent
    found = sorted(here.glob("*.glb"), key=lambda f: -f.stat().st_mtime)
    if not found:
        raise SystemExit("no .glb beside this script; pass one after --")
    return found[0], how


def read(path: Path):
    raw = path.read_bytes()
    n = struct.unpack("<I", raw[12:16])[0]
    return json.loads(raw[20:20 + n]), raw[28 + n:]


def inside(doc, data, view: int, name: str):
    """A picture out of the GLB as a Blender image, packed into the .blend."""
    if name in bpy.data.images:
        return bpy.data.images[name]
    v = doc["bufferViews"][view]
    a = v.get("byteOffset", 0)
    f = Path(bpy.app.tempdir) / name
    f.write_bytes(data[a:a + v["byteLength"]])
    out = bpy.data.images.load(str(f))
    out.pack()
    return out


def photo(doc, data, index: int):
    im = doc["images"][index]
    return inside(doc, data, im["bufferView"], f"{im['name']}{'.png' if 'png' in im['mimeType'] else '.jpg'}")


def link(t, a, out, b, to):
    t.links.new(a.outputs[out], b.inputs[to])


def sums(t, op: str, *values, clamp=False):
    """A maths node; values are numbers or (node, output)."""
    n = t.nodes.new("CompositorNodeMath" if t.bl_idname == "CompositorNodeTree" and bpy.app.version < (5, 0, 0) else "ShaderNodeMath")
    n.operation, n.use_clamp = op, clamp
    for i, v in enumerate(values):
        if isinstance(v, tuple):
            t.links.new(v[0].outputs[v[1]], n.inputs[i])
        else:
            n.inputs[i].default_value = v
    return n


# ------------------------------------------------------------------------------------------------ light

def sky_of_its_own(light, image):
    """The very sky the viewer draws, and its sun, in the viewer's units, which are Blender's."""
    w = bpy.data.worlds.new("Sky")
    bpy.context.scene.world = w
    w.use_nodes = True
    t, back = w.node_tree, next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    e, m, c = t.nodes.new("ShaderNodeTexEnvironment"), t.nodes.new("ShaderNodeMapping"), t.nodes.new("ShaderNodeTexCoord")
    e.image = image
    m.inputs["Rotation"].default_value = (0, 0, math.radians(-90))  # north in the middle of the picture
    link(t, c, "Generated", m, "Vector")
    link(t, m, "Vector", e, "Vector")
    link(t, e, "Color", back, "Color")
    s = max(max(light["sun"]), 1e-6)
    for o in bpy.context.scene.objects:
        if o.type == "LIGHT" and o.data.type == "SUN":
            o.data.color, o.data.energy, o.data.angle = [v / s for v in light["sun"]], s, math.radians(0.53)
            x, y, z = light["way"]
            o.rotation_mode = "QUATERNION"
            o.rotation_quaternion = Vector((x, -z, y)).to_track_quat("Z", "Y")
            o.parent = None


def develop(exposure: list):
    """The viewer's own film (viewer/src/tone.ts), in the compositor: light and colour go in step, only near white does it bend, and
    a colour keeps its hue. The scene's exposure does the coarse part, so that the viewport is right without it too."""
    scene, v = bpy.context.scene, bpy.context.scene.view_settings
    v.view_transform, v.look, v.exposure, v.gamma = "Standard", "None", math.log2(exposure[1]), 1
    if hasattr(scene, "compositing_node_group"):  # since Blender 5
        t = bpy.data.node_groups.new("Film", "CompositorNodeTree")
        t.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        scene.compositing_node_group = t
        end, to = t.nodes.new("NodeGroupOutput"), 0
    else:
        scene.use_nodes = True
        t = getattr(scene, "node_tree", None)
        if t is None:  # a Blender that keeps its compositor somewhere this script does not know
            return
        t.nodes.clear()
        end, to = t.nodes.new("CompositorNodeComposite"), "Image"
    scene.render.compositor_device = "CPU"  # a machine without a graphics card can do it too
    knee, room, veil, pale, deep = 0.6, 0.4, 0.02, 0.7, 1.12

    def do(op, *values):
        return sums(t, op, *values), 0
    came, parts, whole = (t.nodes.new(f"CompositorNode{n}") for n in ("RLayers", "SeparateColor", "CombineColor"))
    link(t, came, "Image", parts, 0)
    c = [do("MULTIPLY", (parts, i), exposure[i]) for i in range(3)]
    grey = do("ADD", do("ADD", do("MULTIPLY", c[0], 0.2126), do("MULTIPLY", c[1], 0.7152)), do("MULTIPLY", c[2], 0.0722))
    c = [do("MAXIMUM", do("ADD", do("MULTIPLY", q, deep), do("MULTIPLY", grey, 1 - deep)), 0.0) for q in c]
    top = do("MAXIMUM", do("MAXIMUM", *c[:2]), do("MAXIMUM", c[2], 1e-6))
    dark = do("LESS_THAN", top, 2 * veil)
    peak = do("ADD", do("MULTIPLY", dark, do("MULTIPLY", do("MULTIPLY", top, top), 0.25 / veil)), do("MULTIPLY", do("SUBTRACT", 1.0, dark), do("SUBTRACT", top, veil)))
    bend = do("SUBTRACT", 1.0, do("DIVIDE", room * room, do("MAXIMUM", do("ADD", peak, room - knee), 0.01)))
    low = do("LESS_THAN", peak, knee)
    bent = do("ADD", do("MULTIPLY", low, peak), do("MULTIPLY", do("SUBTRACT", 1.0, low), bend))
    share = do("DIVIDE", bent, top)
    white = do("SUBTRACT", 1.0, do("DIVIDE", 1.0, do("ADD", do("MULTIPLY", do("SUBTRACT", peak, bent), pale), 1.0)))
    for i, q in enumerate(c):
        q = do("ADD", do("MULTIPLY", do("MULTIPLY", q, share), do("SUBTRACT", 1.0, white)), do("MULTIPLY", bent, white))
        link(t, *do("DIVIDE", q, exposure[1]), whole, i)
    link(t, whole, 0, end, to)


def opened(first, exposure: list) -> float:
    """How much wider an eye opens in a shaded street, or closes on a white beach (viewer/src/app.ts, `meter`): only part of the way, so that shade is still shade."""
    import numpy as np
    scene, r = bpy.context.scene, bpy.context.scene.render
    was = r.resolution_x, r.resolution_y, scene.cycles.samples, r.image_settings.file_format, r.filepath, r.use_persistent_data, r.film_transparent, r.image_settings.color_mode, scene.cycles.filter_width
    scene.camera, r.engine = first, "CYCLES"
    k = 160 / max(was[:2])
    r.resolution_x, r.resolution_y, scene.cycles.samples, r.use_persistent_data = max(int(was[0] * k), 8), max(int(was[1] * k), 8), 16, False
    r.film_transparent, scene.cycles.filter_width = True, 0.01  # points, not means: a dark wood is not a grey one
    r.image_settings.file_format, r.image_settings.color_mode, r.filepath = "OPEN_EXR", "RGBA", str(Path(bpy.app.tempdir) / "meter.exr")
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(r.filepath)
    px = np.empty(len(im.pixels), np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    r.resolution_x, r.resolution_y, scene.cycles.samples, r.image_settings.file_format, r.filepath, r.use_persistent_data, r.film_transparent, r.image_settings.color_mode, scene.cycles.filter_width = was
    px = px.reshape(-1, 4)
    light = px[:, :3] @ np.array([0.2126, 0.7152, 0.0722], np.float32) / np.maximum(px[:, 3], 0.5)
    # the sky counts as the middle: neither lifted nor held back
    over = float(np.where(px[:, 3] > 0.5, np.log2(np.maximum(light, 0.004)) - math.log2(0.16 / exposure[1]), 0).mean())
    return 2 ** min(1.0, max(-0.35, -0.5 * over))


def plain_sky(world_extras):
    """For a file without the viewer's sky in it: Blender's own, with the sun where it stood."""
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
    for look in ("AgX", "Filmic"):
        try:
            bpy.context.scene.view_settings.view_transform = look
            break
        except TypeError:
            continue
    bpy.context.scene.view_settings.exposure = 0.8


def thickness(light, tint):
    """What the air takes of green light on its way to the camera: how much of that is left. And of red and blue against it (blue goes
    first): a colour for the light that gets through, or with `tint` for the light gathered on the way."""
    g = bpy.data.node_groups.new("Air, gathered" if tint else "Air, let through", "ShaderNodeTree")
    g.interface.new_socket("Left", in_out="OUTPUT", socket_type="NodeSocketFloat")
    g.interface.new_socket("Colour", in_out="OUTPUT", socket_type="NodeSocketColor")
    N = g.nodes.new
    z = N("NodeGroupOutput")
    cam, path, geo = N("ShaderNodeCameraData"), N("ShaderNodeLightPath"), N("ShaderNodeNewGeometry")
    # the air thins as one climbs, and haze much the faster: the mean of the two ends will do
    here, eye = N("ShaderNodeSeparateXYZ"), N("ShaderNodeSeparateXYZ")
    link(g, geo, "Position", here, 0)
    back = N("ShaderNodeVectorMath")
    back.operation = "MULTIPLY_ADD"
    link(g, geo, "Incoming", back, 0)
    link(g, geo, "Position", back, 2)
    g.links.new(cam.outputs["View Distance"], back.inputs[1])
    link(g, back, 0, eye, 0)
    ways = light.get("takes") or [[light["air"]] * 3, [light["haze"]] * 3]
    means = []
    for high in (8000.0, light["thin"]):
        ends = [sums(g, "EXPONENT", (sums(g, "MULTIPLY", (sums(g, "MAXIMUM", (p, "Z"), -200.0), 0), -1 / high), 0)) for p in (here, eye)]
        means.append(sums(g, "MULTIPLY", (sums(g, "MULTIPLY", (sums(g, "ADD", (ends[0], 0), (ends[1], 0)), 0), -0.5), 0), (cam, "View Distance")))
    left = []
    for c in range(3):
        deep = sums(g, "ADD", (sums(g, "MULTIPLY", (means[0], 0), ways[0][c]), 0), (sums(g, "MULTIPLY", (means[1], 0), ways[1][c]), 0))
        left.append(sums(g, "EXPONENT", (sums(g, "MULTIPLY", (deep, 0), (path, "Is Camera Ray")), 0)))
    whole = N("ShaderNodeCombineColor")
    for c in range(3):
        if tint:  # what one colour gathers of its own over what green does
            q = sums(g, "DIVIDE", (sums(g, "SUBTRACT", 1.0001, (left[c], 0)), 0), (sums(g, "SUBTRACT", 1.0001, (left[1], 0)), 0))
        else:
            q = sums(g, "DIVIDE", (left[c], 0), (left[1], 0))
        link(g, q, 0, whole, c)
    link(g, left[1], 0, z, 0)
    link(g, whole, 0, z, 1)
    return g


def through_air(t, bsdf, let):
    """What is left of a surface's own colour once it has come through the air."""
    a, m = t.nodes.new("ShaderNodeGroup"), t.nodes.new("ShaderNodeMix")
    a.node_tree, m.data_type, m.blend_type = let, "RGBA", "MULTIPLY"
    m.inputs["Factor"].default_value = 1
    its = bsdf.inputs["Base Color"]
    one, out = m.inputs[6], m.outputs[2]
    if its.links:
        t.links.new(its.links[0].from_socket, one)
    else:
        one.default_value = its.default_value
    link(t, a, "Colour", m, 7)
    t.links.new(out, its)


def air(light, image):
    """A node that lays the air between the camera and what it sees over a surface: far things take on the colour of the horizon, blue first."""
    g = bpy.data.node_groups.new("Air", "ShaderNodeTree")
    g.interface.new_socket("Shader", in_out="INPUT", socket_type="NodeSocketShader")
    g.interface.new_socket("Shader", in_out="OUTPUT", socket_type="NodeSocketShader")
    N = g.nodes.new
    a, z = N("NodeGroupInput"), N("NodeGroupOutput")
    geo, thick = N("ShaderNodeNewGeometry"), N("ShaderNodeGroup")
    thick.node_tree = thickness(light, True)
    veil = sums(g, "SUBTRACT", 1.0, (thick, "Left"))
    # its colour: the sky just over the horizon, the way one looks
    look, flat, turn, e = N("ShaderNodeSeparateXYZ"), N("ShaderNodeCombineXYZ"), N("ShaderNodeMapping"), N("ShaderNodeTexEnvironment")
    link(g, geo, "Incoming", look, 0)
    for axis in "XY":
        g.links.new(sums(g, "MULTIPLY", (look, axis), -1.0).outputs[0], flat.inputs[axis])
    flat.inputs["Z"].default_value = 0.03
    turn.inputs["Rotation"].default_value = (0, 0, math.radians(-90))
    e.image = image
    link(g, flat, 0, turn, "Vector")
    link(g, turn, "Vector", e, "Vector")
    glow, mix, own = N("ShaderNodeEmission"), N("ShaderNodeMixShader"), N("ShaderNodeVectorMath")
    own.operation = "MULTIPLY"
    link(g, e, "Color", own, 0)
    link(g, thick, "Colour", own, 1)
    link(g, own, 0, glow, "Color")
    link(g, veil, 0, mix, 0)
    link(g, a, 0, mix, 1)
    link(g, glow, 0, mix, 2)
    link(g, mix, 0, z, 0)
    return g


# ------------------------------------------------------------------------------------------------ what things are made of

def holes(t, bsdf):
    """What says where a cut-out is there and where it is not, taken off the surface."""
    into = bsdf.inputs["Alpha"]
    if not into.links:
        return None
    shape = into.links[0].from_socket
    t.links.remove(into.links[0])
    into.default_value = 1
    return shape


def leaves(t, bsdf, lit=1.5):
    """Light comes through leaves, and their two sides are one."""
    N = t.nodes.new
    geo, turn = N("ShaderNodeNewGeometry"), N("ShaderNodeVectorMath")
    turn.operation = "SCALE"
    # which way a leaf is lit follows the crown it grows in; seen from behind Blender would turn that about
    side = sums(t, "SUBTRACT", 1.0, (sums(t, "MULTIPLY", (geo, "Backfacing"), 2.0), 0))
    given_ = bsdf.inputs["Normal"].links[0].from_socket if bsdf.inputs["Normal"].links else geo.outputs["Normal"]
    t.links.new(given_, turn.inputs[0])
    link(t, side, 0, turn, "Scale")
    t.links.new(turn.outputs[0], bsdf.inputs["Normal"])
    through, bright, add = N("ShaderNodeBsdfTranslucent"), N("ShaderNodeHueSaturation"), N("ShaderNodeMixShader")
    bright.inputs["Value"].default_value, bright.inputs["Saturation"].default_value = 3.0, 1.1
    if bsdf.inputs["Base Color"].links:
        its = bsdf.inputs["Base Color"].links[0].from_socket
        t.links.new(its, bright.inputs["Color"])
        more = N("ShaderNodeHueSaturation")  # light that goes from leaf to leaf, which a handful of cards does not do
        more.inputs["Value"].default_value = lit
        t.links.new(its, more.inputs["Color"])
        link(t, more, 0, bsdf, "Base Color")
    link(t, bright, 0, through, "Color")
    t.links.new(turn.outputs[0], through.inputs["Normal"])
    add.inputs[0].default_value = 0.4
    link(t, bsdf, 0, add, 1)
    link(t, through, 0, add, 2)
    # a crown here is a few hundred cards and not a hundred thousand leaves, and a card would shade the next far too hard
    ray, thin, some = N("ShaderNodeLightPath"), N("ShaderNodeBsdfTransparent"), N("ShaderNodeMixShader")
    link(t, sums(t, "MULTIPLY", (ray, "Is Shadow Ray"), 0.8), 0, some, 0)
    link(t, add, 0, some, 1)
    link(t, thin, 0, some, 2)
    return some


def water(t, bsdf):
    """Small waves that move with the frame."""
    N = t.nodes.new
    geo, last = N("ShaderNodeNewGeometry"), None
    bsdf.inputs["Roughness"].default_value = 0.04
    bsdf.inputs["IOR"].default_value = 1.333
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.3  # waves hide half of what lies along them
    for size, high, speed in ((0.09, 0.40, 0.20), (0.45, 0.13, 0.35), (2.3, 0.03, 0.6)):
        n, b = N("ShaderNodeTexNoise"), N("ShaderNodeBump")
        n.noise_dimensions = "4D"
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = size, 2
        t.links.new(geo.outputs["Position"], n.inputs["Vector"])
        d = n.inputs["W"].driver_add("default_value").driver
        d.expression = f"frame/24*{speed}"
        b.inputs["Distance"].default_value = high
        b.inputs["Strength"].default_value = 0.6
        link(t, n, 0, b, "Height")
        if last:
            link(t, last, 0, b, "Normal")
        last = b
    link(t, last, 0, bsdf, "Normal")
    # far off, the waves are too small to be seen one by one, and what is left of them is a rougher mirror; foam is rough anywhere
    cam = N("ShaderNodeCameraData")
    away = sums(t, "MULTIPLY", (sums(t, "DIVIDE", (cam, "View Distance"), 700.0, clamp=True), 0), 0.30)
    dull = sums(t, "MAXIMUM", (sums(t, "ADD", (away, 0), 0.05), 0), 0.0)
    if bsdf.inputs["Roughness"].links:
        t.links.new(bsdf.inputs["Roughness"].links[0].from_socket, dull.inputs[1])
    link(t, dull, 0, bsdf, "Roughness")


def stone(t, bsdf, layers, doc, data):
    """The library's stone over what was taken of a rock, where one stands near enough to tell: a share of its colour, and a finer relief."""
    N = t.nodes.new
    colour, normal = (bsdf.inputs[k].links[0].from_socket if bsdf.inputs[k].links else None for k in ("Base Color", "Normal"))
    if colour is None or normal is None:
        return
    face, far, uv = N("ShaderNodeNewGeometry"), N("ShaderNodeCameraData"), N("ShaderNodeUVMap")
    uv.uv_map = "UVMap.001"
    for q in layers:
        near = N("ShaderNodeMapRange")
        near.inputs["From Min"].default_value, near.inputs["From Max"].default_value = q["metres"] * 25, q["metres"] * 8
        t.links.new(far.outputs["View Distance"], near.inputs["Value"])
        size = N("ShaderNodeVectorMath")
        size.operation = "SCALE"
        size.inputs["Scale"].default_value = 1 / q["metres"]
        t.links.new(uv.outputs[0], size.inputs[0])
        pics = []
        for k in ("share", "relief"):
            pic = N("ShaderNodeTexImage")
            pic.image = inside(doc, data, q[k], f"stone-{k}-{q['metres']}.jpg")
            pic.image.colorspace_settings.name = "sRGB" if k == "share" else "Non-Color"
            t.links.new(size.outputs[0], pic.inputs[0])
            pics.append(pic)
        # colour x (1 + near (most x share - 1))
        full, some, by = (N("ShaderNodeVectorMath") for _ in range(3))
        full.operation, some.operation, by.operation = "SCALE", "MULTIPLY_ADD", "MULTIPLY"
        full.inputs["Scale"].default_value = q["most"]
        t.links.new(pics[0].outputs[0], full.inputs[0])
        less = sums(t, "SUBTRACT", 1.0, (near, 0))
        t.links.new(full.outputs[0], some.inputs[0])
        t.links.new(near.outputs[0], some.inputs[1])
        link(t, less, 0, some, 2)
        t.links.new(colour, by.inputs[0])
        t.links.new(some.outputs[0], by.inputs[1])
        colour = by.outputs[0]
        # and the way it faces, plus how far the finer relief leans off the face
        lean, off, much, both = N("ShaderNodeNormalMap"), N("ShaderNodeVectorMath"), N("ShaderNodeVectorMath"), N("ShaderNodeVectorMath")
        lean.uv_map = "UVMap.001"
        off.operation, much.operation, both.operation = "SUBTRACT", "SCALE", "ADD"
        t.links.new(pics[1].outputs[0], lean.inputs["Color"])
        t.links.new(lean.outputs[0], off.inputs[0])
        t.links.new(face.outputs["Normal"], off.inputs[1])
        t.links.new(off.outputs[0], much.inputs[0])
        t.links.new(near.outputs[0], much.inputs["Scale"])
        t.links.new(normal, both.inputs[0])
        t.links.new(much.outputs[0], both.inputs[1])
        whole = N("ShaderNodeVectorMath")
        whole.operation = "NORMALIZE"
        t.links.new(both.outputs[0], whole.inputs[0])
        normal = whole.outputs[0]
    t.links.new(colour, bsdf.inputs["Base Color"])
    t.links.new(normal, bsdf.inputs["Normal"])


def materials(light, veil, doc=None, data=None):
    let = thickness(light, False) if veil else None
    near = {m["name"]: m["extras"]["close"] for m in (doc or {}).get("materials", []) if "close" in m.get("extras", {})}
    for m in bpy.data.materials:
        t = m.node_tree
        if not t:
            continue
        out = next((n for n in t.nodes if n.type == "OUTPUT_MATERIAL"), None)
        bsdf = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not out or not out.inputs[0].links:
            continue
        end = out.inputs[0].links[0].from_socket
        if bsdf:
            if light and (bsdf.inputs["Emission Color"].links or max(bsdf.inputs["Emission Color"].default_value[:3]) > 0):
                bsdf.inputs["Emission Strength"].default_value /= light["exposure"][1]  # lamps are as bright in the picture as in the viewer
            leafy, shape = m.name.startswith(("Leaves", "Trees far off")), holes(t, bsdf)
            if leafy or m.name.startswith("Ground"):  # living and loose ground is matt; held low, a plain surface would wear the sky
                bsdf.inputs["Specular IOR Level"].default_value = 0.12
            if let:
                through_air(t, bsdf, let)
            if leafy:
                end = leaves(t, bsdf, 1.5 if "brush" in m.name else 1.8).outputs[0]
            if m.name.startswith("Water"):
                water(t, bsdf)
            if m.name in near:
                stone(t, bsdf, near[m.name], doc, data)
            if veil:
                a = t.nodes.new("ShaderNodeGroup")
                a.node_tree = veil
                t.links.new(end, a.inputs[0])
                end = a.outputs[0]
            if shape:  # last, for where nothing is there is no air to be seen on it either
                clear, cut = t.nodes.new("ShaderNodeBsdfTransparent"), t.nodes.new("ShaderNodeMixShader")
                t.links.new(shape, cut.inputs[0])
                link(t, clear, 0, cut, 1)
                t.links.new(end, cut.inputs[2])
                end = cut.outputs[0]
            t.links.new(end, out.inputs[0])
        elif light:  # a photo's own people: as bright as they are in the photo, whatever the light
            for n in t.nodes:
                if n.type == "EMISSION":
                    n.inputs["Strength"].default_value = 1 / light["exposure"][1]
                elif n.type == "BACKGROUND":
                    n.inputs["Strength"].default_value = 1 / light["exposure"][1]


# ------------------------------------------------------------------------------------------------ cameras

def film(first, seconds: float):
    """A flight that starts from the photo's own frame, rises, and turns round what the photo looks at."""
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    seen = bpy.context.evaluated_depsgraph_get()
    c = first.data.copy()
    c.name = "Film"
    c.show_background_images = False
    o = bpy.data.objects.new("Film", c)
    scene.collection.objects.link(o)
    start, turn = first.matrix_world.translation.copy(), first.matrix_world.to_quaternion()
    ahead = turn @ Vector((0, 0, -1))
    level = Vector((ahead.x, ahead.y, 0)).normalized() if abs(ahead.z) < 0.98 else Vector((0, 1, 0))

    def hit(at, way, far=1e5):
        ok, where, *_ = scene.ray_cast(seen, at, way, distance=far)
        return where if ok else None
    # what it looks at: the middle of all that stands in the frame, neither at one's feet nor on the horizon nor open water
    wide, tall = math.tan(c.angle_x / 2), math.tan(c.angle_y / 2)
    stands = []
    for i in range(-10, 11):
        for j in range(-6, 7):
            way = turn @ Vector((i / 10.5 * wide + c.shift_x, j / 6.5 * tall + c.shift_y, -1)).normalized()
            ok, where, _, _, what, _ = scene.ray_cast(seen, start + way * 0.5, way, distance=900)
            if ok and (where - start).length > 40 and not what.name.startswith("Water"):
                stands.append(where)
    if len(stands) >= 12:
        half = len(stands) // 2
        level = Vector((*(sorted(p[k] for p in stands)[half] - start[k] for k in (0, 1)), 0))
        away = min(max(level.length, 60.0), 450.0)
        level.normalize()
    else:
        looked = hit(start + level * 0.5, (level + Vector((0, 0, -0.06))).normalized())
        away = min(max((looked - start).length if looked else 300.0, 60.0), 450.0)
    middle = start + level * away
    ground = hit(Vector((middle.x, middle.y, start.z + 3000)), Vector((0, 0, -1)))
    middle.z = ground.z + 2 if ground else start.z
    n, last = max(int(seconds * 24), 2), None
    scene.frame_start, scene.frame_end, scene.render.fps = 1, n, 24
    o.rotation_mode = "QUATERNION"
    ease = lambda t: t * t * (3 - 2 * t)  # noqa: E731

    def room(way):
        """How high the ground stands under a flight round that way: it goes where there is more air."""
        most = 0.0
        for k in range(1, 9):
            at = middle + Euler((0, 0, way * math.radians(10 * k))).to_matrix() @ Vector((start.x - middle.x, start.y - middle.y, 0))
            under = hit(Vector((at.x, at.y, start.z + 3000)), Vector((0, 0, -1)))
            most += max(under.z - start.z, -20) if under else 0
        return most
    side = 1 if room(1) <= room(-1) else -1
    for f in range(0, n + 1, 6):
        t = f / n
        rise, round_ = ease(min(t / 0.7, 1)), side * ease(t) * math.radians(80)
        arm = start - middle
        arm.z = 0
        arm = Euler((0, 0, round_)).to_matrix() @ arm
        at = middle + arm * (1 - 0.15 * rise)
        at.z = start.z + away * 0.30 * rise
        under = hit(Vector((at.x, at.y, at.z + 3000)), Vector((0, 0, -1)))
        if under and t > 0:
            at.z = max(at.z, under.z + min(12.0, 12.0 * t * 6))
        o.location = at
        q = turn.slerp((middle - at).to_track_quat("-Z", "Y"), ease(min(t / 0.45, 1)))
        if last:
            q.make_compatible(last)
        last = q.copy()
        o.rotation_quaternion = q
        o.keyframe_insert("location", frame=f + 1)
        o.keyframe_insert("rotation_quaternion", frame=f + 1)
    # a lens bent to one side for the photo comes straight as the flight begins
    if c.shift_x or c.shift_y:
        for f, k in ((1, 1.0), (n // 3 + 1, 0.0)):
            c.shift_x, c.shift_y = first.data.shift_x * k, first.data.shift_y * k
            c.keyframe_insert("shift_x", frame=f)
            c.keyframe_insert("shift_y", frame=f)
    scene.frame_set(1)
    return o


def settle(how):
    """How it is drawn, for the pictures asked for here and for whoever presses F12 later."""
    scene, r = bpy.context.scene, bpy.context.scene.render
    eevee = how.get("engine", "cycles").lower() == "eevee"
    if eevee:
        for name in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            try:
                r.engine = name
                break
            except TypeError:
                continue
        scene.eevee.taa_render_samples = int(how.get("samples", 64))
    else:
        r.engine = "CYCLES"
        scene.cycles.samples, scene.cycles.use_denoising = int(how.get("samples", 64)), True
        scene.cycles.max_bounces, scene.cycles.transparent_max_bounces = 6, 64  # a wood is many leaves deep
        r.use_persistent_data = True  # the place stands still, so a film need not load it for every frame
    if "size" in how:
        w = int(how["size"])
        r.resolution_y, r.resolution_x = round(r.resolution_y * w / r.resolution_x / 2) * 2, w // 2 * 2


def render(how, first, flight):
    scene, r = bpy.context.scene, bpy.context.scene.render
    if "still" in how:
        scene.camera = first
        r.image_settings.file_format = "PNG" if how["still"].lower().endswith(".png") else "JPEG"
        r.image_settings.quality = 93
        r.filepath = str(Path(how["still"]).resolve())
        bpy.ops.render.render(write_still=True)
    if "film" in how:
        scene.camera = flight
        try:
            if hasattr(r.image_settings, "media_type"):  # since Blender 5
                r.image_settings.media_type = "VIDEO"
            r.image_settings.file_format = "FFMPEG"
            r.ffmpeg.format, r.ffmpeg.codec, r.ffmpeg.constant_rate_factor = "MPEG4", "H264", "HIGH"
            r.filepath = str(Path(how["film"]).resolve())
        except TypeError:  # a Blender built without ffmpeg writes the frames one by one
            r.image_settings.file_format = "JPEG"
            r.filepath = str(Path(how["film"]).resolve().with_suffix("")) + "/####"
        bpy.ops.render.render(animation=True)


def main():
    path, how = given()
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
            scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = round(w * k / 2) * 2, round(h * k / 2) * 2, 100
    for o in scene.objects:
        if o.name.startswith("Photo card"):
            o.hide_render = True
            o.hide_set(True)
        if o.type == "EMPTY" and o.parent and o.parent.name.startswith("Names"):
            o.show_name = True
            o.empty_display_size = 40
    world = next((n["extras"] for n in doc["nodes"] if n.get("extras", {}).get("photocopy") == "world"), {})
    light = world.get("light")
    if light:
        image = inside(doc, data, light["sky"], "sky.hdr")
        sky_of_its_own(light, image)
        materials(light, air(light, image) if "air" in light else None, doc, data)
    else:
        plain_sky(world)
        materials(None, None)
    flight = film(first, float(how.get("seconds", 10))) if first else None
    scene.camera = first
    for window in bpy.context.window_manager.windows if bpy.context.window_manager else []:
        for area in window.screen.areas:
            if area.type == "VIEW_3D":
                v = area.spaces.active
                v.clip_start, v.clip_end = 0.1, 200000
                v.region_3d.view_perspective = "CAMERA"
                v.shading.type = "MATERIAL"
                v.shading.use_compositor = "ALWAYS"
                v.shading.use_scene_lights = v.shading.use_scene_world = True
    print(f"{path.name}: {len(cams)} camera(s) and one for a film; press numpad 0 to look through the photo's own")
    settle(how)
    if light:
        # a photo has already said how far its shutter was open; without one the eye finds its own way, by day
        alone = first and bpy.app.background and light["way"][1] > 0.05 and not any("photo" in n.get("extras", {}) for n in doc["nodes"])
        k = opened(first, light["exposure"]) if alone else 1
        develop([v * k for v in light["exposure"]])
    if "save" in how:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(how["save"]).resolve()), compress=True)
    render(how, first, flight)


main()
