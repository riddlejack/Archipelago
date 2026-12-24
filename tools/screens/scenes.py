"""The things shown on the boards, arranged and lit like product shots and path traced in Blender.

    pip install bpy numpy pillow
    python scenes.py OUT [name ...]          all of them, or those named
    QUICK=.4 python scenes.py OUT perfume    small and rough, to look at the arrangement
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kit import (CACHE, back, ball, block, camera, copy, cove, drawn, drops, fetch, grain, lamp, lathe, mesh, model, model_file, noise2, picture, sheet, shoot, sky, slab, stage, stuff, sun)

SCENES = {}
FONTS = "https://raw.githubusercontent.com/google/fonts/main/ofl/"


def scene(f):
    SCENES[f.__name__] = f
    return f


def font(path: str) -> str:
    return str(fetch(FONTS + path.replace("[", "%5B").replace("]", "%5D"), CACHE / "fonts" / path.split("/")[-1].replace("[", "_").replace("]", "")))


def word(text: str, face: str, size: float, mat, at, turn=(90, 0, 0), deep: float = .002):
    c = bpy.data.curves.new(text, "FONT")
    c.body, c.size, c.extrude, c.align_x, c.align_y = text, size, deep, "CENTER", "CENTER"
    c.font = bpy.data.fonts.load(font(face))
    o = bpy.data.objects.new(text, c)
    bpy.context.collection.objects.link(o)
    o.location, o.rotation_euler = at, [math.radians(a) for a in turn]
    c.materials.append(mat)
    return o


def lit(name: str, image, strength: float = 1):
    """A surface that shines with a picture."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    im, e, o = n.new("ShaderNodeTexImage"), n.new("ShaderNodeEmission"), n.new("ShaderNodeOutputMaterial")
    im.image = picture(image)
    e.inputs[1].default_value = strength
    l.new(im.outputs[0], e.inputs[0]); l.new(e.outputs[0], o.inputs[0])
    return m


def pool(w: int, h: int, inner, outer, at=(.5, .5), reach: float = .7) -> np.ndarray:
    """A pool of light on a backdrop: `inner` in its middle, going over to `outer`."""
    x, y = np.meshgrid(np.linspace(0, 1, w), np.linspace(0, 1, h))
    r = np.clip(np.hypot((x - at[0]) * w / h, y - at[1]) / reach, 0, 1)
    k = (np.cos(r * np.pi) * .5 + .5)[:, :, None]
    return np.array(inner) * k + np.array(outer) * (1 - k)


def wall(image, y: float, size, z: float = 0, strength: float = 1):
    w, h = size
    return mesh("wall", [(-w / 2, y, z), (w / 2, y, z), (w / 2, y, z + h), (-w / 2, y, z + h)], [(0, 1, 2, 3)], lit("wall", image, strength), uv=[(0, 0), (1, 0), (1, 1), (0, 1)])


# ------------------------------------------------------------------------------------------------ cosmetics and jewels

@scene
def perfume():
    stage((512, 1024), 180, exposure=.2)
    glass = stuff("glass", (.99, .99, .99), 0, glass=1, ior=1.5)
    juice = stuff("juice", (.95, .46, .12), 0, glass=1, ior=1.36 / 1.5)
    air = stuff("air", (1, 1, 1), 0, glass=1, ior=1 / 1.5)
    gold = grain(stuff("gold", (.95, .66, .30), .16, metal=1), 60, .04, .002, stretch=(1, 1, 30))
    slab("body", 1.0, 1.24, .42, .07, glass, .035, at=(0, 0, .62))
    slab("juice", .84, .84, .27, .05, juice, .03, at=(0, 0, .60))
    slab("air", .84, .10, .27, .04, air, .02, at=(0, 0, 1.075))
    lathe("collar", [(0, 1.24), (.15, 1.24), (.15, 1.33), (.13, 1.35), (0, 1.35)], gold, round_=.01)
    block("cap", (.40, .40, .46), gold, .02, (0, 0, 1.59))
    lathe("tube", [(.011, .22), (.011, 1.24)], stuff("tube", (.9, .9, .9), .1, glass=.9, ior=1.1)).rotation_euler = (0, math.radians(3), 0)
    word("SOLENNE", "jost/Jost[wght].ttf", .105, gold, (0, -.215, .66), deep=.0015)
    word("eau de parfum", "jost/Jost[wght].ttf", .042, gold, (0, -.215, .57), deep=.0008)
    floor = grain(stuff("floor", (.012, .006, .004), .03, coat=1), 3.2, .12, .01, 3)
    f = block("floor", (30, 30, .1), floor, at=(0, 0, -.05))
    drops(f, 260, (.004, .03), 3, .35, lambda q: abs(q[0]) < 1.4 and -1.3 < q[1] < .9 and not (abs(q[0]) < .53 and abs(q[1]) < .24))
    wall(pool(256, 512, (.34, .05, .018), (.008, .002, .003), (.5, .64), .36), 3.2, (6, 8), -1.6, 1)
    card = wall(pool(128, 160, (1.5, .82, .30), (.55, .16, .03), (.42, .45), .95), .45, (1.05, 1.22), .03, 1)
    card.visible_camera = card.visible_shadow = card.visible_glossy = False  # only what looks through the bottle sees it
    lamp((-2.4, -.6, 1.6), (0, 0, .7), (.3, 3), 26, (1, .93, .85))
    lamp((2.4, -.2, 1.4), (0, 0, .7), (.2, 3), 18, (1, .85, .7))
    lamp((-1.5, -6.2, 2.3), (0, 0, 1.4), (1.8, 2.4), 150, (1, .88, .72))
    lamp((0, -1, 4), (0, 0, 1), (1.4, .5), 14)
    camera((.95, -6.6, 1.25), (0, 0, 1.13), 76, 8, (0, -.2, .9))


@scene
def lipstick():
    stage((768, 768), 110, exposure=.1)
    pink = stuff("paper", (.80, .075, .15), .7)
    cove(pink, deep=3.2, bend=1.4)
    gold = stuff("gold", (.96, .70, .38), .14, metal=1)
    ink = stuff("black", (.012, .010, .012), .12, coat=1)
    reds = [(.52, .006, .02), (.70, .05, .06), (.36, .01, .04)]
    for i, (x, y, h, col) in enumerate([(-.62, .25, .95, reds[2]), (0, -.15, 1.22, reds[0]), (.64, .30, .72, reds[1])]):
        lathe("base", [(0, 0), (.20, 0), (.20, .62), (.185, .64), (0, .64)], ink, round_=.02).location = (x, y, 0)
        lathe("ring", [(.201, .50), (.206, .505), (.206, .56), (.201, .565)], gold).location = (x, y, 0)
        lathe("tube", [(0, .6), (.165, .6), (.165, .64 + h * .42), (.155, .65 + h * .42), (.15, .60 + h * .42)], gold, round_=.012).location = (x, y, 0)
        wax = grain(stuff("wax", col, .22, coat=.5, coat_rough=.12, sub=.15, sub_scale=.02), 9, .10, .02, 2)
        n, top = 96, .62 + h * .62
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        rows = []
        cut = lambda px, r: top + .20 - (px / .145 + 1) * .22 - .035 * (r / .145) ** 6  # the slanted face, soft at its rim
        for r, z in [(.145, .6), (.145, None)]:
            rows.append(np.column_stack([r * np.cos(a), r * np.sin(a), np.full(n, z) if z is not None else cut(r * np.cos(a), r)]))
        for r in (.143, .138, .13, .11, .08, .04, .002):
            rows.append(np.column_stack([r * np.cos(a), r * np.sin(a), cut(r * np.cos(a), r) + (0 if r > .144 else .004)]))
        v = np.concatenate(rows)
        o = mesh("wax", v, [(k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j) for k in range(len(rows) - 1) for j in range(n)], wax)
        o.location, o.rotation_euler = (x, y, 0), (0, 0, math.radians([200, 215, 170][i]))
    cap = lathe("cap", [(0, 0), (.215, 0), (.215, .82), (0, .82)], ink, round_=.02)
    cap.location, cap.rotation_euler = (.12, -.95, .215), (math.radians(90), 0, math.radians(62))
    sun((1.4, 1.5, -1.9), 5.2, (1, .95, .9), 1.2)
    lamp((-3, -2.5, 3), (0, 0, .7), (1, 3), 90)
    lamp((3, -2, 1.5), (0, 0, .7), (.4, 2.5), 60, (1, .8, .85))
    back((.9, .35, .42), .28)
    camera((.35, -7.2, 2.3), (.02, 0, .93), 104, 8, (0, -.3, .9))


