"""The Rialto Bridge in Venice (1591): one low arch of white Istrian stone, on it two rows of shops under a lead roof, a flight of stairs between them and
one outside either row, and in the middle, where the stairs meet, a portico over each row.

Published: a span of 28.8 m, 22.9 m broad. Measured on a photograph taken square on from the canal, by that span: heights of the arch, the balustrade,
the arcades and the portico, and the slope of the stairs; six arches to a row either side, 3.24 m from one to the next. Counted on two photographs from
its top: flights of five steps between landings. Invented: which shops stand open, what hangs over them, the depth of a row (from its share of the
breadth on a photograph), and the reliefs, of which only the plaques are here."""
from __future__ import annotations

import math

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from .buildings import ACCENT, BLANK, GLASS, LEVEL, SHEET, TIMBER, TRIM
from .greats import WHOLE, Place, _shade, block, pierced, quad, wearing

SPAN, HALF = 28.8, 11.45  # published
RISE, CROWN = 6.2, 7.35  # over the water: the arch's underside, and the landing at the top
FLAT, BAY, DROP, STEPS, TREAD = 3.25, 3.24, .736, 5, .36  # half the landing at the top; one flight and the landing under it
ROWS = FLAT + 6 * BAY  # how far from the middle the shops go
FACE, BACK, FRONT = 11.2, 3.3, 7.9  # off the middle: the bridge's own wall, and the two faces of a row of shops
GATE, SPRING, EAVES, PEAK = 2.17, 5.0, 6.95, 8.35  # the portico's arch and gable
WHITE, SOOT, LEAD = "#d2cdc2", "#aaa59a", "#9ba1a2"


def _end(bank: float) -> tuple[float, int]:
    """The last flight, down to the street: how far from the middle it ends, and in how many steps. `bank` is the street's height under the landing at the top."""
    n = max(1, round((-6 * DROP - bank) / .158))
    return ROWS + n * .33, n


def _treads(bank: float) -> list[tuple[float, float, float]]:
    """Every step from the middle out to one side: where its edge is, its height before and after."""
    out, y = [], 0.0
    for k in range(6):
        for i in range(STEPS):
            out.append((FLAT + k * BAY + i * TREAD, y, y - DROP / STEPS))
            y -= DROP / STEPS
    far, n = _end(bank)
    for i in range(n):
        d = (y - bank) / (n - i)
        out.append((ROWS + i * .33, y, y - d))
        y -= d
    return out


def settle(w, B) -> None:
    """The map draws it as four or more ways, one for each flight of stairs: they are made one."""
    ours = [b for b in B if b.more.get("build") == "rialto"]
    if not ours:
        return
    long = [b for b in ours if b.length > SPAN + 4]
    if not long:
        return
    first = max(long, key=lambda b: b.length)
    t = (first.c[-1] - first.c[0]) / np.hypot(*(first.c[-1] - first.c[0]))
    turn = np.array([-t[1], t[0]])
    off = {id(b): float((b.c.mean(0) - first.c.mean(0)) @ turn) for b in long}
    pair = max(((p, q) for p in long for q in long), key=lambda e: off[id(e[1])] - off[id(e[0])])
    apart = off[id(pair[1])] - off[id(pair[0])]
    if 15 < apart < 24:  # the stairs outside the shops: half way between them
        t = sum(((b.c[-1] - b.c[0]) * np.sign((b.c[-1] - b.c[0]) @ t) for b in pair), np.zeros(2))
        t = t / np.hypot(*t)
        mid = sum((b.c[0] + b.c[-1]) / 2 for b in pair) / 2
    else:
        mid = (first.c[0] + first.c[-1]) / 2
    turn = np.array([-t[1], t[0]])
    water = float(first.more.get("water") if first.more.get("water") is not None else first.low.min())
    crown = water + CROWN
    side, out = np.array([-9.5, -4.5, 0, 4.5, 9.5]), np.array([3.5, 5, 7])
    bank = [float(np.clip(np.median(w.height(*(mid + t * (e * (ROWS + out[:, None, None])) + turn * side[None, :, None]).reshape(-1, 2).T)) + .04 - crown, water + .35 - crown, -5.4)) for e in (-1, 1)]
    left, right = ([(e * a, y, z) for a, y, z in _treads(h)] for e, h in zip((-1, 1), bank))
    far = [_end(h)[0] for h in bank]
    at = [(-far[0] - .5, left[-1][2])] + [q for a, y, z in left[::-1] for q in ((a - .03, z), (a, y))] + [q for a, y, z in right for q in ((a, y), (a + .03, z))] + [(far[1] + .5, right[-1][2])]
    a, y = np.array(at).T
    b = first
    b.s, b.c, b.y = a - a[0], mid + a[:, None] * t, y + crown
    b.n, b.half = np.tile(turn, (len(a), 1)), np.full(len(a), HALF)
    b.low = np.minimum(w.height(*b.c.T), b.y)
    b.outline = shapely.LineString([b.c[0], b.c[-1]]).buffer(HALF, cap_style="flat")
    b.ends, b.kind, b.road = (True, True), "arch", None
    b.more |= {"water": water, "on": np.abs(a) < SPAN / 2, "breaks": tuple(b.s), "mid": -float(a[0]), "banks": (left[-1][2], right[-1][2])}
    b.strips = [(-11.0, -8.0, 0, "foot", (0, 0)), (-BACK, BACK, 0, "foot", (0, 0)), (8.0, 11.0, 0, "foot", (0, 0))]
    gone = {id(q) for q in ours if q is not first}
    # the passage across under the portico is a covered way of its own on the map
    gone |= {id(q) for q in B if q is not b and q.outline is not None and q.outline.intersection(b.outline).area > .6 * q.outline.area}
    B[:] = [q for q in B if id(q) not in gone]


