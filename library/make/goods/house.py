"""A bookshop, a chemist's, a hardware shop, and a shop that has a little of everything."""

from __future__ import annotations

import math

import numpy as np

import kit
from kit import block, lathe, mesh, stuff
from stage import Thing, haven, paint
from things import book, bottle, card, jar, packet, planks, shelving, stock, tin, tub


# ------------------------------------------------------------------------------------------------ books

def easel(rng, w: float = .155, h: float = .235, d: float = .024):
    """A book shown from the front, leaning."""
    b = book(rng, w, h, d, faced=True)
    b.lean = lambda x, y, z, turn=0.: b.put(x, y, z, (-13, 0, turn))
    return b


def pile(rng, x, y, z, n: int, some):
    for _ in range(n):
        t = some[int(rng.integers(len(some)))]
        t.put(x + rng.normal(0, .006), y + rng.normal(0, .006), z, float(rng.normal(0, 5)))
        z += t.h + .0005
    return z


def _flat(rng, n):
    """Books lying down, their backs to the street."""
    out = []
    for _ in range(n):
        w, h, d = float(rng.uniform(.020, .045)), float(rng.uniform(.20, .27)), float(rng.uniform(.14, .19))
        b = book(rng, w, h, d)
        r = b.put(0, 0, 0, (0, -90, 0))
        r.location = (h / 2, 0, w / 2)
        out.append(Thing(r, name="flat"))
    return out


def books_low(S):
    S.floor()
    rng = S.rng
    fronts, flat = [easel(rng, float(rng.uniform(.135, .19)), float(rng.uniform(.20, .27))) for _ in range(13)], _flat(rng, 9)
    x, k = -S.wide / 2 + .02, 0
    while x < S.wide / 2 - .12:
        if k % 3 == 1:
            z = pile(rng, x + .13, .14, 0, int(rng.integers(3, 7)), flat)
            t = fronts[k % 13]
            t.lean(x + .13, .13, z, float(rng.normal(0, 5)))
            x += .285
        else:
            t = fronts[k % 13]
            t.lean(x + t.w / 2, .10 + .05 * (k % 2), 0, float(rng.normal(0, 7)))
            x += t.w + .022
        k += 1


def books_tall(S):
    S.floor()
    rng = S.rng
    wood = planks("step", (.36, .22, .12), .5)
    fronts, flat = [easel(rng, float(rng.uniform(.15, .21)), float(rng.uniform(.22, .30))) for _ in range(20)], _flat(rng, 8)
    for z, y in ((.30, .20), (.58, .36), (.86, .50)):
        block("board", (S.wide, .20, .02), wood, .002, (0, y, z - .01))
        block("face", (S.wide, .008, .29), wood, 0, (0, y + .09, z - .15))
    k = 0
    for r, (z, y) in enumerate(((.30, .19), (.58, .35), (.86, .49))):
        x = -S.wide / 2 + .03 + .05 * r
        while x < S.wide / 2 - .13:
            if (k * 7 + r) % 11 == 3:
                pile(rng, x + .135, y, z, int(rng.integers(3, 6)), flat)
                x += .29
            else:
                t = fronts[(k * 7) % 20]
                t.lean(x + t.w / 2, y - .02, z, float(rng.normal(0, 3)))
                x += t.w + float(rng.uniform(.015, .05))
            k += 1


def books_wall(S):
    rng, W = S.rng, S.wide
    boards = [.12, .45, .77, 1.08, 1.38, 1.67, 1.94, 2.20]
    shelving(S, boards, .28, (.40, .26, .15), (.28, .18, .10), wood=True)
    some = [book(rng, float(rng.uniform(.014, .048)), float(rng.uniform(.185, .262)), float(rng.uniform(.13, .18))) for _ in range(120)]
    fronts, flat = [easel(rng, .15, .23) for _ in range(8)], _flat(rng, 7)
    for r, z in enumerate(boards[:-1]):
        for bay in range(3):
            x, end = -W / 2 + bay * W / 3 + .018, -W / 2 + (bay + 1) * W / 3 - .018
            leave = float(rng.uniform(0, .16)) if rng.random() < .4 else 0
            face = rng.random() < .22
            while x < end - leave - .012:
                if face and end - x < .55:
                    t = fronts[int(rng.integers(8))]
                    if x + t.w > end:
                        break
                    t.lean(x + t.w / 2, .06, z)
                    x += t.w + .02
                    continue
                t = some[int(rng.integers(120))]
                if x + t.w > end - leave:
                    break
                if t.h < boards[r + 1] - z - .03:
                    t.put(x + t.w / 2, .035 + t.d / 2 + abs(rng.normal(0, .006)), z, 0)
                    x += t.w + .0008
            if leave > .06 and not face:  # the last few lean on their neighbours
                t = some[int(rng.integers(120))]
                t.put(x + .03, .12, z + .002, (0, -14, 0))


