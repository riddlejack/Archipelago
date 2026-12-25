"""Where people eat: tables behind the pane and a room with a bench along its wall; and the counter of a place that sells food to take away.
What stands on the floor is cut off by the window's sill: 0 here is the sill, and the floor lies `FLOOR` under it.
A front row as tall as a figure is dealt out in pieces 0.6 m wide, as a shop's door may break into it: nothing small stands across x = -0.6, 0 or 0.6."""

from __future__ import annotations

import math

import numpy as np
from PIL import Image, ImageDraw

import kit
from kit import ball, block, lathe, mesh, stuff
from prints import rgb, text, worn
from stage import Thing, paint, printed
from things import bottle, card, planks, tin

FLOOR = -.40


def glass_(r: float, h: float, kind: str = "wine") -> Thing:
    """A glass with nothing in it: hardly there but for its edges. (Real glass, cut out of its picture, came out as smoke.)"""
    m = paint("thin", (.86, .90, .90), .08, coat=1)
    m.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = .34
    p = [(0, 0), (r * .85, .001), (r * .85, .003), (.004, .006), (.0035, h * .45), (r * .55, h * .52), (r, h * .74), (r * .8, h)] if kind == "wine" else [(0, 0), (r * .8, 0), (r, h)]
    return Thing(lathe("glass", p, m, 40), name="glass")


def rod(a, b, r: float, m, n: int = 14):
    """A round bar from a to b."""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    L = float(np.linalg.norm(d))
    o = lathe("rod", [(0, 0), (r, 0), (r, L), (0, L)], m, n)
    from mathutils import Vector
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector(d / L).to_track_quat("Z", "Y")
    o.location = a
    return o


def bent(points, r: float, m, n: int = 10):
    """A bar bent through points, as beech is for chairs."""
    import figures
    return figures.cord([tuple(p) for p in points], r, m)


def chair(m, seat, high: float = .88) -> Thing:
    """Of bent beech, its back away from the street when it isn't turned; it stands on the floor."""
    t = np.linspace(0, math.pi, 40)
    hoop = lambda w, top, low: [(-w * math.cos(q), .19 + .05 * math.sin(q), low + (top - low) * math.sin(q) ** .55) for q in t]
    parts = [bent(hoop(.195, high, .45), .0145, m), bent(hoop(.115, high - .11, .46), .0115, m), lathe("seat", [(0, .435), (.195, .435), (.205, .448), (.195, .462), (.17, .458), (0, .455)], m, 48), lathe("cane", [(0, .4585), (.168, .4600)], seat, 40)]
    ring = [(.155 * math.cos(q), .155 * math.sin(q), .24) for q in np.linspace(0, 2 * math.pi, 40)]
    parts.append(bent(ring, .008, m))
    for x, y in ((-.16, -.14), (.16, -.14), (-.17, .17), (.17, .17)):
        parts.append(rod((x, y, .44), (x * 1.18, y * 1.22, 0), .014, m))
    return Thing(*parts, name="chair")


def table(top, foot, r: float = .33, square: bool = False) -> Thing:
    parts = [block("top", (r * 1.9, r * 1.9, .026), top, .006, (0, 0, .742), 3) if square else lathe("top", [(0, .728), (r - .004, .728), (r, .734), (r, .750), (r - .004, .755), (0, .755)], top, 64)]
    parts.append(lathe("foot", [(0, 0), (.20, 0), (.20, .012), (.05, .035), (.026, .06), (.022, .40), (.028, .66), (.09, .715), (.09, .728), (0, .728)], foot, 40))
    return Thing(*parts, name="table")


def napkin(m, high: float = .13) -> Thing:
    """Folded to a fan that stands."""
    def f(u, v):
        a = (u - .5) * 2.2
        q = (.025 + .085 * v)
        return np.sin(a) * q, np.cos(u * 44) * .010 * v + .004, high * v * np.cos(a * .5) + .002
    return Thing(kit.sheet("napkin", f, 90, 10, m), name="napkin")