def _sweep(M, P, a, line, prof, kind=TRIM, ends=True):
    """A moulding that runs on along the bridge: `prof` (out, up) as it is cut, over the heights `line` at the places `a`. P(along, up, out)."""
    q = np.asarray(prof, float)
    turn = np.sign(sum(q[i - 1][0] * q[i][1] - q[i][0] * q[i - 1][1] for i in range(len(q)))) or 1
    X = np.asarray(P(0, 0, 1), float) - np.asarray(P(0, 0, 0), float)
    for (a0, y0), (a1, y1) in zip(zip(a, line), list(zip(a, line))[1:]):
        for (u, h), (v, k) in zip(q, np.roll(q, -1, 0)):
            quad(M, [P(a0, y0 + h, u), P(a1, y1 + h, u), P(a1, y1 + k, v), P(a0, y0 + k, v)], tuple(X * (k - h) * turn + np.array([0, (u - v) * turn, 0])), kind)
    if ends:
        L = np.asarray(P(1, 0, 0), float) - np.asarray(P(0, 0, 0), float)
        for i, e in ((0, -1), (-1, 1)):
            for t in _triangles(q):
                quad(M, [P(a[i], line[i] + h, u) for u, h in t], tuple(L * e), kind)


def _triangles(q):
    from .buildings import triangles
    return triangles(shapely.Polygon(q))