@scene
def jewel():
    stage((512, 1024), 210, exposure=.4, look="AgX - Punchy")
    gold = stuff("gold", (1, .74, .42), .06, metal=1)
    gem = stuff("diamond", (1, 1, 1), 0, glass=1, ior=2.42)

    def stone(r):
        """A brilliant: table, crown, girdle, pavilion."""
        ring = lambda n, rad, z, turn=0: [(rad * math.cos(2 * math.pi * (i + turn) / n), rad * math.sin(2 * math.pi * (i + turn) / n), z) for i in range(n)]
        v = ring(8, .53, .162) + ring(8, .80, .092, .5) + ring(16, 1, .015, 0) + ring(16, 1, -.015, 0) + ring(8, .22, -.68, .5) + [(0, 0, -.86)]
        import itertools
        import bmesh
        bm = bmesh.new()
        for p in v:
            bm.verts.new([c * r for c in p])
        bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.dissolve_limit(bm, angle_limit=.01, verts=bm.verts, edges=bm.edges)
        me = bpy.data.meshes.new("gem")
        bm.to_mesh(me)
        me.materials.append(gem)
        o = bpy.data.objects.new("gem", me)
        bpy.context.collection.objects.link(o)
        return o
    root = bpy.data.objects.new("ring", None)
    bpy.context.collection.objects.link(root)
    a = np.linspace(0, 2 * np.pi, 160, endpoint=False)
    w = .068 + .02 * np.cos(a - np.pi / 2)
    c = np.linspace(0, 2 * np.pi, 24, endpoint=False)
    v = [((1 + k * .8 * math.cos(q)) * math.cos(p), 1.5 * k * math.sin(q), (1 + k * .8 * math.cos(q)) * math.sin(p)) for p, k in zip(a, w) for q in c]
    o = mesh("band", v, [(i * 24 + j, i * 24 + (j + 1) % 24, (i + 1) % 160 * 24 + (j + 1) % 24, (i + 1) % 160 * 24 + j) for i in range(160) for j in range(24)], gold)
    o.parent = root
    big = stone(.46)
    big.location, big.parent = (0, 0, 1.40), root
    for q in range(6):
        t = math.radians(60 * q + 30)
        p = [Vector((.10 * math.cos(t), .10 * math.sin(t), 1.02)), Vector((.37 * math.cos(t), .37 * math.sin(t), 1.24)), Vector((.47 * math.cos(t), .47 * math.sin(t), 1.40)), Vector((.42 * math.cos(t), .42 * math.sin(t), 1.46))]
        cu = bpy.data.curves.new("claw", "CURVE")
        cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = "3D", .026, 6, True
        s = cu.splines.new("BEZIER")
        s.bezier_points.add(3)
        for b, x in zip(s.bezier_points, p):
            b.co, b.handle_left_type, b.handle_right_type = x, "AUTO", "AUTO"
        cu.materials.append(gold)
        k = bpy.data.objects.new("claw", cu)
        bpy.context.collection.objects.link(k)
        k.parent = root
    for i in range(-7, 8):
        if i:
            t = math.pi / 2 + i * .105 + math.copysign(.22, i)
            s = stone(.058)
            s.location, s.rotation_euler, s.parent = (1.057 * math.cos(t), 0, 1.057 * math.sin(t)), (0, math.pi / 2 - t, 0), root
    root.location, root.rotation_euler = (0, 0, 1.03), (math.radians(8), math.radians(6), math.radians(34))
    sky("studio_small_09", 40, .55)
    floor = grain(stuff("floor", (.004, .005, .012), .05, coat=1), 2.2, .10, .02, 2)
    block("floor", (30, 30, .1), floor, at=(0, 0, -.05))
    wall(pool(256, 512, (.05, .10, .34), (.001, .002, .008), (.5, .5), .6), 5, (9, 12), -3, 1)
    rng = np.random.default_rng(5)
    for i in range(16):
        q = Vector((rng.uniform(-4, 4), rng.uniform(-4.5, 1.5), rng.uniform(2, 6)))
        lamp(q, (0, 0, 2.2), (.18, .18), 26, [(1, 1, 1), (.75, .85, 1), (1, .88, .7)][i % 3])
    lamp((-3, -1, 2), (0, 0, 1), (.5, 4), 60, (.8, .88, 1))
    lamp((3, 0, 3), (0, 0, 1), (.4, 3), 60, (1, .9, .75))
    camera((0, -6.4, 5.6), (.14, 0, 1.70), 78, 5.6, (.05, -.2, 2.42))


# ------------------------------------------------------------------------------------------------ to eat and drink

def can_label(top, low, ink) -> np.ndarray:
    W, H = 2048, 1536
    y = np.linspace(0, 1, H)[:, None, None]
    im = Image.fromarray((np.clip(np.array(top) * (1 - y) + np.array(low) * y, 0, 1) ** (1 / 2.2) * 255 * np.ones((H, W, 1))).astype("uint8"))
    d = ImageDraw.Draw(im, "RGBA")
    for k in range(2):  # the same face twice round
        cx = W * (.25 + k * .5)
        for r, al in ((430, 26), (330, 34), (230, 46)):
            d.ellipse((cx - r, H * .5 - r, cx + r, H * .5 + r), fill=(255, 255, 255, al))
        t = Image.new("L", (1200, 420), 0)
        f = ImageFont.truetype(font("anton/Anton-Regular.ttf"), 400)
        ImageDraw.Draw(t).text((600, 210), "YUZA", font=f, fill=255, anchor="mm")
        t = t.rotate(90, expand=True)
        im.paste(Image.new("RGB", t.size, ink), (int(cx - 210), int(H * .5 - 600)), t)
        d = ImageDraw.Draw(im, "RGBA")
        s = ImageFont.truetype(font("jost/Jost[wght].ttf"), 44)
        d.text((cx, H * .945), "sparkling citrus  ·  330 ml", font=s, fill=(255, 255, 255, 235), anchor="mm")
    return (np.asarray(im) / 255.) ** 2.2


def can(top, low, ink):
    body = stuff("body", (1, 1, 1), .22, metal=.3, coat=.6, coat_rough=.06)
    drawn(body, can_label(top, low, ink))
    tin = grain(stuff("tin", (.86, .87, .88), .20, metal=1), 40, .03, .002)
    o = lathe("can", [(.285, .02), (.33, .10), (.33, 1.46), (.30, 1.56), (.275, 1.60)], body, 192, round_=.03)
    lathe("rim", [(.27, 0), (.285, .02), (.28, .05)], tin)
    lathe("lid", [(.275, 1.60), (.285, 1.615), (.285, 1.635), (.27, 1.64), (.262, 1.62), (.255, 1.57), (.24, 1.565), (0, 1.57)], tin, round_=.004)
    tab = slab("tab", .13, .24, .012, .06, tin, .004, at=(0, .02, 1.59))
    tab.rotation_euler = (math.radians(90), 0, 0)
    return o


