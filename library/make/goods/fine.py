"""Jewels and watches on velvet; and radios, cameras, screens and telephones."""

from __future__ import annotations

import math

import numpy as np

import kit
from figures import cord
from kit import ball, block, lathe, mesh, slab, stuff
from stage import Thing, haven, paint, printed
from things import card, packet, shelving, stock

PI = math.pi


# ------------------------------------------------------------------------------------------------ jewels

def _metal(which: int):
    return (paint("gold", (.83, .52, .16), .16, metal=1), paint("silver", (.80, .80, .79), .14, metal=1), paint("rose", (.80, .44, .30), .18, metal=1))[which % 3]


GEMS = [(.90, .95, .98), (.45, .01, .03), (.01, .09, .42), (.01, .26, .10), (.60, .20, .03), (.22, .03, .30)]


def _gem(which: int, r: float, at):
    """Cut in eight, flat on top, a point below: it need not let light through to flash."""
    m = paint(f"gem{which % 6}", GEMS[which % 6], .03, coat=1, metal=.55, spec=1)
    o = lathe("gem", [(0, -r * .85), (r, 0), (r * .62, r * .36), (0, r * .36)], m, 8)
    for p in o.data.polygons:
        p.use_smooth = False
    o.location = at
    return o


def velvet(which: int):
    return paint(f"velvet{which % 3}", ((.016, .017, .024), (.070, .010, .020), (.62, .58, .51))[which % 3], .9, sheen=.12)


def ring(rng, metal: int, gem: int) -> Thing:
    """Standing in the slot of its cushion, its stone up."""
    r, k = .0095, .0012
    a = np.arange(10) * 2 * PI / 10
    o = lathe("ring", [(r + math.cos(q) * k, math.sin(q) * k * 1.3) for q in a], _metal(metal), 40, close=True)
    o.rotation_euler, o.location = (PI / 2, 0, 0), (0, 0, r * .75)
    n = int(rng.integers(3))
    parts = [o, _gem(gem, .0042 if n else .0055, (0, 0, r * 1.75 + .0035))]
    if n == 2:
        parts += [_gem(0, .0024, (s * .0062, 0, r * 1.75 + .0010)) for s in (-1, 1)]
    return Thing(*parts, name="ring")


def tray(rng, rings: list, w: float = .24, rows: int = 4, cloth: int = 0) -> Thing:
    """A sloping board of cushions with a ring in every one."""
    d, tilt = .036 * rows + .012, math.radians(28)
    base = block("tray", (w, d, .012), velvet(cloth), .003)
    base.rotation_euler = (tilt, 0, 0)
    base.location = (0, 0, d / 2 * math.sin(tilt) + .006)
    parts, many = [base], int(w / .034)
    for j in range(rows):
        v = -d / 2 + .024 + j * .036
        roll = lathe("roll", [(0, -w / 2 + .006), (.0095, -w / 2 + .008), (.0095, w / 2 - .008), (0, w / 2 - .006)], velvet(cloth), 20)
        roll.rotation_euler = (0, PI / 2, 0)
        roll.location = (0, v * math.cos(tilt), base.location[2] + v * math.sin(tilt) + .010)
        parts.append(roll)
        for i in range(many):
            if rng.random() < .94:
                parts.append(rings[int(rng.integers(len(rings)))].put((i + .5 - many / 2) * w / many, v * math.cos(tilt) - .004, base.location[2] + v * math.sin(tilt) + .013, (22, 0, float(rng.normal(0, 5)))))
    return Thing(*parts, name="tray")


