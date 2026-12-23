"""Packets, tins, bottles, jars, books, crates: the plain shapes that shops are full of, each a Thing to put down many times."""

from __future__ import annotations

import math

import numpy as np

import kit
from kit import ball, block, lathe, mesh, stuff
from prints import INKS, PAPERS, cloth, cover, label, price, rgb, spine, wrap
from stage import Thing, paint, printed

PX = 1500  # pixels of print to the metre


def px(m: float) -> int:
    return max(24, int(m * PX))


def lin(c) -> tuple:
    """An ink as a material's colour."""
    a = np.array(rgb(*c)) / 255
    return tuple(np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4))


def tin(rng, r: float = .037, h: float = .11, about: str = "food", **how) -> Thing:
    metal = paint("tin", (.62, .62, .63), .28, metal=1)
    body = lathe("tin", [(0, .002), (r * .9, .002), (r * .94, 0), (r, .003), (r, .006), (r * .975, .008), (r * .975, h - .008), (r, h - .006), (r, h - .002), (r * .95, h), (r * .9, h - .003), (0, h - .003)], metal, 40)
    q = r * .978
    wrapper = lathe("wrap", [(q, .009), (q, h - .009)], printed(wrap(px(2 * math.pi * r), px(h), rng, about, **how), .42, coat=.3), 40)
    return Thing(body, wrapper, name="tin")


def packet(rng, w: float, h: float, d: float, about: str = "food", image=None, rough: float = .5, soft: float = .002, **how) -> Thing:
    """A carton: its face printed, its sides in the face's own colour."""
    im = label(px(w), px(h), rng, about, **how) if image is None else image
    side = np.median(im[:, :4].reshape(-1, 3), 0)
    side = tuple(np.where(side < .04045, side / 12.92, ((side + .055) / 1.055) ** 2.4))
    b = block("packet", (w, d, h), stuff("side", side, rough), soft, (0, 0, h / 2), 2)
    f = mesh("face", [(-w / 2 + soft, -d / 2 - .0003, soft), (w / 2 - soft, -d / 2 - .0003, soft), (w / 2 - soft, -d / 2 - .0003, h - soft), (-w / 2 + soft, -d / 2 - .0003, h - soft)], [(0, 1, 2, 3)], printed(im, rough, coat=.15), False, [(0, 0), (1, 0), (1, 1), (0, 1)])
    return Thing(b, f, name="packet")


def bag(rng, w: float, h: float, d: float, about: str = "food", **how) -> Thing:
    """A soft bag of flour, rice, coffee: full below, pinched at its top."""
    im = label(px(w), px(h), rng, about, **how)
    side = np.median(im[:, :4].reshape(-1, 3), 0) ** 2.2
    n = kit.noise2(int(rng.integers(1e6)), 20, 1.5, 5)

    def face(back):
        def f(u, v):
            belly = np.sin(np.pi * np.clip(v * .92 + .06, 0, 1)) ** .6 * np.sin(np.pi * np.clip(u, .0, 1)) ** .45
            pin = 1 - np.clip((v - .86) / .1, 0, 1)
            y = (-1 if not back else 1) * (d / 2 * belly * pin + .002) + n(u * 2, v * 3) * .004 * np.sin(np.pi * u)
            return (u - .5) * w * (1 - .05 * np.sin(np.pi * v)), y, v * h
        return f
    a = kit.sheet("bag", face(False), 28, 36, printed(im, .45, coat=.2))
    b = kit.sheet("bag", face(True), 14, 18, stuff("side", tuple(side), .5))
    return Thing(a, b, name="bag")


def _bottle(prof, glass, cap, paper, at, image, n=40):
    out = [lathe("glass", prof, glass, n, round_=.004)]
    (r, z0, z1) = paper
    if image is not None:
        out.append(lathe("paper", [(r + .0006, z0), (r + .0006, z1)], printed(image, .55, coat=.1), n))
    out.append(lathe("cap", at, cap, n, round_=.0015))
    return out