def rialto(M, b, where, rng):
    from . import spans as S
    at = Place(b, b.more["mid"], y=b.more["water"] + CROWN)
    bank = b.more["banks"]
    far = [_end(h)[0] for h in bank]
    # the line that the balustrade and the cornices follow, over the steps
    knee = np.array([-far[0], -ROWS, -FLAT, 0, FLAT, ROWS, far[1]])
    level = np.array([bank[0], -6 * DROP, 0, 0, 0, -6 * DROP, bank[1]])
    L = lambda a: np.interp(a, knee, level)
    wet = -CROWN
    bed = min(float(S._bed(b, b.more["mid"])) - at.y, wet - 1.5) - .5
    R = ((SPAN / 2) ** 2 + RISE ** 2) / (2 * RISE)
    hub = wet + RISE - R
    round_ = lambda more=0.0: shapely.Point(0, hub).buffer(R + more, quad_segs=90)
    stone = lambda k=1.0, size=WHOLE: (K.STONE, _shade(WHITE, k), size)
    dark = (K.WOOD, "#2f3431", .16)
    with wearing(M, BLANK=(K.STONE, WHITE, .46), TRIM=stone()):
        _stairs(M, at, bank)
        for f in (1, -1):
            P = lambda a, h, z, f=f: at(a, f * z, h)
            face = tuple((at.n * f)[[0]].tolist() + [0.0] + (at.n * f)[[1]].tolist())
            top = [(a, y - .30) for a, y in zip(knee, level)]
            wall = shapely.Polygon([*top, (far[1], bed), (-far[0], bed)])
            gap = round_().intersection(shapely.box(-SPAN, wet, SPAN, 0)).union(shapely.box(-SPAN / 2, bed - 1, SPAN / 2, wet + .01))
            pierced(M, P, face, wall.difference(gap), FACE, FACE - .02, BLANK)
            # the ring of the arch, in three steps
            over = shapely.box(-SPAN, wet - .4, SPAN, 0).intersection(shapely.Polygon([*[(a, y - .5) for a, y in zip(knee, level)], (far[1], bed), (-far[0], bed)]))
            for r0, r1, z in ((0, .30, .06), (.30, .56, .11), (.56, .70, .19)):
                pierced(M, P, face, round_(r1).difference(round_(r0)).intersection(over), FACE + z, FACE)
            # cornice on small brackets, and the balustrade
            _sweep(M, P, knee, level, [(FACE - .1, -.50), (FACE + .07, -.50), (FACE + .10, -.34), (FACE + .40, -.32), (FACE + .42, -.20), (FACE + .50, -.12), (FACE + .50, -.04), (FACE - .3, -.04)])
            for a in np.arange(-far[0] + .4, far[1] - .2, .56):
                pierced(M, P, face, shapely.Polygon([(a - .13, L(a - .13) - .56), (a + .13, L(a + .13) - .56), (a + .13, L(a + .13) - .30), (a - .13, L(a - .13) - .30)]), FACE + .36, FACE)
            _balustrade(M, at, P, face, f, knee, level, L)
            for e in (1, -1):  # a plaque in a frame on either side
                pierced(M, P, face, shapely.box(e * 15.2 - 1.1, -5.25, e * 15.2 + 1.1, -4.05).difference(shapely.box(e * 15.2 - .95, -5.10, e * 15.2 + .95, -4.20)), FACE + .10, FACE)
                quad(M, [P(e * x, h, FACE + .04) for x, h in ((14.2, -5.2), (16.2, -5.2), (16.2, -4.1), (14.2, -4.1))], face, TRIM)
            for e in (1, -1):
                _row(M, at, P, f, e, L, stone, dark, rng)
            _portico(M, at, P, face, f, stone)
        # the vault, from side to side
        t = np.linspace(-math.asin(SPAN / 2 / R), math.asin(SPAN / 2 / R), 49)
        v = np.linspace(-FACE - .06, FACE + .06, 9)
        X = np.array([[at(R * math.sin(q), z, hub + R * math.cos(q)) for z in v] for q in t])
        N = np.array([[(-math.sin(q) * at.d[0], -math.cos(q), -math.sin(q) * at.d[1])] * len(v) for q in t])
        with wearing(M, BLANK=(K.STONE, SOOT, .46)):
            o.sheet(M, X, N, BLANK)
            for e in (1, -1):
                quad(M, [at(e * SPAN / 2, z, h) for z, h in ((-FACE, bed), (FACE, bed), (FACE, wet + .02), (-FACE, wet + .02))], (-e * at.d[0], 0, -e * at.d[1]), BLANK)


def _curved(M, X, N, kind):
    """A curved surface that shows the side its normals point to, whichever way its rows run."""
    if np.cross(X[1, 0] - X[0, 0], X[0, 1] - X[0, 0]) @ N[0, 0] < 0:
        X, N = X[::-1], N[::-1]
    o.sheet(M, X, N, kind)


def _stairs(M, at, bank):
    """A white stone along the edge of every step."""
    with wearing(M, TRIM=(K.STONE, "#c3beb3", WHOLE)):
        for e, h in zip((-1, 1), bank):
            for a, y, z in _treads(h):
                for v0, v1 in ((-FACE + .2, -FRONT), (-BACK, BACK), (FRONT, FACE - .2)) if a < ROWS else ((-FACE + .2, FACE - .2),):
                    block(M, at, *sorted((e * (a - .13), e * (a + .035))), v0, v1, z - .02, y + .012, TRIM)
    # the landings are laid with big slabs of gray trachyte, as the streets of the town are
    cuts = [(-FLAT, FLAT, 0.0)] + [(*sorted((e * (FLAT + k * BAY + (STEPS - 1) * TREAD + .035), e * (FLAT + (k + 1) * BAY - .13))), -(k + 1) * DROP) for e in (1, -1) for k in range(6)]
    for a0, a1, y in cuts:
        for v0, v1 in ((-FACE + .2, -FRONT), (-BACK, BACK), (FRONT, FACE - .2)) if a1 - a0 < 2 * FLAT else ((-FACE + .2, FACE - .2),):
            n, m = max(1, round((v1 - v0) / 1.1)), max(1, round((a1 - a0) / 1.6))
            for i in range(n):
                for j in range(m):
                    x0, x1 = (a0 + (a1 - a0) * (j + s) / m for s in (0, 1))
                    z0, z1 = (v0 + (v1 - v0) * (i + s) / n for s in (0, 1))
                    with wearing(M, LEVEL=(K.STONE, _shade("#7b7a77", 1 + .16 * (((i * 7 + j * 3 + round(a0 * 5)) % 11) / 10 - .5)), WHOLE)):
                        quad(M, [at(x, z, y + .010) for x, z in ((x0 + .006, z0 + .006), (x1 - .006, z0 + .006), (x1 - .006, z1 - .006), (x0 + .006, z1 - .006))], (0, 1, 0), LEVEL)


