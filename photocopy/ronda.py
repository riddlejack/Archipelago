"""The Puente Nuevo at Ronda (1793): a street carried over a gorge on two piers that stand in the river, 98 m below it.

Published (Journal of Architecture and Urbanism, "From engineering to aesthetics: morphology and constructive techniques of the New Bridge of Ronda"): the spans
of the middle arches, 16.5 m, and of the side ones, 11.2; the crown of the lower arch 25 m over the river's bed and that of the upper one 62 m above it; the
breadth of the piers between the upper arches, 7.2 m; parapets 1.28 m high and 40 cm thick; stones of 90 by 45 cm, smaller ones between. Measured on
photographs by those: buttresses, ledges, the window of the old prison. Invented: which stone is darker than the next, and the lie of the soot.

Surveys from the air keep the bridge as a ridge of rock right across the gorge (Spain's does): `settle` takes that out."""
from __future__ import annotations

import math

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from .buildings import ACCENT, BLANK, GLASS, LEVEL, TRIM, triangles
from .greats import WHOLE, Place, _shade, _sooted, block, loft, pierced, quad, wearing

SPAN, SIDE = 8.25, 5.6  # half the openings
CROWN, UPPER = -12.7, -20.95  # metres over the road: the upper arch's crown, and the middle of its round
OFF, LOW = 25.0, -9.8  # the side arches: how far from the middle, and the middle of their round
TERRACE = -16.5  # what one walks on under them
SHELF = -27.0  # where the great piers end and the buttresses on them begin
LEDGE, UNDER = -65.6, -77.75  # the top of the lower arch's wall, and the middle of its round
FAR = 37.0  # where its walls run out into the town
PIER = (10.0, 17.15)  # the piers between the arches, and the buttresses before them
WARM, GREY, PALE, VAULT = "#b4a68b", "#aa9f8a", "#a89b84", "#c0ac86"
SILLS = (.1, -10.5, LOW - .2, SHELF, LEDGE)  # every ledge that rain runs off


def _axes(b):
    d = b.c[-1] - b.c[0]
    d = d / np.hypot(*d)
    return (b.c[0] + b.c[-1]) / 2, d, np.array([-d[1], d[0]])


def bank_to_bank(w, mid, d, n, a0, a1, reach):
    """The ground a survey made of a bridge, and what it must be instead: from a0 to a1 along it, `reach` to each side, as it lies left and right of
    the bridge and evenly between. Returns which cells of the finest grid, how far along and across they lie, and their new height."""
    from .surface import rasterize
    g = w.grids[0]
    m = rasterize([(shapely.LineString([mid + d * a0, mid + d * a1]).buffer(reach, cap_style="flat"), 1)], g, all_touched=True) > 0
    x, z = (q[m] for q in g.centres())
    p = np.column_stack([x, z]) - mid
    s, v = p @ d, p @ n
    left, right = (w.height(*(mid + s[:, None] * d + e * (reach + 1.5) * n).T) for e in (-1, 1))
    return m, s, v, left + (right - left) * np.clip(v / (2 * (reach + 1.5)) + .5, 0, 1)


def settle(w, B) -> None:
    """Find the river under it, carry the deck on over the side arches, and take the masonry out of the ground."""
    from .bridges import _longer
    for b in B:
        if b.more.get("build") != "ronda":
            continue
        mid, d, n = _axes(b)
        street = float(np.median(b.y))
        a = np.arange(-20, 20.1, 1.0)
        beside = np.min([w.height(*(mid + a[:, None] * d + v * n).T) for v in (-11, 11)], 0)
        if street - beside.min() < 45:  # no gorge in this ground, or another bridge of that name
            b.more.pop("build")
            continue
        river = float(np.median(a[beside < beside.min() + 6]))
        mid = mid + d * river
        for e in (0, 1):
            by = 33.0 - float((b.c[-e] - mid) @ d) * (1 if e else -1)
            if by > .5:
                ends = b.y[-e]
                y, k = b.y.copy(), len(b.y)
                _longer(b, e, by)
                b.y = np.r_[y, np.full(len(b.c) - k, ends)] if e else np.r_[np.full(len(b.c) - k, ends), y]
        half = float(np.median(b.half))
        # the gorge as it is beside the bridge, from one side to the other, in place of the ridge
        G = w.ground[0]
        m, s, v, new = bank_to_bank(w, mid, d, n, -32, 32, half + 5.5)
        new = np.where((np.abs(s) > OFF - SIDE - 1) & (np.abs(v) < half + .6), np.minimum(new, street + TERRACE - .3), new)
        G[m] = np.minimum(G[m], new)
        b.low = np.minimum(w.height(*b.c.T), b.y)
        at = np.arange(-FAR, FAR + .1, 2.0)
        rows = [w.height(*(mid + at[:, None] * d + e * (half + 3) * n).T) - street for e in (-1, 1)]
        t = (b.c[-1] - b.c[0]) / np.hypot(*(b.c[-1] - b.c[0]))
        b.more |= {"mid": float((mid - b.c[0]) @ t), "beds": tuple(tuple(np.round(r, 1).tolist()) for r in rows), "street": street, "breaks": ()}