def bottle(rng, kind: str = "wine", about: str = "drink", glass=None, h: float | None = None, **how) -> Thing:
    r, H = {"wine": (.037, .30), "spirit": (.041, .29), "flask": (.036, .22), "beer": (.031, .23), "oil": (.033, .27), "pill": (.026, .085), "lotion": (.032, .19), "jug": (.05, .27), "tonic": (.027, .15)}[kind]
    k = (h or H) / H
    r, H = r * k, H * k
    neck = {"wine": .014, "spirit": .015, "flask": .014, "beer": .013, "oil": .013, "pill": .021, "lotion": .013, "jug": .018, "tonic": .013}[kind] * k
    sh = {"wine": .60, "spirit": .66, "flask": .62, "beer": .56, "oil": .66, "pill": .80, "lotion": .78, "jug": .62, "tonic": .70}[kind]
    top = H * (.95 if kind != "pill" else .84)
    prof = [(0, .003), (r * .85, 0), (r, .004), (r, H * sh), (r * .86, H * (sh + .055)), (neck * 1.25, H * (sh + .15) if kind not in ("pill", "lotion") else H * (sh + .07)), (neck, H * (sh + .20) if kind not in ("pill", "lotion") else H * (sh + .09)), (neck, top), (0, top)]
    tints = {"wine": [(.012, .03, .012), (.02, .035, .01), (.03, .012, .008)], "beer": [(.10, .03, .006), (.02, .05, .015)], "oil": [(.42, .32, .03)], "pill": [(.30, .10, .012), (.72, .72, .70)], "tonic": [(.22, .07, .01), (.05, .13, .22)],
             "lotion": [(.75, .74, .70), (.60, .32, .30), (.30, .52, .55), (.72, .58, .36), (.36, .48, .30)]}.get(kind, [(.55, .24, .05), (.62, .63, .62), (.38, .13, .02), (.70, .62, .40)])
    c = glass or tints[int(rng.integers(len(tints)))]
    solid = kind == "lotion" or min(c) > .6 and kind == "pill"
    # glass with something in it, looked at in a shop, is a dark or tinted shine; only what is thin or clear lets light through
    m = stuff("plastic", c, .32, coat=.2) if solid else stuff("glass", c, .05, coat=1, glass=.55 if max(c) > .25 else .12, ior=1.4)
    lids = [(.02, .02, .022), (.55, .42, .16), (.45, .04, .03), (.70, .69, .66), (.03, .08, .16)]
    cap = stuff("cap", lids[int(rng.integers(len(lids)))], .35, metal=float(rng.random() < .3), coat=.3)
    z0, z1 = H * .10, H * (sh - .06)
    im = wrap(px(2 * math.pi * r), px(z1 - z0), rng, about, **how)
    if kind in ("wine", "spirit", "flask", "beer", "oil", "tonic"):  # paper only before and behind
        arcs = []
        for mid in (.25, .75):
            t = np.linspace(mid - .18, mid + .18, 17)
            v = [((r + .0007) * math.cos(q * 2 * math.pi), (r + .0007) * math.sin(q * 2 * math.pi), z) for z in (z0, z1) for q in t]
            arcs.append((v, [(i, i + 1, i + 18, i + 17) for i in range(16)], [(q, z) for z in (0, 1) for q in t]))
        paper = printed(im, .55, coat=.1)
        body = lathe("glass", prof, m, 40, round_=.004)
        lid = lathe("cap", [(0, top - H * (.10 if kind == "wine" else .03)), (neck * 1.08, top - H * (.10 if kind == "wine" else .03)), (neck * 1.1, H), (0, H)], cap, 28, round_=.0012)
        return Thing(body, lid, *[mesh("paper", v, f, paper, True, uv) for v, f, uv in arcs], name=kind)
    lid = [(0, top - H * .06), (neck * 1.22, top - H * .06), (neck * 1.22, H), (0, H)] if kind != "lotion" else [(0, top - H * .08), (neck * 1.5, top - H * .08), (neck * 1.35, H), (0, H)]
    return Thing(*_bottle(prof, m, cap, (r, z0, z1), lid, im), name=kind)


