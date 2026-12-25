"""Hungerford Bridge in London, which carries the trains into Charing Cross, and the two Golden Jubilee Bridges that hang along its sides.

Published. The railway of 1864 (its engineers, in Grace's Guide): six spans of 154 feet and three of 100, wrought iron lattice girders 14 feet deep, two to a
span and 49 feet apart, cross girders 11 feet apart and 4 deep, cylinders of 14 feet across below low water and 10 above; widened upstream in 1887, so
that four girders stand side by side; the brick piers are those of Brunel's footbridge of 1845, 676 feet apart. The footbridges of 2002 (their engineers and
the trade press): 4.7 m wide, spans of 50 to 65 m, slabs of concrete with ribs beneath, steel pylons 25 m high that stand between train and deck and lean out over
it, each with four stays back to a collar round the railway's cylinder; a V of two on a pier of its own at the brick pier, an A on the north bank, 228 stays to a bridge.
On the map: the lines of the three bridges, and both piers of the V, which say where the brick pier is; the published spans give every other pier.
Read off photographs: the colours (gray green without, cream within), the panels, the turrets on the southern brick pier, wings and tips of the pylons, struts, the feet of
concrete and how high they stand. Invented: how the stays part along the deck to a metre or so, and the sizes of plates and pins."""
from __future__ import annotations

import math

import numpy as np
import shapely

from . import kit as K, ornament as o
from .buildings import ACCENT, BLANK, IRON, LEVEL, SHEET, TIMBER, TRIM, triangles
from .greats import WHOLE, Place, block, loft, pierced, quad, wearing

SOUTH, NORTH = (51.505857, -.119221), (51.506690, -.121873)  # the middles of the two brick piers, on the railway's own middle line
RAILS_OD = 12.0  # metres over the datum of the maps
APART = 206.0  # metres from one brick pier to the other
SPAN = APART / 4
STAIN = -1.15  # metres over the datum: from here up the walls are black by as much as the tide is high (bridges.tide), which is to its highest mark
SHORT = 34.8
TOP, LOW = 3.3, -.95  # the girders' chords, from the rails
PANEL = 3.35
SIDE = 15.4  # metres from the middle to the outer girders
DECK = -.9  # the footbridges, from the rails
FOOT = -7.6  # tops of the concrete feet in the river
GREEN, CREAM, GREY, DARK = "#46584f", "#d2cdbb", "#8b8d86", "#33383a"
WHITE, ROD, SLAB, WET = "#e3e6e5", "#c3c8c9", "#8c8981", "#98928a"
BRICK, STONE = "#84493a", "#a69679"
REACH = (4.5, 8.5, 12.0, 14.6, 16.6, 18.2, 19.6)  # metres along the deck from a pylon to its stays: close together at the third of a span
REACH_V = (6.5, 10.5, 14.0, 17.0, 19.4, 21.4, 23.2)
INNER = (2.6, 4.9, 7.4, 9.8, 12.0, 14.0, 15.8)  # of the V, the ones that cross to the other one's side


def _line(w):
    """The middle of the southern brick pier, the way north and the way downstream."""
    s, n = (np.array(w.frame.xz(*q), float).ravel() for q in (SOUTH, NORTH))
    d = (n - s) / np.hypot(*(n - s))
    return s, d, np.array([-d[1], d[0]])


