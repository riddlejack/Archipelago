"""A grocer's, a baker's and a bar's."""

from __future__ import annotations

import math

import numpy as np

import kit
from kit import block, lathe, mesh, stuff
from stage import Thing, haven, paint, printed
from things import bag, bottle, cabbage, card, carrots, grapes, jar, lin, loaf, melon, orange, packet, planks, shelving, stock, tin, tomato, tray


def heap(S, x: float, y: float, z: float, w: float, d: float, tilt: float, fruit: list, rows: int, across: int, size: float, layers: int = 3, wild: bool = True):
    """Fruit set out in a tilted crate the way a careful grocer does it: every row lies in the hollows of the one before."""
    rng, t = S.rng, math.radians(tilt)
    for l in range(layers):
        for j in range(rows - l):
            for i in range(across - ((j + l) % 2)):
                u = -w / 2 + (i + .5 + .5 * ((j + l) % 2)) * w / across + rng.normal(0, size * .03)
                v = -d / 2 + (j + .5 + l * .5) * d / rows + rng.normal(0, size * .02)
                h = l * size * .72 + rng.normal(0, size * .03)
                f = fruit[int(rng.integers(len(fruit)))]
                f.put(x + u, y + v * math.cos(t) - h * math.sin(t), z + v * math.sin(t) + h * math.cos(t), (float(rng.uniform(-40, 40)), float(rng.uniform(-40, 40)), float(rng.uniform(0, 360))) if wild else (tilt, 0, float(rng.normal(0, 6))), float(rng.uniform(.93, 1.06)))


def _fruit():
    return dict(apple=haven("food_apple_01", .078), lemon=haven("lemon", .085), lime=haven("food_lime_01", .062), pear=haven("food_pears_asian_01", .085), kiwi=haven("food_kiwi_01", .065), avocado=haven("food_avocado_01", .10),
                pomegranate=haven("food_pomegranate_01", .095), onion=haven("yellow_onion", .08), potato=haven("sweet_potato", .16), orange=orange(), tomato=tomato())


def crate(S, x, y, z, w, d, tilt, h=.075):
    c = tray(w, d, h)
    t = math.radians(tilt)
    c.put(x, y + math.sin(t) * .02, z - .025, (tilt, 0, 0))


def grocer_low(S):
    S.floor()
    f, rng = _fruit(), S.rng
    w, d, tilt, n = .455, .36, 30, 5
    lay = [("tomato", 6, 7, .068, "Tomatoes"), ("lemon", 5, 6, .072, "Lemons"), ("apple", 5, 6, .076, "Apples"), ("avocado", 5, 7, .066, "Avocados"), ("orange", 5, 6, .078, "Oranges")]
    for k, (name, rows, across, size, say) in enumerate(lay):
        x = -S.wide / 2 + (k + .5) * S.wide / n
        crate(S, x, .24, .16, w, d, tilt)
        block("under", (w - .02, .3, .12), planks("box", (.42, .29, .16)), .002, (x, .28, .06))
        heap(S, x, .24, .185, w - .03, d - .03, tilt, [f[name]], rows, across, size)
        card(rng, .13, .10, say, .02).put(x + rng.uniform(-.08, .08), .055, .135, (-12, 0, float(rng.normal(0, 4))))
    # in front, on the boards: a few loose things
    for x, t in ((-.93, "onion"), (-.02, "kiwi"), (.98, "lime")):
        for q in range(9):
            f[t].put(x + rng.uniform(-.13, .13), -.035 + rng.uniform(-.03, .03), 0, (float(rng.uniform(-30, 30)), 0, float(rng.uniform(0, 360))))