def bust(rng, h: float, cloth: int, wears: int, metal: int, gem: int) -> Thing:
    """A neck and shoulders of velvet, with something round it."""
    n, m = 49, 40
    # from the edge of the shoulders up to the neck: half a body, flat behind
    z = np.linspace(0, 1, m)
    wide = np.interp(z, [0, .22, .44, .56, .64, .71, .86, 1], [.31, .45, .50, .475, .33, .185, .155, .175]) * h
    wide = np.convolve(np.pad(wide, 3, "edge"), np.ones(7) / 7, "valid")
    deep = np.interp(z, [0, .2, .5, .7, 1], [.10, .20, .22, .17, .15]) * h
    a = np.linspace(-PI / 2, PI / 2, n)
    lean = .20 * h * z  # leaning back
    P = np.stack([np.sin(a)[None] * wide[:, None], lean[:, None] - np.cos(a)[None] * deep[:, None], np.repeat(z[:, None] * h, n, 1)], -1)
    f = [(i * n + c, i * n + c + 1, (i + 1) * n + c + 1, (i + 1) * n + c) for i in range(m - 1) for c in range(n - 1)] + [tuple((m - 1) * n + c for c in range(n))]
    parts = [mesh("bust", P.reshape(-1, 3), f, velvet(cloth))]
    def on(x, zz, out=.0):
        w, d = np.interp(zz, z * h, wide), np.interp(zz, z * h, deep)
        s = np.clip(x / w, -.98, .98)
        return np.array([x, np.interp(zz, z * h, lean) - math.sqrt(1 - s * s) * d - out, zz])
    drop, top = (.42, .54, .28, .38)[wears % 4], .80
    t = np.linspace(-1, 1, 60)
    curve = [on(float(q) * h * (.165 + .05 * (1 - q * q)) * (1.2 if wears % 4 == 2 else 1), h * (top - (top - drop) * (1 - abs(q) ** 2.4)), .003) for q in t]
    if wears % 4 in (0, 1):  # pearls, larger toward the middle
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(curve, axis=0), axis=1))])
        pearl, s = paint("pearl", (.80, .74, .66), .18, coat=1, sheen=.2), 0.
        while s < run[-1]:
            r = (.0030 + .0024 * (1 - abs(2 * s / run[-1] - 1))) * h / .22
            p = [np.interp(s, run, np.array(curve)[:, k]) for k in range(3)]
            parts.append(ball("pearl", r, pearl, p, n=12))
            s += r * 2.02
    else:
        parts.append(cord(curve, (.0016 if wears % 4 == 2 else .0030), _metal(metal)))
        p = curve[30] + np.array([0, -.004, -.014])
        s = lathe("set", [(0, -.002), (.014, -.002), (.0145, .001), (.012, .002), (0, .002)], _metal(metal), 32)
        s.rotation_euler, s.location = (PI / 2 - .2, 0, 0), p
        g = _gem(gem, .011, p + np.array([0, -.003, 0]))
        g.rotation_euler = (PI / 2 - .2, 0, 0)
        parts += [s, g]
        if wears % 4 == 3:
            for q in range(8, 52, 4):
                parts.append(_gem(gem if q % 8 else 0, .0048, curve[q] + np.array([0, -.003, -.004])))
                parts[-1].rotation_euler = (PI / 2 - .2, 0, 0)
    return Thing(*parts, name="bust")


def _dial(n: int, rng, style: int) -> np.ndarray:
    from PIL import Image, ImageDraw
    k = n * 3
    face, ink = [((246, 243, 234), (24, 24, 28)), ((18, 20, 26), (232, 230, 220)), ((24, 48, 92), (236, 232, 220)), ((236, 222, 190), (60, 34, 18))][style % 4]
    im = Image.new("RGB", (k, k), face)
    d, c = ImageDraw.Draw(im), k / 2
    for q in range(60):
        a, big = q * PI / 30, q % 5 == 0
        d.line([(c + math.sin(a) * c * (.78 if big else .87), c - math.cos(a) * c * (.78 if big else .87)), (c + math.sin(a) * c * .93, c - math.cos(a) * c * .93)], fill=ink, width=max(1, int(k * (.030 if big else .008))))
    hour = 10 + 9 / 60  # as in every shop: ten past ten
    for a, l, w in ((hour * PI / 6, .48, .045), (9 * PI / 30, .74, .030), (float(rng.uniform(0, 6.28)), .80, .010)):
        d.line([(c, c), (c + math.sin(a) * c * l, c - math.cos(a) * c * l)], fill=ink, width=max(1, int(k * w)))
    return np.asarray(im.resize((n, n), Image.LANCZOS), np.float32) / 255


