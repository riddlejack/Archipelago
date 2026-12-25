"""Siena and Orvieto: two cathedrals in stripes of pale and dark stone behind fronts full of statues, mosaics and gables, and Siena's town hall with its tower,
all of brick. Plans are the map's outlines; heights are the map's own where somebody drew the parts, and read off photographs elsewhere."""

from __future__ import annotations

import math

import numpy as np
import shapely
import shapely.affinity

from .. import kit as K
from .. import ornament as o
from ..buildings import ACCENT, BLANK, BRICKS, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, triangles
from ..gothic import WHOLE, Wall, _slope, flower, gablet, lancet, leaf, pinnacle, quad, rib, rose, saint, wearing, window
from ..greats import foils

DARK, PINK = ACCENT, SHEET  # the stone of the stripes, and the rosy one of the fronts

ROWS = [
    dict(name="Siena Cathedral", at=(43.317802, 11.329007), front=(43.31747, 11.328656), way=36.5, gone=[(43.317401, 11.328617)]),
    dict(name="Orvieto Cathedral", at=(42.717028, 12.113614), front=(42.716839, 12.11311), way=62.4),
    dict(name="Palazzo Pubblico", at=(43.317981, 11.332283), front=(43.318119, 11.331927), way=131.0, level="front", gone=[(43.318339, 11.332137), (43.3183491, 11.3321957)]),
]


def wear(which: str) -> dict:
    more = {GLASS: (K.PANE, "#12161b", 0), TIMBER: (K.WOOD, "#523826", 0), IRON: (K.METAL, "#26282a", 0), GILT: (K.GOLD, "#d2a640", 0)}
    if which[0] == "S":
        return more | {BLANK: (K.MARBLE, "#e2ddd3", .9), TRIM: (K.STONE, "#e4dccf", WHOLE), DARK: (K.STONE, "#333d39", WHOLE), PINK: (K.STONE, "#cfa292", WHOLE), PITCHED: (K.TILE, "#866653", .24),
                       LEVEL: (K.METAL, "#98a0a3", 0), BRICKS: (K.BRICK, "#7f5c4a", 0)}
    if which[0] == "O":
        return more | {BLANK: (K.STONE, "#d9cdb7", .6), TRIM: (K.STONE, "#e3d5c1", WHOLE), DARK: (K.STONE, "#4b4c4d", .6), PINK: (K.STONE, "#c59a85", WHOLE), PITCHED: (K.TILE, "#8f6a52", .24),
                       LEVEL: (K.CONCRETE, "#8d8577", 0), BRICKS: (K.BRICK, "#96604a", 0)}
    return more | {BLANK: (K.BRICK, "#ad6a4b", 0), TRIM: (K.STONE, "#d2c8b5", WHOLE), DARK: (K.BRICK, "#94543b", 0), PINK: (K.STONE, "#c4b9a5", .5), PITCHED: (K.TILE, "#97604a", .24), LEVEL: (K.CONCRETE, "#8b7a6b", 0),
                   BRICKS: (K.BRICK, "#a1624a", 0)}


def ground(which: str) -> list:
    if which[0] == "S":
        half = [(-13.2, 26.2), (22, 26.6), (22, 30.6), (41.3, 30.6), (41.3, 27.6), (66, 27.6), (66, 29.5), (68.6, 29.5), (68.6, 20.8), (75.2, 20.8), (75.2, 14.6), (90.8, 14.6)]
        return half + [(90.6, -14.2), (84.6, -11.2), (78, -11.2), (72.4, -16.2), (66.4, -16.4), (66.4, -26.4), (38, -27), (38, -13.8), (0, -14), (0, -20.4), (-13.2, -20.4)]
    if which[0] == "O":
        return [(-2.6, 18.4), (.5, 18.4), (.5, 16.9), (57, 16.9), (57, 28.5), (74.8, 28.5), (74.8, 12.2), (90.6, 12.2), (90.6, -16.2), (74, -16.2), (74, -23.7), (59, -23.7), (59, -16.8), (.5, -16.8), (.5, -18.4), (-2.6, -18.4)]
    return HALL_SHAPE[:-1] + [(-6.5, -33), (-6.5, -23.4), (.9, -23.4)]


# ------------------------------------------------------------------------------------------------ pieces all three are made of

def _curve(x, w, spring, rise=.5, n=9) -> list:
    """The line of an arch from its right foot to its left one, that rises `rise` of its breadth: half is a round one, more a pointed one."""
    h, e = w / 2, w * rise
    r = (h * h + e * e) / (2 * h)
    right = [(x + h - r + r * math.cos(t), spring + r * math.sin(t)) for t in np.linspace(0, math.asin(min(e / r, 1)), n)]
    return right + [(2 * x - q, y) for q, y in right[-2::-1]]


def _head(x, w, foot, spring, rise=.5, n=9):
    """An opening under such an arch."""
    return shapely.make_valid(shapely.Polygon([(x - w / 2, foot), (x + w / 2, foot), *_curve(x, w, spring, rise, n)]))


def _lay(W: Wall, x0, x1, y0, y1, z, kind) -> None:
    if x1 - x0 > .02 and y1 - y0 > .02:
        quad(W.M, [W.P(x0, y0, z), W.P(x1, y0, z), W.P(x1, y1, z), W.P(x0, y1, z)], W.face, kind)


def _courses(W: Wall, g, y0, y1, step, high, z=.03, kind=DARK) -> None:
    """Every `step` metres a dark course, on what `g` leaves of the wall."""
    for y in np.arange(y0, y1 - high * .6, step):
        row = g.intersection(shapely.box(-99, y, 999, min(y + high, y1)))
        for q in shapely.get_parts(row):
            if q.geom_type == "Polygon" and q.area > .02:
                a, b, c, d = q.bounds
                if q.area > .995 * (c - a) * (d - b):
                    _lay(W, a, c, b, d, z, kind)
                else:
                    W.flat(q, z, kind)


def _band(W: Wall, x0, x1, y0, y1, z0, z1, step, high, at=None) -> None:
    """The dark courses of a buttress, round its three free sides."""
    for y in np.arange(y0 if at is None else at, y1 - high * .6, step):
        if y >= y0:
            W.box(x0 - .03, x1 + .03, y, min(y + high, y1), z0, z1 + .03, DARK)


def _striped(M, S, p, q, y0, y1, foot, step, high, wins=(), piers=(), fine=True, reach=.55, many=2, gable=True, cap=.9, peak=1.5, plinth=True) -> Wall:
    """A wall in courses. `wins` are pointed windows (x, breadth, foot, top), `piers` the middles of flat buttresses."""
    W = Wall(M, S, p, q)
    if W.L < .3:
        return W
    holes = [lancet(x, w, a, b) for x, w, a, b in wins]
    g = shapely.box(0, y0, W.L, y1)
    W.plate(g.difference(shapely.union_all(holes)) if holes else g, 0, -.8 if holes else 0, BLANK)
    free = g.difference(shapely.union_all([h.buffer(.42, join_style="mitre") for h in holes])) if holes else g
    _courses(W, free, foot, y1 - cap, step, high)
    for x, w, a, b in wins:
        window(W, x, w, a, b, many, .8, hood=fine)
        if gable:
            gablet(W, x, w * .72, b - w * .55, w * peak, 0, .3, 3 if fine else 0)
    for x in piers:
        a, b = max(x - .65, 0), min(x + .65, W.L)
        W.box(a, b, y0, y1 - cap, 0, reach, BLANK, top=.0)
        _band(W, a, b, y0, y1 - cap, 0, reach, step, high, foot)
        if plinth:
            W.box(a - .12, b + .12, y0, foot + .1, 0, reach + .14, TRIM, top=.1)
    if plinth:
        W.box(0, W.L, y0, foot, 0, .22, TRIM, top=.1)
    _eaves(W, y1, cap, fine)
    return W


def _eaves(W: Wall, y1, cap=.9, fine=True, x0=0.0, x1=None, z=0.0, proud=.7) -> None:
    """The cornice under a roof, little blocks in a row below it."""
    x1 = W.L if x1 is None else x1
    W.box(x0 - proud * .7, x1 + proud * .7, y1 - cap * .42, y1, z, z + proud, TRIM, top=.05)
    W.box(x0 - .1, x1 + .1, y1 - cap, y1 - cap * .82, z, z + .2, TRIM)
    for x in np.arange(x0 + .3, x1, .8 if fine else 2.4):
        W.box(x - .14, x + .14, y1 - cap * .82, y1 - cap * .42, z, z + proud * .7, TRIM)


def _lid(M, S, ring, y, kind=LEVEL) -> None:
    """A flat roof over an outline in the building's own axes."""
    for t in triangles(shapely.geometry.polygon.orient(shapely.Polygon(ring), 1.0)):
        _slope(M, S, [((a, b), y) for a, b in t], kind)


def _twist(M, c, y0, y1, r, kind=TRIM, turns=.9, sides=9, rows=22, lobes=2) -> None:
    """A shaft wound like a rope, `turns` to the metre over its radius."""
    a, y = np.arange(sides + 1) * 2 * math.pi / sides, np.linspace(y0, y1, rows)
    R = r * (1 + .17 * np.cos(lobes * a[None] - turns / r * .5 * (y[:, None] - y0)))
    P = np.stack([c[0] + np.cos(a)[None] * R, np.repeat(y[:, None], sides + 1, 1), c[1] + np.sin(a)[None] * R], 2)
    N = np.stack([np.cos(a)[None] + 0 * R, .5 * np.sin(lobes * a[None] - turns / r * .5 * (y[:, None] - y0)), np.sin(a)[None] + 0 * R], 2)
    o.sheet(M, P, N / np.linalg.norm(N, axis=2, keepdims=True), kind)


def _shaft(M, c, y0, y1, r, kind=TRIM, sides=6, rope=False) -> None:
    """A thin column with a foot and a bell of leaves on top, from y0 to y1."""
    o.lathe(M, c, [(r * 1.7, y0), (r * 1.7, y0 + r), (r * 1.05, y0 + r * 1.8)], sides, TRIM)
    if rope:
        _twist(M, c, y0 + r * 1.8, y1 - r * 3.2, r, kind, rows=max(8, int((y1 - y0) / r / 3.2)), sides=6)
    else:
        o.lathe(M, c, [(r, y0 + r * 1.8), (r * .94, y1 - r * 3.2)], sides, kind)
    o.lathe(M, c, [(r, y1 - r * 3.2), (r * 1.15, y1 - r * 2.2), (r * 1.8, y1 - r * .6), (r * 1.8, y1)], sides, TRIM)