def _balustrade(M, at, P, face, f, knee, level, L):
    """Nine turned balusters between two posts, and the rail they carry."""
    z = FACE - .02
    _sweep(M, P, knee, level, [(z - .17, -.05), (z + .17, -.05), (z + .17, .12), (z - .17, .12)])
    _sweep(M, P, knee, level, [(z - .13, .80), (z + .13, .80), (z + .20, .87), (z + .20, .97), (z - .20, .97), (z - .20, .87)])
    half = [0, FLAT, *(FLAT + BAY * k for k in range(1, 7))]
    posts = sorted({round(e * q, 3) for q in half for e in (1, -1)} | {round(float(knee[0]) + .2, 3), round(float(knee[-1]) - .2, 3)})
    for q in posts:
        block(M, at.aside(q, f * z), -.19, .19, -.17, .17, float(L(q)) - .05, float(L(q)) + 1.0, TRIM)
    for p, q in zip(posts, posts[1:]):
        n = max(1, round((q - p - .5) / .305))
        for a in p + .25 + (np.arange(n) + .5) * (q - p - .5) / n:
            y = at.y + float(L(a)) + .10
            u = .74
            o.lathe(M, at.aside(float(a), f * z).spot, [(.085, y), (.085, y + .05 * u), (.05, y + .10 * u), (.105, y + .28 * u), (.095, y + .42 * u), (.045, y + .72 * u), (.05, y + .84 * u), (.085, y + .88 * u), (.085, y + u)], 8, TRIM)


