"""New York's two towers of 1930 and 1931. The Empire State Building: limestone piers between stripes of window that run up unbroken through its setbacks, and a mast of steel
and glass on top. The Chrysler Building: white brick with bands and corners of grey, eagles at its shoulders, and a crown of seven arches of steel set back one behind the
other on all four sides. Plans are the map's, evened out; heights are the published ones, shared out by storeys. Windows of the shafts are drawn by the page (kit.py, Front)."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import Wall as Plain
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, WHOLE, quad, wearing

EMPIRE, CHRYSLER = "Empire State Building", "Chrysler Building"
ROWS = [
    dict(name=EMPIRE, at=(40.748442, -73.985659), front=(40.748159, -73.984987), way=299.0, level="front"),
    dict(name=CHRYSLER, at=(40.751618, -73.975361), front=(40.751736, -73.975670), way=119.0, level="front"),
]
TAU = 2 * math.pi
box = shapely.box

LIME, LIMETRIM, BRIGHT, NICKEL = "#beb6a6", "#c6beaf", "#aeb3b5", "#c6cbce"
WHITE, GREY, MARBLE, BLACK = "#d3cec3", "#5f5e5c", "#dedad0", "#1b1d1f"
STEEL = (K.STEEL, NICKEL, 1.2)


def wear(which: str) -> dict:
    here = {EMPIRE: {BLANK: (K.STONE, LIME, .9), TRIM: (K.STONE, LIMETRIM, WHOLE), SHEET: (K.STEEL, BRIGHT, 1.5)},
            CHRYSLER: {BLANK: (K.PLASTER, WHITE, 0), TRIM: (K.STONE, MARBLE, WHOLE), SHEET: STEEL}}[which]
    return here | {GLASS: (K.PANE, "#28323a", 1.5), LEVEL: (K.CONCRETE, "#7d7a73", 0), IRON: (K.METAL, "#25282b", 0), TIMBER: (K.METAL, "#5b5147", 0), PITCHED: (K.METAL, "#3c3f42", 0), GILT: (K.GOLD, "#c9a24a", 0)}


# ------------------------------------------------------------------------------------------------ walls

def _cuts(a, b, most=15.0):
    """Lengths of a long piece: soot.py looks over its ledges point by point, and is quick only with short ones."""
    q = np.linspace(a, b, max(1, math.ceil(abs(b - a) / most)) + 1)
    return list(zip(q[:-1].tolist(), q[1:].tolist()))


class Wall(Plain):
    def box(self, x0, x1, *a, **k):
        for p, q in _cuts(x0, x1):
            super().box(p, q, *a, **k)

    def sheet(self, x0, x1, y0, y1, z=0.0, kind=BLANK):
        """A plain upright rectangle."""
        if x1 - x0 > .01 and y1 - y0 > .01:
            quad(self.M, [self.P(x0, y0, z), self.P(x1, y0, z), self.P(x1, y1, z), self.P(x0, y1, z)], self.face, kind)

    def windows(self, x0, n, y0, y1, z, front, pier="#9b9fa1"):
        """`n` bays of a Front from x0 on, its first pier's middle on x0."""
        M, x1 = self.M, x0 + n * front.bay
        with wearing(M, PITCHED=(front, pier, 0)):
            M.face([self.P(x0, y0, z), self.P(x1, y0, z), self.P(x1, y1, z), self.P(x0, y1, z)], self.face, PITCHED, [(0., 0.), (n * front.bay, 0.), (n * front.bay, 1.), (0., 1.)])

    def cheek(self, x, y0, y1, z0, z1, s, kind=BLANK):
        """The side of a pier at x, that looks along the wall to s."""
        quad(self.M, [self.P(x, y0, z0), self.P(x, y0, z1), self.P(x, y1, z1), self.P(x, y1, z0)], (self.d[0] * s, 0, self.d[1] * s), kind)

    def under(self, x0, x1, y, z0, z1, kind=BLANK, up=-1):
        quad(self.M, [self.P(x0, y, z0), self.P(x1, y, z0), self.P(x1, y, z1), self.P(x0, y, z1)], (0, up, 0), kind)


def _loop(g) -> list:
    """Its corners, so that whoever follows them has the building behind each wall, left to right."""
    return [(float(a), float(b)) for a, b in shapely.geometry.polygon.orient(g, -1.0).exterior.coords[:-1]]


def _edges(g):
    p = _loop(g)
    return [(a, b) for a, b in zip(p, p[1:] + p[:1]) if math.dist(a, b) > .05]


def _path(S, p, most=14.0) -> list:
    """Points of a line in the world, with more of them where it is long."""
    out = [S.w(*p[0])]
    for a, b in zip(p, p[1:]):
        out += [S.w(*(np.array(a) + (np.array(b) - a) * t)) for _, t in _cuts(0, 1, most / max(math.dist(a, b), 1e-6))]
    return out


def _free(g, next_) -> list:
    """The stretches of its rim that nothing goes on over, as lines."""
    lines = []
    over = next_.buffer(.05, join_style="mitre") if next_ is not None else None
    for a, b in _edges(g):
        l = shapely.LineString([a, b])
        for q in shapely.get_parts(l.difference(over) if over is not None else l):
            c = [tuple(map(float, v)) for v in q.coords]
            if q.length < .1:
                continue
            if math.dist(c[0], a) > math.dist(c[-1], a):
                c = c[::-1]
            if lines and math.dist(lines[-1][-1], c[0]) < .08:
                lines[-1].append(c[-1])
            else:
                lines.append([c[0], c[-1]])
    if len(lines) > 1 and math.dist(lines[-1][-1], lines[0][0]) < .08:
        lines[0] = lines.pop() + lines[0][1:]
    return lines


def _coping(M, S, g, next_, y, high=.55, proud=.12, thick=.55, low=1.0, kind=TRIM) -> None:
    """The slab along the top of a setback's wall, and the inner side of its parapet."""
    Y = S.y + y
    for l in _free(g, next_):
        shut = math.dist(l[0], l[-1]) < .08
        p = _path(S, l)
        o.moulding(M, p[:-1] if shut else p, [(0, Y - high), (proud, Y - high + .04), (proud, Y), (-thick, Y), (-thick, Y - low)], shut, kind)


def _roof(M, S, g, y) -> None:
    M.level([S.w(*q) for q in _loop(g.buffer(-.5, join_style="mitre"))], S.y + y, LEVEL)  # (short of the walls, or it would look out of the windows' recess)


def _block(M, S, g, y0, y1, kind=SHEET, lid=True) -> None:
    """A plain block over an outline of its own axes."""
    for a, b in _edges(g):
        Wall(M, S, a, b).sheet(0, math.dist(a, b), y0, y1, 0, kind)
    if lid:
        M.level([S.w(*q) for q in _loop(g)], S.y + y1, kind)


# ------------------------------------------------------------------------------------------------ from the pavement up to the first setback

def _street(W, rows, bay, many, width, pier, shop, top, fine, skip=(), stone=BLANK, frame="#4d2a24", proud=.38, attic=None, deep=.42) -> None:
    """The storeys people walk by: a shop front of black granite and glass under a dark metal band, and over it broad piers with `many` windows between each two.
    `rows`: (sill, head) of each row of windows; those over `attic` stand over the piers' heads. `skip`: lengths of the wall that something else fills."""
    M, L = W.M, W.L
    taken = shapely.union_all([box(a, -9, b, 99) for a, b in skip]) if skip else None
    whole = box(0, shop, L, top)
    whole = whole if taken is None else whole.difference(taken)
    n = max(1, round((L - pier) / bay))
    step = (L - pier) / n
    free = lambda a, b: all(b <= p + .05 or a >= q - .05 for p, q in skip)
    each = (step - pier) / many
    holes = [(x, y0, y1) for i in range(n) for k in range(many) for y0, y1 in rows for x in [pier + step * i + each * (k + .5)] if free(x - width / 2 - .3, x + width / 2 + .3)]
    if not fine:
        for g in shapely.get_parts(whole):
            W.sheet(g.bounds[0], g.bounds[2], shop, top, 0, stone)
        for x, y0, y1 in holes:
            W.sheet(x - width / 2, x + width / 2, y0, y1, .05, GLASS)
    else:
        for i in range(n):  # bay by bay, or the cutting takes for ever
            a, b = step * i + (0 if not i else pier / 2), step * (i + 1) + (pier if i == n - 1 else pier / 2)
            g = whole.intersection(box(a, shop, b, top)).difference(shapely.union_all([box(x - width / 2, y0, x + width / 2, y1) for x, y0, y1 in holes if a < x < b] or [shapely.Point(-9, -9)]))
            for t in shapely.get_parts(g):
                for q in o_triangles(t):
                    quad(M, [W.P(x, y, 0) for x, y in q], W.face, stone)
        for x, y0, y1 in holes:
            a, b, m = x - width / 2, x + width / 2, (y0 + y1) / 2
            W.cheek(a, y0, y1, -deep, 0, 1, stone); W.cheek(b, y0, y1, -deep, 0, -1, stone)
            W.under(a, b, y1, -deep, 0, stone); W.under(a, b, y0, -deep, 0, stone, 1)
            W.sheet(a, b, y0, y1, -deep + .01, GLASS)
            with wearing(M, TIMBER=(K.METAL, frame, 0)):
                for p, q, r, s in ((a, a + .07, y0, y1), (b - .07, b, y0, y1), (a + .07, b - .07, y1 - .07, y1), (a + .07, b - .07, y0, y0 + .09), (a + .07, b - .07, m - .05, m + .05)):
                    W.sheet(p, q, r, s, -deep + .07, TIMBER)
    head = attic or top - .8
    for i in range(n + 1):  # the piers, in two steps, and a sloping head
        x = step * i
        if free(x - .05, x + pier + .05):
            for grow, z0, z1, drop in ((0, 0, proud * .55, 0), (-pier * .22, proud * .55, proud, .5)):
                W.box(x - grow + (.012 if not i else 0), x + pier + grow - (.012 if i == n else 0), shop, head - drop, z0, z1, stone, top=.28)
    for a, b in ([(0, L)] if not skip else [(p, q) for p, q in zip([0] + [s[1] for s in skip], [s[0] for s in skip] + [L]) if q - p > .2]):
        with wearing(M, TRIM=(K.STONE, BLACK, WHOLE)):
            W.box(a, b, -1.5, .55, -.4, .10, TRIM)
        W.sheet(a, b, .55, shop - .9, -.35, GLASS)
        W.box(a, b, shop - .95, shop, -.36, .30, IRON)
        with wearing(M, TRIM=(K.STEEL, BRIGHT, 0)):
            W.box(a, b, shop - .1, shop + .06, .3, .42, TRIM)
            if fine:
                k = max(1, round((b - a) / (step / 2)))
                for i in range(k + 1):
                    x = a + .1 + (b - a - .2) * i / k
                    W.box(x - .09, x + .09, .55, shop - .95, -.34, .12 if i % 2 == 0 else -.2, TRIM)
                W.box(a, b, 3.0, 3.1, -.34, -.24, TRIM)