def _porch(W: Wall, x, w0, w1, spring, rise, z0, z1, n, tones, foot, fine, r=.14, ropes=(), r1=None) -> list:
    """A door's hollow: n rings that step inward from breadth w0 at z0 to w1 at z1, in each step a shaft whose roll goes on over the arch. `r1`: the rise of the
    innermost, if not the same. Gives the outlines of its rings; the wall must be open for the first of them."""
    M, S = W.M, W.S
    n = n if fine else max(2, n // 2)
    k = np.linspace(0, 1, n + 1)
    G = [_head(x, w0 + (w1 - w0) * t, foot, spring, rise + ((rise if r1 is None else r1) - rise) * t, 11 if fine else 5) for t in k]
    st = (w0 - w1) / 2 / n
    for i in range(n):
        a, b = z0 + (z1 - z0) * k[i], z0 + (z1 - z0) * k[i + 1]
        W.plate(G[i].difference(G[i + 1]), a, b, tones[i % len(tones)])
        if not fine:
            continue
        w = w0 + (w1 - w0) * k[i] - st
        tone = tones[(i + 1) % len(tones)]
        for s in (-1, 1):
            _shaft(M, W.P(x + s * w / 2, 0, a + r * .5)[::2], S.y + foot + .45, S.y + spring, r, tone, rope=i in ropes)
        q = _curve(x, w, spring, rise + ((rise if r1 is None else r1) - rise) * k[i], 9)[::-1]
        o.wire(M, W.a, W.d, 0, a + r * .3, [(u, S.y + v) for u, v in q], r, tone, 5)
    for s in (-1, 1):  # the steps the shafts stand on
        for i in range(n):
            a, w = z0 + (z1 - z0) * k[i], w0 + (w1 - w0) * k[i]
            W.box(*sorted((x + s * w / 2, x + s * (w / 2 - st))), foot, foot + .5, a - (z0 - z1) / n, a + r * 2.4, TRIM, top=.06)
    return G


def _raked(W: Wall, x, half, foot, peak, z0, z1, t=.3, leaves=8, bloom=1.4, kind=TRIM) -> None:
    """The two rising edges of a gable, crockets on them."""
    k = math.hypot(half, peak - foot) / half
    W.plate(shapely.Polygon([(x - half, foot), (x - half + t * k, foot), (x, peak - t * k * (peak - foot) / half), (x + half - t * k, foot), (x + half, foot), (x, peak)]), z1, z0, kind)
    if W.M.fine:
        for s in (-1, 1):
            for e in np.linspace(.04, .93, leaves):
                leaf(W.M, W.P(x + s * half * (1 - e), 0, (z0 + z1) / 2)[::2], W.S.y + foot + (peak - foot) * e - .05, .5, W.d * s, .45)
        if bloom:
            flower(W.M, W.P(x, 0, (z0 + z1) / 2)[::2], W.S.y + peak - .1, bloom)


ROBES = ["#31476f", "#7d3a30", "#c9bfa9", "#56694b", "#6d5a78", "#9c6238", "#6483a0", "#5f3440", "#a89468"]


def _mosaic(W: Wall, g, z, seed=0, tall=1.6, rows=2, gold="#c39a45", heart=False, house=False) -> None:
    """A picture in glass on gold: a crowd in blue, red and white, a halo behind each head, ground under their feet. Every one of them is only a few flat shapes.
    `heart`: somebody enthroned in an oval of blue over them; `house`: pillars and a roof behind them."""
    M = W.M
    rng = np.random.default_rng(seed)
    with wearing(M, BLANK=(K.GOLD, gold, 0)):
        W.flat(g, z, BLANK)
    if g.is_empty:
        return
    x0, y0, x1, y1 = g.bounds
    m, wide, high = (x0 + x1) / 2, x1 - x0, y1 - y0
    inner = g.buffer(-.1)

    def paint(q, up, colour, stuff=K.PLASTER):
        q = q.intersection(inner)
        if not q.is_empty:
            with wearing(M, BLANK=(stuff, colour, 0)):
                W.flat(q, z + up, BLANK)

    def one(x, y, h, up, robes):
        w, lean = h * rng.uniform(.17, .25), rng.uniform(-.12, .12) * h
        paint(shapely.Polygon([(x - w, y), (x + w, y), (x + w * 1.1 + lean * .5, y + h * .5), (x + w * .5 + lean, y + h * .82), (x - w * .5 + lean, y + h * .82), (x - w * 1.1 + lean * .5, y + h * .5)]), up, robes[0])
        e = 1 if rng.random() < .5 else -1
        paint(shapely.Polygon([(x - e * w * .3, y), (x + e * w * .8, y), (x + e * w * .95 + lean * .5, y + h * .5), (x + lean, y + h * .78), (x + e * w * .1, y + h * .4)]), up + .004, robes[1])
        paint(shapely.Point(x + lean, y + h * .90).buffer(h * .115, quad_segs=3), up + .004, "#e2bd62", K.GOLD)
        paint(shapely.Point(x + lean, y + h * .89).buffer(h * .07, quad_segs=2), up + .008, "#a9805f")

    paint(shapely.Polygon([(x0, y0), (x1, y0), (x1, y0 + tall * .4), (m + wide * .1, y0 + tall * .62), (m - wide * .2, y0 + tall * .42), (x0, y0 + tall * .55)]), .008, "#5d6a48")
    if house:  # a hall of gray stone, dark between its pillars
        a, b, top = m - wide * .36, m + wide * .36, y0 + high * .62
        paint(shapely.box(a, y0 + tall * .4, b, top), .010, "#8f8a7c")
        paint(shapely.Polygon([(a - .1, top), (b + .1, top), (m, top + wide * .3)]), .010, "#a49a86")
        for i in range(3):
            u = a + (b - a) * (i + .5) / 3
            paint(_head(u, (b - a) * .24, y0 + tall * .4, top - wide * .2, .5, 5), .014, "#4a4a50")
    many = 0 if not M.fine else rows
    for r in range(many)[::-1]:
        y = y0 + tall * (.06 + .56 * r)
        for seg in shapely.get_parts(inner.intersection(shapely.LineString([(x0, y + tall * .7), (x1, y + tall * .7)]))):
            if seg.length < tall * .35:
                continue
            a, _, b, _ = seg.bounds
            n = max(1, round((b - a) / (tall * .44)))
            for i in range(n):
                x = a + (b - a) * (i + .5 + rng.uniform(-.28, .28)) / n
                if heart and r == rows - 1 and abs(x - m) < high * .17:
                    continue
                one(x, y - rng.uniform(0, .25) * tall, tall * rng.uniform(.72, 1.05), .02 + .013 * (rows - r) + .004 * (i % 2), [ROBES[c] for c in rng.choice(len(ROBES), 2, replace=False)])
    if not M.fine:
        paint(shapely.box(x0, y0, x1, y0 + tall * .8), .02, "#6b5648")
        paint(shapely.box(m - wide * .25, y0, m + wide * .1, y0 + tall), .024, "#3b4a63")
    if heart:
        y = y0 + high * (.47 if y1 - y0 > wide * .6 else .5)
        oval = shapely.affinity.scale(shapely.Point(m, y).buffer(1, quad_segs=5), high * .13, high * .2)
        paint(oval.buffer(.1), .055, "#c8b58a")
        paint(oval, .059, "#5f7fa0")
        one(m, y - high * .17, high * .31, .063, ["#dcd3c1", "#3a5384"])


def _niches(W: Wall, x0, x1, y, n, tall, z=0.0, back="#a5705f", bust=True, deep=.3) -> None:
    """A row of little houses with somebody in each: shafts, pointed arches and gables that stand out of the wall."""
    M, S, s = W.M, W.S, (x1 - x0) / n
    with wearing(M, BLANK=(K.PLASTER, back, 0)):
        _lay(W, x0, x1, y, y + tall, z + .02, BLANK)
    arches = shapely.union_all([_head(x0 + s * (i + .5), s * .70, y - .1, y + tall * .52, .62, 4) for i in range(n)])
    top = shapely.union_all([shapely.Polygon([(x0 + s * i, y + tall * .62), (x0 + s * (i + 1), y + tall * .62), (x0 + s * (i + .5), y + tall)]) for i in range(n)] + [shapely.box(x0, y + tall * .5, x1, y + tall * .64)])
    W.plate(top.difference(arches), z + deep, z, TRIM)
    if not M.fine:
        return
    for i in range(n + 1):
        W.box(max(x0, x0 + s * i - s * .1), min(x1, x0 + s * i + s * .1), y, y + tall * .54, z, z + deep * .9, TRIM)
    for i in range(n):
        saint(M, W.P(x0 + s * (i + .5), 0, z + deep * .5)[::2], S.y + y + (.0 if not bust else -tall * .12), tall * (.78 if bust else .66), W.n, i * 5 + n + int(y), "t")


def _arcade(W: Wall, x0, x1, y0, y1, n, z, back, r=.13, rail=0.0, rise=.62, wide=.76, shade="#4a4038") -> None:
    """An open gallery: columns in a row, arches from one to the next, the dark behind them."""
    M, S, s = W.M, W.S, (x1 - x0) / n
    spring = y1 - .45 - s * wide * rise
    with wearing(M, BLANK=(K.PLASTER, shade, 0)):
        _lay(W, x0, x1, y0, y1, back + .02, BLANK)
    W.plate(shapely.box(x0, spring, x1, y1).difference(shapely.union_all([_head(x0 + s * (i + .5), s * wide, spring - .1, spring, rise, 6 if M.fine else 3) for i in range(n)])), z, z - .4, TRIM)
    for i in range(n + 1):
        c = W.P(min(max(x0 + s * i, x0 + r), x1 - r), 0, z - .2)[::2]
        if M.fine:
            _shaft(M, c, S.y + y0, S.y + spring + .02, r)
        else:
            M.box(c, W.d, (r, r), S.y + y0, S.y + spring + .02, TRIM)
    if rail:
        W.plate(shapely.box(x0, y0, x1, y0 + rail).difference(shapely.union_all([foils(x0 + s * (i + .5), y0 + rail * .5, min(s, rail) * .36, 4, 0, 1) for i in range(n)]) if M.fine else shapely.Point(0, -99)), z - .1, z - .3, TRIM)


def _ringed(u, v, r, n, turn=0.0) -> list:
    """Corners of a tower of n sides, so that the walls between them look outward."""
    return [(u + r * math.cos(t), v + r * math.sin(t)) for t in turn - np.arange(n) * 2 * math.pi / n]


def _clock(W: Wall, x, y, r, face="#e9e4d6", sun=False) -> None:
    """A white disk in a frame of stone; hands and strokes on it, or a sun."""
    W.plate(shapely.Point(x, y).buffer(r, quad_segs=8), .18, 0, TRIM)
    with wearing(W.M, BLANK=(K.PLASTER, face, 0), IRON=(K.PLASTER, "#26231f", 0)):
        W.flat(shapely.Point(x, y).buffer(r * .9, quad_segs=8), .21, BLANK)
        at = lambda a, r, b=0: (x + r * math.cos(a) - b * math.sin(a), y + r * math.sin(a) + b * math.cos(a))
        ray = lambda a, r0, r1, b: shapely.Polygon([at(a, r0, b), at(a, r0, -b), at(a, r1)])
        if sun:
            with wearing(W.M, IRON=(K.METAL, "#2f3436", 0)):
                ring = shapely.Point(x, y).buffer(r * .36, quad_segs=5).difference(shapely.Point(x, y).buffer(r * .27, quad_segs=5))
                W.flat(shapely.union_all([ring] + [ray(k * math.pi / 6, r * .3, r * (.74 if k % 2 else .62), r * .09) for k in range(12)]), .24, IRON)
        else:
            for k in range(12):
                a = k * math.pi / 6
                c, s = math.cos(a), math.sin(a)
                W.flat(shapely.Polygon([(x + i * c - j * s, y + i * s + j * c) for i, j in ((r * .70, -r * .02), (r * .84, -r * .02), (r * .84, r * .02), (r * .70, r * .02))]), .24, IRON)
            W.flat(ray(.7, 0, r * .52, r * .05), .25, IRON)
            W.flat(ray(3.6, 0, r * .72, r * .035), .26, IRON)


# ------------------------------------------------------------------------------------------------ the cathedral of Siena

F = 1.26  # its floor, seven steps over the square
AISLE, NAVE = 13.8, 6.6
LOW, HIGH, TOP = 18.8, 26.6, 30.0  # the walls of the aisles, of the nave, the nave's ridge
BUTT = (10.0, 17.3, 25.0, 31.4)
CROSS = 48.6, .2  # under the dome


def _siena_steps(M, S) -> None:
    """The terrace it stands on: seven steps of white marble round three sides."""
    for i in range(7):
        k, y0, y1 = (6 - i) * .36, i * F / 7, (i + 1) * F / 7
        ring = [(2, 23.9 + k), (24.4 - k, 24.2 + k), (24.4 - k, 28 + k), (31.4, 28 + k), (31.4, -14), (2, -14), (2, -17.6 - k), (-10.6 - k, -17.6 - k), (-10.6 - k, 23.9 + k)]
        ring = [ring[-1], *ring[:-1]]
        for j in range(len(ring)):
            p, q = ring[j], ring[(j + 1) % len(ring)]
            if j in (0, 1, 2, 6, 7, 8):
                W = Wall(M, S, p, q)
                W.plate(shapely.box(0, y0 if i else S.low, W.L, y1), 0, 0, TRIM)
        _lid(M, S, ring, y1 - (.0 if i == 6 else .001), TRIM)
        out = 22.4 + k  # and a flight before the door by the bell tower
        for p, q in (((33.2 - k, 21.4), (33.2 - k, out)), ((33.2 - k, out), (39.6 + k, out)), ((39.6 + k, out), (39.6 + k, 21.4))):
            W = Wall(M, S, p, q)
            W.plate(shapely.box(0, y0 if i else S.low, W.L, y1), 0, 0, TRIM)
        _lid(M, S, [(33.2 - k, 21.3), (33.2 - k, out), (39.6 + k, out), (39.6 + k, 21.3)], y1, TRIM)


def _siena_front(M, S, fine) -> None:
    W = Wall(M, S, (0, -14), (0, 14))
    X = lambda v: v + 14
    _lay(W, X(-11.4), X(11.4), S.low, 17, -2.3, IRON)
    c, tones = [X(-7.6), X(0), X(7.6)], (TRIM, PINK, TRIM, TRIM, PINK, DARK)
    # the three doors under one block that stands out .8 m
    spring, z = 9.75, .8
    outer = [_head(x, 6.5, F, spring) for x in c]
    block = shapely.box(X(-11.5), S.low, X(11.5), 17.4)
    W.plate(block.difference(shapely.union_all(outer)), z, -1.9, BLANK)
    for k, x in enumerate(c):
        G = _porch(W, x, 6.5, 4.0, spring, .5, z, -1.5, 5, tones, F, fine, .15, (1, 3))[-1]
        mid = k == 1
        dw, dh = (3.5, F + 7.2) if mid else (2.9, F + 6.1)
        W.plate(G.difference(shapely.box(x - dw / 2, F - 1, x + dw / 2, dh)), -1.5, -1.95, TRIM)
        # its two leaves, green bronze in the middle and brown wood at the sides
        with wearing(M, TIMBER=(K.PLASTER, "#466151", 0) if mid else (K.WOOD, "#5a3b27", 0)):
            W.flat(shapely.box(x - dw / 2, F, x + dw / 2, dh), -1.95, TIMBER)
            if fine:
                for s in (-1, 1):
                    for i in range(5):
                        a, h = x + s * dw * .25, (dh - F) / 5
                        W.box(a - dw * .2, a + dw * .2, F + h * i + .15, F + h * (i + 1) - .12, -1.95, -1.88, TIMBER)
                        W.box(a - dw * .12, a + dw * .12, F + h * i + .4, F + h * (i + 1) - .36, -1.88, -1.82, TIMBER)
        for s in (-1, 1):
            W.box(*sorted((x + s * dw / 2, x + s * (dw / 2 + .3))), F, dh + .3, -1.5, -1.36, PINK if not mid else TRIM)
        W.box(x - 2.05, x + 2.05, dh + .3, dh + .62, -1.5, -1.3, TRIM)
        if fine:
            for a in np.arange(x - 1.9, x + 1.95, .33):
                W.box(a - .08, a + .08, dh + .62, dh + .98, -1.5, -1.12, TRIM)
        W.box(x - 2.1, x + 2.1, dh + .98, dh + 1.2, -1.5, -1.0, TRIM)
        if not mid and fine:  # a strip of small arches between lintel and lunette
            _niches(W, x - 1.9, x + 1.9, dh + 1.35, 7, spring - dh - 1.5, -1.5, "#c9b9a4", deep=.14)
        # the lunette: a wreath at the sides; in the middle a half wheel of black and white with a sun of bronze before it
        if mid:
            half = shapely.box(x - 9, spring + .1, x + 9, 99)
            W.flat(shapely.Point(x, spring + .1).buffer(1.42, quad_segs=8).intersection(half), -1.46, GLASS)
            for i in range(17):
                a, b = math.pi * i / 17, math.pi * (i + 1) / 17
                W.flat(shapely.Polygon([(x + r * math.cos(t), spring + .1 + r * math.sin(t)) for r, t in ((1.35, a), (1.85, a), (1.85, b), (1.35, b))]), -1.45, DARK if i % 2 else TRIM)
            p = W.P(x, 0, -1.1)
            if fine:
                with wearing(M, GILT=(K.METAL, "#5b5a4c", 0)):
                    for i in range(24):
                        t, r = i * math.pi / 12, 1.25 if i % 2 else .95
                        W.flat(shapely.Polygon([(x + .5 * math.cos(t - .12), 11.0 + .5 * math.sin(t - .12)), (x + r * math.cos(t), 11.0 + r * math.sin(t)), (x + .5 * math.cos(t + .12), 11.0 + .5 * math.sin(t + .12))]), -1.0, GILT)
                    W.plate(shapely.Point(x, 11.0).buffer(.55, quad_segs=5), -.92, -1.45, GILT)
        else:
            W.plate(shapely.Point(x, 11.1).buffer(.72, quad_segs=6).difference(shapely.Point(x, 11.1).buffer(.48, quad_segs=6)), -1.3, -1.5, TRIM)
        # the gable: broad mouldings round the arch, a bust in a ring, a figure on the tip
        half, foot, peak = 3.72, 11.7, 18.7
        tri = shapely.Polygon([(x - half, foot), (x + half, foot), (x, peak)])
        W.plate(tri.difference(outer[k].buffer(.0)), z + .28, z, TRIM)
        W.plate(_head(x, 7.1, spring, spring, .5, 11).difference(outer[k]).intersection(shapely.box(0, spring, 99, 99)), z + .42, z, TRIM)
        _raked(W, x, half + .12, foot, peak + .25, z, z + .62, .36, 12, 0)
        if fine:
            field = tri.buffer(-.75, join_style="mitre").difference(_head(x, 7.4, 0, spring))
            W.flat(field, z + .31, PINK)
            W.flat(field.buffer(-.16, join_style="mitre"), z + .34, BLANK)
            W.plate(shapely.Point(x, 15.1).buffer(.95, quad_segs=6).difference(shapely.Point(x, 15.1).buffer(.68, quad_segs=6)), z + .55, z + .28, TRIM)
            with wearing(M, BLANK=(K.PLASTER, "#8d5a4e", 0)):
                W.flat(shapely.Point(x, 15.1).buffer(.68, quad_segs=6), z + .37, BLANK)
            saint(M, W.P(x, 0, z + .4)[::2], S.y + 14.45, 1.3, W.n, k, "t")
        W.box(x - .45, x + .45, peak, peak + .5, z, z + .75, TRIM)
        saint(M, W.P(x, 0, z + .4)[::2], S.y + peak + .5, 2.3, W.n, 3 + k, "f" if fine else "t")
    # panels of rose and white in the corners the gables leave
    left = shapely.box(X(-11.3), 13.4, X(11.3), 17.0).difference(shapely.union_all([shapely.Polygon([(x - 4.4, 11.2), (x + 4.4, 11.2), (x, 19.4)]) for x in c]))
    left = left.difference(shapely.union_all([shapely.box(X(v) - .55, 0, X(v) + .55, 20) for v in (-3.8, 3.8)]))
    for g in shapely.get_parts(left):
        W.flat(g, z + .025, DARK)
        W.flat(g.buffer(-.12, join_style="mitre"), z + .05, TRIM)
        W.flat(g.buffer(-.3, join_style="mitre"), z + .075, PINK)
        if fine:
            a, b, d, e = g.bounds
            q = g.buffer(-.4, join_style="mitre")
            W.flat(shapely.union_all([shapely.Polygon([(u, v - .28), (u + .28, v), (u, v + .28), (u - .28, v)]) for u in np.arange(a + .3, d, .62) for v in np.arange(b + .3, e, .62)]).intersection(q), z + .1, TRIM)
    # piers between the doors: a carved shaft, somebody on a bracket where the arches meet
    for v in (-11.35, -3.8, 3.8, 11.35):
        x, edge = X(v), abs(v) > 9
        W.box(x - .42, x + .42, S.low, spring - .85, z, z + .5, TRIM)
        W.box(x - .62, x + .62, S.low, F + .9, z, z + .85, TRIM, top=.12)
        if fine:
            for y in np.arange(F + 1.2, spring - 1.6, .62):  # leaves and beasts climb it
                W.plate(foils(x, y + .3, .23, 4, (y * 3) % 1.5, 1), z + .6, z + .5, TRIM)
            if edge:
                _twist(M, W.P(x - math.copysign(.72, v), 0, z + .35)[::2], S.y + F + .9, S.y + spring - .8, .24, TRIM, rows=46)
        W.box(x - .55, x + .55, spring, spring + .55, z, z + 1.0, TRIM)
        saint(M, W.P(x, 0, z + .62)[::2], S.y + spring + .55, 2.2, W.n, int(v) + 20, "f" if fine else "t")
        W.box(x - .4, x + .4, spring + 3.0, 17.4, z, z + .45, TRIM)
        if fine:
            gablet(W, x, .55, spring + 3.0, 1.5, z + .3, z + 1.0, 2)
            pinnacle(M, S, -z - .5, v, .5, spring + 4.2, 3.4, .4, 2)
    # capitals and frieze run round all the piers
    for v0, v1 in ((-14.35, -10.6), (-4.6, -3.0), (3.0, 4.6), (10.6, 14.35)):
        a, b = X(v0), X(v1)
        W.box(a, b, spring - .85, spring - .25, 0, z + .62, TRIM)
        W.box(a - .12, b + .12, spring - .25, spring + .05, 0, z + .85, TRIM)
        if fine:
            for x in np.arange(a + .15, b, .36):
                leaf(M, W.P(x, 0, z + .6)[::2], S.y + spring - .85, .55, W.n, .8)
    # the cornice that the upper half stands on
    W.box(X(-11.6), X(11.6), 17.4, 17.75, 0, z + .25, DARK)
    W.box(X(-11.7), X(11.7), 17.75, 18.3, -1.5, z + .7, TRIM, top=.05)
    if fine:
        for x in np.arange(X(-11.5), X(11.5), .5):
            W.box(x - .1, x + .1, 17.45, 17.75, z + .25, z + .6, TRIM)
    _siena_middle(M, S, W, X, fine)
    for s in (-1, 1):
        _siena_loggia(M, S, W, X, s, fine)
        _siena_corner(M, S, W, X, s, fine)


def _siena_middle(M, S, W, X, fine) -> None:
    """Over the middle door: the round window in its square of rosy marble, busts in niches on all four sides, a pier at each edge, the high gable."""
    z, y0, y1, R = -.3, 18.3, 29.3, 3.72
    eye = shapely.Point(X(0), 23.85).buffer(R * .985, quad_segs=10)
    W.plate(shapely.box(X(-6.7), y0, X(6.7), 30).difference(eye), z, -1.7, BLANK)
    x, y = X(0), 23.85
    with wearing(M, GLASS=(K.PANE, "#1b2a3c", 0)):
        W.flat(shapely.Point(x, y).buffer(3.15, quad_segs=9), z - .95, GLASS)
    for k in (-1, 1):
        W.box(x + k * .85 - .05, x + k * .85 + .05, y - 2.95, y + 2.95, z - .95, z - .82, IRON)
    for k in (-1.95, -1.1, -.25, .65, 1.6):
        a = math.sqrt(3.1 ** 2 - k * k)
        W.box(x - a, x + a, y + k - .05, y + k + .05, z - .95, z - .84, IRON)
    for r0, r1, a, b, kind in ((3.02, 3.2, z - .5, z - .95, PINK), (3.2, 3.38, z - .1, z - .6, TRIM), (3.38, 3.56, z + .15, z - .2, PINK), (3.56, 3.95, z + .32, z, TRIM)):
        W.plate(shapely.Point(x, y).buffer(r1, quad_segs=10).difference(shapely.Point(x, y).buffer(r0, quad_segs=10)), a, b, kind)
    if fine:  # carved leaves round the rim
        for t in np.arange(0, 2 * math.pi, math.pi / 36):
            W.box(x + 3.76 * math.cos(t) - .09, x + 3.76 * math.cos(t) + .09, y + 3.76 * math.sin(t) - .09, y + 3.76 * math.sin(t) + .09, z + .32, z + .42, TRIM)
    sq = shapely.box(x - 3.72, y - 3.6, x + 3.72, y + 3.6).difference(shapely.Point(x, y).buffer(3.9, quad_segs=9))
    W.flat(sq, z + .025, DARK)
    W.flat(sq.buffer(-.1), z + .05, PINK)
    if fine:
        for i in (-1, 1):
            for v in (-3.2, 2.2):
                saint(M, W.P(x + i * 3.2, 0, z + .2)[::2], S.y + y + v - .2, 1.5, W.n - W.d * i * .6, int(v + i + 5), "t")
    _niches(W, x - 4.75, x + 4.75, 18.45, 13, 1.75, z, bust=True)
    _niches(W, x - 4.75, x + 4.75, 27.5, 14, 1.8, z)
    for s in (-1, 1):
        for i in range(5):
            _niches(W, *sorted((x + s * 3.8, x + s * 4.72)), 20.25 + 1.44 * i, 1, 1.4, z)
    for h in (20.2, 27.45):
        W.box(x - 4.75, x + 4.75, h - .06, h + .06, z, z + .36, TRIM)
    W.box(x - 5, x + 5, 29.3, 29.55, z, z + .5, DARK)
    W.box(x - 5.1, x + 5.1, 29.55, 30.05, z - .5, z + .95, TRIM, top=.05)
    # the piers, three shafts in each, with people at their feet under canopies
    for s in (-1, 1):
        m = X(s * 5.75)
        W.box(m - 1.0, m + 1.0, 18.3, 30.6, z, z + .75, BLANK)
        for k, kind in ((-.72, TRIM), (0, TRIM), (.72, TRIM)):
            W.box(m + k - .22, m + k + .22, 18.3, 30.2, z + .75, z + 1.05, kind)
        for k in (-.36, .36):
            _lay(W, m + k - .13, m + k + .13, 22.8, 30.1, z + .78, PINK)
            if fine:
                saint(M, W.P(m + k, 0, z + 1.15)[::2], S.y + 18.9, 2.1, W.n, int(k * 3) + s + 4, "f")
                gablet(W, m + k, .42, 21.3, 1.3, z + 1.0, z + 1.45, 2)
        W.box(m - 1.1, m + 1.1, 18.3, 18.9, z, z + 1.5, TRIM)
        for h in (22.9, 26.2, 28.4, 30.2):
            W.box(m - 1.08, m + 1.08, h, h + .22, z, z + 1.16, TRIM, top=.08)
        for v in (5.05, 6.45) if fine else ():
            pinnacle(M, S, .05, s * v, .5, 30.4, 3.6, .55, 2)
        c, d = S.w(.35, s * 5.75), S.e  # an open tabernacle, a spire on it
        for i in range(4) if fine else ():
            f = d if i % 2 else np.array([-d[1], d[0]])
            f = f if i < 2 else -f
            V = Wall(M, S, (0, 0), (1, 0))
            V.n, V.d = f, np.array([f[1], -f[0]])
            V.a, V.L, V.face = np.array(c) + f * .5 - V.d * .5, 1.0, (float(f[0]), 0.0, float(f[1]))
            for h in (30.9, 32.9):
                gablet(V, .5, .42, h + 1.1, .9, 0, .16, 0, bloom=False)
                with wearing(M, BLANK=(K.PLASTER, "#a5705f", 0)):
                    V.flat(_head(.5, .5, h, h + 1.0, .6, 4), .03, BLANK)
        pinnacle(M, S, .35, s * 5.75, 1.0, 30.4, 7.8, .58, 4 if fine else 0)
        for a in (-.62, .62):
            for b in (-.62, .62):
                pinnacle(M, S, .35 + a, s * 5.75 + b, .36, 30.4, 4.6, .6, 2 if fine else 0)
        # its flank over the aisles
        V = Wall(M, S, *(((-.4, 6.7), (1.7, 6.7)) if s > 0 else ((1.7, -6.7), (-.4, -6.7))))
        V.plate(shapely.box(0, 18.3, V.L, 30.4), 0, 0, BLANK)
        _courses(V, shapely.box(0, 24, V.L, 30), 24.2, 30, .9, .3, kind=PINK)
    # the gable
    half, foot, peak = 5.0, 30.05, 38.2
    tri = shapely.Polygon([(x - half, foot), (x + half, foot), (x, peak)])
    W.plate(tri, z + .1, -1.5, BLANK)
    W.box(x - half + .9, x + half - .9, foot, foot + .6, z + .1, z + .35, TRIM)
    if fine:
        for a in np.arange(x - half + 1.4, x + half - 1.2, .5):
            W.plate(foils(a, foot + .3, .17, 4, 0, 1), z + .4, z + .35, PINK)
    _mosaic(W, shapely.Polygon([(x - 3.5, foot + .8), (x + 3.5, foot + .8), (x, foot + 6.5)]), z + .14, 5, 1.35, 3, heart=True)
    _raked(W, x, half + .2, foot, peak + .3, z, z + .75, .5, 15, 0)
    B = Wall(M, S, (1.7, 6.7), (1.7, -6.7))
    B.plate(shapely.union_all([shapely.box(0, 18, B.L, 30.05), shapely.Polygon([(1.5, 30), (B.L - 1.5, 30), (B.L / 2, peak)])]), 0, 0, BRICKS)
    for s in (1, -1):
        _slope(M, S, [((-.2, 0), peak + .1), ((1.7, 0), peak + .1), ((1.7, s * 5.1), foot), ((-.2, s * 5.1), foot)], TRIM)
        _slope(M, S, [((-.4, s * 4.9), 30.07), ((1.7, s * 4.9), 30.07), ((1.7, s * 6.7), 30.42), ((-.4, s * 6.7), 30.42)], TRIM)
    # an angel with its wings up
    p = W.P(x, 0, 0)
    o.lathe(M, p[::2], [(.35, S.y + peak), (.55, S.y + peak + .5), (.3, S.y + peak + .7)], 8, TRIM)
    saint(M, p[::2], S.y + peak + .7, 2.2, W.n, 1, "f" if fine else "t")
    for s in (-1, 1):
        for f in (1, -1):
            quad(M, [W.P(x + s * a, peak + b, -.2) for a, b in ((.15, 2.2), (.75, 3.0), (.95, 4.0), (.6, 3.5), (.2, 2.7))], (W.n[0] * f, 0, W.n[1] * f), TRIM)


def _siena_loggia(M, S, W, X, s, fine) -> None:
    """Over a side door: four tall arches on thin columns, a small gable with its mosaic."""
    x0, x1 = sorted((X(s * 6.7), X(s * 11.3)))
    m, z, y1 = (x0 + x1) / 2, .1, 24.0
    W.plate(shapely.box(x0, 23.2, x1, y1), z, -1.2, BLANK)
    _arcade(W, x0, x1, 18.3, 23.4, 4, z + .1, -1.1, .13, 1.0, .75, .72)
    W.box(x0, x1, 23.4, 23.75, z + .1, z + .35, PINK)
    W.box(x0 - .1, x1 + .1, 23.75, 24.15, -1.2, z + .7, TRIM, top=.05)
    tri = shapely.Polygon([(m - 2.35, 24.15), (m + 2.35, 24.15), (m, 28.1)])
    W.plate(tri, z, -1.0, BLANK)
    _mosaic(W, shapely.Polygon([(m - 1.45, 24.6), (m + 1.45, 24.6), (m, 27.1)]), z + .04, 8 + s, .85, 2)
    _raked(W, m, 2.45, 24.15, 28.3, z - .1, z + .5, .3, 8, 0)
    pinnacle(M, S, .2, (m - 14), .5, 28.0, 2.6, .5, 2 if fine else 0)
    for e in (1, -1):
        _slope(M, S, [((-.1, m - 14), 28.1), ((1.1, m - 14), 28.1), ((1.1, m - 14 + e * 2.4), 24.15), ((-.1, m - 14 + e * 2.4), 24.15)], TRIM)
    B = Wall(M, S, (1.1, x1 - 14), (1.1, x0 - 14))
    B.plate(shapely.union_all([shapely.box(0, 18.3, B.L, 24.15), shapely.Polygon([(0, 24.1), (B.L, 24.1), (B.L / 2, 28.1)])]), 0, 0, BRICKS)


def _siena_corner(M, S, W, X, s, fine) -> None:
    """The corner towers: a striped foot, a storey of saints under canopies, a slim tower open on all sides, a crown of spikes."""
    v0, v1 = 11.5, 14.4
    foot = [(-1.1, v0), (-1.1, v1), (2.6, v1), (2.6, v0)] if s > 0 else [(-1.1, -v1), (-1.1, -v0), (2.6, -v0), (2.6, -v1)]
    for i, (p, q) in enumerate(zip(foot, foot[1:] + foot[:1])):
        if i == 2:
            continue
        V = Wall(M, S, p, q)
        g = shapely.box(0, S.low, V.L, 9.0)
        V.plate(g, 0, 0, BLANK)
        _courses(V, g, F + 1.15, 9.0, 1.5, .3)
        V.box(0, V.L, S.low, F + .7, 0, .25, TRIM, top=.1)
        if i in (0,) and fine:
            for y in (4.0, 7.0):
                W2 = V.L * .5
                V.flat(shapely.box(.35, y, V.L - .35, y + .95), .03, PINK)
                V.flat(shapely.union_all([shapely.Polygon([(u, y + .1), (u + .35, y + .47), (u, y + .85), (u - .35, y + .47)]) for u in np.arange(.75, V.L - .5, .72)]), .06, TRIM)
        V.box(-.1, V.L + .1, 9.0, 9.55, 0, .35, TRIM)
        V.box(-.25, V.L + .25, 9.55, 9.85, 0, .6, TRIM)
        if fine:
            for a in np.arange(.15, V.L, .36):
                leaf(M, V.P(a, 0, .3)[::2], S.y + 9.0, .5, V.n, .8)
        # the storey of the saints: a wall set back, houses on the corners
        U = Wall(M, S, *[tuple(np.array(r) + (np.array((.75, s * 12.95)) - r) * .16) for r in (p, q)])
        n = shapely.box(0, 9.8, U.L, 18.4)
        slit = _head(U.L / 2, U.L * .34, 11.6, 15.2, .8, 5)
        U.plate(n.difference(slit), 0, -.5, BLANK)
        with wearing(M, BLANK=(K.PLASTER, "#8a6f60", 0)):
            U.flat(slit, -.48, BLANK)
        for y in (10.9, 14.6, 17.0):
            _lay(U, 0, U.L, y, y + .22, .03, PINK)
        if fine:
            gablet(U, U.L / 2, U.L * .27, 15.0, 2.2, 0, .3, 3)
            saint(M, U.P(U.L / 2, 0, -.15)[::2], S.y + 11.6, 2.6, U.n, i + 3, "f")
        U.box(-.1, U.L + .1, 18.0, 18.5, 0, .5, TRIM, top=.08)
    base = foot[0][1], foot[1][1]
    _lid(M, S, foot, 9.85, TRIM)
    corners = [(-.95, s * 11.75), (-.95, s * 14.15), (2.3, s * 14.15)]
    for k, (u, v) in enumerate(corners):  # on every corner two storeys of tabernacles
        for y, h, size in ((9.85, 2.35, "f"), (14.3, 2.0, "f")):
            if fine:
                p = S.w(u, v)
                way = np.array(p) - S.w(.75, s * 12.95)
                saint(M, p, S.y + y + .25, h, way, k * 2 + int(y), size)
                for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1)):
                    _shaft(M, S.w(u + a * .42, v + b * .42), S.y + y, S.y + y + h + .5, .08)
            else:
                M.box(S.w(u, v), S.e, (.35, .35), S.y + y, S.y + y + h + .5, TRIM)
            M.box(S.w(u, v), S.e, (.58, .58), S.y + y - .05, S.y + y + .22, TRIM, under=True)
            M.box(S.w(u, v), S.e, (.55, .55), S.y + y + h + .5, S.y + y + h + .8, TRIM, under=True)
            o.tent(M, o.square(S.w(u, v), S.e, .5), S.y + y + h + .8, (S.w(u, v)[0], S.y + y + h + (1.7 if y < 12 else 3.0), S.w(u, v)[1]), TRIM)
    # beasts lean out from the corners
    if fine:
        for u, v, way in ((-1.35, s * 14.3, (-1, s * .8)), (-1.35, s * 11.6, (-1, 0))):
            d = S.e * way[0] + np.array([-S.e[1], S.e[0]]) * way[1]
            o.carved(M, "fl", S.w(u, v), S.y + 9.85, tuple(d), (.9, .9, .9))
    # the slim tower
    c = (.6, s * 12.85)
    r = 1.45
    ring = [(c[0] - r, c[1] - r), (c[0] - r, c[1] + r), (c[0] + r, c[1] + r), (c[0] + r, c[1] - r)]
    for i, (p, q) in enumerate(zip(ring, ring[1:] + ring[:1])):
        V = Wall(M, S, p, q)
        m = V.L / 2
        low, up = _head(m, 1.0, 18.9, 21.6, .9, 6), _head(m, .9, 25.4, 27.0, .9, 6)
        V.plate(shapely.box(0, 18.4, V.L, 28.2).difference(low.union(up)), 0, -.45, BLANK)
        with wearing(M, BLANK=(K.PLASTER, "#3b3733", 0)):
            V.flat(low.union(up), -.44, BLANK)
        for g in (low, up):
            b = g.bounds
            V.box(m - .07, m + .07, b[1], b[3] - .5, -.35, -.2, TRIM)
            V.plate(rib(g, .2).intersection(shapely.box(0, b[1], V.L, 99)), .14, 0, TRIM)
        gablet(V, m, .85, 22.3, 2.1, 0, .35, 3 if fine else 0)
        gablet(V, m, .85, 27.5, 1.9, 0, .35, 3 if fine else 0)
        for x in (.0, V.L):
            V.box(x - .32, x + .32, 18.4, 24.4, 0, .3, TRIM, top=.1)
            V.box(x - .25, x + .25, 24.6, 28.2, 0, .24, TRIM, top=.1)
        V.box(-.35, V.L + .35, 24.4, 24.7, 0, .5, TRIM, top=.06)
        for y in (19.8, 21.2, 26.0):
            for a, b in ((.34, m - .75), (m + .75, V.L - .34)):
                _lay(V, a, b, y, y + .3, .03, PINK)
        pinnacle(M, S, *p, .62, 28.0, 3.4, .5, 2 if fine else 0)
        if fine:
            pinnacle(M, S, p[0] + (c[0] - p[0]) * -.22, p[1] + (c[1] - p[1]) * -.22, .5, 23.0, 3.0, .5, 2)
    _lid(M, S, ring, 28.2, TRIM)
    pinnacle(M, S, *c, 1.25, 28.2, 5.0, .45, 4 if fine else 0)
    if not base:
        return


