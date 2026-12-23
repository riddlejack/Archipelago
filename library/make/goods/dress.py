"""A clothes shop, a shoe shop, a luggage shop and a cloth merchant's."""

from __future__ import annotations

import math

import numpy as np

import figures as fig
import kit
from figures import edgewise, folded, handbag, hanger, shoe, woven
from kit import ball, block, lathe, mesh, stuff
from prints import INKS, PAPERS
from stage import Thing, haven, paint
from things import card, lin, planks, shelving

BLACK, NAVY, CAMEL, CREAM, WINE, GREY, OLIVE, RUST = (.60, .10, .10), (.61, .62, .26), (.09, .46, .70), (.11, .12, .92), (.98, .70, .42), (.6, .05, .48), (.17, .42, .36), (.045, .72, .62)


def clothes_full(S):
    """Four tailor's dummies: a frock, a suit, a long coat, a blouse and skirt; shoes and bags at their feet."""
    S.floor()
    rng = S.rng
    dress = Thing(*fig.form("f"), *fig.upper("f", "dress", woven(rng, "flower", (.62, .60, .34)), .006, None, top=1.472, scoop=.085), name="dress")
    suit = fig.suit(rng, woven(rng, "herring", NAVY, .12), woven(rng, "plain", (.58, .06, .97), rough=.7), woven(rng, "stripe", WINE, .09, .5))
    camel, cream = woven(rng, "plain", CAMEL, sheen=.6), woven(rng, "plain", CREAM)
    coat = Thing(*fig.form("f"), fig.front("f", 1.02, cream), *fig.upper("f", "coat-f", camel, .024, "long", vee=1.10), *fig.lapels("f", .028, 1.10, camel, .085),
                 fig.girdle("coat-f", 1.030, 1.075, .004, camel), *fig.buttons("f", .040, (.96, .84), paint("horn", (.03, .025, .02), .3), .012), name="coat")
    skirt = woven(rng, "check", OLIVE)
    blouse = Thing(*fig.form("f"), *fig.upper("f", "blouse", woven(rng, "plain", (.02, .45, .80)), .012, "long", top=1.480, scoop=.045), *fig.upper("f", "skirt", skirt, -.004, None, top=1.03), name="blouse")
    for k, (t, turn) in enumerate(((dress, -14), (suit, 10), (coat, 8), (blouse, -16))):
        t.put(-S.wide / 2 + (k + .5) * S.wide / 4 + float(rng.normal(0, .01)), .24 + (.05 if k % 2 else 0), .10, turn)
    block("platform", (S.wide, .44, .10), paint("platform", (.62, .60, .56), .7), .003, (0, .28, .05))
    # at their feet, low: shoes, bags, folded things
    fig.pair(rng, "pump", -.98, .13, .10, 24, (.45, .02, .02), True)
    handbag(rng, .27, .19, .10, (.22, .08, .03)).put(-.66, .14, .10, 12)
    fig.pair(rng, "oxford", -.20, .13, .10, -20, (.10, .035, .015))
    block("plinth", (.24, .22, .24), paint("plinth", (.70, .69, .66), .6), .003, (.60, .19, .22))
    handbag(rng, .22, .16, .08, (.020, .017, .016)).put(.60, .17, .34, -10)
    fig.pair(rng, "boot", .24, .12, .10, 18, (.05, .025, .012), True)
    fig.pair(rng, "flat", 1.03, .12, .10, -22, (.02, .06, .16), True)