def o_triangles(g):
    from ..buildings import triangles
    return triangles(shapely.geometry.polygon.orient(g, 1.0)) if g.geom_type == "Polygon" and g.area > 1e-3 else []


# ------------------------------------------------------------------------------------------------ the Empire State Building

MID = 65.0, -2.5  # the middle of its tower
FLOOR = 22.5, 3.72  # where the sixth floor begins, and how high each is
level = lambda n: FLOOR[0] + (n - 6) * FLOOR[1]
SASH = K.Front(bay=1.75, pier=.20, storey=FLOOR[1], band=1.62, foot=FLOOR[0], deep=.22, sunk=.55, bars=1, glass="#56666f", bands="#45474a")
STRIP = 3.5  # a stripe: two windows and the steel between them
# Every setback: up to which floor, and a quarter of its plan, metres from the middle along the axis and across it
STEPS = [
    (21, [(46.9, 0), (46.9, 20.6), (35.5, 20.6), (35.5, 25.3), (14.1, 25.3), (14.1, 20.6), (0, 20.6)]),
    (25, [(33.9, 0), (33.9, 8.2), (35.5, 8.2), (35.5, 25.3), (14.1, 25.3), (14.1, 20.6), (0, 20.6)]),
    (30, [(33.9, 0), (33.9, 14.2), (27.9, 14.2), (27.9, 20.6), (9.05, 20.6), (0, 20.6)]),
    (72, [(27.9, 0), (27.9, 20.6), (9.05, 20.6), (9.05, 14.4), (0, 14.4)]),
    (81, [(25.85, 0), (25.85, 18.6), (11, 18.6), (11, 14.4), (0, 14.4)]),
    (85, [(22.6, 0), (22.6, 12.7), (20.9, 14.4), (0, 14.4)]),
    (86, [(21.6, 0), (21.6, 11.6), (19.8, 13.4), (0, 13.4)]),
]
GRID = {("b", 20.6): [0, 5.6, 11.9, 17.6, 23.3, 38.4, 44.0], ("b", 14.4): [0, 5.6, 11.2, 16.8], ("a", 33.9): [0, 5.6, 11.2], ("a", 22.6): [0, 4.9, 9.8]}  # stripes that run on from one setback into the next


def _quarter(q) -> shapely.Polygon:
    """The whole plan from a quarter of it."""
    q = [p for p in q if p[0] and p[1]] or q
    p = [*q, *((-a, b) for a, b in q[::-1]), *((-a, -b) for a, b in q), *((a, -b) for a, b in q[::-1])]
    return shapely.Polygon([(MID[0] + a, MID[1] + b) for a, b in p])


def _stripes(W, p, q) -> list:
    """Where along a wall the middles of its stripes are."""
    p, q = np.array(p) - MID, np.array(q) - MID
    ways = {"b": (1, 0), "a": (0, 1)}
    for (side, off), at in GRID.items():
        i = ways[side][0]  # the axis it lies off
        j = 1 - i
        if abs(abs(p[i]) - off) < .02 and abs(p[i] - q[i]) < .02:
            lo, hi = sorted((p[j], q[j]))
            xs = [s * c for c in at for s in ((-1, 1) if c else (1,)) if lo + .4 < s * c - STRIP / 2 and s * c + STRIP / 2 < hi - .4]
            return sorted(abs(x - p[j]) for x in xs)
    n = max(1, round((W.L - 1.4) / 5.6)) if W.L > 4.3 else 0
    pitch = min(5.6, (W.L - 1.4) / max(n, 1))
    return [W.L / 2 + (i - (n - 1) / 2) * pitch for i in range(n)]


def _shaft(W, xs, y0, y1, ends, fine, crown=False) -> None:
    """Piers of limestone and stripes of window between them, set back; steel runs up both sides of each stripe and between its windows. `ends`: it stops here, under a lintel."""
    M, deep, half = W.M, .40, STRIP / 2
    head = y1 - 2.1 if ends else y1
    lim = [0, *(x + s * half for x in xs for s in (-1, 1)), W.L]
    for a, b in zip(lim[::2], lim[1::2]):
        W.sheet(a, b, y0, y1)
    for x in xs:
        a, b = x - half, x + half
        W.windows(a, 2, y0, head, -deep, SASH, "#8f9496")
        W.cheek(a, y0, head, -deep, 0, 1); W.cheek(b, y0, head, -deep, 0, -1)
        if ends:
            W.sheet(a, b, head, y1)
            W.under(a, b, head, -deep, 0)
        if fine:
            for c, w, z in ((a + .10, .10, -.10), (x, .09, -.18), (b - .10, .10, -.10)):  # (no top: the lintel is over them)
                W.sheet(c - w, c + w, y0, head, z, SHEET)
                W.cheek(c - w, y0, head, -deep, z, -1, SHEET); W.cheek(c + w, y0, head, -deep, z, 1, SHEET)
        if ends and fine:  # a fan of steel at the head of each stripe
            tall = 3.4 if crown and abs(x - W.L / 2) < 6 else 1.0
            for w, h, z in ((1.05, .62, .05), (.55, 1.0, .12)) if tall > 2 else ((1.3, 1.0, .05),):
                g = shapely.Polygon([(x - w, head - .9), (x + w, head - .9), (x + w, head + tall * h * .6), (x + w * .45, head + tall * h), (x - w * .45, head + tall * h), (x - w, head + tall * h * .6)])
                W.plate(g, z, -.2, SHEET)


def _empire(M, S, fine) -> None:
    _empire_base(M, S, fine)
    plans = [_quarter(q) for _, q in STEPS]
    y0 = FLOOR[0] - .8
    for i, ((to, _), g) in enumerate(zip(STEPS, plans)):
        y1, over = 320.0 if to == 86 else level(to), plans[i + 1] if i + 1 < len(plans) else None
        for a, b in _edges(g):
            W = Wall(M, S, a, b)
            m = shapely.Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            ends = over is None or not over.buffer(.05).contains(m)
            if to == 86:  # small windows under the terrace, and flat piers that end in it
                W.sheet(0, W.L, y0, y1)
                k = round(W.L / 5.2) if W.L > 6 else 0
                for j in range(k if fine else 0):
                    x = W.L * (j + .5) / k
                    W.sheet(x - .55, x + .55, y0 + .9, y0 + 2.6, .03, GLASS)
                    for s in (-1, 1):
                        W.box(x + s * 1.9 - .45, x + s * 1.9 + .45, y0, y1 - .1, 0, .22, BLANK)
                continue
            _shaft(W, _stripes(W, a, b), y0, y1, ends, fine, to == 85)
        _coping(M, S, g, over, y1 + .9 if over is None else y1, low=1.6)
        _roof(M, S, g, y1 - .9)
        y0 = y1
    for a, b in _edges(plans[-1]):  # the terrace's parapet
        Wall(M, S, a, b).sheet(0, math.dist(a, b), 320.0, 320.9)
    _mast(M, S, fine)