def ice(at, s, seed):
    o = block("ice", (s, s, s * .86), stuff("ice", (.985, .995, 1), .04, glass=1, ior=1.31), s * .13, at, 5)
    m = o.modifiers.new("s", "SUBSURF")
    m.levels = m.render_levels = 3
    t = bpy.data.textures.new("i", "CLOUDS")
    t.noise_scale = s * .7
    d = o.modifiers.new("d", "DISPLACE")
    d.texture, d.strength, d.texture_coords = t, s * .16, "GLOBAL"
    r = np.random.default_rng(seed)
    o.rotation_euler = r.uniform(-.5, .5, 3) + np.array([0, 0, r.uniform(0, 3)])
    return o


@scene
def soda():
    stage((512, 1024), 130, exposure=.15)
    teal = stuff("paper", (.0, .30, .40), .55)
    cove(teal, deep=3, bend=1.6)
    o = can((1.0, .62, .02), (.98, .24, .01), (255, 250, 235))
    o.rotation_euler = (0, 0, math.radians(-14))
    drops(o, 1500, (.0035, .017), 4, .5, lambda q: q[1] < .16 and .08 < q[2] < 1.5)
    for i, (x, y, s) in enumerate([(-.52, -.12, .34), (.50, -.05, .36), (-.30, -.52, .26), (.33, -.50, .30), (.78, .35, .34), (-.85, .4, .36), (0, .62, .35)]):
        ice((x, y, s * .40), s, i)
    f = stuff("wet", (.0, .36, .40), .06, coat=1)
    g = block("wet", (6, 3.2, .004), f, at=(0, -.6, .002))
    drops(g, 260, (.006, .03), 9, .35, lambda q: np.hypot(q[0], q[1]) > .40 and abs(q[0]) < 1.3 and -1.4 < q[1] < 1)
    lamp((-2.2, -1.6, 2.4), (0, 0, .8), (.7, 3.2), 170)
    lamp((2.4, -.6, 1.6), (0, 0, .8), (.4, 3), 120)
    lamp((0, 1.6, 3.4), (0, 0, .7), (2.6, .8), 90)
    sun((.7, 1.6, -1.6), 1.6, soft=8)
    back((.35, .9, .95), .25)
    camera((.12, -7.4, 1.35), (0, 0, 1.06), 92, 9, (0, -.33, .9))


@scene
def iced():
    stage((512, 1024), 180, exposure=.2)
    glass = stuff("glass", (.99, .99, .99), 0, glass=1, ior=1.5)
    tea = stuff("tea", (.98, .36, .06), 0, glass=1, ior=1.33)
    H = 1.55
    g = lathe("glass", [(0, 0), (.36, 0), (.42, H), (.405, H + .008), (.39, H), (.337, .11), (0, .09)], glass, 160, round_=.012)
    lathe("tea", [(0, .092), (.334, .112), (.3795, H * .80), (.378, H * .80 + .004), (0, H * .80)], tea, 160)
    k = 0
    r = np.random.default_rng(8)
    for z in (.42, .68, .94, 1.18):
        for q in (0, 2.2, 4.3):
            ice((.17 * math.cos(q + z * 4), .17 * math.sin(q + z * 4), z + r.uniform(-.04, .04)), .235, 20 + k)
            k += 1
    drops(g, 1300, (.003, .013), 5, .5, lambda q: q[1] < .2 and .06 < q[2] < H * .84 and np.hypot(q[0], q[1]) > .355)
    lem = model("lemon", "4k", (.62, -.30, 0), .56, (90, 0, 40))
    copy(lem, (-.68, .25, 0), (90, 0, 150), .95)
    straw = lathe("straw", [(.032, .12), (.032, 2.15), (.027, 2.15), (.027, .12)], stuff("straw", (.85, .06, .03), .35), 32)
    straw.rotation_euler, straw.location = (math.radians(4), math.radians(9), 0), (-.12, .05, 0)
    f = grain(stuff("floor", (.02, .055, .03), .08, coat=1), 4, .08, .01)
    b = block("floor", (30, 30, .1), f, at=(0, 0, -.05))
    drops(b, 220, (.005, .028), 7, .35, lambda q: np.hypot(q[0], q[1]) > .42 and abs(q[0]) < 1.2 and -1.3 < q[1] < .8)
    wall(pool(256, 512, (1.0, .62, .17), (.004, .045, .028), (.5, .63), .36), 3.4, (6, 8), -1.7, 1)
    lamp((-2.3, -.8, 1.7), (0, 0, .8), (.35, 3.2), 85)
    lamp((2.3, -.6, 1.6), (0, 0, .8), (.35, 3.2), 70)
    lamp((0, -1.5, 4), (0, 0, .5), (1.2, .6), 40)
    lamp((1.2, -5, 2.6), (0, 0, .5), (2, 1), 60)
    camera((.3, -7.2, 1.55), (0, 0, 1.10), 84, 7, (0, -.4, .9))


@scene
def citrus():
    """Lemons and limes in the air, wet."""
    stage((1152, 576), 110)
    cove(stuff("paper", (1, .56, .0), .8), deep=2.2, bend=.8, z=-2.6, high=9)
    water = stuff("water", (1, 1, 1), 0, glass=1, ior=1.33)
    kinds = []
    for name, size in (("lemon", 1.35), ("food_lime_01", 1.12)):
        root = model(name, "4k", size=size, floor=False)
        bpy.context.view_layer.update()
        skin = max((o for o in root.children_recursive if o.type == "MESH"), key=lambda o: len(o.data.vertices))
        before = set(bpy.data.objects)
        drops(skin, 150, (.008, .034), 3, .55, mat=water)
        for o in set(bpy.data.objects) - before:
            o.parent, o.visible_shadow = root, False  # glass casts too dark a shadow here: it looked like mould
            o.matrix_parent_inverse = root.matrix_world.inverted()
        root.location = (0, 50, 0)
        kinds.append(root)
    r = np.random.default_rng(12)
    for k, x, y, z, s, turn in [(0, -2.75, .2, .80, 1.0, (20, 60, 30)), (1, -2.35, -.5, -1.0, 1.05, (70, 10, 100)), (0, -.95, .1, -.95, .95, (100, 30, 200)), (1, -1.0, .5, 1.15, .95, (10, 120, 0)), (0, .75, .5, 1.05, 1.0, (60, 80, 140)),
                             (1, .75, -.2, -1.05, 1.0, (30, 40, 250)), (0, 2.45, -.4, -.85, 1.1, (80, 70, 20)), (1, 2.6, .3, .95, 1.0, (120, 20, 60)), (0, 4.1, .8, .5, .9, (40, 20, 80)), (1, -4.15, .8, -.2, .95, (40, 80, 80))]:
        copy(kinds[k], (x, y, z), turn, s)
    for _ in range(130):
        s = .010 * (6 ** (r.random() ** 2.4))
        ball("drop", s, water, (r.uniform(-3.6, 3.6), r.uniform(-1.8, 1), r.uniform(-1.8, 1.8)), r.uniform(.85, 1.2, 3), 20)
    sun((.9, 1.7, -1.1), 3.0, (1, .97, .9), 1)
    lamp((-3, -3, 3), (0, 0, 0), (2, 2), 130)
    lamp((3.5, -2, 1), (0, 0, 0), (.6, 3), 80)
    back((1, .85, .6), .45)
    camera((0, -9, 0), (0, 0, 0), 50, 6, (0, -.5, 0))