def vase(rng, kind: int = 0) -> Thing:
    """A few flowers on a table."""
    g = [paint("vase", (.62, .66, .66), .12, coat=.8), paint("vase blue", (.08, .16, .26), .2, coat=.8)][kind % 2]
    parts = [lathe("vase", [(0, 0), (.024, 0), (.034, .03), (.030, .07), (.014, .10), (.018, .115), (.014, .115), (.010, .10), (0, .10)], g, 32)]
    stem, c = paint("stem", (.08, .18, .03), .6), [(.70, .10, .08), (.80, .70, .52), (.78, .46, .10), (.60, .22, .38)][int(rng.integers(4))]
    petal = stuff("petal", c, .6, sub=.2)
    for k in range(7):
        a, q, h = k * 2.4, .015 + .035 * rng.random(), .16 + .08 * rng.random()
        tip = (math.cos(a) * q * 1.5, math.sin(a) * q * 1.5, h)
        parts.append(rod((0, 0, .08), tip, .0016, stem, 6))
        for j in range(9):
            b = j * 2 * math.pi / 9
            parts.append(ball("petal", .0095, petal, (tip[0] + math.cos(b) * .013, tip[1] + math.sin(b) * .010, tip[2] + .003 * (j % 2)), (1, .8, .55), 10))
        parts.append(ball("eye", .006, paint("eye", (.55, .34, .04), .7), (tip[0], tip[1] - .003, tip[2] + .005), n=10))
    for k in range(6):
        a = k * 1.1
        parts.append(ball("leaf", .02, stem, (math.cos(a) * .022, math.sin(a) * .022, .125 + .01 * (k % 3)), (1, .5, .25), 10))
    return Thing(*parts, name="vase")


def menu(rng, w: float = .15, h: float = .22) -> Thing:
    """A card folded in two, standing."""
    im = _sheet_of(int(w * 1500), int(h * 1500), rng, (246, 240, 226), (40, 34, 30), "Menu")
    m = printed(im, .5)
    a = mesh("face", [(-w / 2, -.028, 0), (w / 2, -.028, 0), (w / 2, 0, h), (-w / 2, 0, h)], [(0, 1, 2, 3)], m, False, [(0, 0), (1, 0), (1, 1), (0, 1)])
    b = mesh("back", [(-w / 2, .028, 0), (w / 2, .028, 0), (w / 2, 0, h), (-w / 2, 0, h)], [(0, 1, 2, 3)], paint("card", (.70, .66, .58), .7), False)
    return Thing(a, b, name="menu")


DISHES = """Soup of the day|Green salad|Tomato salad|Grilled fish|Lamb & rice|Roast chicken|Mushroom pie|Beef stew|Fresh pasta|Lentils|Omelette|Potato cakes|Baked aubergine|Bread & olives|Cheese plate|Lemon tart|Apple cake|Rice pudding|Ice cream|Coffee|Mint tea|Lemonade""".split("|")
QUICK = """Wrap|Large wrap|Plate with rice|Plate with chips|Box|Half chicken|Falafel|Salad bowl|Lentil soup|Chips|Large chips|Flat bread|Garlic sauce|Hot sauce|Cold drinks|Water|Tea|Coffee""".split("|")