def _empire_base(M, S, fine) -> None:
    """Five storeys that fill the whole block: shops, three rows of windows between giant piers, and an attic."""
    g = box(0, -29.7, 129.6, 29.7)
    rows = [(5.95, 9.0), (10.3, 12.9), (14.0, 16.4), (18.3, 20.5)]
    how = dict(rows=rows, bay=6.3, many=2, width=1.6, pier=1.75, shop=5.1, top=21.6, fine=fine, attic=17.1)
    for a, b in _edges(g):
        W = Wall(M, S, a, b)
        L = W.L
        if L < 100 and a[0] < 1:  # Fifth Avenue
            c = L / 2
            _street(W, skip=[(c - 8.2, c + 8.2)], **how)
            _portal(W, c, fine)
            runs = [(0, c - 8.2), (c + 8.2, L)]
        else:
            _street(W, **how)
            runs = [(0, L)]
            if L > 100:  # the side streets: two bays with doors under a canopy
                n = round((L - 1.75) / 6.3)
                step = (L - 1.75) / n
                for i in (6, n - 7):
                    x0, x1 = step * i + 1.75, step * (i + 1)
                    W.box(x0 - .5, x1 + .5, 4.15, 4.75, .1, 3.4, SHEET)
                    if fine:
                        W.box(x0 - .55, x1 + .55, 4.3, 4.5, 3.4, 3.46, IRON)
                        W.sheet(x0, x1, .56, 4.1, -.30, IRON)
                        for k in range(4):
                            x = x0 + (x1 - x0) * (k + .5) / 4
                            W.sheet(x - .42, x + .42, .6, 2.7, -.26, GLASS)
        for p, q in runs:
            W.box(p, q, 17.15, 17.6, 0, .30, TRIM, top=.1)
    _coping(M, S, g, None, 22.5, high=.95, proud=.30, thick=.7, low=1.5)
    _roof(M, S, g, 21.5)


def _portal(W, c, fine) -> None:
    """The great door on Fifth Avenue: a window three storeys high between two giant piers, doors of glass under it in a frame of black granite, and an attic higher than its neighbours."""
    M, top, open_ = W.M, 24.4, 4.7
    for s in (-1, 1):
        p, q = sorted((c + s * open_, c + s * 8.2))
        W.box(p, q, -1.5, top - 2.2, 0, 1.0, BLANK)
        W.box(p, q, top - 2.2, top, -.8, .55, BLANK)
        quad(M, [W.P(c + s * open_, -1.5, -1.9), W.P(c + s * open_, -1.5, 0), W.P(c + s * open_, 17.0, 0), W.P(c + s * open_, 17.0, -1.9)], (-W.d[0] * s, 0, -W.d[1] * s), BLANK)
        if fine:  # three flutes up each pier, and on its head a bird with folded wings
            for k in (-1, 0, 1):
                x = (p + q) / 2 + k * .95
                W.box(x - .30, x + .30, 4.9, top - 5.0, 1.0, 1.16, BLANK, top=.2)
            x = (p + q) / 2
            for w, y0, y1, z in ((1.25, 0, 2.6, 1.0), (.85, .3, 3.1, 1.25), (.42, .9, 3.6, 1.55), (.26, 3.0, 3.95, 1.75)):
                g = shapely.Polygon([(x - w * .55, top - 5.4 + y0), (x + w * .55, top - 5.4 + y0), (x + w, top - 5.4 + y1 * .72), (x + w * .6, top - 5.4 + y1), (x - w * .6, top - 5.4 + y1), (x - w, top - 5.4 + y1 * .72)])
                W.plate(g, z + .1, .5, TRIM)
        with wearing(M, TRIM=(K.STONE, BLACK, WHOLE)):
            a, b = sorted((c + s * (open_ - .55), c + s * open_))
            W.box(a, b, -1.5, 5.2, -1.7, .35, TRIM)
            a, b = sorted((c + s * open_, c + s * 8.25))
            W.box(a, b, -1.5, 1.1, .9, 1.12, TRIM)
    # the attic over the opening
    W.sheet(c - open_, c + open_, 17.0, top, .25)
    W.under(c - open_, c + open_, 17.0, -1.9, .25)
    for x in (c - 1.35, c + 1.35):
        W.sheet(x - .8, x + .8, 18.2, 20.4, .28, GLASS)
        if fine:
            for a, b, y0, y1 in ((x - .8, x + .8, 19.24, 19.34), (x - .95, x - .8, 18.1, 20.5), (x + .8, x + .95, 18.1, 20.5)):
                W.box(a, b, y0, y1, .25, .36, SHEET)
    if fine:
        W.box(c - 3.7, c + 3.7, 21.0, 22.5, .25, .33, TRIM)
    W.box(c - 8.3, c + 8.3, top, top + .5, -.8, .72, TRIM)
    W.sheet(c - 8.2, c + 8.2, 21.4, top, -.8)
    quad(M, [W.P(c + x, y, -.8) for x, y in ((-8.2, 21.4), (8.2, 21.4), (8.2, top + .5), (-8.2, top + .5))], tuple(-v for v in W.face), BLANK)
    W.under(c - 8.2, c + 8.2, top, -.8, .25, BLANK, 1)
    # the great window: three lights, their bars, the doors
    W.sheet(c - open_, c + open_, 4.6, 17.0, -1.85, GLASS)
    W.sheet(c - open_, c + open_, 0, 4.6, -1.80, IRON)
    W.under(c - open_, c + open_, .03, -1.9, .3, TRIM, 1)
    for k in range(4):
        x = c - open_ + .55 + (2 * open_ - 1.1) * k / 3
        W.box(x - .2, x + .2, 4.4, 17.0, -1.85, -1.35, SHEET)
    if fine:
        for k in range(3):
            x = c + (k - 1) * (2 * open_ - 1.1) / 3
            for d in (-.75, 0, .75):
                W.box(x + d - .05, x + d + .05, 4.6, 17.0, -1.84, -1.66, SHEET)
            for y in np.arange(6.6, 16.6, 2.05):
                W.box(x - 1.25, x + 1.25, y, y + .10, -1.84, -1.68, SHEET)
            for y in (8.65, 12.75):
                W.box(x - 1.25, x + 1.25, y - .9, y, -1.84, -1.62, IRON)
        for k in range(5):  # doors
            x = c + (k - 2) * 1.66
            W.sheet(x - .68, x + .68, .12, 2.75, -1.76, GLASS)
            W.sheet(x - .68, x + .68, 2.95, 4.1, -1.76, GLASS)
            for d in (-.74, .74):
                W.box(x + d - .06, x + d + .06, .05, 4.2, -1.8, -1.62, SHEET)
            W.box(x - .7, x + .7, 2.75, 2.93, -1.8, -1.6, SHEET)
    W.box(c - open_ + .55, c + open_ - .55, 4.15, 4.75, -1.85, -.9, SHEET)


def _fin(M, S, c, way, thick, line, kind=SHEET, r0=0.0) -> None:
    """A plate on edge that stands out from the middle c along `way`: `line` is its outer edge, (how far out, height) from the bottom up."""
    w = np.array(way, float) / math.hypot(*way)
    s = np.array([-w[1], w[0]]) * thick / 2
    P = lambda r, y, k: (float(c[0] + w[0] * r + s[0] * k), S.y + y, float(c[1] + w[1] * r + s[1] * k))
    for (a, y0), (b, y1) in zip(line, line[1:]):
        n = np.array([y1 - y0, a - b])
        quad(M, [P(a, y0, -1), P(a, y0, 1), P(b, y1, 1), P(b, y1, -1)], (w[0] * n[0], n[1] + 1e-6, w[1] * n[0]), kind)
        for k in (-1, 1):
            if y1 - y0 > .01:
                quad(M, [P(r0, y0, k), P(a, y0, k), P(b, y1, k), P(r0, y1, k)], (s[0] * k, 0, s[1] * k), kind)