def settle(w, B) -> None:
    ours = [b for b in B if b.more.get("build") in ("hungerford", "jubilee")]
    if not ours:
        return
    mid, d, n = _line(w)
    rail = next((b for b in ours if b.more["build"] == "hungerford" and b.rail and b.length > 200 and shapely.LineString(b.c).distance(shapely.Point(mid)) < 12), None)
    decks = [b for b in ours if b.more["build"] == "jubilee" and b.length > 200] if rail is not None else []
    for b in ours:
        if b is not rail and not any(b is q for q in decks):  # stairs that bear the name, or another bridge that does
            b.more.pop("build")
            b.kind = "truss" if b.rail else "beam"
    if rail is None:
        return
    level = RAILS_OD - float(w.origin_elevation)
    for b in (rail, *decks):
        b.y = np.full(len(b.s), level + (0 if b is rail else DECK))
        a, v = (b.c - mid) @ d, (b.c - mid) @ n
        i = np.argsort(a)
        at = np.arange(math.ceil(a.min()), math.floor(a.max()) + 1, 4.0)
        beds = [w.height(*(mid + at[:, None] * d + q * n).T) - level for q in (-22, 0, 22)]
        b.more |= {"mid": tuple(map(float, mid)), "way": tuple(map(float, d)), "level": level, "ends": (float(a.min()), float(a.max())),
                   "off": (tuple(np.round(a[i], 2).tolist()), tuple(np.round(v[i], 2).tolist())), "beds": (tuple(at.tolist()), *(tuple(np.round(q, 1).tolist()) for q in beds))}
        b.more.pop("seen", None)
    for b in decks:
        _stairs(B, b)
    w.note("Hungerford Bridge and the Golden Jubilee Bridges", "measured", "Grace's Guide, New Steel Construction, Building, LUSAS, The Happy Pontist",
           "published spans and sizes, piers by the map, colours and shapes from photographs; where each stay is held is a guess")


def _stairs(B, deck) -> None:
    """The short pieces that a deck runs on into: they start as high as it ends, and the stairs among them share the way down."""
    for e in (0, -1):
        p, y, seen = deck.c[e], float(deck.y[e]), [deck]
        chain = []
        while True:
            q = next(((b, k) for b in B if not any(b is s for s in seen) and not b.rail and b.road is None and b.length < 70 and not b.more.get("seen") for k in (0, -1) if np.hypot(*(b.c[k] - p)) < 2.5), None)
            if q is None:
                break
            chain.append(q)
            seen.append(q[0])
            p = q[0].c[-1 if q[1] == 0 else 0]
        if not chain:
            continue
        total = sum(b.length for b, _ in chain)
        last, k = chain[-1]
        ground = float(last.low[-1 if k == 0 else 0])
        if y - ground > .62 * total:  # too short to come down
            ground = y - .62 * total
        done = 0.0
        for b, k in chain:
            s = b.s if k == 0 else b.length - b.s
            b.y = y + (ground - y) * (done + s) / total
            done += b.length


class _At(Place):
    """a: metres north of the southern brick pier, v: downstream of the middle, h: over the rails."""

    def __init__(self, m):
        self.c, self.d = np.array(m["mid"]), np.array(m["way"])
        self.n, self.y = np.array([-self.d[1], self.d[0]]), m["level"]
        self.beds, self.off, self.ends = m["beds"], m["off"], m["ends"]

    def aside(self, a, v):
        q = super().aside(a, v)
        q.__class__ = Place
        return q

    def bed(self, a, v) -> float:
        """The ground, or the river's floor."""
        i = 1 if v < -11 else 3 if v > 11 else 2
        return float(np.interp(a, self.beds[0], self.beds[i])) - .6

    def out(self, a) -> float:
        """How far aside this deck runs."""
        return float(np.interp(a, *self.off))


def _stage(M, at):
    """(along, across, up) to a bar's two ends."""
    d = (float(at.d[0]), 0.0, float(at.d[1]))

    def bar(p, q, w, h=None, sort=K.BOX, kind=ACCENT, along=False, size=0.0):
        M.bar(at(*p), at(*q), w, h, sort, kind, d if along else None, size=size)
    return bar


# ------------------------------------------------------------------------------------------------ the railway

def _piers(ends) -> list[float]:
    """Where the girders rest, from south to north."""
    q = [-2 * SPAN, -SPAN, 0.0, SPAN, 2 * SPAN, 3 * SPAN, APART, APART + SHORT, APART + 2 * SHORT]
    a0, a1 = ends
    return [a0 + .4, *[p for p in q if a0 + 8 < p < a1 - 8], a1 - .4]