def grocer_tall(S):
    S.floor()
    f, rng, W = _fruit(), S.rng, S.wide
    # behind: a step with crates of greens on it, tins built up, sacks, baskets, bananas on their hooks
    block("step", (W, .34, .40), planks("box", (.42, .29, .16)), .002, (0, .33, .20))
    cans = [tin(rng, .037, .11, style=st, ink=ink) for st, ink in ((0, (.01, .85, .72)), (1, (.36, .72, .40)))]
    for x0, t in ((-.93, cans[0]), (.62, cans[1])):
        for up in range(6):
            for i in range(6 - up):
                t.put(x0 + (i - (5 - up) / 2) * .078, .30 + rng.normal(0, .002), .40 + up * .111, float(rng.normal(0, 5)))
    basket = haven("wicker_basket_01", .42)
    basket.put(-.38, .32, .40, 8)
    for q in range(26):
        a, r = rng.random() * 6.283, rng.random() ** .5 * .12
        f["pomegranate" if q % 3 else "pear"].put(-.38 + math.cos(a) * r, .31 + math.sin(a) * r * .8, .40 + basket.h * .52 + (1 - (r / .12) ** 2) * .10 + rng.uniform(0, .02), (float(rng.uniform(-50, 50)), float(rng.uniform(-50, 50)), 0))
    greens = [cabbage(rng), cabbage(rng, (.12, .28, .05), (.30, .44, .12), .07, .5), cabbage(rng, (.20, .035, .10), (.34, .10, .20), .068, .15)]
    crate(S, .16, .29, .43, .50, .34, 24, .09)
    for j in range(3):
        for i in range(4):
            greens[(i + j) % 3].put(.16 - .18 + i * .12 + rng.normal(0, .006), .19 + j * .10, .44 + j * .05, (float(rng.uniform(-35, -5)), float(rng.uniform(-15, 15)), float(rng.uniform(0, 360))), float(rng.uniform(.8, .95)))
    m = [melon(), melon(False)]
    for x, y, z, k in ((1.00, .30, .40, 0), (1.20, .36, .40, 1), (1.09, .25, .57, 1), (.93, .40, .40, 1)):
        m[k].put(x, y, z, (float(rng.uniform(-20, 20)), float(rng.uniform(-20, 20)), float(rng.uniform(0, 360))))
    # a rail under the top with what hangs from it
    lathe("rail", [(0, -W / 2), (.009, -W / 2), (.009, W / 2), (0, W / 2)], paint("steel", (.55, .55, .56), .3, metal=1), 16).rotation_euler = (0, math.pi / 2, 0)
    import bpy
    rail = bpy.context.collection.objects["rail"]
    rail.location = (0, .30, 1.165)
    hand = haven("bananas", .27, only="bananas_bunch")
    for x in (-.70, -.50, .36, .56):
        hand.put(x + rng.normal(0, .02), .30, 1.150 - .25, (float(rng.uniform(-8, 8)), float(rng.uniform(-10, 10)), float(rng.uniform(-50, 50))))
        block("cord", (.003, .003, .06), paint("cord", (.5, .42, .28), .9), 0, (x, .30, 1.14))
    for x in (-.14, .92):  # onions on a string
        for q in range(15):
            a = q * 2.4
            f["onion"].put(x + math.cos(a) * .035, .30 + math.sin(a) * .035, 1.06 - q * .021, (float(rng.uniform(100, 140)), 0, math.degrees(a)), .72)
        block("cord", (.004, .004, .10), paint("cord", (.5, .42, .28), .9), 0, (x, .30, 1.12))


def grocer_wall(S):
    rng = S.rng
    shelving(S, [.14, .52, .86, 1.19, 1.52, 1.84, 2.14], .38, (.66, .65, .61), (.52, .51, .48), lip=(.80, .79, .74))
    tins = [tin(rng, float(rng.choice([.033, .037, .043, .05])), float(rng.choice([.07, .11, .11, .12])), "food") for _ in range(16)]
    packs = [packet(rng, float(rng.uniform(.07, .20)), float(rng.uniform(.13, .29)), float(rng.uniform(.04, .08)), "food") for _ in range(18)]
    glass = [bottle(rng, k, "food") for k in ("oil", "tonic", "lotion", "oil", "beer", "wine")] + [jar(rng, float(rng.uniform(.03, .045)), float(rng.uniform(.09, .15))) for _ in range(8)]
    bags = [bag(rng, float(rng.uniform(.10, .19)), float(rng.uniform(.16, .28)), .07) for _ in range(8)]
    big = [bottle(rng, "jug", "care", h=.29) for _ in range(4)] + [packet(rng, .19, .27, .10, "food") for _ in range(4)] + [bag(rng, .24, .33, .12) for _ in range(3)]
    tags = [card(rng, .042, .026) for _ in range(6)]
    for z, room, what in ((.14, .355, big + bags), (.52, .315, tins + jars_of(glass) + bags), (.86, .305, tins + packs), (1.19, .305, glass + tins), (1.52, .295, packs + bags), (1.84, .275, tins + glass)):
        stock(S, z, room, what, tags=tags)