def _mast(M, S, fine) -> None:
    """What stands on the terrace of the 86th floor: a glazed hall, four steps of metal, the mast with glass on its four sides and winged corners, two galleries, the dome and the aerial."""
    a0, b0 = MID
    rect = lambda a, b, cut=0.0: box(a0 - a, b0 - b, a0 + a, b0 + b) if not cut else box(a0 - a, b0 - b, a0 + a, b0 + b).buffer(-cut).buffer(cut, quad_segs=1)
    c, n = S.w(a0, b0), 32 if fine else 14
    if fine:  # the fence round the terrace, that bends inward
        for l in _free(_quarter(STEPS[-1][1]).buffer(-.35, join_style="mitre"), None):
            for p, q in zip(_path(S, l, 2.4), _path(S, l, 2.4)[1:]):
                for h in (.9, 1.7, 2.5):
                    M.bar((p[0], S.y + 320.0 + h, p[1]), (q[0], S.y + 320.0 + h, q[1]), .05, .05, K.ROD, IRON)
                M.bar((p[0], S.y + 320.8, p[1]), (p[0], S.y + 322.9, p[1]), .07, .07, K.ROD, IRON)
    hall = rect(18.3, 9.7, 1.5)
    _block(M, S, hall, 319.0, 323.4, SHEET)
    for a, b in _edges(hall) if fine else ():
        W = Wall(M, S, a, b)
        k = max(1, round(W.L / 1.9))
        for i in range(k):
            W.sheet(W.L * (i + .08) / k, W.L * (i + .92) / k, 319.6, 322.6, .04, GLASS)
    for half, y0, y1 in (((18.9, 10.3), 323.4, 324.2), ((16.4, 9.6), 324.2, 326.1), ((14.0, 9.0), 326.1, 328.0), ((11.6, 8.4), 328.0, 329.9), ((9.4, 7.9), 329.9, 332.0)):
        g = rect(*half, 1.2)
        _block(M, S, g, y0, y1, SHEET)
        if fine:
            if y0 == 323.4:
                M.level([S.w(*q) for q in _loop(g)], S.y + y0, SHEET, up=False)
            for l in _free(g, None):
                o.moulding(M, _path(S, l)[:-1], [(0, S.y + y1 - .55), (.22, S.y + y1 - .45), (.22, S.y + y1 - .12), (0, S.y + y1)], True, SHEET)
    # the shaft: a round core of glass, lit after dark, with bars; on the diagonals the wings
    o.lathe(M, c, [(4.7, S.y + 331), (4.7, S.y + 369.5)], n, GLASS)
    for k in range(4):
        way = S.e * [1, 0, -1, 0][k] + np.array([-S.e[1], S.e[0]]) * [0, 1, 0, -1][k]
        side = np.array([-way[1], way[0]])
        for d in (-1.9, -1.15, -.4, .4, 1.15, 1.9) if fine else (-1.9, 1.9):  # upright bars before the glass
            _fin(M, S, tuple(np.array(c) + side * d), way, .14 if abs(d) < 1.5 else .3, [(5.05, 331.5), (5.05, 368.6)], SHEET, 3.5)
        for y in np.arange(335, 368, 3.3) if fine else ():
            _fin(M, S, c, way, 3.7, [(4.92, float(y)), (4.92, float(y) + .16)], IRON, 4.2)
    _wings(M, S, c, fine)
    Y = S.y
    o.lathe(M, c, [(4.8, Y + 367.6), (5.9, Y + 368.4), (6.0, Y + 368.9), (6.0, Y + 369.5), (5.3, Y + 369.6)], n, SHEET, crease=.5)
    o.lathe(M, c, [(5.2, Y + 369.5), (5.2, Y + 372.6)], n, GLASS)
    for i in range(16 if fine else 0):
        t = i * TAU / 16
        M.box((c[0] + 5.2 * math.cos(t), c[1] + 5.2 * math.sin(t)), (math.cos(t), math.sin(t)), (.10, .12), Y + 369.5, Y + 372.6, SHEET)
    o.lathe(M, c, [(5.3, Y + 372.5), (5.9, Y + 372.8), (5.9, Y + 373.5), (4.6, Y + 373.7), (4.5, Y + 375.6), (4.3, Y + 377.2), (3.9, Y + 378.3), (4.9, Y + 378.6), (4.9, Y + 379.1), (3.0, Y + 379.3), (2.8, Y + 380.2), (2.1, Y + 381.1), (1.4, Y + 381.5)], n, SHEET, crease=.5)
    if fine:  # the rail of the upper gallery, and dishes and boxes on the ledges
        o.lathe(M, c, [(5.85, Y + 370.4), (5.95, Y + 370.4), (5.95, Y + 370.5), (5.85, Y + 370.5)], n, IRON)
    _aerial(M, S, c, fine)


def _wings(M, S, c, fine) -> None:
    """What stands at the mast's four corners: folds of metal that step out from the glass towards the diagonal, and spread as they come down."""
    Y = [331.5, 333.5, 336, 339.5, 344, 350, 357, 363, 367, 368.4]
    H = [8.6, 8.1, 7.55, 7.05, 6.65, 6.35, 6.15, 6.0, 5.75, 5.2]
    Y, H = (Y, H) if fine else (Y[::3], H[::3])
    for k in range(4):
        way = S.e * [1, 0, -1, 0][k] + np.array([-S.e[1], S.e[0]]) * [0, 1, 0, -1][k]
        side = np.array([-way[1], way[0]])
        rings = []
        for y, h in zip(Y, H):
            f = (h - 2.0) / 4.0
            half = [(h - 1.0 * f, 2.0), (h - 1.0 * f, 2.0 + .55 * f), (h - .62 * f, 2.0 + .62 * f), (h - .62 * f, 2.0 + 1.1 * f), (h - .28 * f, 2.0 + 1.18 * f), (h - .28 * f, 2.0 + 1.6 * f), (h, 2.0 + 1.68 * f), (h - .08 * f, 2.0 + 2.15 * f), (h - .75 * f, 2.0 + 2.2 * f), (h - .62 * f, 2.0 + 2.75 * f)]
            half = half if fine else [half[0], half[6], half[7]]
            pts = [(2.0, 2.0), *half, *((b, a) for a, b in half[::-1])]
            rings.append([(float(c[0] + way[0] * a + side[0] * b), S.y + y, float(c[1] + way[1] * a + side[1] * b)) for a, b in pts])
        for lo, hi in zip(rings, rings[1:]):
            for i in range(len(lo)):
                p, q, r, t = lo[i], lo[(i + 1) % len(lo)], hi[(i + 1) % len(lo)], hi[i]
                n = np.array([q[2] - p[2], 0, p[0] - q[0]])
                quad(M, [p, q, r, t], n if _turn(lo) > 0 else -n, SHEET)
        M.level([(p[0], p[2]) for p in rings[-1]], S.y + Y[-1], SHEET)


def _turn(ring) -> float:
    return sum(a[0] * b[2] - b[0] * a[2] for a, b in zip(ring, ring[1:] + ring[:1]))


def _aerial(M, S, c, fine) -> None:
    """The television mast: a tower of lattice, narrower halfway, a disc, a tube and a needle."""
    Y = S.y
    if not fine:
        return o.lathe(M, c, [(1.3, Y + 381), (1.2, Y + 400), (.9, Y + 401), (.8, Y + 418), (.4, Y + 419), (.3, Y + 433), (.03, Y + 443.2)], 6, IRON)
    way = S.e
    side = np.array([-way[1], way[0]])
    at = lambda r, i, y: (float(c[0] + (way[0] * (1, 1, -1, -1)[i % 4] + side[0] * (-1, 1, 1, -1)[i % 4]) * r), Y + y, float(c[1] + (way[1] * (1, 1, -1, -1)[i % 4] + side[1] * (-1, 1, 1, -1)[i % 4]) * r))
    o.lathe(M, c, [(.55, Y + 381), (.5, Y + 418)], 8, IRON)
    for r, y0, y1, n in ((1.15, 381.2, 400.0, 8), (.85, 400.0, 417.4, 9)):
        for i in range(4):
            M.box(at(r, i, 0)[::2], way, (.13, .13), Y + y0, Y + y1, IRON)
            for k in range(n):
                a, b = y0 + (y1 - y0) * k / n, y0 + (y1 - y0) * (k + 1) / n
                _rod(M, at(r, i, a), at(r, i + 1, b), .07)
                _rod(M, at(r, i, b), at(r, i + 1, b), .07)
    for y, r in ((400.0, 1.5), (417.5, 1.75)):
        o.lathe(M, c, [(.4, Y + y), (r, Y + y + .1), (r, Y + y + .35), (.4, Y + y + .5)], 16, IRON)
    for i, (y0, y1) in enumerate(((384, 389), (391, 397), (403, 408))):
        for s in (-1, 1):
            p = np.array(c) + (way if i % 2 else side) * s * 1.7
            M.box(tuple(p), way, (.16, .22), Y + y0, Y + y1, SHEET)
            _rod(M, (p[0], Y + (y0 + y1) / 2, p[1]), (c[0], Y + (y0 + y1) / 2, c[1]), .06)
    o.lathe(M, c, [(.42, Y + 418), (.40, Y + 426), (.30, Y + 426.2), (.28, Y + 433), (.16, Y + 433.3), (.03, Y + 443.2)], 10, IRON)


def _rod(M, p, q, r, kind=IRON) -> None:
    """A thin square bar between two points: three sides are enough."""
    p, q = np.array(p, float), np.array(q, float)
    d = (q - p) / max(np.linalg.norm(q - p), 1e-6)
    a = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))
    a /= np.linalg.norm(a)
    b = np.cross(d, a)
    k = [a * math.cos(t) * r + b * math.sin(t) * r for t in (0, TAU / 3, 2 * TAU / 3)]
    for u, v in zip(k, k[1:] + k[:1]):
        quad(M, [p + u, q + u, q + v, p + v], u + v, kind)


# ------------------------------------------------------------------------------------------------ the Chrysler Building