def jar(rng, r: float = .036, h: float = .12, about: str = "food", inside=None, **how) -> Thing:
    fill = inside or [(.42, .10, .02), (.60, .33, .05), (.22, .26, .05), (.25, .02, .02), (.55, .42, .18)][int(rng.integers(5))]
    b = lathe("jar", [(0, 0), (r * .92, 0), (r, .006), (r, h * .78), (r * .84, h * .86), (r * .84, h * .9), (0, h * .9)], stuff("jar", fill, .06, coat=1), 40, round_=.004)
    lid = lathe("lid", [(0, h * .86), (r * .92, h * .86), (r * .92, h), (0, h)], stuff("lid", lin(INKS[int(rng.integers(len(INKS)))]) if rng.random() < .6 else (.6, .5, .25), .3, metal=.4, coat=.3), 32, round_=.002)
    p = lathe("paper", [(r + .0006, h * .16), (r + .0006, h * .64)], printed(wrap(px(2 * math.pi * r), px(h * .48), rng, about, style=int(rng.choice([0, 2, 3, 1])), **how), .55), 40)
    return Thing(b, lid, p, name="jar")


def tub(rng, r: float = .085, h: float = .19, about: str = "work", **how) -> Thing:
    """A tin of paint with its wire handle."""
    metal = paint("tin", (.62, .62, .63), .28, metal=1)
    b = lathe("tub", [(0, 0), (r * .98, 0), (r, .004), (r, h * .95), (r * 1.03, h * .955), (r * 1.03, h * .985), (r * .9, h), (r * .86, h * .975), (0, h * .975)], metal, 48)
    p = lathe("paper", [(r + .0008, h * .06), (r + .0008, h * .92)], printed(wrap(px(2 * math.pi * r), px(h * .86), rng, about, **how), .45, coat=.3), 48)
    return Thing(b, p, name="tub")


def book(rng, w: float, h: float, d: float, faced: bool = False) -> Thing:
    """Standing on its foot. `w` is the thickness when its back shows, the width of its cover when that does."""
    if faced:
        im = cover(px(w), px(h), rng)
        return packet(rng, w, h, d, image=im, rough=.4, soft=.0008)
    im = spine(px(w), px(h), rng)
    c = tuple(np.median(im.reshape(-1, 3), 0) ** 2.2)
    a = np.linspace(-1, 1, 9)
    k = min(w * .22, .006)
    v = [(q * w / 2, -d / 2 - k * (1 - q * q), z) for z in (0, h) for q in a]
    back = mesh("spine", v, [(i, i + 1, i + 10, i + 9) for i in range(8)], printed(im, .45, coat=.15), True, [((q + 1) / 2, z) for z in (0, 1) for q in a])
    body = block("boards", (w, d, h), stuff("boards", c, .5), .0008, (0, 0, h / 2), 1)
    leaves = block("leaves", (max(w - .005, .002), d - .004, .002), paint("leaves", (.72, .66, .54), .9), 0, (0, .001, h))
    return Thing(back, body, leaves, name="book")


def card(rng, w: float = .11, h: float = .075, what: str = "", stick: float = 0) -> Thing:
    """A price, leaning back a little."""
    f = mesh("card", [(-w / 2, 0, stick), (w / 2, 0, stick), (w / 2, h * .12, stick + h), (-w / 2, h * .12, stick + h)], [(0, 1, 2, 3)], printed(price(px(w), px(h), rng, what), .6), False, [(0, 0), (1, 0), (1, 1), (0, 1)])
    parts = [f]
    if stick:
        parts.append(block("stick", (.004, .003, stick + h * .4), paint("stick", (.45, .32, .18), .7), 0, (0, .012, (stick + h * .4) / 2)))
    return Thing(*parts, name="card")


def tray(w: float, d: float, h: float, wood=None, slats: bool = True) -> Thing:
    """An open crate of thin boards."""
    m = wood or planks("crate", (.50, .34, .18))
    t, parts = .008, []
    rows = [(.0, h * .44), (h * .54, h)] if slats and h > .07 else [(0, h)]
    for a, b in rows:
        for y in (-d / 2, d / 2):
            parts.append(block("board", (w, t, b - a), m, .001, (0, y, (a + b) / 2), 1))
        for x in (-w / 2, w / 2):
            parts.append(block("board", (t, d, b - a), m, .001, (x, 0, (a + b) / 2), 1))
    for x in (-w / 2 + .02, w / 2 - .02):
        for y in (-d / 2 + .012, d / 2 - .012):
            parts.append(block("post", (.024, .018, h), m, .001, (x, y, h / 2), 1))
    parts.append(block("bottom", (w, d, .006), m, 0, (0, 0, .004)))
    return Thing(*parts, name="tray")