def _siena_body(M, S, fine) -> None:
    """Aisles, nave, transept and choir in white with a thin dark course every metre and a half; the high walls in even stripes."""
    k = dict(step=1.42 if fine else 2.84, high=.27 if fine else .5, fine=fine)
    high = dict(step=.92 if fine else 1.84, high=.44 if fine else .9, fine=fine, foot=20.4, plinth=False, gable=False, cap=.8)

    def walk(p, q, wins, piers, y1=LOW, foot=F + .7, y0=None, **more):
        """A wall from p to q whose windows and buttresses are told in u or v, whichever it runs along."""
        i = 0 if abs(q[0] - p[0]) > abs(q[1] - p[1]) else 1
        to = lambda t: abs(t - p[i])
        return _striped(M, S, p, q, S.low if y0 is None else y0, y1, foot, k["step"], k["high"], [(to(t), *w) for t, *w in wins], [to(t) for t in piers], fine, **more)

    tall = (2.1, 9.4, 16.0)
    A = AISLE
    walk((2.6, A), (31.5, A), [(u, *tall) for u in (6.2, 13.6, 21.2, 28.2)], BUTT)
    walk((38, -A), (2.6, -A), [(u, *tall) for u in (6.2, 13.6, 21.2, 28.2)], BUTT)
    # the foot of the bell tower
    walk((31.4, A), (31.4, 21.3), [], (21.0,))
    W = walk((31.4, 21.3), (41.5, 21.3), [(36.4, *tall)], (31.7,))
    _side_door(W, 5.0, fine)
    # the arms
    walk((41.5, 21.3), (41.5, 27.3), [], (27.0,))
    walk((41.5, 27.3), (66, 27.3), [(47.3, *tall), (55.0, *tall), (62.2, *tall)], (42.1, 51.2, 58.7, 65.4))
    walk((66, 27.3), (66, 21), [], (27.0,), foot=F, y0=-9)
    walk((38, -26.4), (38, -A), [(-20, *tall)], (-26.0,), foot=F, y0=-6)
    walk((66.2, -26.4), (38, -26.4), [(45.3, *tall), (54, *tall), (62, *tall)], (41.5, 50, 58, 65.7), foot=F, y0=-9)
    walk((66.2, -16.2), (66.2, -26.4), [(-21, *tall)], (-26,), foot=F, y0=-9)
    # the choir
    walk((66, 21), (75, 21), [(70.5, *tall)], (74.6,), foot=F, y0=-9)
    walk((75, 21), (75, 14.4), [], (), foot=F, y0=-9)
    walk((75, 14.4), (90.6, 14.4), [(78.2, *tall), (86, *tall)], (81.5, 90.0), foot=F, y0=-9)
    walk((78, -11), (66.2, -16.2), [], (), foot=F, y0=-9)
    walk((90.6, -13.6), (78, -11), [(84.5, *tall)], (90.0,), foot=F, y0=-9)
    # high walls
    for s in (1, -1):
        run = lambda a, b, v: ((a, v), (b, v)) if s > 0 else ((b, -v), (a, -v))
        at = lambda p, u: abs(u - p[0])
        for a, b, v, wins, piers in ((1.7, 38.4, NAVE, (6.2, 13.6, 21.2, 28.4, 35), (10, 17.3, 25, 32)), (60, 90.6, NAVE, (69, 77, 85.5), (73, 81.5))):
            p, q = run(a, b, v)
            _striped(M, S, p, q, LOW, HIGH, wins=[(at(p, u), 1.9, 21.0, 24.6) for u in wins], piers=[at(p, u) for u in piers], reach=.45, many=3, **high)
        # over the arms only a low storey, that nobody sees from the square
        ring = [(41.4, NAVE), (41.4, 15.5), (55.8, 15.5), (55.8, NAVE)]
        ring = [(a, s * b) for a, b in (ring if s < 0 else ring[::-1])][::-1]
        for p, q in zip(ring, ring[1:]):
            W = Wall(M, S, p, q)
            if W.n @ (np.array(S.w(48.6, s * 10)) - W.a) > 0:
                p, q = q, p
            _striped(M, S, p, q, LOW, 22.4, **high)
        for f in ((((41, 5), 22.4), ((41, 16), 22.4), ((48.6, 11), 24.6), ((48.6, 5), 24.6)), (((56.2, 5), 22.4), ((56.2, 16), 22.4), ((48.6, 11), 24.6), ((48.6, 5), 24.6)), (((41, 16), 22.4), ((56.2, 16), 22.4), ((48.6, 11), 24.6))):
            _slope(M, S, [((u, s * v), y) for (u, v), y in f])
        # roofs: lean-to over the aisles, low gables over the rest
        _slope(M, S, [((2.0, s * (A + .4)), LOW + .02), ((38.5, s * (A + .4)), LOW + .02), ((38.5, s * NAVE), 20.6), ((2.0, s * NAVE), 20.6)])
        for u0, u1 in ((1.6, 40.5), (57, 91)):
            _slope(M, S, [((u0, s * (NAVE + .5)), HIGH), ((u1, s * (NAVE + .5)), HIGH), ((u1, 0), TOP), ((u0, 0), TOP)])
    flat = [(31, 13.4), (31, 21.6), (41.2, 21.6), (41.2, 27.7), (66.4, 27.7), (66.4, 21.4), (75.3, 21.4), (75.3, 14.8), (90.9, 14.8), (90.9, -13.9), (78, -11.4), (66.6, -16.6), (66.6, -26.8), (37.6, -26.8), (37.6, -13.4)]
    _lid(M, S, flat, LOW + .04, PITCHED)
    # saints on the buttresses, against the sky
    if fine:
        for s in (1, -1):
            for u in BUTT[:3]:
                _post(M, S, u, s * (A + .1), LOW, s)
            for u in (10, 17.3, 25, 32):
                _post(M, S, u, s * (NAVE + .1), HIGH, s)
        for u, v in ((31.6, 21.2), (42.2, 27.2), (51.2, 27.2), (58.7, 27.2), (65.6, 27.2), (41.5, -26.3), (50, -26.3), (58, -26.3), (65.7, -26.3), (74.6, 20.8), (81.5, 14.3)):
            _post(M, S, u, v, LOW, math.copysign(1, v))
    _siena_east(M, S, fine)