HUB = 32.2, -.6  # the middle of its shaft
RISE = 3.25
storey = lambda n: 17.0 + (n - 5) * RISE  # where a floor lies
SITE = shapely.Polygon([(0, -31.4), (63.9, -31.4), (63.9, -22.7), (57.0, 1.4), (55.7, 5.8), (51.9, 31.5), (0, 31.5)])
SHOULDER = box(17.9, -18.1, 46.5, 16.9)
CORE = box(17.9, -12.8, 46.5, 12.7)
ARM_V, ARM_U = (-10.5, 9.3), (22.4, 42.0)  # how far the arms of the cross reach on the shaft's sides: those that look along the axis, and across it
TIERS = [  # up to which floor, its plan, how its walls are laid
    (16, shapely.union_all([shapely.Polygon([(0, -31.4), (63.9, -31.4), (63.9, -22.7), (61.1, -12.8), (0, -12.8)]), shapely.Polygon([(0, 12.7), (54.7, 12.7), (51.9, 31.5), (0, 31.5)]), CORE]), "grid"),
    (18, shapely.union_all([box(5.8, -25.5, 58, -12.8), box(5.8, 12.7, 53.6, 25.3), CORE]), "piers"),
    (24, shapely.union_all([box(8.5, -22.9, 55.3, -12.8), box(8.5, 12.7, 53.6, 22.6), CORE]), "piers"),
    (28, shapely.union_all([box(15.4, -21.4, 49.0, -12.8), box(15.4, 12.7, 49.0, 20.8), CORE]), "zigzag"),
    (31, box(17.9, -19.9, 46.5, 18.9), "cars"),
    (58, SHOULDER, "shaft"),
    (61, shapely.Polygon([(17.9, -10.5), (19.4, -10.5), (22.4, -13.2), (22.4, -18.1), (42.0, -18.1), (42.0, -13.2), (45.0, -10.5), (46.5, -10.5), (46.5, 9.3), (45.0, 9.3), (42.0, 12.0), (42.0, 16.9), (22.4, 16.9), (22.4, 12.0), (19.4, 9.3), (17.9, 9.3)]), "arms"),
]
LOW = .55  # of a storey is wall over its window
LONE = K.Front(bay=2.6, pier=1.2, storey=RISE, band=1.55, foot=17.0 - LOW, deep=.25, sunk=0, bars=1, glass="#4d5a62")
RIBBED = K.Front(bay=2.5, pier=1.15, storey=RISE, band=1.45, foot=17.0 - LOW, deep=.30, sunk=.75, bars=1, glass="#4d5a62", bands="#54524e")
PAIR = K.Front(bay=1.75, pier=.34, storey=RISE, band=1.45, foot=17.0 - LOW, deep=.22, sunk=.5, bars=1, glass="#4d5a62", bands="#4b4a48")
WRAP = K.Front(bay=2.2, pier=.75, storey=RISE, band=1.5, foot=17.0 - LOW, deep=.16, sunk=0, bars=1, glass="#4d5a62")


def _split(g) -> list:
    """Its walls, those of the shaft cut where the arms of the cross begin."""
    out = []
    for a, b in _edges(g):
        i = 0 if abs(a[0] - b[0]) < .01 else 1  # the axis it lies off
        j = 1 - i
        cut = [t for t in (ARM_V if i == 0 else ARM_U) if min(a[j], b[j]) + .5 < t < max(a[j], b[j]) - .5] if g is SHOULDER else []
        cut = sorted(cut, reverse=b[j] < a[j])
        p = [a, *(((a[0], t) if i == 0 else (t, a[1])) for t in cut), b]
        out += list(zip(p, p[1:]))
    return out


def _columns(W, y0, y1, heads, fine) -> None:
    """The middle of each side of the shaft: three tall stripes of paired windows with dark panels between, set back in white brick. `heads`: how high each stripe ends, if in this part."""
    M, deep, half = W.M, .45, 1.75
    xs = [W.L / 2 + d for d in (-5.75, 0, 5.75)]
    lim = [0, *(x + s * half for x in xs for s in (-1, 1)), W.L]
    for a, b in zip(lim[::2], lim[1::2]):
        W.sheet(a, b, y0, y1)
        if fine and b - a > 2.5:  # the brick stands out a little beside each stripe, as if folded
            for p, q in (((a, a + .35), (b - .35, b)) if 0 < a and b < W.L else ((b - .35, b),) if a == 0 else ((a, a + .35),)):
                W.sheet(p, q, y0, y1, .12); W.cheek(p, y0, y1, 0, .12, -1); W.cheek(q, y0, y1, 0, .12, 1)
    for x, h in zip(xs, heads or (y1,) * 3):
        a, b = x - half, x + half
        W.windows(a, 2, y0, h, -deep, PAIR, "#a9a69f")
        W.cheek(a, y0, h, -deep, 0, 1); W.cheek(b, y0, h, -deep, 0, -1)
        if h < y1:
            W.sheet(a, b, h, y1)
            W.under(a, b, h, -deep, 0)
            if fine:  # teeth over its head
                for i in range(7):
                    W.box(a + (b - a) * (i + .2) / 7, a + (b - a) * (i + .75) / 7, h + .1, h + 1.2, 0, .14, IRON)
        if fine:
            W.sheet(x - .16, x + .16, y0, h, -.12)
            W.cheek(x - .16, y0, h, -deep, -.12, -1); W.cheek(x + .16, y0, h, -deep, -.12, 1)


def _banded(W, y0, y1, fine) -> None:
    """The corners of the shaft: windows with dark brick between, and round the corner of every floor a band of white brick."""
    M = W.M
    n = max(0, int(W.L / 2.2))
    x0 = (W.L - n * 2.2) / 2
    if n:
        W.windows(x0, n, y0, y1, 0, WRAP, GREY)
    with wearing(M, TIMBER=(K.PLASTER, GREY, 0)):
        for a, b in ((0, x0), (W.L - x0, W.L)):
            W.sheet(a, b, y0, y1, 0, TIMBER)
    k = round((y1 - y0) / RISE)
    for i in range(k + 1):
        y = y0 + RISE * i - LOW
        a, b = max(y, y0), min(y + 1.42, y1)
        W.sheet(0, W.L, a, b, .07)
        W.under(0, W.L, a, 0, .07); W.under(0, W.L, b, 0, .07, up=1)


def _pier_wall(W, front, y0, y1, fine, stone=WHITE, proud=.28) -> None:
    """A wall of windows, a whole number of them, between narrow piers that stand out."""
    n = max(0, int((W.L - .5) / front.bay))
    x0 = (W.L - n * front.bay) / 2
    W.sheet(0, x0, y0, y1); W.sheet(W.L - x0, W.L, y0, y1)
    if n:
        W.windows(x0, n, y0, y1, 0, front, stone)
    for i in range(n + 1 if fine and proud else 0):
        x, w = x0 + i * front.bay, front.pier * .32
        if w < x < W.L - w:
            W.box(x - w, x + w, y0, y1 - .5, 0, proud, BLANK, top=.3)


def _chrysler(M, S, fine) -> None:
    _chrysler_base(M, S, fine)
    y0, before = 17.0, SITE
    for i, (to, g, how) in enumerate(TIERS):
        y1, over = storey(to), TIERS[i + 1][1] if i + 1 < len(TIERS) else None
        heads = [y1 - 2.4, y1 - 2.0, y1 - 2.4] if how == "arms" else None
        for a, b in _split(g):
            W = Wall(M, S, a, b)
            if how == "grid":
                _pier_wall(W, LONE, y0, y1, fine, proud=0)
                for k in range(1, 11, 1 if fine else 20):
                    W.box(0, W.L, y0 + k * RISE - LOW, y0 + k * RISE - LOW + .28, 0, .05, TRIM)
            elif how == "piers":
                _pier_wall(W, RIBBED, y0, y1, fine)
            elif how in ("zigzag", "cars"):
                bare = RISE - LOW if how == "cars" else 0  # what its frieze takes
                _pier_wall(W, LONE, y0, y1 - bare, fine, proud=0)
                W.sheet(0, W.L, y1 - bare, y1)
                (_zigzag if how == "zigzag" else _cars)(W, y0, y1, fine)
            elif how == "shaft" and W.L > 15 or how == "arms" and W.L > 15:
                _columns(W, y0, y1, heads, fine)
            elif how == "shaft":
                _banded(W, y0, y1, fine)
            else:  # the slanting walls behind the corners, and the short returns
                W.sheet(0, W.L, y0, y1)
                if fine and 3.5 < W.L < 4.5:
                    W.sheet(W.L / 2 - 1.5, W.L / 2 + 1.5, y0 + 2.2, y0 + 3.9, .03, GLASS)
                    W.sheet(W.L / 2 - .08, W.L / 2 + .08, y0 + 2.2, y0 + 3.9, .06)
                    W.sheet(W.L / 2 - 1.5, W.L / 2 + 1.5, y0 + 5.0, y0 + 6.2, .03, IRON)
        _coping(M, S, g, over, y1 + .02, high=.45, proud=.16, kind=SHEET if how in ("zigzag", "cars", "shaft", "arms") else TRIM)
        _roof(M, S, g, y1 - .9)
        y0 = y1
    if fine:
        _ornaments(M, S)
    _crown(M, S, fine)