def watch(rng, style: int, leather: bool = True) -> Thing:
    """On a cuff, its face to the street and up a little."""
    r, w = .026, .019
    m = _metal(style)
    if leather:
        strap = paint(f"strap{style % 3}", ((.10, .035, .015), (.018, .016, .016), (.22, .09, .03))[style % 3], .5, coat=.3)
    else:
        strap = m
    parts = []
    a = np.linspace(-PI * .72, PI * .72, 40)
    for k in range(1 if leather else 15):  # one band, or links
        a0, a1 = (a[0], a[-1]) if leather else (a[0] + k * (a[-1] - a[0]) / 15 + .012, a[0] + (k + 1) * (a[-1] - a[0]) / 15 - .012)
        q = np.linspace(a0, a1, 40 if leather else 4)
        v, f = [], []
        for x in (-w / 2, w / 2):
            for R in (r, r + .0024):
                v += [(x, -math.cos(t) * R, math.sin(t) * R) for t in q]
        c = len(q)
        for i in range(c - 1):
            f += [(c + i, c + i + 1, 3 * c + i + 1, 3 * c + i), (i, c + i, c + i + 1, i + 1), (2 * c + i, 2 * c + i + 1, 3 * c + i + 1, 3 * c + i)]
        parts.append(mesh("strap", v, f, strap, False))
    R = .0185
    case = lathe("case", [(0, 0), (R, 0), (R + .0012, .003), (R, .0065), (R * .90, .0072), (R * .88, .0060), (0, .0060)], m, 56, round_=.0008)
    ang = np.linspace(0, 2 * PI, 41)[:-1]
    face = mesh("dial", [(math.cos(t) * R * .885, math.sin(t) * R * .885, .0062) for t in ang], [tuple(range(40))], printed(_dial(96, rng, style), .25, coat=1), False, [(.5 + .5 * math.cos(t), .5 + .5 * math.sin(t)) for t in ang])
    crown = lathe("crown", [(0, 0), (.0024, 0), (.0024, .004), (0, .004)], m, 16)
    crown.rotation_euler, crown.location = (0, PI / 2, 0), (R + .001, 0, .0035)
    top = Thing(case, face, crown, name="head").put(0, -r - .0005, 0, (90, 0, 0))
    cuff = lathe("cuff", [(0, -.024), (r - .001, -.024), (r - .001, .024), (0, .024)], velvet(style), 40)
    cuff.rotation_euler = (0, PI / 2, 0)
    parts += [top, cuff]
    return Thing(*parts, name="watch")


def _treasure(rng):
    rings = [ring(rng, int(rng.integers(3)), g) for g in (0, 0, 1, 2, 3, 0, 4, 5)]
    return dict(rings=rings, trays=[tray(rng, rings, .24, 4, k) for k in (0, 2)] + [tray(rng, rings, .17, 3, 0)], watches=[watch(rng, k, k % 3 != 1) for k in range(6)])