def _post(M, S, u, v, y, s) -> None:
    p, way = S.w(u, v), np.array([-S.e[1], S.e[0]]) * s
    M.box(p, S.e, (.38, .38), S.y + y, S.y + y + .7, TRIM)
    saint(M, p, S.y + y + .7, 2.0, way, int(u * 3 + abs(v)), "f")


def _side_door(W: Wall, x, fine) -> None:
    """The door by the bell tower, under a lunette."""
    M = W.M
    W.box(x - 1.45, x + 1.45, F, F + 5.0, 0, .28, TRIM)
    with wearing(M, TIMBER=(K.PLASTER, "#3f5148", 0)):
        W.flat(shapely.box(x - 1.0, F, x + 1.0, F + 3.9), .31, TIMBER)
    W.box(x - 1.6, x + 1.6, F + 4.6, F + 5.0, .28, .55, TRIM)
    g = shapely.Point(x, F + 5.0).buffer(1.4, quad_segs=8).intersection(shapely.box(0, F + 5, 99, 99))
    W.plate(g, .3, 0, TRIM)
    if fine:
        W.flat(g.buffer(-.3), .33, PINK)
        W.plate(shapely.Point(x, F + 5.55).buffer(.4, quad_segs=4), .5, .3, TRIM)


def _siena_east(M, S, fine) -> None:
    """Behind the choir the hill falls away: the baptistery's front looks down the stairs, three doors below and three tall windows over them, its gables never built."""
    W = Wall(M, S, (90.6, 14.4), (90.6, -13.6))
    c, xs = W.L / 2 + .4, (-8.6, 0, 8.6)
    doors = [_head(c + x, 4.6 if x else 5.6, -9.4, -4.4 if x else -3.6) for x in xs]
    wins = [(c + x, 3.6 if x else 4.4, 5.4, 15.8 if x else 17.0) for x in xs]
    W.plate(shapely.union_all([shapely.box(0, -10, W.L, 21.5), shapely.box(c - 6.8, 21, c + 6.8, 27)]).difference(shapely.union_all(doors + [lancet(*w) for w in wins])), 0, -1.4, BLANK)
    for g, x in zip(doors, xs):
        w = 4.6 if x else 5.6
        _porch(W, c + x, w, w * .55, -4.4 if x else -3.6, .5, 0, -1.2, 3, (TRIM, PINK, TRIM), -9.4, fine)
        W.flat(g.buffer(-.4), -1.3, TIMBER)
    for w in wins:
        window(W, *w, 2, .9, hood=fine)
        gablet(W, w[0], w[1] * .62, w[3] - w[1] * .5, w[1] * 1.1, 0, .35, 4 if fine else 0)
    for x in (-13.2, -4.6, 4.6, 12.9):
        a, b = max(c + x - .9, 0), min(c + x + .9, W.L)
        W.box(a, b, -10, 20.5, 0, .9, BLANK, top=.4)
        for y in np.arange(-8, 20, 3.1):
            _lay(W, a + .3, b - .3, y, y + 2.4, .93, PINK)
            _lay(W, a + .5, b - .5, y + .2, y + 2.2, .96, TRIM)
    for y in (-10 + .9, 0, 4.4, 19.4):
        W.ledge(y, .5, .7)
    if fine:
        _niches(W, .3, W.L - .3, 1.0, 26, 2.8, bust=False)
    W.box(0, W.L, 21, 21.5, -.6, .4, TRIM)
    W.box(c - 7, c + 7, 26.5, 27, -.6, .4, TRIM)
    for y in (22.2, 24.0):
        _lay(W, c - 6.7, c + 6.7, y, y + .5, .03, DARK)


def _siena_dome(M, S, fine) -> None:
    """Six sides below, twelve above: two galleries of columns one over the other, the ribbed dome in lead, and a lantern of marble under a gilt ball."""
    u, v = CROSS
    c, turn = S.w(u, v), math.pi / 12
    for r, y0, y1 in ((11.5, LOW, 27.0),):
        R = _ringed(u, v, r, 12, turn)
        for p, q in zip(R, R[1:] + R[:1]):
            W = Wall(M, S, p, q)
            g = shapely.box(0, y0, W.L, y1)
            W.plate(g, 0, 0, BLANK)
            _courses(W, g, 20.4, y1, .92 if fine else 1.84, .44 if fine else .9)
            W.box(-.12, W.L + .12, y1 - .1, y1 + .3, 0, .45, TRIM, top=.05)
    _lid(M, S, _ringed(u, v, 11.9, 12, turn), 27.28, TRIM)
    for r, y0, y1, n in ((11.3, 27.3, 33.0, 4), (11.0, 34.6, 38.9, 3)):
        R, core = _ringed(u, v, r, 12, turn), _ringed(u, v, r - 1.5, 12, turn)
        for p, q, a, b in zip(R, R[1:] + R[:1], core, core[1:] + core[:1]):
            W, I = Wall(M, S, p, q), Wall(M, S, a, b)
            I.plate(shapely.box(0, y0, I.L, y1), 0, 0, BRICKS)
            if fine:
                w = I.L / 2
                I.flat(_head(w, 1.5, y0 + .6, y1 - 1.7, .7), .04, GLASS)
                I.plate(rib(_head(w, 1.5, y0 + .6, y1 - 1.7, .7), .2), .12, 0, TRIM)
            s, spring = W.L / n, y1 - 1.35
            W.plate(shapely.box(0, spring, W.L, y1).difference(shapely.union_all([_head(s * (i + .5), s * .8, spring - .1, spring, .55, 5) for i in range(n)])), 0, -.5, TRIM)
            for i in range(n):
                p_ = W.P(s * i if i else .0, 0, -.25)[::2]
                if fine:
                    _shaft(M, p_, S.y + y0, S.y + spring + .02, .17)
                else:
                    M.box(p_, W.d, (.17, .17), S.y + y0, S.y + spring, TRIM)
            W.box(-.15, W.L + .15, y1, y1 + .35, -.3, .35, TRIM)
            W.box(-.3, W.L + .3, y1 + .35, y1 + .8, -.3, .75, TRIM, top=.08)
            if fine:
                for x in np.arange(.25, W.L, .55):
                    W.box(x - .1, x + .1, y1 + .05, y1 + .35, .35, .62, TRIM)
        _lid(M, S, _ringed(u, v, r + .6, 12, turn), y1 + .74, TRIM)
        k = _ringed(u, v, r - .2, 12, turn)
        for p, q in zip(k, k[1:] + k[:1]) if y1 < 36 else ():
            _slope(M, S, [(p, y1 + .76), (q, y1 + .76), *(((u + (b[0] - u) * .9, v + (b[1] - v) * .9), y1 + 1.62) for b in (q, p))], TRIM)
    # the dome, its lead laid between twenty-four ribs
    t = np.linspace(0, math.pi / 2 * .86, 12 if fine else 7)
    prof = [(10.75, S.y + 39.6)] + [(10.7 * math.cos(a) ** .96, S.y + 40.0 + 10.6 * math.sin(a)) for a in t]
    lead = (K.PLASTER, "#8f9a9e", 0)
    with wearing(M, LEVEL=lead):
        o.lathe(M, c, prof, 48 if fine else 24, LEVEL, turn, crease=1)
        o.ribs(M, c, prof[1:], 24, .22, LEVEL, turn, .16)
        o.lathe(M, c, [(3.0, prof[-1][1] - .3), (3.1, S.y + 50.6)], 24, LEVEL)
    y = S.y + 50.5
    o.lathe(M, c, [(3.1, y), (3.3, y + .3), (3.3, y + .5), (2.0, y + .52)], 24, TRIM)
    if fine:
        for i in range(24):
            a = i * math.pi / 12
            o.lathe(M, (c[0] + 3.1 * math.cos(a), c[1] + 3.1 * math.sin(a)), [(.05, y + .5), (.1, y + .8), (.05, y + 1.2)], 5, TRIM)
        o.lathe(M, c, [(3.0, y + 1.2), (3.22, y + 1.2), (3.22, y + 1.35), (3.0, y + 1.35)], 24, TRIM)
    with wearing(M, TRIM=(K.PLASTER, "#514a44", 0)):
        o.lathe(M, c, [(1.7, y + .5), (1.7, y + 4.4)], 12, TRIM)
    for i in range(8):
        a = i * math.pi / 4 + turn
        d = np.array([math.cos(a), math.sin(a)])
        M.box(np.array(c) + d * 1.72, (-d[1], d[0]), (.42, .28), y + .5, y + 4.2, TRIM)
        _shaft(M, np.array(c) + d * 2.12, y + .5, y + 4.1, .17, sides=7)
    o.lathe(M, c, [(2.0, y + 4.0), (2.4, y + 4.1), (2.4, y + 4.5), (2.8, y + 4.8), (2.8, y + 5.0), (2.2, y + 5.05)], 16, TRIM)
    with wearing(M, LEVEL=lead):
        o.lathe(M, c, [(2.3, y + 5.0), (2.0, y + 5.7), (1.2, y + 6.4), (.6, y + 7.0), (.4, y + 7.5)], 16, LEVEL, crease=1, lobes=8, depth=.08)
    o.lathe(M, c, [(.3, y + 7.4), (.5, y + 7.6), (.25, y + 7.8)] + [(.72 * math.sin(a), y + 8.5 - .72 * math.cos(a)) for a in np.linspace(.3, math.pi, 9)], 14, GILT, crease=2)
    o.cross(M, c, y + 9.1, 1.6, tuple(S.w(0, 1) - S.c), ball=False)


def _siena_tower(M, S, fine) -> None:
    """The bell tower: even stripes of black and white, and in each of six storeys one light more than in the one below."""
    u, v, a = 37.55, 15.4, 4.4
    top, step = 68.0, 1.12 if fine else 1.5
    ring = [(u - a, v - a), (u - a, v + a), (u + a, v + a), (u + a, v - a)]
    for p, q in zip(ring, ring[1:] + ring[:1]):
        W = Wall(M, S, p, q)
        m, holes, all_ = W.L / 2, [], []
        for i in range(6):
            n, y0 = i + 1, 31.6 + 6.05 * i
            w = min(1.15 if n < 3 else 1.0, 6.2 / n)
            pitch = w + .22
            for j in range(n):
                holes.append(_head(m + (j - (n - 1) / 2) * pitch, w, y0, y0 + 2.7, .5, 5))
            all_.append((n, w, pitch, y0))
        g = shapely.box(0, LOW, W.L, top).difference(shapely.union_all(holes))
        W.plate(g, 0, -1.0, BLANK)
        with wearing(M, BLANK=(K.PLASTER, "#25211f", 0)):
            W.flat(shapely.union_all(holes), -.98, BLANK)
        _courses(W, g, 19.5, top - 1.2, step, step * .47)
        for n, w, pitch, y0 in all_:
            W.box(-.18, W.L + .18, y0 - .5, y0 - .22, 0, .25, TRIM)
            if n > 1:  # columns stand free between the lights
                span = (n * pitch - .22) / 2
                for j in range(n - 1):
                    x = m + (j - (n - 2) / 2) * pitch
                    if fine:
                        _shaft(M, W.P(x, 0, -.12)[::2], S.y + y0, S.y + y0 + 2.75, .13)
                W.plate(shapely.box(m - span - .1, y0 + 2.7, m + span + .1, y0 + 3.5).difference(shapely.union_all(holes)), .05, 0, TRIM)
        W.box(-.2, W.L + .2, top - 1.1, top - .7, 0, .25, TRIM)
        W.box(-.4, W.L + .4, top - .35, top, 0, .5, TRIM)
        for x in np.arange(.25, W.L, .7):
            W.box(x - .14, x + .14, top - .7, top - .35, 0, .4, TRIM)
        n = shapely.box(0, top, W.L, top + .8)
        W.plate(n, .1, -.4, BLANK)
    _lid(M, S, ring, top + .3, LEVEL)
    for p in ring:  # a striped spike on each corner
        s = np.array(p) + (np.array((u, v)) - p) * .14
        q = S.w(*s)
        for i in range(5):
            M.box(q, S.e, (.62, .62), S.y + top + .5 * i, S.y + top + .5 * (i + 1), DARK if i % 2 else BLANK)
        M.box(q, S.e, (.74, .74), S.y + top + 2.5, S.y + top + 2.75, TRIM, under=True)
        _spire(M, S, *s, .62, top + 2.75, top + 6.4, 4, 9)
    _spire(M, S, u, v, 3.5, top + .3, 76.6, 8, 14 if fine else 9)
    c = S.w(u, v)
    o.lathe(M, c, [(.2, S.y + 76.3)] + [(.42 * math.sin(a), S.y + 77.0 - .42 * math.cos(a)) for a in np.linspace(.4, math.pi, 7)], 10, GILT, crease=2)
    o.cross(M, c, S.y + 77.3, 2.2, tuple(S.w(0, 1) - S.c), ball=False)