def _sheet_of(w: int, h: int, rng, paper, ink, head: str) -> np.ndarray:
    im = Image.new("RGB", (w, h), paper)
    d = ImageDraw.Draw(im)
    text(d, (w / 2, h * .10), head, "old", int(rng.integers(6)), w * .6, h * .08, ink)
    d.line([w * .3, h * .17, w * .7, h * .17], fill=ink, width=max(1, h // 260))
    n = 11
    for k in range(n):
        y = h * (.24 + k * .066)
        text(d, (w * .10, y), str(rng.choice(DISHES)), "fine", 3, w * .56, h * .030, ink, "lm")
        text(d, (w * .90, y), f"{int(rng.integers(4, 24))}", "fine", 3, w * .1, h * .030, ink, "rm")
    return worn(im, rng, .4)


def _laid(S, x: float, y: float, z: float, seats, wine, water, m_napkin, extra, plate) -> None:
    """A table set for those who sit at `seats` (angles round it)."""
    rng = S.rng
    for a in seats:
        ux, uy = math.sin(a), -math.cos(a)
        plate.put(x + ux * .20, y + uy * .20, z)
        m_napkin.put(x + ux * .20, y + uy * .20, z + .008, math.degrees(a) * .3)
        wine.put(x + ux * .10 + uy * .13, y + uy * .10 - ux * .13, z)
        water.put(x + ux * .06 + uy * .20, y + uy * .06 - ux * .20, z)
    extra.put(x + rng.uniform(-.02, .02), y + .02, z, float(rng.uniform(0, 360)))


def _china():
    return Thing(lathe("plate", [(0, .004), (.075, .004), (.120, .016), (.122, .018), (.075, .007), (0, .007)], paint("china", (.80, .79, .76), .3, coat=.3), 56), name="plate")


def dining_full(S):
    """Two tables of wood with chairs of bent beech, as in a hundred thousand cafes."""
    S.floor((.22, .15, .10))
    rng = S.rng
    beech, cane = planks("beech", (.17, .075, .032), .35), stuff("cane", (.50, .34, .16), .7)
    kit.grain(cane, 420, .7, .002, kind="voronoi")
    top, iron = planks("top", (.36, .20, .10), .3, 6), paint("iron", (.02, .02, .022), .4, metal=.6)
    c, t = chair(beech, cane), table(top, iron, .30, True)
    wine, water, china = glass_(.038, .19), glass_(.033, .11, "tumbler"), _china()
    white = stuff("linen", (.76, .75, .71), .85, sheen=.3)
    fan = napkin(white)
    z = FLOOR + .756
    for x, y, seats, chairs in ((-.30, .36, (math.pi / 2, -math.pi / 2), ((-.52, 0, 90), (.52, 0, -90))), (.90, .42, (0, math.pi), ((0, -.42, 180), (.02, .46, 0)))):
        t.put(x, y, FLOOR)
        for dx, dy, turn in chairs:
            c.put(x + dx, y + dy, FLOOR, turn + float(rng.normal(0, 5)))
        _laid(S, x, y, z, seats, wine, water, fan, vase(rng, 0 if x < 0 else 1), china)
    menu(rng).put(-.24, .18, z, 6)
    lathe("candle", [(0, z), (.028, z), (.031, z + .07), (.028, z + .07), (.026, z + .012), (0, z + .012)], stuff("amber", (.60, .20, .03), .1, coat=.6, glow=.6), 28).location = (1.06, .26, 0)
    bottle(rng, "oil", "food", h=.21).put(.72, .52, z)


def dining_full2(S):
    """White cloths, and before them a curtain on a brass rail that hides those who sit there from the waist down to the eyes of the street."""
    S.floor((.22, .15, .10))
    rng, W = S.rng, S.wide
    brass, white = paint("brass", (.60, .42, .15), .25, metal=1), stuff("linen", (.80, .79, .75), .9, sheen=.3, sub=.15)
    kit.grain(white, 900, .3, .0006)
    high = .56
    n = kit.noise2(5, 20, .6, 4)

    def hung(u, v):
        x = (u - .5) * W
        fold = np.sin(u * 2 * math.pi * 26 + .8 * np.sin(u * 2 * math.pi * 3)) * (.016 + .010 * (1 - v))
        return x, .06 + fold, .012 + v * (high - .012) + .004 * np.sin(u * 2 * math.pi * 26) * v
    kit.sheet("curtain", hung, 900, 16, white)
    lathe("rail", [(0, -W / 2 - .01), (.008, -W / 2 - .01), (.008, W / 2 + .01), (0, W / 2 + .01)], brass, 18).rotation_euler = (0, math.pi / 2, 0)
    import bpy
    bpy.context.collection.objects["rail"].location = (0, .06, high + .012)
    for k in range(27):  # rings
        q = [(0, math.cos(a) * .014, math.sin(a) * .014) for a in np.linspace(0, 2 * math.pi, 20)]
        o = bent(q, .0018, brass)
        o.location = (-W / 2 + (k + .5) * W / 27, .06, high + .008)
    # over it one sees the tops of what is laid: lamps, glasses, a bottle, the backs of chairs
    beech, seat = planks("beech", (.14, .06, .028), .35), stuff("seat", (.24, .03, .03), .7)
    c = chair(beech, seat, 1.02)
    for x, turn in ((-1.02, 90), (-.18, -90), (.28, 90), (1.14, -90)):
        c.put(x, .52, FLOOR + .06, turn)
    z = FLOOR + .84
    shade = stuff("shade", (.86, .66, .38), .9, glow=.9)
    for x in (-.50, .72):
        lathe("cloth", [(0, z), (.36, z), (.37, z - .02), (.385, z - .40)], white, 60).location = (x, .52, 0)
        lathe("foot", [(0, z), (.05, z), (.05, z + .008), (.007, z + .02), (.006, z + .20), (0, z + .20)], brass, 28).location = (x, .46, 0)
        lathe("shade", [(.075, z + .17), (.040, z + .29)], shade, 40).location = (x, .46, 0)
    wine = glass_(.040, .21)
    for x in (-.86, -.76, -.36, .42, .52, 1.04):
        wine.put(x, .40 + rng.uniform(-.03, .05), z)
    bottle(rng, "wine", "drink").put(-.24, .50, z)
    geranium = vase(rng, 1)
    geranium.put(.92, .56, z, 0, 1.25)


def dining_wall(S):
    """Panelled up to the shoulder, a long bench under pictures and a looking glass, small lamps that burn all day."""
    rng, W, H = S.rng, S.wide, S.high
    wood, wall = planks("panel|", (.10, .045, .022), .4), stuff("plaster", (.34, .23, .12), .9)
    kit.grain(wall, 18, .35, .004)
    block("back", (W + .02, .01, H + .4), wall, 0, (0, .34, H / 2))
    block("panels", (W + .001, .02, 1.12), wood, 0, (0, .32, .56))
    block("rail", (W + .001, .05, .05), wood, .008, (0, .30, 1.13), 3)
    for k in range(9):
        block("field", (W / 9 - .07, .014, .48), wood, .006, (-W / 2 + (k + .5) * W / 9, .308, .84), 3)
    red = stuff("leather", (.13, .014, .012), .42, coat=.15)
    kit.grain(red, 300, .35, .001)
    for k in range(6):
        x = -W / 2 + (k + .5) * W / 6
        block("seat", (W / 6 - .006, .34, .11), red, .03, (x, .15, .42), 5)
        block("back cushion", (W / 6 - .006, .08, .36), red, .03, (x, .27, .72), 5)
    block("base", (W + .001, .30, .36), wood, 0, (0, .17, .18))
    import fine
    gold, black = paint("gilt", (.50, .34, .12), .35, metal=.9), paint("frame", (.02, .018, .016), .4)
    # pictures: as uneven as they hang in such places
    hang = [(-1.28, 1.66, .30, .40, 0), (-.90, 1.80, .34, .26, 1), (-.90, 1.45, .30, .24, 2), (.62, 1.68, .36, .46, 1), (1.05, 1.80, .28, .30, 2), (1.05, 1.44, .28, .22, 0)]
    for x, z, w, h, k in hang:
        frame = gold if k % 2 else black
        block("frame", (w, .025, h), frame, .004, (x, .322, z), 2)
        im = fine._scene(int(w * 900), int(h * 900), rng, k)
        im = np.clip(im * np.array([.95, .86, .70]) * .7, 0, 1).astype(np.float32)
        mesh("picture", [(x + a * (w / 2 - .03), .308, z + b * (h / 2 - .03)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], printed(im, .35, coat=.3), False, [(0, 0), (1, 0), (1, 1), (0, 1)])
    block("frame", (.92, .035, .74), gold, .012, (-.14, .318, 1.62), 4)  # a looking glass
    block("glass", (.82, .004, .64), stuff("mirror", (.34, .31, .26), .08, metal=1), 0, (-.14, .298, 1.62))
    lit = stuff("lamp", (1, .66, .34), glow=3.4)
    for x in (-1.09, -.68, .41, .84, 1.30):
        rod((x, .32, 1.92), (x, .23, 1.95), .006, gold)
        lathe("bulb", [(.050, 1.90), (.030, 1.99)], lit, 28).location = (x, .22, 0)


def _filled(rng, kind: int, w: float, d: float) -> list:
    """What lies in a steel tray, seen through the glass of the counter."""
    out = []
    if kind == 0:  # shredded cabbage or lettuce
        c = [((.24, .42, .07), (.45, .58, .22)), ((.22, .03, .12), (.42, .14, .28))][int(rng.integers(2))]
    elif kind == 1:
        c = ((.62, .05, .02), (.70, .14, .05))
    elif kind == 2:
        c = ((.56, .46, .28), (.70, .62, .42))
    elif kind == 3:
        c = ((.62, .26, .03), (.74, .40, .08))
    else:
        c = ((.20, .10, .035), (.36, .19, .07))
    m = [stuff("food", tuple(a + (b - a) * t for a, b in zip(*c)), .45, coat=.25, sub=.08) for t in (0, .35, .7, 1)]
    if kind in (1, 4):  # small lumps
        for _ in range(110):
            x, y = rng.uniform(-w / 2, w / 2), rng.uniform(-d / 2, d / 2)
            out.append(ball("lump", float(rng.uniform(.010, .017)), m[int(rng.integers(4))], (x, y, .02 + .035 * math.cos(x / w * 2.6) * math.cos(y / d * 2.6) + rng.uniform(0, .012)), (1, 1, float(rng.uniform(.6, 1))), 10))
    else:  # shreds
        for _ in range(190):
            x, y, a, L = rng.uniform(-w / 2, w / 2), rng.uniform(-d / 2, d / 2), rng.uniform(0, 6.28), rng.uniform(.015, .035)
            z, t = .025 + .035 * math.cos(x / w * 2.6) * math.cos(y / d * 2.6) + rng.uniform(0, .016), rng.uniform(.003, .006)
            ux, uy, up = math.cos(a) * L, math.sin(a) * L, rng.uniform(-.012, .012)
            out.append(mesh("shred", [(x - ux, y - uy, z), (x - uy * t / L, y + ux * t / L, z + .008), (x + ux, y + uy, z + up), (x + uy * t / L, y - ux * t / L, z + .004)], [(0, 1, 2, 3)], m[int(rng.integers(4))], True))
    return out


def spit() -> Thing:
    """Meat in slices on a spit that turns before its fire, cut thin where the knife goes."""
    m = stuff("meat", (.30, .115, .045), .45, coat=.35)
    kit.grain(m, 60, 1, .006, stretch=(1, 1, 5))
    n = kit.noise2(11, 26, 1.2, 7)

    def cone(u, v):
        a = u * 2 * np.pi
        r = .055 + .095 * v ** .8 - .05 * np.clip((v - .93) / .07, 0, 1) + .006 * np.sin(v * 160) + .010 * n(np.cos(a) * 1.4 + 2, v * 7) + .004 * n(np.sin(a) * 6, v * 30)
        return np.cos(a) * r, np.sin(a) * r, .10 + v * .58
    parts = [kit.sheet("meat", cone, 120, 220, m)]
    steel = paint("steel", (.55, .55, .56), .3, metal=1)
    parts += [rod((0, 0, 0), (0, 0, .84), .010, steel), lathe("dish", [(0, .03), (.17, .03), (.185, .05), (.17, .036), (0, .036)], steel, 48)]
    parts += [block("hood", (.40, .06, .74), steel, .004, (0, .24, .42), 2), block("cap", (.40, .30, .03), steel, .004, (0, .12, .82), 2)]
    hot = stuff("fire", (1, .22, .04), glow=4)
    for k in range(4):
        parts.append(block("fire", (.30, .01, .10), hot, 0, (0, .20, .18 + k * .15), 1))
    return Thing(*parts, name="spit")


def _case(S, x0: float, x1: float, z: float, h: float = .32) -> None:
    """A case of glass on the counter with steel trays in it."""
    rng, steel = S.rng, paint("steel", (.55, .55, .56), .3, metal=1)
    w = x1 - x0
    mid = (x0 + x1) / 2
    block("foot", (w, .38, .03), steel, .003, (mid, .30, z + .015), 2)
    block("lid", (w, .26, .012), paint("lid", (.50, .55, .55), .06, coat=1), .002, (mid, .34, z + h), 2)
    n = max(2, round(w / .24))
    for k in range(n):
        q, x = w / n - .02, x0 + (k + .5) * w / n
        t = Thing(*_filled(rng, (k * 2 + 1) % 5, q - .03, .24), name="food")
        t.put(x, .29, z + .06, (16, 0, 0))
        block("tray", (q, .27, .055), steel, .004, (x, .30, z + .052), 2).rotation_euler = (math.radians(16), 0, 0)
    light = stuff("tube", (1, .93, .80), glow=3)
    block("tube", (w - .06, .014, .010), light, 0, (mid, .22, z + h - .012), 1)
    for x in (x0, x1):
        rod((x, .12, z), (x, .22, z + h), .006, steel)
        rod((x, .46, z), (x, .46, z + h), .006, steel)


def coolers() -> Thing:
    """Two tanks in which something cold and sweet goes round."""
    steel, parts = paint("steel", (.55, .55, .56), .3, metal=1), []
    for x, c in ((-.115, (.72, .30, .02)), (.115, (.40, .02, .05))):
        parts += [block("foot", (.20, .30, .17), steel, .006, (x, .02, .085), 3), block("tank", (.19, .26, .26), stuff("juice", c, .06, coat=1, sub=.1), .025, (x, .02, .31), 5), block("lid", (.20, .27, .04), paint("lid black", (.03, .03, .032), .4), .008, (x, .02, .47), 3),
                  block("tap", (.03, .05, .035), paint("lid black", (.03, .03, .032), .4), .004, (x, -.15, .15), 2), block("drip", (.12, .07, .012), steel, .003, (x, -.16, .006), 2)]
    return Thing(*parts, name="coolers")


def takeaway_full(S, kebab: bool = True):
    """The counter by the window: salads and sauces under glass, the spit, boxes and cups."""
    S.floor((.40, .40, .38))
    rng, W = S.rng, S.wide
    steel, z = paint("steel", (.55, .55, .56), .3, metal=1), .52
    block("top", (W, .52, .03), steel, .003, (0, .30, z - .015), 2)
    # its front in small tiles
    tile, joint = stuff("tile", (.72, .72, .69), .12, coat=.7), paint("joint", (.42, .41, .38), .9)
    block("front", (W, .02, z - .03), joint, 0, (0, .070, (z - .03) / 2))
    red = stuff("tile red", (.42, .03, .025), .12, coat=.7)
    for j in range(5):
        for i in range(24):
            block("tile", (W / 24 - .004, .008, .092), red if j == 3 else tile, .002, (-W / 2 + (i + .5) * W / 24, .058, .05 + j * .096), 2)
    _case(S, -1.18, -.02, z)
    (spit() if kebab else coolers()).put(.90, .30, z)
    # on the lid: cups, boxes, bottles of sauce
    kraft, lid = stuff("kraft", (.42, .27, .14), .85), z + .33
    box = Thing(block("box", (.15, .13, .055), kraft, .003, (0, 0, .0275), 2), name="box")
    for i in range(3):
        for k in range(6 - i):
            box.put(-1.08 + i * .165, .36, lid + k * .056, float(rng.normal(0, 4)))
    cup = Thing(lathe("cup", [(0, 0), (.026, 0), (.038, .10), (.040, .10), (.040, .104), (0, .104)], stuff("cup", (.76, .75, .72), .6), 32), name="cup")
    for i in range(3):
        for k in range(7):
            cup.put(-.42 + i * .09, .36, lid + k * .024)
    for i, c in enumerate(((.55, .02, .015), (.72, .48, .03), (.75, .73, .66), (.10, .20, .03))):
        b = lathe("sauce", [(0, 0), (.028, 0), (.030, .01), (.030, .13), (.022, .15), (.010, .16), (.004, .20), (0, .20)], stuff("sauce", c, .3, coat=.3), 28)
        b.location = (.10 + i * .075, .26, z)
    card(rng, .16, .11, "Wrap", .0).put(.47, .14, z)
    card(rng, .14, .10, "Lunch", .0).put(.70, .12, z)


def snack_full2(S):
    takeaway_full(S, False)


def window_bar(S):
    """A board to eat at along the window, with stools."""
    S.floor((.40, .40, .38))
    rng, W = S.rng, S.wide
    top, iron = planks("bar top", (.42, .25, .12), .35, 6), paint("iron", (.02, .02, .022), .4, metal=.6)
    z = .56
    block("top", (W, .34, .04), top, .006, (0, .22, z - .02), 3)
    for x in (-.8, .4):
        rod((x, .34, FLOOR), (x, .34, z - .03), .018, iron)
    seat = stuff("seat", (.36, .05, .03), .4, coat=.3)
    stool = Thing(lathe("seat", [(0, .70), (.16, .70), (.17, .715), (.17, .745), (.15, .755), (0, .755)], seat, 48), *[rod((math.cos(a) * .10, math.sin(a) * .10, .70), (math.cos(a) * .20, math.sin(a) * .20, 0), .010, iron) for a in (.8, 2.37, 3.94, 5.5)],
                  bent([(.165 * math.cos(q), .165 * math.sin(q), .26) for q in np.linspace(0, 2 * math.pi, 36)], .008, iron), name="stool")
    for x in (-.90, -.30, .30, .90):
        stool.put(x + rng.uniform(-.04, .04), .62, FLOOR, float(rng.uniform(0, 90)))
    steel = paint("steel", (.55, .55, .56), .3, metal=1)
    for x in (-.86, .70):  # napkins in a steel box, sauces, salt
        block("napkins", (.12, .09, .13), steel, .006, (x, .22, z + .065), 3)
        block("paper", (.08, .002, .08), stuff("paper", (.80, .79, .76), .9), 0, (x, .174, z + .066), 1)
        for i, c in enumerate(((.55, .02, .015), (.72, .48, .03))):
            b = lathe("sauce", [(0, 0), (.026, 0), (.028, .01), (.028, .12), (.020, .14), (.009, .15), (.004, .185), (0, .185)], stuff("sauce", c, .3, coat=.3), 28)
            b.location = (x + .11 + i * .066, .23, z)
    menu(rng, .14, .20).put(-.16, .20, z, 8)
    menu(rng, .14, .20).put(1.02, .20, z, -6)
    cans = tin(rng, .033, .12, "drink")
    cans.put(-.30, .16, z)
    tray = Thing(block("tray", (.30, .22, .012), stuff("tray", (.30, .06, .04), .4), .006, (0, 0, .008), 3), name="tray")
    tray.put(.30, .21, z, 4)
    fries = stuff("fries", (.72, .46, .12), .6)
    for _ in range(60):
        o = block("fry", (.008, .008, float(rng.uniform(.05, .085))), fries, .001, (.25 + rng.normal(0, .030), .20 + rng.normal(0, .022), z + .045 + abs(rng.normal(0, .014))), 1)
        o.rotation_euler = (float(rng.uniform(-.9, .9)), float(rng.uniform(-.9, .9)), float(rng.uniform(0, 6)))
    lathe("bowl", [(0, 0), (.05, 0), (.075, .05), (.072, .05), (.048, .006), (0, .006)], stuff("paper red", (.60, .05, .03), .8), 32).location = (.25, .20, z + .012)
    cup = lathe("cup", [(0, 0), (.028, 0), (.042, .12), (.043, .12), (.043, .126), (0, .126)], stuff("cup", (.76, .75, .72), .6), 32)
    cup.location = (.395, .22, z + .012)


def board_(w: int, h: int, rng, which: int) -> np.ndarray:
    """Over the counter: dishes and what they cost, lit from behind."""
    ink = [(.02, .84, .62), (.36, .72, .30), (.60, .70, .36)][which % 3]
    im = Image.new("RGB", (w, h), rgb(*ink) if which % 2 else (30, 28, 27))
    d = ImageDraw.Draw(im)
    text(d, (w / 2, h * .12), ["Hot food", "Plates", "Cold & drinks"][which % 3], "fat", 4 + which, w * .7, h * .13, (252, 214, 80))
    for k in range(3):  # a plate with something on it
        x, y, r = w * (.18 + k * .32), h * .38, h * .145
        d.ellipse([x - r * 1.35, y - r, x + r * 1.35, y + r], fill=(238, 236, 230))
        d.ellipse([x - r * 1.1, y - r * .8, x + r * 1.1, y + r * .8], fill=(214, 210, 200))
        for _ in range(130):
            a, q = rng.uniform(0, 6.28), rng.uniform(0, 1) ** .6
            c = [(150, 78, 30), (196, 40, 22), (86, 128, 36), (226, 176, 70), (120, 58, 24)][int(rng.integers(5)) if a > 3.4 else int((a * 1.4 + k) % 5)]
            px, py, s = x + math.cos(a) * r * 1.0 * q, y + math.sin(a) * r * .70 * q, r * rng.uniform(.07, .20)
            d.ellipse([px - s, py - s * .7, px + s, py + s * .7], fill=tuple(int(v * rng.uniform(.75, 1.15)) if v * 1.15 < 255 else v for v in c))
    for k in range(10):
        x, y = w * (.05 + (k % 2) * .48), h * (.60 + (k // 2) * .075)
        text(d, (x, y), str(rng.choice(QUICK)), "plain", 1, w * .30, h * .045, (248, 246, 240), "lm")
        text(d, (x + w * .42, y), f"{int(rng.integers(3, 15))}.{int(rng.choice([0, 5, 9]))}0", "plain", 1, w * .09, h * .045, (252, 214, 80), "rm")
    return np.asarray(im, np.float32) / 255


def takeaway_wall(S):
    """White tiles, a steel hood over the grill, a cold case of drinks, and boards with the dishes over it all."""
    rng, W, H = S.rng, S.wide, S.high
    steel = paint("steel", (.52, .52, .53), .32, metal=1)
    tile, joint = stuff("tile", (.70, .70, .67), .14, coat=.6), paint("joint", (.40, .39, .36), .9)
    block("back", (W + .02, .01, H + .4), joint, 0, (0, .40, H / 2))
    for j in range(12):
        for i in range(20):
            block("tile", (W / 20 - .004, .006, .071), tile, .0015, (-W / 2 + ((i + .5 * (j % 2)) % 20 + .5) * W / 20 - W / 40, .394, .62 + j * .075), 1)
    for k in range(3):  # boards
        w, h = W / 3 - .03, .56
        x, z = -W / 2 + (k + .5) * W / 3, 1.86
        im = board_(int(w * 1100), int(h * 1100), rng, k)
        m = printed(im, .5)
        b = m.node_tree.nodes["Principled BSDF"]
        src = b.inputs["Base Color"].links[0].from_socket
        m.node_tree.links.new(src, b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = .9
        block("case", (w + .02, .10, h + .02), paint("case", (.03, .03, .032), .4), .003, (x, .16, z), 2)
        mesh("board", [(x - w / 2, .106, z - h / 2), (x + w / 2, .106, z - h / 2), (x + w / 2, .106, z + h / 2), (x - w / 2, .106, z + h / 2)], [(0, 1, 2, 3)], m, False, [(0, 0), (1, 0), (1, 1), (0, 1)])
    # a cold case at one side
    x0, w = -1.02, .82
    block("case", (w, .02, 1.40), paint("cold back", (.62, .66, .68), .4), 0, (x0, .38, .72))
    for x in (x0 - w / 2, x0 + w / 2):
        block("side", (.035, .38, 1.44), paint("cold", (.05, .05, .055), .35), .003, (x, .20, .72), 2)
    block("head", (w, .38, .10), stuff("head", (.42, .03, .03), .4), .003, (x0, .20, 1.46), 2)
    cans = [tin(rng, .033, .12, "drink") for _ in range(6)] + [bottle(rng, "tonic", "drink", h=.21) for _ in range(5)]
    for z in (.10, .38, .66, .94, 1.20):
        block("shelf", (w, .32, .008), steel, 0, (x0, .21, z - .004), 1)
        x = x0 - w / 2 + .05
        while x < x0 + w / 2 - .06:
            t = cans[int(rng.integers(len(cans)))]
            for _ in range(int(rng.integers(2, 5))):
                if x < x0 + w / 2 - .05:
                    t.put(x, .10, z, float(rng.normal(0, 9)))
                    x += t.w + .005
    block("tube", (w - .08, .02, .015), stuff("cold light", (.85, .94, 1), glow=3), 0, (x0, .06, 1.39), 1)
    # worktop, grill and hood
    block("top", (2.10, .42, .04), steel, .003, (.45, .20, .90), 2)
    block("body", (2.10, .36, .88), steel, .003, (.45, .22, .44), 2)
    for x in (-.25, .28, .80, 1.30):
        block("door", (.48, .012, .60), steel, .004, (x, .034, .50), 2)
        block("grip", (.20, .016, .016), paint("grip", (.10, .10, .10), .4), .004, (x, .022, .74), 2)
    v = [(-.10, .02, 1.36), (1.0, .02, 1.36), (1.0, .02, 1.42), (-.10, .02, 1.42), (.10, .30, 1.56), (.80, .30, 1.56), (1.0, .38, 1.36), (-.10, .38, 1.36)]
    mesh("hood", v, [(0, 1, 2, 3), (3, 2, 5, 4), (1, 6, 5, 2), (0, 3, 4, 7)], steel, False)
    block("grill", (.86, .30, .10), paint("grill", (.03, .03, .032), .5, metal=.5), .004, (.45, .20, .97), 2)
    bread = stuff("bread", (.66, .46, .24), .8)
    kit.grain(bread, 40, .8, .004)
    for k in range(9):
        ball("bread", .085, bread, (1.24 + (k % 2) * .02, .22, .935 + k * .017), (1, 1, .12), 24)
    pot = lathe("pot", [(0, .92), (.11, .92), (.115, .93), (.115, 1.10), (.12, 1.105), (0, 1.12)], steel, 40)
    pot.location = (-.32, .20, 0)