@scene
def tower():
    """Fruit on fruit, for a market."""
    stage((512, 1024), 110)
    cove(stuff("paper", (.50, .018, .035), .75), deep=2.6, bend=1.2)
    z = 0
    r = np.random.default_rng(3)
    for name, size, sink, turn in [("food_pomegranate_01", 1.06, .05, (0, 0, 40)), ("food_apple_01", .92, .07, (0, 4, 100)), ("food_kiwi_01", .74, .05, (0, 90, 25)), ("lemon", .70, .05, (90, 0, 70)), ("food_lime_01", .55, .04, (0, 0, 0)), ("food_lychee_01", .42, .0, (0, 0, 0))]:
        o = model(name, "4k", (0, 0, 0), size, turn, floor=False)
        bpy.context.view_layer.update()
        q = [k.matrix_world @ Vector(c) for k in o.children_recursive if k.type == "MESH" for c in k.bound_box]
        lo, hi = min(p.z for p in q), max(p.z for p in q)
        o.location = (r.uniform(-.03, .03), 0, z - lo)
        z += hi - lo - sink
    sun((1.5, 1.4, -1.3), 3.0, (1, .95, .88), 1.2)
    lamp((-2.6, -2.4, 2.6), (0, 0, 1.5), (1.2, 3), 120)
    lamp((2.6, .4, 2.2), (0, 0, 1.5), (.4, 3), 90, (1, .75, .65))
    back((.9, .4, .38), .35)
    camera((0, -9, 2.2), (0, 0, 2.10), 76, 8, (0, -.4, 1.6))


def mirror(n):
    """A coat that throws the sky back and lets little through."""
    g = n.nodes.new("ShaderNodeBsdfGlossy")
    g.inputs["Color"].default_value, g.inputs["Roughness"].default_value = (.95, .72, .60, 1), .015
    return g.outputs[0]


@scene
def shades():
    """Round sunglasses in low sun, the sky in them."""
    stage((512, 1024), 120)
    t, tones = np.linspace(0, 1, 512), np.array([(.03, .08, .42), (.20, .10, .46), (.80, .14, .22), (1.0, .36, .07), (1.0, .56, .16)])
    t = t * t * (3 - 2 * t)
    fall = np.stack([np.interp(t, np.linspace(0, 1, 5), tones[:, k]) for k in range(3)], -1)
    wall(np.repeat(fall[:, None], 8, 1), 5, (10, 9), -2.6, 1)
    o = model("round_spectacles", "4k", (0, 0, 1.45), 1.75, (12, -14, 24), floor=False)
    for m in {k.material for q in o.children_recursive if q.type == "MESH" for k in q.material_slots if "glass" in k.material.name.lower() or "lens" in k.material.name.lower()}:
        n = m.node_tree
        n.links.new(mirror(n), next(q for q in n.nodes if q.type == "OUTPUT_MATERIAL").inputs[0])
    sky("the_sky_is_on_fire", 232, 1.5, "4k")
    lamp((-3, -3, 3.4), (0, 0, 1.4), (.6, 3), 120, (1, .9, .8))
    lamp((3, 1.5, 3), (0, 0, 1.4), (.6, 3), 160, (1, .5, .3))
    camera((0, -8, 1.5), (.12, 0, 1.52), 68, 8, (0, -.5, 1.45))


@scene
def cake():
    stage((768, 768), 100, exposure=.1)
    cove(stuff("paper", (.80, .27, .30), .8), deep=3.4, bend=1.4)
    dish = stuff("china", (.88, .86, .82), .12, coat=1)
    lathe("stand", [(0, 0), (.62, 0), (.60, .04), (.16, .10), (.11, .25), (.12, .46), (.30, .53), (1.12, .56), (1.16, .60), (1.12, .60), (.3, .575), (0, .575)], dish, 160, round_=.015)
    model("strawberry_chocolate_cake", "4k", (0, 0, .575), 1.75, (0, 0, 20))
    sun((1.3, 1.6, -1.5), 3.6, (1, .93, .84), 1.5)
    lamp((-3, -2, 2.4), (0, 0, .9), (1.4, 2.4), 120)
    lamp((2.8, 1.6, 2), (0, 0, 1), (.6, 2.4), 110, (1, .85, .8))
    back((.95, .7, .68), .4)
    camera((.5, -8, 2.7), (0, 0, 1.06), 118, 6, (0, -.7, 1.0))