# ------------------------------------------------------------------------------------------------ a chemist's

def _care(rng):
    boxes = [packet(rng, float(rng.uniform(.045, .13)), float(rng.uniform(.06, .16)), float(rng.uniform(.03, .05)), "care", paper=(.55, .03, .97), style=int(rng.choice([1, 3, 4, 5, 1]))) for _ in range(20)]
    pots = [bottle(rng, k, "care") for k in ("lotion", "pill", "tonic", "lotion", "pill", "lotion", "lotion", "pill", "tonic", "lotion")]
    pots += [bottle(rng, "lotion", "care", h=float(rng.uniform(.13, .23))) for _ in range(5)] + [jar(rng, .032, .055, "care", (.70, .69, .66)) for _ in range(4)]
    return boxes, pots


def chemist_low(S):
    S.floor()
    rng = S.rng
    boxes, pots = _care(rng)
    glass = paint("riser", (.70, .72, .72), .1, coat=1)
    for k in range(6):
        x = -S.wide / 2 + (k + .5) * S.wide / 6
        h = (.06, .16, .10)[k % 3]
        block("riser", (.34, .22, h), glass, .003, (x, .20, h / 2))
        t = (pots if k % 2 else boxes)[int(rng.integers(12))]
        n = max(2, min(4, int(.32 / (t.w + .01))))
        for up in range(n):  # a little pile of one thing
            for i in range(n - up):
                if t.h * (up + 1) + h > .52 or up and k % 2:
                    continue
                t.put(x + (i - (n - 1 - up) / 2) * (t.w + .008), .18, h + up * t.h, float(rng.normal(0, 3)))
        u = (boxes if k % 2 else pots)[int(rng.integers(14))]
        for i in range(3):
            u.put(x + (i - 1) * (u.w + .012) + rng.normal(0, .003), .055, 0, float(rng.normal(0, 8)))
        card(rng, .06, .036).put(x + .13, .02, 0)


def flowing(p, n: int = 8):
    """A blown glass outline through these points, without corners."""
    q = np.asarray([p[0], *p, p[-1]], float)
    out = [np.array(p[0], float)]
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        for t in np.arange(1, n + 1) / n:
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [(max(float(r), 0), float(z)) for r, z in out]


def chemist_tall(S):
    S.floor()
    rng = S.rng
    boxes, pots = _care(rng)
    glass, steel = paint("pane", (.86, .92, .91), .03, glass=.9, ior=1.3), paint("steel", (.55, .55, .56), .3, metal=1)
    # great show bottles of coloured water, as chemists have kept in their windows for three hundred years
    for x, c in ((-.95, (.02, .16, .42)), (-.62, (.42, .02, .02)), (.92, (.02, .30, .12))):
        p = [(0, 0), (.055, 0), (.058, .01), (.030, .035), (.045, .06), (.115, .17), (.125, .26), (.10, .35), (.032, .42), (.026, .50), (.036, .515), (0, .515)]
        lathe("show", flowing(p), stuff("water", c, .03, glass=.55, ior=1.35, coat=1), 96).location = (x, .34, .36)
        lathe("stopper", flowing([(0, 0), (.020, 0), (.012, .02), (.034, .06), (.028, .10), (0, .13)]), stuff("crystal", (.85, .9, .92), .02, glass=.8, coat=1), 48).location = (x, .34, .36 + .51)
    block("step", (S.wide, .30, .02), glass, .002, (0, .34, .35))
    block("under", (S.wide, .02, .34), paint("felt", (.62, .64, .62), .9), 0, (0, .46, .17))
    for z, y in ((.36, .34), (.66, .34), (.93, .34)):
        if z > .4:
            block("pane", (1.12, .24, .008), glass, .001, (.11, y, z - .004))
        x = -.42
        while x < .62:
            t = (pots if rng.random() < .5 else boxes)[int(rng.integers(14))]
            for _ in range(int(rng.integers(2, 5))):
                if x + t.w < .66:
                    t.put(x + t.w / 2, y - .02, z, float(rng.normal(0, 4)))
                    if rng.random() < .8:
                        t.put(x + t.w / 2 + .003, y + .07, z)
                x += t.w + .006
            x += .012
    for x in (-.44, .66):
        lathe("rod", [(0, .35), (.007, .35), (.007, 1.0), (0, 1.0)], steel, 16).location = (x, .34, 0)