def clothes_wall(S):
    """Three bays: shirts over shirts, folded knitwear under a rail, frocks and coats."""
    rng, W = S.rng, S.wide
    steel = paint("steel", (.55, .55, .56), .3, metal=1)
    back = planks("back|", (.52, .40, .28), .6)
    block("back", (W + .02, .01, S.high + .4), back, 0, (0, .46, S.high / 2))
    white = paint("shelf", (.70, .68, .63), .4, coat=.2)
    for k in range(3):
        block("post", (.03, .45, S.high + .4), white, .002, (-W / 2 + k * W / 3, .235, S.high / 2))
    for z in (2.12,):
        block("board", (W, .45, .03), white, .002, (0, .235, z))

    def rail(k, z):
        x0 = -W / 2 + k * W / 3
        o = lathe("rail", [(0, 0), (.0125, 0), (.0125, W / 3), (0, W / 3)], steel, 20)
        o.rotation_euler, o.location = (0, math.pi / 2, 0), (x0, .235, z)
        return x0 + .035, x0 + W / 3 - .035
    pot = [CREAM, (.58, .10, .95), (.60, .35, .80), NAVY, WINE, GREY, (.11, .30, .88), OLIVE, RUST, BLACK, (.96, .30, .80), (.45, .30, .50), CAMEL]

    def hung(k, z, long_, sleeve, kinds, thick):
        a, b = rail(k, z)
        x, some = a, []
        for _ in range(7):
            some.append(edgewise(rng, long_ * float(rng.uniform(.93, 1.05)), woven(rng, str(rng.choice(kinds)), pot[int(rng.integers(len(pot)))]), sleeve, thick * float(rng.uniform(.85, 1.2))))
        last, run = 0, 0
        while x < b - .03:
            if run <= 0:
                last, run = int(rng.integers(len(some))), int(rng.integers(2, 6))
            t = some[last]
            t.put(x + t.thick / 2, .235 + rng.normal(0, .006), z - .012, float(rng.normal(0, 4)))
            x += t.thick * float(rng.uniform(.92, 1.25))
            run -= 1
    hung(0, 2.03, .74, .56, ["plain", "plain", "stripe", "check", "herring"], .036)
    hung(0, 1.07, .72, .54, ["plain", "gingham", "stripe", "tartan"], .040)
    hung(2, 2.03, 1.28, .0, ["flower", "plain", "plain", "dot"], .050)
    # folded, by colour, on boards; over them two things shown from the front
    x0 = -W / 2 + W / 3
    for j, z in enumerate((.12, .46, .80, 1.12)):
        block("board", (W / 3, .43, .022), white, .0015, (x0 + W / 6, .235, z - .011))
        for i in range(3):
            c = pot[int(rng.integers(len(pot)))]
            jeans = j == 0
            mat = woven(rng, "herring" if jeans else str(rng.choice(["plain", "plain", "stripe"])), (.60, float(rng.uniform(.35, .65)), float(rng.uniform(.20, .55))) if jeans else c, .05 if jeans else .24, sheen=.2 if jeans else .7)
            t = [folded(rng, .285, .30, float(rng.uniform(.030, .040)), mat) for _ in range(3)]
            y, n = z, int(rng.integers(4, 8))
            for q in range(n):
                s = t[int(rng.integers(3))]
                s.put(x0 + .035 + .155 + i * .313 + rng.normal(0, .004), .20 + rng.normal(0, .005), y, float(rng.normal(0, 1.5)))
                y += s.h * .93
    a, b = rail(1, 2.03)
    for x, name, mat, sl in ((a + .24, "jumper", woven(rng, "stripe", NAVY, .12, sheen=.6), "long"), (a + .70, "blouse", woven(rng, "flower", CREAM), "short")):
        who = "m" if name == "jumper" else "f"
        t = Thing(*fig.upper(who, name, mat, .012, sl), name="shown")
        for o in kit.copy(t.root, (x, .26, 2.03 - 1.545), (0, 0, 0)).children:
            o.scale[1] = .55
        Thing(*hanger(), name="hanger").put(x, .26, 2.018)