@scene
def coffee():
    stage((768, 768), 110, exposure=.15)
    linen = grain(stuff("linen", (.66, .58, .47), .9, sheen=.4), 90, .35, .01, 6)
    n = noise2(4, 14, .12, .7)
    sheet("cloth", lambda u, v: ((u - .5) * 24, (v - .5) * 24, .016 * n((u - .5) * 24, (v - .5) * 24)), 480, 480, linen).location = (0, 0, -.05)
    china = stuff("china", (.88, .87, .84), .10, coat=1)
    lathe("saucer", [(0, .02), (.38, .02), (.42, .05), (.86, .15), (.88, .165), (.85, .175), (.42, .085), (0, .07)], china, 160, round_=.012)
    lathe("cup", [(0, .08), (.27, .08), (.29, .10), (.29, .13), (.42, .26), (.53, .52), (.555, .72), (.545, .735), (.53, .72), (.505, .52), (.40, .29), (.25, .17), (0, .16)], china, 160, round_=.012)
    a = np.linspace(-1.35, 1.35, 40)
    cu = bpy.data.curves.new("ear", "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", .045, 8
    s = cu.splines.new("POLY")
    s.points.add(39)
    for p, t in zip(s.points, a):
        p.co = (.47 + .27 * math.cos(t), 0, .46 + .19 * math.sin(t), 1)
    cu.materials.append(china)
    ear = bpy.data.objects.new("ear", cu)
    bpy.context.collection.objects.link(ear)
    ear.rotation_euler = (0, 0, math.radians(-38))
    # milk drawn into coffee: a leaf of pale strokes in brown foam
    N = 700
    x, y = np.meshgrid(np.linspace(-1, 1, N), np.linspace(-1, 1, N))
    wob = noise2(2, 18, .5, 3)(x, y) * .03
    X, Y = x + wob, y + wob * .8
    veins = np.sin((np.abs(X) * 11 + Y * 24)) * .5 + .5
    leaf = 1 - np.clip((np.hypot(X * 1.35, Y * 1.02) - .60) / .05, 0, 1)
    milk = np.clip((veins - .46) * 4, 0, 1) * leaf * (np.abs(X) > .02)
    foam = np.clip(noise2(9, 30, 4, 20)(x, y) * .10 + .5, 0, 1)
    col = np.array([.30, .115, .03]) * (.75 + .5 * foam[:, :, None]) * (1 - milk[:, :, None]) + np.array([.86, .70, .48]) * milk[:, :, None]
    rim = np.clip((np.hypot(x, y) - .86) / .1, 0, 1)[:, :, None]
    col = col * (1 - rim * .55)
    top = stuff("coffee", (1, 1, 1), .16, coat=.4, sub=.1)
    im = Image.fromarray((np.clip(col, 0, 1) ** (1 / 2.2) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.6))
    drawn(top, (np.asarray(im) / 255.) ** 2.2)
    t = np.linspace(0, 2 * np.pi, 97)[:-1]
    mesh("coffee", [(.533 * math.cos(q), .533 * math.sin(q), .635) for q in t], [tuple(range(96))], top, uv=[(.5 + .5 * math.cos(q), .5 + .5 * math.sin(q)) for q in t]).rotation_euler = (0, 0, math.radians(25))
    lathe("plate", [(0, .02), (.72, .02), (.80, .05), (1.12, .13), (1.14, .145), (1.10, .15), (.78, .075), (0, .06)], china, 160, round_=.012).location = (-1.55, 1.0, 0)
    model("croissant", "4k", (-1.5, .95, .06), 1.45, (0, 0, 35))
    pane = stuff("bar", (.02, .02, .02), 1)
    for i in range(7):  # the light falls through a window
        block("bar", (.16, 16, .05), pane, at=(-7.6 + i * 1.35, 1, 6))
    block("bar", (12, .22, .05), pane, at=(-4, -.4, 6))
    block("bar", (12, .22, .05), pane, at=(-4, 3.2, 6))
    sun((1.0, .42, -1.35), 5.2, (1, .84, .62), .9)
    back((.62, .74, 1), .42)
    camera((.45, -4.9, 4.1), (-.42, .62, .30), 70, 4, (0, -.3, .62))


@scene
def macarons():
    stage((1280, 320), 100, exposure=.1)
    cove(stuff("paper", (.80, .86, .93), .7), deep=2.4, bend=1)
    cols = [(.86, .16, .26), (.94, .52, .06), (.36, .58, .20), (.20, .09, .05), (.93, .60, .64), (.42, .30, .72), (.93, .80, .42), (.10, .52, .60)]
    r = np.random.default_rng(3)

    def one(x, y, z, c, tilt=(0, 0, 0), seed=0):
        shell = grain(stuff("shell", c, .46, sub=.12, sub_scale=.03), 26, .10, .006, 5)
        foot = grain(stuff("foot", [min(1, k * 1.15 + .02) for k in c], .85), 20, 1, .05, 6)
        cream = grain(stuff("cream", [min(1, k * .5 + .45) for k in c], .5, sub=.3, sub_scale=.03), 14, .15, .01)
        e = bpy.data.objects.new("m", None)
        bpy.context.collection.objects.link(e)
        for s in (1, -1):
            a = np.linspace(0, np.pi / 2, 20)
            o = lathe("shell", [(.40 * math.sin(q) ** .72 + 1e-5, s * (.125 + .115 * math.cos(q) ** .8)) for q in a], shell, 96)
            o.parent = e
            n = 220
            t = np.linspace(0, 2 * np.pi, n, endpoint=False)
            rows = []
            for i, h in enumerate(np.linspace(0, 1, 9)):
                rr = .398 + .016 * math.sin(h * math.pi) + .012 * noise2(seed + i // 2, 12, 4, 16)(np.cos(t) * .5, np.sin(t) * .5) * math.sin(h * math.pi)
                rows.append(np.column_stack([rr * np.cos(t), rr * np.sin(t), np.full(n, s * (.128 - .062 * h))]))
            p = mesh("foot", np.concatenate(rows), [(k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j) for k in range(8) for j in range(n)], foot)
            p.parent = e
        q = lathe("cream", [(0, -.07), (.36, -.07), (.385, -.03), (.385, .03), (.36, .07), (0, .07)], cream, 96, round_=.03)
        q.parent = e
        e.location, e.rotation_euler = (x, y, z), [math.radians(k) for k in tilt]
    k = 0
    for i in range(9):
        x = -3.9 + i * .98
        for j in range([2, 3, 1, 3, 2, 3, 1, 2, 3][i]):
            one(x + r.uniform(-.03, .03), r.uniform(-.05, .05), .235 + j * .475, cols[(i * 3 + j * 2) % 8], (r.uniform(-2, 2), r.uniform(-2, 2), r.uniform(0, 360)), k)
            k += 1
    one(-1.94, -.75, .39, cols[4], (72, 0, 20), 91)
    one(1.98, -.75, .39, cols[1], (70, 0, -25), 92)
    sun((1.4, 1.5, -1.8), 3.8, (1, .95, .87), 1.3)
    lamp((-4, -3, 3), (0, 0, .5), (2, 2), 200)
    back((.8, .88, 1), .5)
    camera((0, -11, 1.7), (0, 0, .72), 50, 5.6, (0, -.4, .6))


# ------------------------------------------------------------------------------------------------ things that play

def aurora(w: int, h: int, seed: int, tones) -> np.ndarray:
    """The picture on a telephone: folds of coloured light."""
    x, y = np.meshgrid(np.linspace(0, w / h, w), np.linspace(0, 1, h))
    a, b, c = (noise2(seed + i, 10, .5, 1.5) for i in range(3))
    u, v = x + .35 * a(x, y), y + .35 * b(x, y)
    f = np.sin(9 * (u + .7 * v) + 2.4 * c(u, v))
    d = np.gradient(f, axis=1) * h * .10
    t = np.array(tones, float)
    k = (np.clip(f * .5 + .5, 0, .999) * (len(t) - 1))
    i = k.astype(int)
    out = t[i] * (1 - (k - i)[:, :, None]) + t[i + 1] * (k - i)[:, :, None]
    return np.clip(out * (.55 + .8 * np.clip(d + .4, 0, 1.4))[:, :, None], 0, 1.4)


@scene
def phone():
    stage((1152, 576), 110, exposure=.1)
    wall(pool(512, 256, (.30, .10, .95), (.012, .004, .07), (.62, .5), .85), 4.5, (16, 9), -4.5, .85)
    frame = stuff("frame", (.62, .60, .66), .18, metal=1)
    rear = grain(stuff("rear", (.34, .28, .62), .26, metal=.35, coat=1, coat_rough=.10), 300, .03, .001)
    black = stuff("bezel", (.002, .002, .003), .03, coat=1)
    lens = stuff("lens", (.01, .012, .03), .02, coat=1, film=420)

    def one(at, turn, seed, tones):
        e = bpy.data.objects.new("phone", None)
        bpy.context.collection.objects.link(e)
        w, h, d = .76, 1.62, .085
        parts = [slab("frame", w, h, d, .12, frame, .012, 20), slab("bezel", w - .022, h - .022, .012, .112, black, .004, 20, (0, -d / 2 - .001, 0)), slab("rear", w - .02, h - .02, .012, .112, rear, .004, 20, (0, d / 2 + .001, 0))]
        shown = slab("shown", w - .055, h - .055, .002, .098, None, 0, 20, (0, -d / 2 - .0075, 0))
        shown.data.materials.append(lit("picture", aurora(380, 800, seed, tones), 1.2))
        parts.append(shown)
        eye = lathe("eye", [(0, 0), (.021, 0), (.021, .002), (0, .002)], black, 32)
        eye.location, eye.rotation_euler = (0, -d / 2 - .009, h / 2 - .075), (math.radians(90), 0, 0)
        parts += [eye, slab("isle", .20, .46, .03, .10, rear, .012, 20, (0, d / 2 + .02, h / 2 - .34))]
        for z in (.115, -.115):
            c = lathe("ring", [(0, 0), (.075, 0), (.075, .03), (.062, .034), (.062, .026), (0, .026)], frame, 64)
            c.location, c.rotation_euler = (0, d / 2 + .034, h / 2 - .34 + z), (math.radians(-90), 0, 0)
            g = lathe("lens", [(.061, .0), (.055, .008), (0, .012)], lens, 64)
            g.location, g.rotation_euler = (0, d / 2 + .061, h / 2 - .34 + z), (math.radians(-90), 0, 0)
            parts += [c, g]
        for z, s in ((.32, .20), (.05, .11)):
            parts.append(block("key", (.012, .035, s), frame, .005, (w / 2 + .003, 0, z)))
        for p in parts:
            p.parent = e
        e.location, e.rotation_euler = at, [math.radians(a) for a in turn]
        return e
    warm, cool = [(.02, .01, .16), (.16, .02, .55), (.80, .03, .42), (1.0, .22, .06), (1.0, .50, .10)], [(.01, .02, .12), (.02, .12, .7), (.05, .7, .95), (.8, .95, 1)]
    one((.62, -.2, 0), (6, -14, -24), 3, warm)
    one((1.62, .75, .10), (-4, -12, 158), 5, cool)
    lamp((-3, -2, 3.2), (1.4, 0, 0), (1, 4), 190, (.9, .9, 1))
    lamp((4.6, -1.5, .5), (1.4, 0, 0), (.3, 4), 130, (1, .75, .9))
    lamp((1.4, 1.6, 4), (1.4, 0, 0), (3, .5), 150)
    lamp((1.4, 2.6, -3), (1.4, 0, 0), (3, 1), 90, (.5, .4, 1))
    camera((0, -8, 0), (0, 0, 0), 72, 9, (.6, -.2, 0))


@scene
def headphones():
    stage((768, 768), 110, exposure=.1)
    cove(stuff("paper", (.50, .012, .006), .75), deep=3.4, bend=1.6, z=-1.5)
    skin = grain(stuff("skin", (.74, .05, .02), .42, coat=.15, coat_rough=.4), 160, .25, .004, 4, kind="voronoi")
    matte = grain(stuff("matte", (.70, .045, .018), .36, coat=.35, coat_rough=.25), 400, .06, .001)
    gloss = stuff("gloss", (.72, .05, .02), .08, coat=1)
    root = bpy.data.objects.new("root", None)
    bpy.context.collection.objects.link(root)

    def tube(path, across, thick, mat, n=40):
        """A band along a path in the x-z plane: `across` it is wide in y, `thick` it is in the plane."""
        p = np.array(path)
        t = np.gradient(p, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True)
        o = np.stack([t[:, 1], -t[:, 0]], -1)
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        sq = lambda c: np.sign(c) * np.abs(c) ** .55
        w, k = np.broadcast_to(across, len(p)), np.broadcast_to(thick, len(p))
        v = [(q[0] + e[0] * kk * sq(math.cos(b)), ww * sq(math.sin(b)), q[1] + e[1] * kk * sq(math.cos(b))) for q, e, ww, kk in zip(p, o, w, k) for b in a]
        m = len(p)
        f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(m - 1) for j in range(n)] + [tuple(range(n))[::-1], tuple(range((m - 1) * n, m * n))]
        r = mesh("tube", v, f, mat)
        r.parent = root
        return r
    arc = lambda r0, r1, lo, hi, m, z=.12: [(r0 * math.sin(q), z + r1 * math.cos(q)) for q in np.linspace(math.radians(lo), math.radians(hi), m)]
    tube(arc(1.0, 1.12, -78, 78, 90), .15 + .05 * np.cos(np.linspace(-1.4, 1.4, 90)), .028, matte)
    pad = tube(arc(.955, 1.07, -52, 52, 90), .15 + .06 * np.cos(np.linspace(-1.5, 1.5, 90)), .055 * np.clip(np.cos(np.linspace(-1.5, 1.5, 90)) * 4, .3, 1), skin)
    for s in (-1, 1):
        tube([(s * (.98 + .02 * math.sin(q * 3)), .34 - .62 * q) for q in np.linspace(0, 1, 30)], .055, .018, gloss)
        cup = bpy.data.objects.new("cup", None)
        bpy.context.collection.objects.link(cup)
        cup.parent, cup.location, cup.rotation_euler = root, (s * .90, 0, -.34), (0, math.radians(90 * s + 7 * s), 0)
        for name, prof, m in [("shell", [(0, .21), (.22, .21), (.36, .19), (.43, .13), (.45, .05), (.44, 0), (0, 0)], matte), ("ring", [(.25, .212), (.265, .222), (.28, .212)], gloss), ("disc", [(0, .216), (.24, .216), (.245, .20)], gloss),
                              ("cushion", [(.40, -.01), (.47, -.05), (.48, -.12), (.44, -.19), (.36, -.20), (.28, -.17), (.27, -.05), (.27, 0)], skin), ("mesh", [(0, -.06), (.28, -.06)], stuff("cloth", (.05, .006, .004), .95))]:
            o = lathe(name, prof, m, 128, round_=.05 if name in ("shell", "cushion") else .004)
            o.parent, o.scale = cup, (1.16, .92, 1)
        for q in np.linspace(0, 2 * np.pi, 60, endpoint=False):  # a seam's stitches
            b = ball("stitch", .008, skin, (.455 * 1.16 * math.cos(q), .455 * .92 * math.sin(q), -.045), (1, 1, 1), 10)
            b.parent = cup
    root.rotation_euler, root.location = (math.radians(-10), math.radians(-14), math.radians(-38)), (0, 0, .10)
    sun((1.2, 1.5, -1.5), 3.4, (1, .95, .9), 2)
    lamp((-3, -2, 2.6), (0, 0, 0), (1, 3), 170)
    lamp((3, -1.6, 1), (0, 0, 0), (.4, 3), 90, (1, .85, .8))
    lamp((0, 1.5, 3.4), (0, 0, 0), (3, .5), 90)
    back((1, .35, .28), .14)
    camera((.2, -8.2, .9), (0, 0, -.20), 92, 9, (0, -.5, 0))


@scene
def boombox():
    stage((768, 768), 100, exposure=.1)
    cove(stuff("paper", (.03, .30, .62), .75), deep=2.4, bend=1.2)
    block("plinth", (2.6, 1.3, .42), stuff("plinth", (.96, .56, .03), .6), .03, (0, 0, .21))
    model("boombox", "4k", (0, 0, .42), 1.95, (0, 0, -18))
    sun((1.5, 1.3, -1.6), 4.2, (1, .94, .86), 1)
    lamp((-3, -3, 3), (0, 0, 1), (1.6, 2), 140)
    lamp((3, -1, 2), (0, 0, 1), (.4, 2.5), 90)
    back((.4, .6, 1), .5)
    camera((-.2, -8, 1.75), (0, 0, .93), 92, 8, (0, -.4, 1))


# ------------------------------------------------------------------------------------------------ rooms, sport, roads

@scene
def lounge():
    stage((1152, 576), 110, exposure=.75, look="AgX - Punchy")
    wallm = grain(stuff("wall", (.62, .17, .07), .85), 5, .12, .02, 8)
    mesh("wall", [(-9, 1.5, 0), (9, 1.5, 0), (9, 1.5, 7), (-9, 1.5, 7)], [(0, 1, 2, 3)], wallm)
    mesh("floor", [(-9, -9, 0), (9, -9, 0), (9, 1.5, 0), (-9, 1.5, 0)], [(0, 1, 2, 3)], grain(stuff("floor", (.50, .15, .07), .5, coat=.2, coat_rough=.3), 5, .06, .01))
    model("mid_century_lounge_chair", "4k", (1.25, 0, 0), 1.25, (0, 0, -28))
    model("potted_plant_04", "2k", (2.75, .75, 0), 1.0, (0, 0, 60))
    model("side_table_01", "2k", (.15, .55, 0), .55, (0, 0, 10))
    dark = stuff("bar", (.02, .02, .02), 1)  # a window behind the camera, whose light falls on the wall
    x0, x1, z0, z1, y = -11.3, -6.9, 4.5, 8.4, -8.6
    for q in range(1, 4):
        block("bar", (.09, .05, z1 - z0), dark, at=(x0 + (x1 - x0) * q / 4, y, (z0 + z1) / 2))
    block("bar", (x1 - x0, .05, .09), dark, at=((x0 + x1) / 2, y, z0 + (z1 - z0) * .62))
    for lo, hi, zl, zh in ((x0 - 12, x0, 0, 14), (x1, x1 + 8, 3, 14), (x0, x1, z1, 14), (x0, x1, 0, z0)):
        block("mask", (hi - lo, .05, zh - zl), dark, at=((lo + hi) / 2, y, (zl + zh) / 2))
    sun((1.25, 1.2, -.62), 8, (1, .80, .55), .6)
    back((.75, .62, .60), .55)
    camera((.5, -7.4, 1.25), (.5, 0, .92), 60, 8, (1.2, -.3, .6))


@scene
def football():
    stage((1152, 576), 130, exposure=.25, look="AgX - Punchy")
    sky("stadium_01", 100, 1.0, "8k", seen=True, sat=1.15)
    model("football", "4k", (1.0, 0, .50), 1.05, (20, 35, 10), only="inflated", floor=False)
    r = np.random.default_rng(2)
    grass, soil = stuff("blade", (.10, .30, .03), .5, sub=.2), grain(stuff("soil", (.10, .055, .03), .95), 40, 1, .02)
    for i in range(420):
        d = r.random() ** 1.6
        a = r.normal(math.pi * 1.12, .55)
        p = Vector((1.0 + math.cos(a) * d * 1.6, r.normal(0, .35), .30 + math.sin(a) * d * .35 + r.random() * .55 * (1 - d) - .25 * d))
        if i % 3:
            l = r.uniform(.025, .085)
            o = mesh("blade", [(-.0035, 0, 0), (.0035, 0, 0), (.003, .004, l * .6), (0, .012, l), (-.003, .004, l * .6)], [(0, 1, 2, 3, 4)], grass)
        else:
            o = ball("clod", r.uniform(.003, .014), soil, n=8, scale=r.uniform(.6, 1.3, 3))
        o.location, o.rotation_euler = p, r.uniform(0, 6.3, 3)
    turf = grain(stuff("turf", (.05, .17, .02), .8), 30, 1, .05)
    n = 26000
    x, y, h = r.uniform(-3.4, 3.4, n), r.uniform(-2.2, 7, n), r.uniform(.05, .11, n)
    a, lean = r.uniform(0, 6.3, n), r.normal(0, .03, (n, 2))
    v = np.stack([np.stack([x - .005 * np.cos(a), y - .005 * np.sin(a), 0 * x], -1), np.stack([x + .005 * np.cos(a), y + .005 * np.sin(a), 0 * x], -1), np.stack([x + lean[:, 0], y + lean[:, 1], h], -1)], 1).reshape(-1, 3)
    mesh("turf", v, np.arange(3 * n).reshape(-1, 3), grass).location.z = -.55
    mesh("ground", [(-40, -4, -.55), (40, -4, -.55), (40, 9, -.55), (-40, 9, -.55)], [(0, 1, 2, 3)], turf)
    sun((-1.6, .8, -1.2), 4.0, (1, .92, .78), 1)
    lamp((3.5, 1.8, 1.6), (1, 0, .4), (1, 2), 60, (1, .9, .75))
    camera((0, -5.2, -.12), (0, 0, .30), 50, 2.2, (1.05, -.3, .5))


@scene
def veiled():
    stage((1152, 576), 110, exposure=.35, look="AgX - Punchy")
    floor = grain(stuff("floor", (.02, .02, .022), .12, coat=.6, coat_rough=.05), 1.5, .05, .02)
    block("floor", (60, 60, .1), floor, at=(0, 0, -.05))
    model("covered_car", "2k", (0, 0, 0), 4.3, (0, 0, -62))
    lamp((.4, .4, 4.4), (0, 0, .5), (5.2, .8), 900, (.92, .95, 1), spread=130)
    lamp((-5, 3, 1.8), (0, 0, .7), (.6, 3), 800, (1, .30, .10))
    lamp((5, 3, 1.8), (0, 0, .7), (.6, 3), 800, (.25, .45, 1))
    lamp((0, -7, 5), (0, 0, .6), (6, 1), 500, (.9, .92, 1))
    lamp((0, 7, 2), (0, 3, 0), (10, .1), 60, (1, 1, 1), seen=True)
    camera((0, -10.5, 1.15), (0, 0, .86), 66, 8)


@scene
def nightdrive():
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "library/make"))
    from vehicles_mats import MATS
    from vehicles_portrait import read
    stage((1280, 320), 140, exposure=.7, look="AgX - Punchy")
    kinds = dict(paint=dict(colour=(.10, .004, .006), rough=.28, metal=.5, coat=1), paint2=dict(colour=(.02, .02, .02), rough=.3, coat=1), gloss=dict(colour=(.004, .004, .005), rough=.08, coat=1), plastic=dict(colour=(.015, .015, .016), rough=.6), rubber=dict(colour=(.012, .012, .012), rough=.8),
                 chrome=dict(colour=(.8, .8, .82), rough=.06, metal=1), alloy=dict(colour=(.55, .56, .58), rough=.22, metal=1), gap=dict(colour=(.002, .002, .002), rough=.9), glass=dict(colour=(.01, .012, .014), rough=.01, coat=1), tinted=dict(colour=(.004, .005, .006), rough=.01, coat=1),
                 lens=dict(colour=(.5, .6, .7), rough=.02, coat=1), reflector=dict(colour=(.8, .8, .82), rough=.15, metal=1), beam=dict(colour=(.85, .93, 1), glow=60), tail_lit=dict(colour=(1, .012, .008), glow=16), amber=dict(colour=(.6, .2, .02), rough=.2), disc=dict(colour=(.3, .3, .3), rough=.3, metal=1))
    ms = [stuff(n, **kinds.get(n, dict(colour=(.02, .02, .02), rough=.7))) for n in MATS]
    root = bpy.data.objects.new("car", None)
    bpy.context.collection.objects.link(root)

    def add(p, n, k, t):
        me = bpy.data.meshes.new("x")
        me.from_pydata([(a, -c, b) for a, b, c in p.tolist()], [], t.tolist())
        for m in ms:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", k[t[:, 0]].astype(int)); me.polygons.foreach_set("use_smooth", np.ones(len(t), bool))
        me.attributes.new("custom_normal", "FLOAT_VECTOR", "CORNER").data.foreach_set("vector", np.nan_to_num(np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1))[t.reshape(-1)].astype(np.float32).ravel())
        o = bpy.data.objects.new("x", me)
        bpy.context.collection.objects.link(o)
        o.parent = root
    h, blocks = read("executive")
    _, wheel = read("w_five")
    for l, half, p, n, k, _, t in blocks:
        if l == 2:
            add(p, n, k, t)
            if half:
                add(p * [-1, 1, 1], n * [-1, 1, 1], k, t[:, ::-1])
    for z in h["axles"]:
        for l, _, p, n, k, _, t in wheel:
            if l == 2:
                s = h["wheelR"] / .33
                q = p * [h["wheelW"] / .215, s, s] + [h["wheelX"], h["wheelR"], z]
                add(q, n, k, t); add(q * [-1, 1, 1], n * [-1, 1, 1], k, t[:, ::-1])
    root.rotation_euler, root.location = (0, 0, math.radians(238)), (2.15, .4, 0)
    # wet tar: puddles where the noise is low, rough between
    tar = stuff("tar", (.012, .012, .014), .3)
    tr = tar.node_tree
    n, li, b = tr.nodes, tr.links, tr.nodes["Principled BSDF"]
    co, big, fine, ramp, bump = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMapRange"), n.new("ShaderNodeBump")
    big.inputs["Scale"].default_value, fine.inputs["Scale"].default_value, fine.inputs["Detail"].default_value = .45, 55, 6
    ramp.inputs["From Min"].default_value, ramp.inputs["From Max"].default_value, ramp.inputs["To Min"].default_value, ramp.inputs["To Max"].default_value = .42, .62, .02, .42
    mul = n.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
    li.new(co.outputs["Object"], big.inputs["Vector"]); li.new(co.outputs["Object"], fine.inputs["Vector"]); li.new(big.outputs[0], ramp.inputs[0]); li.new(ramp.outputs[0], b.inputs["Roughness"])
    li.new(fine.outputs[0], mul.inputs[0]); li.new(ramp.outputs[0], mul.inputs[1]); li.new(mul.outputs[0], bump.inputs["Height"]); bump.inputs["Distance"].default_value = .03; li.new(bump.outputs[0], b.inputs["Normal"])
    mesh("tar", [(-60, -20, 0), (60, -20, 0), (60, 120, 0), (-60, 120, 0)], [(0, 1, 2, 3)], tar)
    # the lights of the town, far out of focus
    r = np.random.default_rng(6)
    for i in range(260):
        col = [(1, .50, .14), (1, .75, .45), (.35, .65, 1), (1, .12, .10), (.2, .9, .8), (1, .2, .6)][int(r.choice(6, p=[.34, .26, .16, .1, .07, .07]))]
        d = r.uniform(22, 75)
        ball("light", .055 * d / 20, stuff("l", col, glow=float(r.uniform(5, 26))), (r.uniform(-.62, .62) * d, d, .5 + r.random() ** 2.2 * d * .034), n=10)
    lamp((1.8, .5, 5), (2.2, 0, .5), (7, 1.2), 520, (.75, .86, 1))
    lamp((-3, -5, 3.2), (2, 0, .7), (4, .6), 420, (.7, .82, 1))
    lamp((-4, 5, 2.4), (2, 0, .6), (.5, 3), 900, (1, .45, .15))
    lamp((8, 3, 2.4), (2.4, 0, .6), (.5, 3), 900, (.25, .5, 1))
    back((.004, .007, .018), 1)
    camera((-.3, -11, .85), (.1, 0, .85), 43, 1.2, (2, -1.2, .7))