def _spire(M, S, u, v, r, y0, y1, n, rows) -> None:
    """A pointed roof of n sides in stripes."""
    k = math.pi / n
    for i in range(rows):
        a, b = i / rows, (i + 1) / rows
        A, B = _ringed(u, v, r / math.cos(k) * (1 - a) + 1e-3, n, k), _ringed(u, v, r / math.cos(k) * (1 - b) + 1e-3, n, k)
        for j in range(n):
            q = [(A[j], a), (A[(j + 1) % n], a), (B[(j + 1) % n], b), (B[j], b)]
            pts = [(p[0], S.y + y0 + (y1 - y0) * h, p[1]) for p, h in ((S.w(*p), h) for p, h in q)]
            c = S.w(u, v)
            o.pane(M, pts, DARK if i % 2 else BLANK, (c[0], S.y + y0, c[1]))


def _siena(M, S, fine) -> None:
    _siena_steps(M, S)
    _siena_front(M, S, fine)
    _siena_body(M, S, fine)
    _siena_dome(M, S, fine)
    _siena_tower(M, S, fine)


# ------------------------------------------------------------------------------------------------ the cathedral of Orvieto

G0 = .5  # its floor
SIDE, INNER, WALL, EAVE, RIDGE = 15.6, 8.0, 17.2, 29.6, 33.4  # half breadths of aisles and nave; the walls' heights, the ridge


def _orvieto_front(M, S, fine) -> None:
    """Four piers of many shafts, reliefs at their feet, three doors in rings of coloured stone, gold in every gable, the round window in its square of heads and saints."""
    W = Wall(M, S, (0, -17.4), (0, 17.4))
    X = lambda v: v + 17.4
    tones = (TRIM, PINK, TRIM, DARK, TRIM, PINK, TRIM, DARK)
    doors = [(X(0), 10.4, 4.6, 11.2, .5, .5), (X(-11.45), 5.9, 2.5, 10.7, .82, 1.0), (X(11.45), 5.9, 2.5, 10.7, .82, 1.0)]
    outer = [_head(x, w, G0, sp, r, 12) for x, w, _, sp, r, _ in doors]
    z = .5
    _lay(W, X(-16.8), X(16.8), S.low, 26, -3.2, IRON)
    front = shapely.box(X(-17.2), S.low, X(17.2), 26.4)
    W.plate(front.difference(shapely.union_all(outer)), z, -2.2, BLANK)
    for k, (x, w, w1, sp, r, r1) in enumerate(doors):
        G = _porch(W, x, w, w1, sp, r, z, -1.9 if k else -2.1, 5 if k else 8, tones, G0, fine, .15, (1, 3, 5, 7), r1)[-1]
        deep = -1.95 if k else -2.15
        if k:
            dw, dh = 1.9, 6.0
            W.plate(G.intersection(shapely.box(0, 0, 99, 8.0)).difference(shapely.box(x - dw / 2, 0, x + dw / 2, dh)), deep, deep - .4, TRIM)
            W.flat(shapely.box(x - dw / 2, G0, x + dw / 2, dh), deep - .38, TIMBER)
            W.box(x - 1.2, x + 1.2, dh, dh + .35, deep, deep + .3, TRIM)
            g = G.intersection(shapely.box(0, 8.0, 99, 99))  # alabaster in a tall window over the door
            with wearing(M, GLASS=(K.PANE, "#3d342b", 0)):
                W.flat(g, deep - .3, GLASS)
            for u in (-.42, .42):
                W.box(x + u - .06, x + u + .06, 8.0, sp + 1.6, deep - .3, deep - .1, TRIM)
            W.box(x - 1.25, x + 1.25, 7.8, 8.1, deep - .2, deep + .15, TRIM)
            W.plate(g.difference(g.buffer(-.2)), deep, deep - .3, TRIM)
            W.plate(shapely.Point(x, sp + 1.75).buffer(.5, quad_segs=4).difference(foils(x, sp + 1.75, .4, 4, 0, 1)), deep - .1, deep - .3, TRIM)
        else:
            dw, dh = 3.7, 8.7
            W.plate(G.difference(shapely.box(x - dw / 2, 0, x + dw / 2, dh)).difference(_head(x, 3.9, sp - .4, sp, .5, 9)), deep, deep - .9, TRIM)
            with wearing(M, TIMBER=(K.PLASTER, "#2f6a55", 0)):
                W.flat(shapely.box(x - dw / 2, G0, x + dw / 2, dh), deep - .5, TIMBER)
                if fine:
                    for i in (-1, 1):
                        for j in range(3):
                            W.box(x + i * dw / 4 - .72, x + i * dw / 4 + .72, 1.0 + 2.6 * j, 3.3 + 2.6 * j, deep - .5, deep - .4, TIMBER)
            for i, kind in ((.0, TRIM), (.28, PINK), (.5, TRIM)):
                W.plate(shapely.box(x - dw / 2 - i - .28, G0, x + dw / 2 + i + .28, dh + i + .28).difference(shapely.box(x - dw / 2 - i, 0, x + dw / 2 + i, dh + i)), deep + .1 + i * .3, deep, kind)
            with wearing(M, BLANK=(K.PLASTER, "#22282c", 0), TRIM=(K.PLASTER, "#e8dfcd", 0), GILT=(K.PLASTER, "#2c423d", 0)):
                W.flat(_head(x, 3.9, sp - .4, sp, .5, 9), deep - .85, BLANK)  # the Madonna under a tent that angels of bronze hold open
                saint(M, W.P(x, 0, deep - .3)[::2], S.y + sp - .35, 1.7, W.n, 1, "f" if fine else "t")
                for s in (-1, 1):
                    W.flat(shapely.Polygon([(x, sp + 1.75), (x + s * .5, sp + 1.6), (x + s * 1.5, sp - .3), (x + s * 1.0, sp - .3), (x + s * .75, sp + .8)]), deep - .2, GILT)
                    if fine:
                        with wearing(M, TRIM=(K.PLASTER, "#2c423d", 0)):
                            saint(M, W.P(x + s * 1.4, 0, deep + .1)[::2], S.y + sp - .35, 1.6, W.n - W.d * s, 2 + s, "f")
        # the gable, a picture on gold in it
        half, foot, peak = (5.95, 13.4, 25.3) if not k else (3.55, 12.7, 22.7)
        tri = shapely.Polygon([(x - half, foot), (x + half, foot), (x, peak)])
        W.plate(tri.difference(outer[k]), z + .3, z, TRIM)
        rim = _head(x, w + 1.5, sp, sp, r, 12).difference(outer[k])
        W.plate(rim, z + .42, z, TRIM)
        rim = _head(x, w + 1.05, sp, sp, r, 12).difference(_head(x, w + .45, 0, sp, r, 12))
        W.flat(rim, z + .45, PINK)
        if fine:
            q = _curve(x, w + .75, sp, r, 12)
            for a, b in zip(q, q[1:]):
                for t in (.25, .75):
                    c = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
                    W.flat(shapely.Point(c).buffer(.13, quad_segs=1), z + .48, TRIM)
        inner = tri.buffer(-.66 if not k else -.46, join_style="mitre").difference(_head(x, w + 1.6, 0, sp, r, 12))
        _mosaic(W, inner, z + .33, 20 + k, 1.6 if not k else 1.35, 4, heart=not k)
        _raked(W, x, half + .15, foot, peak + .3, z, z + .75, .32 if not k else .26, 16 if not k else 11, 0)
        line = tri.buffer(-.34, join_style="mitre").difference(tri.buffer(-.44, join_style="mitre")).difference(_head(x, w + 1.6, 0, sp, r, 12))
        with wearing(M, BLANK=(K.GOLD, "#b98f36", 0)):
            W.flat(line, z + .34, BLANK)
        with wearing(M, TRIM=(K.PLASTER, "#2c423d", 0)):
            if fine:
                saint(M, W.P(x, 0, z + .4)[::2], S.y + peak + .2, 1.5, W.n, k, "f")
        # the pictures in the corners beside it
        for s in (-1, 1):
            a, b = sorted((x + s * .1, x + s * (5.75 if not k else 3.35)))
            g = shapely.box(a, 11.5 if not k else 11.2, b, 22.9).difference(shapely.Polygon([(x - half - .35, foot), (x - half - .35, 0), (x + half + .35, 0), (x + half + .35, foot), (x, peak + .8)]))
            g = max(shapely.get_parts(g), key=lambda q: q.area)
            W.flat(g, z + .025, DARK)
            _mosaic(W, g.buffer(-.18, join_style="mitre"), z + .05, 30 + 2 * k + s, 1.9, 5)
    _orvieto_piers(M, S, W, X, fine)
    # the gallery that runs across, and what stands over it
    for x0, x1, n in ((X(-14.0), X(-8.75), 9), (X(-5.85), X(5.85), 19), (X(8.75), X(14.0), 9)):
        W.box(x0, x1, 22.9, 23.4, z, z + .45, TRIM, top=.05)
        if fine:
            for a in np.arange(x0 + .2, x1, .42):
                W.flat(foils(a, 23.15, .15, 4, 0, 1), z + .47, PINK)
        W.box(x0, x1, 23.4, 23.6, z, z + .75, TRIM)
        _arcade(W, x0, x1, 23.6, 26.1, n, z + .5, z - .05, .08, 0, .6, .74, "#4c4136")
        W.box(x0, x1, 26.1, 26.5, -1, z + .85, TRIM, top=.05)
    _orvieto_rose(M, S, W, X, fine)
    for s in (-1, 1):
        m = X(s * 11.45)
        g = shapely.Polygon([(m - 2.75, 26.4), (m + 2.75, 26.4), (m + 2.75, 28.4), (m, 36.3), (m - 2.75, 28.4)])
        W.plate(g, 0, -1.2, BLANK)
        q = shapely.Polygon([(m - 1.95, 27.0), (m + 1.95, 27.0), (m + 1.95, 29.4), (m, 34.5), (m - 1.95, 29.4)])
        W.flat(q.buffer(.32, join_style="mitre"), .03, DARK)
        W.flat(q.buffer(.22, join_style="mitre"), .06, TRIM)
        _mosaic(W, q, .09, 50 + s, 1.25, 3, house=True)
        _raked(W, m, 2.95, 28.0, 36.8, -.1, .6, .24, 11, 2.0)
        for e in (1, -1):
            _slope(M, S, [((-.1, m - 17.4), 36.3), ((1.2, m - 17.4), 36.3), ((1.2, m - 17.4 + e * 2.75), 28.0), ((-.1, m - 17.4 + e * 2.75), 28.0)], TRIM)
        B = Wall(M, S, (1.2, m - 17.4 + 2.75), (1.2, m - 17.4 - 2.75))
        B.plate(shapely.Polygon([(0, 16), (5.5, 16), (5.5, 28), (2.75, 36.3), (0, 28)]), 0, 0, BLANK)
    # steps before it
    for i in range(3):
        k = (2 - i) * .4
        ring = [(-1.7 - k, -17.7 - k), (-1.7 - k, 17.7 + k), (.6, 17.7 + k), (.6, -17.7 - k)]
        for p, q in zip(ring, ring[1:] + ring[:1]):
            V = Wall(M, S, p, q)
            V.plate(shapely.box(0, S.low if not i else G0 * i / 3, V.L, G0 * (i + 1) / 3), 0, 0, PINK if i == 1 else TRIM)
        _lid(M, S, ring, G0 * (i + 1) / 3, PINK if i == 1 else TRIM)


def _orvieto_rose(M, S, W, X, fine) -> None:
    """The middle: a wheel window, gold in the corners of its square, heads all round, prophets in pairs beside it, apostles over it, the high gable."""
    x, y, z = X(0), 31.4, .1
    W.plate(shapely.box(x - 6.1, 26.3, x + 6.1, 40.2).difference(shapely.Point(x, y).buffer(2.75, quad_segs=9)), z, -1.3, BLANK)
    if fine:
        rose(W, x, y, 2.3, 1.0, 22)
    else:
        W.flat(shapely.Point(x, y).buffer(2.3, quad_segs=5), -.9, GLASS)
    for r0, r1, a, b, kind in ((2.3, 2.5, -.35, -1, PINK), (2.5, 2.72, -.05, -.6, TRIM), (2.7, 2.95, z + .25, z - .3, TRIM), (2.95, 3.1, z + .12, z, DARK)):
        W.plate(shapely.Point(x, y).buffer(r1, quad_segs=9).difference(shapely.Point(x, y).buffer(r0, quad_segs=9)), a, b, kind)
    sq = shapely.box(x - 3.15, y - 3.15, x + 3.15, y + 3.15).difference(shapely.Point(x, y).buffer(3.08, quad_segs=9))
    for q in shapely.get_parts(sq):
        _mosaic(W, q, z + .04, int(q.centroid.x * 7 + q.centroid.y) % 90, .85, 1)
    for a, b, h, kind in ((3.15, 3.35, .22, TRIM), (3.35, 4.15, .06, PINK), (4.15, 4.4, .25, TRIM)):
        W.plate(shapely.box(x - b, y - b, x + b, y + b).difference(shapely.box(x - a, y - a, x + a, y + a)), z + h, z, kind)
    if fine:  # a head in every field of the frame
        for i in range(13):
            t = -3.75 + 7.5 * i / 12
            for u, v in ((t, 3.75), (t, -3.75), (3.75, t), (-3.75, t)):
                if abs(u) > 3.7 or abs(t) < 3.7:
                    W.plate(foils(x + u, y + v, .27, 4, .78, 1), z + .16, z + .06, TRIM)
                    W.box(x + u - .09, x + u + .09, y + v - .12, y + v + .12, z + .16, z + .28, TRIM)
    for s in (-1, 1):  # pairs of prophets, one house over the other
        for i in range(4):
            _niches(W, *sorted((x + s * 4.5, x + s * 5.95)), 27.0 + 2.2 * i, 2, 2.1, z, bust=False)
    W.box(x - 6, x + 6, 26.6, 26.95, z, z + .35, TRIM)
    W.box(x - 6, x + 6, 35.85, 36.2, z, z + .45, TRIM)
    _niches(W, x - 5.95, x + 5.95, 36.3, 12, 2.7, z, bust=False)
    W.box(x - 6.1, x + 6.1, 39.1, 39.5, z, z + .35, PINK)
    W.box(x - 6.2, x + 6.2, 39.5, 40.2, -1.3, z + .95, TRIM, top=.1)
    half, foot, peak = 5.7, 40.2, 50.4
    tri = shapely.Polygon([(x - half, foot), (x + half, foot), (x, peak)])
    W.plate(tri, z + .1, -1.2, BLANK)
    q = tri.buffer(-.85, join_style="mitre")
    with wearing(M, BLANK=(K.PLASTER, "#41707e", 0)):  # a border of blue glass with stars
        W.flat(q, z + .13, BLANK)
    if fine:
        a, b = np.array((x - half, foot)), np.array((x, peak))
        for t in np.linspace(.16, .86, 17):
            p = a + (b - a) * t
            for s in (-1, 1):
                W.flat(foils(x + s * (x - p[0] - 1.32), p[1] - .25, .13, 4, 0, 1), z + .15, TRIM)
    _mosaic(W, tri.buffer(-1.45, join_style="mitre"), z + .16, 60, 1.6, 3, heart=True)
    _raked(W, x, half + .2, foot, peak + .3, z - .1, z + .8, .5, 17, 0)
    o.cross(M, W.P(x, 0, -.3)[::2], S.y + peak + .3, 2.4, W.d, ball=True, kind=IRON)
    B = Wall(M, S, (1.3, 6.1), (1.3, -6.1))
    B.plate(shapely.union_all([shapely.box(0, 20, B.L, 40.2), shapely.Polygon([(.4, 40.1), (B.L - .4, 40.1), (B.L / 2, peak)])]), 0, 0, BLANK)
    for s in (1, -1):
        _slope(M, S, [((-.2, 0), peak), ((1.3, 0), peak), ((1.3, s * 5.7), foot), ((-.2, s * 5.7), foot)], TRIM)