def chemist_wall(S):
    rng = S.rng
    boards = [.14, .48, .79, 1.07, 1.34, 1.60, 1.86, 2.12]
    shelving(S, boards, .30, (.76, .76, .74), (.70, .71, .70), lip=(.32, .52, .50))
    boxes, pots = _care(rng)
    b2, p2 = _care(rng)
    big = [packet(rng, float(rng.uniform(.16, .24)), float(rng.uniform(.18, .27)), .11, "care", paper=(.55, .03, .97)) for _ in range(6)]
    tags = [card(rng, .038, .024) for _ in range(5)]
    for r, (z, up) in enumerate(zip(boards, boards[1:])):
        stock(S, z, up - z - .022, big + pots if r == 0 else (boxes + b2 if r % 2 else pots + p2 + boxes[:6]), tags=tags, stack=.6, most=5, depth=.27)


# ------------------------------------------------------------------------------------------------ hardware

def _tools():
    """Each hanging from its top, flat against what is behind it."""
    lay = dict(wooden_hammer_01=.33, handsaw_wood=.50, adjustable_wrench=.26, combination_wrench=.20, cross_pein_hammer=.31, pliers=.18, tongue_groove_pliers=.25, ratchet_wrench=.24, pipe_wrench=.34, screwdriver=.22, hatchet=.36, crowbar_01=.52, bolt_cutters_01=.55, garden_gloves_01=.26)
    out = {}
    for name, size in lay.items():
        t = haven(name, size)
        # lay its longest side upright, its next across, its thinnest to the wall
        d = np.array([t.w, t.d, t.h])
        order = np.argsort(d)[::-1]
        turn = {(0, 1, 2): (90, 0, 90), (0, 2, 1): (0, 90, 0), (1, 0, 2): (90, 0, 0), (1, 2, 0): (90, 0, 90), (2, 0, 1): (0, 0, 0), (2, 1, 0): (0, 0, 90)}[tuple(int(v) for v in order)]
        if tuple(int(v) for v in order) == (0, 1, 2):
            inner = t.put(0, 0, 0, (0, 0, 90))
            t = Thing(inner, name=name)
            turn = (90, 0, 0)
        elif tuple(int(v) for v in order) == (1, 2, 0):
            inner = t.put(0, 0, 0, (0, 0, 90))
            t = Thing(inner, name=name)
            turn = (0, 90, 0)
        out[name] = Thing(_stood(t, turn), name=name)
    return out


def _stood(t, turn):
    import bpy
    from mathutils import Vector
    from stage import everything
    r = t.put(0, 0, 0, turn)
    bpy.context.view_layer.update()
    pts = np.array([o.matrix_world @ Vector(c) for o in everything(r) if o.type == "MESH" for c in o.bound_box])
    lo, hi = pts.min(0), pts.max(0)
    r.location = (-(lo[0] + hi[0]) / 2, -hi[1], -hi[2])  # its top at the origin, its back at y = 0
    return r


def hardware_low(S):
    S.floor()
    rng = S.rng
    tins = [tub(rng, .085, .19), tub(rng, .085, .19), tub(rng, .055, .125), tub(rng, .055, .125)]
    x = -1.12
    for k, t in enumerate((tins[0], tins[2])):  # paint, built up
        n = 3 if k == 0 else 4
        for up in range(2 if k == 0 else 3):
            for i in range(n - up):
                t.put(x + t.w / 2 + (i + up * .5) * (t.w + .004), .17, up * t.h, float(rng.normal(0, 6)))
        x += n * (t.w + .004) + .03
    box = haven("metal_toolbox", .46)
    box.put(.13, .17, 0, 8)
    haven("Drill_01", .24).put(.44, .10, 0, 200)
    haven("watering_can_metal_01", .40).put(.68, .20, 0, 20)
    haven("wooden_bucket_01", .27).put(1.02, .19, 0)
    haven("measuring_tape_01", .085).put(.33, .02, 0, 15)
    haven("pastic_torch_6v", .19).put(-.10, .02, 0, -20)