# ------------------------------------------------------------------------------------------------ colour alone

@scene
def caramel():
    """Caramel, poured."""
    stage((512, 1024), 100)
    a, b, c = noise2(3, 8, .05, .16), noise2(11, 8, .05, .16), noise2(19, 10, .15, .5)
    cloth = grain(stuff("caramel", (.86, .46, .22), .30, metal=.55, sheen=.3, aniso=.6), 900, .04, .0006)

    def at(u, v):
        x, y = (u - .5) * 6, (v - .5) * 9
        p = x * .95 + .42 * y + 1.25 * a(x, y) + .5 * np.sin(y * .7)
        q = b(x, y)
        h = .34 * np.abs(np.sin(p * 1.55 + .8 * q)) ** 1.35 + .13 * np.sin(p * 4.3 + 2 * c(x * .5, y * .25)) * (.5 + .5 * np.sin(p * 1.55 + 1)) + .05 * np.sin(p * 9 + 3 * c(x, y * .4))
        return x, y, h
    sheet("caramel", at, 700, 1000, cloth)
    lamp((-4, 1.5, 2.2), (0, 0, 0), (1, 5), 260, (1, .96, .9))
    lamp((4, -1, 3), (0, 0, 0), (.6, 4), 90, (1, .8, .7))
    lamp((0, 5, 4), (0, 0, 0), (4, .8), 90)
    back((1, .8, .7), .10)
    camera((0, -1.6, 7.5), (0, 0, 0), 70, 8)