def _zigzag(W, y0, y1, fine) -> None:
    """Grey brick in zigzags over the windows of the top floors of a setback."""
    if not fine or W.L < 4:
        return
    with wearing(W.M, TIMBER=(K.PLASTER, "#77756f", 0)):
        n = max(0, int((W.L - .5) / LONE.bay))
        x0 = (W.L - n * LONE.bay) / 2
        for up in (0, .55):
            for i in range(n + 1):  # an arrow on every pier
                x, y = x0 + i * LONE.bay, y1 - 2.2 + up
                g = shapely.Polygon([(x - .56, y - .9), (x, y + .5), (x + .56, y - .9), (x + .56, y - .55), (x, y + .85), (x - .56, y - .55)]).intersection(box(0, 0, W.L, 400))
                W.flat(g, .03, TIMBER)
        for y in (y0 + .35, y0 + RISE + .1):
            W.box(0, W.L, y, y + .5, 0, .04, TIMBER)


def _cars(W, y0, y1, fine) -> None:
    """The frieze at the 31st floor: a grey band with a row of motor cars laid in the brick, each on two wheels whose caps are real steel."""
    if not fine:
        return
    M = W.M
    with wearing(M, TIMBER=(K.PLASTER, "#77756f", 0)):
        y = y1 - 2.75
        W.sheet(0, W.L, y, y + 1.9, .05, TIMBER)
        W.under(0, W.L, y, 0, .05, TIMBER); W.under(0, W.L, y + 1.9, 0, .05, TIMBER, 1)
        n = max(1, round(W.L / 5.0))
        for i in range(n):
            x, w = W.L * (i + .5) / n, W.L / n
            W.box(x - w * .40, x + w * .40, y + .72, y + .98, .05, .10, BLANK)
            W.flat(shapely.Polygon([(x - w * .22, y + .98), (x + w * .20, y + .98), (x + w * .10, y + 1.55), (x - w * .16, y + 1.55)]), .09, BLANK)
            for s in (-1, 1):
                _disc(W, x + s * w * .27, y + .72, .62, .06, .16, IRON)
                _disc(W, x + s * w * .27, y + .72, .34, .16, .34, SHEET)


def _disc(W, x, y, r, z0, z1, kind, n=14) -> None:
    """A round boss on a wall."""
    P = lambda t, k, z: W.P(x + r * k * math.cos(t), y + r * k * math.sin(t), z)
    A = np.arange(n + 1) * TAU / n
    for s, t in zip(A, A[1:]):
        m = (s + t) / 2
        out = np.array([W.d[0] * math.cos(m), math.sin(m), W.d[1] * math.cos(m)])
        quad(W.M, [P(s, 1, z0), P(t, 1, z0), P(t, .8, z1), P(s, .8, z1)], out + np.array(W.face) * .3, kind)
        quad(W.M, [P(s, .8, z1), P(t, .8, z1), W.P(x, y, z1 + (z1 - z0) * .25)], W.face, kind)


def _loft(M, rings, kind) -> None:
    """A smooth skin over rings of as many points each, closed round."""
    P = np.array([[*r, r[0]] for r in rings], float)
    du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1)
    dv[:, 0] = dv[:, -1] = (P[:, 1] - P[:, -2]) / 2
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    c = P[:, :-1].mean(1)[:, None]
    if float(((P - c) * N).sum()) < 0:
        N = -N
    a, b, d = P[0, 0], P[1, 0], P[1, 1]
    if float(np.cross(b - a, d - a) @ N[0, 0]) < 0:
        P, N = P[:, ::-1], N[:, ::-1]
    o.sheet(M, P, N, kind, np.stack([np.repeat(np.arange(P.shape[1])[None] * .3, len(P), 0), np.repeat(np.arange(len(P))[:, None] * .6, P.shape[1], 1)], 2))


def _eagle(M, S, u, v, way, y, size=1.0) -> None:
    """The head of an eagle, twice a man's height long, looking out from a corner: neck, brow, hooked beak, and its feathers laid back along the two walls."""
    c, w = np.array(S.w(u, v)), S.e * way[0] + np.array([-S.e[1], S.e[0]]) * way[1]
    w = w / np.hypot(*w)
    s, rings = np.array([-w[1], w[0]]), []
    for t, h, a, b in ((-2.4, -.35, 1.25, .75), (-1.0, -.25, 1.15, .85), (.5, 0, .85, .80), (1.7, .25, .62, .66), (2.5, .50, .60, .62), (3.1, .62, .55, .52), (3.6, .52, .34, .36), (4.0, .32, .18, .26), (4.25, .02, .06, .10)):
        q = np.arange(10) * TAU / 10
        rings.append([(*(c + (w * t + s * a * math.cos(k)) * size)[:1], S.y + y + (h + b * math.sin(k)) * size, (c + (w * t + s * a * math.cos(k)) * size)[1]) for k in q])
    _loft(M, rings, SHEET)
    for k in (-1, 1):  # wings
        back = (-w * .72 + s * k * .72)
        for i, (l, up) in enumerate(((3.6, .75), (3.0, .35), (2.4, -.05))):
            p = c + (w * .5 + s * k * .75) * size
            q = p + back * l * size
            n = np.array([back[1], -back[0]]) * -k
            f = lambda r, h: (float(r[0]), S.y + y + h * size, float(r[1]))
            e = n * (.10 + .06 * i)
            for side in (-1, 1):
                quad(M, [f(p + e * side, up - .5), f(q + e * side, up - .25), f(q + e * side, up + .05), f(p + e * side, up)], (n[0] * side, 0, n[1] * side), SHEET)
            quad(M, [f(p - e, up), f(p + e, up), f(q + e, up + .05), f(q - e, up + .05)], (0, 1, 0), SHEET)


def _cap(M, S, u, v, way, y) -> None:
    """The cap of a car's radiator, grown to the height of two men, on a corner of the 31st floor: a flaring cup with a pair of wings."""
    c = np.array(S.w(u, v))
    w = S.e * way[0] + np.array([-S.e[1], S.e[0]]) * way[1]
    w = w / np.hypot(*w)
    s, Y = np.array([-w[1], w[0]]), S.y + y
    o.lathe(M, tuple(c), [(1.0, Y - 5.2), (1.0, Y - .2)], 10, BLANK, crease=.8)
    o.lathe(M, tuple(c), [(1.15, Y - .4), (1.15, Y), (.95, Y + .3), (1.05, Y + .9), (1.6, Y + 1.7), (2.05, Y + 2.2), (2.1, Y + 2.5), (1.75, Y + 2.55), (1.6, Y + 2.35), (.9, Y + 2.7), (.5, Y + 3.2), (0, Y + 3.35)], 24, SHEET, crease=.7)
    for k in (-1, 1):  # each wing: three rows of feathers, swept up and back
        d = -w * .55 + s * k * .85
        d = d / np.hypot(*d)
        n = np.array([-d[1], d[0]]) * k
        for i, (g, e0, e1) in enumerate((([(1.2, 1.2), (2.6, .3), (3.1, 1.6), (3.7, 4.6), (2.7, 4.3), (1.5, 2.9)], -.12, .12), ([(1.2, 1.5), (2.4, 1.3), (3.0, 2.6), (3.3, 4.5), (2.4, 4.1), (1.5, 2.8)], .12, .24), ([(1.2, 1.9), (2.1, 2.2), (2.6, 3.3), (2.8, 4.2), (2.2, 3.8), (1.5, 2.7)], .24, .36))):
            for z0, z1 in ((e0, e1),) if i else ((e0, e1), (0, e0)):
                P = lambda r, h, e: (float(c[0] + d[0] * r + n[0] * e), Y + h, float(c[1] + d[1] * r + n[1] * e))
                q = math.copysign(1, z1 - z0) if i or z1 > 0 else -1
                for a, b in zip(g[1:], g[2:]):
                    quad(M, [P(*g[0], z1), P(*a, z1), P(*b, z1)], (n[0] * q, 0, n[1] * q), SHEET)
                for a, b in zip(g, g[1:] + g[:1]):
                    quad(M, [P(*a, z0), P(*b, z0), P(*b, z1), P(*a, z1)], (d[0] * (b[1] - a[1]), a[0] - b[0], d[1] * (b[1] - a[1])), SHEET)


def _ornaments(M, S) -> None:
    ring = lambda g: [(q, (math.copysign(1, q[0] - HUB[0]), math.copysign(1, q[1] - HUB[1]))) for q in _loop(g)]
    for q, w in ring(TIERS[4][1]):
        _cap(M, S, q[0] + w[0] * .25, q[1] + w[1] * .25, w, storey(31))
    for at, to in ((3, 28), (2, 24)):  # steel pineapples at the corners below
        for q, w in ring(TIERS[at][1]):
            if abs(q[1] - HUB[1]) > 15:
                y = S.y + storey(to)
                o.lathe(M, S.w(q[0] - w[0] * .6, q[1] - w[1] * .6), [(.5, y), (.45, y + .4), (.8, y + 1.1), (.85, y + 1.7), (.6, y + 2.3), (.7, y + 2.6), (0, y + 2.9)], 10, SHEET, crease=.8, lobes=10, depth=.16)
    y = storey(61) + .1
    for i, d, (a, b) in ((0, 17.9, ARM_V), (0, 46.5, ARM_V), (1, -18.1, ARM_U), (1, 16.9, ARM_U)):
        for t, s in ((a, -1), (b, 1)):
            out = math.copysign(1, d - HUB[i])
            _eagle(M, S, *((d - out * .5, t - s * .5) if i == 0 else (t - s * .5, d - out * .5)), (out, s) if i == 0 else (s, out), y, 1.15)