def jars_of(glass):
    return [g for g in glass if g.root.name.startswith("jar")]


# ------------------------------------------------------------------------------------------------ bread and cakes

def stand(r: float, h: float, mat=None) -> Thing:
    m = mat or paint("china", (.78, .77, .74), .15, coat=.6)
    return Thing(lathe("stand", [(0, 0), (r * .5, 0), (r * .48, .008), (.016, .02), (.014, h * .6), (.03, h - .012), (r * .96, h - .010), (r, h + .004), (r * .985, h + .006), (r * .95, h - .002), (0, h - .002)], m, 56, round_=.003), name="stand")


def cake(rng, kind: int = 0, r: float = .10) -> Thing:
    """Iced, layered or with fruit on it."""
    cream, choc, pink, sponge = stuff("cream", (.80, .74, .62), .4, sub=.2, coat=.1), stuff("choc", (.055, .02, .008), .22, coat=.5), stuff("icing", (.76, .40, .42), .35, coat=.2), stuff("sponge", (.62, .36, .13), .9)
    kit.grain(sponge, 160, .8, .002)
    parts, h = [], .085
    if kind == 0:  # chocolate, cream rosettes and cherries
        parts.append(lathe("cake", [(0, 0), (r, 0), (r, h), (0, h)], choc, 64, round_=.008))
        for k in range(10):
            a = k * .6283
            parts.append(lathe("rose", [(0, 0), (.017, 0), (.018, .006), (.011, .012), (.012, .016), (.004, .024), (0, .026)], cream, 14))
            parts[-1].location = (math.cos(a) * r * .78, math.sin(a) * r * .78, h)
            parts.append(kit.ball("cherry", .009, stuff("cherry", (.42, .008, .01), .1, coat=1), (math.cos(a) * r * .78, math.sin(a) * r * .78, h + .030), n=16))
    elif kind == 1:  # sponge with jam between, sugar on top
        parts += [lathe("low", [(0, 0), (r, 0), (r, .036), (0, .036)], sponge, 56, round_=.007), lathe("jam", [(0, .034), (r * .98, .034), (r * .99, .042), (0, .042)], stuff("jam", (.40, .01, .015), .1, coat=.8), 56), lathe("cream", [(0, .041), (r * .985, .041), (r * 1.0, .052), (0, .052)], cream, 56, round_=.003),
                  lathe("up", [(0, .051), (r, .051), (r * .99, .088), (0, .092)], sponge, 56, round_=.010), lathe("sugar", [(0, .0925), (r * .90, .0895), (0, .0935)], stuff("sugar", (.80, .79, .77), .9), 48)]
    elif kind == 2:  # iced in pink with piping
        parts.append(lathe("cake", [(0, 0), (r, 0), (r, h), (0, h)], pink, 64, round_=.012))
        for k in range(26):
            a = k / 26 * 6.283
            for z, q in ((0, r * 1.0), (h, r * .90)):
                parts.append(kit.ball("bead", .011, cream, (math.cos(a) * q, math.sin(a) * q, z + .006), (1, 1, .85), 12))
    else:  # a tart, fruit laid in rings
        crust = stuff("tart", (.50, .26, .08), .6)
        a = np.linspace(0, 2 * np.pi, 121)
        fl = 1 + .035 * np.cos(a * 24)
        v = [(math.cos(q) * r * s * w, math.sin(q) * r * s * w, z) for s, z in ((.86, 0), (1.0, .030), (.93, .030), (.92, .020)) for q, w in zip(a, fl)]
        parts.append(mesh("crust", v, [(j * 121 + i, j * 121 + i + 1, (j + 1) * 121 + i + 1, (j + 1) * 121 + i) for j in range(3) for i in range(120)], crust))
        parts.append(lathe("custard", [(0, .022), (r * .93, .022), (0, .024)], stuff("custard", (.72, .46, .10), .2, coat=.8), 48))
        for ring, (q, n, c) in enumerate(((.80, 22, (.42, .012, .015)), (.55, 15, (.05, .03, .12)), (.30, 8, (.46, .02, .02)), (.0, 1, (.05, .03, .12)))):
            m = stuff("berry", c, .12, coat=1)
            for k in range(n):
                t = k / n * 6.283 + ring
                parts.append(kit.ball("berry", .0125 if ring != 1 else .010, m, (math.cos(t) * r * q, math.sin(t) * r * q, .030), n=14))
    return Thing(*parts, name="cake")