def shoes_low(S):
    S.floor()
    rng = S.rng
    glass = paint("riser", (.66, .67, .66), .1, coat=1)
    kinds = [("oxford", (.10, .035, .013), 0), ("pump", (.35, .012, .016), 1), ("trainer", (.72, .71, .68), 0), ("loafer", (.22, .085, .03), 0), ("flat", (.02, .03, .07), 1), ("boot", (.26, .13, .05), 0), ("pump", (.018, .015, .014), 1), ("oxford", (.018, .014, .012), 0)]
    n = len(kinds)
    for k, (kind, c, small) in enumerate(kinds):
        x = -S.wide / 2 + (k + .5) * S.wide / n
        high = (.05, .16, .10, .22)[k % 4]
        block("riser", (.25, .26, high), glass, .003, (x, .20, high / 2))
        a, b = shoe(rng, kind, c, 1, bool(small)), shoe(rng, kind, c, -1, bool(small))
        way = -1 if k % 2 else 1
        a.put(x - .035 * way, .16, high, 62 * way + float(rng.normal(0, 4)))
        b.put(x + .045 * way, .27, high, 38 * way + float(rng.normal(0, 4)))
        card(rng, .055, .034).put(x + .08 * way, .045, 0, float(rng.normal(0, 8)))


def shoes_tall(S):
    S.floor()
    rng = S.rng
    wood = planks("step", (.40, .26, .15), .45)
    cloth_ = paint("felt", (.10, .12, .10), .95)
    for z, y, d in ((.30, .20, .22), (.58, .36, .20), (.86, .50, .20)):
        block("step", (S.wide, d, .02), wood, .002, (0, y, z - .01))
        block("face", (S.wide, .006, .28), cloth_, 0, (0, y + d / 2, z - .16))
    kinds = ["oxford", "pump", "trainer", "loafer", "boot", "flat"]
    pots = [None, (.30, .015, .02), (.72, .70, .66), (.24, .10, .04), (.05, .03, .02), (.02, .03, .06)]
    made = [(shoe(rng, k, p if q else None, 1, k in ("pump", "flat")), shoe(rng, k, p if q else None, -1, k in ("pump", "flat"))) for q, (k, p) in enumerate(zip(kinds * 2, pots + [(.30, .16, .07), (.02, .018, .017), (.03, .06, .14), (.10, .04, .015), (.20, .09, .035), (.60, .54, .44)]))]
    for r, (z, y, count) in enumerate(((.30, .19, 9), (.58, .35, 8), (.86, .49, 9))):
        for k in range(count):
            x = -S.wide / 2 + (k + .5) * S.wide / count
            a, b = made[(k * 5 + r * 3) % len(made)]
            way = 1 if (k + r) % 2 else -1
            a.put(x - .03 * way, y - .03, z, 68 * way + float(rng.normal(0, 4)))
            b.put(x + .03 * way, y + .055, z, 48 * way + float(rng.normal(0, 4)))


def shoes_wall(S):
    rng, W = S.rng, S.wide
    boards = [.16, .46, .76, 1.04, 1.32, 1.60, 1.88, 2.14]
    shelving(S, boards, .34, (.70, .67, .60), (.60, .55, .47))
    from things import packet
    boxes = [packet(rng, .30, .115, .19, "shoe", style=6 if q % 2 else 3, soft=.001) for q in range(6)]
    kinds = ["oxford", "pump", "trainer", "loafer", "boot", "flat", "trainer", "oxford"]
    made = [(shoe(rng, k, None, 1, k in ("pump", "flat")), shoe(rng, k, None, -1, k in ("pump", "flat"))) for k in kinds * 2]
    for r, z in enumerate(boards[:-1]):
        for bay in range(3):
            x0 = -W / 2 + bay * W / 3
            if r < 2:
                for i in range(3):
                    b = boxes[int(rng.integers(len(boxes)))]
                    for q in range(2):
                        if rng.random() < .93:
                            b.put(x0 + .035 + .155 + i * .312 + rng.normal(0, .003), .13, z + q * .117, float(rng.normal(0, 1.5)))
                continue
            for i in range(5):
                a, b = made[int(rng.integers(len(made)))]
                if a.h > .25:
                    continue
                way = 1 if rng.random() < .8 else -1
                x = x0 + .035 + (i + .5) * .186
                a.put(x - .025 * way, .11, z, 72 * way + float(rng.normal(0, 3)))
                b.put(x + .025 * way, .20, z, 60 * way + float(rng.normal(0, 3)))