def folds(size, seed: int, tones, lamps, cam, swirl: float = .55, exposure: float = .1):
    """Thick shining colour, poured and folded over itself."""
    stage(size, 100, exposure=exposure)
    a, b, c = noise2(seed, 7, .05, .13), noise2(seed + 1, 7, .05, .13), noise2(seed + 2, 8, .06, .16)
    N, W, D = 1700, 9.5, 7.6  # fine enough that no fold shows its steps
    def warp(x, y):
        u, v = x + 2.2 * swirl * a(x, y), y + 2.2 * swirl * b(x, y)
        return u + 1.0 * swirl * b(u * .9 + 7, v * .9), v + 1.0 * swirl * a(u * .9, v * .9 + 5)
    def at(u, v):
        x, y = (u - .5) * W, (v - .5) * D
        p, q = warp(x, y)
        h = .30 * np.sin(p * 1.5 + 1.2 * c(p, q)) + .10 * np.sin(q * 1.6 + p * .7) + .035 * np.sin(p * 4.5 - q * .8)
        return x, y, h
    x, y = np.meshgrid(np.linspace(-W / 2, W / 2, 1500), np.linspace(D / 2, -D / 2, 1200))
    p, q = warp(x, y)
    f = np.sin(p * .85 + .6 * q + .8 * c(p, q)) * .5 + .5
    t = np.array(tones, float)
    k = np.clip(f, 0, .999) * (len(t) - 1)
    i = k.astype(int)
    s = np.clip((k - i - .5) * 5 + .5, 0, 1)[:, :, None]
    m = stuff("paint", (1, 1, 1), .16, metal=.25, coat=1, coat_rough=.02)
    drawn(m, np.clip(t[i] * (1 - s) + t[i + 1] * s, 0, 1))
    sheet("paint", at, N, round(N * D / W), m)
    for l in lamps:
        lamp(*l)
    camera(*cam)