def _bundle(M, S, u0, u1, v0, v1, y0, y1, fine, collars, sides=(0, 1, 3)) -> None:
    """A pier made of shafts and flat strips, white, rosy and dark, with thin lines of gold between."""
    ring = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]
    for i, (p, q) in enumerate(zip(ring, ring[1:] + ring[:1])):
        V = Wall(M, S, p, q)
        V.plate(shapely.box(0, y0, V.L, y1), 0, 0, BLANK)
        if i not in sides:
            continue
        n = max(3, round(V.L / .62) // 2 * 2 + 1)
        s = V.L / n
        for j in range(n):
            a, b = s * j, s * (j + 1)
            if j % 2 == 0:
                V.box(a + .04, b - .04, y0, y1, 0, .2, TRIM)
            else:
                _lay(V, a + s * .16, b - s * .16, y0, y1, .03, DARK if j % 4 == 1 else PINK)
                if fine:
                    with wearing(M, BLANK=(K.GOLD, "#a8843a", 0)):
                        _lay(V, a + s * .42, b - s * .42, y0, y1, .06, BLANK)
        for y in collars:
            if y0 < y <= y1:
                V.box(-.25, V.L + .25, y - .2, y, 0, .36, TRIM)
                V.box(-.4, V.L + .4, y, y + .2, 0, .55, TRIM, top=.06)
        if fine and collars:
            for j in range(0, n):  # small points under the collars
                for y in collars:
                    if y0 < y <= y1:
                        V.plate(shapely.Polygon([(s * j, y - .2), (s * (j + .5), y - .85), (s * (j + 1), y - .2)]), .24, .2, TRIM)


def _relief(W: Wall, x0, x1, y0, y1, z, seed, fine) -> None:
    """A slab of marble crowded with small people in rows, boughs of a vine winding between them."""
    W.box(x0, x1, y0, y1, z, z + .12, TRIM)
    with wearing(W.M, BLANK=(K.PLASTER, "#e9e1d3", 0)):
        _lay(W, x0 + .15, x1 - .15, y0 + .15, y1 - .15, z + .14, BLANK)
        if not fine:
            return
        rng = np.random.default_rng(seed)
        m, wide, rows = (x0 + x1) / 2, x1 - x0, 7
        h = (y1 - y0 - .3) / rows
        for i in range(rows):
            y, n = y0 + .15 + h * i, max(3, round(wide / .5))
            for j in range(n):
                x, k = x0 + .3 + (wide - .6) * (j + .5) / n + rng.uniform(-.1, .1), h * rng.uniform(.55, .86)
                o.carved(W.M, f"t{rng.integers(6)}", W.P(x, 0, z + .16)[::2], W.S.y + y + rng.uniform(0, h * .97 - k), tuple(W.n + W.d * rng.uniform(-.9, .9)), (k * 1.05, k, k * .35))
        o.wire(W.M, W.a, W.d, 0, z + .18, [(m + .1 * math.sin(t * 9), W.S.y + y0 + .2 + (y1 - y0 - .4) * t) for t in np.linspace(0, 1, 14)], .07, TRIM, 4)
        for i in range(rows):  # its boughs curl round them to both sides
            for s in (-1, 1):
                r, y = min(h, wide * .5) * .47, W.S.y + y0 + .15 + h * (i + .5)
                c = m + s * wide * .25
                o.wire(W.M, W.a, W.d, 0, z + .19, [(c + r * 1.1 * math.cos(t), y + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 13)], .035, TRIM, 4)


def _orvieto_piers(M, S, W, X, fine) -> None:
    """The four piers from the reliefs at their feet to the spires."""
    collars = (22.9, 28.6, 33.6, 37.6)
    for s in (-1, 1):
        for v, half, out, back, top, seed in ((s * 15.75, 1.75, 1.3, 1.6, 38.0, 3), (s * 7.3, 1.35, 1.0, 1.0, 47.0, 7)):
            tall = abs(v) < 9
            # foot: plinth, relief, frieze
            w = half + (.12 if not tall else .25)
            a, b = X(v) - w, X(v) + w
            for x0, x1, y0, y1, d in ((a, b, S.low, 1.7, .55), (a, b, 1.7, 9.7, .3)):
                W.box(x0, x1, y0, y1, 0, out + d, TRIM, top=.1 if y0 < 1 else 0)
            with wearing(M, BLANK=(K.PLASTER, "#7f9a7c", 0)):  # rain has run green off the bronze
                _lay(W, a + .1, b - .1, 1.75, 2.35, out + .33, BLANK)
            _relief(W, a + .15, b - .15, 2.4, 9.4, out + .3, seed + s, fine)
            if not tall:  # the flank of a corner pier
                E = Wall(M, S, *(((-out - .3, X(v) - 17.4 + w), (2.0, X(v) - 17.4 + w)) if s > 0 else ((2.0, X(v) - 17.4 - w), (-out - .3, X(v) - 17.4 - w))))
                E.plate(shapely.box(0, S.low, E.L, 9.7), .02, 0, TRIM)
                E.box(0, E.L, S.low, 1.7, 0, .3, TRIM, top=.1)
                for t in np.arange(.35, E.L - .2, .62):
                    _lay(E, t, t + .2, 1.9, 9.5, .05, DARK if int(t / .62) % 2 else PINK)
                E.box(-.2, E.L, 9.7, 10.1, 0, .35, TRIM)
                E.box(-.3, E.L, 10.1, 10.55, 0, .7, TRIM, top=.05)
            W.box(a - .08, b + .08, 9.7, 10.1, 0, out + .62, TRIM)
            W.box(a - .22, b + .22, 10.1, 10.55, 0, out + .95, TRIM, top=.05)
            if fine:
                for x in np.arange(a + .1, b, .34):
                    leaf(M, W.P(x, 0, out + .55)[::2], S.y + 9.68, .5, W.n, .85)
            # the four beasts of bronze
            with wearing(M, TRIM=(K.PLASTER, "#2c423d", 0)):
                if fine:
                    o.carved(M, "fl" if abs(v) > 9 or s > 0 else "f2", W.P(X(v), 0, out + .45)[::2], S.y + 10.55, tuple(W.n), (1.25, 1.25, 1.25) if abs(v) > 9 or s > 0 else (1.9, 1.9, 1.9))
                    for e in (-1, 1):
                        for f in (1, -1):
                            quad(M, [W.P(X(v) + e * p, q, out + .15) for p, q in ((.2, 11.4), (.75, 11.9), (.95, 13.1), (.5, 12.7), (.2, 12.0))], (W.n[0] * f, 0, W.n[1] * f), TRIM)
                else:
                    M.box(W.P(X(v), 0, out + .3)[::2], W.d, (.5, .4), S.y + 10.55, S.y + 12.2, TRIM)
            # the shaft
            lo, hi = v - half, v + half
            _bundle(M, S, -out, back, lo, hi, 10.5, top, fine, collars + ((41.6,) if tall else ()), (0, 1, 2, 3))
            M.level([S.w(*q) for q in ((-out - .5, lo - .5), (-out - .5, hi + .5), (back + .5, hi + .5), (back + .5, lo - .5))], S.y + top + .1, TRIM)
            W.box(X(lo) - .5, X(hi) + .5, top - .4, top + .1, -back, out + .5, TRIM)
            cu, r = (back - out) / 2, half
            if tall:  # two spires one behind the other
                for u, h in ((-out + .55, 6.6), (back - .55, 6.0)):
                    pinnacle(M, S, u, v, 1.05, top + .1, h, .30, 6 if fine else 0)
                for u, e in ((-out + .1, -1), (-out + .1, 1), (back - .1, -1), (back - .1, 1)):
                    pinnacle(M, S, u, v + e * (half - .1), .42, top, 2.7, .5, 2 if fine else 0)
            else:  # an open chamber of eight sides, spikes round it, the great spire
                R = _ringed(cu, v, 1.25, 8, math.pi / 8)
                for p, q in zip(R, R[1:] + R[:1]):
                    V = Wall(M, S, p, q)
                    g = _head(V.L / 2, V.L * .55, top + .3, top + 1.6, .8, 4)
                    V.plate(shapely.box(0, top, V.L, top + 2.6).difference(g), 0, -.25, TRIM)
                    with wearing(M, BLANK=(K.PLASTER, "#2e2a27", 0)):
                        V.flat(g, -.24, BLANK)
                    if fine:
                        gablet(V, V.L / 2, V.L * .5, top + 2.1, 1.3, 0, .2, 2, bloom=False)
                c = S.w(cu, v)
                o.tent(M, [S.w(*q) for q in R], S.y + top + 2.6, (c[0], S.y + 45.0, c[1]), TRIM)
                if fine:
                    for q in R:
                        way = np.array(S.w(*q)) - c
                        for t in np.linspace(.08, .86, 7):
                            leaf(M, tuple(np.array(c) + way * (1 - t)), S.y + top + 2.6 + (45 - top - 2.6) * t, .5, way / np.hypot(*way))
                flower(M, c, S.y + 44.6, 1.6)
                for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1)):
                    pinnacle(M, S, cu + i * (out + back - .5) / 2, v + j * (half - .15), .62, top, 5.0, .45, 4 if fine else 0)


def _orvieto_body(M, S, fine) -> None:
    """Even stripes of basalt and travertine all the way round; half round chapels in a row, each under a cap of its own."""
    step, high = (.94, .45) if fine else (1.88, .9)
    kit = dict(step=step, high=high, fine=fine)
    chapels = (14.6, 23.4, 32.2, 41.0, 49.8)
    for s in (1, -1):
        run = lambda a, b, v: ((a, v), (b, v)) if s > 0 else ((b, -v), (a, -v))
        p, q = run(1.2, 57.2, SIDE)
        at = lambda u, p=p: abs(u - p[0])
        wins = [(at(7.2), 1.9, 6.3, 13.2)] + [(at(u + 4.4), .95, 3.6, 8.4) for u in chapels[:-1]]
        _striped(M, S, p, q, S.low, WALL, 1.0, wins=wins, gable=False, cap=1.0, **kit)
        for u in chapels:
            _apsidiole(M, S, u, s, 2.65, step, high, fine)
        p, q = run(1.2, 58.0, INNER)
        at = lambda u, p=p: abs(u - p[0])
        W = _striped(M, S, p, q, WALL - 1, EAVE, 19.6, wins=[(at(6.5 + 9.3 * i), 1.9, 21.0, 26.4) for i in range(6)], piers=[at(11.2 + 9.3 * i) for i in range(5)], reach=.35, many=3, gable=False, cap=.9, plinth=False, **kit)
        for i in range(6):  # striped arches round the windows
            for j, w in enumerate((.35, .7)):
                g = lancet(at(6.5 + 9.3 * i), 1.9, 21.0, 26.4)
                W.plate(g.buffer(w).difference(g.buffer(w - .35)).intersection(shapely.box(0, 21, W.L, 99)), .12 - .04 * j, 0, DARK if j else TRIM)
        _slope(M, S, [((1.0, s * (SIDE + .4)), WALL + .02), ((57.4, s * (SIDE + .4)), WALL + .02), ((57.4, s * INNER), 19.4), ((1.0, s * INNER), 19.4)])
        _slope(M, S, [((1.2, s * (INNER + .5)), EAVE), ((60, s * (INNER + .5)), EAVE), ((60, 0), RIDGE), ((1.2, 0), RIDGE)])
        _orvieto_arm(M, S, s, step, high, fine, kit)
    B = Wall(M, S, (1.25, INNER), (1.25, -INNER))
    B.plate(shapely.box(0, WALL, B.L, EAVE + 1), 0, 0, BLANK)
    # the choir: a square end with one great window, lower rooms round it
    for s in (1, -1):
        run = lambda a, b, v: ((a, v), (b, v)) if s > 0 else ((b, -v), (a, -v))
        _striped(M, S, *run(74.8, 90.0, 7.6), S.low, EAVE, 1.0, piers=[.7, 14.6] , reach=.6, cap=.9, **kit)
        _slope(M, S, [((72, s * 8.1), EAVE), ((90.4, s * 8.1), EAVE), ((90.4, 0), RIDGE), ((72, 0), RIDGE)])
        v = 12.0 if s > 0 else 16.0
        _striped(M, S, *run(74.8, 90.0, v), S.low, 11.5, 1.0, wins=[(5, 1.2, 4.5, 8.0), (11, 1.2, 4.5, 8.0)], gable=False, cap=.8, **kit)
        _slope(M, S, [((74.4, s * (v + .4)), 11.52), ((90.4, s * (v + .4)), 11.52), ((90.4, s * 7.6), 13.6), ((74.4, s * 7.6), 13.6)])
        a, b = ((90.0, v), (90.0, 7.6)) if s > 0 else ((90.0, -7.6), (90.0, -v))
        E = _striped(M, S, a, b, S.low, 11.5, 1.0, cap=.8, **kit)
        E.plate(shapely.Polygon([(0, 11.4), (E.L, 11.4), (E.L, 13.6)] if s > 0 else [(0, 11.4), (E.L, 11.4), (0, 13.6)]), 0, 0, BLANK)
    E = _striped(M, S, (90.0, 7.6), (90.0, -7.6), S.low, EAVE, 1.0, wins=[(7.6, 5.0, 8.5, 25.5)], piers=[.7, 14.5], reach=.6, many=4, gable=False, **kit)
    g = shapely.Polygon([(-.4, EAVE - .1), (E.L + .4, EAVE - .1), (E.L / 2, RIDGE + .5)])
    E.plate(g, 0, -.6, BLANK)
    _courses(E, g, EAVE + .3, RIDGE, step, high)
    _raked(E, E.L / 2, E.L / 2 + .5, EAVE - .1, RIDGE + .7, -.6, .4, .35, 0, 0)


def _apsidiole(M, S, u, s, r, step, high, fine) -> None:
    """A half round chapel, course by course, a string of small blocks under its cap."""
    c, top = S.w(u, s * (SIDE - .15)), 11.6
    out = np.array(S.w(u, s * 20)) - c
    a0, n = math.atan2(out[1], out[0]) - math.pi / 2, 12 if fine else 6
    ring = lambda q, kind: o.lathe(M, c, [(a, S.y + y) for a, y in q], n, kind, a0, math.pi, crease=.5)
    ring([(r + .3, S.low), (r + .3, .9), (r, 1.05)], TRIM)
    ys = np.arange(1.05, top - .6, step)
    for y in ys:
        ring([(r, y), (r, min(y + high, top - .6))], DARK)
        if y + high < top - .6:
            ring([(r, y + high), (r, min(y + step, top - .6))], BLANK)
    ring([(r, top - .6), (r + .12, top - .55), (r + .12, top - .3), (r + .4, top - .2), (r + .4, top)], TRIM)
    with wearing(M, TRIM=(K.TILE, "#8d8373", 0)):
        ring([(r + .45, top), (.15, top + 2.5), (0, top + 2.5)], TRIM)
    if fine:
        d = out / np.hypot(*out)
        for t in np.linspace(.12, math.pi - .12, 15):
            q = np.array((math.cos(a0 + t), math.sin(a0 + t)))
            M.box(np.array(c) + q * (r + .16), (-q[1], q[0]), (.12, .16), S.y + top - .62, S.y + top - .28, TRIM)
        q = np.array(c) + d * (r - .05)
        V = Wall(M, S, (0, 0), (1, 0))
        V.a, V.d, V.n = q + np.array((d[1], -d[0])), np.array((-d[1], d[0])), d
        V.face = (float(d[0]), 0.0, float(d[1]))
        if V.n @ np.array(o.out(V.d)) < 0:
            V.a, V.d = q - np.array((d[1], -d[0])), -V.d
        V.L = 2.0
        g = lancet(1.0, .5, 4.2, 8.0)
        V.plate(g.buffer(.18).difference(g), .16, -.2, TRIM)
        V.flat(g, .08, GLASS)


def _orvieto_arm(M, S, s, step, high, fine, kit) -> None:
    """The transept as high as the nave, with a gable and a small round window, and the great chapel that was built against it later."""
    a, b, v = 57.2, 74.6, 16.9
    run = lambda p, q: (p, q) if s > 0 else (q, p)
    far = 28.4 if s > 0 else 23.6
    peak = RIDGE + 2.0
    # its west side has the round window; the east one is plain
    p, q = run((a, SIDE - 9), (a, v)) if s < 0 else ((a, v), (a, SIDE - 9))
    P = [(a, s * 7.0), (a, s * v)]
    W = Wall(M, S, *P) if Wall(M, S, *P).n @ S.e < 0 else Wall(M, S, *P[::-1])
    m = W.L * .5
    eye = shapely.Point(m, 23.4).buffer(1.25, quad_segs=6)
    g = shapely.box(0, S.low, W.L, EAVE)
    W.plate(g.difference(eye), 0, -.7, BLANK)
    W.flat(eye, -.65, GLASS)
    W.plate(eye.buffer(.45).difference(eye), .15, 0, TRIM)
    if fine:
        for k in range(4):
            t = k * math.pi / 4
            W.flat(shapely.Polygon([(m + i * math.cos(t) * 1.25 - j * math.sin(t) * .05, 23.4 + i * math.sin(t) * 1.25 + j * math.cos(t) * .05) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]), -.5, TRIM)
    _courses(W, g.difference(eye.buffer(.5)), 19.6, EAVE - .9, step, high)
    _eaves(W, EAVE, .9, fine)
    P = [(b, s * 7.0), (b, s * v)]
    E = Wall(M, S, *P) if Wall(M, S, *P).n @ S.e > 0 else Wall(M, S, *P[::-1])
    g = shapely.box(0, S.low, E.L, EAVE)
    E.plate(g, 0, 0, BLANK)
    _courses(E, g, 1.0, EAVE - .9, step, high)
    _eaves(E, EAVE, .9, fine)
    # its end
    N = Wall(M, S, *(((a, v), (b, v)) if s > 0 else ((b, -v), (a, -v))))
    g = shapely.union_all([shapely.box(0, S.low, N.L, EAVE), shapely.Polygon([(-.01, EAVE - .01), (N.L + .01, EAVE - .01), (N.L / 2, peak)])])
    eye = shapely.Point(N.L / 2, 24.5).buffer(1.6, quad_segs=6)
    N.plate(g.difference(eye), 0, -.7, BLANK)
    N.flat(eye, -.65, GLASS)
    N.plate(eye.buffer(.45).difference(eye), .15, 0, TRIM)
    _courses(N, g.difference(eye.buffer(.5)), 1.0, peak - .5, step, high)
    for x in (.9, N.L - .9):
        N.box(x - .9, x + .9, S.low, EAVE - .6, 0, .7, BLANK, top=.0)
        _band(N, x - .9, x + .9, S.low, EAVE - .6, 0, .7, step, high, 1.0)
        N.box(x - 1.0, x + 1.0, EAVE - .6, EAVE, 0, .85, TRIM, top=.3)
    _raked(N, N.L / 2, N.L / 2 + .3, EAVE, peak + .5, -.7, .35, .35, 0, 2.2)
    for u, w in ((a - .4, 1), (b + .4, -1)):
        _slope(M, S, [((u, 0), EAVE), ((u, s * (v + .1)), EAVE), (((a + b) / 2, s * (v + .1)), peak), (((a + b) / 2, 0), peak)])
    # the chapel
    top, u0, u1 = 15.6, a + (1.0 if s < 0 else .2), b
    ring = [((u0, 15), (u0, far)), ((u0, far), (u1, far)), ((u1, far), (u1, 15))]
    for i, (p, q) in enumerate(ring):
        p, q = ((p[0], s * p[1]), (q[0], s * q[1]))
        p, q = (q, p) if (s < 0) else (p, q)
        L = math.hypot(q[0] - p[0], q[1] - p[1])
        W = _striped(M, S, p, q, S.low, top, 1.0, wins=[(L * .3, 1.3, 6, 11.5), (L * .7, 1.3, 6, 11.5)] if i == 1 else [], piers=[.7, L - .7] if i == 1 else [], reach=.5, gable=False, cap=.8, **kit)
        if i == 1:
            m = W.L / 2
            g = shapely.Polygon([(-.4, top - .02), (W.L + .4, top - .02), (m, top + 3.4)])
            W.plate(g, 0, -.6, BLANK)
            _courses(W, g, top + .3, top + 3, step, high)
            _raked(W, m, W.L / 2 + .6, top - .02, top + 3.7, -.6, .35, .35, 0, 0)
            pinnacle(M, S, (u0 + u1) / 2, s * (far - .2), 1.0, top + 3.2, 3.2, .6, 2 if fine else 0)
    for u, m in ((u0 - .4, (u0 + u1) / 2), (u1 + .4, (u0 + u1) / 2)):
        _slope(M, S, [((u, s * v), top), ((u, s * (far + .1)), top), ((m, s * (far + .1)), top + 3.4), ((m, s * v), top + 3.4)])