def _girder(M, at, bar, a0, a1, v, out):
    """One lattice girder: its outer face, towards `out`, is green and its inner one cream; `out` 0 has cream on both."""
    n = max(2, round((a1 - a0) / PANEL))
    A = np.linspace(a0, a1, n + 1)
    e = out or 1
    faces = ((v + e * .3, IRON if out else SHEET), (v - e * .3, SHEET))
    for z, k in faces:
        bar((a0, z, TOP - .36), (a1, z, TOP - .36), .1, .72, kind=k)
        bar((a0, z, LOW + .3), (a1, z, LOW + .3), .1, .6, kind=TRIM)
    bar((a0, v, TOP + .03), (a1, v, TOP + .03), 1.05, .07, kind=TIMBER)
    bar((a0, v, LOW), (a1, v, LOW), .95, .06, kind=TRIM)
    y0, y1 = LOW + .55, TOP - .66
    for i, a in enumerate(A):
        end = i in (0, n)
        for z, k in faces:
            bar((a, z, y0 - .5), (a, z, y1 + .6), .11, .62 if end else .24, kind=k, along=True)
            bar((a, z, TOP - .36), (a, z + (.1 if z > v else -.1), TOP - .36), .26, .26, K.ROD, SHEET)  # the pins
            bar((a, z, LOW + .3), (a, z + (.1 if z > v else -.1), LOW + .3), .3, .3, K.ROD, SHEET)
        for h in np.linspace(y0 + .35, y1 - .35, 4):
            bar((a, v - .26, h), (a, v + .26, h), .07, .07, kind=SHEET)
        if i == n:
            break
        b = A[i + 1]
        for p, q in (((a, y0), (b, y1)), ((a, y1), (b, y0))):
            for z, k in faces:
                bar((p[0], z, p[1]), (q[0], z, q[1]), .06, .3, kind=k)
            for t in (.18, .36, .64, .82):
                m = (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
                bar((m[0], v - .26, m[1]), (m[0], v + .26, m[1]), .06, .06, kind=SHEET)


def _lines(a) -> list[tuple[float, int]]:
    """Where the four girders of a span stand, and which way each one's green face looks: the tracks run between them."""
    inner = ((-.3, 0), (2.6, 0)) if a < SPAN else ((-.55, 0), (.95, 0))
    return [(-SIDE, -1), *inner, (SIDE, 1)]


def _cylinder(M, at, a, v, top, r=1.53):
    """Rings of cast iron, bolted one on the other, on a broader foot."""
    bed, wet = at.bed(a, v) - 1.5, FOOT - 1.0
    P = [(2.13, bed), (2.13, wet), (r + .08, wet + .7)]
    h = wet + .7
    while h + 1.9 < top - .6:
        P += [(r, h + .06), (r, h + 1.8), (r + .07, h + 1.82), (r + .07, h + 1.94)]
        h += 1.94
    P += [(r, h + .04), (r, top - .55), (r + .3, top - .3), (r + .3, top)]
    c = at.aside(a, v)
    o.lathe(M, c.spot, [(q, c.y + y) for q, y in P], 28, LEVEL)
    o.lathe(M, c.spot, [(2.75, c.y + bed), (2.75, c.y + FOOT - .3), (2.55, c.y + FOOT - .1), (1.5, c.y + FOOT - .1)], 28, BLANK)


def _brick_pier(M, at, a, turrets):
    """Brunel's: a long wall of brick across the river with quoins and a cornice of stone, a doorway in either end, and on the southern one a turret over each."""
    long, half = 19.6, 4.7
    c = at.aside(a, 0)
    bed = min(at.bed(a, v) for v in (-22, 0, 22)) - 1
    foot, head = -5.9, LOW - .75
    with wearing(M, BLANK=(K.STONE, "#6f6a5d", .5), TRIM=(K.STONE, "#6f6a5d", WHOLE)):
        block(M, c, -half - .55, half + .55, -long - .6, long + .6, bed, foot, BLANK)
    with wearing(M, BLANK=(K.BRICK, BRICK, 0), TRIM=(K.STONE, STONE, .42), LEVEL=(K.STONE, "#2b2a28", WHOLE)):
        for e in (-1, 1):
            face = tuple(float(q) for q in (at.n[0] * e, 0, at.n[1] * e))
            P = lambda x, y, out, e=e: c(x, e * (long + out), y)
            door = shapely.union_all([shapely.box(-.95, foot + .1, .95, foot + 2.1), shapely.Point(0, foot + 2.1).buffer(.95, quad_segs=6)])
            wall = shapely.box(-half, foot, half, head).difference(door.buffer(.42, join_style="mitre"))
            pierced(M, P, face, wall, 0, -.3, BLANK)
            pierced(M, P, face, door.buffer(.42, join_style="mitre").difference(door).intersection(shapely.box(-9, foot, 9, 9)), .1, -.9, TRIM)
            quad(M, [P(x, y, -.9) for x, y in ((-1.4, foot), (1.4, foot), (1.4, foot + 3.5), (-1.4, foot + 3.5))], face, LEVEL)
            for x in (-1, 1):  # the quoins
                for i, y in enumerate(np.arange(foot, head - .3, .46)):
                    l = 1.0 if i % 2 else .66
                    block(M, c, *sorted((x * (half + .06), x * (half - l))), *sorted((e * (long + .06), e * (long - 1.5 + l))), y, min(y + .44, head), TRIM)
        for x in (-1, 1):
            n = tuple(float(q) for q in (at.d[0] * x, 0, at.d[1] * x))
            quad(M, [c(x * half, v, y) for v, y in ((-long, foot), (long, foot), (long, head), (-long, head))], n, BLANK)
        block(M, c, -half - .15, half + .15, -long - .15, long + .15, head - .5, head - .3, TRIM)
        block(M, c, -half - .5, half + .5, -long - .5, long + .5, head, head + .4, TRIM, foot=True)
        for v in np.arange(-long, long + .1, .8):  # brackets under the cornice
            for x in (-1, 1):
                block(M, c, *sorted((x * half, x * (half + .38))), v - .16, v + .16, head - .3, head, TRIM)
        for x in np.arange(-half + .1, half, .8):
            for e in (-1, 1):
                block(M, c, x - .16, x + .16, *sorted((e * long, e * (long + .38))), head - .3, head, TRIM)
        for e in (-1, 1) if turrets else ():
            _turret(M, c, at, e)


def _turret(M, c, at, e):
    """A gate of brick and stone that leads nowhere since 1864: two storeys, the upper one a round gable."""
    v0, v1, w = 16.6, 19.3, 3.7
    y0, y1, y2 = LOW - .35, 4.9, 5.5
    lo, hi = sorted((e * v0, e * v1))
    block(M, c, -w, w, lo, hi, y0, y1, BLANK, top=False)
    block(M, c, -w - .4, w + .4, lo - .4, hi + .4, y1, y1 + .25, TRIM, foot=True)
    block(M, c, -w - .65, w + .65, lo - .65, hi + .65, y1 + .25, y2, TRIM, foot=True)
    for x in (-1, 1):
        block(M, c, *sorted((x * (w + .12), x * (w - .85))), lo - .12, hi + .12, y0, y1, TRIM)
    r = w - .25
    disc = lambda q: shapely.Point(0, y2).buffer(q, quad_segs=14).intersection(shapely.box(-9, y2, 9, 20))
    for f in (-1, 1):
        face = tuple(float(q) for q in (at.n[0] * f, 0, at.n[1] * f))
        at_v = hi if f > 0 else lo
        P = lambda x, y, out, f=f, z=at_v: c(x, z + f * out, y)
        pierced(M, P, face, disc(r).difference(disc(r - .75)), .1, -(v1 - v0) / 2, TRIM)
        pierced(M, P, face, disc(r - .75).difference(disc(r - 1.0)), -.1, -.4, TRIM)
        pierced(M, P, face, disc(r - 1.0), -.3, -.32, BLANK)
        panel = shapely.box(-w + 1.35, y0 + .9, w - 1.35, y1 - .6)
        pierced(M, P, face, panel.buffer(.22, join_style="mitre").difference(panel), .08, 0, TRIM)
    block(M, c, -.35, .35, lo - .2, hi + .2, y2 + r - .5, y2 + r + .55, TRIM)


def railway(M, b, where, rng):
    at = _At(b.more)
    M.water = at.y - RAILS_OD + STAIN
    bar = _stage(M, at)
    iron = dict(IRON=(K.PLATE, GREEN, 0), SHEET=(K.PLATE, CREAM, 0), TRIM=(K.PLATE, GREY, 0), TIMBER=(K.PLATE, "#74766a", 0), ACCENT=(K.PLATE, DARK, 0), LEVEL=(K.PLATE, "#3d403f", 0), BLANK=(K.CONCRETE, WET, 0))
    P = _piers(at.ends)
    with wearing(M, **iron):
        for a0, a1 in zip(P, P[1:]):
            for v, out in _lines((a0 + a1) / 2):
                _girder(M, at, bar, a0 + .25, a1 - .25, v, out)
            n = max(2, round((a1 - a0 - .5) / PANEL))
            for a in np.linspace(a0 + .25, a1 - .25, n + 1):
                bar((a, -SIDE - .1, -.85), (a, SIDE + .1, -.85), .34, 1.25)
                for e in (-1, 1):  # their ends show below the green
                    bar((a, e * (SIDE + .42), LOW - .75), (a, e * (SIDE + .42), LOW + .1), .3, .1, kind=TRIM)
            for v in np.linspace(-SIDE + 2, SIDE - 2, 8):
                bar((a0, v, -.5), (a1, v, -.5), .25, .45)
        quad(M, [at(a, v, -.24) for a, v in ((at.ends[0], -SIDE), (at.ends[1], -SIDE), (at.ends[1], SIDE), (at.ends[0], SIDE))], (0, -1, 0), ACCENT)
        for a in P[1:-1]:
            if min(abs(a), abs(a - APART)) < 1:
                continue
            q = [v for v, _ in _lines(a - 1)]
            q = [q[0] + .6, *(q[1:3] if q[2] - q[1] > 2.8 else [(q[1] + q[2]) / 2]), q[3] - .6]
            for v in q:
                _cylinder(M, at, a, v, LOW - .9, 1.53 if len(q) == 3 or abs(v) > 5 else 1.38)
            bar((a, q[0], LOW - .5), (a, q[-1], LOW - .5), 1.5, .85, K.BOX)
            for u, v in zip(q, q[1:]):  # and they are braced
                if v - u > 5 and at.bed(a, (u + v) / 2) < -6:
                    bar((a, u, FOOT + .8), (a, v, LOW - 1.2), .22, .22, K.ROLLED)
                    bar((a, v, FOOT + .8), (a, u, LOW - 1.2), .22, .22, K.ROLLED)
    for a, turrets in ((0.0, True), (APART, False)):
        if at.ends[0] < a < at.ends[1]:
            _brick_pier(M, at, a, turrets)
    with wearing(M, BLANK=(K.BRICK, "#6d4a3f", 0)):  # the ends rest on the viaducts of either bank
        for a, e in zip(at.ends, (1, -1)):
            f = min(at.bed(a, v) for v in (-22, 0, 22))
            if f < LOW - 1.6:
                block(M, at.aside(a, 0), *sorted((0, e * 1.2)), -SIDE - .3, SIDE + .3, f, LOW - .1, BLANK)


# ------------------------------------------------------------------------------------------------ the footbridges

def _needle(M, p, q, R, kind=ACCENT, sides=24):
    """A round shaft from p to q, as thick as `R` tells: (share of the way, radius)."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    d = (q - p) / np.linalg.norm(q - p)
    u = np.cross(d, (0.0, 1.0, 0.0) if abs(d[1]) < .9 else (1.0, 0.0, 0.0))
    u /= np.linalg.norm(u)
    v = np.cross(d, u)
    t = np.linspace(0, 2 * math.pi, sides + 1)
    N = np.cos(t)[:, None] * u + np.sin(t)[:, None] * v
    rings = np.array([p + (q - p) * f + N * r for f, r in R])
    far = np.array([[(x * R[0][1], np.linalg.norm(q - p) * f) for x in t] for f, _ in R])
    if np.cross(rings[1, 0] - rings[0, 0], rings[0, 1] - rings[0, 0]) @ N[0] < 0:  # seen from without its corners run one way round
        rings, N, far = rings[:, ::-1], N[::-1], far[:, ::-1]
    o.sheet(M, rings, np.repeat(N[None], len(R), 0), kind, far)


def _crown(M, at, a, v, h, dirs=(-1, 1)):
    """The spear on top of a pylon, and the two wings under it that gather the stays."""
    T = at(a, v, h)
    _needle(M, T - (0, .3, 0), T + np.array((0, 3.1, 0)), ((0, .30), (.25, .30), (.55, .19), (1, .02)))
    for z in (-.2, .2):  # two plates each, that sweep out in a hollow curve
        for e in dirs:
            wing = [(0, 1.0), (.32, .45), (.62, .05), (1.05, -.32), (1.72, -.66), (1.66, -.86), (1.2, -.86), (.7, -.98), (0, -1.25)]
            for z1, f in ((z - .05, -1), (z + .05, 1)):
                n = (at.n[0] * f, 0, at.n[1] * f)
                for q in triangles(shapely.Polygon(wing)):
                    quad(M, [at(a + e * x, v + z1, h + y) for x, y in q], n, ACCENT)
            for (x0, y0), (x1, y1) in zip(wing, wing[1:]):
                quad(M, [at(a + e * x, v + s, h + y) for x, y, s in ((x0, y0, z - .05), (x1, y1, z - .05), (x1, y1, z + .05), (x0, y0, z + .05))], (at.d[0] * e * (y0 - y1), x1 - x0, at.d[1] * e * (y0 - y1)), ACCENT)


def _hang(M, at, bar, a, v, h, reach, dirs=(-1, 1)):
    """The stays of one pylon: down to either edge of the deck."""
    many = len(reach)
    for e in dirs:
        for i, r in enumerate(reach):
            q = a + e * r
            if not at.ends[0] + 1 < q < at.ends[1] - 1:
                continue
            m = at.out(q)
            for s in (-1, 1):
                f = i / (many - 1)
                bar((a + e * (.55 + 1.0 * f), v + s * .2, h + .1 - .75 * f), (q, m + s * 2.55, DECK + .02), .055, .055, K.ROD, SHEET)


def _hub(M, bar, a, v, h, e):
    bar((a, v - e * .15, h), (a, v + e * .2, h), .95, .95, K.ROD)
    bar((a, v + e * .2, h), (a, v + e * .32, h), .4, .4, K.ROD)


def _foot(M, at, a, rim, top):
    """A block of concrete in the river, dark and green as far as the tide comes up (the shader knows the water)."""
    c, R = at.aside(a, 0), np.asarray(rim, float)
    bed = min(at.bed(a, v) for _, v in rim) - 1
    inner = R + (R.mean(0) - R) * (.12 / np.hypot(*(R.mean(0) - R).T))[:, None]
    loft(M, c, rim, bed, rim, top - .12, BLANK)
    loft(M, c, rim, top - .12, inner, top, BLANK, top=BLANK)


def _oval(half, v0, v1, k=6):
    """The outline of a pier with round ends."""
    lo, hi = sorted((v0, v1))
    t = np.linspace(0, math.pi, k + 1)
    return [(half * math.cos(q), hi - half + half * math.sin(q)) for q in t] + [(-half * math.cos(q), lo + half - half * math.sin(q)) for q in t]


SHAFT = ((0, .30), (.03, .34), (.35, .50), (.6, .46), (1, .30))


def _pylon(M, at, bar, a, e):
    """One of those that lean: its foot between train and deck, its head over the deck."""
    m = at.out(a)
    v = e * m  # how far out the deck runs
    foot, head, top = v - 4.75, v + .35, DECK + 20
    h0 = FOOT + .55
    _needle(M, at(a, e * foot, h0), at(a, e * head, top), SHAFT)
    o.lathe(M, at.aside(a, e * foot).spot, [(.62, at.y + FOOT - .02), (.62, at.y + FOOT + .14), (.3, at.y + FOOT + .5), (.3, at.y + h0 + .1)], 16, ACCENT)
    _crown(M, at, a, e * head, top)
    _hang(M, at, bar, a, e * head, top, REACH)
    hub = -3.1
    c = at.aside(a, e * (SIDE - .6))
    o.lathe(M, c.spot, [(1.53, c.y + hub - .3), (1.78, c.y + hub - .3), (1.78, c.y + hub + .3), (1.53, c.y + hub + .3)], 24, ACCENT)
    for s in (-1, 1):
        z = SIDE + .75
        _hub(M, bar, a + s * 1.95, e * z, hub, e)
        for k in (-.16, .16):  # back from the head
            bar((a + s * .3, e * (head - .2), top - .6), (a + s * 1.95 + k, e * z, hub + .3), .07, .07, K.ROD, SHEET)
        bar((a + s * 1.95, e * z, hub), (a, e * (foot + .1), h0 + .1), .3, .3, K.ROD)  # to the pylon's foot
        bar((a + s * 1.95, e * z, hub), (a + s * 1.3, e * (v - 1.9), DECK - .75), .26, .26, K.ROD)  # and to the deck
        bar((a + s * 1.95, e * (z + .1), hub), (a + s * 1.9, e * (z + .5), FOOT), .09, .09, K.ROD, SHEET)
        bar((a, e * (foot + .1), h0 + .1), (a + s * 1.3, e * (v - 1.9), DECK - .75), .22, .22, K.ROD)
    _foot(M, at, a, _oval(2.65, e * (SIDE + 2.0), e * (foot + 3.0)), FOOT)
    _foot(M, at, a, [(-1.2, e * SIDE), (1.2, e * SIDE), (1.2, e * (SIDE + 4)), (-1.2, e * (SIDE + 4))], FOOT - .5)


def _vee(M, at, bar, e):
    """At the brick pier two stand together on a foot of their own beyond the deck, and lean in over it."""
    v = e * at.out(0.0)
    foot, head, top, end = v + 5.0, v + .1, DECK + 20, 41.6
    for s in (-1, 1):
        a0, a1, h0 = s * 1.9, s * 5.4, FOOT + .55
        _needle(M, at(a0, e * foot, h0), at(a1, e * head, top), SHAFT)
        o.lathe(M, at.aside(a0, e * foot).spot, [(.62, at.y + FOOT - .02), (.62, at.y + FOOT + .14), (.3, at.y + FOOT + .5), (.3, at.y + h0 + .1)], 16, ACCENT)
        _crown(M, at, a1, e * head, top)
        _hang(M, at, bar, a1, e * head, top, REACH_V, (s,))
        _hang(M, at, bar, a1, e * head, top, INNER, (-s,))
        for i in range(4):
            bar((a1, e * (head + .2), top - .3 - .15 * i), (a0 * .4 + s * .55 * i, e * (end - .25 * i), FOOT), .075, .075, K.ROD, SHEET)
        bar((a0, e * foot, h0 + .1), (s * 3.4, e * (v + 1.9), DECK - .75), .26, .26, K.ROD)
        bar((a0, e * foot, h0 + .1), (s * 2.6, e * 20.2, LOW - 1.6), .3, .3, K.ROD)
        bar((s * 2.6, e * 20.2, LOW - 1.6), (s * 3.4, e * (v + 1.9), DECK - .75), .22, .22, K.ROD)
    bar((-5.4, e * head, top + .4), (5.4, e * head, top + .4), .07, .07, K.ROD, SHEET)
    _foot(M, at, 0.0, _oval(5.2, e * 29.5, e * 44.0, 10), FOOT)


def _gate(M, at, bar, a, e):
    """On the north bank an A, and the deck between its legs."""
    v, top = e * at.out(a), DECK + 21.5
    for s in (-1, 1):
        w = v + s * 4.6
        bed = max(at.bed(a, e * w) + .5, FOOT - 1)
        _needle(M, at(a, e * w, bed), at(a, e * (v + s * .28), top), SHAFT)
        c = at.aside(a, e * w)
        o.lathe(M, c.spot, [(1.5, c.y + bed - 1.5), (1.5, c.y + bed + .25), (.4, c.y + bed + .35)], 20, BLANK)
    f = 3.55
    bar((a, e * (v - f), DECK - .95), (a, e * (v + f), DECK - .95), .5, .5, K.ROD)
    _crown(M, at, a, e * v, top)
    _hang(M, at, bar, a, e * v, top, tuple(1.06 * q for q in REACH))


def footbridge(M, b, where, rng):
    from . import spans as S
    at = _At(b.more)
    M.water = at.y - RAILS_OD + STAIN
    bar = _stage(M, at)
    e = 1 if at.out(50.0) > 0 else -1
    s = S._stations(b)
    with wearing(M, BLANK=(K.CONCRETE, SLAB, 0)):  # the deck: a slab between two edge beams, with ribs across
        S.lie(M, b, s, lambda k: -b.wide(k), lambda k: b.wide(k), -.24, BLANK, up=False)
        for side in (-1, 1):
            f = lambda k, q: side * (b.wide(k) - q)
            lo, hi = ((lambda k: f(k, .8)), (lambda k: f(k, 0))) if side > 0 else ((lambda k: f(k, 0)), (lambda k: f(k, .8)))
            S.beam(M, b, s, lo, hi, -.72, .03, BLANK, top=False)
        for q in np.arange(1.6, b.length - 1, 3.2):
            l, r = b.at(q, -b.wide(q) + .75), b.at(q, b.wide(q) - .75)
            y = float(b.deck(q)) - .42
            M.bar((l[0], y, l[1]), (r[0], y, r[1]), .32, .4, K.HEWN, BLANK)
    with wearing(M, ACCENT=(K.METAL, WHITE, 0), SHEET=(K.METAL, ROD, 0), BLANK=(K.CONCRETE, WET, 0)):
        for a in (-SPAN, SPAN, 2 * SPAN, 3 * SPAN):
            if at.ends[0] + 3 < a < at.ends[1]:
                _pylon(M, at, bar, a, e)
        if at.ends[0] < -8:
            _vee(M, at, bar, e)
        if at.ends[1] > APART + 10:
            _gate(M, at, bar, APART + 7, e)
        reach = [q for a in (-SPAN, SPAN, 2 * SPAN, 3 * SPAN, APART + 7) for d in (-1, 1) for r in REACH for q in [a + d * r]] + [d * (5.4 + r) for d in (-1, 1) for r in (*REACH_V, *(-q for q in INNER))]
        for q in reach:  # where the stays take hold
            if at.ends[0] + 1 < q < at.ends[1] - 1:
                m = at.out(q)
                for k in (-1, 1):
                    bar((q, m + k * 2.2, DECK - .12), (q, m + k * 2.68, DECK - .02), .16, .2, K.BOX)
        _rail(M, b, S)
    S._banks(M, b, 2.0, b.length - 2.0, .3, v=.2)  # it comes to rest on either bank


def _rail(M, b, S):
    """Stainless posts that lean out, seven wires, a broad handrail."""
    s = S._stations(b)
    for side in (-1, 1):
        P = lambda q, out, h: (lambda p: (float(p[0]), float(b.deck(q)) + h, float(p[1])))(b.at(q, side * (float(b.wide(q)) + out)))
        for q in np.arange(.6, b.length, 1.65):
            M.bar(P(q, -.12, -.05), P(q, .08, 1.12), .05, .09, K.BOX, SHEET)
        for u, v in zip(s, s[1:]):
            M.bar(P(u, .02, 1.14), P(v, .02, 1.14), .09, .05, K.ROD, SHEET)
            for h in (.18, .34, .5, .66, .82, .97):
                M.bar(P(u, -.12 + .17 * h, h), P(v, -.12 + .17 * h, h), .014, .014, K.ROPE, SHEET)