# ------------------------------------------------------------------------------------------------ cloth by the metre

def bolt(rng, mat, w: float = .78, r: float = .06, flat: bool = False) -> Thing:
    """Cloth on its roll, standing up: ends of the tube show, and the last turn hangs a little loose."""
    n, turns = 72, 1
    a = np.linspace(0, 2 * np.pi * turns, n)
    nz = kit.noise2(int(rng.integers(1e6)), 14, .5, 2)
    v = np.linspace(0, 1, 30)
    A, V = np.meshgrid(a, v)
    R = r * (1 + .03 * nz(A * .5, V * 3)) + .004 * (A / a[-1])
    sx = 1.0 if not flat else 1.35
    sy = 1.0 if not flat else .42
    X, Y = np.cos(A) * R * sx, np.sin(A) * R * sy
    P = np.stack([X, Y, V * w], -1).reshape(-1, 3)
    f = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(29) for i in range(n - 1)]
    o = mesh("bolt", P, f, mat, True, np.stack([A * r, V * w], -1).reshape(-1, 2))
    core = lathe("core", [(0, -.02), (.018, -.02), (.018, w + .02), (.013, w + .02), (.013, w - .02), (0, w - .02)], paint("card", (.42, .30, .18), .9), 24)
    ends = []
    for z, way in ((w - .001, 1), (.001, -1)):  # the turns of it, seen from its ends
        k = 14
        v = [(math.cos(q) * R * sx, math.sin(q) * R * sy, z - way * (.004 if j % 2 else 0)) for j, R in enumerate(np.linspace(.016, r * .985, k)) for q in a]
        ends.append(mesh("end", v, [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(k - 1) for i in range(n - 1)], mat, False, [(p[0], p[1]) for p in v]))
    return Thing(o, core, *ends, name="bolt")


KINDS = "plain plain plain stripe check tartan flower flower dot herring gingham".split()


def _cloths(rng, n):
    return [woven(rng, KINDS[int(rng.integers(len(KINDS)))], None, float(rng.uniform(.14, .26)), sheen=.5) for _ in range(n)]


def draped(rng, mat, w: float, high: float, out: float) -> Thing:
    """Cloth let down from a height in folds that open toward the floor."""
    ph, nz = rng.uniform(0, 6), kit.noise2(int(rng.integers(1e6)), 16, .6, 3)

    def f(u, v):
        k = 5.5
        deep = .010 + .045 * v
        fold = np.sin(u * k * 2 * np.pi + ph + 1.4 * nz(u * 2, v * .8)) + .35 * np.sin(u * k * 4.6 * np.pi + 2 * nz(u, v))
        spread = .55 + .45 * v ** .8
        return (u - .5) * w * spread, -out * v ** 1.7 + deep * fold, high * (1 - v) + .012 * np.cos(u * 3) * v
    o = kit.sheet("drape", f, 220, 60, mat)
    o.data.uv_layers[0].data.foreach_set("uv", _metres(o, w, high))
    return Thing(o, name="drape")


def _metres(o, w, h):
    uv = np.empty(len(o.data.loops) * 2, np.float32)
    o.data.uv_layers[0].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2) * [w * 1.5, -h]
    return uv.astype(np.float32).ravel()


def fabrics_low(S):
    S.floor()
    rng, mats = S.rng, _cloths(S.rng, 11)
    rolls, laid = [bolt(rng, m, .42, .058) for m in mats], [folded(rng, .29, .24, float(rng.uniform(.028, .042)), m) for m in mats]
    x, k = -S.wide / 2, 0
    while x < S.wide / 2 - .10:  # folded lengths in stacks, and rolls lying down with their ends out
        if k % 3 == 2:
            for (dx, z) in ((0, .06), (.125, .06), (.0625, .168)):
                rolls[int(rng.integers(11))].put(x + .07 + dx, -.02, z, (-90, 0, 0))
            x += .27
        else:
            z = 0.
            for _ in range(int(rng.integers(4, 9))):
                t = laid[int(rng.integers(11))]
                t.put(x + .155 + rng.normal(0, .004), .13, z, float(rng.normal(0, 2)))
                z += t.h * .94
            x += .315
        k += 1