def _ring(M, P, face, c, y, r0, r1, z, n, rng, colour, foot=0.0):
    """Wedge stones round an arch, each a face of its own, long and short by turns as they were cut."""
    for i in range(n):
        t0, t1 = (math.pi * (i + e) / n for e in (0, 1))
        gap = .012 / r0
        far = r1 - (.16 if i % 2 and i != n // 2 else 0)
        t = np.linspace(t0 + gap, t1 - gap, 3)
        stone = shapely.Polygon([(c + r0 * math.cos(q), y + r0 * math.sin(q)) for q in t] + [(c + far * math.cos(q), y + far * math.sin(q)) for q in t[::-1]])
        with wearing(M, TRIM=(K.STONE, _shade(colour, rng.uniform(.76, 1.04)), WHOLE)):
            pierced(M, P, face, stone, z + rng.uniform(-.02, .02), z - .14)


def _steps(y0, y1, cell):
    """From one height to another in steps of about `cell`, with an edge at every ledge between."""
    y = sorted({y0, y1, *(h for h in SILLS if y0 < h < y1), *(k * cell for k in range(math.floor(y0 / cell) + 1, math.ceil(y1 / cell)))})
    return [(a, c) for a, c in zip(y, y[1:]) if c - a > 1e-3]


def _weathered(M, at, first) -> None:
    """Its walls have stood in sun and rain for two centuries and more. They are told how far below the next ledge they lie, and the page draws crusts, washed
    stretches and open joints by that, as on Rome's stones (arena.py, bridges.ts `roman`)."""
    T = np.array([t for t in M.T if t[0] >= first])
    P = np.asarray(M.P[first:], float)
    a, v, y = (P[:, [0, 2]] - np.asarray(at.c)) @ at.d, (P[:, [0, 2]] - np.asarray(at.c)) @ at.n, P[:, 1] - at.y
    T = T - first
    m = np.abs(a[T].mean(1)), y[T].mean(1)
    over = np.full(len(T), .1)
    for h, on in ((-10.5, m[0] < PIER[0]), (LOW - .2, m[0] > PIER[1]), (SHELF, True), (LEDGE, True)):
        over = np.where((m[1] < h) & on, h, over)
    for t, h in zip(T, over):
        for i in t:
            k = first + int(i)
            if M.S[k] == K.STONE and M.G[k] < 5:
                M.S[k] = K.LICHEN
            if M.S[k] == K.LICHEN:
                M.F[k] = -2.2e4 - float(np.clip(h - y[i], 0, 60))


def _wall(M, P, face, plate, z, cell=3.0):
    """A flat wall in pieces small enough for the soot to have a shape on it (its colour is kept at their corners)."""
    x0, y0, x1, y1 = plate.bounds
    for i in range(math.floor(x0 / cell), math.ceil(x1 / cell)):
        for h0, h1 in _steps(y0, y1, cell):
            for q in shapely.get_parts(plate.intersection(shapely.box(i * cell, h0, (i + 1) * cell, h1))):
                if q.geom_type == "Polygon" and q.area > 1e-4:
                    for t in triangles(shapely.geometry.polygon.orient(q, 1.0)):
                        quad(M, [P(x, y, z) for x, y in t], face, BLANK)


def _shaft(M, at, A, ya, B, yb, cell=3.0):
    """The four sides of a pier between two outlines at two heights, in pieces as small."""
    A, B = np.asarray(A, float), np.asarray(B, float)
    mid = A.mean(0)
    for i in range(4):
        j = (i + 1) % 4
        out = (A[i] + A[j]) / 2 - mid
        side = A[j] - A[i]
        out = out - side * (out @ side) / (side @ side)
        n, m = max(1, round(np.hypot(*side) / cell)), max(1, round(abs(yb - ya) / cell))
        put = lambda u, k: at(*((A[i] + side * u) * (1 - k) + (B[i] + (B[j] - B[i]) * u) * k), ya + (yb - ya) * k)
        for a in range(n):
            for c in range(m):
                quad(M, [put(a / n, c / m), put((a + 1) / n, c / m), put((a + 1) / n, (c + 1) / m), put(a / n, (c + 1) / m)], (at.d[0] * out[0] + at.n[0] * out[1], 0, at.d[1] * out[0] + at.n[1] * out[1]), BLANK)


def _barrel(M, at, c, y, r, z, foot):
    """The vault from side to side, stone by stone over its mortar, and the walls it stands on down to `foot`."""
    rng = np.random.default_rng(int(r * 10 - y))
    n = round(math.pi * r / .44)
    out = lambda q: (-math.cos(q) * at.d[0], -math.sin(q), -math.cos(q) * at.d[1])
    put = lambda q, k, e: at(c + (r + e) * math.cos(q), k, y + (r + e) * math.sin(q))
    for i in range(n):
        t0, t1 = math.pi * i / n, math.pi * (i + 1) / n
        with wearing(M, TRIM=(K.STONE, _shade(VAULT, .62), WHOLE)):
            quad(M, [put(t0, -z, 0), put(t0, z, 0), put(t1, z, 0), put(t1, -z, 0)], out((t0 + t1) / 2), TRIM)
        ends = np.r_[-z, np.sort(np.linspace(-z, z, max(3, round(2 * z / .95)) + 1)[1:-1] + (.24 if i % 2 else -.24) + rng.uniform(-.08, .08, max(3, round(2 * z / .95)) - 1)), z]
        gap, damp = .007 / r, .80 + .14 * math.sin(i / n * math.pi * 3.1 + 1)
        for p, q in zip(ends, ends[1:]):
            with wearing(M, TRIM=(K.STONE, _shade(VAULT, (damp + .1) * rng.uniform(.86, 1.08)), WHOLE)):
                quad(M, [put(t0 + gap, p + .007, -.012), put(t0 + gap, q - .007, -.012), put(t1 - gap, q - .007, -.012), put(t1 - gap, p + .007, -.012)], out((t0 + t1) / 2), TRIM)
    for e in (1, -1):
        quad(M, [at(c + e * r, k, h) for k, h in ((-z, foot), (z, foot), (z, y), (-z, y))], (-e * at.d[0], 0, -e * at.d[1]), BLANK)


def ronda(M, b, where, rng):
    at = Place(b, b.more.get("mid", b.length / 2), y=b.more.get("street"))
    W = float(np.median(b.half)) + .15
    row = np.arange(-FAR, FAR + .1, 2.0)
    beds = np.array(b.more.get("beds") or [[-80.0] * len(row)] * 2)
    foot = lambda a0, a1, f=None: float(min(q[(row >= a0 - 2.1) & (row <= a1 + 2.1)].min() for q in (beds if f is None else beds[[(f + 1) // 2]]))) - 2.5
    plain = lambda c, k=1.0: (K.STONE, _shade(c, k), .45)
    first = len(M.P)
    with wearing(M, BLANK=plain(WARM), TRIM=(K.STONE, PALE, WHOLE)):
        for f in (1, -1):
            P = lambda a, h, z, f=f: at(a, f * z, h)
            face = (float(at.n[0] * f), 0.0, float(at.n[1] * f))
            _front(M, at, P, face, W, lambda a0, a1, f=f: foot(a0, a1, f), rng)
        _piers(M, at, W, foot)
        _within(M, at, W)
        _lower(M, at, W, foot, rng)
        for e in (1, -1):
            low = min(foot(*sorted((e * (FAR - 2), e * FAR))), -2)
            quad(M, [at(e * FAR, v, h) for v, h in ((-W, low), (W, low), (W, .1), (-W, .1))], (e * at.d[0], 0, e * at.d[1]), BLANK)
        _parapet(M, at, W)
    reach = lambda v: ((-.1, .55, 1.6), (-10.4, .4, 1.2), (LOW, .3, 1.0), (SHELF, .65, 5.0), (-46.0, .25, 7.0), (LEDGE, .5, 4.0))
    _sooted(M, at, first, reach, most=.5)
    _weathered(M, at, first)


def _front(M, at, P, face, W, foot, rng):
    """One of its two fronts, from the ledge under the parapet down to where the piers begin."""
    over = shapely.union_all([shapely.Point(0, UPPER).buffer(SPAN, quad_segs=24), shapely.box(-SPAN, SHELF - 9, SPAN, UPPER)])
    sides = [shapely.union_all([shapely.Point(e * OFF, LOW).buffer(SIDE, quad_segs=18), shapely.box(e * OFF - SIDE, TERRACE, e * OFF + SIDE, LOW)]) for e in (1, -1)]
    _wall(M, P, face, shapely.box(-FAR, SHELF, FAR, .1).difference(shapely.union_all([over, *sides])), W)
    for e in (1, -1):
        a, c = sorted((e * 27.0, e * FAR))
        _wall(M, P, face, shapely.box(a, min(foot(a, c), SHELF - .1), c, SHELF), W)
    # rings of wedge stones, and a carved keystone in each
    _ring(M, P, face, 0, UPPER, SPAN, SPAN + 1.5, W + .10, 35, rng, GREY)
    for e in (1, -1):
        _ring(M, P, face, e * OFF, LOW, SIDE, SIDE + 1.25, W + .08, 27, rng, GREY)
    for c, y, wide in ((0, CROWN, .55), (OFF, LOW + SIDE, .4), (-OFF, LOW + SIDE, .4)):
        key = lambda k, h0, h1: shapely.Polygon([(c - .8 * wide * k, y + h0), (c + .8 * wide * k, y + h0), (c + wide * k, y + h1), (c - wide * k, y + h1)])
        pierced(M, P, face, key(1, .0, 1.45), W + .32, W)
        pierced(M, P, face, key(.7, .25, 1.2), W + .50, W + .3)
    with wearing(M, BLANK=(K.STONE, GREY, .45)):
        for e in (1, -1):
            for a0, a1, out, low in ((PIER[0] + .15, PIER[1] - .15, .55, -14.5), (32.2, 36.4, .5, TERRACE - 3.5)):  # broad flat strips up to the parapet
                a, c = sorted((e * a0, e * a1))
                _wall(M, P, face, shapely.box(a, low, c, -.1), W + out)
                for x in (a, c):
                    quad(M, [P(x, h, z) for h, z in ((low, W), (-.1, W), (-.1, W + out), (low, W + out))], tuple(np.array([at.d[0], 0, at.d[1]]) * (1 if x == c else -1)), BLANK)
                quad(M, [P(x, low, z) for x, z in ((a, W), (c, W), (c, W + out), (a, W + out))], (0, -1, 0), BLANK)
    band = lambda a0, a1, h0, h1, out, base=0.0: pierced(M, P, face, shapely.box(min(a0, a1), h0, max(a0, a1), h1), W + base + out, W - .1)
    # the ledge under the parapet, which breaks forward round the strips
    for a0, a1, base in ((-FAR, FAR, 0), *((e * (PIER[0] - .1), e * (PIER[1] + .1), .55) for e in (1, -1)), *((e * 31.95, e * 36.65, .5) for e in (1, -1))):
        band(a0, a1, -.12, .06, .16, base)
        band(a0, a1, .06, .24, .34, base)
    for e in (1, -1):  # where the side arches spring
        for a0, a1 in ((PIER[1] - .1, OFF - SIDE), (OFF + SIDE, 32.25)):
            band(e * a0, e * a1, LOW - .42, LOW - .16, .16)
            band(e * a0, e * a1, LOW - .16, LOW + .02, .30)
        band(e * SPAN, e * (PIER[0] - .1), UPPER - 1.1, UPPER - .75, .18)
        band(e * SPAN, e * (PIER[0] - .1), UPPER - .75, UPPER - .5, .34)
    band(-PIER[0], PIER[0], -10.62, -10.42, .14)
    band(-PIER[0], PIER[0], -10.42, -10.2, .30)
    _window(M, P, face, W)
    for e in (1, -1):
        _buttress(M, at, P, face, W, e)


def _window(M, P, face, W):
    """The window of the chamber over the arch, which was the town's prison: a round head, a frame, a gable."""
    y0, y1, w = -9.75, -7.55, .62
    hole = shapely.union_all([shapely.box(-w, y0, w, y1), shapely.Point(0, y1).buffer(w, quad_segs=8)])
    pierced(M, P, face, shapely.box(-1.32, -10.2, 1.32, -6.35).difference(hole), W + .16, W - .02)
    pierced(M, P, face, hole.buffer(.24, join_style="mitre").difference(hole).intersection(shapely.box(-2, y0, 2, 0)), W + .26, W + .1)
    with wearing(M, GLASS=(K.WOOD, "#1d1a17", .2), ACCENT=(K.METAL, "#2a2724", 0)):
        quad(M, [P(a, h, W + .02) for a, h in ((-w, y0), (w, y0), (w, y1 + w), (-w, y1 + w))], face, GLASS)
        for a in (-.42, -.14, .14, .42):
            M.bar(P(a, y0, W + .09), P(a, y1 + math.sqrt(w * w - a * a), W + .09), .03, sort=K.ROD, kind=ACCENT)
        for h in (-9.1, -8.4, -7.7):
            M.bar(P(-w, h, W + .09), P(w, h, W + .09), .03, sort=K.ROD, kind=ACCENT)
    for a in (-1.12, 1.12):
        pierced(M, P, face, shapely.box(a - .17, -9.9, a + .17, -6.5), W + .30, W + .1)
    pierced(M, P, face, shapely.box(-1.5, -10.2, 1.5, -9.9), W + .42, W)
    pierced(M, P, face, shapely.box(-1.55, -6.5, 1.55, -6.2), W + .46, W)
    pierced(M, P, face, shapely.Polygon([(-1.7, -6.2), (1.7, -6.2), (0, -5.25)]).difference(shapely.Polygon([(-1.15, -6.05), (1.15, -6.05), (0, -5.42)])), W + .58, W)
    quad(M, [P(a, h, W + .2) for a, h in ((-1.3, -6.1), (1.3, -6.1), (0, -5.38))], face, TRIM)


def _buttress(M, at, P, face, W, e):
    """Half an octagon against each pier, under a dome of cut courses with a vase on it."""
    mid, half = e * sum(PIER) / 2, (PIER[1] - PIER[0]) / 2
    plan = [(-1, 0), (-1, .42), (-.5, 1), (.5, 1), (1, .42), (1, 0)]
    out = 2.55
    top, rise = -16.6, 4.9
    levels = [(SHELF - .3, 1.0), (top, 1.0)] + [(top + rise * math.sin(t), math.cos(t) ** .92) for t in np.linspace(0, math.pi / 2, 9)[1:-1]] + [(top + rise, .10)]
    with wearing(M, BLANK=(K.STONE, GREY, .45)):
        for (h0, k0), (h1, k1) in zip(levels, levels[1:]):
            for p, q in zip(plan, plan[1:]):
                pts = [P(mid + half * a * k, h, W + out * v * k) for (a, v), k, h in ((p, k0, h0), (q, k0, h0), (q, k1, h1), (p, k1, h1))]
                t = np.subtract(q, p) * (half, out)
                n = np.array([t[1], -t[0]]) * (-1)
                quad(M, pts, tuple(np.array([at.d[0] * n[0], 0, at.d[1] * n[0]]) + np.array(face) * n[1] + np.array([0, .5 * (k0 - k1) * half, 0])), BLANK)
    for h, by in ((top - .32, .16),):
        ring = [P(mid + (half + by) * a, 0, W + (out + by) * v) for a, v in plan]
        for u, p in zip(ring, ring[1:]):
            n = np.cross(p - u, (0, 1, 0))
            n = n * np.sign(n @ (sum(ring) / len(ring) - P(mid, 0, W)) if abs(n @ np.array(face)) > .3 else n @ (u + p - 2 * P(mid, 0, W)))
            quad(M, [u + (0, h, 0), p + (0, h, 0), p + (0, h + .3, 0), u + (0, h + .3, 0)], tuple(n), TRIM)
        for s, h1 in ((-1, h), (1, h + .3)):
            quad(M, [q + (0, h1, 0) for q in ring], (0, s, 0), TRIM)
    c = P(mid, 0, W + .52)
    y = float(c[1]) + top + rise
    o.lathe(M, (float(c[0]), float(c[2])), [(.42, y - .7), (.42, y + .25), (.30, y + .4), (.22, y + .7), (.46, y + 1.15), (.50, y + 1.45), (.34, y + 1.7), (.16, y + 1.85), (.20, y + 2.1), (.10, y + 2.5), (.0, y + 2.6)], 14, TRIM)


def _piers(M, at, W, foot):
    """The two piers from their shelf to the river's bed: each a broad block beside the opening, and a wing that reaches the rock."""
    V = W + 2.75
    box = lambda e, a0, a1, v: [(e * a0, -v), (e * a1, -v), (e * a1, v), (e * a0, v)]
    for e in (1, -1):
        for a0, a1, v, top, lean in ((SPAN, 18.6, V, SHELF, .9), (18.6, 27.4, W + 1.5, SHELF + 2.2, .9)):
            bed = min(foot(*sorted((e * a0, e * a1))), LEDGE - 2)
            wide = lambda h: (v + lean * (top - h) / (top - LEDGE), a1 + (.5 * (top - h) / (top - LEDGE) if a1 < 20 else 0))
            hs = [top, -46.0, LEDGE]
            for h1, h0 in zip(hs, hs[1:]):
                (v1, b1), (v0, b0) = wide(h1), wide(h0)
                _shaft(M, at, box(e, a0, b0, v0), h0, box(e, a0, b1, v1), h1)
            v0, b0 = wide(LEDGE)
            # the oldest part, a little broader all round
            _shaft(M, at, box(e, a0, b0 + .3, v0 + .55), bed, box(e, a0, b0 + .3, v0 + .45), LEDGE - .5)
            loft(M, at, box(e, a0, b0 + .3, v0 + .45), LEDGE - .5, box(e, a0, b0, v0), LEDGE, TRIM)
            # its shelf slopes, so that no rain stands on it
            loft(M, at, box(e, a0, a1 + .16, v + .16), top - .3, box(e, a0, a1 + .16, v + .16), top, TRIM, foot=TRIM)
            loft(M, at, box(e, a0, a1 + .16, v + .16), top, box(e, a0, a1 - .2, v - 1.0), top + .55, TRIM, top=TRIM)


def _within(M, at, W):
    """The openings from side to side: vaults, the walls that carry them, and two ledges round the great one."""
    with wearing(M, BLANK=(K.STONE, VAULT, .35)):
        _barrel(M, at, 0, UPPER, SPAN, W + .02, SHELF)
        for e in (1, -1):
            _barrel(M, at, e * OFF, LOW, SIDE, W + .02, TERRACE - .5)
    with wearing(M, LEVEL=(K.STONE, "#a39474", .7)):
        for e in (1, -1):
            quad(M, [at(e * a, v, TERRACE) for a, v in ((OFF - SIDE, -W), (OFF + SIDE, -W), (OFF + SIDE, W), (OFF - SIDE, W))], (0, 1, 0), LEVEL)
    for e in (1, -1):
        for h in (UPPER - .75, UPPER - 4.6):
            deep = W + .3
            for y0, y1, out in ((h - .35, h, .16), (h, h + .25, .34)):
                block(M, at, *sorted((e * (SPAN - out), e * (SPAN + .1))), -deep, deep, y0, y1, TRIM, foot=True)
        # a small opening between the two
        with wearing(M, GLASS=(K.WOOD, "#17140f", .2)):
            quad(M, [at(e * (SPAN - .015), v, h) for v, h in ((-.42, UPPER - 3.5), (.42, UPPER - 3.5), (.42, UPPER - 1.8), (-.42, UPPER - 1.8))], (-e * at.d[0], 0, -e * at.d[1]), GLASS)
        for v0, v1, h0, h1 in ((-.66, -.42, -3.7, -1.6), (.42, .66, -3.7, -1.6), (-.42, .42, -1.8, -1.6), (-.42, .42, -3.7, -3.5)):
            block(M, at, *sorted((e * (SPAN - .07), e * SPAN)), v0, v1, UPPER + h0, UPPER + h1, TRIM, foot=True)
        block(M, at, *sorted((e * (OFF - SIDE), e * (OFF - SIDE + .2))), -W, W, LOW - .42, LOW - .1, TRIM, foot=True)
        block(M, at, *sorted((e * (OFF + SIDE), e * (OFF + SIDE - .2))), -W, W, LOW - .42, LOW - .1, TRIM, foot=True)


def _lower(M, at, W, foot, rng):
    """The arch that stands in the river and holds the piers apart, with a level top that weeds grow on."""
    V, bed = W + 1.6, min(foot(-SPAN, SPAN), UNDER - 4)
    hole = shapely.union_all([shapely.Point(0, UNDER).buffer(SPAN - .5, quad_segs=20), shapely.box(-SPAN + .5, bed - 1, SPAN - .5, UNDER)])
    for f in (1, -1):
        P = lambda a, h, z, f=f: at(a, f * z, h)
        face = (float(at.n[0] * f), 0.0, float(at.n[1] * f))
        _wall(M, P, face, shapely.box(-SPAN - .1, bed, SPAN + .1, LEDGE).difference(hole), V)
        _ring(M, P, face, 0, UNDER, SPAN - .5, SPAN + .7, V + .06, 31, rng, GREY)
        pierced(M, P, face, shapely.box(-SPAN - .1, LEDGE - .02, SPAN + .1, LEDGE + .3), V + .2, V - .3)
    _barrel(M, at, 0, UNDER, SPAN - .5, V + .02, bed)
    with wearing(M, LEVEL=(K.STONE, "#8d8468", .7)):
        quad(M, [at(a, v, LEDGE + .28) for a, v in ((-SPAN, -V), (SPAN, -V), (SPAN, V), (-SPAN, V))], (0, 1, 0), LEVEL)
    for e in (1, -1):
        for y0, y1, out in ((-.5, -.15, .15), (-.15, .1, .3)):
            block(M, at, *sorted((e * (SPAN - .5 - out), e * SPAN)), -V - out, V + out, UNDER + y0, UNDER + y1, TRIM, foot=True)


def _parapet(M, at, W):
    """A wall of stone with a coping, between posts; over the four great piers it opens, and has a grille of wrought iron, and a lamp."""
    for f in (1, -1):
        P = lambda a, h, z, f=f: at(a, f * z, h)
        run = lambda a0, a1, z, high=1.28, thick=.4, cap=.06: (
            block(M, at, a0, a1, *sorted((f * (z - thick), f * z)), .1, high - .2, BLANK, top=False),
            block(M, at, a0 - cap, a1 + cap, *sorted((f * (z - thick - cap), f * (z + cap))), high - .2, high, TRIM, foot=True))
        run(-PIER[0] - .1, PIER[0] + .1, W)
        for e in (1, -1):
            run(*sorted((e * (PIER[1] - .1), e * 32.2)), W)
            run(*sorted((e * 32.2, e * 36.4)), W + .5)
            run(*sorted((e * 36.4, e * FAR)), W)
            a0, a1 = (sorted((e * PIER[0], e * PIER[1])))
            for a, c in ((a0 + .1, a0 + 1.2), (a1 - 1.2, a1 - .1)):
                run(a, c, W + .55, 1.62, .95, .08)
            with wearing(M, ACCENT=(K.METAL, "#23262a", 0), GLASS=(K.PANE, "#d8d2bd", 0)):
                z, m = W + .3, (a0 + a1) / 2
                for h in (.35, 1.2):
                    M.bar(P(a0 + 1.2, h, z), P(a1 - 1.2, h, z), .05, .03, sort=K.BAR, kind=ACCENT)
                for a in np.arange(a0 + 1.35, a1 - 1.25, .14):
                    M.bar(P(a, .1, z), P(a, 1.35 + .45 * math.exp(-((a - m) / .7) ** 2), z), .022, sort=K.ROD, kind=ACCENT)
                a = a1 - .65
                M.bar(P(a, 1.6, W + .1), P(a, 4.4, W + .1), .10, sort=K.ROD, kind=ACCENT)
                for s in (-1, 1):
                    M.bar(P(a, 3.9, W + .1), P(a + s * .55, 4.25, W + .1), .04, sort=K.ROD, kind=ACCENT)
                    c = P(a + s * .55, 0, W + .1)
                    y = float(c[1])
                    o.lathe(M, (float(c[0]), float(c[2])), [(.09, y + 3.72), (.17, y + 4.12)], 6, GLASS)
                    o.lathe(M, (float(c[0]), float(c[2])), [(.20, y + 4.12), (.05, y + 4.32), (.0, y + 4.42)], 6, ACCENT)
