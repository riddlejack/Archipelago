"""More of what the boards show, made as scenes.py makes them: most of it modelled here, the rest Poly Haven's.

    python scenes.py OUT sneaker train ...       (scenes.py draws these too)
"""

from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from kit import CACHE, back, ball, block, camera, copy, cove, drawn, drops, fetch, grain, lamp, lathe, mesh, model, noise2, picture, sheet, sky, slab, stage, stuff, sun
from scenes import font, lit, pool, scene, wall, word

PI = math.pi


# ------------------------------------------------------------------------------------------------ tools

def group(*parts, at=(0, 0, 0), turn=(0, 0, 0), size: float = 1):
    """Many things as one."""
    e = bpy.data.objects.new("group", None)
    bpy.context.collection.objects.link(e)
    for o in parts:
        o.parent = e
    e.location, e.rotation_euler, e.scale = at, [math.radians(a) for a in turn], (size,) * 3
    return e


def turned(o, turn, at=None):
    o.rotation_euler = [math.radians(a) for a in turn]
    if at is not None:
        o.location = at
    return o


def linear(im) -> np.ndarray:
    return (np.asarray(im.convert("RGB")) / 255.) ** 2.2


def cord(points, r, mat, cyclic: bool = False, res: int = 8, caps: bool = True):
    c = bpy.data.curves.new("cord", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = "3D", r, 5, caps
    s = c.splines.new("NURBS")
    s.points.add(len(points) - 1)
    for p, q in zip(s.points, points):
        p.co = (*q, 1)
    s.use_endpoint_u, s.use_cyclic_u, s.order_u, s.resolution_u = not cyclic, cyclic, 4, res
    o = bpy.data.objects.new("cord", c)
    bpy.context.collection.objects.link(o)
    c.materials.append(mat)
    return o


def solid(field, lo, step: float, mat, name: str = "solid", smooth: int = 0):
    """The skin of whatever is below nothing in a block of numbers: how soft and grown shapes are made."""
    from skimage.measure import marching_cubes
    v, f, _, _ = marching_cubes(field, 0)
    o = mesh(name, v * step + np.asarray(lo), f[:, ::-1], mat)
    if smooth:
        m = o.modifiers.new("s", "SMOOTH")
        m.factor, m.iterations = .5, smooth
    return o


def smax(a, b, k):
    h = np.clip(.5 + .5 * (a - b) / k, 0, 1)
    return b * (1 - h) + a * h + k * h * (1 - h)


def pane(rough: float = 0, tint=(1, 1, 1), ior: float = 1.45):
    """A thin clear glass: it mirrors, and what is behind it stays as bright as it was."""
    m = bpy.data.materials.new("pane")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    t, g, f, x, o = (n.new("ShaderNode" + k) for k in ("BsdfTransparent", "BsdfGlossy", "Fresnel", "MixShader", "OutputMaterial"))
    t.inputs[0].default_value, g.inputs["Roughness"].default_value, f.inputs[0].default_value = (*tint, 1), rough, ior
    l.new(f.outputs[0], x.inputs[0]); l.new(t.outputs[0], x.inputs[1]); l.new(g.outputs[0], x.inputs[2]); l.new(x.outputs[0], o.inputs[0])
    return m


def rays(m, amount: float = .75):
    """Brushed from the middle outward or round it, as dials and pans are."""
    n, l = m.node_tree.nodes, m.node_tree.links
    t = n.new("ShaderNodeTangent")
    t.direction_type, t.axis = "RADIAL", "Z"
    b = n["Principled BSDF"]
    b.inputs["Anisotropic"].default_value = amount
    l.new(t.outputs[0], b.inputs["Tangent"])
    return m


def lumps(o, size: float, strength: float, detail: int = 4, kind: str = "CLOUDS", depth_from: float = .5):
    """Pushed in and out by noise."""
    t = bpy.data.textures.new("lumps", kind)
    t.noise_scale = size
    if kind == "CLOUDS":
        t.noise_depth = detail
    d = o.modifiers.new("d", "DISPLACE")
    d.texture, d.strength, d.mid_level, d.texture_coords = t, strength, depth_from, "GLOBAL"
    return o


def beads(points, radii, mat, n: int = 10, name: str = "beads"):
    """Any number of small balls as one mesh."""
    a, b = np.linspace(-PI / 2, PI / 2, n // 2 + 1), np.linspace(0, 2 * PI, n, endpoint=False)
    unit = np.stack([np.outer(np.cos(a), np.cos(b)), np.outer(np.cos(a), np.sin(b)), np.repeat(np.sin(a)[:, None], n, 1)], -1).reshape(-1, 3)
    f = np.array([(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(n // 2) for j in range(n)])
    p, r = np.asarray(points, float), np.broadcast_to(np.asarray(radii, float), (len(points),))
    v = (unit[None] * r[:, None, None] + p[:, None]).reshape(-1, 3)
    return mesh(name, v, (f[None] + (np.arange(len(p)) * len(unit))[:, None, None]).reshape(-1, 4), mat)


# ------------------------------------------------------------------------------------------------ worn

def _dial() -> np.ndarray:
    S, c = 2400, 1200
    im = Image.new("RGB", (S, S), (16, 70, 170))
    d = ImageDraw.Draw(im)
    at = lambda r, a: (c + r * c * math.sin(a), c - r * c * math.cos(a))
    d.ellipse((c - .965 * c, c - .965 * c, c + .965 * c, c + .965 * c), outline=(236, 238, 240), width=4)
    for i in range(300):
        a = i * 2 * PI / 300
        d.line([at(.90 if i % 25 == 0 else .925 if i % 5 == 0 else .945, a), at(.965, a)], fill=(236, 238, 240), width=9 if i % 5 == 0 else 4)
    f = ImageFont.truetype(font("jost/Jost[wght].ttf"), 46)
    for i in range(12):
        x, y = at(.845, i * PI / 6)
        d.text((x, y), f"{(i * 5) or 60:02d}", font=f, fill=(236, 238, 240), anchor="mm")
    for (x, y), marks, names in (((-.37, 0), 60, ("60", "20", "40")), ((.37, 0), 30, ("30", "10", "20")), ((0, .37), 12, ("12", "4", "8"))):
        X, Y, r = c + x * c, c + y * c, .205 * c
        d.ellipse((X - r, Y - r, X + r, Y + r), fill=(6, 18, 48))
        for k in range(4, int(r), 5):
            d.ellipse((X - k, Y - k, X + k, Y + k), outline=(9, 25, 62))
        for i in range(marks):
            a = i * 2 * PI / marks
            q = .84 if i % (marks // 6) else .76
            d.line([(X + r * q * math.sin(a), Y - r * q * math.cos(a)), (X + r * .95 * math.sin(a), Y - r * .95 * math.cos(a))], fill=(230, 232, 236), width=4)
        for i, s in enumerate(names):
            a = i * 2 * PI / 3
            d.text((X + r * .56 * math.sin(a), Y - r * .56 * math.cos(a)), s, font=f, fill=(230, 232, 236), anchor="mm")
    d.text((c, c - .46 * c), "ALDREN", font=ImageFont.truetype(font("jost/Jost[wght].ttf"), 104), fill=(244, 245, 246), anchor="mm")
    d.text((c, c - .37 * c), "chronograph", font=ImageFont.truetype(font("jost/Jost[wght].ttf"), 50), fill=(226, 230, 236), anchor="mm")
    return linear(im)


@scene
def wristwatch():
    """A chronograph, near enough to read its seconds."""
    stage((1152, 576), 160, exposure=.15)
    steel = stuff("steel", (.80, .81, .83), .07, metal=1)
    brushed = grain(rays(stuff("brushed", (.72, .73, .75), .26, metal=1), .6), 40, .05, .002, stretch=(1, 1, 40))
    face = rays(stuff("dial", (1, 1, 1), .30, metal=.75, coat=.3, coat_rough=.1), .85)
    drawn(face, _dial())
    glow, rim = stuff("lume", (.86, .93, .84), .5, glow=.12), stuff("ring", (.012, .02, .045), .25, coat=1)
    parts = [lathe("case", [(0, -.30), (.78, -.30), (.95, -.22), (1.0, -.10), (1.0, .06), (.955, .10), (.90, .10)], brushed, 256, round_=.03),
             lathe("bezel", [(.87, .06), (.985, .06), (.985, .125), (.935, .215), (.885, .235), (.872, .20), (.868, .06)], steel, 256, round_=.012), lathe("wall", [(.868, .20), (.868, .035)], rim, 256)]
    t = np.linspace(0, 2 * PI, 257)[:-1]
    parts.append(mesh("dial", [(0, 0, .035)] + [(.87 * math.cos(q), .87 * math.sin(q), .035) for q in t], [(0, i + 1, (i + 1) % 256 + 1) for i in range(256)], face, uv=[(.5, .5)] + [(.5 + .5 * math.cos(q), .5 + .5 * math.sin(q)) for q in t]))
    glass = lathe("glass", [(.875, .215), (.80, .232), (.5, .243), (.001, .247)], pane(ior=1.16), 128)
    glass.visible_shadow = False
    parts.append(glass)
    for i in range(12):
        a, long_, r = -i * PI / 6 + PI / 2, .13 if i % 3 else .10, .665 if i % 3 else .68
        for q in ((-.026, .026) if i == 0 else (0,)):
            for name, w, l, h, m in (("mark", .034, long_, .036, steel), ("lume", .018, long_ - .02, .040, glow)):
                o = block(name, (l, w, h), m, .004 if m is steel else 0, segments=3)
                parts.append(turned(o, (0, 0, math.degrees(a)), (r * math.cos(a) - q * math.sin(a), r * math.sin(a) + q * math.cos(a), .035 + h / 2)))

    def hand(name, long_, tail, wide, z, turn, mat, inlay=True, at=(0, 0)):
        """Pointing up the dial, then turned clockwise by so many degrees."""
        v = [(-wide * .55, -tail), (wide * .55, -tail), (wide, long_ * .72), (0, long_), (-wide, long_ * .72)]
        o = mesh(name, [(x, y, z + (0 if abs(x) > 1e-6 else .0)) for x, y in v] + [(x * .5, y * .985, z + .014) for x, y in v], [(4, 3, 2, 1, 0), (5, 6, 7, 8, 9)] + [(i, (i + 1) % 5, (i + 1) % 5 + 5, i + 5) for i in range(5)], mat, False)
        out = [o]
        if inlay:
            out.append(mesh("inlay", [(-wide * .42, long_ * .30, z + .0155), (wide * .42, long_ * .30, z + .0155), (wide * .55, long_ * .70, z + .0155), (0, long_ * .90, z + .0155), (-wide * .55, long_ * .70, z + .0155)], [(0, 1, 2, 3, 4)], glow, False))
        for p in out:
            turned(p, (0, 0, -turn), (*at, 0))
        parts.extend(out)
    hand("hour", .47, .10, .034, .088, 304, steel)
    hand("minute", .74, .12, .027, .110, 51, steel)
    red = stuff("red", (.86, .06, .01), .3, coat=1)
    hand("second", .84, .22, .008, .134, 202, red, False)
    for (x, y), a in (((-.37, 0), 130), ((.37, 0), 40), ((0, -.37), 290)):
        hand("small", .15, .04, .007, .045, a, steel, False, (x, y))
        parts.append(lathe("rim", [(.200, .036), (.206, .044), (.212, .036)], steel, 96))
        parts[-1].location = (x, y, 0)
        pin = lathe("pin", [(0, .062), (.016, .062), (.016, .04)], steel, 24)
        pin.location = (x, y, 0)
        parts.append(pin)
    parts.append(lathe("hub", [(0, .152), (.030, .152), (.034, .146), (.034, .08)], steel, 48))
    # crown and pushers, on the right
    n, a = 40, np.linspace(0, 2 * PI, 241)
    r = .135 + .008 * np.sign(np.sin(a * n))
    v = [(x, q * math.cos(b), q * math.sin(b) - .06) for x, k in ((1.06, .93), (1.08, 1), (1.22, 1), (1.245, .92)) for q, b in zip(r * k, a)]
    parts.append(mesh("crown", v, [(i * 241 + j, i * 241 + j + 1, (i + 1) * 241 + j + 1, (i + 1) * 241 + j) for i in range(3) for j in range(240)] + [tuple(range(3 * 241, 4 * 241))], steel, False))
    parts.append(turned(lathe("stem", [(.07, .9), (.07, 1.08)], steel, 40), (0, 90, 0), (0, 0, -.06)))
    for s in (34, -34):
        p = lathe("push", [(.045, .9), (.045, 1.08), (.078, 1.08), (.078, 1.17), (0, 1.17)], steel, 48, round_=.008)
        p.rotation_mode = "XYZ"
        parts.append(turned(p, (0, 90, s), (0, 0, -.06)))
    # lugs and strap
    leather = grain(stuff("strap", (.105, .036, .014), .42, coat=.12, coat_rough=.3), 34, .5, .012, 6, kind="voronoi")
    thread = stuff("thread", (.62, .50, .34), .8)
    for s in (1, -1):
        for x in (-.50, .50):
            path = [(.62, .02), (.88, .02), (1.10, -.05), (1.28, -.20), (1.33, -.32)]
            y = np.interp(np.linspace(0, 4, 24), range(5), [p[0] for p in path])
            z = np.interp(np.linspace(0, 4, 24), range(5), [p[1] for p in path])
            y, z = (np.convolve(np.pad(k, 3, "edge"), np.ones(7) / 7, "valid") for k in (y, z))
            v = [(x + ex, s * yy, zz + ez) for yy, zz, th in zip(y, z, np.linspace(.26, .12, 24)) for ex, ez in ((-.10, .0), (-.07, .03), (.07, .03), (.10, 0), (.10, -th), (-.10, -th))]
            parts.append(mesh("lug", v, [(i * 6 + j, i * 6 + (j + 1) % 6, (i + 1) * 6 + (j + 1) % 6, (i + 1) * 6 + j) for i in range(23) for j in range(6)] + [tuple(range(6)), tuple(range(138, 144))], steel, False))
        bend = lambda u, s=s: (s * (1.18 + 1.35 * np.sin(np.minimum(u, 1) * 1.45) / 1.45), -.14 - 1.5 * (1 - np.cos(u * 1.35)))
        for off, m in ((0, leather), (-.10, leather)):
            parts.append(sheet("strap", lambda u, v, off=off: ((u - .5) * .78 * (1 - .10 * v), bend(v)[0], bend(v)[1] + off - .045 * (np.abs(u - .5) * 2) ** 6 + (.02 if off == 0 else 0)), 60, 160, m))
        for e in (-1, 1):
            parts.append(sheet("edge", lambda u, v, e=e: (e * .39 * (1 - .10 * v), bend(v)[0], bend(v)[1] - .025 - .078 * u), 4, 160, stuff("edge", (.03, .012, .006), .6)))
        for k in np.linspace(.03, .97, 34):
            for x in (-.33, .33):
                (y0, z0), (y1, z1) = bend(np.float64(k)), bend(np.float64(k + .017))
                parts.append(cord([(x, y0, z0 + .018), (x, (y0 + y1) / 2, (z0 + z1) / 2 + .034), (x, y1, z1 + .018)], .009, thread, res=2))
    group(*parts, at=(.98, 0, .04), turn=(58, 0, -22), size=.80)
    wall(pool(512, 256, (.035, .075, .16), (.002, .004, .010), (.70, .45), .75), 4.2, (13, 7), -3.5, 1)
    lamp((-3.4, -2.6, 2.6), (.9, 0, 0), (.9, 3.4), 190, (1, .97, .93))
    lamp((3.6, -1.4, 2.0), (.9, 0, 0), (.5, 3.0), 120, (.75, .87, 1))
    lamp((.9, -.6, 4.2), (.9, 0, 0), (3.4, .7), 130)
    lamp((-1.2, -6.5, 3.6), (1, 0, 0), (2.2, 2.2), 260)
    lamp((.4, -5.5, -1.6), (.9, 0, 0), (2.4, .5), 26, (.8, .9, 1))
    camera((0, -7, .15), (0, 0, 0), 84, 7, (.95, -.32, .25))


# a running shoe: its long section, heel to toe, in units of a third of its length

def _shoe():
    xs = lambda x, *k: np.interp(x, *zip(*k))
    soft = lambda f: (lambda x: sum(f(x + d) * w for d, w in ((-.12, .1), (-.06, .2), (0, .4), (.06, .2), (.12, .1))))
    mid = soft(lambda x: xs(x, (0, -.02), (.8, .03), (1.5, -.03), (2.3, .05), (3, .10)))
    wide = lambda x: .50 * soft(lambda x: xs(x, (0, .60), (.5, .70), (1.2, .66), (2.1, .98), (2.5, .92), (3, .62)))(x) * np.sqrt(np.clip(1 - np.clip((.45 - x) / .47, 0, 1) ** 2.4, 0, 1)) * np.sqrt(np.clip(1 - np.clip((x - 2.35) / .67, 0, 1) ** 2.2, 0, 1))
    under = soft(lambda x: xs(x, (0, .15), (.35, .03), (.7, 0), (1.9, 0), (2.5, .09), (3.05, .30)))
    top = soft(lambda x: xs(x, (0, .56), (.8, .45), (1.6, .34), (2.4, .32), (3.05, .44)))
    high = soft(lambda x: xs(x, (0, 1.38), (.18, 1.40), (.62, 1.16), (1.0, 1.24), (1.22, 1.40), (1.34, 1.36), (1.75, 1.04), (2.15, .84), (2.55, .77), (2.85, .72), (3.0, .60), (3.05, .50)))
    return mid, wide, under, top, high


def _shoe_paint(W: int = 3300, H: int = 1650) -> tuple[np.ndarray, np.ndarray]:
    """The upper seen from its side, x 0 to 3.3, height 0 to 1.65: colour, and what is laid on (white) or knitted (black)."""
    k = W / 3.3
    X, Y = np.meshgrid(np.arange(W) / k, 1.65 - np.arange(H) / k)
    a, b, c = np.array([1.0, .08, .015]), np.array([1.0, .34, .01]), np.array([.98, .70, .03])
    t = np.clip((X * .9 - Y * .5 + .2) / 2.7, 0, 1)[:, :, None]
    col = np.where(t < .5, a * (1 - t * 2) + b * t * 2, b * (2 - t * 2) + c * (t * 2 - 1))
    im = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(im)
    p = lambda *q: [(x * k, (1.65 - y) * k) for x, y in q]
    curve = lambda *q: [tuple(np.array([(1 - s) ** 3, 3 * s * (1 - s) ** 2, 3 * s * s * (1 - s), s ** 3]) @ np.array(q)) for s in np.linspace(0, 1, 40)]
    d.polygon(p(*curve((-.1, .95), (.35, 1.0), (.62, .85), (.86, .3)), (-.1, .3)), fill=255)  # heel
    d.polygon(p(*curve((2.36, .20), (2.42, .52), (2.62, .66), (2.85, .82)), (3.3, .82), (3.3, .2)), fill=255)  # toe
    d.polygon(p(*curve((1.18, 1.38), (1.45, 1.22), (1.75, 1.00), (2.10, .84)), *curve((2.06, .74), (1.75, .88), (1.48, 1.04), (1.20, 1.18))), fill=255)  # eyestay
    for i in range(6):  # straps from the eyestay down to the sole
        x = 1.24 + i * .155
        y = 1.22 - i * .078
        d.line(p(*curve((x, y), (x - .06, y - .28), (x - .24 - i * .02, .72), (x - .42 + i * .05, .36))), fill=255, width=int((.060 - i * .003) * k), joint="curve")
    lay = np.asarray(im.filter(ImageFilter.GaussianBlur(9))) / 255.
    ink = np.array([.90, .92, .95])
    m = lay[:, :, None]
    strap = ((X > .9) & (X < 2.2) & (Y < 1.55))[:, :, None]
    col = col * (1 - m) + np.where(strap, ink, np.where((X < 1)[:, :, None], np.array([.55, .010, .03]), np.array([.80, .10, .008]))) * m
    return np.clip(col, 0, 1), lay


def shoe(root_at=(0, 0, 0), turn=(0, 0, 0), size: float = 1):
    mid, wide, under, top, high = _shoe()
    s = .0125
    lo = np.array([-.15, -.75, -.08])
    x, y, z = np.meshgrid(*(np.arange(a, b, s, dtype=np.float32) + np.float32(a * 0) for a, b in ((-.15, 3.2), (-.75, .75), (-.08, 1.62))), indexing="ij")
    # the heel is no board: it swells at the foam, draws in above it and leans out again at the collar
    X = x[:, 0, 0].astype(float)
    zz = np.linspace(-.1, 1.7, 40)
    back_ = np.interp(z, zz, np.interp(zz, [-.1, .05, .30, .62, .95, 1.25, 1.6], [.10, .06, -.04, .07, .10, .03, -.05])).astype(np.float32)
    x = x - back_ * np.clip(1 - x, 0, 1.2) ** 1.5
    see = lambda f: np.interp(x, X, np.asarray(f(X))).astype(np.float32)
    w, m, u, t, h = (see(f) for f in (wide, mid, under, top, high))
    off = np.abs(y - m)
    parts = []
    # the foam: flared, waisted, with long carved waves
    f = np.clip((z - u) / (t - u + 1e-3), 0, 1)
    flare = w * (1.10 + .08 * (1 - f) ** 2 - .05 * np.sin(PI * f)) + .035
    flare = flare + .020 * np.sin((f * 2.1 + .35 * np.sin(x * 2.2)) * 2 * PI) * np.clip((x + .1) / .3, 0, 1) * np.clip((2.95 - x) / .4, 0, 1)
    foam = smax(smax(off - flare, z - t - .05, .05), u + .055 - z, .04)
    foam = np.where(w < .02, np.maximum(foam, .02), foam)
    white = grain(stuff("foam", (.86, .87, .88), .55, sub=.1, sub_scale=.02), 130, .10, .004, 3)
    parts.append(solid(foam, lo, s, white, "foam", 2))
    # the rubber under it, cut across
    cut = .018 * np.sign(np.sin(x * 26 + np.abs(y) * 9))
    rub = smax(smax(off - w * 1.13 - .02, z - u - .085, .02), u + .012 + cut * 0 + np.maximum(cut, 0) - z, .01)
    rub = np.where(w < .02, np.maximum(rub, .02), rub)
    parts.append(solid(rub, lo, s, grain(stuff("rubber", (.92, .10, .015), .55), 90, .1, .003), "rubber", 1))
    # the upper: a foot's shape, hollowed where the foot goes in, its collar stuffed
    e = np.clip((z - t + .10) / (h - t + .10), 0, 2)
    full = ((off / np.maximum(w * (1.0 - .10 * np.clip(e, 0, 1)), .02)) ** 2.3 + e ** (7 - 4.5 * np.clip((x - .75) / .6, 0, 1)) - 1) * np.minimum(w, .30) * .5
    lean = .72 + (z - 1.1) * .10
    hole = np.sqrt(((x - lean) / .50) ** 2 + ((y - m) / .245) ** 2) - 1
    hole = np.maximum(hole * .23, .62 - z)
    upper = smax(smax(full, -hole, .07), t - .08 - z, .03)
    upper = np.where(w < .02, .02, upper)
    img, lay = _shoe_paint()
    knit = stuff("knit", (1, 1, 1), .72, sheen=.25)
    tr = knit.node_tree
    im = drawn(knit, img)
    n, l = tr.nodes, tr.links
    b = n["Principled BSDF"]
    over = n.new("ShaderNodeTexImage")
    over.image = picture(np.repeat(lay[:, :, None], 3, 2), "lay")
    over.image.colorspace_settings.name = "Non-Color"
    co, wa, mp, inv, mul, b1, b2, rr = (n.new("ShaderNode" + k) for k in ("TexCoord", "TexVoronoi", "Mapping", "Math", "Math", "Bump", "Bump", "MapRange"))
    mp.inputs["Scale"].default_value = (46, 46, 30)
    l.new(co.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[0], wa.inputs["Vector"])
    wa.inputs["Scale"].default_value = 1
    wa.inputs["Randomness"].default_value = .25
    inv.operation, inv.inputs[0].default_value = "SUBTRACT", 1
    l.new(over.outputs[0], inv.inputs[1])
    mul.operation = "MULTIPLY"
    l.new(wa.outputs[0], mul.inputs[0]); l.new(inv.outputs[0], mul.inputs[1])
    b1.inputs["Distance"].default_value, b1.inputs["Strength"].default_value, b1.invert = .012, 1, True
    b2.inputs["Distance"].default_value, b2.inputs["Strength"].default_value = .008, .8
    l.new(mul.outputs[0], b1.inputs["Height"]); l.new(over.outputs[0], b2.inputs["Height"]); l.new(b1.outputs[0], b2.inputs["Normal"]); l.new(b2.outputs[0], b.inputs["Normal"])
    rr.inputs["To Min"].default_value, rr.inputs["To Max"].default_value = .78, .34
    l.new(over.outputs[0], rr.inputs[0]); l.new(rr.outputs[0], b.inputs["Roughness"])
    o = solid(upper, lo, s, knit, "upper", 3)
    co_ = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", co_)
    co_ = co_.reshape(-1, 3)
    idx = np.empty(len(o.data.loops), int)
    o.data.loops.foreach_get("vertex_index", idx)
    o.data.uv_layers.new().data.foreach_set("uv", (co_[idx][:, [0, 2]] / [3.3, 1.65]).astype(np.float32).ravel())
    lining = grain(stuff("lining", (.05, .06, .10), .9, sheen=.4), 160, .5, .004)
    o.data.materials.append(lining)
    c = np.empty(len(o.data.polygons) * 3)
    o.data.polygons.foreach_get("center", c)
    c = c.reshape(-1, 3)
    inside = np.hypot((c[:, 0] - .72 - (c[:, 2] - 1.1) * .10) / .50, (c[:, 1] - np.asarray(mid(c[:, 0]))) / .245) < 1.10
    o.data.polygons.foreach_set("material_index", inside.astype(int))
    parts.append(o)
    # tongue, laces, a loop to pull it on by
    tongue = grain(stuff("tongue", (.96, .55, .03), .8, sheen=.3), 90, .3, .004)
    px, pz = (np.interp(np.linspace(0, 1, 40), np.linspace(0, 1, 5), k) for k in ([1.55, 1.36, 1.20, 1.07, 1.00], [1.12, 1.25, 1.38, 1.48, 1.55]))
    flap = sheet("tongue", lambda u, v: (np.interp(v, np.linspace(0, 1, 40), px) + .10 * (2 * u - 1) ** 2, (u - .5) * .37 * np.sqrt(np.clip(1 - np.clip((v - .8) / .22, 0, 1) ** 2 * .8, 0, 1)), np.interp(v, np.linspace(0, 1, 40), pz) - .05 * (2 * u - 1) ** 2), 30, 40, tongue)
    th = flap.modifiers.new("s", "SOLIDIFY")
    th.thickness, th.offset = .06, 0
    rd = flap.modifiers.new("b", "SUBSURF")
    rd.render_levels = rd.levels = 2
    parts.append(flap)
    skin = lambda x, y: float(top(x) - .10 + (high(x) - top(x) + .10) * max(0, 1 - (abs(y - mid(x)) / max(wide(x) * .92, .02)) ** 2.3) ** (1 / 2.5))
    lace, eye = grain(stuff("lace", (.93, .94, .95), .75, sheen=.3), 160, .4, .003), stuff("eye", (.05, .05, .07), .4)
    row = np.linspace(1.33, 2.02, 6)
    for i, a in enumerate(row):
        for sg in (-1, 1):
            r0, r1 = .185, .175
            q = [(a, sg * r0), (a + .01, sg * .10), (a + .055, 0), (a + .115, -sg * .10), (min(a + .138, 2.12), -sg * r1)] if i < 5 else [(a, sg * r0), (a, sg * .09), (a, 0)]
            pts = [(px, mid(px) + py, skin(px, mid(px) + py) + (.004 if abs(py) > .16 else .030 + .008 * sg)) for px, py in q]
            c_ = cord(pts, .023, lace, res=6)
            c_.data.bevel_depth = .021
            parts.append(c_)
            parts.append(ball("eye", .026, eye, (a, mid(a) + sg * .192, skin(a, mid(a) + sg * .192) - .004), (1, 1, .5), 16))
    a = 1.30
    for sg in (-1, 1):  # the bow
        z0 = skin(a, 0) + .05
        parts.append(cord([(a, .0, z0), (a - .02, sg * .10, z0 + .05), (a + .05, sg * .30, z0 + .01), (a + .20, sg * .37, z0 - .14), (a + .22, sg * .28, z0 - .10), (a + .08, sg * .12, z0 + .03), (a, 0, z0 + .01)], .021, lace, res=8))
        parts.append(cord([(a, 0, z0 + .01), (a + .08, sg * .12, z0 + .02), (a + .24, sg * .26, z0 - .13), (a + .36, sg * .40, z0 - .30), (a + .40, sg * .42, z0 - .42)], .020, lace, res=8))
    parts.append(ball("knot", .05, lace, (a, 0, skin(a, 0) + .055), (1, 1.2, .8), 20))
    parts.append(cord([(.03, 0, .98), (-.09, 0, 1.12), (-.08, 0, 1.36), (.06, 0, 1.38)], .022, tongue))
    return group(*parts, at=root_at, turn=turn, size=size)


def splash(sources, seed: int, step: float, lo, hi, mat, g: float = 3.2):
    """Water thrown up: `sources` give for n grains where they start, how fast and how long ago; what lies close together runs into sheets and threads."""
    from scipy.ndimage import gaussian_filter
    p, v, t = sources
    q = p + v * t[:, None] - np.array([0, 0, g / 2]) * (t ** 2)[:, None]
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    shape = np.ceil((hi - lo) / step).astype(int)
    i = np.floor((q - lo) / step).astype(int)
    ok = ((i >= 1) & (i < shape - 1)).all(1)
    grid = np.zeros(shape, np.float32)
    np.add.at(grid, tuple(i[ok].T), 1)
    a, b = gaussian_filter(grid, 1.3), gaussian_filter(grid, 2.6)
    body = np.maximum(a / .060, b / .045) - 1
    body[:, :, 0] = body[:, :, -1] = body[0] = body[-1] = body[:, 0] = body[:, -1] = -1
    return solid(-body, lo, step, mat, "splash", 3), q


@scene
def sneaker():
    """A running shoe coming down in water."""
    stage((1152, 576), 170, exposure=.1)
    deep = stuff("paper", (.0, .155, .46), .6)
    cove(deep, deep=4.5, bend=2.2)
    yaw, lift = math.radians(-26), math.radians(-9)
    shoe((-.55, .45, .03), (0, -9, -26), 1.0)
    water = stuff("water", (.97, .99, 1), 0, glass=1, ior=1.33)
    r = np.random.default_rng(4)
    mid, wide, *_ = _shoe()
    n = 520000
    x = r.uniform(.15, 2.95, n)
    side = np.where(r.random(n) < .5, -1., 1.)
    end = r.random(n) < .30  # some leave it at the toe and the heel
    ang = np.where(end, np.where(r.random(n) < .55, r.normal(0, .55, n), PI + r.normal(0, .5, n)), side * (PI / 2 + r.normal(0, .25, n)))
    x = np.where(end, np.where(np.cos(ang) > 0, r.uniform(2.3, 3.0, n), r.uniform(0, .6, n)), x)
    p = np.stack([x, np.asarray(mid(x)) + np.sign(np.sin(ang)) * np.asarray(wide(x)) * 1.08, np.full(n, .02)], -1)
    ph = ang + x * 1.3
    crest = .5 + .5 * np.sin(ph * 7 + 1.5 * np.sin(ph * 3)) * np.sin(ph * 17 + 2) + .35 * np.sin(ph * 41) * np.sin(ph * 29 + 1)
    out, up = 1.15 + .85 * crest + r.normal(0, .03, n), 1.45 + 1.5 * crest + r.normal(0, .035, n)
    near = np.clip(-np.sin(ang), 0, 1)  # toward us it stays low, or it would hide the shoe
    fore = np.clip(x / 3, 0, 1)
    up = up * (1.05 - .62 * near) * (1.08 - .30 * fore)
    v = np.stack([np.cos(ang) * out * 1.45, np.sin(ang) * out * .85, up], -1) + r.normal(0, .02, (n, 3))
    c, d = math.cos(yaw), math.sin(yaw)
    p = np.stack([p[:, 0] * c - p[:, 1] * d - .55, p[:, 0] * d + p[:, 1] * c + .45, p[:, 2]], -1)
    v = np.stack([v[:, 0] * c - v[:, 1] * d, v[:, 0] * d + v[:, 1] * c, v[:, 2]], -1)
    t = r.random(n) ** .8 * .74 * (.55 + .5 * np.clip(crest, 0, 1.3))
    splash((p, v, t), 1, .016, (-3.0, -2.6, -.03), (4.6, 2.0, 2.5), water)
    m = 2300  # what has come loose
    j = r.integers(0, n, m)
    late = t[j] + r.uniform(.05, .45, m)
    q = p[j] + (v[j] * r.uniform(.9, 1.25, (m, 1))) * late[:, None] - np.array([0, 0, 1.6]) * (late ** 2)[:, None]
    q = q[q[:, 2] > .02]
    beads(q, .006 * 7 ** (r.random(len(q)) ** 3), water, 12)
    wave = noise2(3, 20, .25, 1.6)
    wet = stuff("pool", (.0, .10, .34), .02, coat=1, spec=.8)

    def pond(u, w):
        X, Y = (u - .5) * 16, (w - .35) * 9
        d = np.maximum(np.abs(X - 1.15) - 1.2, 0)
        d = np.hypot(d, Y)
        return X, Y, .016 * wave(X, Y) + .035 * np.sin(d * 11) * np.exp(-d * .8) * np.clip(d - .25, 0, 1)
    sheet("pond", pond, 900, 500, wet)
    lamp((-3.6, -2.2, 3.2), (.6, 0, .6), (1, 3.4), 260)
    lamp((4.8, -1.2, 2.6), (1.2, 0, .7), (.7, 3.4), 220, (.85, .94, 1))
    lamp((1, 1.9, 4.2), (1, 0, .4), (5, .9), 330, (.9, .96, 1))
    sun((.6, 1.5, -1.1), 2.0, (1, .96, .9), 2)
    back((.20, .55, 1), .45)
    camera((.2, -8.6, 1.9), (.15, 0, .80), 66, 9, (.8, -.4, .7))


# ------------------------------------------------------------------------------------------------ to eat

@scene
def burger():
    stage((1152, 576), 130, exposure=.25)
    r = np.random.default_rng(7)
    X0 = .98
    crust = stuff("bun", (.62, .25, .055), .34, coat=.35, coat_rough=.25, sub=.12, sub_r=(1, .5, .2), sub_scale=.05)
    n = crust.node_tree
    ge, sep, ramp, no, ad = (n.nodes.new("ShaderNode" + k) for k in ("TexCoord", "SeparateXYZ", "ValToRGB", "TexNoise", "Math"))
    no.inputs["Scale"].default_value, no.inputs["Detail"].default_value = 5, 6
    ad.operation, ad.inputs[1].default_value = "MULTIPLY_ADD", .22
    n.links.new(ge.outputs["Object"], no.inputs["Vector"]); n.links.new(ge.outputs["Object"], sep.inputs[0]); n.links.new(no.outputs[0], ad.inputs[0]); n.links.new(sep.outputs[2], ad.inputs[2]); n.links.new(ad.outputs[0], ramp.inputs[0]); n.links.new(ramp.outputs[0], n.nodes["Principled BSDF"].inputs["Base Color"])
    el = ramp.color_ramp.elements
    el[0].position, el[0].color, el[1].position, el[1].color = .12, (.90, .62, .30, 1), .42, (.60, .20, .035, 1)
    el.new(.80).color = (.40, .105, .018, 1)
    crumb = grain(stuff("crumb", (.92, .76, .48), .9, sub=.2, sub_scale=.03), 26, .9, .02, 8)
    parts = []
    a = np.linspace(0, PI / 2, 40)
    top = lathe("top", [(0, .015), (.90, .0), (.985, .04)] + [(1.02 * math.cos(q) ** .62, .10 + .62 * math.sin(q) ** 1.05) for q in a[1:]], crust, 200)
    lumps(top, 1.2, .07, 2)
    top.location = (0, 0, .985)
    seed = stuff("sesame", (.90, .78, .52), .45, sub=.2, sub_scale=.01)
    grain_ = ball("seed", 1, seed, n=12, scale=(.026, .042, .014))
    grain_.location = (0, 0, -50)
    got = []
    while len(got) < 170:
        q, b = math.asin(1 - .62 * r.random() ** 1.0), r.uniform(0, 2 * PI)
        p = Vector((1.02 * math.cos(q) ** .62 * math.cos(b), 1.02 * math.cos(q) ** .62 * math.sin(b), .10 + .62 * math.sin(q) ** 1.05))
        if any((p - g).length < .085 for g in got):
            continue
        got.append(p)
        o = grain_.copy()
        bpy.context.collection.objects.link(o)
        o.location = p * 1.0 + Vector((0, 0, .99))
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = Vector((p.x * .7, p.y * .7, (p.z + .15) * 1.3)).to_track_quat("Z", "Y") @ Quaternion((0, 0, 1), r.uniform(0, 6.3))
        parts.append(o)
    foot = lathe("foot", [(0, 0), (.88, 0), (.98, .06), (1.0, .16), (.97, .24), (0, .25)], crust, 160, round_=.05)
    lumps(foot, 1.1, .04, 2)
    cutf = lathe("cut", [(.965, .235), (.90, .262), (0, .262)], crumb, 160)
    parts += [top, foot, cutf, lathe("cut", [(.95, .995), (.0, .985)], crumb, 160)]
    meat = grain(stuff("meat", (.10, .032, .014), .40, coat=.45, coat_rough=.2), 16, 1, .05, 9)

    def patty(z, big=1.04, h=.20):
        ang = np.linspace(0, 2 * PI, 400, endpoint=False)
        rows, no_ = [], noise2(int(z * 100), 26, .8, 7)
        prof = [(.0, h), (.55, h * 1.02), (.86, h * .98), (.96, h * .85), (1.0, h * .55), (.985, h * .2), (.9, 0), (0, 0)]
        P = np.array(prof)
        t = np.linspace(0, len(P) - 1, 70)
        R, Z = np.interp(t, range(len(P)), P[:, 0]), np.interp(t, range(len(P)), P[:, 1])
        for i, (q, zz) in enumerate(zip(R, Z)):
            k = q * big * (1 + .025 * no_(np.cos(ang) * 1.1 + zz * 3, np.sin(ang) * 1.1 - zz * 2))
            rows.append(np.column_stack([k * np.cos(ang), k * np.sin(ang), z + zz + .016 * no_(k * np.cos(ang) * 1.6, k * np.sin(ang) * 1.6 + zz * 4) * (q > 0)]))
        parts.append(mesh("patty", np.concatenate(rows), [(i * 400 + j, i * 400 + (j + 1) % 400, (i + 1) * 400 + (j + 1) % 400, (i + 1) * 400 + j) for i in range(69) for j in range(400)], meat))

    def cheese(z, turn, big=1.86):
        m = stuff("cheese", (1.0, .47, .035), .30, coat=.25, sub=.35, sub_r=(1, .5, .1), sub_scale=.06)
        def fall(u, v):
            x, y = (u - .5) * big, (v - .5) * big
            q = np.hypot(x, y)
            over = np.maximum(q - .96, 0)
            k = np.where(q > .96, (.96 + .09 * np.tanh(over * 3)) / np.maximum(q, 1e-6), 1)
            return x * k, y * k, z - over * 1.02 + .012 * np.sin(x * 5) * np.cos(y * 4)
        o = sheet("cheese", fall, 130, 130, m)
        s = o.modifiers.new("s", "SOLIDIFY")
        s.thickness = .035
        b = o.modifiers.new("b", "SUBSURF")
        b.render_levels = 1
        parts.append(turned(o, (0, 0, turn)))

    def lettuce(z, seed, m):
        no_ = noise2(seed, 14, .5, 1.4)
        def ruff(u, v):
            a_, q = u * 2 * PI, .55 + v * .66
            w = np.clip(v - .25, 0, 1) ** 1.5
            wav = np.sin(a_ * 13 + 2.2 * np.sin(a_ * 4 + seed)) + .6 * np.sin(a_ * 29 + 1.7 * np.sin(a_ * 7)) * v
            q = q + .10 * w * np.sin(a_ * 5 + seed) + .05 * w * wav
            return q * np.cos(a_), q * np.sin(a_), z + .125 * w * wav - .16 * w + .02 * no_(q * np.cos(a_) * 3, q * np.sin(a_) * 3)
        parts.append(sheet("lettuce", ruff, 900, 40, m))
    leaf = grain(stuff("leaf", (.20, .46, .035), .38, coat=.12, sub=.4, sub_r=(.4, 1, .1), sub_scale=.05), 9, .6, .03, 5)
    lettuce(.40, 3, leaf)
    lettuce(.36, 9, leaf)
    red = stuff("tomato", (.72, .035, .012), .12, coat=1, sub=.3, sub_r=(1, .2, .1), sub_scale=.06)
    for i, (x, y) in enumerate([(-.42, -.42), (.44, -.40), (.0, .45), (-.02, -.50)]):
        o = lathe("tomato", [(0, 0), (.50, 0), (.525, .03), (.525, .07), (.50, .10), (0, .10)], red, 96, round_=.02)
        parts.append(turned(o, (r.uniform(-3, 3), r.uniform(-3, 3), 0), (x, y, .40 + i * .012)))
    patty(.50)
    cheese(.735, 28)
    patty(.76, 1.02)
    cheese(.985, 62)
    onion = stuff("onion", (.80, .70, .74), .15, glass=.35, coat=.5, sub=.3, sub_scale=.05)
    for i in range(9):
        q = r.uniform(.28, .46)
        o = lathe("onion", [(q, 0), (q + .035, 0), (q + .04, .06), (q - .005, .06)], onion, 80, close=True, round_=.01)
        parts.append(turned(o, (r.uniform(-7, 7), r.uniform(-7, 7), 0), (r.uniform(-.45, .45), r.uniform(-.5, .3), .985 + i * .006)))
    group(*parts, at=(X0, 0, .11), turn=(0, 0, 12), size=.90)
    board = grain(stuff("board", (.040, .020, .012), .35, coat=.4, coat_rough=.15), 3.5, .5, .02, 8, stretch=(.5, 9, 1), rough=.12)
    block("board", (30, 12, .2), board, at=(0, 1, 0)).location.z = 0
    r2 = np.random.default_rng(2)
    beads(np.column_stack([r2.normal(.8, 1.3, 260), r2.normal(-.9, .45, 260), np.full(260, .106)]), r2.uniform(.004, .013, 260), stuff("salt", (.92, .90, .86), .3, glass=.5), 6)
    wall(pool(512, 256, (.62, .09, .010), (.020, .003, .001), (.66, .52), .72), 4.4, (14, 8), -2.6, 1)
    lamp((-2.6, -2.6, 3.0), (X0, 0, .7), (1.2, 1.8), 130, (1, .93, .84))
    lamp((4.2, .6, 2.2), (X0, 0, .8), (.5, 2.6), 170, (1, .70, .42))
    lamp((-1.4, 1.8, 2.6), (X0, 0, .9), (.6, 2), 110, (1, .6, .35))
    lamp((1.0, -4.5, .9), (X0, 0, .7), (2.6, .9), 42, (1, .94, .86))
    camera((.0, -8, 1.25), (0, 0, .86), 74, 6, (X0, -.8, .7))


@scene
def icecream():
    stage((768, 768), 130, exposure=.12)
    cove(stuff("paper", (.13, .52, .62), .75), deep=3.0, bend=1.5, z=-1.9, high=9)
    r = np.random.default_rng(5)
    waf = grain(stuff("wafer", (.74, .36, .10), .6, sub=.15, sub_scale=.03), 30, .5, .01, 6)

    def cone(u, v):
        a = u * 2 * PI
        q = .035 + .56 * v
        z = -1.75 + 1.95 * v
        k = 11
        ridge = np.maximum(np.abs(np.sin(a * k / 2 + v * 11)) ** .5, 0) * np.abs(np.sin(a * k / 2 - v * 11)) ** .5
        q = q + .045 * (1 - ridge) ** 1.5
        return q * np.cos(a), q * np.sin(a), z
    sheet("cone", cone, 900, 500, waf)
    lathe("rim", [(.52, .12), (.62, .18), (.66, .24), (.63, .27), (.55, .24)], waf, 160, round_=.02)
    from scipy.ndimage import gaussian_filter

    def scoop(at, R, colour, seed, skirt=.16):
        """Pressed out of a spoon: smooth above with fine scrapes, ragged where it was cut off."""
        g = np.random.default_rng(seed)
        nz, na = 420, 900
        noise = sum(gaussian_filter(g.normal(size=(nz, na)), (s * .6, s * 1.5), mode=("nearest", "wrap")) * s * w for s, w in ((3, .5), (7, .9), (16, 1.0), (40, 1.2)))
        noise /= noise.std()
        lat = np.linspace(-1.02, PI / 2, nz)[:, None]
        a = np.linspace(0, 2 * PI, na, endpoint=False)[None]
        low = np.clip((-.05 - lat) / .55, 0, 1)
        rag = gaussian_filter(g.normal(size=(1, na)), (0, 9), mode="wrap")
        rag = rag / rag.std()
        q = R * (1 + (.012 + .030 * low) * noise + skirt * np.exp(-((lat + .62) / .20) ** 2) * (1 + .30 * rag))
        x, y, z = q * np.cos(lat) * np.cos(a), q * np.cos(lat) * np.sin(a), q * np.sin(lat) * .94
        v = np.stack([x, y, z], -1).reshape(-1, 3)
        i, j = np.meshgrid(np.arange(nz - 1), np.arange(na), indexing="ij")
        f = np.stack([i * na + j, i * na + (j + 1) % na, (i + 1) * na + (j + 1) % na, (i + 1) * na + j], -1).reshape(-1, 4)
        m = grain(stuff("ice", colour, .42, coat=.25, coat_rough=.2, sub=.35, sub_r=(1, .7, .6), sub_scale=.05), 55, .45, .008, 6)
        o = mesh("scoop", v, f, m)
        o.location = at
        return o, lambda b, l: Vector(at) + Vector((math.cos(l) * math.cos(b), math.cos(l) * math.sin(b), math.sin(l) * .94)) * R
    scoop((0, 0, .50), .66, (.93, .74, .40), 1)
    scoop((-.02, 0, 1.28), .62, (.90, .30, .38), 2)
    _, at = scoop((.03, 0, 2.02), .56, (.42, .66, .34), 3)
    # sauce over the top one, running down in tongues
    g = np.linspace(0, 2 * PI, 600)
    reach = -.05 + .30 * np.sin(g * 5 + .6) * np.sin(g * 2 + 1) + .18 * np.sin(g * 8)
    choc = stuff("sauce", (.075, .022, .008), .06, coat=1)
    def pour_(u, v):
        a = u * 2 * PI
        e = np.interp(a, g, reach)
        l = PI / 2 - v * (PI / 2 - e)
        th = .045 * (1 - v ** 8) + .035 * np.exp(-((v - .93) / .05) ** 2)
        q = .56 * (1.015 + .012 * np.sin(a * 3)) + th
        return .03 + q * np.cos(l) * np.cos(a), q * np.cos(l) * np.sin(a), 2.02 + q * np.sin(l) * .94
    sheet("sauce", pour_, 600, 160, choc)
    cols = [(.95, .16, .24), (.98, .70, .05), (.10, .55, .85), (.95, .95, .93), (.96, .40, .65), (.30, .75, .35)]
    ms = [stuff("bit", c, .35, coat=.4) for c in cols]
    for i in range(130):
        l, b = math.asin(r.uniform(.30, 1)), r.uniform(0, 2 * PI)
        p = Vector((.03, 0, 2.02)) + Vector((math.cos(l) * math.cos(b), math.cos(l) * math.sin(b), math.sin(l) * .94)) * .628
        o = lathe("bit", [(0, -.045), (.010, -.043), (.013, -.036), (.013, .036), (.010, .043), (0, .045)], ms[i % 6], 10)
        o.location, o.rotation_mode = p, "QUATERNION"
        n = Vector((math.cos(l) * math.cos(b), math.cos(l) * math.sin(b), math.sin(l)))
        t = n.cross(Vector((r.normal(), r.normal(), r.normal()))).normalized()
        o.rotation_quaternion = t.to_track_quat("Z", "Y")
    cherry = ball("cherry", .165, stuff("cherry", (.50, .004, .012), .05, coat=1, sub=.2, sub_r=(1, .1, .1), sub_scale=.05), (.02, -.04, 2.72), (1, 1, .94), 64)
    cord([(.02, -.04, 2.86), (.05, -.05, 3.02), (.14, -.06, 3.18), (.27, -.05, 3.28)], .013, stuff("stalk", (.16, .22, .03), .5))
    for k, turn in enumerate(((0, 24, 20), (0, 32, 28))):
        o = lathe("roll", [(.075, 0), (.085, 0), (.085, 1.15), (.075, 1.15)], waf, 48)
        turned(o, turn, (.22 + .10 * k, .22, 1.95))
    sun((1.3, 1.6, -1.5), 3.6, (1, .95, .88), 1.4)
    lamp((-3, -2.4, 3), (0, 0, .9), (1.4, 3), 150)
    lamp((3, -.4, 2.2), (0, 0, .9), (.5, 3), 110, (1, .88, .9))
    back((.60, .90, 1), .45)
    camera((0, -9.5, 1.5), (.12, 0, .72), 66, 8, (0, -.6, 1.2))


# ------------------------------------------------------------------------------------------------ to go to

def _heights(lat: float, lon: float, z: int = 13, n: int = 5):
    """Measured ground (Mapzen's terrain tiles, open data on AWS) round a place, in metres, and the size of one step."""
    X, Y = (lon + 180) / 360 * 2 ** z, (1 - math.asinh(math.tan(math.radians(lat))) / PI) / 2 * 2 ** z
    x0, y0 = int(X) - n // 2, int(Y) - n // 2
    rows = []
    for j in range(n):
        row = []
        for i in range(n):
            f = fetch(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x0 + i}/{y0 + j}.png", CACHE / "ground" / f"{z}-{x0 + i}-{y0 + j}.png")
            a = np.asarray(Image.open(f).convert("RGB")).astype(float)
            row.append(a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768)
        rows.append(np.hstack(row))
    step = 40075016.7 * math.cos(math.radians(lat)) / 2 ** z / 256
    return np.vstack(rows), step, ((X - x0) * 256, (Y - y0) * 256)


def haze(m, colour, reach: float, most: float = .9, strength: float = 1):
    """Air between us and it: the farther, the more it takes the colour of the sky."""
    n, l = m.node_tree.nodes, m.node_tree.links
    out = next(q for q in n if q.type == "OUTPUT_MATERIAL")
    was = out.inputs[0].links[0].from_socket
    c, e, x, a, b = n.new("ShaderNodeCameraData"), n.new("ShaderNodeEmission"), n.new("ShaderNodeMixShader"), n.new("ShaderNodeMath"), n.new("ShaderNodeMath")
    e.inputs[0].default_value, e.inputs[1].default_value = (*colour, 1), strength
    a.operation, a.inputs[1].default_value = "DIVIDE", -reach
    b.operation = "EXPONENT"
    k = n.new("ShaderNodeMapRange")
    k.inputs["From Min"].default_value, k.inputs["From Max"].default_value, k.inputs["To Min"].default_value, k.inputs["To Max"].default_value = 1, 0, 0, most
    l.new(c.outputs["View Distance"], a.inputs[0]); l.new(a.outputs[0], b.inputs[0]); l.new(b.outputs[0], k.inputs[0]); l.new(k.outputs[0], x.inputs[0]); l.new(was, x.inputs[1]); l.new(e.outputs[0], x.inputs[2]); l.new(x.outputs[0], out.inputs[0])
    return m


def fir(m_leaf, m_wood, h: float = 20, seed: int = 0):
    """A conifer for the middle distance: whorls of drooping boughs."""
    r = np.random.default_rng(seed)
    v, f = [], []
    n = 34
    for i in range(n):
        t = i / n
        R = h * .19 * (1 - t) ** .85 * r.uniform(.85, 1.1) + .15
        z = h * (.08 + .90 * t)
        for k in range(11):
            a = k * 2 * PI / 11 + i * 2.4 + r.normal(0, .12)
            L = R * r.uniform(.7, 1.15)
            w = L * .30
            c, s = math.cos(a), math.sin(a)
            b = len(v)
            for q, d, e in ((0, 0, .02), (.45, w, -.10), (.45, -w, -.10), (1, 0, -.38), (.8, w * .7, -.36), (.8, -w * .7, -.36)):
                v.append((c * L * q - s * d, s * L * q + c * d, z + e * L * r.uniform(.8, 1.2)))
            f += [(b, b + 1, b + 2), (b + 1, b + 4, b + 3), (b + 1, b + 3, b + 2), (b + 2, b + 3, b + 5)]
    o = mesh("fir", v, f, m_leaf, False)
    t = lathe("trunk", [(h * .012, 0), (h * .003, h * .9)], m_wood, 8)
    t.parent = o
    return o


def scatter(thing, points, sizes, seed: int = 0):
    r = np.random.default_rng(seed)
    for p, s in zip(points, sizes):
        o = thing.copy()
        bpy.context.collection.objects.link(o)
        o.location, o.scale, o.rotation_euler = p, (s * r.uniform(.8, 1.15), s * r.uniform(.8, 1.15), s), (0, 0, r.uniform(0, 6.3))


def _coach(W: int = 3600, H: int = 1000, nose: bool = False):
    """The skin of a carriage unrolled: from one foot over the roof to the other. Colour, and how smooth it is."""
    im, sm = Image.new("RGB", (W, H), (150, 14, 20)), Image.new("L", (W, H), 90)
    d, e = ImageDraw.Draw(im), ImageDraw.Draw(sm)
    for up in (0, 1):
        y = (lambda q: q * H) if not up else (lambda q: (1 - q) * H)
        box = lambda x0, q0, x1, q1: (x0, min(y(q0), y(q1)), x1, max(y(q0), y(q1)))
        d.rectangle(box(0, 0, W, .035), fill=(38, 38, 42))
        d.rectangle(box(0, .165, W, .176), fill=(236, 226, 204))
        d.rectangle(box(0, .345, W, .356), fill=(236, 226, 204))
        d.rectangle(box(0, .395, W, .5), fill=(190, 192, 196))
        for i in range(9):
            x0 = 330 + i * 330
            d.rounded_rectangle(box(x0, .195, x0 + 286, .325), 22, fill=(14, 19, 26))
            e.rounded_rectangle(box(x0, .195, x0 + 286, .325), 22, fill=0)
            d.rounded_rectangle(box(x0 + 14, .365, x0 + 272, .425), 16, fill=(24, 32, 42))  # the roof is glass there
            e.rounded_rectangle(box(x0 + 14, .365, x0 + 272, .425), 16, fill=0)
        for x0 in (90, W - 250):
            d.rectangle(box(x0, .05, x0 + 160, .345), outline=(70, 6, 10), width=6)
            d.rounded_rectangle(box(x0 + 34, .195, x0 + 126, .325), 16, fill=(14, 19, 26))
            e.rounded_rectangle(box(x0 + 34, .195, x0 + 126, .325), 16, fill=0)
    return im, sm


@scene
def train():
    """Red carriages on a stone viaduct, and measured mountains behind it."""
    stage((1152, 576), 90, exposure=.75, look="AgX - Punchy")
    lat, lon, look = 46.0125, 7.7350, math.radians(238)
    hgt, step, (cx, cy) = _heights(lat, lon)
    H, W = hgt.shape
    eye = 2130.
    # east is right on the map; we turn it so that we look along +y
    j, i = np.meshgrid(np.arange(0, H, 1), np.arange(0, W, 1), indexing="ij")
    E, N = (i - cx) * step, (cy - j) * step
    c, s = math.cos(look), math.sin(look)
    x, y = E * c - N * s, E * s + N * c
    z = hgt - eye
    r = np.random.default_rng(3)
    from scipy.ndimage import gaussian_filter
    rough = gaussian_filter(r.normal(size=hgt.shape), .8) * 28 + gaussian_filter(r.normal(size=hgt.shape), 3) * 40
    gz, gx = np.gradient(hgt, step)
    slope = np.hypot(gz, gx)
    z = z + rough * np.clip(slope - .35, 0, 1.2) * .5
    keep = (y > 330) & (np.abs(x) < y * .95 + 900)
    idx = np.full(hgt.shape, -1)
    idx[keep] = np.arange(keep.sum())
    q = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    q = q[(q >= 0).all(1)][:, ::-1]
    m = stuff("ground", (.2, .2, .2), .85)
    n, l = m.node_tree.nodes, m.node_tree.links
    g, sep, ns, no, no2, col = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeValToRGB")
    no.inputs["Scale"].default_value, no.inputs["Detail"].default_value = .0035, 9
    no2.inputs["Scale"].default_value, no2.inputs["Detail"].default_value = .02, 8
    l.new(g.outputs["Position"], sep.inputs[0]); l.new(g.outputs["Normal"], ns.inputs[0]); l.new(g.outputs["Position"], no.inputs["Vector"]); l.new(g.outputs["Position"], no2.inputs["Vector"])

    def step_(a, lo, hi):
        k = n.new("ShaderNodeMapRange")
        k.interpolation_type = "SMOOTHSTEP"
        k.inputs["From Min"].default_value, k.inputs["From Max"].default_value = lo, hi
        l.new(a, k.inputs[0])
        return k.outputs[0]

    def math_(op, a, b):
        k = n.new("ShaderNodeMath")
        k.operation = op
        for i_, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                k.inputs[i_].default_value = v
            else:
                l.new(v, k.inputs[i_])
        return k.outputs[0]

    def blend(f, a, b):
        k = n.new("ShaderNodeMix")
        k.data_type = "RGBA"
        l.new(f, k.inputs["Factor"])
        for sock, v in ((k.inputs[6], a), (k.inputs[7], b)):
            if isinstance(v, tuple):
                sock.default_value = (*v, 1)
            else:
                l.new(v, sock)
        return k.outputs[2]
    height = math_("ADD", sep.outputs[2], math_("MULTIPLY", math_("SUBTRACT", no.outputs[0], .5), 900))
    rock = blend(no2.outputs[0], (.060, .055, .054), (.27, .245, .22))
    meadow = blend(no2.outputs[0], (.045, .085, .012), (.15, .16, .030))
    low = blend(step_(height, 350, 700), meadow, rock)
    low = blend(step_(ns.outputs[2], .80, .66), low, rock)
    snow = math_("MULTIPLY", step_(height, 620, 1150), step_(math_("ADD", ns.outputs[2], math_("MULTIPLY", math_("SUBTRACT", no2.outputs[0], .5), .5)), .46, .66))
    l.new(blend(snow, low, (.86, .88, .92)), n["Principled BSDF"].inputs["Base Color"])
    bu = n.new("ShaderNodeBump")
    bu.inputs["Distance"].default_value, bu.inputs["Strength"].default_value = 30, 1
    l.new(no2.outputs[0], bu.inputs["Height"]); l.new(bu.outputs[0], n["Principled BSDF"].inputs["Normal"])
    air = (.36, .52, .80)
    haze(m, air, 26000, .85, .85)
    mesh("ground", np.stack([x, y, z], -1)[keep], q, m)
    # woods up to the line where they stop
    leaf, wood = haze(stuff("needles", (.018, .042, .014), .7), air, 26000, .85, .85), stuff("wood", (.06, .04, .025), .9)
    trees = [fir(leaf, wood, 21, k) for k in range(3)]
    for t in trees:
        t.location = (0, -5000, 0)
    u = (y > 340) & (y < 4200) & (np.abs(x) < y * .62 + 60) & (hgt < 2330) & (slope < 1.1)
    u &= gaussian_filter(r.normal(size=hgt.shape), 5) * 18 > -.35
    at = np.argwhere(u)
    want = 42000
    at = at[r.integers(0, len(at), want)]
    dj, di = r.uniform(-.5, .5, (2, want))
    E2, N2 = (at[:, 1] + di - cx) * step, (cy - at[:, 0] - dj) * step
    P = np.stack([E2 * c - N2 * s, E2 * s + N2 * c, z[at[:, 0], at[:, 1]] - 1], -1)
    near = r.random(want) < np.clip(1500 / P[:, 1], 0, 1) ** .7
    for k in range(3):
        sel = near & (np.arange(want) % 3 == k)
        scatter(trees[k], P[sel], r.uniform(.55, 1.15, sel.sum()), k)
    # the viaduct: a curve we stand outside of
    R, mid_ = 260., 118.
    way = lambda along, across, zz: ((R + across) * np.sin(along / R), mid_ + R - (R + across) * np.cos(along / R) + 0 * zz, zz)
    top = 6.0
    stone = stuff("stone", (.34, .30, .25), .9)
    tn, tl = stone.node_tree.nodes, stone.node_tree.links
    uv, br, nz, mx, bp = tn.new("ShaderNodeUVMap"), tn.new("ShaderNodeTexBrick"), tn.new("ShaderNodeTexNoise"), tn.new("ShaderNodeMix"), tn.new("ShaderNodeBump")
    br.inputs["Color1"].default_value, br.inputs["Color2"].default_value, br.inputs["Mortar"].default_value = (.36, .32, .27, 1), (.22, .195, .165, 1), (.13, .115, .10, 1)
    br.inputs["Scale"].default_value, br.inputs["Mortar Size"].default_value, br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value = 1, .035, 1.1, .5
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = .35, 8
    mx.data_type, mx.blend_type = "RGBA", "MULTIPLY"
    mx.inputs["Factor"].default_value = .7
    tl.new(uv.outputs[0], br.inputs["Vector"]); tl.new(uv.outputs[0], nz.inputs["Vector"]); tl.new(br.outputs[0], mx.inputs[6]); tl.new(nz.outputs[0], mx.inputs[7]); tl.new(mx.outputs[2], tn["Principled BSDF"].inputs["Base Color"])
    bp.inputs["Distance"].default_value, bp.inputs["Strength"].default_value = .05, .8
    tl.new(br.outputs[0], bp.inputs["Height"]); tl.new(bp.outputs[0], tn["Principled BSDF"].inputs["Normal"])
    bay, pier, half, foot = 13., 2.6, 2.4, -75.
    V, F, T = [], [], []

    def strip(a0, a1, t0, t1):
        """Two lines of points in (along, across, up) with their places on the wall."""
        b, k = len(V), len(a0)
        V.extend(list(zip(*way(*np.array(a0, float).T)))); V.extend(list(zip(*way(*np.array(a1, float).T))))
        T.extend(t0); T.extend(t1)
        F.extend((b + q_, b + q_ + 1, b + k + q_ + 1, b + k + q_) for q_ in range(k - 1))
    th = np.linspace(0, PI, 25)
    rad = (bay - pier) / 2
    crown = top - 1.9
    for b in range(-9, 10):
        m0 = b * bay
        xs, zs = m0 - rad * np.cos(th), crown - rad + rad * np.sin(th)
        for side in (-half, half):
            strip([(a, side, zz) for a, zz in zip(xs, zs)], [(a, side, top) for a in xs], [(a, zz) for a, zz in zip(xs, zs)], [(a, top) for a in xs])
            e = np.linspace(m0 + rad, m0 + rad + pier, 4)
            strip([(a, side * 1.0, foot) for a in e], [(a, side, top) for a in e], [(a, foot) for a in e], [(a, top) for a in e])
        strip([(a, -half, zz) for a, zz in zip(xs, zs)], [(a, half, zz) for a, zz in zip(xs, zs)], [(0, t_ * rad) for t_ in th], [(2 * half, t_ * rad) for t_ in th])
        for a in (m0 + rad, m0 + rad + pier):
            strip([(a, -half, foot), (a, -half, crown - rad)], [(a, half, foot), (a, half, crown - rad)], [(0, foot), (0, crown - rad)], [(2 * half, foot), (2 * half, crown - rad)])
    mesh("viaduct", V, F, stone, False, T)
    a = np.linspace(-130, 130, 200)
    V, F, T = [], [], []
    for (y0, z0), (y1, z1) in zip([(-2.9, 6.0), (-2.9, 6.45), (-2.6, 6.45), (-2.6, 7.35), (-2.25, 7.35), (-2.25, 6.5), (2.25, 6.5), (2.25, 7.35), (2.9, 7.35)], [(-2.9, 6.45), (-2.6, 6.45), (-2.6, 7.35), (-2.25, 7.35), (-2.25, 6.5), (2.25, 6.5), (2.25, 7.35), (2.9, 7.35), (2.9, 6.0)]):
        strip([(q_, y0, z0) for q_ in a], [(q_, y1, z1) for q_ in a], [(q_, z0 + y0) for q_ in a], [(q_, z1 + y1) for q_ in a])
    mesh("parapet", V, F, stone, False, T)
    # the train
    im, sm = _coach()
    paint = stuff("paint", (1, 1, 1), .3, coat=.6, coat_rough=.05)
    drawn(paint, linear(im))
    t = paint.node_tree
    k = t.nodes.new("ShaderNodeTexImage")
    k.image = picture(np.repeat(np.asarray(sm)[:, :, None] / 255., 3, 2), "smooth")
    k.image.colorspace_settings.name = "Non-Color"
    t.links.new(k.outputs[0], t.nodes["Principled BSDF"].inputs["Roughness"])
    dark, bogie = stuff("dark", (.012, .012, .014), .5), stuff("iron", (.05, .045, .04), .6, metal=.4)
    sect = [(-1.36, .75), (-1.42, 1.3), (-1.42, 2.5), (-1.30, 3.35), (-1.0, 3.75), (-.5, 3.92), (0, 3.96)]
    sect = np.array(sect + [(-p, zz) for p, zz in sect[-2::-1]])
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(sect, axis=0).T))])
    ps = np.linspace(0, run[-1], 60)
    sy, sz = np.interp(ps, run, sect[:, 0]), np.interp(ps, run, sect[:, 1])
    base = 6.55
    L, gap = 21., .9
    for n_ in range(6):
        a1 = 33.5 - n_ * (L + gap)  # its front end
        a0 = a1 - L
        u_, w_ = np.meshgrid(np.linspace(0, 1, 60), np.arange(60), indexing="ij")
        al = a0 + u_ * L
        k1 = np.clip((al - (a1 - 5.5)) / 5.5, 0, 1) if n_ == 0 else 0 * al  # the first runs out into a nose
        Y_, Z_ = sy[w_] * (1 - .42 * k1 ** 2.2), sz[w_]
        Z_ = .75 + (Z_ - .75) * (1 - .62 * k1 ** 2.0)
        P_ = np.stack(way(al, Y_, base + Z_), -1).reshape(-1, 3)
        uu = u_ if n_ else np.where(al < a1 - 5.5, u_, np.where(k1 < .25, .01, .012))
        o = mesh("coach", P_, [(q_ * 60 + e_, q_ * 60 + e_ + 1, (q_ + 1) * 60 + e_ + 1, (q_ + 1) * 60 + e_) for q_ in range(59) for e_ in range(59)] + [tuple(range(60)), tuple(range(59 * 60, 3600))], paint, True, np.stack([uu, w_ / 59], -1).reshape(-1, 2))
        for q_ in (.17, .83):
            for off in (-1.2, 1.2):
                for side in (-.95, .95):
                    p = way(np.float64(a0 + q_ * L + off), np.float64(side), np.float64(base + .46))
                    w0 = lathe("wheel", [(0, -.07), (.44, -.07), (.46, 0), (.44, .07), (0, .07)], bogie, 32)
                    w0.location, w0.rotation_euler = p, (PI / 2, 0, (a0 + q_ * L) / R)
            p = way(np.float64(a0 + q_ * L), np.float64(0), np.float64(base + .55))
            block("bogie", (3.6, 2.0, .4), bogie, .05, p).rotation_euler = (0, 0, (a0 + q_ * L) / R)
        p = way(np.float64(a0 - gap / 2), np.float64(0), np.float64(base + 2.2))
        block("bellows", (gap + .3, 2.3, 2.7), dark, 0, p).rotation_euler = (0, 0, (a0 - gap / 2) / R)
    # windscreen and lamps
    f_ = [(33.5 - d_, side, zz) for d_, side, zz in ((3.9, -.95, 3.05), (3.9, .95, 3.05), (1.6, .80, 2.05), (1.6, -.80, 2.05))]
    V = [way(np.float64(p), np.float64(q_), np.float64(base + zz + .06)) for p, q_, zz in f_]
    mesh("screen", V, [(0, 1, 2, 3)], stuff("screen", (.008, .012, .018), .02, coat=1), False)
    for side in (-.55, .55):
        ball("lamp", .16, stuff("beam", (1, .93, .78), glow=30), way(np.float64(33.35), np.float64(side), np.float64(base + 1.25)))
    for q_ in range(-10, 11, 2):  # masts and the wire
        p = np.array(way(np.float64(q_ * 13. + 6.5), np.float64(2.55), np.float64(7.3)))
        cord([p, p + [0, 0, 3], p + [0, 0, 6.6]], .09, bogie, res=2)
        e = np.array(way(np.float64(q_ * 13. + 6.5), np.float64(-.1), np.float64(13.1)))
        cord([p + [0, 0, 5.9], (p + [0, 0, 5.9] + e) / 2, e], .045, bogie, res=2)
    for zz in (12.55, 13.5):
        cord([way(np.float64(q_), np.float64(0), np.float64(zz)) for q_ in np.linspace(-130, 130, 40)], .018, dark, res=4)
    sky("kloofendal_48d_partly_cloudy_puresky", 357, .8, "4k", seen=True, sat=1.25)
    sun((-.80, .42, -.46), 6.5, (1, .88, .70), .6)
    camera((7, 22, 14.5), (8, 118, 23.5), 40).data.clip_end = 40000


def palm(at, h: float, seed: int, leaf, wood, lean=(.1, 0)):
    r = np.random.default_rng(seed)
    x, y, z = at
    pts = [(x + lean[0] * h * q ** 2, y + lean[1] * h * q ** 2, z + h * q) for q in np.linspace(0, 1, 9)]
    c = cord(pts, .15, wood)
    for i, p in enumerate(c.data.splines[0].points):
        p.radius = 1.35 - .6 * i / 8
    tip = np.array(pts[-1])
    v, f = [], []
    for k in range(26):
        a, e = k * 2.4 + r.normal(0, .1), r.uniform(-.35, 1.15)
        L = r.uniform(2.6, 3.4)
        out, d = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        s = np.linspace(0, 1, 34)
        ax = tip + out * (L * np.sin(math.cos(e) * s * 1.1))[:, None] * .95 + np.array([0, 0, 1]) * (L * (math.sin(e) * s - (.55 + .25 * math.cos(e)) * s ** 2.1))[:, None]
        for i in range(2, 33):
            for sg in (-1, 1):
                l_ = .75 * math.sin(PI * min(1, .12 + .9 * s[i])) ** .8
                g = ax[i + 1] - ax[i]
                g = g / np.linalg.norm(g)
                e_ = ax[i] + d * sg * l_ * .78 + g * l_ * .5 - np.array([0, 0, l_ * r.uniform(.25, .55)])
                b = len(v)
                v += [ax[i], ax[i] + g * .055, (ax[i] + e_) / 2 + g * .045 + [0, 0, .05], e_, (ax[i] + e_) / 2 - g * .01 + [0, 0, .05]]
                f.append((b, b + 1, b + 2, b + 3, b + 4))
        cord(ax[::5], .018, leaf, res=3)
    mesh("fronds", v, f, leaf, False)


@scene
def poolside():
    """An hotel's pool when the lamps come on."""
    stage((1152, 576), 150, exposure=.25, look="AgX - Punchy")
    sky("qwantani_dusk_2_puresky", 195, 1.0, "4k", seen=True, sat=1.35)
    r = np.random.default_rng(3)
    stone = grain(stuff("stone", (.46, .40, .33), .55, coat=.15, coat_rough=.3), 5, .15, .01, 8, rough=.12)
    x0, x1, y0, y1 = -9.5, 3.6, -1.2, 5.2
    # floor round the basin, in slabs
    for i in range(-12, 14):
        for j in range(-8, 5):
            X, Y = i * 1.2 + .6, j * 1.2
            if x0 - .2 < X - .6 and X + .6 < x1 + .2 and Y + .6 > y0 + .1:
                continue
            block("slab", (1.19, 1.19, .1), stone, .006, (X, Y - .05, -.05), 2)
    tile = stuff("tile", (.10, .52, .60), .25, coat=.5)
    n, l = tile.node_tree.nodes, tile.node_tree.links
    co, br = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeTexBrick")
    br.offset, br.inputs["Scale"].default_value = 0, 6
    br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value, br.inputs["Mortar Size"].default_value = .5, .5, .02
    br.inputs["Color1"].default_value, br.inputs["Color2"].default_value, br.inputs["Mortar"].default_value = (.05, .46, .56, 1), (.10, .60, .66, 1), (.30, .62, .64, 1)
    l.new(co.outputs["Object"], br.inputs["Vector"]); l.new(br.outputs[0], n["Principled BSDF"].inputs["Base Color"])
    d = 1.35
    mesh("basin", [(x0, y0, -.02), (x1, y0, -.02), (x1, y1, -.02), (x0, y1, -.02), (x0, y0, -d), (x1, y0, -d), (x1, y1, -d), (x0, y1, -d)], [(4, 5, 6, 7), (0, 4, 7, 3), (1, 2, 6, 5), (0, 1, 5, 4), (3, 7, 6, 2)], tile, False)
    m = pane(.0, (.62, .93, .97), 1.33)
    n, l = m.node_tree.nodes, m.node_tree.links
    co, a, b, bu = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMapping"), n.new("ShaderNodeBump")
    b.inputs["Scale"].default_value = (1, 1.6, 1)
    a.inputs["Scale"].default_value, a.inputs["Detail"].default_value = 1.6, 3
    bu.inputs["Distance"].default_value, bu.inputs["Strength"].default_value = .06, .55
    l.new(co.outputs["Object"], b.inputs[0]); l.new(b.outputs[0], a.inputs["Vector"]); l.new(a.outputs[0], bu.inputs["Height"])
    for q in n:
        if q.type in ("BSDF_GLOSSY", "FRESNEL"):
            l.new(bu.outputs[0], q.inputs["Normal"])
    mesh("water", [(x0, y0, -.05), (x1, y0, -.05), (x1, y1 + .02, -.05), (x0, y1 + .02, -.05)], [(0, 1, 2, 3)], m, False)
    for x in np.linspace(x0 + 1.2, x1 - 1.2, 5):  # lamps under water, along our side and the far one
        for o in (lamp((x, y0 + .06, -.75), (x, y1, -1.0), (.5, .3), 95, (.72, .97, 1), spread=150), lamp((x, y1 - .06, -.75), (x, y0, -1.1), (.5, .3), 55, (.72, .97, 1), spread=150)):
            o.visible_glossy = False
    # beyond its edge, the sea
    sea = stuff("sea", (.006, .018, .035), .07, spec=.6)
    grain(sea, .9, .35, .25, 5, (1, 3, 1))
    mesh("sea", [(-900, y1 + .4, -26), (900, y1 + .4, -26), (900, 1400, -26), (-900, 1400, -26)], [(0, 1, 2, 3)], sea)
    mesh("rim", [(x0, y1, -.045), (x1, y1, -.045), (x1, y1 + .25, -.06), (x0, y1 + .25, -.06)], [(0, 1, 2, 3)], tile)
    hill = haze(stuff("hill", (.02, .025, .035), 1), (.30, .24, .36), 900, .8, .32)
    for x, y, w, h, sd in ((-330, 900, 420, 90, 1), (260, 1100, 520, 120, 2), (-60, 1300, 420, 60, 3)):
        no = noise2(sd, 16, .6, 6)
        t = np.linspace(-1, 1, 200)
        e = np.maximum(h * (1 - t ** 2) * (.75 + .22 * no(t, t * 0 + sd)), 0)
        mesh("hill", [(x + w * q, y, -26) for q in t] + [(x + w * q, y, -26 + k) for q, k in zip(t, e)], [(i, i + 1, i + 201, i + 200) for i in range(199)], hill)
    # beds to lie on
    teak, soft, towel = grain(stuff("teak", (.30, .14, .055), .45), 3, .4, .006, 6, (1, 14, 14)), grain(stuff("cushion", (.80, .76, .68), .9, sheen=.3), 260, .25, .003), grain(stuff("towel", (.02, .30, .36), 1, sheen=.5), 200, .5, .004)
    white = stuff("white", (.80, .78, .74), .6)

    def bed(x, y, turn, up=38, cloth=False):
        parts = [block("rail", (.06, 1.95, .09), teak, .01, (s * .33, 0, .27)) for s in (-1, 1)] + [block("leg", (.06, .06, .27), teak, .008, (s * .33, q, .135)) for s in (-1, 1) for q in (-.85, .8)]
        parts += [block("slat", (.62, .07, .02), teak, .004, (0, q, .30)) for q in np.linspace(-.92, .30, 13)]
        parts.append(block("seat", (.64, 1.28, .11), soft, .045, (0, -.32, .375)))
        back_ = group(block("back", (.64, .80, .11), soft, .045, (0, .40, .055)), block("roll", (.50, .20, .13), soft, .06, (0, .66, .15)), block("frame", (.66, .78, .03), teak, .008, (0, .40, -.015)), at=(0, .30, .33), turn=(up, 0, 0))
        parts.append(back_)
        if cloth:
            parts.append(sheet("towel", lambda u, v: ((u - .5) * .56 + .02 * np.sin(v * 9), -.95 + .62 * v, .441 - .32 * np.clip((.16 - v) / .16, 0, 1) ** 1.3 + .006 * np.sin(u * 21 + v * 8)), 40, 60, towel))
        group(*parts, at=(x, y, 0), turn=(0, 0, turn))
    bed(-2.9, -2.35, -12, cloth=True)
    bed(-1.35, -2.45, -8)
    bed(2.4, -2.5, 10, 52, True)
    ball("stool", .24, white, (-2.12, -2.3, .20), (1, 1, .85))
    lathe("glass", [(0, .40), (.03, .40), (.045, .56), (.043, .56), (.028, .415), (0, .415)], pane(ior=1.45), 48).location = (-2.16, -2.34, 0)
    lathe("juice", [(0, .418), (.027, .418), (.038, .52), (0, .52)], stuff("juice", (.95, .28, .03), .1, glass=.5), 48).location = (-2.16, -2.34, 0)
    # a sunshade, and lanterns on the floor
    canvas = stuff("canvas", (.82, .74, .60), .8, sub=.2, sub_scale=.02)
    def shade(x, y, R=1.55):
        k = 8
        u = np.linspace(0, 2 * PI, k * 12 + 1)
        rows = []
        for q in np.linspace(0, 1, 14):
            sag = 1 - .055 * q * (1 - np.abs(np.cos(u * k / 2)))
            rows.append(np.column_stack([R * q * sag * np.cos(u), R * q * sag * np.sin(u), 2.55 - .52 * q ** 1.15 - .03 * q * (1 - np.abs(np.cos(u * k / 2)))]))
        w = len(u)
        mesh("shade", np.concatenate(rows) + [x, y, 0], [(i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j) for i in range(13) for j in range(w - 1)], canvas)
        lathe("pole", [(.025, 0), (.025, 2.6), (0, 2.64)], teak, 24).location = (x, y, 0)
        lathe("foot", [(0, 0), (.27, 0), (.27, .07), (.03, .09)], stone, 48).location = (x, y, 0)
        lamp((x, y, 2.0), (x, y, 3), (.25, .25), 9, (1, .70, .36))
    shade(-2.1, -1.75)
    flame = stuff("flame", (1, .55, .16), glow=26)
    for x, y, s in ((-4.1, -2.0, 1), (-4.5, -2.25, .7), (.9, -1.75, 1), (1.25, -1.95, .7), (3.9, -1.2, 1), (-6.0, -1.7, .85)):
        h = .46 * s
        for a_, b_ in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
            block("post", (.018, .018, h), teak, 0, (x + a_ * .13 * s, y + b_ * .13 * s, h / 2))
        for z in (.01, h):
            block("plate", (.30 * s, .30 * s, .02), teak, .003, (x, y, z))
        lathe("candle", [(0, .02), (.045 * s, .02), (.045 * s, .17 * s), (0, .17 * s)], stuff("wax", (.9, .8, .62), .5, sub=.5, sub_scale=.03, glow=.6), 32).location = (x, y, 0)
        ball("flame", .017 * s, flame, (x, y, .21 * s), (1, 1, 2.2), 12)
        lamp((x, y, .26 * s), (x, y - 1, .1), (.05, .05), 5, (1, .62, .26))
    # the hotel, to the right: rooms with their lamps on
    plaster, frame = stuff("plaster", (.62, .55, .47), .85), stuff("frame", (.02, .018, .016), .4)
    wood = grain(stuff("wood", (.24, .11, .05), .5), 2, .4, .01, 6, (8, 8, .6))
    hx = 4.6
    for fl in range(2):
        z = fl * 3.1
        block("floor", (8, 12, .30), plaster, .02, (hx + 4, 1.4, z + 3.0))
        block("end", (8, .3, 3.1), plaster, .01, (hx + 4.2, 7.2, z + 1.5))
        block("back", (.2, 12, 3.1), wood, 0, (hx + 5, 1.4, z + 1.5))
        for k in range(4):
            y = -3.6 + k * 3.0
            block("fin", (2.6, .16, 2.9), plaster, .01, (hx + 1.6, y, z + 1.45))
            block("jamb", (.06, .06, 2.7), frame, 0, (hx + 1.1, y + 1.5, z + 1.35))
            block("bed", (2.0, 1.8, .5), white, .08, (hx + 3.9, y + 1.5, z + .30))
            sheet("curtain", lambda u, v, y=y, z=z: (hx + 1.25 + .06 * np.sin(u * 40), y + .15 + u * .75, z + .05 + v * 2.75), 160, 4, stuff("curtain", (.75, .66, .54), .9, sub=.2, sub_scale=.02))
            lamp((hx + 3.2, y + 1.5, z + 2.7), (hx + 3.0, y + 1.5, z), (1.6, 1.6), 260, (1, .60, .28))
            block("rail", (.05, 2.8, .05), frame, 0, (hx + .3, y + 1.5, z + 1.05)) if fl else None
    leaf, trunk = stuff("frond", (.035, .075, .02), .45, sheen=.1), grain(stuff("trunk", (.16, .11, .07), .9), 8, 1, .03, 5, (1, 1, 6))
    palm((-7.4, 6.8, -.6), 6.2, 1, leaf, trunk, (.10, 0))
    palm((-9.2, 5.0, -.4), 4.7, 2, leaf, trunk, (-.08, 0))
    palm((3.2, 7.6, -.6), 7.4, 3, leaf, trunk, (-.12, 0))
    lamp((-7.4, 5.9, .1), (-7.3, 6.8, 5), (.3, .3), 150, (1, .72, .40), spread=70)
    lamp((3.2, 6.7, .1), (2.9, 7.6, 6), (.3, .3), 170, (1, .72, .40), spread=70)
    lamp((-3, -8, 4), (-1.5, -2, 0), (4, 2), 60, (.55, .62, 1))
    camera((-1.9, -8.4, 2.15), (-.75, 3, 1.15), 30, 5.6, (-2, -2.2, .4))


@scene
def windowseat():
    """Three windows of an aeroplane, the sun going down outside."""
    stage((1152, 576), 130, exposure=.45, look="AgX - Punchy")
    sky("belfast_sunset_puresky", 204, .42, "8k", seen=True, sat=1.9)
    s = .0075
    x, y, z = np.meshgrid(np.arange(-1.65, 1.65, s, dtype=np.float32), np.arange(-.03, .16, s, dtype=np.float32), np.arange(-.80, .86, s, dtype=np.float32), indexing="ij")
    pitch, w, h = .86, .205, .300
    px = (x + pitch * 1.5) % pitch - pitch / 2 + 0
    flare = .085 * np.clip((.13 - y) / .13, 0, 1) ** 1.7  # the reveal opens toward the cabin
    hole = ((np.abs(px) / (w + flare)) ** 3.0 + (np.abs(z) / (h + flare)) ** 3.0) ** (1 / 3.0) - 1
    field = smax(np.maximum(-y + .012 - .012 * np.clip((.30 - hole) / .08, 0, 1), y - .145), -hole * .24, .014)
    cut = np.minimum(np.abs(px - pitch / 2), np.abs(px + pitch / 2)) - .0035  # where one panel ends
    field = np.maximum(field, np.where(y < .02, .004 - cut, -1))
    shell = grain(stuff("shell", (.74, .66, .57), .52, sub=.05), 420, .12, .0012, 3)
    solid(field, (-1.65, -.03, -.80), s, shell, "shell", 4)
    glass = pane(.0, (.97, .98, 1), 1.25)
    seal = stuff("seal", (.05, .05, .055), .6)
    t = np.linspace(0, 2 * PI, 121)
    e = lambda k: (np.sign(np.cos(t)) * np.abs(np.cos(t)) ** (2 / 3) * k, np.sign(np.sin(t)) * np.abs(np.sin(t)) ** (2 / 3) * k)
    blind = grain(stuff("blind", (.72, .70, .67), .5), 300, .1, .001)
    for i in (-1, 0, 1):
        X = i * pitch
        cx, sz = e(1)
        mesh("pane", [(X + a * w * 1.02, .118, b * h * 1.02) for a, b in zip(cx[:-1], sz[:-1])], [tuple(range(120))], glass, False)
        cord([(X + a * w * 1.0, .116, b * h * 1.0) for a, b in zip(cx[:-1], sz[:-1])], .008, seal, True, 2)
        down = (.36, .10, .23)[i + 1] * h * 2
        zb = h - down
        mesh("blind", [(X - w * 1.05, .100, zb), (X + w * 1.05, .100, zb), (X + w * 1.05, .100, h * 1.05), (X - w * 1.05, .100, h * 1.05)], [(0, 1, 2, 3)], blind, False)
        block("lip", (w * 2.02, .020, .026), blind, .008, (X, .092, zb))
        block("grip", (.10, .016, .012), blind, .005, (X, .080, zb + .002))
        lathe("hole", [(0, 0), (.0035, 0)], stuff("dark", (.01, .01, .01), .8), 16).rotation_euler = (0, 0, 0)
    # the wing, beyond the panes: swept back, its end turned up
    skin = stuff("skin", (.62, .64, .68), .24, metal=.55, coat=.3)
    line = stuff("line", (.02, .022, .028), .6)
    n_, m_ = 90, 60
    q = np.linspace(0, 1, n_)
    span = np.interp(q, [0, .86, .94, 1], [2, 17.2, 18.6, 19.0])
    rise = np.interp(q, [0, .86, .92, .96, 1], [-3.05, -1.55, -1.28, -.60, .75])
    rise = np.convolve(np.pad(rise, 4, "edge"), np.ones(9) / 9, "valid")
    chord = np.interp(q, [0, .30, .86, 1], [7.4, 4.3, 1.75, .75])
    lead = np.interp(q, [0, .86, 1], [4.6, -3.2, -4.6])
    a = np.linspace(0, 2 * PI, m_, endpoint=False)
    c_ = .5 + .5 * np.cos(a)
    th = .62 * (.2969 * np.sqrt(c_) - .126 * c_ - .3516 * c_ ** 2 + .2843 * c_ ** 3 - .1036 * c_ ** 4) * np.sign(np.sin(a) + 1e-9)
    V = np.stack([lead[:, None] - chord[:, None] * c_, np.repeat(span[:, None], m_, 1), rise[:, None] + chord[:, None] * th], -1)
    F = [(i * m_ + j, i * m_ + (j + 1) % m_, (i + 1) * m_ + (j + 1) % m_, (i + 1) * m_ + j) for i in range(n_ - 1) for j in range(m_)] + [tuple(range((n_ - 1) * m_, n_ * m_))]
    mesh("wing", V.reshape(-1, 3), F, skin)
    up = lambda i, k: Vector((lead[i] - chord[i] * k, span[i], rise[i] + chord[i] * .62 * (.2969 * math.sqrt(k) - .126 * k - .3516 * k * k + .2843 * k ** 3 - .1036 * k ** 4) + .012))
    for k in (.10, .72):
        cord([up(i, k) for i in range(2, 74, 6)], .012, line)
    for i in (14, 30, 46, 60):
        cord([up(i, k) for k in (.72, .80, .90, .99)], .010, line)
        fair = ball("fairing", .20, skin, tuple(up(i, .98) - Vector((0, 0, .16))), (3.2, .6, .7), 32)
    for i in (20, 38, 55):
        cord([up(i, k) for k in (.12, .4, .7)], .006, line)
    ball("light", .05, stuff("red", (1, .03, .01), glow=60), (lead[-1] - .3, 19.0, rise[-1] + .05))
    sun((.27, -1, -.085), 7, (1, .50, .20), .8)
    lamp((0, -2.6, 1.6), (0, 0, 0), (3, 1), 62, (1, .74, .50))
    camera((.34, -1.72, .06), (.02, 0, -.065), 32, 16, (0, .10, 0)).data.clip_end = 40000


@scene
def balloons():
    stage((512, 1024), 110, exposure=.35, look="AgX - Punchy")
    sky("kiara_1_dawn", 168, 1.0, "8k", seen=True, sat=1.25)
    r = np.random.default_rng(5)
    cols = dict(red=(.66, .02, .025), gold=(.90, .42, .02), cream=(.88, .80, .62), navy=(.02, .045, .20), teal=(.01, .30, .34), coral=(.90, .18, .08), plum=(.24, .03, .20), sky_=(.12, .38, .68))
    rope, wick = stuff("rope", (.05, .04, .03), .8), grain(stuff("wicker", (.30, .15, .055), .7), 26, 1, .02, 2, (1, 1, 3), kind="voronoi")

    def balloon(at, size, look, lit_=True, seed=0):
        g = 24
        W, H = 1440, 1200
        im = Image.new("RGB", (W, H))
        d = ImageDraw.Draw(im)
        kind, *cs = look
        c = [tuple(int(255 * v ** (1 / 2.2)) for v in cols[k]) for k in cs]
        for i in range(g):
            for j in range(40):
                k = {"gores": i % len(c), "spiral": (i + j // 2) % len(c), "bands": (0 if j < 10 else 1 if j < 15 else 2 if j < 22 else 1 if j < 27 else 0) % len(c), "zig": ((j + (i % 4 if i % 4 < 3 else 1) * 3) // 7) % len(c), "check": (i // 2 + j // 5) % len(c)}[kind]
                d.rectangle((i * W / g, H - (j + 1) * H / 40, (i + 1) * W / g, H - j * H / 40), fill=c[k])
        for i in range(g):
            d.line([(i * W / g, 0), (i * W / g, H)], fill=(40, 30, 30), width=2)
        for j in range(0, 40, 2):
            d.line([(0, j * H / 40), (W, j * H / 40)], fill=tuple([60] * 3), width=1)
        cloth = stuff("cloth", (1, 1, 1), .45, sheen=.2)
        tx = drawn(cloth, linear(im))
        n, l = cloth.node_tree.nodes, cloth.node_tree.links
        b, o_ = n["Principled BSDF"], n["Material Output"]
        tr, mx = n.new("ShaderNodeBsdfTranslucent"), n.new("ShaderNodeMixShader")
        l.new(tx.outputs[0], tr.inputs[0])
        mx.inputs[0].default_value = .38
        l.new(b.outputs[0], mx.inputs[1]); l.new(tr.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], o_.inputs[0])
        def env(u, v):
            t = v * 2.55  # from the crown down to the mouth
            R = np.where(t < 1.72, np.sin(np.minimum(t, 1.72) * .955), 0)
            R = np.interp(v, [0, .06, .14, .24, .36, .48, .60, .72, .84, .94, 1], [0, .22, .48, .73, .92, 1.0, .965, .80, .53, .29, .20])
            Z = np.interp(v, [0, .06, .14, .24, .36, .48, .60, .72, .84, .94, 1], [1.02, .995, .90, .70, .40, .06, -.32, -.70, -1.08, -1.36, -1.50])
            a_ = u * 2 * PI
            q = np.abs(np.sin(a_ * g / 2))
            R = R * (1 + .032 * q ** .7 * np.clip(v * 8, 0, 1) * np.clip((1.1 - v) * 3, 0, 1))
            pull = .006 * np.sin(v * 130) * (1 - q) * np.clip((v - .5) * 3, 0, 1)
            return R * np.cos(a_) * (1 + pull), R * np.sin(a_) * (1 + pull), Z
        v_ = np.linspace(0, 1, 11)
        o = sheet("envelope", env, 481, 150, cloth)
        sm = o.modifiers.new("s", "SMOOTH")
        sm.factor, sm.iterations = .5, 6
        parts = [o]
        for a_ in np.linspace(0, 2 * PI, 9)[:-1]:
            parts.append(cord([(.20 * math.cos(a_), .20 * math.sin(a_), -1.49), (.10 * np.sign(math.cos(a_ + .2)), .08 * np.sign(math.sin(a_ + .2)), -1.86)], .0022, rope, res=2))
        parts.append(block("basket", (.20, .16, .145), wick, .018, (0, 0, -1.93)))
        parts.append(block("rim", (.212, .172, .02), stuff("hide", (.12, .05, .02), .5), .008, (0, 0, -1.86)))
        parts.append(block("burner", (.07, .05, .03), rope, .004, (0, 0, -1.72)))
        if lit_:
            f = ball("flame", .017, stuff("flame", (1, .42, .10), glow=9), (0, 0, -1.60), (.8, .8, 4.2), 16)
            parts.append(f)
            d_ = bpy.data.lights.new("fire", "POINT")
            d_.energy, d_.color, d_.shadow_soft_size = 28 * size ** 2, (1, .62, .28), .05 * size
            o2 = bpy.data.objects.new("fire", d_)
            bpy.context.collection.objects.link(o2)
            o2.location = (0, 0, -1.2)
            parts.append(o2)
        return group(*parts, at=at, turn=(r.uniform(-2, 2), r.uniform(-2, 2), r.uniform(0, 360)), size=size)
    balloon((-.9, 40, 10.2), 6.4, ("spiral", "red", "gold", "cream", "navy"))
    balloon((8.6, 72, 3.2), 6.3, ("zig", "teal", "cream", "coral"))
    balloon((-10.5, 96, .2), 6.0, ("gores", "gold", "plum"), False)
    balloon((2.0, 150, .6), 6.4, ("bands", "coral", "cream", "sky_"))
    balloon((19.5, 170, 13.0), 6.2, ("check", "navy", "gold"), False)
    balloon((-20.0, 190, 14.2), 6.3, ("gores", "red", "cream"), False)
    balloon((-7.0, 260, -1.0), 6.1, ("spiral", "teal", "gold"), False)
    balloon((22.0, 300, 1.0), 6.2, ("gores", "plum", "coral", "cream"), False)
    sun((-.55, -.80, -.16), 2.6, (1, .64, .46), 1)
    lamp((-14, 16, 14), (-1, 40, 9), (10, 10), 5200, (.75, .72, 1))
    camera((0, 0, 1.6), (0, 40, 7.0), 45)


# ------------------------------------------------------------------------------------------------ fashion, beauty

@scene
def handbag():
    stage((512, 1024), 140, exposure=.1)
    cove(stuff("paper", (.62, .30, .10), .75), deep=2.4, bend=1.0)
    arch = stuff("arch", (.74, .39, .15), .8)
    block("step", (2.1, 1.7, .62), arch, .015, (.0, .30, .31))
    lathe("drum", [(0, 0), (.52, 0), (.52, .30), (0, .30)], arch, 128, round_=.01).location = (-.98, -.95, 0)
    leather = grain(stuff("leather", (.030, .125, .075), .34, coat=.22, coat_rough=.25), 105, .22, .004, 3, kind="voronoi")
    edge = stuff("edge", (.015, .055, .035), .5)
    gold = stuff("gold", (.92, .64, .28), .13, metal=1)
    thread = stuff("thread", (.62, .56, .40), .8)
    # the body: soft, wider at its foot, sinking a little between its corners
    s = .0085
    x, y, z = np.meshgrid(np.arange(-.80, .80, s, dtype=np.float32), np.arange(-.36, .36, s, dtype=np.float32), np.arange(-.03, 1.06, s, dtype=np.float32), indexing="ij")
    k = np.clip(z / .98, 0, 1)
    w = .70 - .06 * k + .012 * np.sin(k * PI)
    d = .275 - .165 * k ** 1.25 + .018 * np.cos(x / .7 * PI / 2) * np.sin(k * PI)
    hh = .98 - .030 * np.cos(x / .7 * PI / 2)
    body = smax(smax(np.abs(x) - w, np.abs(y) - d, .07), smax(z - hh, -z, .03), .05)
    parts = [solid(body, (-.80, -.36, -.03), s, leather, "body", 4)]
    # the flap: over the top and down in front, its lower edge a long curve
    def flap(u, v):
        X = (u - .5) * 1.27
        c = np.sqrt(np.clip(1 - (np.abs(u - .5) * 2) ** 3.2, 0, 1))
        long_ = .10 + .52 * c
        t = v * (.23 + long_)
        over = np.clip(t / .23, 0, 1)
        down = np.maximum(t - .23, 0)
        top = 1.000 - .030 * np.cos(X / .7 * PI / 2)
        Y = np.where(t < .23, .115 - .23 * over, -.115)
        Z = np.where(t < .23, top + .030 * np.sin(over * PI), top - down)
        kz = np.clip(Z / .98, 0, 1)
        Y = np.where(t < .23, Y, -(.275 - .165 * kz ** 1.25 + .018 * np.cos(X / .7 * PI / 2) * np.sin(kz * PI)) - .030)
        return X, Y, Z
    o = sheet("flap", flap, 180, 150, leather)
    m = o.modifiers.new("s", "SOLIDIFY")
    m.thickness, m.offset = .026, 1
    sm = o.modifiers.new("m", "SMOOTH")
    sm.factor, sm.iterations = .5, 6
    parts.append(o)
    pt = lambda u, v: Vector([float(q) for q in flap(np.float64(u), np.float64(v))])
    for u in np.linspace(.03, .97, 74):  # stitches along its edge
        a, b = pt(u, .955), pt(min(u + .0085, .985), .955)
        parts.append(cord([a + Vector((0, -.030, 0)), (a + b) / 2 + Vector((0, -.036, 0)), b + Vector((0, -.030, 0))], .0042, thread, res=2))
    # its lock: a gold bar turned through a plate
    f = pt(.5, .84)
    parts.append(slab("plate", .20, .125, .018, .055, gold, .005, 20, tuple(f + Vector((0, -.040, 0)))))
    parts.append(slab("turn", .115, .036, .030, .017, gold, .006, 20, tuple(f + Vector((0, -.066, 0)))))
    for x_ in (-.58, .58):  # the rings and the handle
        t = np.linspace(0, 2 * PI, 40, endpoint=False)
        parts.append(cord([(x_, -.0 + .062 * math.cos(q), .985 + .062 * math.sin(q)) for q in t], .011, gold, True, 3))
        parts.append(block("tab", (.085, .05, .13), leather, .014, (x_, 0, .93)))
    a = np.linspace(0, PI, 40)
    han = cord([(-.58 * math.cos(q) * (1 + .06 * math.sin(q)), -.02, 1.04 + .50 * math.sin(q) ** .85) for q in a], .034, leather, res=8)
    parts.append(han)
    # a chain, let fall over the front of the step
    pts = np.array([(.58, -.02, 1.00), (.80, -.10, .92), (.93, -.30, .52), (.92, -.44, .16), (.80, -.52, .03), (.52, -.53, .015), (.28, -.50, .012), (.12, -.56, .010), (.02, -.63, -.16), (-.06, -.64, -.40), (-.20, -.64, -.50), (-.34, -.635, -.34), (-.42, -.62, -.10), (-.50, -.52, .012), (-.64, -.36, .015), (-.78, -.16, .06), (-.76, -.05, .50), (-.60, -.02, .98)])
    from scipy.interpolate import splprep, splev
    tck, _ = splprep(pts.T, s=.0005)
    fine = np.array(splev(np.linspace(0, 1, 3000), tck)).T
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    t = np.linspace(0, 2 * PI, 20, endpoint=False)
    link = cord([(.0375 * math.cos(q), .019 * math.sin(q), 0) for q in t], .0068, gold, True, 3)
    link.location = (0, 0, -40)
    for i, q in enumerate(np.arange(0, run[-1], .046)):
        p = np.array([np.interp(q, run, fine[:, c]) for c in range(3)])
        e = np.array([np.interp(q + .02, run, fine[:, c]) for c in range(3)]) - p
        o = link.copy()
        bpy.context.collection.objects.link(o)
        o.location, o.rotation_mode = p, "QUATERNION"
        o.rotation_quaternion = Vector(e).to_track_quat("X", "Z") @ Quaternion((1, 0, 0), PI / 2 * (i % 2) + .3)
        parts.append(o)
    group(*parts, at=(.0, -.0, .625), turn=(0, 0, -14), size=1.0)
    # leaves let their shadow fall on the wall
    leaf, wood = stuff("frond", (.03, .06, .02), .6), stuff("w", (.1, .08, .05), .9)
    palm((-4.6, -3.6, .4), 3.4, 4, leaf, wood, (.02, 0))
    sun((1.25, 1.10, -.78), 4.8, (1, .86, .68), .7)
    lamp((-2.6, -3.4, 2.6), (0, 0, 1), (1.6, 2.6), 90)
    lamp((2.8, -1.2, 2.0), (0, 0, 1), (.5, 2.8), 70, (1, .9, .78))
    back((1, .72, .5), .40)
    camera((.25, -9, 2.0), (.0, 0, 1.36), 92, 9, (0, -.4, 1.1))


@scene
def serum():
    """A dropper bottle standing in shallow water."""
    stage((512, 1024), 190, exposure=.2)
    glass, oil = stuff("glass", (.99, .99, .99), 0, glass=1, ior=1.5), stuff("oil", (1.0, .60, .30), 0, glass=1, ior=1.42 / 1.5)
    steel, rubber = stuff("collar", (.93, .72, .55), .12, metal=1), stuff("bulb", (.90, .86, .82), .38, coat=.25, sub=.2, sub_scale=.03)
    lathe("bottle", [(0, 0), (.42, 0), (.44, .02), (.44, 1.10), (.40, 1.22), (.20, 1.32), (.19, 1.42), (0, 1.42)], glass, 192, round_=.05)
    lathe("oil", [(0, .09), (.355, .09), (.365, .11), (.365, .92), (0, .92)], oil, 160, round_=.03)
    lathe("air", [(0, .925), (.365, .925), (.365, 1.08), (.33, 1.16), (.15, 1.26), (0, 1.26)], stuff("air", (1, 1, 1), 0, glass=1, ior=1 / 1.5), 160, round_=.03)
    lathe("collar", [(0, 1.36), (.235, 1.36), (.235, 1.66), (.215, 1.69), (0, 1.69)], steel, 128, round_=.012)
    lathe("bulb", [(0, 1.66), (.15, 1.66), (.155, 1.80), (.15, 2.02), (.10, 2.13), (0, 2.15)], rubber, 96, round_=.05)
    pip = lathe("pipette", [(.030, .22), (.040, .34), (.040, 1.30)], stuff("pipette", (.98, .98, .98), .02, glass=1, ior=1.08), 40)
    white = stuff("print", (.98, .97, .95), .5)
    for text, size_, z in (("pétalle", .165, .74), ("face serum", .062, .60), ("30 ml", .046, .22)):
        word(text, "jost/Jost[wght].ttf", size_, white, (0, -.452, z), deep=.0006)
    # water, and the rings that a drop has made in it
    wave = noise2(4, 16, .3, 1.2)
    def pond(u, v):
        X, Y = (u - .5) * 9, (v - .38) * 9
        d, e = np.hypot(X + .1, Y + .05), np.hypot(X - .95, Y + 1.15)
        return X, Y, .004 * wave(X, Y) + .016 * np.sin(d * 21) * np.exp(-((d - .85) / .42) ** 2) + .018 * np.sin(e * 26) * np.exp(-((e - .22) / .30) ** 2)
    sheet("pond", pond, 1000, 1000, stuff("pond", (.93, .60, .49), .015, coat=1, spec=.7))
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "library/make/goods"))
    from garden import Petals, tinted
    r = np.random.default_rng(8)

    def bloom(at, size, turn, seed):
        p = Petals()
        for lay in range(3):
            for i in range(5):
                L = 1 - .20 * lay
                p.add([.02, .30 * L, .70 * L, 1.0 * L], [0, .10 + .10 * lay, .22 + .22 * lay, .18 + .30 * lay], [.12, .62 * L, .82 * L, .40 * L], i * 2 * PI / 5 + lay * .63 + r.normal(0, .06), 0, .13, .035, r.random() * 9, 13, 18)
        o = p.mesh("bloom", tinted("bloom", (.93, .52, .50), (.95, .80, .77), .5, .3, .10))
        eye = beads([(.10 * math.sqrt(q / 40) * math.cos(q * 2.4), .10 * math.sqrt(q / 40) * math.sin(q * 2.4), .20 + r.uniform(-.02, .04)) for q in range(40)], .020, stuff("eye", (.92, .60, .12), .6))
        return group(o, eye, at=at, turn=turn, size=size)
    bloom((-.72, -.52, .02), .42, (10, -14, 20), 1)
    bloom((.78, .42, .03), .50, (-6, 16, 80), 2)
    bloom((-.98, .70, .02), .36, (0, -8, 0), 3)
    pet = Petals()
    pet.add([.0, .1, .22, .30], [0, .03, .03, .06], [.05, .20, .24, .10], 0, 0, .15, .01, 3, 13, 16)
    a = pet.mesh("petal", tinted("petal", (.93, .52, .50), (.95, .80, .77), .5, .3, .1))
    for x, y, t in ((.55, -1.45, 40), (-.30, -1.75, 200), (1.15, -.55, 120)):
        copy(a, (x, y, .012), (0, 0, t), 1.0)
    a.location = (0, 0, -40)
    wall(pool(256, 512, (1.05, .72, .58), (.80, .36, .28), (.5, .42), .75), 3.6, (8, 10), -2.2, 1)
    card = wall(pool(128, 160, (1.4, 1.0, .72), (.95, .55, .36), (.5, .45), .9), .50, (.92, 1.12), .05, 1)
    card.visible_camera = card.visible_shadow = card.visible_glossy = False
    lamp((-2.4, -.8, 1.8), (0, 0, .8), (.35, 3.2), 60, (1, .97, .94))
    lamp((2.3, -.3, 1.8), (0, 0, .8), (.22, 3.2), 46, (1, .95, .9))
    lamp((-1.6, -5.4, 3.4), (0, 0, .8), (2, 2), 130, (1, .95, .9))
    lamp((0, .4, 4.4), (0, 0, .6), (2, 1), 60)
    camera((.45, -7.4, 1.95), (0, 0, 1.18), 80, 8, (0, -.44, .8))


@scene
def sparkling():
    """A bottle in its bucket, two glasses, gold in the dark."""
    stage((512, 1024), 190, exposure=.2)
    green = stuff("glass", (.012, .045, .012), .02, coat=1, spec=.7)
    foil = grain(stuff("foil", (.92, .62, .22), .22, metal=1), 30, .5, .008, 5, (1, 1, .5))
    bot = lathe("bottle", [(0, 0), (.36, 0), (.40, .05), (.40, 1.02), (.37, 1.22), (.24, 1.52), (.150, 1.78), (.145, 2.10), (.175, 2.12), (.175, 2.18), (.15, 2.20), (0, 2.20)], green, 160, round_=.05)
    cap = lathe("foil", [(.205, 1.66), (.158, 1.82), (.156, 2.08), (.190, 2.11), (.192, 2.20), (.180, 2.30), (.12, 2.37), (0, 2.38)], foil, 160, round_=.03)
    W, H = 2400, 1000
    im = Image.new("RGB", (W, H), (240, 232, 212))
    d = ImageDraw.Draw(im)
    for k in (0, 1):
        x = W * (.25 + .5 * k)
        d.rectangle((x - 560, 26, x + 560, H - 26), outline=(150, 108, 40), width=9)
        d.rectangle((x - 540, 46, x + 540, H - 46), outline=(150, 108, 40), width=3)
        d.text((x, 330), "Belorme", font=ImageFont.truetype(font("bodonimoda/BodoniModa[opsz,wght].ttf"), 250), fill=(30, 26, 22), anchor="mm")
        d.text((x, 540), "B R U T", font=ImageFont.truetype(font("jost/Jost[wght].ttf"), 92), fill=(150, 108, 40), anchor="mm")
        d.line((x - 200, 640, x + 200, 640), fill=(150, 108, 40), width=4)
        d.text((x, 740), "sparkling wine", font=ImageFont.truetype(font("jost/Jost[wght].ttf"), 76), fill=(60, 54, 48), anchor="mm")
        d.text((x, 850), "750 ml", font=ImageFont.truetype(font("jost/Jost[wght].ttf"), 56), fill=(60, 54, 48), anchor="mm")
    paper = stuff("paper", (1, 1, 1), .55)
    drawn(paper, linear(im))
    lathe("label", [(.404, .42), (.404, .96)], paper, 160)
    drops(bot, 700, (.004, .016), 5, .5, lambda q: q[1] < .1 and (q[2] > 1.0 or q[2] < .4))
    group(*[o for o in bpy.data.objects if o.parent is None and o.type == "MESH"], at=(.0, .10, .46), turn=(0, 9, 5))
    steel = stuff("silver", (.86, .87, .88), .10, metal=1)
    lathe("bucket", [(0, .02), (.44, .02), (.50, .05), (.60, .92), (.645, .97), (.645, 1.00), (.600, 1.00), (.565, .92), (.47, .10), (0, .08)], steel, 200, round_=.012)
    for k, (R, z) in enumerate(((.532, .22), (.592, .80))):
        lathe("band", [(R, z), (R + .016, z + .012), (R + .003, z + .026)], steel, 160)
    from scenes import ice
    r = np.random.default_rng(3)
    for i in range(26):
        a, q = i * 2.4, .47 * math.sqrt((i + .5) / 26)
        if math.hypot(q * math.cos(a) - .10, q * math.sin(a) - .1) < .30:
            continue
        ice((q * math.cos(a), q * math.sin(a), .95 + r.uniform(-.05, .09)), r.uniform(.15, .20), 60 + i)
    drops(bpy.data.objects["bucket"], 420, (.004, .014), 8, .45, lambda q: q[1] < 0 and .1 < q[2] < .9 and math.hypot(q[0], q[1]) > .5)
    clear, wine = stuff("clear", (1, 1, 1), 0, glass=1, ior=1.48), stuff("wine", (1.0, .80, .38), 0, glass=1, ior=1.33)

    def flute(x, y, s=1.0):
        a = lathe("flute", [(0, 0), (.24, 0), (.245, .010), (.05, .035), (.018, .08), (.016, .62), (.05, .70), (.125, .92), (.150, 1.25), (.128, 1.66), (.122, 1.66), (.143, 1.25), (.118, .94), (.045, .735), (0, .715)], clear, 160)
        b = lathe("wine", [(0, .718), (.044, .738), (.117, .942), (.1395, 1.20), (.1375, 1.34), (0, 1.34)], wine, 128)
        p, q = [], []
        for _ in range(170):
            z = r.uniform(.78, 1.33)
            R = np.interp(z, [.74, .94, 1.25, 1.34], [.03, .10, .125, .125])
            t, m = r.uniform(0, 6.3), R * math.sqrt(r.random()) if r.random() < .6 else .012
            p.append((m * math.cos(t), m * math.sin(t), z)); q.append(r.uniform(.0022, .0062))
        c = beads(p, q, stuff("bubble", (1, 1, 1), 0, glass=1, ior=1 / 1.33), 8)
        f = beads([(.13 * math.cos(t), .13 * math.sin(t), 1.343) for t in r.uniform(0, 6.3, 150)], r.uniform(.003, .008, 150), stuff("foam", (.95, .88, .68), .2, glass=.6), 8)
        group(a, b, c, f, at=(x, y, .0), size=s)
    flute(-.76, -.62, .96)
    flute(.70, -.86, .96)
    top = grain(stuff("table", (.012, .009, .007), .05, coat=1), 3, .08, .01, 3)
    block("table", (30, 30, .1), top, at=(0, 0, -.05))
    for i in range(90):  # lights a long way behind
        ball("light", r.uniform(.05, .13), stuff("l", [(1, .62, .22), (1, .78, .42), (1, .48, .14)][i % 3], glow=float(r.uniform(1.5, 7))), (r.uniform(-5, 5), r.uniform(7, 13), r.uniform(-1.5, 7.5)), n=12)
    wall(pool(256, 512, (.20, .085, .020), (.010, .004, .002), (.5, .5), .6), 16, (22, 26), -9, 1)
    lamp((-2.6, -1.0, 2.2), (0, 0, 1.2), (.5, 3.4), 120, (1, .94, .85))
    lamp((2.6, -.4, 2.0), (0, 0, 1.2), (.35, 3.4), 95, (1, .82, .58))
    lamp((-1.4, -5.2, 3.2), (0, 0, 1.0), (1.8, 2.2), 120, (1, .92, .80))
    lamp((.2, 1.8, 3.8), (0, 0, 1.2), (2, .6), 110, (1, .8, .5))
    camera((.2, -8.2, 1.75), (0, 0, 1.36), 72, 3.2, (0, -.45, 1.1))


@scene
def quietmoon():
    """A film's poster: one lit window, and the moon come far too near."""
    stage((512, 1024), 110, exposure=.1, look="AgX - Punchy")
    r = np.random.default_rng(11)
    from scipy.ndimage import gaussian_filter
    # its face, as heights on a square seen from in front
    N = 2000
    h = sum(gaussian_filter(r.normal(size=(N, N)), s) * s * w for s, w in ((2, .35), (6, .5), (18, .55), (60, .5)))
    X, Y = np.meshgrid(np.linspace(-1, 1, N), np.linspace(1, -1, N))
    for i in range(1500):
        q = .0045 * (1 / max(r.random(), .0006)) ** .52
        q = min(q, .15)
        a, b = r.uniform(-1, 1, 2)
        n0, n1, m0, m1 = (int(np.clip(k, 0, N)) for k in ((a - 1.7 * q + 1) * N / 2, (a + 1.7 * q + 1) * N / 2, (1 - b - 1.7 * q) * N / 2, (1 - b + 1.7 * q) * N / 2))
        d = np.hypot(X[m0:m1, n0:n1] - a, Y[m0:m1, n0:n1] - b) / q
        old = .35 + .65 * r.random()
        h[m0:m1, n0:n1] += old * q * 62 * (np.where(d < 1, np.maximum(d ** 2, .28) - 1.0, 0) + .42 * np.exp(-((d - 1) / .20) ** 2)) + old * q * 14 * (np.exp(-(d / .12) ** 2) if q > .05 else 0)
    mare = np.zeros((N, N))
    for a, b, q in ((-.36, .42, .30), (-.02, .20, .20), (.28, .34, .22), (.45, .12, .20), (-.46, .02, .34), (-.24, -.26, .17), (.60, .46, .12), (.36, -.10, .15)):
        mare += np.exp(-(np.hypot(X - a, Y - b) / q) ** 4)
    wob = gaussian_filter(r.normal(size=(N, N)), 26)
    mare = np.clip(np.clip(mare, 0, 1) + wob / wob.std() * .16, 0, 1)
    h = h * (1 - .62 * mare)
    tone = .56 - .30 * mare + .030 * gaussian_filter(r.normal(size=(N, N)), 5) / .056
    streak = lambda t, a: sum(np.sin(t * k + a * 31 * k) for k in (3, 5, 7, 11, 13, 17)) / 3
    for a, b in ((-.12, -.66), (-.52, .16), (.52, -.44)):  # young craters throw bright rays
        d, t = np.hypot(X - a, Y - b), np.arctan2(Y - b, X - a)
        tone += .09 * np.exp(-d / .20) * np.clip(streak(t, a) + .25, 0, 1) * np.clip(d / .05, 0, 1) + .16 * np.exp(-(d / .045) ** 2)
    face = stuff("moon", (1, 1, 1), 1, spec=0)
    drawn(face, np.clip(tone, .05, 1)[:, :, None] * np.array([1.0, .90, .76]))
    t = face.node_tree
    im, bu = t.nodes.new("ShaderNodeTexImage"), t.nodes.new("ShaderNodeBump")
    k = (h - h.min()) / (h.max() - h.min())
    im.image = bpy.data.images.new("height", N, N, float_buffer=True)
    im.image.pixels.foreach_set(np.dstack([k[::-1]] * 3 + [np.ones((N, N))]).astype(np.float32).ravel())
    im.image.colorspace_settings.name = "Non-Color"
    bu.inputs["Distance"].default_value, bu.inputs["Strength"].default_value = 60, 1
    t.links.new(im.outputs[0], bu.inputs["Height"]); t.links.new(bu.outputs[0], t.nodes["Principled BSDF"].inputs["Normal"])
    M = 300
    R = 290.
    u, v = np.meshgrid(np.linspace(0, 1, M), np.linspace(0, 2 * PI, 361))
    rad = np.sin(u * PI / 2)
    P = np.stack([R * rad * np.cos(v), -R * np.cos(u * PI / 2), R * rad * np.sin(v)], -1)
    o = mesh("moon", P.reshape(-1, 3), [(j * M + i, j * M + i + 1, (j + 1) * M + i + 1, (j + 1) * M + i) for j in range(360) for i in range(M - 1)], face, uv=np.stack([.5 + .5 * rad * np.cos(v), .5 + .5 * rad * np.sin(v)], -1).reshape(-1, 2))
    o.location, o.visible_shadow = (35, 1500, 395), False
    sun((.70, .66, -.34), 17, (1, .91, .77), .4)
    mesh("blind", [(-600, -20, -200), (600, -20, -200), (600, -20, 260), (-600, -20, 260)], [(0, 1, 2, 3)], stuff("blind", (0, 0, 0), 1))  # what lights the moon must not light the hill
    sun((-.05, -1, -.24), 1.1, (.80, .88, 1), 6)
    # stars, few of them near it
    st = []
    while len(st) < 700:
        a, b = r.uniform(-700, 700), r.uniform(-40, 1500)
        if math.hypot(a - 35 * 1.15, b - 395 * 1.15) > R * 1.32:
            st.append((a, 1750, b))
    beads(st, .28 + 1.1 * r.random(700) ** 7, stuff("star", (.85, .90, 1), glow=5), 6)
    glow_ = pool(400, 800, (.10, .20, .42), (.006, .014, .050), (.53, .52), .62)
    wall(glow_, 1800, (1500, 2700), -700, 1).visible_shadow = False
    # a hill, its grass against the light, one house and one tree
    soil = stuff("soil", (.012, .020, .012), .95)
    nn = noise2(6, 14, .02, .10)
    hill = lambda x, y: 8.2 * np.exp(-((x - 4) / 30) ** 2 - ((y - 77) / 25) ** 2) + .010 * nn(x, y)
    sheet("hill", lambda a, b: ((a - .5) * 300, 10 + b * 180, hill((a - .5) * 300, 10 + b * 180) - 3.0), 300, 200, soil)
    n = 90000
    x, y = r.uniform(-32, 34, n), r.uniform(28, 84, n)
    z, hh, a = hill(x, y) - 3.0, r.uniform(.18, .55, n), r.uniform(0, 6.3, n)
    V = np.stack([np.stack([x - .012 * np.cos(a), y - .012 * np.sin(a), z], -1), np.stack([x + .012 * np.cos(a), y + .012 * np.sin(a), z], -1), np.stack([x + r.normal(.10, .08, n), y, z + hh], -1)], 1).reshape(-1, 3)
    mesh("grass", V, np.arange(3 * n).reshape(-1, 3), stuff("grass", (.030, .050, .022), .7), False)
    gx, gy = 1.6, 74
    g = float(hill(gx, gy)) - 3.1
    clap = grain(stuff("board", (.12, .125, .13), .7), 3.4, 1, .05, 0, (0, 0, 1))
    roof = stuff("roof", (.022, .024, .028), .55)
    block("house", (5.2, 4.2, 2.9), clap, .02, (gx, gy, g + 1.45))
    mesh("gable", [(gx + sx * 2.6, gy + sy * 2.1, g + 2.9) for sx in (-1, 1) for sy in (-1, 1)] + [(gx - 2.6, gy, g + 5.0), (gx + 2.6, gy, g + 5.0)], [(0, 1, 4), (2, 5, 3)], clap, False)
    for sy in (-1, 1):
        mesh("roof", [(gx - 2.9, gy + sy * 2.45, g + 2.62), (gx + 2.9, gy + sy * 2.45, g + 2.62), (gx + 2.9, gy, g + 5.12), (gx - 2.9, gy, g + 5.12)], [(0, 1, 2, 3)], roof, False)
    block("chimney", (.6, .6, 1.7), stuff("brick", (.09, .045, .035), .9), .01, (gx - 1.4, gy + .5, g + 5.1))
    warm = stuff("window", (1, .52, .16), glow=9)
    block("pane", (.95, .02, 1.15), warm, 0, (gx + 1.15, gy - 2.11, g + 1.65))
    for w_, h_, dx, dz in ((.05, 1.2, 0, 0), (1.0, .05, 0, .06)):
        block("bar", (w_, .05, h_), roof, 0, (gx + 1.15 + dx, gy - 2.14, g + 1.65 + dz))
    block("door", (.95, .04, 1.95), stuff("door", (.09, .025, .018), .5), .01, (gx - .7, gy - 2.11, g + 1.0))
    lamp((gx + 1.15, gy - 2.3, g + 1.6), (gx + 1.8, gy - 8, g - 1.5), (.95, 1.1), 260, (1, .55, .20))
    bark = stuff("bark", (.012, .010, .009), .9)

    def branch(p, d, L, w, deep):
        q = p + d * L
        cord([p, (p + q) / 2 + r.normal(0, L * .05, 3), q], w, bark, res=3)
        if deep:
            for k in range(3 if deep > 2 else 4):
                e = d + r.normal(0, .48, 3) + np.array([0, 0, .10])
                branch(p + d * L * r.uniform(.6, 1), e / np.linalg.norm(e), L * r.uniform(.58, .78), w * .55, deep - 1)
    tx, ty = 9.6, 75.
    branch(np.array([tx, ty, float(hill(tx, ty)) - 3.1]), np.array([.10, 0, 1.]), 2.3, .20, 5)
    lamp((-30, 20, 40), (3, 74, 3), (20, 20), 7500, (.45, .60, 1))
    camera((0, 0, 3.4), (1.5, 74, 14.4), 58).data.clip_end = 5000


# ------------------------------------------------------------------------------------------------ to hear and to play

@scene
def vinyl():
    """A record turning, the needle on it."""
    stage((768, 768), 170, exposure=.15)
    wood = grain(stuff("wood", (.33, .13, .045), .42, coat=.4, coat_rough=.30), 1.6, .10, .004, 9, (.6, 9, 9), rough=.08)
    n, l = wood.node_tree.nodes, wood.node_tree.links
    tex = next(q for q in n if q.type == "TEX_NOISE")
    ra = n.new("ShaderNodeValToRGB")
    ra.color_ramp.elements[0].position, ra.color_ramp.elements[0].color, ra.color_ramp.elements[1].position, ra.color_ramp.elements[1].color = .32, (.12, .036, .012, 1), .68, (.44, .185, .065, 1)
    l.new(tex.outputs[0], ra.inputs[0]); l.new(ra.outputs[0], n["Principled BSDF"].inputs["Base Color"])
    block("plinth", (4.4, 3.5, .5), wood, .06, (.40, 0, -.42))
    steel, dark = stuff("steel", (.82, .82, .84), .16, metal=1), stuff("dark", (.012, .012, .014), .35, coat=.3)
    rays(steel, .5)
    lathe("platter", [(0, -.15), (1.58, -.15), (1.60, -.13), (1.60, -.03), (1.57, -.01), (0, -.01)], steel, 256, round_=.01)
    lathe("mat", [(0, 0), (1.53, 0), (1.53, .02), (0, .02)], stuff("felt", (.03, .03, .032), 1, sheen=.5), 160)
    # grooves, close enough that light runs over them in two fans
    N = 2400
    q = np.linspace(.52, 1.5, N)
    band = np.zeros(N)
    for c in (.52, .70, .90, 1.075, 1.27, 1.49):
        band += np.exp(-((q - c) / .008) ** 2)
    z = .040 + .0011 * np.sin(np.arange(N) * PI / 2) * (1 - np.clip(band, 0, 1))
    black = rays(stuff("vinyl", (.006, .006, .007), .19, coat=.35, coat_rough=.10, spec=.9), .92)
    lathe("disc", [(0, .022), (1.5, .022), (1.512, .030), (1.505, .040)] + list(zip(q[::-1], z[::-1])) + [(.50, .040)], black, 360)
    S = 1200
    im = Image.new("RGB", (S, S), (232, 88, 30))
    d = ImageDraw.Draw(im)
    for i, c in enumerate([(245, 196, 74), (232, 88, 30), (24, 84, 96), (245, 232, 206)]):
        R = 560 - i * 92
        d.pieslice((600 - R, 600 - R, 600 + R, 600 + R), 180, 360, fill=c)
    d.text((600, 800), "TIDEWATER", font=ImageFont.truetype(font("archivo/Archivo[wdth,wght].ttf"), 92), fill=(250, 240, 220), anchor="mm")
    d.text((600, 900), "Side B   33", font=ImageFont.truetype(font("jost/Jost[wght].ttf"), 58), fill=(250, 240, 220), anchor="mm")
    d.text((600, 975), "harbour songs", font=ImageFont.truetype(font("jost/Jost[wght].ttf"), 50), fill=(250, 240, 220), anchor="mm")
    lab = stuff("label", (1, 1, 1), .5, coat=.15)
    drawn(lab, linear(im))
    t = np.linspace(0, 2 * PI, 129)[:-1]
    turned(mesh("label", [(.50 * math.cos(q_), .50 * math.sin(q_), .0425) for q_ in t], [tuple(range(128))], lab, False, uv=[(.5 + .5 * math.cos(q_), .5 + .5 * math.sin(q_)) for q_ in t]), (0, 0, 24))
    lathe("pin", [(0, .16), (.018, .15), (.022, .13), (.022, .04)], steel, 32)
    # the arm
    px, py = 1.98, 1.05
    lathe("base", [(0, -.17), (.33, -.17), (.33, -.12), (.25, -.09), (.17, -.08), (.17, .16), (.12, .20), (0, .20)], dark, 96, round_=.012).location = (px, py, 0)
    lathe("ring", [(.335, -.17), (.345, -.15), (.335, -.115)], steel, 96).location = (px, py, 0)
    head = np.array([.93, -.86, .115])
    piv = np.array([px, py, .235])
    v = (head - piv) / np.linalg.norm(head - piv)
    mid_ = piv + (head - piv) * .72
    cord([piv - v * .30, piv, piv + (head - piv) * .35, mid_, mid_ + (head - mid_) * .5 + [-.035, -.005, 0], head + [-.03, .03, 0]], .030, steel)
    w = lathe("weight", [(0, -.17), (.125, -.17), (.135, -.16), (.135, .07), (.125, .08), (0, .08)], steel, 80, round_=.01)
    w.location, w.rotation_mode, w.rotation_quaternion = piv - v * .42, "QUATERNION", Vector(v).to_track_quat("Z", "Y")
    ball("joint", .085, dark, tuple(piv))
    a = math.degrees(math.atan2(v[1], v[0])) + 90
    h_ = group(block("shell", (.125, .34, .024), dark, .012, (0, -.10, .02)), block("cart", (.095, .20, .075), stuff("red", (.80, .05, .02), .25, coat=.8), .01, (0, -.13, -.032)), block("lift", (.018, .17, .014), steel, .005, (.095, -.19, .032)), block("screw", (.075, .02, .02), steel, .004, (0, -.10, .036)), at=head, turn=(4, 0, a + 14))
    lathe("needle", [(0, -.012), (.004, .0), (.007, .05)], steel, 12).location = tuple(np.array(head) + [v[0] * .20, v[1] * .20, -.072])
    lathe("knob", [(0, -.17), (.155, -.17), (.155, -.05), (.145, -.035), (0, -.035)], steel, 96, round_=.006).location = (2.10, -1.12, 0)
    ball("lit", .018, stuff("pilot", (1, .32, .06), glow=20), (2.10, -.80, -.165))
    floor = stuff("cloth", (.02, .16, .18), .7)
    block("floor", (30, 30, .1), floor, at=(0, 0, -.72))
    lamp((-2.6, 3.4, 2.4), (0, 0, 0), (.7, 3.2), 230, (1, .96, .90))
    lamp((3.6, 1.8, 3.0), (.6, 0, 0), (1.4, 1.6), 120, (1, .78, .55))
    lamp((-3.2, -2.6, 3.4), (0, 0, 0), (1.8, 1.8), 90, (.72, .88, 1))
    camera((-.55, -4.9, 4.3), (.36, -.13, 0), 62, 5.6, (.75, -.75, .05))


@scene
def roses():
    """An armful of flowers in paper, from the shop windows' own garden (library/make/goods)."""
    stage((768, 768), 130, exposure=.15)
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "library/make/goods"))
    import garden
    r = np.random.default_rng(6)
    cove(stuff("paper", (.15, .30, .28), .8), deep=3.4, bend=1.6, z=-1.7, high=10)
    root = bpy.data.objects.new("bouquet", None)
    bpy.context.collection.objects.link(root)
    kinds = [("peony", "blush"), ("rose", "pink"), ("rose", "cerise"), ("rose", "white"), ("peony", "pink"), ("rose", "red"), ("carnation", "blush"), ("rose", "orange")]
    heads = [garden.flower(np.random.default_rng(40 + i), k, c, .40, bare=True) for i, (k, c) in enumerate(kinds)]
    N = 58
    for i in range(N):
        t = (i + .5) / N
        lean, a = .92 * math.sqrt(t), i * 2.39996
        src = heads[(i * 5 + i // 7) % len(heads)] if i else heads[0]
        up = Vector((math.sin(lean) * math.cos(a), math.sin(lean) * math.sin(a), math.cos(lean)))
        e = src.put()
        e.parent = root
        e.matrix_local = up.to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Rotation(r.uniform(0, 6.3), 4, "Z") @ Matrix.Translation((0, 0, r.uniform(-.012, .014))) @ Matrix.Diagonal((1.22, 1.22, 1, 1))
    p = garden.Petals()
    for i in range(46):  # leaves between and round them
        lean, a = r.uniform(.45, .95), i * 2.39996
        L = r.uniform(.09, .15)
        b = np.array([math.sin(lean) * .37 * math.cos(a), math.sin(lean) * .37 * math.sin(a), math.cos(lean) * .37])
        p.add([.0, L * .5, L], [0, L * .5, L * .55], [.012, .055, .045, .006], a, 0, .12, .002, i, 7, 12, at=b)
    lv = p.mesh("leaves", garden.green(1))
    lv.parent = root
    # paper round them, folded in at the waist
    wrap = grain(stuff("wrap", (.80, .70, .58), .75, sheen=.15), 40, .25, .002, 6)
    for k in range(4):
        a0 = k * PI / 2 + .35
        def fold(u, v, a0=a0, k=k):
            a = a0 + (u - .5) * 2.5
            q = .030 + .262 * v ** 1.15 + .010 * k * .5
            q = q + .010 * np.sin(u * 23 + k * 2) * v + .05 * np.clip(v - .82, 0, 1) * (1 + np.sin(u * 9 + k))
            z = .045 + (.185 + .035 * np.sin(u * PI)) * v
            return q * np.cos(a), q * np.sin(a), z
        o = sheet("wrap", fold, 160, 60, wrap)
        o.parent = root
    silk = stuff("silk", (.52, .012, .03), .32, sheen=.4)
    o = lathe("tie", [(.048, .040), (.056, .052), (.055, .072), (.049, .085)], silk, 64)
    o.parent = root
    for sg in (-1, 1):
        o = sheet("loop", lambda u, v: (sg * .11 * np.sin(u * PI) ** .8 * 1, -.062 - .020 * np.sin(u * 2 * PI) - .012, .062 + .040 * np.sin(u * 2 * PI) * 1 + (v - .5) * .030), 60, 8, silk)
        o.parent = root
        o = sheet("end", lambda u, v: (sg * (.012 + .055 * u) + (v - .5) * .026, -.066 - .02 * np.sin(u * 3), .058 - .17 * u + .008 * np.sin(u * 9)), 40, 8, silk)
        o.parent = root
    m = garden.green(0)
    for i in range(26):
        a, q = i * 2.4, .034 * math.sqrt((i + .5) / 26)
        o = cord([(q * math.cos(a) * 1.5, q * math.sin(a) * 1.5, -.15 + r.uniform(-.012, .012)), (q * math.cos(a), q * math.sin(a), .05), (q * math.cos(a), q * math.sin(a), .12)], .0032, m, res=4)
        o.parent = root
    root.scale, root.location, root.rotation_euler = (4.0,) * 3, (.38, 0, -1.02), (math.radians(40), math.radians(-24), 0)
    lamp((-3.0, -2.8, 3.4), (0, 0, .2), (1.6, 2.2), 480, (1, .96, .90))
    lamp((3.2, -.4, 2.0), (0, 0, .2), (.6, 2.8), 200, (1, .85, .78))
    lamp((.4, 2.2, 3.6), (0, 0, .2), (3, .7), 120)
    back((.6, .75, .7), .35)
    camera((0, -8.6, .95), (-.02, 0, .10), 70, 7, (0, -.9, .3))


@scene
def chess():
    stage((768, 768), 140, exposure=.2)
    root = model("chess_set", "4k", (0, 0, 0), 8.0, (0, 0, 28))
    lamp((-4.6, 3.2, 3.2), (0, 0, .4), (.8, 3.6), 420, (1, .74, .46))
    lamp((5.0, -1.0, 3.4), (0, 0, .4), (1.4, 2.4), 150, (.58, .76, 1))
    lamp((-1.0, -5.4, 3.6), (0, 0, .5), (2, 1.4), 90, (1, .95, .9))
    wall(pool(400, 400, (.055, .13, .16), (.004, .008, .012), (.42, .45), .6), 8, (22, 22), -9, 1)
    camera((.4, -7.4, 1.6), (.0, -1.0, .95), 72, 1.6, (.1, -2.6, .6))


# ------------------------------------------------------------------------------------------------ strips

@scene
def curtain():
    """Red velvet, the lights just going down on it."""
    stage((1280, 320), 130, exposure=.3, look="AgX - Punchy")
    velvet = stuff("velvet", (.34, .002, .016), .7, sheen=.7)
    velvet.node_tree.nodes["Principled BSDF"].inputs["Sheen Tint"].default_value = (1, .12, .10, 1)
    velvet.node_tree.nodes["Principled BSDF"].inputs["Sheen Roughness"].default_value = .35
    grain(velvet, 60, .15, .01, 6, (1, 1, .25))
    no, n1 = noise2(3, 18, .10, .32), noise2(9, 12, .3, .8)
    W, H = 24., 5.4
    warp = lambda x: x * 8.4 + .42 * no(x, x * 0) + .30 * n1(x, x * 0)

    def drape(u, v):
        x = (u - .5) * W
        z = H * (1 - v)
        p = warp(x)
        s = np.sin(p)
        y = .19 * (np.abs(s) ** .8 * np.sign(s)) * (1 + .25 * np.sin(x * 1.7)) + .035 * np.sin(p * 2.3 + 1.7) * (.3 + .7 * v) + .03 * np.sin(x * .9 + v * 2.2) + .012 * n1(x, z * .35)
        return x + .055 * np.cos(p) + .02 * v * np.sin(p * .5), y + .05 * v ** 3 * np.sin(p * .5 + 1), z
    sheet("drape", drape, 5200, 90, velvet)
    # its foot: a band of gold cord, and a fringe
    gold = grain(stuff("gold", (.80, .47, .10), .42, metal=.75, sheen=.4), 60, .6, .01)
    x = np.linspace(0, 1, 2600)
    X, Y, Z = drape(x, np.full_like(x, .93))
    cord([(a, b - .035, c) for a, b, c in zip(X, Y, Z)], .030, gold, res=2)
    X, Y, Z = drape(x, np.full_like(x, .905))
    cord([(a, b - .030, c) for a, b, c in zip(X, Y, Z)], .014, gold, res=2)
    n = 5200
    u = np.linspace(.002, .998, n)
    X, Y, Z = drape(u, np.full_like(u, .93))
    r = np.random.default_rng(1)
    V = np.stack([np.stack([X + a, Y - .035 + b, Z - c * r.uniform(.94, 1.04, n)], -1) for a, b, c in ((-.0032, 0, 0), (.0032, 0, 0), (.0040, 0, .30), (-.0040, 0, .30), (0, -.0060, 0), (0, -.0070, .30))], 1).reshape(-1, 3)
    f = (np.array([(0, 4, 5, 3), (4, 1, 2, 5)])[None] + (np.arange(n) * 6)[:, None, None]).reshape(-1, 4)
    mesh("fringe", V, f, gold)
    boards = grain(stuff("boards", (.10, .042, .018), .22, coat=.7, coat_rough=.08), 1.3, .3, .01, 9, (.35, 7, 1), rough=.1)
    for i in range(16):
        block("board", (24, .30, .1), boards, .004, (0, .9 - i * .305, -.05), 2).location.x = (i % 3) * 1.7
    for i in range(21):  # footlights
        x_ = -8 + i * .8
        lathe("shell", [(.0, .0), (.10, .02), (.13, .10), (.12, .10), (.09, .03), (0, .015)], stuff("brass", (.75, .48, .16), .25, metal=1), 40).location = (x_, -2.35, .0)
        ball("bulb", .045, stuff("bulb", (1, .70, .34), glow=28), (x_, -2.33, .09), n=16)
        lamp((x_, -2.2, .12), (x_, 0, 1.6), (.1, .1), 11, (1, .66, .34))
    d = bpy.data.lights.new("spot", "SPOT")
    d.energy, d.color, d.spot_size, d.spot_blend, d.shadow_soft_size = 5200, (1, .88, .70), math.radians(24), .35, .10
    o = bpy.data.objects.new("spot", d)
    bpy.context.collection.objects.link(o)
    o.location = (-4.5, -11, 8.5)
    o.rotation_euler = (Vector((3.9, 0, 1.7)) - o.location).to_track_quat("-Z", "Y").to_euler()
    lamp((-9, -2.2, 4.2), (-3, 0, 2.0), (.6, 3), 420, (1, .62, .42))
    lamp((9.5, -1.8, 4.2), (4, 0, 2.0), (.6, 3), 260, (1, .50, .40))
    camera((0, -11.5, 1.75), (0, 0, 1.30), 32, 8, (0, 0, 1.6))


@scene
def piano():
    """Along the keys of a concert grand."""
    stage((1280, 320), 170, exposure=.75)
    ivory, ebony, black = stuff("ivory", (.86, .83, .76), .14, coat=.8, sub=.08, sub_scale=.02), stuff("ebony", (.010, .010, .011), .22, coat=.5, coat_rough=.12), stuff("lacquer", (.003, .003, .004), .015, coat=1)
    r = np.random.default_rng(2)
    whites, w = 52, .235
    x = lambda i: (i - whites / 2) * w
    down = {27: 1, 29: 1, 31: 1, 34: 1}
    for i in range(whites):
        o = block("key", (w - .012, 1.50, .22), ivory, .014, (0, 0, 0), 4)
        o.location, o.rotation_euler = (x(i), -.75, -.11 + r.normal(0, .0012)), (math.radians(2.4) if i in down else 0, 0, 0)
        if i in down:
            o.location.z -= .035
        block("lip", (w - .010, .022, .035), ivory, .008, (x(i), -1.506, -.030 - (.075 if i in down else 0)), 3)
        if i % 7 not in (1, 4) and i < whites - 1:  # from A: no black key between B and C, nor between E and F
            V = [(-.052, -.95, 0), (.052, -.95, 0), (.052, 0, 0), (-.052, 0, 0), (-.040, -.885, .125), (.040, -.885, .125), (.040, 0, .125), (-.040, 0, .125)]
            k = mesh("sharp", V, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], ebony, False)
            b = k.modifiers.new("b", "BEVEL")
            b.width, b.segments = .012, 4
            k.location = (x(i) + w / 2 + (r.normal(0, .001)), 0, 0)
    felt = grain(stuff("felt", (.42, .008, .012), 1, sheen=.6), 120, .5, .006)
    block("felt", (14, .05, .07), felt, .02, (0, .02, .02))
    block("fall", (14, .06, 1.25), black, .02, (0, .09, .62))
    block("slip", (14, .16, .24), black, .03, (0, -1.62, -.16))
    gold = stuff("gold", (.95, .66, .28), .2, metal=1)
    word("HALLOWICK", "bodonimoda/BodoniModa[opsz,wght].ttf", .20, gold, (1.55, .052, .42), deep=.002)
    lamp((-7.5, .6, 2.6), (0, -.6, 0), (.8, 2.2), 420, (1, .72, .42))
    lamp((6.8, -2.2, 3.4), (1, -.6, 0), (1.2, 2.2), 210, (.60, .76, 1))
    lamp((0, -3.8, 4.4), (0, -.5, 0), (9, .5), 120, (1, .95, .88))
    card = lamp((1.2, -7, 2.4), (1.2, 0, .5), (7, .8), 60, (1, .72, .45))
    camera((-2.7, -4.3, 1.62), (.42, -.42, .10), 36, 2.4, (.8, -.9, .06))


@scene
def dunes():
    """Sand to the horizon in the last hour."""
    stage((1280, 320), 110, exposure=.5, look="AgX - Medium High Contrast")
    # The sky is mixed here, clear blue down to a warm rim: every photographed one has its own sun, and two suns flatten a dune.
    t = bpy.context.scene.world.node_tree
    at, xyz, ramp = (t.nodes.new("ShaderNode" + k) for k in ("TexCoord", "SeparateXYZ", "ValToRGB"))
    t.links.new(at.outputs["Generated"], xyz.inputs[0]); t.links.new(xyz.outputs["Z"], ramp.inputs[0]); t.links.new(ramp.outputs[0], t.nodes["Background"].inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = 0, (1, .60, .34, 1), .5, (.03, .12, .40, 1)
    for where, colour in ((.04, (.62, .58, .56, 1)), (.13, (.12, .30, .64, 1))):
        e.new(where).color = colour
    t.nodes["Background"].inputs[1].default_value = .8
    r = np.random.default_rng(12)
    a, b, c = noise2(12, 10, .10, .42), noise2(15, 10, .10, .35), noise2(18, 16, .5, 2.2)

    def land(x, y):
        """Crescents: a long slope to windward, a sharp edge, a short steep one behind it."""
        h = 0
        for k, (L, H, sd) in enumerate(((165, 21, 0.), (72, 7.5, 2.1), (31, 1.9, 4.4))):
            p = x * .92 / L + y * .38 / L + .62 * a(x / L * .42 + sd, y / L * .42) + .20 * b(x / L * .8, y / L * .8 + sd)
            t = p % 1
            up, dn = np.clip(t / .74, 0, 1), np.clip((1 - t) / .26, 0, 1)
            prof = np.where(t < .74, up ** 1.35 * (1.55 - .55 * up), dn ** 1.05)
            h = h + H * prof * np.clip(.62 + .55 * b(x / L * .30 + sd, y / L * .30), .08, 1.4)
        return h
    sand = stuff("sand", (.76, .27, .065), .85, sheen=.12)
    n, l = sand.node_tree.nodes, sand.node_tree.links
    co, wv, mp, no, bu, mi, bu2 = (n.new("ShaderNode" + k) for k in ("TexCoord", "TexWave", "Mapping", "TexNoise", "Bump", "MapRange", "Bump"))
    wv.inputs["Scale"].default_value, wv.inputs["Distortion"].default_value, wv.inputs["Detail"].default_value, wv.inputs["Detail Scale"].default_value = 1.15, 7, 3, .5
    mp.inputs["Rotation"].default_value = (0, 0, .42)
    no.inputs["Scale"].default_value, no.inputs["Detail"].default_value = 40, 6
    bu.inputs["Distance"].default_value, bu.inputs["Strength"].default_value = .032, 1
    bu2.inputs["Distance"].default_value, bu2.inputs["Strength"].default_value = .006, .8
    l.new(co.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[0], wv.inputs["Vector"]); l.new(co.outputs["Object"], no.inputs["Vector"])
    l.new(wv.outputs["Fac"], bu.inputs["Height"]); l.new(no.outputs[0], bu2.inputs["Height"]); l.new(bu.outputs[0], bu2.inputs["Normal"]); l.new(bu2.outputs[0], n["Principled BSDF"].inputs["Normal"])
    haze(sand, (.80, .60, .50), 6500, .5, .6)

    def near(u, v):
        y = 9 * (200 ** v)
        x = (u - .5) * y * 1.75
        return x, y, land(x, y) - float(land(np.float64(0.), np.float64(0.)))
    sheet("near", near, 2400, 1100, sand)
    sun((-.95, .06, -.23), 6.5, (1, .72, .46), .5)
    top = float(land(np.float64(0.), np.float64(0.)))
    camera((0, 0, 14), (0, 100, 5.5), 34).data.clip_end = 6000