def fabrics_tall(S):
    S.floor()
    rng, mats = S.rng, _cloths(S.rng, 12)
    for k in range(5):
        x = -S.wide / 2 + (k + .5) * S.wide / 5
        draped(rng, mats[k], .46, .96 + .16 * (k % 2), .15).put(x, .26, 0)
        lathe("arm", [(0, 0), (.009, 0), (.009, 1.0 + .16 * (k % 2)), (.02, 1.0 + .16 * (k % 2)), (0, 1.01 + .16 * (k % 2))], paint("brass", (.55, .38, .13), .3, metal=1), 16).location = (x, .29, 0)
    for k in range(10):
        x = -S.wide / 2 + (k + .2) * S.wide / 10
        bolt(rng, mats[(k * 5 + 5) % 12], float(rng.uniform(.80, .98)), .05).put(x, .46, .02, (float(rng.uniform(-5, -1)), float(rng.normal(0, 2)), 0))


def fabrics_wall(S):
    rng, W = S.rng, S.wide
    boards = [.12, .98, 1.40, 1.80, 2.14]
    shelving(S, boards, .40, (.36, .23, .13), (.26, .17, .10), wood=True)
    mats = _cloths(rng, 30)
    rolls, laid = [(r, bolt(rng, m, float(rng.uniform(.66, .78)), r)) for m, r in zip(mats, rng.uniform(.042, .062, 30))], [folded(rng, .30, .30, float(rng.uniform(.036, .058)), m) for m in mats]
    for bay in range(3):
        x0, x1 = -W / 2 + bay * W / 3 + .02, -W / 2 + (bay + 1) * W / 3 - .02
        x = x0  # rolls on end below
        while x < x1 - .10:
            r, t = rolls[int(rng.integers(30))]
            if x + 2 * r > x1:
                break
            t.put(x + r, .12, .12, (float(rng.uniform(-4, 0)), float(rng.normal(0, 1)), float(rng.uniform(0, 360))))
            x += 2 * r + .006
        for z, room in ((.98, .39), (1.40, .37), (1.80, .31)):  # boards of cloth lying on one another, ends out
            for i in range(3):
                y, top = z, z + room - .05 - rng.random() * .08
                while y < top - .045:
                    t = laid[int(rng.integers(30))]
                    if y + t.h > top:
                        break
                    t.put(x0 + .152 + i * .316 + rng.normal(0, .004), .17 + rng.normal(0, .008), y, float(rng.normal(0, 1.5)))
                    y += t.h * .95


# ------------------------------------------------------------------------------------------------ luggage