def planks(key: str, colour, rough: float = .7, scale: float = 9):
    """Wood: rings drawn long, lighter and darker."""
    from stage import _mats
    if key in _mats:
        return _mats[key]
    m = stuff(key, colour, rough)
    t = m.node_tree
    n, l, b = t.nodes, t.links, t.nodes["Principled BSDF"]
    co, mp, no, ra = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeMapping"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeValToRGB")
    info, add = n.new("ShaderNodeObjectInfo"), n.new("ShaderNodeVectorMath")
    mp.inputs["Scale"].default_value = (1, 1, 14) if key.endswith("|") else (1, 14, 14)
    no.inputs["Scale"].default_value, no.inputs["Detail"].default_value, no.inputs["Distortion"].default_value = scale, 6, .6
    ra.color_ramp.elements[0].position, ra.color_ramp.elements[1].position = .3, .72
    ra.color_ramp.elements[0].color = (*[c * .55 for c in colour], 1)
    ra.color_ramp.elements[1].color = (*[min(1, c * 1.25) for c in colour], 1)
    l.new(co.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[0], add.inputs[0]); l.new(info.outputs["Random"], add.inputs[1]); l.new(add.outputs[0], no.inputs["Vector"]); l.new(no.outputs[0], ra.inputs[0]); l.new(ra.outputs[0], b.inputs["Base Color"])
    _mats[key] = m
    return m


# ------------------------------------------------------------------------------------------------ fruit and greens of our own

def skin(name: str, colour, other, scale: float = 6, rough: float = .35, coat: float = .3, bump: float = .1, fine: float = 90):
    """A fruit's: two colours that run into one another, no two fruits alike."""
    m = stuff(name, colour, rough, coat=coat, sub=.08, sub_scale=.01)
    t = m.node_tree
    n, l, b = t.nodes, t.links, t.nodes["Principled BSDF"]
    co, no, mi, info, add = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeValToRGB"), n.new("ShaderNodeObjectInfo"), n.new("ShaderNodeVectorMath")
    no.inputs["Scale"].default_value = scale
    mi.color_ramp.elements[0].color, mi.color_ramp.elements[1].color = (*colour, 1), (*other, 1)
    mi.color_ramp.elements[0].position, mi.color_ramp.elements[1].position = .35, .75
    add.inputs[1].default_value = (0, 0, 0)
    l.new(co.outputs["Object"], add.inputs[0]); l.new(info.outputs["Random"], add.inputs[1]); l.new(add.outputs[0], no.inputs["Vector"]); l.new(no.outputs[0], mi.inputs[0]); l.new(mi.outputs[0], b.inputs["Base Color"])
    if bump:
        kit.grain(m, fine, bump, .001)
    return m


def orange() -> Thing:
    r = .038
    return Thing(ball("orange", r, skin("orange", (.80, .22, .01), (.85, .32, .02), 5, .4, .2, .35, 420), (0, 0, r), n=32), ball("bud", .003, paint("bud", (.10, .13, .03), .8), (0, 0, r * 1.98), n=8), name="orange")


def tomato() -> Thing:
    r = .034
    a = np.linspace(-np.pi / 2, np.pi / 2, 17)
    b = lathe("tomato", [(max(1e-4, r * math.cos(q)), r * .84 * math.sin(q) + r * .84 - (.006 * math.exp(-((q - np.pi / 2) / .25) ** 2))) for q in a], skin("tomato", (.62, .02, .008), (.70, .06, .01), 4, .15, .6, 0), 32)
    g = paint("calyx", (.09, .20, .03), .6)
    star = mesh("calyx", [(0, 0, r * 1.64)] + [(math.cos(k * math.pi / 5) * (.02 if k % 2 == 0 else .005), math.sin(k * math.pi / 5) * (.02 if k % 2 == 0 else .005), r * (1.70 if k % 2 == 0 else 1.66)) for k in range(10)], [(0, k + 1, (k + 1) % 10 + 1) for k in range(10)], g)
    return Thing(b, star, name="tomato")