def _row(M, at, P, f, e, L, stone, dark, rng):
    """Six shops: an arcade towards the canal and another towards the stairs between the rows, and a roof of lead over both."""
    a0, a1 = FLAT + .10, ROWS + .22
    ks = FLAT + 1.70 + BAY * np.arange(6)
    walk = lambda a: float(L(e * a))
    open_ = lambda c, grow=0.0, foot=1.0: shapely.box(c - 1.32 - grow, walk(c) - foot, c + 1.32 + grow, walk(c) + 3.28).union(shapely.Point(c, walk(c) + 3.28).buffer(1.32 + grow, quad_segs=10).intersection(shapely.box(c - 3, walk(c) + 3.27, c + 3, walk(c) + 9)))
    wall = shapely.Polygon([(a0, walk(a0) - .9), (a1, walk(a1) - 1.2), (a1, walk(a1) + 5.0), (a0, walk(a0) + 5.0)])
    holes = shapely.union_all([open_(c) for c in ks])
    nodes, line = np.array([a0, a1]), np.array([walk(a0), walk(a1)])
    for z, out in ((FRONT, 1), (BACK, -1)):
        Q = lambda a, h, d, z=z, out=out: P(e * a, h, z + out * d)
        n = at.n * f * out
        face = (float(n[0]), 0.0, float(n[1]))
        pierced(M, Q, face, wall.difference(holes), 0, -.42, BLANK)
        for i, c in enumerate(ks):
            y = walk(c)
            for r0, r1, d, col in ((0, .24, .05, 1.02), (.26, .50, .035, .97)):  # two rings of wedge stones
                ring = shapely.Point(c, y + 3.28).buffer(1.32 + r1, quad_segs=14).difference(shapely.Point(c, y + 3.28).buffer(1.32 + r0, quad_segs=14))
                m = 11
                for j in range(m):
                    t0, t1 = (math.pi * (j + s) / m for s in (.025, .975))
                    wedge = shapely.Polygon([(c, y + 3.28), *((c + 3 * math.cos(t), y + 3.28 + 3 * math.sin(t)) for t in np.linspace(t0, t1, 4))])
                    with wearing(M, TRIM=stone(col * rng.uniform(.95, 1.04))):
                        pierced(M, Q, face, ring.intersection(wedge).intersection(wall), d, 0)
            for s in (-1, 1):  # imposts
                pierced(M, Q, face, shapely.box(c + s * 1.46 - .16, y + 3.12, c + s * 1.46 + .16, y + 3.30), .09, -.42)
            _shop(M, Q, face, c, y, walk, dark, rng, out < 0)
        # the cornice, with its small blocks
        _sweep(M, Q, nodes, line, [(-.2, 4.92), (.05, 4.92), (.05, 5.08), (.12, 5.10), (.12, 5.26), (.34, 5.30), (.40, 5.44), (.40, 5.50), (-.2, 5.50)])
        for a in np.arange(a0 + .15, a1 - .05, .42):
            pierced(M, Q, face, shapely.box(a - .09, walk(a) + 5.10, a + .09, walk(a) + 5.29), .28, .1)
    # the wall at the far end
    z = np.array([BACK, FRONT])
    d = at.d * e
    quad(M, [P(e * a1, h, v) for v, h in ((z[0], walk(a1) - 1.2), (z[1], walk(a1) - 1.2), (z[1], walk(a1) + 5.5), (z[0], walk(a1) + 5.5))], (float(d[0]), 0.0, float(d[1])), BLANK)
    # lead, laid over it in a low curve with a rib at every seam
    v = np.linspace(BACK - .36, FRONT + .36, 11)
    u = (v - v[0]) / (v[-1] - v[0])
    rise = .95 * np.sin(np.pi * u) ** .8
    with wearing(M, SHEET=(K.METAL, LEAD, 0)):
        X = np.array([[P(e * a, walk(a) + 5.5 + r, q) for q, r in zip(v, rise)] for a in np.linspace(a0, a1, 7)])
        g = np.gradient(rise, v)
        N = np.array([[(-(at.n * f * s)[0], 1.0, -(at.n * f * s)[1]) for s in g]] * 7)
        _curved(M, X, N / np.linalg.norm(N, axis=-1, keepdims=True), SHEET)
        for t in _triangles(np.column_stack([v, rise])):
            quad(M, [P(e * a1, walk(a1) + 5.5 + h, q) for q, h in t], (float(d[0]), 0.0, float(d[1])), SHEET)
        for a in np.arange(a0 + .4, a1, .9):
            for (q0, r0), (q1, r1) in zip(zip(v[::2], rise[::2]), list(zip(v[::2], rise[::2]))[1:]):
                M.bar(P(e * a, walk(a) + 5.51 + r0, q0), P(e * a, walk(a) + 5.51 + r1, q1), .07, sort=K.ROD, kind=SHEET)


