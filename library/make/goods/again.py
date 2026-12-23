"""A second window for each kind of shop, so that two of a kind in one street are not dressed alike. The shelves behind stay the same."""

from __future__ import annotations

import math

import numpy as np

import dress
import figures as fig
import fine
import food
import house
import kit
from figures import folded, handbag, shoe, woven
from garden import GOLDEN, one
from kit import ball, block, lathe, stuff
from stage import Thing, haven, paint
from things import bag, book, bottle, cabbage, card, carrots, grapes, jar, packet, planks, tin, tray, tub

PI = math.pi


def table(x: float, y: float, w: float, d: float, h: float, mat, leg: float = .035):
    block("table", (w, d, .028), mat, .004, (x, y, h - .014))
    for sx in (-1, 1):
        for sy in (-1, 1):
            block("leg", (leg, leg, h - .028), mat, .002, (x + sx * (w / 2 - leg), y + sy * (d / 2 - leg), (h - .028) / 2))


def stairs(S, steps, mat, face=None):
    """Boards one above the other across the whole window: (height, distance from the pane, depth)."""
    last = 0
    for z, y, d in steps:
        block("board", (S.wide, d, .02), mat, .002, (0, y, z - .01))
        block("face", (S.wide, .008, z - last), face or mat, 0, (0, y + d / 2 - .006, (z + last) / 2 - .01))
        last = z


def along(S, things, y, z, gap=(.02, .05), untidy: float = 6, start: float = .02):
    """One thing after another, as many as there is room for."""
    x = -S.wide / 2 + start
    for t in things:
        if x + t.w > S.wide / 2 - .005:
            break
        t.put(x + t.w / 2, y, z, float(S.rng.normal(0, untidy)))
        x += t.w + float(S.rng.uniform(*gap))


def pyramid(S, t, x, y, z, n: int, turn: float = 5):
    for up in range(n):
        for i in range(n - up):
            t.put(x + (i - (n - 1 - up) / 2) * (t.w + .003), y + float(S.rng.normal(0, .002)), z + up * t.h, float(S.rng.normal(0, turn)))


# ------------------------------------------------------------------------------------------------ things to eat and drink

def grocer_low2(S):
    """Roots, grapes and greens in sloping crates."""
    S.floor()
    rng, f = S.rng, food._fruit()
    f["potato"] = haven("sweet_potato", .115)
    n, w, d, tilt = 6, .375, .36, 30
    box = planks("box", (.42, .29, .16))
    heads, bunches, roots = [cabbage(rng), cabbage(rng, (.20, .035, .10), (.34, .10, .20), .068, .15)], [grapes(rng), grapes(rng, False)], [carrots(rng) for _ in range(2)]
    for k, kind in enumerate(("potato", "grapes", "carrots", "pomegranate", "greens", "onion")):
        x = -S.wide / 2 + (k + .5) * S.wide / n
        food.crate(S, x, .24, .16, w, d, tilt)
        block("under", (w - .02, .3, .12), box, .002, (x, .28, .06))
        t = math.radians(tilt)
        up = lambda v, h: (.24 + v * math.cos(t) - h * math.sin(t), .185 + v * math.sin(t) + h * math.cos(t))
        if kind in f:
            rows, across, size = {"potato": (6, 4, .062), "pomegranate": (4, 4, .086), "onion": (5, 5, .074)}[kind]
            food.heap(S, x, .24, .185, w - .03, d - .03, tilt, [f[kind]], rows, across, size)
        elif kind == "grapes":
            for j in range(2):
                for i in range(4):
                    y, z = up(-.075 + j * .13, .010 + .02 * j)
                    bunches[(i + j) % 2 if i > 1 else 0].put(x - .13 + i * .088, y, z, (tilt, 0, float(rng.normal(0, 10))))
        elif kind == "carrots":
            for j in range(3):
                for i in range(3):
                    y, z = up(-.07 + j * .075, .012 + j * .018)
                    roots[(i + j) % 2].put(x - .11 + i * .11, y, z, (tilt, 0, float(rng.normal(0, 5))))
        else:
            for j in range(3):
                for i in range(3):
                    y, z = up(-.11 + j * .11, .0)
                    heads[(i + j) % 2].put(x - .115 + i * .115, y, z, (tilt + float(rng.uniform(-10, 10)), 0, float(rng.uniform(0, 360))), .82)
        card(rng, .13, .10, {"potato": "Potatoes", "grapes": "Grapes", "carrots": "Carrots", "pomegranate": "Ripe", "greens": "Cabbage", "onion": "Onions"}[kind], .02).put(x + rng.uniform(-.06, .06), .055, .135, (-12, 0, float(rng.normal(0, 4))))


def grocer_tall2(S):
    """Dry goods on three steps: tins built up, sacks, jars, packets."""
    S.floor()
    rng = S.rng
    stairs(S, ((.34, .20, .22), (.62, .38, .20)), planks("box", (.42, .29, .16)))
    tins = [tin(rng, .037, .11, style=s) for s in (0, 1, 3)] + [tin(rng, .05, .12, style=2)]
    pots, sacks, packs = [jar(rng, .042, .14) for _ in range(5)], [bag(rng, .19, .28, .09) for _ in range(3)], [packet(rng, float(rng.uniform(.11, .17)), float(rng.uniform(.17, .25)), .06) for _ in range(5)]
    oil = [bottle(rng, "oil", "food") for _ in range(2)]
    for k, x in enumerate((-.96, -.16, .66)):
        pyramid(S, tins[k], x, .37, .62, 4)
    for k, x in enumerate((-.62, -.45, .22, .36, 1.04)):
        (packs + sacks)[k + 1].put(x, .38, .62, float(rng.normal(0, 5)))
    along(S, [t for g in ((pots[0],) * 3, (sacks[0],), (oil[0],) * 3, (pots[1],) * 4, (packs[0],) * 2, (sacks[1],), (pots[2],) * 3, (oil[1],) * 3, (packs[1],) * 2, (sacks[2],), (pots[3],) * 4) for t in g], .18, .34, (.004, .014), 5)