def melon(stripes: bool = True) -> Thing:
    r = .115 if stripes else .075
    m = stuff("melon", (.10, .22, .05), .35, coat=.3)
    t = m.node_tree
    n, l, b = t.nodes, t.links, t.nodes["Principled BSDF"]
    if stripes:
        co, wa, ra = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeTexWave"), n.new("ShaderNodeValToRGB")
        wa.bands_direction, wa.inputs["Scale"].default_value, wa.inputs["Distortion"].default_value, wa.inputs["Detail"].default_value, wa.inputs["Detail Scale"].default_value = "X", 14, 2.5, 3, 3
        ra.color_ramp.elements[0].color, ra.color_ramp.elements[1].color = (.012, .06, .012, 1), (.22, .36, .10, 1)
        ra.color_ramp.elements[0].position, ra.color_ramp.elements[1].position = .3, .8
        mp = n.new("ShaderNodeSeparateXYZ"); at = n.new("ShaderNodeMath"); at.operation = "ARCTAN2"; cb = n.new("ShaderNodeCombineXYZ")
        l.new(co.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[1], at.inputs[0]); l.new(mp.outputs[0], at.inputs[1]); sc = n.new("ShaderNodeMath"); sc.operation = "MULTIPLY"; sc.inputs[1].default_value = .12
        l.new(at.outputs[0], sc.inputs[0]); l.new(sc.outputs[0], cb.inputs[0]); l.new(mp.outputs[2], cb.inputs[2])
        l.new(cb.outputs[0], wa.inputs[0]); l.new(wa.outputs[0], ra.inputs[0]); l.new(ra.outputs[0], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (.62, .46, .20, 1)
        kit.grain(m, 160, .8, .003, kind="voronoi")
    return Thing(ball("melon", r, m, (0, 0, r * .93), (1.12, 1, .93), 48), name="melon")


def grapes(rng, dark: bool = True) -> Thing:
    m = skin("grape", (.045, .012, .045) if dark else (.36, .42, .08), (.10, .02, .05) if dark else (.44, .44, .12), 5, .3, .2, 0)
    g = ball("grape", .0095, m, n=14)
    parts = [g]
    g.location = (0, -.03, .02)
    for _ in range(85):
        t = rng.random() ** .7
        a, q = rng.random() * 2 * np.pi, (.055 * (1 - t) + .012) * rng.random() ** .4
        o = g.copy()
        import bpy
        bpy.context.collection.objects.link(o)
        o.location = (math.cos(a) * q, -.09 + t * .18 + rng.normal(0, .004), .022 + abs(math.sin(a)) * q * .7)
        parts.append(o)
    return Thing(*parts, name="grapes")


def carrots(rng) -> Thing:
    m, g = skin("carrot", (.80, .20, .015), (.72, .27, .03), 8, .45, .1, .4, 60), paint("carrot top", (.07, .20, .03), .7)
    parts = []
    for k in range(9):
        x, z = rng.uniform(-.045, .045), .015 + (k % 3) * .018
        o = lathe("carrot", [(1e-4, 0), (.004, .01), (.010, .07), (.0145, .14), (.015, .165), (.008, .172), (1e-4, .172)], m, 14)
        o.rotation_euler, o.location = (math.radians(90 + rng.uniform(-4, 4)), 0, math.radians(180 + rng.uniform(-9, 9))), (x, -.09, z)
        parts.append(o)
    for k in range(60):
        a = rng.uniform(-.6, .6)
        L = rng.uniform(.08, .17)
        x, z = rng.uniform(-.03, .03), rng.uniform(.01, .07)
        parts.append(mesh("frond", [(x, .08, z), (x + math.sin(a) * L * .6 - .008, .08 + L * .6, z + rng.uniform(0, .03)), (x + math.sin(a) * L, .08 + L, z + rng.uniform(-.01, .03)), (x + math.sin(a) * L * .6 + .008, .08 + L * .6, z + rng.uniform(0, .03))], [(0, 1, 2, 3)], g))
    return Thing(*parts, name="carrots")


def cabbage(rng, colour=(.22, .40, .08), other=(.50, .60, .24), r: float = .075, loose: float = .3) -> Thing:
    """Leaves wrapped round one another, the outer ones standing off."""
    m = skin("cabbage", colour, other, 14, .5, .05, .6, 45)
    parts = [ball("heart", r * .8, m, (0, 0, r * .85), (1, 1, .9), 24)]
    for k in range(15):
        a0, up = k * 2.4 + rng.uniform(-.2, .2), .15 + .85 * (k / 15)
        n = kit.noise2(int(rng.integers(1e6)), 14, .8, 3)
        off = loose * (1 - k / 15) + .02

        def leaf(u, v, a0=a0, off=off, n=n):
            a = a0 + (u - .5) * 2.1 * np.sin(np.pi * np.clip(v * .8 + .18, 0, 1)) ** .5
            t = v * 2.2 - .5
            q = r * (np.cos(t - .55) * .93 + off * v ** 2 * 1.4 + .035 * n(u * 2.4, v * 2.4) * v)
            return np.cos(a) * q, np.sin(a) * q, r * .85 + r * np.sin(t - .55) * .95 + .012 * n(u * 3 + 5, v * 3) * v
        parts.append(kit.sheet("leaf", leaf, 18, 14, m))
    return Thing(*parts, name="cabbage")


def loaf(rng, kind: str = "tin") -> Thing:
    """Bread. The crust is dark where it stands up and pale where a knife let it open."""
    L, w, h = {"tin": (.23, .11, .12), "cob": (.20, .20, .095), "stick": (.56, .065, .05), "bloomer": (.29, .12, .085), "roll": (.095, .085, .05), "bun": (.09, .09, .055)}[kind]
    k0 = float(rng.uniform(.72, 1.18))  # how long it was left in
    m = stuff("crust", (.40, .17, .045), .55, coat=.12 if kind != "bun" else .8)
    t = m.node_tree
    n, l, b = t.nodes, t.links, t.nodes["Principled BSDF"]
    at, ra, no, mu = n.new("ShaderNodeAttribute"), n.new("ShaderNodeValToRGB"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMath")
    at.attribute_name = "bake"
    e = ra.color_ramp.elements
    e[0].color, e[1].color = (.78, .58, .30, 1), (.17 * k0, .055 * k0, .012 * k0, 1)
    q = e.new(.45)
    q.color = (.52 * k0, .24 * k0 ** 1.2, .065 * k0 ** 1.4, 1)
    no.inputs["Scale"].default_value = 35
    mu.operation = "MULTIPLY_ADD"
    mu.inputs[1].default_value, mu.inputs[2].default_value = .3, -.15
    ad = n.new("ShaderNodeMath")
    l.new(no.outputs[0], mu.inputs[0]); l.new(mu.outputs[0], ad.inputs[0]); l.new(at.outputs["Fac"], ad.inputs[1]); l.new(ad.outputs[0], ra.inputs[0]); l.new(ra.outputs[0], b.inputs["Base Color"])
    kit.grain(m, 130, .35, .002)
    nu, nv = 120, 64
    u, v = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 2 * np.pi, nv, endpoint=False))
    end = np.sqrt(np.clip(1 - np.abs(u) ** (6 if kind == "tin" else 2.6 if kind != "stick" else 7), 0, 1))
    if kind in ("cob", "bun", "roll"):
        end = np.sqrt(np.clip(1 - np.abs(u) ** 2, 0, 1))
    c, s = np.cos(v), np.sin(v)
    flat = np.where(s < 0, np.sign(s) * np.abs(s) ** .5 * .34, s)
    noise = kit.noise2(int(rng.integers(1e6)), 24, .5, 3)
    y, z = c * end * w / 2 * (1 + .03 * noise(u * 2, v)), flat * end * h * .72
    bake = np.clip(.25 + .62 * np.clip(s, 0, 1) + .10 * noise(u * 3, v * 2), 0, 1)
    if kind != "bun":
        for k in {"tin": [0], "cob": [-.42, 0, .42], "stick": np.linspace(-.8, .8, 6), "bloomer": np.linspace(-.6, .6, 5), "roll": [0]}[kind]:
            if kind == "tin":
                d = np.abs(c * .5) / .10 + np.clip(np.abs(u) - .8, 0, 1) * 9
            elif kind == "cob":
                d = np.abs(u - k) / .07 + np.clip(np.abs(c * end) - .75, 0, 1) * 9
            elif kind == "roll":
                d = np.abs(c * .5 * end) / .08 + np.clip(np.abs(u) - .65, 0, 1) * 9
            else:
                d = np.abs(u - k - c * (.12 if kind == "stick" else .16)) / (.035 if kind == "stick" else .05) + np.clip(np.abs(c) - .7, 0, 1) * 9
            cut = np.exp(-d ** 2) * (s > 0)
            bake, z = bake * (1 - cut * .85), z - cut * h * .07 + np.exp(-(d - 1.6) ** 2 * 3) * (s > 0) * h * .05
    P = np.stack([u * L / 2, y, z - z.min()], -1).reshape(-1, 3)
    f = [(j * nu + i, j * nu + i + 1, (j + 1) % nv * nu + i + 1, (j + 1) % nv * nu + i) for j in range(nv) for i in range(nu - 1)]
    o = mesh("loaf", P, f, m)
    o.data.attributes.new("bake", "FLOAT", "POINT").data.foreach_set("value", bake.astype(np.float32).ravel())
    return Thing(o, name="loaf")