def _shop(M, Q, face, c, y, walk, dark, rng, inner):
    """What fills one arch: a fan of louvres above a sill of stone, and below it boards, a roller blind or a window full of things."""
    spring, w = y + 3.28, 1.32
    front = lambda x0, x1, h0, h1, d, kind: quad(M, [Q(x0, h0, d), Q(x1, h0, d), Q(x1, h1, d), Q(x0, h1, d)], face, kind)
    with wearing(M, TIMBER=(K.WOOD, "#1f2220", .2)):
        fan = shapely.Point(c, spring).buffer(w, quad_segs=10).intersection(shapely.box(c - w, spring, c + w, spring + w))
        for t in _triangles(np.asarray(fan.exterior.coords)[:-1]):
            quad(M, [Q(x, h, -.36) for x, h in t], face, TIMBER)
    with wearing(M, TIMBER=dark):
        for h in np.arange(.06, w - .12, .115):  # louvres
            q, r = (math.sqrt(w * w - k * k) - .04 for k in (h, h + .10))
            quad(M, [Q(c - q, spring + h, -.24), Q(c + q, spring + h, -.24), Q(c + r, spring + h + .10, -.33), Q(c - r, spring + h + .10, -.33)], (face[0], .6, face[2]), TIMBER)
        hoop = shapely.Point(c, spring)
        pierced(M, Q, face, hoop.buffer(w, quad_segs=10).difference(hoop.buffer(w - .11, quad_segs=10)).intersection(shapely.box(c - w, spring, c + w, spring + w)), -.18, -.36, TIMBER)
        for x in (-.45, .45):
            pierced(M, Q, face, shapely.box(c + x - .045, spring, c + x + .045, spring + math.sqrt(w * w - .25)), -.20, -.34, TIMBER)
    pierced(M, Q, face, shapely.box(c - w, spring - .15, c + w, spring), .10, -.40)
    low = min(walk(c - w), walk(c + w)) - .75
    kind = rng.choice(("boards", "blind", "window"), p=(.72, .14, .14) if not inner else (.05, .33, .62))
    sign = ("#22282b", "#5e2a22", "#6b5a3c", "#2d3f38")[rng.integers(4)] if inner else "#262b29"
    with wearing(M, SHEET=(K.METAL if inner else K.WOOD, sign, 0 if inner else .2)):
        pierced(M, Q, face, shapely.box(c - w, spring - .78, c + w, spring - .15), -.06 if inner else -.02, -.4, SHEET)
    if kind == "boards":
        with wearing(M, TIMBER=(K.WOOD, _shade("#343c38", rng.uniform(.85, 1.2)), .14)):
            front(c - w, c + w, low, spring - .78, -.30, TIMBER)
            for x in (-.88, -.44, 0, .44, .88):
                pierced(M, Q, face, shapely.box(c + x - .03, low, c + x + .03, spring - .78), -.27, -.30, TIMBER)
    elif kind == "blind":
        with wearing(M, SHEET=(K.METAL, _shade("#8f9291", rng.uniform(.85, 1.1)), 0)):
            for h in np.arange(low, spring - .78, .11):
                quad(M, [Q(c - w, h, -.24), Q(c + w, h, -.24), Q(c + w, h + .11, -.30), Q(c - w, h + .11, -.30)], face, SHEET)
    else:
        sill = y + .42
        pierced(M, Q, face, shapely.box(c - w, low, c + w, sill), -.10, -.40)
        with wearing(M, GLASS=(K.PANE, "#ffffff", 1.3), SHEET=(K.METAL, "#3a3128", 0)):
            front(c - w, c + w, sill, spring - .78, -.26, GLASS)
            for x in (-w + .03, .35, w - .03):
                pierced(M, Q, face, shapely.box(c + x - .035, sill, c + x + .035, spring - .78), -.18, -.28, SHEET)
    if inner and rng.random() < .6:  # a blind of canvas, let down half way
        with wearing(M, LEVEL=(K.PLASTER, ("#d8d2c3", "#cfc8b6", "#8d8f8c")[rng.integers(3)], 0)):
            out, h = rng.uniform(.7, 1.2), spring + .02
            for up in (1, -1):
                quad(M, [Q(c - 1.4, h, .12), Q(c + 1.4, h, .12), Q(c + 1.4, h - .5, out), Q(c - 1.4, h - .5, out)], (face[0] * up, 2 * up, face[2] * up), LEVEL)
            for up in (1, -1):
                quad(M, [Q(c - 1.4, h - .5, out), Q(c + 1.4, h - .5, out), Q(c + 1.4, h - .72, out), Q(c - 1.4, h - .72, out)], tuple(up * q for q in face), LEVEL)