# The seven arches of steel: half the breadth, how high its top is, how high its round part, how far out from the middle its face stands
ARCHES = [(10.65, 235.4, 13.4, 11.1), (9.7, 243.4, 11.6, 10.0), (8.5, 251.4, 11.2, 8.8), (6.8, 260.3, 11.4, 7.0), (4.6, 269.2, 11.2, 4.8), (2.8, 278.6, 11.4, 2.95), (1.35, 288.2, 11.5, 1.45)]
RAYS = (9, 9, 7, 7, 5, 3, 1)  # three-cornered windows in each
BRICK_ARCH = 6.9, 228.3, 6.9  # what the arms of brick end in: half the breadth, the top, how high its round part


def _arch(W, a, h, base, n=24) -> list:
    """From the left foot over the top to the right one."""
    t = np.linspace(math.pi, 0, n + 1)
    return [(-W, base), *((W * math.cos(q), a - h + h * math.sin(q)) for q in t), (W, base)]


def _vault(W, c, line, D, back, kind=SHEET, hem=.0) -> None:
    """The upper side of an arch, from its face at D back to the groin where it meets the ones to its left and right. W stands in the middle plane's place, D out of it."""
    p = np.array(line)
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    N2 = np.stack([-t[:, 1], t[:, 0]], 1)
    N2 *= np.where(N2[:, 1] < -1e-6, -1, 1)[:, None]
    N2[0], N2[-1] = (-1, 0), (1, 0)
    N2[1], N2[-2] = (-1, 0), (1, 0)
    P = np.array([[W.P(c + x, y, z) for x, y in p] for z in (D,)] + [[W.P(c + x, y, max(back, min(abs(x), D - .02))) for x, y in p]])
    N = np.array([[(W.d[0] * nx, ny, W.d[1] * nx) for nx, ny in N2]] * 2)
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    uv = np.array([[(v, 0.0) for v in s], [(v, D - max(back, min(abs(x), D - .02))) for v, (x, _) in zip(s, p)]])
    if float(np.cross(P[1, 5] - P[0, 5], P[1, 6] - P[0, 5]) @ N[0, 5]) < 0:
        P, N, uv = P[::-1], N[::-1], uv[::-1]
    o.sheet(W.M, P, N, kind, uv)


def _crown(M, S, fine) -> None:
    """Seven arches on each side, each narrower, higher and further back than the one before it, over an arm of brick that ends in an arch itself."""
    n = 28 if fine else 12
    base = storey(61) - .9
    for k in range(4):
        e = [(1, 0), (0, 1), (-1, 0), (0, -1)][k]
        s = (-e[1], e[0])
        mid = np.array([HUB[0], -.75])
        W = Wall(M, S, tuple(mid + np.array(s) * 20), tuple(mid - np.array(s) * 20))
        if W.n @ (np.array(S.w(*(mid + e))) - S.w(*mid)) < 0:
            W = Wall(M, S, tuple(mid - np.array(s) * 20), tuple(mid + np.array(s) * 20))
        c = W.L / 2
        front = 14.3 if e[0] else 15.0
        _arm(W, c, front, base, fine, n)
        inner = _arch(7.9, 229.3, 7.9, base - 2, n)
        for j, ((w, a, h, D), rays) in enumerate(zip(ARCHES, RAYS)):
            foot = a - h
            line = _arch(w, a, h, base if not j else ARCHES[j - 1][1] - ARCHES[j - 1][2] - .5, n)
            whole, hole = shapely.Polygon(line), shapely.Polygon([(x, y - .05) for x, y in inner] if j else inner)
            g = whole.difference(hole).buffer(0)
            tri, small = [], []
            for i in range(rays):
                # from its middle on the lower arch up to near this one's edge, looking away from the arches' common middle
                t = math.pi * (i + 1) / (rays + 1) if j else math.pi * (.10 + .80 * i / (rays - 1))
                far = np.array([w * math.cos(t), foot + h * math.sin(t)])
                W0, a0, h0 = (7.9, 229.3, 7.9) if not j else ARCHES[j - 1][:3]
                near = np.array([W0 * math.cos(t), a0 - h0 + h0 * math.sin(t)])
                d = far - near
                l = float(np.hypot(*d))
                if l < 1.1:
                    continue
                d /= l
                side = np.array([-d[1], d[0]])
                tall = min(l * .66, 4.6)
                half = min(tall * .34, w * math.pi / (rays + 1) * .55)
                b = near + d * min(.25, l * .05)
                T = shapely.Polygon([b - side * half, b + side * half, b + d * tall]).intersection(g.buffer(-.06))
                if T.geom_type == "Polygon" and T.area > .3:
                    tri.append(T)
            if not j:  # beside the arm of brick the steel comes down to the eagles' terrace, with a window on every floor
                for i in range(6):
                    small += [box(x, base + 1.6 + i * RISE, x + 1.4, base + 3.3 + i * RISE) for x in (-9.95, 8.55)]
            move = lambda q: shapely.affinity.translate(q, c, 0)
            cut = tri + small
            face = g.difference(shapely.union_all(cut)) if cut else g
            for q in shapely.get_parts(face):
                if q.area > .05:
                    W.flat(move(q), D, SHEET)
            for T in cut:
                W.flat(move(T), D - (.35 if fine else 0), GLASS)
                if fine:
                    r = np.array(shapely.geometry.polygon.orient(T, 1.0).exterior.coords)
                    for (x0, y0), (x1, y1) in zip(r, r[1:]):
                        quad(M, [W.P(c + x0, y0, D), W.P(c + x1, y1, D), W.P(c + x1, y1, D - .35), W.P(c + x0, y0, D - .35)], tuple(np.array([W.d[0], 0, W.d[1]]) * -(y1 - y0) + np.array([0, x1 - x0, 0])), SHEET)
                    W.flat(move(T.buffer(.16, join_style="mitre").difference(T)), D + .07, SHEET)
                    if T in tri and T.area > 2.5:  # bars across it
                        x0, y0, x1, y1 = T.bounds
                        W.flat(move(T.intersection(box(x0, y0 + (y1 - y0) * .33, x1, y0 + (y1 - y0) * .33 + .09))), D - .28, SHEET)
            if fine:
                _rays(W, c, j, (w, a, h, D), g, tri, small)
                rim = shapely.Polygon(line).difference(shapely.Polygon(_arch(w - .28, a - .28, h - .1, line[0][1] - 1, n))).difference(hole)
                W.flat(move(rim), D + .14, SHEET)
            _vault(W, c, line, D + (.14 if fine else 0), 0.0)
            inner = line
    top = S.w(HUB[0], -.75)
    Y = S.y
    o.lathe(M, top, [(.9, Y + 281), (.9, Y + 285), (.80, Y + 288.5), (.60, Y + 293), (.45, Y + 299), (.30, Y + 306), (.16, Y + 313), (.03, Y + 319)], 8 if fine else 5, SHEET, crease=.7)
    if fine:  # its four edges
        for w in (S.e, -S.e, np.array([-S.e[1], S.e[0]]), np.array([S.e[1], -S.e[0]])):
            _fin(M, S, top, w, .16, [(1.0, 285), (1.0, 289.5), (.72, 294), (.52, 300), (.34, 307), (.17, 314), (.05, 318.6)])


def _rays(W, c, j, arch, g, tri, small) -> None:
    """Ribs that spread over the steel like the rays of a sun, from the arch in front to the edge."""
    w, a, h, D = arch
    W0, a0, h0 = (7.9, 229.3, 7.9) if not j else ARCHES[j - 1][:3]
    n = (44, 40, 36, 30, 22, 14, 8)[j]
    clear = shapely.union_all([t.buffer(.2) for t in tri + small]) if tri or small else None
    lines = [((W0 * math.cos(t), a0 - h0 + h0 * math.sin(t)), (w * math.cos(t), a - h + h * math.sin(t))) for t in np.linspace(.03, math.pi - .03, n)]
    if not j:
        lines += [((s * x0, y), (s * x1, y)) for s in (-1, 1) for x0, x1 in ((7.95, 10.6),) for y in np.arange(storey(61), a - h, RISE / 2)]
    for p, q in lines:
        for l in shapely.get_parts(shapely.LineString([p, q]).intersection(g).difference(clear) if clear is not None else shapely.LineString([p, q]).intersection(g)):
            if l.geom_type != "LineString" or l.length < .35:
                continue
            p1, q1 = np.array(l.coords[0]), np.array(l.coords[-1])
            d = (q1 - p1) / np.hypot(*(q1 - p1))
            s = np.array([-d[1], d[0]]) * .055
            P = lambda r, z: W.P(c + r[0], r[1], z)
            m = tuple(np.array([W.d[0], 0, W.d[1]]) * s[0] + np.array([0, s[1], 0]))
            quad(W.M, [P(p1 - s, D), P(q1 - s, D), P(q1, D + .11), P(p1, D + .11)], tuple(np.array(W.face) - np.array(m) * 9), SHEET)
            quad(W.M, [P(p1, D + .11), P(q1, D + .11), P(q1 + s, D), P(p1 + s, D)], tuple(np.array(W.face) + np.array(m) * 9), SHEET)