def bakery_low2(S):
    """Loaves in baskets and long trays."""
    S.floor()
    rng, B = S.rng, food._bread(S.rng)
    cr, basket = haven("croissant", .15), haven("wicker_basket_01", .40)
    t = tray(.44, .32, .085)
    x = -S.wide / 2
    for k, kind in enumerate(("cob", "bun", "croissant", "tin", "roll")):
        m = x + (k + .5) * S.wide / 5
        t.put(m, .19, 0)
        if kind == "croissant":
            for l in range(3):
                for j in range(3 - l):
                    for i in range(4 - l):
                        cr.put(m + (i - (3 - l) / 2) * .10 + rng.normal(0, .004), .10 + j * .08 + l * .04, .045 + l * .040, (0, float(rng.normal(0, 6)), float(rng.normal(80, 9))), .92)
        else:
            sx, sy, h, nx, ny, layers, turn = {"cob": (.20, .15, .075, 2, 2, 2, 0), "bun": (.092, .092, .042, 4, 3, 3, 0), "tin": (.125, .20, .11, 3, 1, 2, 90), "roll": (.098, .088, .040, 4, 3, 3, 0)}[kind]
            for l in range(layers):
                for j in range(max(1, ny - l)):
                    for i in range(nx - l):
                        B[kind][int(rng.integers(len(B[kind])))].put(m + (i - (nx - 1 - l) / 2) * sx + rng.normal(0, .003), .19 + (j - (max(1, ny - l) - 1) / 2) * sy, .030 + l * h, float(rng.normal(turn, 7)))
        card(rng, .09, .055, str(rng.choice(["Rye", "Fresh", "Today", "Seeded", "Butter"])), .02).put(m + rng.uniform(-.12, .12), .010, .03)


def bakery_tall2(S):
    """A cake in tiers between two stands of small ones."""
    S.floor()
    rng = S.rng
    cloth = woven(rng, "plain", (.11, .10, .95), .24, sheen=.4)
    block("table", (S.wide, .40, .42), cloth, .004, (0, .32, .21))
    china, cream = paint("china", (.78, .77, .74), .15, coat=.6), stuff("cream", (.80, .75, .66), .4, sub=.2, coat=.1)
    # three tiers, swags of icing, sugar roses
    from garden import rose
    z = .47
    lathe("drum", [(0, .42), (.20, .42), (.20, .45), (0, .45)], china, 64, round_=.003).location = (0, .32, 0)
    lathe("drum", [(0, .45), (.19, .45), (.19, .47), (0, .47)], china, 64, round_=.003).location = (0, .32, 0)
    heads = [Thing(*rose(rng, (.78, .60, .46), (.80, .48, .44), .020, .6)[:1], name="sugar rose") for _ in range(2)]
    for r, h in ((.165, .13), (.115, .115), (.070, .10)):
        lathe("tier", [(0, 0), (r, 0), (r, h), (0, h)], cream, 72, round_=.007).location = (0, .32, z)
        for i in range(int(r * 170)):
            a = i / int(r * 170) * 2 * PI
            ball("bead", .0075, cream, (math.cos(a) * r, .32 + math.sin(a) * r, z + .005), n=10)
        m = int(r * 60)
        for i in range(m):
            a0, a1 = i / m * 2 * PI, (i + 1) / m * 2 * PI
            fig.cord([(math.cos(a0 + (a1 - a0) * q) * (r + .002), .32 + math.sin(a0 + (a1 - a0) * q) * (r + .002), z + h - .012 - .028 * math.sin(PI * q)) for q in np.linspace(0, 1, 9)], .0035, cream, res=2)
        z += h
        for i in range(3):
            a = -PI / 2 + (i - 1) * .42 + .3 * (r - .1) * 10
            heads[i % 2].put(math.cos(a) * r * .86, .32 + math.sin(a) * r * .86, z, (40, 0, math.degrees(a) + 90))
    for i in range(5):
        heads[i % 2].put(math.cos(i * GOLDEN) * .022, .32 + math.sin(i * GOLDEN) * .022, z, (25, 0, i * 100))
    small, whole = [[food.small_cake(rng, k) for _ in range(3)] for k in range(3)], [food.cake(rng, k, r) for k, r in ((3, .12), (0, .10), (1, .11), (2, .10))]
    for x, way in ((-.56, 1), (.56, -1)):  # stands of three plates
        for l, (r, h) in enumerate(((.17, .43), (.13, .60), (.09, .76))):
            lathe("plate", [(0, 0), (r * .7, 0), (r, .012), (r * .98, .015), (r * .7, .005), (0, .005)], china, 56).location = (x, .32, h)
            n = int(2 * PI * (r - .035) / .078)
            for i in range(n):
                small[(l + (way > 0)) % 2][i % 3].put(x + math.cos(i * 2 * PI / n) * (r - .040), .32 + math.sin(i * 2 * PI / n) * (r - .040), h + .006, float(rng.uniform(0, 90)))
        lathe("rod", [(0, .42), (.005, .42), (.005, .90), (0, .90)], paint("steel", (.55, .55, .56), .3, metal=1), 12).location = (x, .32, 0)
        ball("knob", .014, china, (x, .32, .91), n=20)
    s = [food.stand(.15, .10), food.stand(.14, .17)]
    for k, x in enumerate((-1.02, -.80, .82, 1.04)):
        q = k % 2 if x < 0 else 1 - k % 2
        s[q].put(x, .40 if q else .24, .42)
        whole[k].put(x, .40 if q else .24, .42 + (.17 if q else .10) - .001, float(rng.uniform(0, 90)))