def suitcase(rng, w: float, h: float, d: float, colour, kind: str = "shell") -> Thing:
    m = stuff("case", colour, .35 if kind == "shell" else .5, coat=.3)
    kit.grain(m, 300, .2, .0006)
    dark, steel = paint("black plastic", (.02, .02, .022), .45), paint("steel", (.55, .55, .56), .3, metal=1)
    parts, lift = [], 0
    if kind == "shell":
        lift = .035
        n = 9
        for k in range(n):  # ribs
            parts.append(block("rib", (w / n * .62, d + .006, h * .93), m, .003, (-w / 2 + (k + .5) * w / n, 0, lift + h / 2), 2))
        parts.append(block("case", (w, d, h), m, .035, (0, 0, lift + h / 2), 5))
        parts.append(block("zip", (w + .004, .008, h + .004), dark, .036, (0, 0, lift + h / 2), 4))
        for x in (-w * .38, w * .38):
            for y in (-d * .3, d * .3):
                parts.append(ball("wheel", .02, dark, (x, y, .02), (.6, 1, 1), 16))
        for x in (-w * .16, w * .16):
            parts.append(block("rod", (.012, .012, .12), steel, .002, (x, d * .3, lift + h + .05)))
        parts.append(block("grip", (w * .42, .024, .022), dark, .006, (0, d * .3, lift + h + .115), 3))
    else:
        strap = stuff("strap", tuple(v * .35 for v in colour), .45, coat=.2)
        gold = paint("gold", (.72, .50, .18), .25, metal=1)
        parts.append(block("case", (w, d, h), m, .018, (0, 0, h / 2), 4))
        for x in (-w * .28, w * .28):
            parts.append(block("strap", (.032, d + .006, h + .004), strap, .004, (x, 0, h / 2), 2))
            parts.append(kit.slab("buckle", .042, .036, .005, .004, gold, .001, at=(x, -d / 2 - .006, h * .66)))
        parts.append(fig.cord([(-.06, 0, h), (-.06, 0, h + .03), (0, 0, h + .042), (.06, 0, h + .03), (.06, 0, h)], .009, strap))
    return Thing(*parts, name="case")


SHELLS = [(.02, .022, .026), (.10, .012, .014), (.03, .08, .16), (.48, .49, .50), (.05, .16, .13), (.55, .33, .06), (.55, .42, .36)]
HIDES = [(.22, .085, .03), (.12, .045, .018), (.34, .19, .08), (.05, .035, .025), (.16, .03, .02)]


def luggage_low(S):
    S.floor()
    rng = S.rng
    x = -S.wide / 2 + .02
    for k, w in enumerate((.42, .30, .38, .26, .44, .30)):
        if k % 2 == 0:
            z = 0.
            for q in range(3 - (k // 2) % 2):
                t = suitcase(rng, w - q * .05, .13, .30, HIDES[(k + q) % 5], "hide")
                t.put(x + w / 2 + rng.normal(0, .006), .16, z, float(rng.normal(0, 4)))
                z += .131
        else:
            handbag(rng, w - .04, .20, .11).put(x + w / 2, .10, 0, float(rng.normal(0, 8)))
        x += w + .045
        if x > S.wide / 2 - .2:
            break


def luggage_tall(S):
    S.floor()
    rng = S.rng
    sizes = [(.46, .70, .28), (.40, .58, .24), (.35, .46, .20)]
    for k in range(3):
        x = -S.wide / 2 + (k + .5) * S.wide / 3
        c = SHELLS[(k * 3 + 1) % len(SHELLS)]
        for j, (dx, y) in enumerate(((-.16, .50), (.13, .36), (.30, .20))):
            w, h, d = sizes[j]
            suitcase(rng, w, h, d, c if k != 1 else HIDES[k], "shell").put(x + dx, y, 0, float(rng.normal(-12, 4)))


def luggage_wall(S):
    rng, W = S.rng, S.wide
    boards = [.12, .82, 1.36, 1.80, 2.16]
    shelving(S, boards, .42, (.66, .64, .59), (.44, .40, .34))
    for bay in range(3):
        x0 = -W / 2 + bay * W / 3 + .03
        for i in range(2):
            suitcase(rng, .42, .60 - .1 * ((i + bay) % 2), .24, SHELLS[int(rng.integers(len(SHELLS)))]).put(x0 + .235 + i * .47, .20, .12 - .011, float(rng.normal(0, 5)))
        for i in range(2):
            suitcase(rng, .40, .32, .15, HIDES[int(rng.integers(5))], "hide").put(x0 + .235 + i * .47, .18, .82, float(rng.normal(0, 5)))
        for z, h in ((1.36, .20), (1.80, .165)):
            for i in range(3):
                handbag(rng, float(rng.uniform(.22, .28)), h * float(rng.uniform(.85, 1)), .10).put(x0 + .16 + i * .31, .14, z, float(rng.normal(0, 10)))