@scene
def ribbon():
    folds((1280, 320), 21, [(.02, .01, .16), (.10, .02, .60), (.75, .02, .55), (1, .16, .12), (1, .62, .08)],
          [((-5, 2, 4), (0, 0, 0), (1, 5), 420, (.7, .8, 1)), ((5, 3, 4), (0, 0, 0), (1.2, 5), 420, (1, .7, .6)), ((0, -4, 5), (0, 0, 0), (7, .7), 260), ((0, 6, 3), (0, 0, 0), (9, .6), 300)], ((0, -5.4, 4.6), (0, .1, 0), 52, 4, (0, -.2, .2)))


@scene
def pour():
    folds((768, 768), 33, [(.90, .80, .66), (.95, .25, .12), (.01, .20, .26), (.93, .55, .08), (.90, .82, .72)],
          [((-4, 3, 4.5), (0, 0, 0), (2, 4), 420, (1, .97, .92)), ((4, 1, 5), (0, 0, 0), (.8, 4), 260), ((0, 6, 3), (0, 0, 0), (7, .8), 240)], ((0, -2.6, 6.2), (0, 0, 0), 62, 5.6, (0, -.1, .2)), .40)


@scene
def pocketwatch():
    stage((1152, 576), 120, exposure=.1)
    felt = grain(stuff("cloth", (.010, .060, .046), .5, sheen=.3), 60, .1, .004, 5)
    n = noise2(5, 12, .15, .7)
    sheet("cloth", lambda u, v: ((u - .5) * 14, 1.1 + .22 * n((u - .5) * 14, (v - .5) * 7) + .10 * np.sin((u - .5) * 30 + 2 * n(u * 3, v * 2)), (v - .5) * 7), 420, 220, felt)
    # the model's dial carries a name that somebody owns: ours goes there
    model_file("pocket_watch", "4k")
    told = CACHE / "models/pocket_watch_4k/textures/pocket_watch_diff_4k.jpg"
    if not (kept := told.with_name("ours")).exists():
        im = Image.open(told).convert("RGB")
        im.paste(im.crop((880, 470, 1180, 505)).resize((1, 1), Image.BOX).resize((300, 180)), (880, 510))
        ImageDraw.Draw(im).text((1018, 600), "ALDREN", font=ImageFont.truetype(font("jost/Jost[wght].ttf"), 58), fill=(38, 36, 34), anchor="mm")
        im.save(told, quality=95)
        kept.touch()
    model("pocket_watch", "4k", (.82, 0, -.10), 2.15, (-12, 0, 24), floor=False)
    sky("studio_small_09", 100, .35)
    lamp((-3, -2.5, 3), (1, 0, 0), (1, 3), 150, (1, .88, .7))
    lamp((4.4, -1, 1.4), (1, 0, 0), (.4, 3), 130, (.8, .9, 1))
    lamp((1, .4, 3.6), (1, 0, 0), (3, .5), 90)
    camera((0, -7, .25), (0, 0, 0), 74, 3.2, (.95, -.2, 0))


if __name__ == "__main__":
    import adverts  # noqa: F401  the rest of them; they put themselves into this list
    from scenes import SCENES
    out = Path(sys.argv[1])
    for name in sys.argv[2:] or SCENES:
        SCENES[name]()
        shoot(name, out)