def bar_low2(S):
    """Bottles lying in their boxes."""
    S.floor((.16, .10, .06))
    rng = S.rng
    b = [bottle(rng, "wine", "drink") for _ in range(6)]
    straw, box = stuff("straw", (.52, .38, .16), .95), tray(.36, .34, .10, slats=False)
    kit.grain(straw, 30, 1.0, .02, stretch=(1, 9, 9))
    for k in range(4):
        x = -S.wide / 2 + .22 + k * .60
        box.put(x, .20, 0)
        ball("straw", 1, straw, (x, .20, .045), (.165, .155, .035), 24)
        for i in range(3):
            b[(k * 2 + i) % 6].put(x - .115 + i * .115, .055, .085, (-86, 0, float(rng.normal(0, 3))))
        glass = food.glass_(.040, .21) if k % 2 else food.glass_(.036, .10, "tumbler")
        for i in range(3):
            glass.put(x + .245 + (i % 2) * .085, .09 + i * .085, 0)
        card(rng, .08, .05).put(x + rng.uniform(-.08, .08), .012, .012)


def bar_tall2(S):
    """Casks with bottles standing on them."""
    S.floor((.16, .10, .06))
    rng = S.rng
    cask = haven("wine_barrel_01", .78)
    b = food._spirits(rng, 16)
    for k in range(3):
        x = -S.wide / 2 + .36 + k * .84
        cask.put(x, .36, 0, 40 * k)
        for i in range(8):
            a, q = i * GOLDEN + k, .17 * math.sqrt((i + .3) / 8)
            b[(i * 3 + k * 5) % 16].put(x + math.cos(a) * q, .34 + math.sin(a) * q * .8, .78, float(rng.normal(0, 12)))
    crate = tray(.36, .30, .24)
    for k in range(2):
        x = .06 + k * .84 - .84 + (0 if k else 0)
        x = -S.wide / 2 + .78 + k * .84
        crate.put(x, .30, 0, 3)
        crate.put(x + .01, .31, .245, -4)
        for i in range(6):
            b[(i + k * 6) % 16].put(x - .11 + (i % 3) * .11, .24 + (i // 3) * .12, .30, float(rng.normal(0, 9)))


# ------------------------------------------------------------------------------------------------ things to read, to put on, to mend with

def books_low2(S):
    """One new book many times over, in a fan, and its neighbours in short rows."""
    S.floor()
    rng = S.rng
    felt = paint("felt green", (.035, .085, .055), .95)
    block("cloth", (S.wide, .42, .012), felt, 0, (0, .20, .006))
    news, flat = [house.easel(rng, .15, .225) for _ in range(5)], house._flat(rng, 8)
    x = -S.wide / 2 + .10
    for k in range(5):
        for i in range(3):  # three of a kind, one behind the other
            news[k].lean(x + i * .055, .08 + i * .085, .012 + .001 * i, -6)
        house.pile(rng, x + .335, .16, .012, int(rng.integers(2, 6)), flat)
        x += .485
    for k in range(5):
        card(rng, .07, .045).put(-S.wide / 2 + .22 + k * .485, .010, .012)


def books_tall2(S):
    """Towers of books, one leaning on each, before a case of old ones."""
    S.floor()
    rng = S.rng
    wood = planks("step", (.30, .17, .09), .5)
    some, flat, fronts = [book(rng, float(rng.uniform(.020, .050)), float(rng.uniform(.19, .27)), .16) for _ in range(44)], house._flat(rng, 14), [house.easel(rng, float(rng.uniform(.15, .20)), float(rng.uniform(.22, .28))) for _ in range(8)]
    for z in (.42, .74):
        block("board", (S.wide, .20, .02), wood, .002, (0, .50, z - .01))
    block("back", (S.wide, .01, 1.04), wood, 0, (0, .60, .52))
    block("board", (S.wide, .20, .02), wood, .002, (0, .50, 1.04))
    for z in (.42, .74):
        x = -S.wide / 2 + .01
        while x < S.wide / 2 - .055:
            t = some[int(rng.integers(44))]
            t.put(x + t.w / 2, .49, z, 0)
            x += t.w + .001
    for k in range(7):
        x = -S.wide / 2 + (k + .5) * S.wide / 7
        z = house.pile(rng, x, .20 + .05 * (k % 2), 0, (9, 15, 6, 12, 8, 16, 11)[k], flat)
        fronts[k].lean(x, .22 + .05 * (k % 2), z, float(rng.normal(0, 7)))


def chemist_low2(S):
    """Scents on glass blocks."""
    S.floor()
    rng = S.rng
    boxes, pots = house._care(rng)
    glass = paint("riser", (.70, .72, .72), .1, coat=1)
    gold = paint("gold", (.72, .50, .18), .25, metal=1)
    made = []
    for k in range(6):
        c = [(.70, .30, .10), (.60, .20, .28), (.20, .45, .50), (.72, .62, .30), (.30, .20, .45), (.40, .52, .26)][k]
        w, h = (.052, .070, .060)[k % 3], (.075, .062, .095)[k % 3]
        m = stuff("scent", c, .03, coat=1, glass=.45, ior=1.4)
        body = kit.slab("flask", w, h, .026, (.006, .022, .012)[k % 3], m, .003, at=(0, 0, h / 2)) if k % 2 == 0 else lathe("flask", house.flowing([(0, 0), (w * .30, 0), (w * .52, h * .35), (w * .35, h * .85), (w * .12, h), (0, h)]), m, 48)
        parts = [body, lathe("neck", [(0, h - .002), (.008, h - .002), (.008, h + .010), (0, h + .010)], gold, 24), (ball("stopper", .013, stuff("crystal", (.85, .9, .92), .02, glass=.8, coat=1), (0, 0, h + .020), n=24) if k % 3 else block("cap", (.020, .020, .024), gold, .002, (0, 0, h + .021)))]
        made.append(Thing(*parts, name="scent"))
    for k in range(9):
        x = -S.wide / 2 + (k + .5) * S.wide / 9
        h = (.05, .13, .21)[k % 3]
        block("riser", (.21, .20, h), glass, .003, (x, .24, h / 2))
        made[k % 6].put(x, .19, h, float(rng.normal(0, 8)), 1.5)
        b = boxes[(k * 3) % 20]
        b.put(x + .055, .27, h, float(rng.normal(-14, 5)))
        for i in range(3):
            (made[(k + 2) % 6] if k % 2 else pots[(k * 2) % 14]).put(x + (i - 1) * .068, .06, 0, float(rng.normal(0, 8)))


def chemist_tall2(S):
    """Pyramids of one box, and pots by the row on glass."""
    S.floor()
    rng = S.rng
    boxes, pots = house._care(rng)
    glass, steel = paint("pane", (.86, .92, .91), .03, glass=.9, ior=1.3), paint("steel", (.55, .55, .56), .3, metal=1)
    white = paint("white board", (.72, .73, .72), .35, coat=.3)
    block("counter", (S.wide, .36, .36), white, .004, (0, .34, .18))
    for k, x in enumerate((-.73, .09, .91)):
        t = packet(rng, .085, .12, .05, "care", paper=(.55, .03, .97), style=(1, 3, 4)[k])
        pyramid(S, t, x, .33, .36, 5, 2)
    for x0 in (-1.17, -.36, .46):
        for sx in (0, .32):
            lathe("rod", [(0, .36), (.006, .36), (.006, 1.16), (0, 1.16)], steel, 14).location = (x0 + sx, .42, 0)
        for j, z in enumerate((.62, .86, 1.08)):
            block("pane", (.34, .20, .008), glass, .001, (x0 + .16, .36, z - .004))
        for z in (.36, .62, .86):
            x = x0 + .02
            t = (pots if rng.random() < .6 else boxes)[int(rng.integers(14))]
            while x + t.w < x0 + .32:
                if t.h < .21:
                    t.put(x + t.w / 2, .33, z, float(rng.normal(0, 4)))
                x += t.w + .008


def hardware_low2(S):
    """Boxes of screws, lamps, a row of planes and paint."""
    S.floor()
    rng = S.rng
    tins = [tub(rng, .055, .125) for _ in range(4)]
    bin_ = tray(.17, .17, .055, slats=False)
    brass, zinc = paint("brass", (.55, .38, .13), .3, metal=1), paint("steel", (.55, .55, .56), .3, metal=1)
    screw = {m: Thing(lathe("screw", [(0, 0), (.0026, .004), (.0030, .040), (.0060, .046), (0, .047)], q, 12), name="screw") for m, q in (("b", brass), ("z", zinc))}
    for k in range(6):
        x = -1.10 + k * .19
        bin_.put(x, .13, 0)
        for i in range(130):
            screw["b" if k % 2 else "z"].put(x + rng.uniform(-.070, .070), .13 + rng.uniform(-.070, .070), .015 + .035 * rng.random(), (float(rng.uniform(60, 120)), 0, float(rng.uniform(0, 360))), .7 + .15 * (k % 3))
        card(rng, .06, .04).put(x, .018, 0)
        tins[k % 4].put(x, .28, 0, float(rng.normal(0, 8)))
        tins[(k + 1) % 4].put(x, .28, .125, float(rng.normal(0, 8))) if k % 3 else None
    haven("Lantern_01", .30).put(.17, .20, 0, 10)
    haven("metal_jerrycan_green", .34).put(.42, .24, 0, 12)
    haven("spray_paint_bottles", .24).put(.68, .14, 0, 0)
    haven("wooden_bucket_02", .30).put(.98, .22, 0)


def hardware_tall2(S):
    """A ladder, brooms, and paint built up."""
    S.floor()
    rng = S.rng
    tins = [tub(rng, .085, .19) for _ in range(3)]
    wood = planks("box", (.42, .29, .16))
    block("bench", (1.16, .34, .05), wood, .004, (-.60, .32, .40))
    for x in (-1.12, -.08):
        block("leg", (.06, .30, .375), wood, .003, (x, .32, .1875))
    pyramid(S, tins[0], -.86, .30, .425, 3)
    pyramid(S, tins[1], -.32, .30, .425, 3)
    haven("metal_toolbox", .44).put(-.60, .30, .02, 6)
    haven("wooden_ladder_02", 1.04).put(.28, .40, 0, 0)
    haven("plastic_broom", 1.10).put(.62, .45, 0, 10)
    haven("wooden_broom", 1.12).put(.78, .45, 0, -8)
    haven("watering_can_metal_01", .42).put(.62, .24, 0, 200)
    for i in range(4):
        tins[2].put(1.00 + (i % 2) * .02, .28, i * .19, float(rng.normal(0, 8)))
    tins[0].put(.92, .14, 0, 9)


def general_low2(S):
    S.floor()
    rng, toys = S.rng, house._toys(S.rng)
    g = {k: haven(k, v, only="teapot" if k == "tea_set_01" else None) for k, v in dict(vintage_electric_kettle=.24, brass_goblets=.17, brass_pot_01=.20, wooden_bowl_02=.20, chess_set=.36, brass_diya_lantern=.22, wooden_candlestick=.26, jug_01=.20, ceramic_vase_02=.23, vintage_oil_lamp=.29, tea_set_01=.19).items()}
    along(S, [g["tea_set_01"], g["wooden_candlestick"], g["brass_pot_01"], toys[0], g["vintage_oil_lamp"], g["wooden_bowl_02"], g["jug_01"], g["chess_set"], g["brass_diya_lantern"], g["ceramic_vase_02"], g["vintage_electric_kettle"]], .16, 0, (.012, .035), 8)
    for x in np.arange(-1.05, 1.15, .32):
        card(rng, .05, .032).put(float(x + rng.normal(0, .03)), .006, 0)


def general_tall2(S):
    """A chair and a small table, lamps, a clock, cushions, a mirror."""
    S.floor()
    rng = S.rng
    wood = planks("step", (.36, .22, .12), .5)
    haven("Rockingchair_01", .98).put(-.84, .44, 0, 24)
    haven("throw_pillows_01", .36, only="pillow02").put(-.86, .30, .40, (14, 0, 12))
    table(-.12, .34, .46, .34, .52, wood)
    haven("desk_lamp_arm_01", .52).put(-.20, .36, .52, 20)
    haven("mantel_clock_01", .24).put(.02, .30, .52, -6)
    haven("treasure_chest", .52).put(-.12, .28, 0, 5)
    haven("standing_chalkboard_01", .90).put(.40, .50, 0, 0)
    haven("ClassicNightstand_01", .56).put(.86, .38, 0, 0)
    haven("antique_ceramic_vase_01", .34).put(.78, .36, .56 if False else .555, 0)
    haven("horse_statue_01", .26).put(1.00, .34, .555, -20)
    haven("wicker_basket_01", .36).put(.46, .22, 0)


def shoes_low2(S):
    """Each pair on its own box."""
    S.floor()
    rng = S.rng
    boxes = [packet(rng, .30, .11, .19, "shoe", style=6 if q % 2 else 3, soft=.001) for q in range(4)]
    kinds = [("trainer", (.05, .12, .28), 0), ("boot", (.10, .035, .013), 0), ("flat", (.42, .02, .03), 1), ("oxford", (.22, .09, .03), 0), ("pump", (.60, .54, .44), 1), ("trainer", (.72, .71, .68), 0), ("loafer", (.018, .014, .012), 0)]
    for k, (kind, c, small) in enumerate(kinds):
        x = -S.wide / 2 + (k + .5) * S.wide / 7
        n = (1, 2, 1, 3, 2, 1, 2)[k]
        for i in range(n):
            boxes[(k + i) % 4].put(x, .22, i * .1105, float(rng.normal(0, 3)))
        way = 1 if k % 2 else -1
        a, b = shoe(rng, kind, c, 1, bool(small)), shoe(rng, kind, c, -1, bool(small))
        a.put(x - .02 * way, .17, n * .1105, 70 * way + float(rng.normal(0, 5)))
        b.put(x + .02 * way, .27, n * .1105, 52 * way + float(rng.normal(0, 5)))
        card(rng, .06, .036).put(x + .06 * way, .05, 0, float(rng.normal(0, 7)))


def shoes_tall2(S):
    """Pairs on little round tables of many heights."""
    S.floor()
    rng = S.rng
    top, steel = planks("round", (.42, .26, .14), .4), paint("brass", (.55, .38, .13), .3, metal=1)
    kinds = [("boot", (.05, .03, .02), 0), ("pump", (.30, .012, .02), 1), ("oxford", (.24, .10, .04), 0), ("trainer", (.72, .70, .66), 0), ("pump", (.02, .02, .05), 1), ("loafer", (.30, .16, .07), 0), ("boot", (.24, .10, .035), 0), ("flat", (.60, .30, .30), 1), ("oxford", (.018, .014, .012), 0), ("trainer", (.40, .05, .04), 0)]
    spots = [(-1.02, .24, .40), (-.78, .46, .84), (-.54, .22, .58), (-.28, .46, .92), (-.04, .22, .42), (.22, .46, .80), (.46, .22, .60), (.70, .46, .93), (.92, .22, .44), (1.10, .46, .78)]
    for k, ((x, y, z), (kind, c, small)) in enumerate(zip(spots, kinds)):
        lathe("round", [(0, z - .018), (.135, z - .018), (.140, z - .009), (.135, z), (0, z)], top, 48).location = (x, y, 0)
        lathe("post", [(0, 0), (.09, 0), (.09, .008), (.012, .016), (.009, .03), (.009, z - .02), (.03, z - .018), (0, z - .018)], steel, 28).location = (x, y, 0)
        a, b = shoe(rng, kind, c, 1, bool(small)), shoe(rng, kind, c, -1, bool(small))
        way = 1 if k % 2 else -1
        a.put(x - .02 * way, y - .05, z, 66 * way)
        b.put(x + .03 * way, y + .045, z, 46 * way)


def clothes_full2(S):
    """An overcoat, a slip of a dress, a jumper over a shirt, a blouse with a belted skirt."""
    S.floor()
    rng = S.rng
    tweed, shirt = woven(rng, "herring", (.08, .25, .42), .10), woven(rng, "plain", (.58, .10, .95), .24, .7)
    coat = Thing(*fig.form("m"), fig.front("m", 1.02, shirt, wide=1.25), fig.collar(shirt, r=.069, spread=.50), fig.tie("m", 1.14, woven(rng, "stripe", dress.WINE, .06, .5)), *fig.upper("m", "coat-m", tweed, .022, "long", vee=1.12), *fig.lapels("m", .025, 1.12, tweed, .085), *fig.buttons("m", .036, (1.08, .96, .84), paint("horn", (.03, .025, .02), .3), .012), name="coat")
    slip = Thing(*fig.form("f"), *fig.upper("f", "slip", woven(rng, "plain", dress.WINE, .24, .45, .5), .013, None, top=1.472, scoop=.095), name="slip")
    jumper = Thing(*fig.form("m"), fig.collar(woven(rng, "gingham", (.60, .4, .7), .05)), *fig.upper("m", "jumper", woven(rng, "plain", dress.OLIVE, .10, .95, .8), .014, "long"), name="jumper")
    skirt = woven(rng, "tartan", (.98, .7, .42), .20)
    blouse = Thing(*fig.form("f"), *fig.upper("f", "blouse", woven(rng, "dot", dress.CREAM, .12), .010, "short", top=1.480, scoop=.04), *fig.upper("f", "skirt", skirt, -.004, None, top=1.03), fig.girdle("blouse", .985, 1.02, .005, paint("belt", (.05, .02, .012), .4, coat=.3)), name="blouse")
    for k, (t, turn) in enumerate(((slip, 14), (coat, -10), (blouse, 12), (jumper, -8))):
        t.put(-S.wide / 2 + (k + .5) * S.wide / 4 + float(rng.normal(0, .01)), .24 + (.05 if k % 2 else 0), .10, turn)
    block("platform", (S.wide, .44, .10), planks("platform oak", (.40, .27, .15), .5), .003, (0, .28, .05))
    fig.pair(rng, "pump", -.90, .13, .10, -24, (.05, .012, .02), True)
    fig.pair(rng, "boot", -.12, .13, .10, 20, (.10, .035, .015))
    block("plinth", (.26, .22, .18), planks("platform oak", (.40, .27, .15), .5), .003, (-.60, .17, .19))
    handbag(rng, .24, .17, .09, (.30, .03, .03)).put(-.60, .16, .28, 8)
    fig.pair(rng, "flat", .22, .12, .10, -18, (.30, .16, .07), True)
    block("plinth", (.34, .24, .12), planks("platform oak", (.40, .27, .15), .5), .003, (.62, .17, .16))
    z = .22
    for q in range(4):
        t = folded(rng, .27, .22, .036, woven(rng, "plain", (dress.CAMEL, dress.NAVY, dress.RUST, dress.CREAM)[q], .10, .95, .7))
        t.put(.62, .16, z, float(rng.normal(0, 2)))
        z += t.h * .95
    fig.pair(rng, "trainer", 1.02, .12, .10, 22, (.70, .69, .66))


def fabrics_low2(S):
    """Balls of wool in baskets, buttons in jars, ribbons on reels."""
    S.floor()
    rng = S.rng
    pots = [(.60, .10, .06), (.72, .48, .12), (.10, .28, .30), (.66, .60, .50), (.36, .12, .24), (.14, .20, .10), (.50, .28, .26), (.08, .12, .26)]
    balls = []
    for k, c in enumerate(pots):
        m = stuff("wool", c, .95, sheen=.6)
        parts = [ball("in", .040, m, n=20)]
        for j in range(26):  # wound every way
            a, b = rng.uniform(0, 2 * PI), math.acos(rng.uniform(-1, 1))
            u = np.array([math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), -math.sin(b)])
            v = np.array([-math.sin(a), math.cos(a), 0])
            nrm = np.cross(u, v)
            off = float(rng.uniform(-.020, .020))
            r = math.sqrt(.0425 ** 2 - off ** 2)
            parts.append(fig.cord([u * math.cos(q) * r + v * math.sin(q) * r + nrm * off for q in np.linspace(0, 2 * PI, 25)], .0026, m, True, 2))
        balls.append(one(*parts, name="wool"))
    basket = haven("wicker_basket_01", .40)
    for k in range(3):
        x = -S.wide / 2 + .24 + k * .80
        basket.put(x, .20, 0, 6)
        for i in range(24):
            a, q = i * GOLDEN, math.sqrt((i % 14 + .5) / 14) * .125
            balls[(i * 3 + k) % 8].put(x + math.cos(a) * q, .20 + math.sin(a) * q * .75, basket.h * .52 + .045 + (.06 if i > 13 else 0) + (1 - (q / .125) ** 2) * .02, tuple(float(v) for v in rng.uniform(0, 360, 3)))
        for i in range(6):  # reels of ribbon on a stick
            c = stuff("ribbon", pots[(i + k * 2) % 8], .35, sheen=.5)
            o = lathe("reel", [(.010, 0), (.032, 0), (.032, .020), (.010, .020)], c, 36, close=True)
            o.location = (x + .30, .10, .012 + i * .0235)
        g = stuff("glass", (.80, .88, .86), .03, glass=.9, ior=1.2, coat=1)
        for i in range(2):
            X, Y = x + .40 + i * .10, .17 + .04 * i
            for q in range(150):
                a, r = rng.uniform(0, 2 * PI), .032 * math.sqrt(rng.random())
                o = lathe("button", [(0, 0), (.008, 0), (.0085, .0015), (.007, .0025), (0, .0018)], stuff("b", pots[int(rng.integers(8))], .3, coat=.4), 12) if q < 8 else None
                if o:
                    made = Thing(o, name="button") if q < 8 else None
                    fabrics_low2.some = (getattr(fabrics_low2, "some", []) + [made])[-8:]
                fabrics_low2.some[int(rng.integers(len(fabrics_low2.some)))].put(X + math.cos(a) * r, Y + math.sin(a) * r, .006 + .095 * q / 150, tuple(float(v) for v in rng.uniform(-50, 50, 3)))
            lathe("jar", [(0, 0), (.040, 0), (.040, .115), (.034, .125), (.034, .135)], g, 36).location = (X, Y, 0)
            lathe("lid", [(0, .133), (.036, .133), (.036, .146), (0, .148)], paint("brass", (.55, .38, .13), .3, metal=1), 32).location = (X, Y, 0)


def fabrics_tall2(S):
    """Rolls lying on one another, and two dummies with cloth thrown over the shoulder."""
    S.floor()
    rng, mats = S.rng, dress._cloths(S.rng, 14)
    wood = planks("step", (.36, .22, .12), .5)
    r = .055
    rolls = [Thing(dress.bolt(rng, m, .74, r).put(0, 0, 0, (0, 90, 0)), name="roll") for m in mats]
    for x0 in (-1.16, .10):
        block("rack", (.80, .24, .06), wood, .003, (x0 + .39, .34, .03))
        for l in range(6):
            for j in range(2):
                rolls[int(rng.integers(14))].put(x0 + .02 + rng.normal(0, .008), .29 + j * .115, .06 + r + l * .100, float(rng.normal(0, .6)))
        for l in range(4):
            folded(rng, .32, .26, .045, mats[(l * 3 + int(x0 > 0)) % 14]).put(x0 + .22, .33, .665 + l * .043, float(rng.normal(0, 3)))
        for l in range(6):
            folded(rng, .30, .26, .040, mats[(l * 5 + 2 + int(x0 > 0)) % 14]).put(x0 + .57, .33, .665 + l * .038, float(rng.normal(0, 3)))
    for k, x in enumerate((-.16, 1.06)):
        dress.draped(rng, mats[k * 3 + 1], .34, 1.08, .12).put(x, .26, .02)
        lathe("arm", [(0, 0), (.09, 0), (.09, .010), (.010, .018), (.009, 1.10), (.02, 1.10), (0, 1.115)], paint("brass", (.55, .38, .13), .3, metal=1), 24).location = (x, .29, 0)


def jewels_low2(S):
    """Watches on a long stair, rings before them."""
    S.floor()
    rng, t = S.rng, fine._treasure(S.rng)
    block("cloth", (S.wide, .40, .010), fine.velvet(1), 0, (0, .20, .005))
    for up in range(2):
        block("stair", (S.wide, .08, .07 * (up + 1)), fine.velvet(2), .002, (0, .235 + up * .08, .010 + .035 * (up + 1)))
        for i in range(24):
            t["watches"][(i * 5 + up * 2) % 6].put(-S.wide / 2 + (i + .5 + .5 * up) * S.wide / 24 - .02, .235 + up * .08, .0105 + .07 * (up + 1), (-24, 0, 0))
    x = -S.wide / 2 + .06
    for k in range(7):
        q = t["trays"][(0, 2, 0, 2, 0, 0, 2)[k]]
        q.put(x + q.w / 2, .10, .010, float(rng.normal(0, 3)))
        x += q.w + .125
    for k in range(8):
        card(rng, .036, .024, str(int(rng.integers(4, 90)) * 10)).put(-S.wide / 2 + (k + .97) * S.wide / 8, .03, .010)


def jewels_tall2(S):
    """Pillars, each with one neck on it, and gold hung in rows behind."""
    S.floor()
    rng = S.rng
    ivory, board = paint("ivory", (.62, .58, .51), .5, coat=.2), fine.velvet(0)
    block("back", (S.wide, .012, .74), board, 0, (0, .50, .79))
    block("under", (S.wide, .10, .42), paint("silk", (.33, .30, .27), .6, sheen=.3), .002, (0, .46, .21))
    for k in range(30):  # chains on the board
        x, L = -S.wide / 2 + (k + .5) * S.wide / 30, float(rng.uniform(.20, .34))
        m = fine._metal(int(k // 5) % 3)
        fig.cord([(x - .022, .488, 1.13), (x - .018, .485, 1.13 - L * .6), (x, .484, 1.13 - L), (x + .018, .485, 1.13 - L * .6), (x + .022, .488, 1.13)], .0013 + .0008 * (k % 3), m, res=8)
        fine._gem(k % 6, .007, (x, .480, 1.123 - L * .9)).rotation_euler = (PI / 2, 0, 0)
    for k in range(8):
        x, h = -S.wide / 2 + (k + .5) * S.wide / 8, (.40, .58, .46, .64)[k % 4]
        lathe("pillar", [(0, 0), (.085, 0), (.085, .02), (.070, .03), (.066, h - .03), (.085, h - .02), (.085, h), (0, h)], ivory, 48, round_=.002).location = (x, .24, 0)
        fine.bust(rng, .25, (0, 1, 0, 0)[k % 4], k * 3 % 4, k, k + 2).put(x, .22, h, float(rng.normal(0, 6)))


def electric_low2(S):
    """Telephones in one long row, and what goes with them."""
    S.floor()
    rng, w = S.rng, fine._wares(S.rng)
    white = paint("white board", (.72, .73, .72), .35, coat=.3)
    block("bench", (S.wide, .20, .05), white, .003, (0, .12, .025))
    phones, boxes = [fine.phone(rng, k) for k in range(6)], [packet(rng, float(rng.uniform(.09, .14)), float(rng.uniform(.09, .15)), .06, "tech") for _ in range(6)]
    for i in range(20):
        phones[(i * 5) % 6].put(-S.wide / 2 + (i + .5) * S.wide / 20, .13, .05, float(rng.normal(0, 3)))
        card(rng, .040, .026).put(-S.wide / 2 + (i + .5) * S.wide / 20, .045, .05)
    along(S, [boxes[0], w["speaker"], boxes[1], boxes[2], w["shelf speaker"], w["gamepad"], boxes[3], w["Camera_01"], boxes[4], w["speaker"], boxes[5], boxes[0], w["alarm_clock_01"], boxes[2], w["shelf speaker"], boxes[1]], .33, 0, (.01, .025), 5)


def electric_tall2(S):
    """One great screen, columns of sound, and boxes built up."""
    S.floor()
    rng, w = S.rng, fine._wares(S.rng)
    board = paint("grey board", (.36, .37, .38), .5)
    block("stand", (1.30, .36, .34), board, .004, (-.42, .38, .17))
    fine.flat(rng, 1.20, 2).put(-.42, .40, .34)
    for x in (-1.13, .29):
        fine.speaker(rng, .15, .92, True).put(x, .42, 0)
    boxes = [packet(rng, float(rng.uniform(.24, .32)), float(rng.uniform(.16, .22)), .14, "tech") for _ in range(4)]
    for x, n in ((.58, 4), (.93, 3)):
        z = 0.
        for i in range(n):
            t = boxes[(i + n) % 4]
            t.put(x + rng.normal(0, .008), .34, z, float(rng.normal(0, 4)))
            z += t.h + .001
        (w["laptop"] if n == 3 else w["cassette_player"]).put(x, .32, z, float(rng.normal(0, 6)))
    w["gaming_console"].put(-.76, .285, .34, 6)
    w["gamepad"].put(-.10, .27, .34, -12)


def luggage_low2(S):
    """Handbags on blocks."""
    S.floor()
    rng = S.rng
    ivory = paint("ivory", (.62, .58, .51), .5, coat=.2)
    C = [(.30, .02, .025), (.018, .016, .015), (.34, .19, .08), (.05, .12, .10), (.55, .50, .42), (.12, .045, .018), (.03, .05, .12)]
    for k in range(7):
        x, h = -S.wide / 2 + (k + .5) * S.wide / 7, (.04, .16, .09)[k % 3]
        block("block", (.29, .24, h), ivory, .003, (x, .20, h / 2))
        handbag(rng, float(rng.uniform(.22, .27)), float(rng.uniform(.15, .19)), .09, C[k]).put(x, .19, h, float(rng.normal(0, 8)))
        card(rng, .06, .036).put(x + .08, .045, 0)


def luggage_tall2(S):
    """Trunks and cases built up, bags on top."""
    S.floor()
    rng = S.rng
    H = dress.HIDES
    for x0, lot in ((-1.16, ((.74, .30, .34, 0), (.66, .20, .30, 2), (.54, .16, .26, 1), (.44, .13, .24, 4))), (-.36, ((.62, .24, .32, 3), (.56, .18, .28, 0), (.40, .14, .24, 2))), (.26, ((.66, .34, .34, 1), (.60, .20, .30, 4), (.44, .15, .26, 3)))):
        z, w0 = 0., lot[0][0]
        for w, h, d, c in lot:
            dress.suitcase(rng, w, h, d, H[c], "hide").put(x0 + w0 / 2 + rng.normal(0, .015), .34, z, float(rng.normal(0, 3)))
            z += h + .002
        handbag(rng, .30, .19, .12, H[(len(lot) + 1) % 5]).put(x0 + w0 / 2, .32, z, float(rng.normal(0, 9)))
    dress.suitcase(rng, .36, .56, .22, dress.SHELLS[2]).put(1.05, .20, 0, -14)