def hardware_tall(S):
    S.floor()
    rng, W = S.rng, S.wide
    peg = paint("peg", (.56, .47, .34), .8)
    block("board", (W + .01, .012, 1.20), peg, 0, (0, .42, .60))
    hole = paint("hole", (.05, .04, .03), .9)
    dots = [(x, z) for x in np.arange(-W / 2 + .025, W / 2, .05) for z in np.arange(.05, 1.19, .05)]
    v, f = [], []
    for x, z in dots:
        b = len(v)
        v += [(x + math.cos(a) * .0035, .4135, z + math.sin(a) * .0035) for a in np.arange(6) * 1.0472]
        f.append(tuple(range(b + 5, b - 1, -1)))
    mesh("holes", v, f, hole, False)
    t = _tools()
    hook = paint("steel", (.55, .55, .56), .3, metal=1)
    row = [("handsaw_wood", 1), ("wooden_hammer_01", 2), ("adjustable_wrench", 3), ("hatchet", 1), ("pipe_wrench", 2), ("pliers", 3), ("cross_pein_hammer", 2), ("tongue_groove_pliers", 2)]
    x = -W / 2 + .03
    for name, n in row:
        q = t[name]
        for i in range(n):
            if x + q.w > W / 2 - .01:
                break
            q.put(x + q.w / 2, .405, 1.16, float(0))
            block("hook", (.004, .06, .004), hook, 0, (x + q.w / 2, .385, 1.155))
            x += q.w + .028
        x += .015
    x = -W / 2 + .05
    for name, n in [("combination_wrench", 6), ("screwdriver", 6), ("ratchet_wrench", 3), ("garden_gloves_01", 2), ("screwdriver", 5), ("pliers", 3), ("combination_wrench", 5)]:
        q = t[name]
        for i in range(n):
            if x + q.w > W / 2 - .01:
                break
            q.put(x + q.w / 2, .405, .76, 0, (1 - .06 * (i % 6)) if name == "combination_wrench" else 1)
            x += q.w + .022
        x += .035
    for x, c, r in ((-.95, (.62, .10, .02), .13), (-.15, (.05, .22, .07), .15), (.66, (.55, .42, .20), .12)):  # coils of flex, hose and rope
        m = stuff("coil", c, .5)
        for k in range(7):
            R, a = r * (1 + float(rng.normal(0, .025))), np.arange(12) * .5236
            o = lathe("coil", [(R + math.cos(q) * .006, math.sin(q) * .006) for q in a], m, 96, close=True)
            o.rotation_euler = (math.pi / 2 + float(rng.normal(0, .02)), 0, 0)
            o.location = (x + float(rng.normal(0, .004)), .33 + k * .010, .42 - R)


def hardware_wall(S):
    rng, W = S.rng, S.wide
    boards = [.12, .46, .78, 1.10]
    shelving(S, boards, .38, (.48, .50, .50), (.42, .36, .27))
    peg = paint("peg", (.56, .47, .34), .8)
    block("board", (W, .012, 1.0), peg, 0, (0, .355, 1.70))
    t = _tools()
    names = ["handsaw_wood", "wooden_hammer_01", "adjustable_wrench", "hatchet", "pipe_wrench", "pliers", "cross_pein_hammer", "tongue_groove_pliers", "screwdriver", "combination_wrench", "ratchet_wrench", "bolt_cutters_01", "crowbar_01", "garden_gloves_01"]
    for z, room in ((2.20, .50), (1.66, .36)):
        x = -W / 2 + .05
        while x < W / 2 - .06:
            q = t[names[int(rng.integers(len(names)))]]
            if q.h > room:
                continue
            for _ in range(int(rng.integers(2, 5))):
                if x + q.w > W / 2 - .03:
                    break
                q.put(x + q.w / 2, .345, z, float(0))
                x += q.w + .022
            x += .02
    paints = [tub(rng, .085, .19) for _ in range(4)] + [tub(rng, .055, .125) for _ in range(3)]
    boxes = [packet(rng, float(rng.uniform(.08, .20)), float(rng.uniform(.08, .16)), .10, "work", style=int(rng.choice([6, 1, 6, 4]))) for _ in range(9)]
    more = [bottle(rng, "lotion", "work", h=.22) for _ in range(3)] + [tin(rng, .034, .15, "work") for _ in range(3)] + [tin(rng, .031, .19, "work") for _ in range(3)]
    stock(S, .12, .315, paints, stack=0, depth=.36)
    stock(S, .46, .295, paints[4:] + more, stack=.6, depth=.36)
    stock(S, .78, .295, boxes + more, depth=.36)