def small_cake(rng, kind: int) -> Thing:
    if kind == 0:  # a bun in paper with a swirl
        c = [(.72, .30, .36), (.75, .68, .52), (.10, .04, .015), (.30, .50, .42)][int(rng.integers(4))]
        a = np.linspace(0, 6.283, 61)
        v = [(math.cos(q) * R * (1 + .05 * math.cos(q * 20)), math.sin(q) * R * (1 + .05 * math.cos(q * 20)), z) for R, z in ((.024, 0), (.034, .038)) for q in a]
        cup = mesh("cup", v, [(i, i + 1, i + 62, i + 61) for i in range(60)], stuff("cup", (.60, .52, .40), .7), False)
        t = np.linspace(0, 1, 90)
        import figures
        coil = figures.cord([(math.cos(q * 20) * .026 * (1 - q * .92), math.sin(q * 20) * .026 * (1 - q * .92), .040 + q * .040) for q in t], .0085, stuff("swirl", c, .35, sub=.1))
        return Thing(cup, lathe("top", [(0, .036), (.033, .036), (.030, .046), (0, .050)], stuff("top", c, .4), 32), coil, name="small cake")
    if kind == 1:  # a ring, glazed
        c = [(.10, .035, .012), (.74, .35, .40), (.78, .74, .66)][int(rng.integers(3))]
        a = np.linspace(0, 6.283, 25)[:-1]
        ring = lambda n, r, z, m: lathe(n, [(.030 + math.cos(q) * r, z + math.sin(q) * r * .82) for q in a], m, 40, close=True)
        parts = [ring("dough", .017, .015, stuff("dough", (.50, .24, .07), .55)), ring("glaze", .0172, .0185, stuff("glaze", c, .15, coat=.8))]
        for _ in range(26):
            q, w = rng.random() * 6.283, rng.uniform(.020, .040)
            parts.append(block("strand", (.006, .0016, .0016), stuff("s", lin([(.98, .7, .85), (.13, .8, .95), (.58, .6, .8), (.35, .6, .7)][int(rng.integers(4))]), .5), 0, (math.cos(q) * w, math.sin(q) * w, .033), 1))
            parts[-1].rotation_euler[2] = rng.random() * 3
        return Thing(*parts, name="ring")
    # an éclair
    m = stuff("choux", (.55, .30, .10), .6)
    b = kit.ball("choux", 1, m, (0, 0, .018), (.030, .068, .020), 28)
    t = kit.ball("ice", 1, stuff("choc", (.055, .02, .008), .15, coat=.7), (0, 0, .0235), (.026, .062, .0165), 28)
    return Thing(b, t, name="eclair")


def _bread(rng):
    return {k: [loaf(rng, k) for _ in range(n)] for k, n in (("tin", 2), ("cob", 3), ("stick", 3), ("bloomer", 2), ("roll", 2), ("bun", 2))}