def jewels_low(S):
    S.floor()
    rng, t = S.rng, _treasure(S.rng)
    block("cloth", (S.wide, .40, .010), velvet(2), 0, (0, .20, .005))
    x, k = -S.wide / 2 + .04, 0
    while x < S.wide / 2 - .20:
        if k % 4 in (0, 2):
            q = t["trays"][k // 2 % 3]
            q.put(x + q.w / 2, .16, .010, float(rng.normal(0, 3)))
            x += q.w + .05
        elif k % 4 == 1:  # watches on a stair
            for up in range(3):
                block("stair", (.30, .07, .055 * (up + 1)), velvet(1), .002, (x + .15, .09 + up * .07, .010 + .0275 * (up + 1)))
                for i in range(4):
                    t["watches"][(i + up * 2 + k) % 6].put(x + .042 + i * .072, .09 + up * .07, .0105 + .055 * (up + 1), (-24, 0, 0))
            x += .35
        else:
            b = bust(rng, .20, 0, k // 4 + 2, k // 4, k // 2)
            b.put(x + .10, .20, .010)
            x += .25
        k += 1
    for q in np.arange(-1.05, 1.1, .30):
        card(rng, .036, .024, str(int(rng.integers(4, 90)) * 10)).put(float(q + rng.normal(0, .02)), .008, .010)


def jewels_tall(S):
    S.floor()
    rng = S.rng
    silk = paint("silk", (.33, .30, .27), .6, sheen=.3)
    block("step", (S.wide, .30, .38), silk, .003, (0, .20, .19))
    block("step", (S.wide, .20, .66), silk, .003, (0, .44, .33))
    for k in range(9):
        x = -S.wide / 2 + (k + .5) * S.wide / 9
        bust(rng, .235 if k % 2 else .20, (0, 2, 0, 0, 2)[k % 5], k * 3 % 4, k, k * 2 + 1).put(x, .14, .38, float(rng.normal(0, 5)))
    for k in range(7):
        x = -S.wide / 2 + (k + .5) * S.wide / 7
        bust(rng, .30 if k % 2 else .26, (2, 0, 0)[k % 3], (k * 3 + 1) % 4, k + 1, k + 2).put(x, .42, .66, float(rng.normal(0, 5)))


def jewels_wall(S):
    """Lit cases with glass boards."""
    rng, W = S.rng, S.wide
    t = _treasure(rng)
    boards = [.62, .96, 1.30, 1.64, 1.96]
    shelving(S, boards, .32, (.20, .085, .035), (.60, .57, .50), wood=True)
    for bay in range(3):
        for side in (-1, 1):
            c = -W / 2 + (bay + .5) * W / 3 + side * .243
            block("door", (.47, .02, .54), paint("door", (.20, .085, .035), .35, coat=.4), .004, (c, .005, .31))
            block("panel", (.36, .008, .42), paint("panel", (.24, .105, .045), .35, coat=.4), .006, (c, -.007, .31))
            ball("knob", .010, _metal(0), (c - side * .19, -.018, .34), n=20)
    for n, z in enumerate(boards):
        for bay in range(3):
            x, end = -W / 2 + bay * W / 3 + .05, -W / 2 + (bay + 1) * W / 3 - .05
            what = (n + bay) % 3
            while True:
                if what == 0:
                    q = t["trays"][int(rng.integers(3))]
                    if x + q.w > end:
                        break
                    q.put(x + q.w / 2, .13, z)
                    x += q.w + .04
                elif what == 1:
                    if x + .19 > end:
                        break
                    bust(rng, .22, (0, 2, 0)[int(rng.integers(3))], int(rng.integers(4)), int(rng.integers(3)), int(rng.integers(6))).put(x + .095, .13, z)
                    x += .22
                else:
                    if x + .075 > end:
                        break
                    block("stand", (.062, .062, .05 + .05 * (len(str(x)) % 2)), velvet(0), .002, (x + .036, .12, z + .025 + .025 * (len(str(x)) % 2)))
                    t["watches"][int(rng.integers(6))].put(x + .036, .12, z + .05 + .05 * (len(str(x)) % 2), (-16, 0, 0))
                    x += .085


# ------------------------------------------------------------------------------------------------ what runs on current

def _scene(w: int, h: int, rng, which: int) -> np.ndarray:
    """What a screen in a shop shows: hills, a sea, a town by night, bars of colour."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = x / w, y / h
    mixed = lambda a, b, t: np.asarray(a, np.float32) * (1 - t[..., None]) + np.asarray(b, np.float32) * t[..., None]
    if which % 5 == 3:
        c = np.array([(.75, .75, .75), (.75, .75, .05), (.05, .7, .7), (.05, .7, .1), (.7, .05, .65), (.7, .05, .05), (.05, .05, .7)], np.float32)
        im = c[np.minimum((x * 7).astype(int), 6)]
    elif which % 5 == 4:
        im = mixed((.02, .03, .10), (.20, .08, .16), y)
        for _ in range(26):
            a, b, t = rng.random(), rng.uniform(.02, .07), rng.uniform(.25, .8)
            inn = (np.abs(x - a) < b) & (y > t)
            lit = (np.mod(x * 90, 1) < .6) & (np.mod(y * 50, 1) < .6) & (rng.random((60, 100))[(y * 59).astype(int), (x * 99).astype(int)] < .4)
            im[inn] = (.02, .02, .05)
            im[inn & lit] = (.95, .70, .30)
    else:
        sky = [((.10, .32, .72), (.70, .85, .95)), ((.85, .35, .15), (.98, .80, .45)), ((.25, .45, .70), (.90, .80, .75))][which % 5]
        im = mixed(sky[0], sky[1], np.clip(y * 1.7, 0, 1))
        for k in range(4):
            line = .42 + k * .13 + sum(np.sin(x * f + p) * a for f, p, a in zip((3 + k, 9, 21), rng.uniform(0, 6, 3), (.07, .03, .010)))
            im[y > line] = np.array([(.30, .42, .50), (.18, .36, .30), (.12, .34, .12), (.07, .24, .07)][k]) * (1 if which % 5 else (.4, .9, 1.4))
    return np.clip(im, 0, 1)


def flat(rng, w: float, which: int, stand: bool = True) -> Thing:
    """A screen, switched on."""
    h = w * .5625
    m = stuff("on", (0, 0, 0), .15, coat=1)
    kit.drawn(m, _scene(480, 270, rng, which))
    t = m.node_tree
    b, tex = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), next(n for n in t.nodes if n.type == "TEX_IMAGE")
    for l in list(b.inputs["Base Color"].links):
        t.links.remove(l)
    b.inputs["Base Color"].default_value = (.01, .01, .012, 1)
    t.links.new(tex.outputs[0], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 1.3
    z, d, black = (.07 if stand else 0), .018, paint("black", (.015, .015, .017), .25, coat=.5)
    parts = [block("case", (w, d, h), black, .003, (0, 0, z + h / 2)),
             mesh("screen", [(-w / 2 + .010, -d / 2 - .001, z + .014), (w / 2 - .010, -d / 2 - .001, z + .014), (w / 2 - .010, -d / 2 - .001, z + h - .010), (-w / 2 + .010, -d / 2 - .001, z + h - .010)], [(0, 1, 2, 3)], m, False, [(0, 0), (1, 0), (1, 1), (0, 1)])]
    if stand:
        parts += [block("neck", (w * .10, .02, .09), black, .002, (0, .012, .05)), block("foot", (w * .42, .16, .010), black, .003, (0, 0, .005))]
    return Thing(*parts, name="flat")


def phone(rng, which: int, h: float = .150) -> Thing:
    """Leaning on its stand, awake."""
    w = h * .48
    m = stuff("awake", (0, 0, 0), .1, coat=1)
    c = [((.05, .10, .35), (.75, .30, .45)), ((.02, .30, .32), (.80, .80, .45)), ((.30, .06, .30), (.95, .55, .25)), ((.05, .05, .07), (.30, .34, .42))][which % 4]
    y, x = np.mgrid[0:200, 0:96].astype(np.float32)
    k = np.clip(y / 200 + .18 * np.sin(x / 96 * 4 + which) * np.sin(y / 60), 0, 1)[..., None]
    im = np.array(c[0]) * (1 - k) + np.array(c[1]) * k
    for j in range(5):
        for i in range(4):
            if j != 3:
                im[int(38 + j * 32):int(54 + j * 32), int(10 + i * 21):int(24 + i * 21)] = np.array(kit_colour(i + j * 4 + which))
    kit.drawn(m, np.clip(im, 0, 1).astype(np.float32))
    t = m.node_tree
    b, tex = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), next(n for n in t.nodes if n.type == "TEX_IMAGE")
    t.links.new(tex.outputs[0], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = .9
    body = slab("phone", w, h, .008, w * .14, paint(f"back{which % 3}", ((.02, .02, .022), (.62, .62, .64), (.55, .42, .34))[which % 3], .25, metal=.5, coat=.6), .0015, at=(0, 0, h / 2))
    s = mesh("screen", [(-w / 2 + .004, -.0046, .006), (w / 2 - .004, -.0046, .006), (w / 2 - .004, -.0046, h - .006), (-w / 2 + .004, -.0046, h - .006)], [(0, 1, 2, 3)], m, False, [(0, 0), (1, 0), (1, 1), (0, 1)])
    held = Thing(body, s, name="phone").put(0, 0, .022, (-18, 0, 0))
    foot = block("stand", (.045, .06, .020), paint("clear", (.80, .82, .82), .1, coat=1), .003, (0, .008, .010))
    return Thing(held, foot, name="phone")


def kit_colour(k: int):
    return [(.92, .92, .92), (.85, .25, .20), (.20, .55, .85), (.95, .75, .20), (.30, .70, .35), (.55, .35, .80), (.15, .15, .18)][k * 5 % 7]


def speaker(rng, w: float, h: float, wood: bool = False) -> Thing:
    m = paint("veneer", (.24, .10, .04), .4, coat=.3) if wood else paint("black", (.015, .015, .017), .25, coat=.5)
    d, dark, cone = w * .9, paint("rubber", (.012, .012, .013), .7), paint("cone", (.05, .05, .055), .6)
    parts = [block("box", (w, d, h), m, .004, (0, 0, h / 2))]
    for r, z in ((w * .40, h * .32), (w * .18, h * .72)):
        o = lathe("cone", [(0, -r * .10), (r * .22, -r * .08), (r * .24, .0), (r * .30, r * .10), (r * .82, -r * .10), (r * .88, -r * .17), (r * .96, -r * .12), (r * 1.02, -r * .10), (r * 1.04, .004), (r * 1.04, .02)], cone if r > w * .3 else dark, 48)
        o.rotation_euler, o.location = (-PI / 2, 0, 0), (0, -d / 2, z)
        parts.append(o)
        q = lathe("rim", [(r * 1.0, 0), (r * 1.08, 0), (r * 1.08, .003), (r * 1.0, .003)], paint("steel", (.55, .55, .56), .3, metal=1), 48, close=True)
        q.rotation_euler, q.location = (PI / 2, 0, 0), (0, -d / 2, z)
        parts.append(q)
    return Thing(*parts, name="speaker")


def _wares(rng):
    n = dict(boombox=.44, cassette_player=.26, portable_cassette_player=.13, vintage_radio_transceiver=.30, Camera_01=.16, vintage_video_camera=.30, gaming_console=.30, gamepad=.16, Television_01=.42, television_02=.40, Megaphone_01=.28, alarm_clock_01=.13)
    out = {k: haven(k, v) for k, v in n.items()}
    out["laptop"] = haven("classic_laptop", .34)
    out["speaker"], out["shelf speaker"] = speaker(rng, .20, .34), speaker(rng, .15, .25, True)
    return out


def electric_low(S):
    S.floor()
    rng, w = S.rng, _wares(S.rng)
    phones = [phone(rng, k) for k in range(5)]
    boxes = [packet(rng, float(rng.uniform(.10, .17)), float(rng.uniform(.10, .17)), .07, "tech") for _ in range(6)]
    row = ["phones", "Camera_01", "*", "portable_cassette_player", "vintage_video_camera", "*", "phones", "cassette_player", "Camera_01", "*", "alarm_clock_01", "gaming_console"]
    x = -S.wide / 2 + .03
    for k, n in enumerate(row):
        if n == "phones":
            for i in range(4):
                phones[(i + k) % 5].put(x + .045 + i * .094, .12, 0, float(rng.normal(0, 5)))
                card(rng, .040, .026).put(x + .045 + i * .094, .05, 0)
            x += .40
            continue
        t = boxes[k % 6] if n == "*" else w[n]
        if x + t.w > S.wide / 2 - .01:
            break
        t.put(x + t.w / 2, .15, 0, float(rng.normal(0, 8)))
        if rng.random() < .7:
            card(rng, .055, .036).put(x + t.w / 2, .015, 0)
        x += t.w + .028


def electric_tall(S):
    S.floor()
    rng, w = S.rng, _wares(S.rng)
    board = paint("grey board", (.36, .37, .38), .5)
    for z, y in ((.30, .20), (.68, .38)):
        block("board", (S.wide, .30, .020), board, .002, (0, y, z - .010))
        block("face", (S.wide, .01, z - .02 if z < .5 else .36), board, 0, (0, y + .14, (z - .02) / 2 if z < .5 else z - .20))
    boxes = [packet(rng, float(rng.uniform(.18, .30)), float(rng.uniform(.18, .28)), .10, "tech") for _ in range(5)]
    x = -S.wide / 2 + .02
    for k, n in enumerate(["shelf speaker", "boombox", "*", "laptop", "television_02", "*", "vintage_radio_transceiver", "shelf speaker", "*", "gaming_console"]):
        t = boxes[k % 5] if n == "*" else w[n]
        if x + t.w > S.wide / 2 - .01:
            break
        t.put(x + t.w / 2, .18, .30, float(rng.normal(0, 5)))
        x += t.w + .022
    x = -S.wide / 2 + .02
    for k, (wide, which) in enumerate(((.74, 0), (.62, 1), (.34, 4))):
        t = flat(rng, wide, which)
        w["speaker"].put(x + .10, .37, .68)
        t.put(x + .21 + t.w / 2, .37, .68)
        x += t.w + .23


def electric_wall(S):
    rng, W = S.rng, S.wide
    boards = [.12, .50, .84, 1.16]
    shelving(S, boards, .40, (.20, .21, .22), (.30, .31, .33))
    for k in range(3):  # a row of screens above
        for z, which in ((1.27, k * 2), (1.77, k * 2 + 1)):
            t = flat(rng, .80, which, stand=False)
            t.put(-W / 2 + (k + .5) * W / 3 + .013, .05, z)
    w = _wares(rng)
    boxes = [packet(rng, float(rng.uniform(.14, .34)), float(rng.uniform(.14, .28)), .14, "tech") for _ in range(12)]
    stock(S, .12, .36, [w["Television_01"], w["speaker"], w["boombox"], w["shelf speaker"]] + boxes, stack=.4, most=2)
    stock(S, .50, .32, [w[k] for k in ("boombox", "television_02", "laptop", "gaming_console", "shelf speaker", "vintage_radio_transceiver")] + boxes, stack=.4, most=2)
    stock(S, .84, .30, [w[k] for k in ("cassette_player", "vintage_video_camera", "Camera_01", "gamepad", "alarm_clock_01", "Megaphone_01")] + boxes, stack=.5, most=3)