# ------------------------------------------------------------------------------------------------ a little of everything

def _gifts(rng):
    names = dict(ceramic_vase_01=.26, ceramic_vase_02=.24, ceramic_vase_03=.22, ceramic_vase_04=.20, antique_ceramic_vase_01=.30, brass_vase_01=.27, brass_vase_02=.24, alarm_clock_01=.13, mantel_clock_01=.25, rubber_duck_toy=.11, carved_wooden_elephant=.16, boombox=.42, Camera_01=.15,
                 garden_gnome=.30, horse_statue_01=.24, vintage_oil_lamp=.30, Lantern_01=.28, jug_01=.20, pot_enamel_01=.26, vintage_electric_kettle=.24, desk_lamp_arm_01=.45, football=.22, standing_picture_frame_01=.24, standing_picture_frame_02=.22, chess_set=.42)
    turn = dict(boombox=0, Camera_01=0, standing_picture_frame_01=270, standing_picture_frame_02=270)
    return {k: haven(k, v, (0, 0, turn.get(k, 0))) for k, v in names.items()}


def _toys(rng):
    return [packet(rng, float(rng.uniform(.17, .32)), float(rng.uniform(.13, .25)), float(rng.uniform(.05, .09)), "gift") for _ in range(9)]


def general_low(S):
    S.floor()
    rng, g, toys = S.rng, _gifts(S.rng), _toys(S.rng)
    cups = haven("tea_set_01", .19, only="teapot")
    x = -S.wide / 2 + .02
    for k, name in enumerate(["alarm_clock_01", "ceramic_vase_04", "*", "rubber_duck_toy", "teapot", "Camera_01", "jug_01", "*", "carved_wooden_elephant", "standing_picture_frame_01", "ceramic_vase_03", "*", "alarm_clock_01"]):
        t = toys[k % 9] if name == "*" else cups if name == "teapot" else g[name]
        if x + t.w > S.wide / 2 - .01:
            break
        t.put(x + t.w / 2, .13 + rng.uniform(-.03, .05), 0, float(rng.normal(0, 9)))
        if rng.random() < .5:
            card(rng, .05, .032).put(x + t.w / 2 + .03, .0, 0)
        x += t.w + float(rng.uniform(.012, .04))


def general_tall(S):
    S.floor()
    rng, g, toys = S.rng, _gifts(S.rng), _toys(S.rng)
    wood = planks("step", (.36, .22, .12), .5)
    for z, y in ((.32, .22), (.64, .40)):
        block("board", (S.wide, .26, .022), wood, .002, (0, y, z - .011))
        block("face", (S.wide, .01, .30), wood, 0, (0, y + .12, z - .17))
    def row(z, y, names):
        x = -S.wide / 2 + .03
        for k, n in enumerate(names):
            t = toys[k % 9] if n == "*" else g[n]
            if x + t.w > S.wide / 2 - .02:
                break
            t.put(x + t.w / 2, y, z, float(rng.normal(0, 7)))
            x += t.w + float(rng.uniform(.02, .05))
    row(.32, .20, ["mantel_clock_01", "ceramic_vase_01", "*", "boombox", "brass_vase_02", "*", "pot_enamel_01", "football", "ceramic_vase_02", "*"])
    row(.64, .38, ["Lantern_01", "antique_ceramic_vase_01", "chess_set", "vintage_oil_lamp", "garden_gnome", "*", "desk_lamp_arm_01", "brass_vase_01", "horse_statue_01", "*"])


def general_wall(S):
    rng = S.rng
    boards = [.14, .56, .94, 1.30, 1.64, 1.96]
    shelving(S, boards, .38, (.66, .60, .50), (.56, .50, .42))
    g, toys = _gifts(rng), _toys(rng) + _toys(rng)
    all_ = list(g.values())
    bowls = [haven("wooden_bowl_01", .28), haven("wooden_bowl_02", .20)]
    stock(S, .14, .39, [t for t in all_ if t.h > .15] + toys, stack=.6, most=2)
    stock(S, .56, .35, all_ + toys[:6], stack=.5, most=3)
    stock(S, .94, .33, toys, stack=.8, most=3)
    stock(S, 1.30, .31, all_ + bowls, stack=.4, most=3)
    stock(S, 1.64, .29, all_ + toys[9:], stack=.4, most=3)
    stock(S, 1.96, .28, all_ + bowls, stack=.3, most=2)