def _portico(M, at, P, face, f, stone):
    """Over the middle of a row a high arch open to both sides, between two pilasters and under a gable."""
    z0, z1, w = BACK - .2, FRONT + .2, FLAT + .10
    gate = shapely.box(-GATE, -1, GATE, SPRING).union(shapely.Point(0, SPRING).buffer(GATE, quad_segs=16))
    wall = shapely.Polygon([(-w, -.3), (w, -.3), (w, EAVES), (0, PEAK), (-w, EAVES)])
    back = tuple(-q for q in face)
    for z, way, n in ((z1, 1, face), (z0, -1, back)):
        Q = lambda a, h, d, z=z, way=way: P(a, h, z + way * d)
        pierced(M, Q, n, wall.difference(gate), 0, -.5, BLANK)
        ring = lambda r0, r1: shapely.Point(0, SPRING).buffer(GATE + r1, quad_segs=20).difference(shapely.Point(0, SPRING).buffer(GATE + r0, quad_segs=20)).intersection(shapely.box(-w, SPRING, w, 9)).intersection(wall)
        pierced(M, Q, n, ring(0, .30), .07, 0)
        pierced(M, Q, n, ring(.30, .42), .13, 0)
        pierced(M, Q, n, shapely.Polygon([(-.17, SPRING + GATE - .12), (.17, SPRING + GATE - .12), (.26, SPRING + GATE + .55), (-.26, SPRING + GATE + .55)]), .30, 0)  # a keystone
        for e in (1, -1):  # a pilaster of drafted blocks, its base, its capital
            x = lambda p, q: sorted((e * p, e * q))
            for h in np.arange(.42, 6.30, .49):
                a, c = x(2.66, w - .02)
                pierced(M, Q, n, shapely.box(a, h + .015, c, min(h + .475, 6.32)), .17, 0)
            for p0, p1, h0, h1, d in ((2.58, w + .06, -.1, .42, .25), (2.62, w + .02, 6.32, 6.46, .22), (2.66, w, 6.46, 6.66, .18), (2.56, w + .10, 6.66, 6.80, .30), (2.48, w + .20, 6.80, EAVES, .42)):
                a, c = x(p0, p1)
                pierced(M, Q, n, shapely.box(a, h0, c, h1), d, -.2)
            a, c = x(GATE - .06, 2.62)
            pierced(M, Q, n, shapely.box(a, SPRING - .20, c, SPRING), .12, -.55)
    # within: its walls, a door in each, and the vault
    for e in (1, -1):
        q = (-e * at.d[0], 0, -e * at.d[1])
        wall_ = shapely.box(z0, -.3, z1, SPRING).difference(shapely.box(4.6, -1, 6.6, 2.6))
        R = lambda v, h, d, e=e: P(e * (GATE - d), h, v)
        pierced(M, R, q, wall_, 0, -.3, BLANK)
        with wearing(M, TIMBER=(K.WOOD, "#2f3431", .14)):
            quad(M, [R(v, h, -.28) for v, h in ((4.6, -.3), (6.6, -.3), (6.6, 2.6), (4.6, 2.6))], q, TIMBER)
    t, v = np.linspace(0, math.pi, 21), np.linspace(z0, z1, 5)
    X = np.array([[P(GATE * math.cos(k), SPRING + GATE * math.sin(k), z) for z in v] for k in t])
    N = np.array([[(-math.cos(k) * at.d[0], -math.sin(k), -math.cos(k) * at.d[1])] * len(v) for k in t])
    _curved(M, X, N, BLANK)
    # the gable's cornice, which carries the roof
    for e in (1, -1):
        for up, thick, more, kind, col in ((.0, .20, .30, TRIM, None), (.20, .14, .46, TRIM, None), (.34, .05, .50, SHEET, LEAD)):
            slope = (PEAK - EAVES) / w
            strip = shapely.Polygon([(e * (w + more), EAVES - slope * more + up), (0, PEAK + up), (0, PEAK + up + thick), (e * (w + more), EAVES - slope * more + up + thick)])
            with wearing(M, **({"SHEET": (K.METAL, LEAD, 0)} if col else {})):
                pierced(M, P, face, strip, z1 + more, z0 - more, kind)
                pierced(M, P, back, strip, z0 - more, z0 - more + .01, kind)
    # walls over the roofs of the shops
    for e in (1, -1):
        quad(M, [P(e * w, h, v) for v, h in ((z0, 3.5), (z1, 3.5), (z1, EAVES), (z0, EAVES))], (e * at.d[0], 0, e * at.d[1]), BLANK)
        # a lantern on an iron arm
        with wearing(M, ACCENT=(K.METAL, "#24272a", 0), GLASS=(K.METAL, "#d8d4c6", 0)):
            a = e * 2.45
            M.bar(P(a, 4.15, z1), P(a, 4.15, z1 + 1.5), .045, sort=K.ROD, kind=ACCENT)
            M.bar(P(a, 3.35, z1), P(a, 4.12, z1 + 1.1), .03, sort=K.ROD, kind=ACCENT)
            p = at.aside(a, f * (z1 + 1.45)).spot
            y = at.y
            o.lathe(M, p, [(.03, y + 4.15), (.05, y + 4.02), (.20, y + 3.90), (.20, y + 3.87)][::-1], 6, ACCENT)
            o.lathe(M, p, [(.10, y + 3.45), (.17, y + 3.87)], 6, GLASS)
            o.lathe(M, p, [(0, y + 3.38), (.11, y + 3.40), (.11, y + 3.45)], 6, ACCENT)