def _orvieto(M, S, fine) -> None:
    _orvieto_front(M, S, fine)
    _orvieto_body(M, S, fine)


# ------------------------------------------------------------------------------------------------ the town hall of Siena

HALL_SHAPE = [(.9, -8.3), (-1.6, 10.8), (-7.3, 25.2), (8.8, 30.75), (25.8, 36.6), (31.6, 19), (35, -9.1), (35, -13.4), (45, -14), (82.5, -7.4), (87.9, -6.9), (88.7, -22.6), (84.5, -28.7), (45.7, -35), (.3, -33), (.9, -8.3)]
YARD = [(27.1, -26.6), (27.5, -18.4), (14.3, -17.9), (13.9, -26.1)]


def _three(W: Wall, x, y0, y1, w=2.05, many=3, fine=True) -> None:
    """A window of the Sienese kind: two or three lights on thin columns, white stone over them with a black shield, all under one pointed arch of brick."""
    M, S = W.M, W.S
    g = _head(x, w, y0, y1 - w * .72, .72, 7)
    W.flat(g, -.55, GLASS)
    one, spring = w / many, y1 - w * .72 - .35
    lights = [_head(x + one * (i - (many - 1) / 2), one * .80, y0 - .1, spring, .85, 4) for i in range(many)]
    W.plate(g.intersection(shapely.box(0, spring, 999, 99)).difference(shapely.union_all(lights)), -.16, -.5, TRIM)
    for i in range(many - 1):
        p = W.P(x + one * (i - (many - 2) / 2), 0, -.32)[::2]
        if fine:
            o.lathe(M, p, [(.12, S.y + y0), (.12, S.y + y0 + .12), (.065, S.y + y0 + .2), (.065, S.y + spring - .3), (.14, S.y + spring - .05), (.14, S.y + spring + .02)], 6, TRIM)
        else:
            M.box(p, W.d, (.07, .07), S.y + y0, S.y + spring, TRIM)
    if fine:
        t = y1 - w * .30
        W.flat(shapely.Polygon([(x - .2, t), (x - .2, t - .2), (x, t - .5), (x + .2, t - .2), (x + .2, t)]), -.13, IRON)
        W.plate(rib(g, .16).intersection(shapely.box(0, spring, 999, 99)), .10, 0, DARK)
        W.plate(rib(g.buffer(.3), .14).intersection(shapely.box(0, spring, 999, 99)), .16, 0, BLANK)
    W.box(x - w / 2 - .1, x + w / 2 + .1, y0 - .16, y0, -.5, .14, TRIM)


def _corbels(W: Wall, y, x0=0.0, x1=None, step=1.1, tall=1.2, z=0.0, proud=.3, kind=BLANK) -> None:
    """A row of small pointed arches on brackets, that carry what stands out over them."""
    x1 = W.L if x1 is None else x1
    n = max(1, round((x1 - x0) / step))
    s = (x1 - x0) / n
    if W.M.fine:
        W.plate(shapely.box(x0, y - tall, x1, y).difference(shapely.union_all([_head(x0 + s * (i + .5), s * .72, y - tall - .1, y - tall * .55, .6, 4) for i in range(n)])), z + proud, z, kind)
    else:
        W.box(x0, x1, y - tall * .5, y, z, z + proud, kind)


def _teeth(W: Wall, y, x0=0.0, x1=None, tall=1.7, wide=1.15, z=0.0, thick=.7, kind=BLANK) -> None:
    """Battlements: a low wall, square teeth on it, a flat stone on each."""
    x1 = W.L if x1 is None else x1
    n = max(1, round(((x1 - x0) / wide - 1) / 2.0))
    s = (x1 - x0 - wide) / n
    W.plate(shapely.box(x0, y, x1, y + tall * .35), z, z - thick, kind)
    back = (-W.face[0], 0, -W.face[2])
    quad(W.M, [W.P(a, b, z - thick) for a, b in ((x0, y - .1), (x1, y - .1), (x1, y + tall * .35), (x0, y + tall * .35))], back, kind)
    for i in range(n + 1):
        a = x0 + s * i
        W.plate(shapely.box(a, y + tall * .3, a + wide, y + tall), z, z - thick, kind)
        quad(W.M, [W.P(p, q, z - thick) for p, q in ((a, y), (a + wide, y), (a + wide, y + tall), (a, y + tall))], back, kind)
        W.box(a - .07, a + wide + .07, y + tall, y + tall + .14, z - thick - .07, z + .07, TRIM if kind == TRIM else DARK)