def _arm(W, c, D, base, fine, n) -> None:
    """The front of brick over the eagles: a tall stripe of windows with a round head, a window to each side of it on every floor, and round its edge three steps of steel."""
    w, a, h = BRICK_ARCH
    line = _arch(w, a, h, base, n)
    y0 = storey(61)
    holes = [box(s * 4.55 - .68, y0 + 1.5 + i * RISE, s * 4.55 + .68, y0 + 3.2 + i * RISE) for s in (-1, 1) for i in range(7)] + [box(s * 1.35 - .42, a - 3.1, s * 1.35 + .42, a - 2.1) for s in (-1, 1)]
    tall = 220.4
    strip = shapely.union_all([box(-1.75, base - 1, 1.75, tall), shapely.Point(0, tall).buffer(1.75, quad_segs=6 if fine else 2)]).intersection(box(-9, base, 9, 400))
    face = shapely.Polygon(line).difference(shapely.union_all([strip, *holes]))
    move = lambda q: shapely.affinity.translate(q, c, 0)
    M = W.M
    W.flat(move(face), D, BLANK)
    for q in [strip, *holes]:
        r = np.array(shapely.geometry.polygon.orient(q, 1.0).exterior.coords)
        for (x0, ya), (x1, yb) in zip(r, r[1:]):
            quad(M, [W.P(c + x0, ya, D), W.P(c + x1, yb, D), W.P(c + x1, yb, D - .4), W.P(c + x0, ya, D - .4)], tuple(np.array([W.d[0], 0, W.d[1]]) * -(yb - ya) + np.array([0, x1 - x0, 0])), BLANK)
        if q is not strip:
            W.flat(move(q), D - .38, GLASS)
    W.windows(c - 1.75, 2, base, tall + .06, D - .4, PAIR, "#a9a69f")
    W.flat(move(strip.intersection(box(-9, tall, 9, 400))), D - .36, GLASS)
    if fine:
        W.box(c - .15, c + .15, base, tall + 1.7, D - .4, D - .12, BLANK)
        with wearing(M, TIMBER=(K.PLASTER, "#8d8a83", 0)):  # grey courses that tie the side windows together
            for s in (-1, 1):
                for i in range(6):
                    for y in (y0 + 1.75 + i * RISE, y0 + 2.75 + i * RISE):
                        p, q = sorted((s * 5.35, s * 6.88))
                        W.sheet(c + p, c + q, y, y + .22, D + .03, TIMBER)
    before = line
    for i, (grow, back) in enumerate(((.40, .75), (.72, 1.5), (1.0, 2.25))):
        now = _arch(w + grow, a + grow, h + grow, base, n)
        z = D - back + .55
        W.flat(move(shapely.Polygon(now).difference(shapely.Polygon(before).buffer(-.02))), z, SHEET)
        _vault(W, c, before, D if not i else D - (0, .75, 1.5)[i] + .55, 10.0, SHEET if i else BLANK)
        before = now
    _vault(W, c, before, D - 2.25 + .55, 10.0, SHEET)


def _chrysler_base(M, S, fine) -> None:
    """Four storeys on the whole of the plot: polished black granite at the pavement, white marble over it."""
    rows = [(6.1, 8.3), (9.6, 11.8), (13.1, 15.2)]
    with wearing(M, BLANK=(K.STONE, MARBLE, 1.1)):
        for a, b in _edges(SITE):
            W = Wall(M, S, a, b)
            how = dict(rows=rows, bay=6.1, many=3, width=1.35, pier=1.2, shop=5.2, top=16.4, fine=fine, frame="#2b2d2f", proud=.22, deep=.35)
            if W.L < 4:
                W.sheet(0, W.L, -1.5, 16.4)
            elif a[0] < 1 and b[0] < 1:
                c = W.L / 2
                _street(W, skip=[(c - 7.2, c + 7.2)], **how)
                _coffin(W, c, 7.2, 14.6, 16.4, fine)
            elif abs(a[1] - b[1]) < 1:  # the two side streets have lesser ones
                c = W.L / 2
                _street(W, skip=[(c - 5.6, c + 5.6)], **how)
                _coffin(W, c, 5.6, 13.4 if a[1] < 0 else 8.5, 16.4, fine)
            else:
                _street(W, **how)
        _coping(M, S, SITE, None, 17.02, high=.65, proud=.2)
        _roof(M, S, SITE, 16.1)


def _coffin(W, c, half, high, top, fine) -> None:
    """A door as tall as three storeys in a frame of black granite, that narrows as it rises: a dark screen of glass and steel in it, set deep, with zigzags over the doors."""
    M, k = W.M, half / 7.2
    h = high - 1.9
    hole = shapely.Polygon([(c - 4.5 * k, 0), (c + 4.5 * k, 0), (c + 3.75 * k, h * .78), (c + 2.35 * k, h), (c - 2.35 * k, h), (c - 3.75 * k, h * .78)])
    outer = shapely.Polygon([(c - 6.7 * k, -1.5), (c + 6.7 * k, -1.5), (c + 6.0 * k, high * .84), (c + 4.6 * k, high), (c - 4.6 * k, high), (c - 6.0 * k, high * .84)])
    down = shapely.union_all([hole, box(c - 4.5 * k, -2, c + 4.5 * k, 0)])
    W.plate(box(c - half, 0, c + half, top).difference(outer), 0, -.1, BLANK)
    with wearing(M, TRIM=(K.STONE, BLACK, WHOLE), LEVEL=(K.STONE, "#3a3b3c", WHOLE), IRON=(K.METAL, "#17191b", 0)):
        W.plate(outer.difference(down), .45, 0, TRIM)
        if fine:  # a second frame, smaller and further out, and a thin edge of steel
            W.plate(hole.buffer(.75, join_style="mitre").difference(down).intersection(box(0, 0, 99, 99)), .70, .4, TRIM)
            W.plate(hole.buffer(.10, join_style="mitre").difference(down).intersection(box(0, 0, 99, 99)), .78, .6, SHEET)
        r = np.array(shapely.geometry.polygon.orient(hole, 1.0).exterior.coords)
        deep = -2.6
        for (x0, y0), (x1, y1) in zip(r, r[1:]):
            if y0 or y1:
                quad(M, [W.P(x0, y0, .45), W.P(x1, y1, .45), W.P(x1, y1, deep), W.P(x0, y0, deep)], tuple(np.array([W.d[0], 0, W.d[1]]) * -(y1 - y0) + np.array([0, x1 - x0, 0])), TRIM)
        W.under(c - 4.5 * k, c + 4.5 * k, .03, deep, .5, LEVEL, 1)
        W.flat(hole, deep + .02, GLASS)
        low = 4.0 if h > 8 else 3.2
        W.box(c - 4.45 * k, c + 4.45 * k, low - .6, low, deep, deep + .9, SHEET)
        if not fine:
            return
        # the screen: uprights, and between them zigzags of steel
        at = lambda y: 4.5 * k + (3.75 - 4.5) * k * y / (h * .78) if y < h * .78 else 3.75 * k + (2.35 - 3.75) * k * (y - h * .78) / (h * .22)
        for x in np.linspace(-3.0, 3.0, 5) * k:
            y1 = h if abs(x) < 2.35 * k else h * .78 + (3.75 * k - abs(x)) / (1.4 * k) * h * .22
            W.box(c + x - .07, c + x + .07, low, y1, deep, deep + .22, SHEET)
        for y in np.arange(low + .9, h - .5, 1.05):
            w = at(float(y)) - .15
            m = max(4, round(2 * w / .75) // 2 * 2)
            z = [(c - w + 2 * w * i / m, float(y) + (.55 if i % 2 else 0)) for i in range(m + 1)]
            for (xa, ya), (xb, yb) in zip(z, z[1:]):
                W.flat(shapely.Polygon([(xa, ya), (xb, yb), (xb, yb + .13), (xa, ya + .13)]).buffer(0).intersection(hole), deep + .16, SHEET)
        for i in range(4):  # doors
            x, d = c + (i - 1.5) * 2.1 * k, .86 * k
            W.sheet(x - d, x + d, .1, low - .7, deep + .06, IRON)
            W.sheet(x - d + .14, x + d - .14, .3, 2.5, deep + .10, GLASS)
            for s in (-1, 1):
                W.box(x + s * d - .05, x + s * d + .05, .05, low - .6, deep, deep + .24, SHEET)
            W.box(x - d, x + d, 2.55, 2.7, deep, deep + .2, SHEET)


# ------------------------------------------------------------------------------------------------

def ground(which: str) -> list:
    return _loop(box(0, -29.7, 129.6, 29.7) if which == EMPIRE else SITE)


def raise_(M, S, fine: bool) -> None:
    (_empire if S.style["name"] == EMPIRE else _chrysler)(M, S, fine)
    M.F = [S.y if isinstance(s, K.Front) else f for s, f in zip(M.S, M.F)]  # (storeys are counted from the pavement)