# ------------------------------------------------------------------------------------------------ shelves

def shelving(S, boards, depth: float = .38, colour=(.62, .60, .55), back=(.50, .48, .44), wood: bool = False, bays: int = 3, thick: float = .022, lip=None):
    """Boards at so many heights across the whole picture, posts between bays, and what is behind."""
    W, H = S.wide, S.high
    m = planks("shelf", colour, .45) if wood else paint("shelf", colour, .4, coat=.2)
    block("back", (W + .02, .01, H + .4), planks("back|", back, .6) if wood else paint("back", back, .7), 0, (0, depth + .005, H / 2))
    for z in boards:
        block("board", (W + .001, depth, thick), m, .0015, (0, depth / 2, z - thick / 2), 2)
        if lip:
            block("lip", (W + .001, .003, .032), paint("lip", lip, .4), 0, (0, -.002, z - .012))
    for k in range(bays):
        block("post", (.028, depth, H + .4), m, .0015, (-W / 2 + W * k / bays, depth / 2 - .0015, H / 2), 2)


def stock(S, z: float, room: float, things: list, depth: float = .36, bays: int = 3, most: int = 4, tags: list | None = None, gap: float = .003, full: float = .96, stack: float = .5, back: float = .02, untidy: float = 3):
    """One shelf filled as shops fill them: a few of a kind side by side and behind each other, then the next kind."""
    rng, W = S.rng, S.wide
    fits = [t for t in things if t.h < room - .015]
    for b in range(bays):
        x, end, last = -W / 2 + W * b / bays + .018, -W / 2 + W * (b + 1) / bays - .018, None
        while True:
            some = [t for t in fits if t.w < end - x and t is not last]
            if not some:
                break
            t = last = some[int(rng.integers(len(some)))]
            n = min(int(rng.integers(1 if t.w > .12 else 2, most + 1)), int((end - x) / (t.w + gap)))
            x0 = x
            for _ in range(max(n, 1)):
                if rng.random() < full:
                    up = max(1, min(4, int((room - .02) / t.h))) if rng.random() < stack and t.h < .13 else 1
                    for deep in range(max(1, min(2, int(depth / (t.d + .01))))):
                        for k in range(up if rng.random() < .85 else max(1, up - 1)):
                            t.put(x + t.w / 2 + rng.normal(0, .0008), back + t.d / 2 + deep * (t.d + .006) + abs(rng.normal(0, .003)), z + k * t.h, float(rng.normal(0, untidy)))
                x += t.w + gap
            if tags and x - x0 > .05:
                tags[int(rng.integers(len(tags)))].put((x0 + x) / 2, -.0045, z - .030)