def _hall_front(M, S, fine) -> None:
    """Ten bays that bend a little like the square itself: gray stone with pointed doors at the foot, brick with two rows of threefold windows over it, a taller middle."""
    corners = [(.9, -24.8), (.9, -10.6), (-1.6, 10.8), (-7.3, 25.2)]
    a, b = 24.6, 33.4  # the wings' top, the middle's
    bays = [[1.6, 4.9, 8.35, 11.95], [2.9, 8.05, 13.2, 18.4], [2.7, 7.55, 12.4]]
    for k, (p, q) in enumerate(zip(corners, corners[1:])):
        W = Wall(M, S, p, q)
        mid = k == 1
        top = b if mid else a
        xs = [x * W.L / (14.2, 21.55, 15.49)[k] for x in bays[k]]
        up = [_head(x, 2.05, y0, y1 - 2.05 * .72, .72, 7) for x in xs for y0, y1 in ((9.9, 14.2), (18.6, 22.9))]
        if k == 0:
            up = [g for g in up if g.bounds[0] > 3 or g.bounds[1] < 12]
        small = [_head(x, 1.3, 27.0, 29.0, .6, 6) for x in (W.L * .17, W.L * .83)] if mid else []
        doors = [_head(x, 2.3 if k or x > 2 else 2.0, .0, 4.6, .32, 7) for x in xs]
        W.plate(shapely.box(0, -2.5, W.L, 9.3).difference(shapely.union_all(doors)), 0, -.9, PINK)
        W.plate(shapely.box(0, 9.3, W.L, top).difference(shapely.union_all(up + small)), 0, -.55, BLANK)
        if fine:  # courses of the stone
            for y in np.arange(1.0, 9, .75):
                for g in shapely.get_parts(shapely.box(0, y, W.L, y + .04).difference(shapely.union_all([d.buffer(.9) for d in doors]))):
                    c = g.bounds
                    with wearing(M, BLANK=(K.STONE, "#a39a88", 0)):
                        _lay(W, c[0], c[2], c[1], c[3], .02, BLANK)
        for i, (x, d) in enumerate(zip(xs, doors)):
            way = i == len(xs) - 1 and k == 0 or k == 2 and i == 1 or k == 0 and i == 1
            with wearing(M, TIMBER=(K.PLASTER, "#1f1b19", 0) if way else (K.WOOD, "#4b3426", 0)):
                W.flat(d, -.85, TIMBER)
            if fine and not way:  # bars before it
                for u in np.linspace(d.bounds[0] + .25, d.bounds[2] - .25, 6):
                    W.box(u - .035, u + .035, 1.0, 4.9, -.7, -.64, IRON)
                for y in (1.6, 2.6, 3.6, 4.6):
                    W.box(d.bounds[0], d.bounds[2], y - .035, y + .035, -.72, -.62, IRON)
                W.box(d.bounds[0], d.bounds[2], 0, 1.0, -.85, -.3, PINK)
            # the pointed arch over it in black and white, a shield in the field
            big, span = _head(x, 3.3 if k else 2.75, 5.3, 5.5, .78, 8), min(abs(x - v) for v in xs if v != x) / 2 - .02
            for w, z, kind in ((.62, .22, PINK), (.34, .10, None), (.16, .16, PINK)):
                ring = big.buffer(w).difference(big.buffer(w - .28 if w > .2 else 0)).intersection(shapely.box(x - span, 5.35, x + span, 99))
                if kind is None:
                    with wearing(M, BLANK=(K.STONE, "#3a3835", 0)):
                        W.plate(ring, z, 0, BLANK)
                else:
                    W.plate(ring, z, 0, kind)
            if fine:
                W.plate(shapely.Polygon([(x - .32, 7.1), (x - .32, 6.6), (x, 6.15), (x + .32, 6.6), (x + .32, 7.1)]), .12, 0, TRIM)
                W.box(x - span, x + span, 5.15, 5.35, 0, .2, TRIM)
        W.box(0, W.L, 9.1, 9.4, 0, .22, TRIM)
        for x in xs:
            _three(W, x, 9.9, 14.2, fine=fine)
            if not (k == 0 and x < 3):
                _three(W, x, 18.6, 22.9, fine=fine)
        for y in (11.9, 14.9 + .3, 20.6):  # strings at the springs of the arches
            for g in shapely.get_parts(shapely.box(0, y, W.L, y + .16).difference(shapely.union_all([u.buffer(.5) for u in up]))):
                c = g.bounds
                W.box(c[0], c[2], y, y + .16, 0, .09, DARK if y == 15.2 else TRIM)
        W.box(0, W.L, 18.3, 18.5, 0, .2, TRIM)
        _corbels(W, 18.0, step=1.05, tall=1.3, proud=.22)
        W.box(0, W.L, 18.0, 18.3, 0, .28, BLANK)
        if fine:  # holes of the scaffold, that the masons never closed
            taken = shapely.union_all([u.buffer(.55) for u in up + small])
            for y in np.arange(10.8, top - 1.8, 1.9):
                for x in np.arange(.9 + (y * .37) % .8, W.L - .4, 2.15):
                    if not taken.intersects(shapely.Point(x, y)):
                        with wearing(M, BLANK=(K.PLASTER, "#3b231c", 0)):
                            _lay(W, x - .08, x + .08, y, y + .18, .015, BLANK)
        if mid:
            for x in (W.L * .17, W.L * .83):
                g = _head(x, 1.3, 27.0, 29.0, .6, 6)
                W.flat(g, -.5, GLASS)
                W.box(x - .06, x + .06, 27, 29.0, -.45, -.3, TRIM)
                W.plate(rib(g.buffer(.12), .2).intersection(shapely.box(0, 28.6, 99, 99)), .1, 0, DARK)
                W.box(x - .8, x + .8, 26.85, 27, -.5, .12, TRIM)
            W.box(0, W.L, 25.6, 25.85, 0, .15, TRIM)
            _clock(W, W.L / 2, 28.7, 2.05, sun=True)
        _corbels(W, top - .8 if not mid else 32.0, step=1.15, tall=1.0 if not mid else 1.7, proud=.35)
        W.box(0, W.L, (top - .8) if not mid else 32.0, top - .01, 0, .42, BLANK)
        W.box(0, W.L, top - .35, top - .15, .42, .5, TRIM)
        _teeth(W, top, z=.42, tall=1.75 if mid else 1.45)
        if mid and fine:  # the arms of the city's masters in dark stone
            for x, y, h in ((W.L / 2, 13.8, 4.2), (W.L * .30, 14.1, 1.9), (W.L * .70, 14.1, 1.9)):
                with wearing(M, TRIM=(K.STONE, "#5c4e42", 0)):
                    W.plate(shapely.Polygon([(x - h * .22, y + h * .3), (x - h * .24, y - h * .1), (x, y - h * .45), (x + h * .24, y - h * .1), (x + h * .22, y + h * .3)]), .35, 0, TRIM)
                    W.plate(shapely.Polygon([(x - h * .3, y + h * .32), (x + h * .3, y + h * .32), (x + h * .2, y + h * .55), (x, y + h * .46), (x - h * .2, y + h * .55)]), .5, 0, TRIM)
    # the middle's flanks and back, two small bell cots on its corners
    U = lambda p, q, t: tuple(np.array(p) + (np.array(q) - p) * t)
    e = np.array(corners[2]) - corners[1]
    e = e / np.hypot(*e)
    n = np.array((-e[1], e[0]))
    n = n if n[0] > 0 else -n
    P, Q = np.array(corners[1]), np.array(corners[2])
    deep = 17.0
    for p, q in ((Q, Q + n * deep), (Q + n * deep, P + n * deep), (P + n * deep, P)):
        W = Wall(M, S, tuple(p), tuple(q))
        W.plate(shapely.box(0, 18, W.L, b), 0, 0, BLANK)
        for x in (W.L * .3, W.L * .7):
            with wearing(M, GLASS=(K.PLASTER, "#2b211d", 0)):
                W.flat(_head(x, 1.3, 27, 29, .5, 5), .03, GLASS)
            W.plate(rib(_head(x, 1.3, 27, 29, .5, 5), .2).intersection(shapely.box(0, 28.6, 99, 99)), .1, 0, DARK)
        W.box(0, W.L, 25.6, 25.85, 0, .15, TRIM)
        _corbels(W, 32.0, step=1.15, tall=1.7, proud=.35)
        W.box(0, W.L, 32, b - .01, 0, .42, BLANK)
        _teeth(W, b, z=.42, tall=1.75)
    _lid(M, S, [tuple(q) for q in (P, Q, Q + n * deep, P + n * deep)], b - .3, PITCHED)
    for t, s in ((P + e * 1.25, 1), (Q - e * 1.25, -1)):
        t = t + n * .75
        ring = [tuple(t + e * i * 1.6 + n * j * 1.15) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        h = 38.0 if s > 0 else 39.2
        for i, (p, q) in enumerate(zip(ring, ring[1:] + ring[:1])):
            W = Wall(M, S, p, q)
            g = _head(W.L / 2, 1.3, b + .7, b + 2.6, .5, 6)
            W.plate(shapely.box(0, b - .5, W.L, h - 1.2).difference(g if i % 2 == 0 else shapely.Point(0, -9)), 0, -2.3 if i % 2 == 0 else 0, BLANK)
            W.box(-.1, W.L + .1, h - 1.5, h - 1.2, 0, .15, BLANK)
            _teeth(W, h - 1.2, z=.1, tall=1.2, wide=.8, thick=.4)
        _lid(M, S, ring, h - 1.1)


def _hall_body(M, S, fine) -> None:
    """What lies behind the front: plain walls of brick round a yard, lower to the south, under tiles."""
    ring = HALL_SHAPE[:-1]
    rows = {2: (24.6, ((9.9, 13.9), (18.6, 22.3)), 3)}
    for i, (p, q) in enumerate(zip(ring, ring[1:] + ring[:1])):
        if i < 2 or i == len(ring) - 1:
            continue
        W = Wall(M, S, p, q)
        top, wins, n = rows.get(i, (20.6, ((3.4, 5.6), (9.6, 12.2), (15, 17.2)), int(W.L / 5.2)))
        far = min(p[0], q[0]) > 44
        if far:
            top, wins = 15.4, ((2.4, 4.4), (6.8, 9.2), (11.2, 13.2))
        W.plate(shapely.box(0, -9, W.L, top), 0, 0, BLANK)
        if i == 2:  # round the corner of the front the same windows go on
            W.plate(shapely.box(0, -9, 1.2, 9.2), .1, 0, PINK)
            _corbels(W, 18.0, step=1.05, tall=1.3, proud=.22)
            W.box(0, W.L, 18.0, 18.3, 0, .28, BLANK)
            _corbels(W, top - .8, step=1.15, tall=1.0, proud=.35)
            W.box(0, W.L, top - .8, top - .01, 0, .42, BLANK)
            _teeth(W, top, z=.42, tall=1.45)
        else:
            _eaves(W, top, .7, fine, proud=.6, x1=W.L - (9.5 if i == len(ring) - 2 else 0))
        for x in ((np.arange(n) + .5) * W.L / n if n else ()):
            for y0, y1 in wins:
                g = _head(x, 1.5, y0, y1 - .75, .5, 5) if i == 2 else shapely.box(x - .55, y0, x + .55, y1)
                W.plate(g.buffer(.2, join_style="mitre").difference(g), .1, 0, TRIM if i != 2 else DARK)
                W.flat(g, .02, GLASS)
        W.box(0, W.L, -9, .4, 0, .2, PINK)
    for p, q in zip(YARD, YARD[1:] + YARD[:1]):
        W = Wall(M, S, q, p)
        if W.n @ (np.array(S.w(20.7, -22.2)) - S.w(*p)) < 0:
            W = Wall(M, S, p, q)
        W.plate(shapely.box(0, S.low, W.L, 20.6), 0, 0, BLANK)
        n = round(W.L / 4.2)
        for x in (np.arange(n) + .5) * W.L / n:
            with wearing(M, BLANK=(K.PLASTER, "#2b211d", 0)):
                W.flat(_head(x, 2.8, 0, 3.8, .5, 6), .02, BLANK)
            for y in (9, 14.5):
                _lay(W, x - .6, x + .6, y, y + 2.3, .02, GLASS)
    near = shapely.Polygon([(-1.2, 10.9), (-7, 25), (25.8, 36.4), (31.4, 19), (34.8, -9.1), (34.8, -13.4), (45, -14), (45.6, -34.8), (.6, -33), (.9, -10.6)]).difference(shapely.Polygon(YARD))
    wing = shapely.Polygon([(-1.4, 11), (-7, 25), (9.5, 30.6), (14.4, 14.6)])
    left = shapely.Polygon([(1.2, -24.8), (1.2, -10.6), (9.8, -10.0), (8.6, -24.9)])
    for g, y in ((near.difference(wing).difference(left), 20.6), (wing, 24.4), (left, 24.4)):
        for t in (t for q in shapely.get_parts(g) if q.geom_type == "Polygon" for t in triangles(shapely.geometry.polygon.orient(q, 1.0))):
            _slope(M, S, [((a, b), y) for a, b in t], PITCHED)
        if y > 21:
            for h in shapely.get_parts(g):
                r = list(shapely.geometry.polygon.orient(h, -1.0).exterior.coords)
                for p, q in zip(r, r[1:]):
                    W = Wall(M, S, p, q)
                    c = S.w(*h.centroid.coords[0])
                    if W.n @ (np.array(c) - W.a) > 0:
                        W = Wall(M, S, q, p)
                    if W.n @ S.e > -.3:
                        W.plate(shapely.box(0, 18, W.L, y), -.05, -.05, BLANK)
    a, b = ((45.3, -24.5), 18.9), ((78, -17.8), 18.9)  # the wing's own roof
    r = [((45, -13.6), 15.4), ((82.6, -7), 15.4), ((88.3, -6.5), 15.4), ((89.2, -22.7), 15.4), ((84.6, -29.2), 15.4), ((45.7, -35.4), 15.4)]
    for f in ((r[0], r[1], b, a), (r[1], r[2], b), (r[2], r[3], b), (r[3], r[4], b), (r[4], r[5], a, b)):
        _slope(M, S, f, PITCHED)
    # where the higher part ends against it
    W = Wall(M, S, (45.2, -13.4), (45.2, -34.6))
    W.plate(shapely.box(0, 15.0, W.L, 20.6), 0, 0, BLANK)


def _mangia(M, S, fine) -> None:
    """The tower: brick without a break for sixty metres, then a head of white stone that swells out on long brackets, and on it a smaller one with the bell over all."""
    u, v, r = 4.25, -28.55, 3.65
    ring = lambda r: [(u - r, v - r), (u - r, v + r), (u + r, v + r), (u + r, v - r)]
    crown, y1, y2 = 62.6, 70.6, 74.4  # where the stone begins; the floor of the lower battlements; and their top
    stone = (K.STONE, "#d9d1c1", .5)
    for i, (p, q) in enumerate(zip(ring(r), ring(r)[1:] + ring(r)[:1])):
        W = Wall(M, S, p, q)
        m = W.L / 2
        slit = _head(m, .75, 58.6, 60.8, .6, 5)
        W.plate(shapely.box(0, S.low, W.L, crown).difference(slit), 0, -.8, BLANK)
        with wearing(M, BLANK=(K.PLASTER, "#241815", 0)):
            W.flat(slit, -.78, BLANK)
            if fine:
                for y in np.arange(26, 58, 1.75):
                    for x in (.9, 2.7, W.L - 2.7, W.L - .9):
                        _lay(W, x - .08, x + .08, y, y + .2, .015, BLANK)
                for y in (34, 42, 50):
                    _lay(W, m - .14, m + .14, y, y + 1.3, .02, BLANK)
        if i == 0:
            _clock(W, m, 26.6, 2.35)
        for y in (18.0, 21.4):
            if i in (0, 1, 3):
                _corbels(W, y, step=1.05, tall=1.2, proud=.2)
                W.box(-.2, W.L + .2, y, y + .3, 0, .28, BLANK)
        W.box(-.1, W.L + .1, 52.6, 52.8, 0, .1, DARK)
        # long brackets, seven to a side, that lean out and carry arches
        with wearing(M, BLANK=stone, ACCENT=(K.PLASTER, "#4c4137", 0)):
            W.plate(shapely.box(0, crown, W.L, y1), .02, 0, BLANK)
            reach, n = 1.15, 5
            A = Wall(M, S, *[tuple(np.array(t) + (np.array(t) - (u, v)) * reach / r) for t in (p, q)])
            s, spring, foot = A.L / n, 68.3, crown + .3
            for j in range(n + 1):
                x = min(max(s * j, .3), A.L - .3)
                k = m + (x - A.L / 2) * r / (r + reach)
                for e in (-1, 1):
                    side = [W.P(k + e * .3, crown, 0), W.P(k + e * .3, crown + .6, .12), W.P(k + e * .3, spring, reach), W.P(k + e * .3, spring + .4, reach), W.P(k + e * .3, spring + .4, 0)]
                    quad(M, side, (W.d[0] * e, 0, W.d[1] * e), BLANK)
                quad(M, [W.P(k - .3, crown + .6, .12), W.P(k + .3, crown + .6, .12), W.P(k + .3, spring, reach), W.P(k - .3, spring, reach)], (W.n[0], -.3, W.n[1]), BLANK)
                quad(M, [W.P(k - .3, crown, .0), W.P(k + .3, crown, .0), W.P(k + .3, crown + .6, .12), W.P(k - .3, crown + .6, .12)], (W.n[0], -.3, W.n[1]), BLANK)
            # between them the wall leans out as well, a little behind
            quad(M, [W.P(0, crown, .02), W.P(W.L, crown, .02), W.P(W.L + reach * .55, spring, reach * .55), W.P(-reach * .55, spring, reach * .55)], (W.n[0], -.2, W.n[1]), BLANK)
            quad(M, [W.P(-reach * .55, spring, reach * .55), W.P(W.L + reach * .55, spring, reach * .55), W.P(W.L + reach * .5, y1, reach * .5), W.P(-reach * .5, y1, reach * .5)], W.face, DARK)
            arches = shapely.union_all([_head(s * (j + .5), s * .66, spring - .1, spring + .35, .62, 6) for j in range(n)])
            A.plate(shapely.box(0, spring, A.L, y2 - 1.6).difference(arches), 0, -.55, BLANK)
            if fine:
                A.plate(shapely.union_all([rib(_head(s * (j + .5), s * .66, spring - .1, spring + .35, .62, 6), .12) for j in range(n)]).intersection(shapely.box(0, spring + .1, A.L, 99)), .08, 0, TRIM)
            A.box(-.15, A.L + .15, y1 - .25, y1, 0, .2, TRIM)
            _corbels(A, y1 + .6, step=.7, tall=.55, proud=.14, kind=TRIM)
            A.box(-.2, A.L + .2, y1 + .6, y1 + .8, 0, .28, TRIM)
            if fine:
                for x in (A.L * .3, A.L * .7):  # shields: black below, white above
                    A.plate(shapely.Polygon([(x - .4, y1 + 1.9), (x - .4, y1 + 1.4), (x, y1 + .95), (x + .4, y1 + 1.4), (x + .4, y1 + 1.9)]), .1, 0, TRIM)
            _teeth(A, y2 - 1.6, tall=1.6, wide=1.5, thick=.5, kind=TRIM)
    R = ring(r + 1.1)
    with wearing(M, BLANK=stone):
        _lid(M, S, R, y2 - 1.6, LEVEL)
        # the bell chamber: tall open arches, corbels, battlements
        q0, top = 2.75, 85.6
        for i, (p, q) in enumerate(zip(ring(q0), ring(q0)[1:] + ring(q0)[:1])):
            W = Wall(M, S, p, q)
            m = W.L / 2
            g = _head(m, 1.75, 75.0, 79.9, .5, 8)
            W.plate(shapely.box(0, y2 - 1.8, W.L, top).difference(g), 0, -1.0, BLANK)
            W.plate(rib(g, .28).intersection(shapely.box(0, 79.6, W.L, 99)), .14, 0, TRIM)
            with wearing(M, BLANK=(K.PLASTER, "#2a2725", 0)):
                W.flat(g, -2.4, BLANK)
            W.box(m - 1.0, m + 1.0, 74.8, 75.0, -1, .15, TRIM)
            for x in (.35, W.L - .35):
                W.box(x - .35, x + .35, y2 - 1.8, 82.4, 0, .14, BLANK)
            W.box(-.15, W.L + .15, 79.1, 79.3, .0, .16, TRIM)
            _corbels(W, 84.2, step=.92, tall=1.3, proud=.4, kind=BLANK)
            A = Wall(M, S, *[tuple(np.array(t) + (np.array(t) - (u, v)) * .4 / q0) for t in (p, q)])
            A.plate(shapely.box(0, 84.2, A.L, top), 0, -.3, BLANK)
            A.box(-.12, A.L + .12, 84.2, 84.45, 0, .14, TRIM)
            _teeth(A, top, tall=1.7, wide=1.0, thick=.45, kind=TRIM)
        _lid(M, S, ring(q0 + .3), top + .1, LEVEL)
        c = S.w(u, v)
        if fine:  # the bell in the chamber
            with wearing(M, TRIM=(K.METAL, "#4d4f45", 0)):
                o.lathe(M, c, [(.95, S.y + 76.6), (.72, S.y + 77.1), (.55, S.y + 78.0), (.2, S.y + 78.4), (0, S.y + 78.5)], 14, TRIM, crease=1)
    # the great bell on the roof under hoops of iron
    c, y = S.w(u, v), S.y + top
    with wearing(M, TRIM=(K.METAL, "#5a6257", 0)):
        o.lathe(M, c, [(1.05, y + 1.7), (.98, y + 1.85), (.72, y + 2.6), (.6, y + 3.4), (.3, y + 3.8), (0, y + 3.85)], 16, TRIM, crease=1)
    for k in (0, 1):
        d = np.array((math.cos(k * math.pi / 2 + .78), math.sin(k * math.pi / 2 + .78)))
        a = np.linspace(0, math.pi, 11)
        o.wire(M, c, tuple(d), 0, 0, [(-2.0, y)] + [(-2.0 * math.cos(t), y + 2.6 + 2.3 * math.sin(t)) for t in a] + [(2.0, y)], .09, IRON, 5)
    M.box(c, S.e, (.04, .04), y + 4.8, y + 7.4, IRON)
    M.box(c, S.e, (.12, .12), y + 3.7, y + 5.0, IRON)


def _piazza_chapel(M, S, fine) -> None:
    """The open chapel at the tower's foot: three arches of marble on piers with saints in them, a cornice of 1468, a low roof of lead."""
    u0, u1, v0, v1, top = -6.4, .45, -33.0, -23.5, 10.7
    walls = (((u0, v0), (u0, v1)), ((u0, v1), (u1, v1)), ((u1, v0), (u0, v0)))
    for i, (p, q) in enumerate(walls):
        W = Wall(M, S, p, q)
        w = W.L - 3.4
        g = _head(W.L / 2, w, .3, 9.7 - w / 2, .5, 12)
        W.plate(shapely.box(0, -2.5, W.L, top).difference(g), 0, -1.2, TRIM)
        W.plate(rib(g, .38).intersection(shapely.box(0, 9.7 - w / 2, W.L, 99)), .14, 0, TRIM)
        W.plate(rib(g, .2).intersection(shapely.box(0, 9.7 - w / 2, W.L, 99)), .2, 0, TRIM)
        W.box(0, W.L, top, top + .5, 0, .18, TRIM)
        W.box(-.3, W.L + .3, top + .5, top + .8, 0, .3, TRIM)
        W.box(-.6, W.L + .6, top + .8, top + 1.15, 0, .62, TRIM, top=.05)
        if fine:
            for x in np.arange(.2, W.L, .5):
                W.box(x - .1, x + .1, top + .55, top + .8, .3, .5, TRIM)
            for x in np.arange(.5, W.L - .3, .8):  # garlands in the frieze
                W.plate(foils(x, top + .25, .17, 4, 0, 1), .24, .18, TRIM)
        for s, x in ((-1, .85), (1, W.L - .85)):
            if i and (s > 0) == (i == 1):
                continue
            W.box(x - .85, x + .85, S.low, .9, 0, .35, TRIM, top=.08)
            for y in (3.4, 6.2, 8.6):
                W.box(x - .8, x + .8, y, y + .25, 0, .28, TRIM)
            for y in (1.3, 3.95):
                g = _head(x, .95, y, y + 1.4, .6, 5)
                with wearing(M, BLANK=(K.PLASTER, "#8c8272", 0)):
                    W.flat(g, .03, BLANK)
                W.plate(rib(g, .12), .15, 0, TRIM)
                if fine:
                    gablet(W, x, .62, y + 1.5, .75, 0, .25, 0, bloom=False)
                    saint(M, W.P(x, 0, .2)[::2], S.y + y + .05, 1.5, W.n, int(x + y) + i, "f")
            if fine:
                for e in (-.62, .62):
                    _shaft(M, W.P(x + e, 0, .14)[::2], S.y + .9, S.y + 8.6, .1)
        if i == 0:  # a low screen and a gate of iron
            for a, b in ((1.7, 3.6), (W.L - 3.6, W.L - 1.7)):
                W.box(a, b, S.low, 1.5, -.7, -.3, TRIM)
            if fine:
                for x in np.arange(3.7, W.L - 3.65, .18):
                    W.box(x - .02, x + .02, .3, 2.4, -.5, -.46, IRON)
                W.box(3.6, W.L - 3.6, 2.35, 2.45, -.52, -.44, IRON)
        else:
            W.box(1.7, W.L - 1.7, S.low, 1.5, -.7, -.3, TRIM)
    # inside: a vault, the wall with its painting and altar
    B = Wall(M, S, (u1, v0 + .1), (u1, v1 - .1))
    B.plate(shapely.box(0, S.low, B.L, top), .02, 0, TRIM)
    with wearing(M, BLANK=(K.PLASTER, "#a58a63", 0)):
        B.flat(_head(B.L / 2, 5.4, 2.6, 5.4, .5, 10), .05, BLANK)
    _mosaic(B, _head(B.L / 2, 4.6, 3.0, 5.4, .5, 10), .08, 77, 1.5, 2, gold="#9fa79f", heart=True)
    B.box(B.L / 2 - 1.6, B.L / 2 + 1.6, S.low, 1.5, 0, 1.0, TRIM)
    M.level([S.w(*q) for q in ((u0 + .2, v0 + .2), (u0 + .2, v1 - .2), (u1, v1 - .2), (u1, v0 + .2))], S.y + 10.2, TRIM, up=False)
    _lid(M, S, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)], .35, TRIM)
    ring = [(u0 - .55, v0 - .55), (u0 - .55, v1 + .55), (u1, v1 + .55), (u1, v0 - .55)]
    a, b = (u0 + 3.4, (v0 + v1) / 2 - .4), (u0 + 3.4, (v0 + v1) / 2 + .4)
    h, t = top + 1.12, top + 2.5
    for pts in (((ring[0], h), (ring[1], h), (b, t), (a, t)), ((ring[1], h), (ring[2], h), ((u1, b[1]), t), (b, t)), ((ring[3], h), (ring[0], h), (a, t), ((u1, a[1]), t)), ((a, t), (b, t), ((u1, b[1]), t), ((u1, a[1]), t))):
        with wearing(M, LEVEL=(K.PLASTER, "#8b8f8c", 0)):
            _slope(M, S, pts, LEVEL)


def _hall(M, S, fine) -> None:
    _hall_front(M, S, fine)
    _hall_body(M, S, fine)
    _mangia(M, S, fine)
    _piazza_chapel(M, S, fine)


def raise_(M, S, fine: bool) -> None:
    {"S": _siena, "O": _orvieto, "P": _hall}[S.style["name"][0]](M, S, fine)