def bakery_low(S):
    S.floor()
    rng = S.rng
    china, marble = paint("china", (.78, .77, .74), .15, coat=.6), paint("slab", (.70, .69, .67), .15, coat=.4)
    small = [[small_cake(rng, k) for _ in range(3)] for k in range(3)]
    cr = haven("croissant", .15)
    x = -S.wide / 2
    for k, w in enumerate((.42, .38, .40, .42, .38, .40)):
        mid = x + w / 2
        block("tray", (w - .03, .30, .012), marble if k % 2 else paint("steel", (.55, .55, .56), .3, metal=1), .003, (mid, .17, .055))
        block("foot", (w - .10, .22, .05), china, .003, (mid, .18, .025))
        if k in (0, 3):
            for j in range(4):
                for i in range(3):
                    cr.put(mid + (i - 1) * .125 + (j % 2) * .02 + rng.normal(0, .004), .06 + j * .068, .063 + j * .020, (0, float(rng.normal(0, 5)), float(rng.normal(8, 9))), .80)
        else:
            t = small[{1: 0, 2: 1, 4: 2, 5: 0}[k]]
            r = {1: .085, 2: .092, 4: .150, 5: .085}[k]
            n = int((w - .05) / r)
            for j in range(3):
                for i in range(n):
                    t[(i + j) % 3 if k != 2 else (i // 2) % 3].put(mid + (i - (n - 1) / 2) * r, .07 + j * .09, .062 + j * .02, float(rng.normal(80 if k == 4 else 0, 6)))
        card(rng, .085, .05, str(rng.choice(["Butter", "Fresh", "Today", "Plum", "Almond"]))).put(mid + rng.uniform(-.1, .1), .008, 0)
        x += w


def bakery_tall(S):
    S.floor()
    rng, B = S.rng, _bread(S.rng)
    wood = planks("step", (.40, .26, .15), .5)
    for z, y in ((.34, .22), (.66, .42)):
        block("board", (S.wide, .24, .022), wood, .002, (0, y, z - .011))
        block("face", (S.wide, .01, .32), wood, 0, (0, y + .11, z - .18))
    cakes = [cake(rng, k, r) for k, r in ((0, .105), (1, .11), (2, .10), (3, .12))]
    st = [stand(.14, .10), stand(.13, .16)]
    for k, x in enumerate((-1.02, -.68, -.34, 0.0)):
        s = st[k % 2]
        s.put(x, .22, .34)
        cakes[k].put(x, .22, .34 + (.10 if k % 2 == 0 else .16) - .001, float(rng.uniform(0, 90)))
    for i in range(5):  # tin loaves and cobs
        B["cob"][i % 3].put(.27 + (i % 3) * .20 + (.10 if i > 2 else 0), .20, .34 + (.085 if i > 2 else 0), float(rng.uniform(-30, 30)))
    for i in range(4):
        B["bun" if i % 2 else "roll"][i % 2].put(.98 + (i % 2) * .10, .16 + (i // 2) * .10, .34, float(rng.uniform(-20, 20)))
    for i in range(5):
        B["tin"][i % 2].put(-1.05 + i * .135, .42, .66, (0, 0, 90 + float(rng.normal(0, 4))))
    for i in range(3):
        B["tin"][i % 2].put(-.99 + i * .135, .43, .775, (0, 0, 90 + float(rng.normal(0, 4))))
    for i in range(7):
        B["bloomer"][i % 2].put(-.27 + (i % 4) * .145 + (.07 if i > 3 else 0), .42, .66 + (.075 if i > 3 else 0), (0, 0, 78 + float(rng.normal(0, 5))))
    for i in range(3):
        B["cob"][i].put(.36 + i * .01 + (i % 2) * .16, .42, .66 + (i // 2) * .085, float(rng.uniform(-30, 30)))
    basket = haven("wicker_basket_01", .34)
    basket.put(.86, .42, .66)
    for i in range(15):
        a = rng.random() * 6.283
        q = rng.random() ** .5 * .10
        B["stick"][i % 3].put(.86 + math.cos(a) * q, .42 + math.sin(a) * q * .6, .90 + rng.uniform(0, .05), (float(rng.uniform(-14, 6)), 90 + float(rng.uniform(-24, 24)), 0), .85)


def bakery_wall(S):
    rng, W, B = S.rng, S.wide, _bread(S.rng)
    boards = [.16, .54, .92, 1.28, 1.64, 1.98]
    shelving(S, boards, .40, (.46, .31, .18), (.56, .50, .42), wood=True)
    B2 = _bread(rng)
    for r, z in enumerate(boards):
        for bay in range(3):
            x0, w = -W / 2 + bay * W / 3 + .03, W / 3 - .06
            kind = ["tin", "cob", "stick", "bloomer", "roll", "bun"][int(rng.integers(6))] if r else ["tin", "cob", "bloomer"][int(rng.integers(3))]
            some = B[kind] + B2[kind]
            if kind == "stick":
                basket = tray(.30, .30, .14, slats=False)
                for i in range(3):
                    basket.put(x0 + .155 + i * .315, .18, z)
                    for q in range(9):
                        some[int(rng.integers(len(some)))].put(x0 + .155 + i * .315 + rng.uniform(-.11, .11), .18 + rng.uniform(-.09, .09), z + .20, (float(rng.uniform(-9, 9)), 90 + float(rng.uniform(-9, 9)), 0), .60)
                continue
            step, depth, layers = {"tin": (.118, 90, 2), "cob": (.205, 0, 2), "bloomer": (.130, 85, 2), "roll": (.098, 0, 3), "bun": (.094, 0, 3)}[kind]
            up_ = {"tin": .115, "cob": .080, "bloomer": .078, "roll": .040, "bun": .044}[kind]
            n = int(w / step)
            there = [True] * (n + 1)
            for l in range(layers):
                there = [there[i] and there[i + 1] and rng.random() < (.96 if l == 0 else .80) for i in range(n - l)] + [False]  # nothing lies on air
                for i in range(n - l):
                    if there[i]:
                        for d in range(1 if kind in ("tin", "bloomer", "cob") else 3):
                            some[int(rng.integers(len(some)))].put(x0 + (i + .5 + l * .5) * step + rng.normal(0, .003), .15 + d * .10 + l * .01, z + l * up_, float(rng.normal(depth, 6)))
            card(rng, .07, .04).put(x0 + w * float(rng.uniform(.3, .7)), -.004, z - .032)


# ------------------------------------------------------------------------------------------------ behind a bar

def glass_(r: float, h: float, kind: str = "wine") -> Thing:
    g = paint("clear", (.93, .96, .96), .02, glass=.96, ior=1.45)
    if kind == "wine":
        p = [(0, 0), (r * .85, .001), (r * .85, .003), (.005, .008), (.004, h * .45), (r * .55, h * .52), (r, h * .74), (r * .8, h), (r * .78, h), (r * .96, h * .74), (r * .5, h * .54), (0, h * .50)]
    else:
        p = [(0, 0), (r * .8, 0), (r, h), (r * .96, h), (r * .76, .010), (0, .010)]
    return Thing(lathe("glass", p, g, 32), name="glass")


def _spirits(rng, n):
    kinds = ["spirit", "spirit", "wine", "flask", "spirit", "wine", "tonic"]
    return [bottle(rng, kinds[k % 7], "drink", h=float(rng.uniform(.25, .33)) if kinds[k % 7] != "tonic" else .19) for k in range(n)]


def bar_low(S):
    S.floor((.16, .10, .06))
    rng = S.rng
    b, wine, tumbler = _spirits(rng, 12), glass_(.038, .19), glass_(.036, .10, "tumbler")
    x = -S.wide / 2 + .05
    k = 0
    while x < S.wide / 2 - .05:
        if k % 5 < 3:
            t = b[int(rng.integers(12))]
            t.put(x + .04, .12 + rng.uniform(-.03, .05), 0, float(rng.normal(0, 12)))
            x += .10 + rng.uniform(0, .02)
        else:
            t = wine if k % 2 else tumbler
            for _ in range(2):
                t.put(x + .045, .08 + rng.uniform(-.03, .06), 0)
                x += .092
        k += 1
    m = haven("lemon", .085)
    bowl = haven("wooden_bowl_01", .24)
    bowl.put(.33, .10, 0)
    for i in range(7):
        m.put(.33 + math.cos(i * .9) * .055 * (i > 0), .10 + math.sin(i * .9) * .05 * (i > 0), .045 + .02 * (i == 0), (float(rng.uniform(0, 90)), 0, float(rng.uniform(0, 360))))


def bar_tall(S):
    S.floor((.16, .10, .06))
    rng = S.rng
    wood = planks("cask step", (.22, .12, .06), .4)
    for z, y in ((.30, .20), (.62, .42)):
        block("board", (S.wide, .24, .03), wood, .003, (0, y, z - .015))
        block("face", (S.wide, .01, z), wood, 0, (0, y + .1, z / 2 - .02))
    b = [bottle(rng, "wine", "drink", style=3 if k % 2 else None) for k in range(9)] + _spirits(rng, 9)
    for z, y, n in ((.30, .17, 21), (.62, .39, 22)):
        for i in range(n):
            x = -S.wide / 2 + (i + .5) * S.wide / n
            if -.15 < x < .30 and z > .5:
                continue
            b[(i // 2 * 5 + int(z * 9)) % 18].put(x + rng.normal(0, .004), y + rng.normal(0, .008), z, float(rng.normal(0, 8)))
    cask = haven("wine_barrel_01", .46, turn=(90, 0, 0))
    cask.put(.08, .46, .63)


def bar_wall(S):
    """Bottles before a looking glass, lit from under each board, and glasses hung by their feet."""
    rng, W = S.rng, S.wide
    boards = [1.02, 1.36, 1.68, 1.98]
    wood = planks("bar|", (.20, .10, .05), .35)
    block("back", (W + .02, .01, S.high + .4), stuff("mirror", (.30, .26, .20), .12, metal=1), 0, (0, .30, S.high / 2))
    block("counter", (W, .46, .05), wood, .004, (0, .22, .975))
    for k in range(6):  # cupboards below
        x = -W / 2 + (k + .5) * W / 6
        block("door", (W / 6 - .02, .02, .82), wood, .004, (x, .05, .49))
        block("panel", (W / 6 - .12, .012, .66), wood, .008, (x, .036, .49), 3)
        kit.ball("knob", .012, paint("brass", (.55, .38, .13), .3, metal=1), (x + W / 12 - .045, .024, .56), n=16)
    block("in", (W, .02, .94), wood, 0, (0, .07, .47))
    glow = stuff("strip", (1, .62, .28), glow=3.2)
    for z in boards[1:]:
        block("shelf", (W, .20, .022), wood, .002, (0, .18, z - .011))
        block("light", (W, .010, .004), glow, 0, (0, .094, z - .024), 1).visible_camera = False
    for k in range(3):
        block("post", (.05, .24, S.high), wood, .003, (-W / 2 + k * W / 3, .17, S.high / 2 + .99))
    b, wine, tumbler = _spirits(rng, 30), glass_(.036, .17), glass_(.036, .09, "tumbler")
    for r, z in enumerate(boards):
        for bay in range(3):
            x, end = -W / 2 + bay * W / 3 + .045, -W / 2 + (bay + 1) * W / 3 - .035
            some = [t for t in b if t.h < (.31 if r else .33) - .01]
            last, run = None, 0
            while x < end - .07:
                if r == 0 and rng.random() < .10:
                    for _ in range(3):
                        if x < end - .08:
                            (wine if bay % 2 else tumbler).put(x + .04, .17, z)
                            x += .080
                    continue
                if not run:
                    last, run = some[int(rng.integers(len(some)))], int(rng.integers(1, 4))
                last.put(x + last.w / 2, .15 + rng.normal(0, .006), z, float(rng.normal(0, 7)))
                x += last.w + .008
                run -= 1
