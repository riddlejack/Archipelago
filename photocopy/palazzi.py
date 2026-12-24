"""The palaces along Venice's great canals. A front of three parts, as the trade that paid for it wanted: a hall runs through the house from the water to
the street behind, so in the middle of every floor stands a row of windows arch against arch, and to each side of it are one or two rooms with windows of
their own. Below, a gate at the water with steps going down into it; over it one floor or two where the family lived, half as tall again as the others,
with a balcony of white stone before the row; under the roof a low one.

The map knows the outline and the height. How old a front is, and so whether its arches run to a point, stand round between half columns, or lie flat
under gables, goes by chance, always the same for the same house."""
from __future__ import annotations

import math

import numpy as np
import shapely

from . import ornament as o
from .ornament import BLANK, BRICKS, HOLE, IRON, TRIM

VENICE = (45.40, 45.47, 12.28, 12.38)
BROAD = 14.0  # metres: a canal as wide as this is one that palaces were built to be seen from


def tell(w, jobs) -> None:
    """Which houses are palaces: those with a wall on broad water. Each is told where that water is."""
    f = w.frame
    if not (VENICE[0] < f.lat < VENICE[1] and VENICE[2] < f.lon < VENICE[3]):
        return
    for j in jobs:
        if j.near and not (j.tags.get("look") or j.min_height) and j.poly.area > 35 and (j.height or 0) > 5 and j.seed % 5:
            j.tags = {**j.tags, "bells": True}
    water = shapely.union_all([q.geom for q in w.data["near"].get("water", []) if q.geom.geom_type in ("Polygon", "MultiPolygon")])
    broad = water.buffer(-BROAD / 2).buffer(BROAD / 2 + 1)
    if broad.is_empty:
        return
    shapely.prepare(broad)
    wet, level = (w.data.get("water_wet") or [None])[0], (w.data.get("water_level") or [None])[0]
    sea = float(np.median(np.asarray(level)[np.asarray(wet)])) if wet is not None and level is not None and np.asarray(wet).any() else -float(w.origin_elevation)
    many = 0
    for j in jobs:
        t = j.tags
        if j.near and not (t.get("look") or t.get("parts") or t.get("part") or j.plan or j.min_height) and j.height and j.height > 8.5 and j.poly.area > 70 and broad.dwithin(j.poly, 9):
            j.tags = {**t, "palazzo": (broad, sea)}
            many += 1
    if many:
        w.note("palace fronts", "invented", "", f"{many} houses on the great canals of Venice, by the height and width the map gives them")


def chimney(M, e, y: float, way, rng) -> None:
    """One as Carpaccio painted them: a plastered shaft, and on it a bell turned upside down that kept sparks off the timber roofs of the town."""
    r, up = rng.uniform(.20, .27), rng.uniform(1.1, 1.9)
    M.box(e, way, (r * 1.15, r * 1.15), y - 1.0, y + up, BLANK)
    top = y + up
    o.lathe(M, e, [(r * 1.25, top - .02), (r * 1.25, top + .07), (r * .95, top + .10), (r * 1.15, top + .28), (r * 2.05, top + 1.02), (r * 2.05, top + 1.14), (r * 1.75, top + 1.16)], 10, BLANK)
    o.lathe(M, e, [(r * 1.75, top + 1.16), (r * 1.2, top + 1.10), (r * .9, top + 1.30), (0, top + 1.42)], 10, BRICKS)


def looks(j, p, d, L: float) -> bool:
    """Whether this wall is the one shown to the water."""
    if not j.tags.get("palazzo") or L < 5.5:
        return False
    broad = j.tags["palazzo"][0]
    n = (-d[1], d[0])
    return sum(shapely.contains_xy(broad, p[0] + d[0] * L * t + n[0] * k, p[1] + d[1] * L * t + n[1] * k) for t in (.25, .5, .75) for k in (4.0, 9.0)) >= 4


def storeys(H: float, rng) -> list[tuple[str, float]]:
    """The floors from the water up, (what it is, how high)."""
    if H < 10.5:
        kinds = [("gate", 1.15), ("noble", 1.3), ("low", .8)] if H > 8.8 else [("gate", 1.1), ("noble", 1.2)]
    elif H < 14.5:
        kinds = [("gate", 1.2), ("noble", 1.35), ("low" if rng.random() < .5 else "upper", .95)]
    elif H < 19:
        kinds = [("gate", 1.25), ("noble", 1.4), ("noble" if rng.random() < .6 else "upper", 1.2), ("low", .75)]
    else:
        kinds = [("gate", 1.2), ("low", .72), ("noble", 1.4), ("noble", 1.3), ("low", .8)]
    s = sum(k for _, k in kinds)
    return [(n, H * k / s) for n, k in kinds]


def pole(M, c, y: float, h: float, seed: int) -> None:
    """A mooring pole in the colours of its house, a stripe winding up it, a knob on top."""
    r, turns, m = .115, h / .85, 10
    lean = ((seed % 7 - 3) * .012, (seed // 7 % 7 - 3) * .012)
    N = max(8, int(h / .17))
    P = lambda k, t: (c[0] + lean[0] * k * h + r * math.cos(t), y + k * h, c[1] + lean[1] * k * h + r * math.sin(t))
    for i in range(N):
        k0, k1 = i / N, (i + 1) / N
        for q in range(m):  # each stave leans round with the stripe
            t0, t1 = (q / m + k0 * turns * .5) * o.TAU, (q / m + k1 * turns * .5) * o.TAU
            s = o.TAU / m
            a = (t0 + t1 + s) / 2
            M.face([P(k0, t0 + s), P(k0, t0), P(k1, t1), P(k1, t1 + s)], (math.cos(a), 0.0, math.sin(a)), TRIM if q < m // 2 else o.ACCENT)
    o.lathe(M, (c[0] + lean[0] * h, c[1] + lean[1] * h), [(r, y + h), (r * 1.35, y + h + .05), (r * 1.2, y + h + .16), (0.0, y + h + .26)], 10, TRIM, crease=1.0)


def balcony(M, a, d, u, w, y, deep=.85) -> None:
    """A slab of white stone on brackets, with a rail of little columns on three sides."""
    M.ledge(o.at(a, d, u - w / 2 - .1), o.at(a, d, u + w / 2 + .1), y - .20, y - .02, deep + .1)
    k = max(2, round(w / 1.15) + 1)
    for i in range(k):
        x = u - w / 2 + .12 + (w - .24) * i / (k - 1)
        M.ledge(o.at(a, d, x - .09), o.at(a, d, x + .09), y - .46, y - .20, deep * .72)
        M.ledge(o.at(a, d, x - .07), o.at(a, d, x + .07), y - .68, y - .46, deep * .36)
    path = [o.at(a, d, u - w / 2, .02), o.at(a, d, u - w / 2, deep), o.at(a, d, u + w / 2, deep), o.at(a, d, u + w / 2, .02)]
    o.balustrade(M, path, y - .02, h=.95, every=2.2, fine=True)


def light(M, a, d, u, w, y0, y1, arch, look, fine) -> None:
    """One window: its panes a little way in, its frame of white stone, and what its age set over it."""
    w = max(.75, round(w * 4) / 4)
    o.opening(M, a, d, u, w, y0, y1, arch, HOLE, frame=.15 if w < 1.1 else .19, proud=.10, sill=False, fine=fine)
    if fine and look == "late":  # a flat ledge, or a little gable, on two scrolls
        M.ledge(o.at(a, d, u - w / 2 - .32), o.at(a, d, u + w / 2 + .32), y1 + .34, y1 + .50, .28)
    elif fine and look == "early":  # a ball where the arch comes to its point
        o.lathe(M, o.at(a, d, u, .10), [(0.0, y1 + .16), (.07, y1 + .22), (.09, y1 + .30), (.05, y1 + .38), (0.0, y1 + .44)], 6, TRIM, crease=3)


def row(M, a, d, u, w, y0, y1, many, arch, look, fine) -> None:
    """Windows arch against arch, a small column between each two; in an old front a band of round holes over them, set in one frame."""
    one = w / many
    clear = max(.75, round((one - .26) * 4) / 4) if one > 1.05 else .75
    top = y1 - (.95 if look == "early" and y1 - y0 > 3.6 else .12)
    if fine:  # the pale field the whole row is cut from
        A, B = o.at(a, d, u - w / 2 - .22, .05), o.at(a, d, u + w / 2 + .22, .05)
        n = o.out(d)
        M.face([(A[0], y0 - .05, A[1]), (B[0], y0 - .05, B[1]), (B[0], y1 + .12, B[1]), (A[0], y1 + .12, A[1])], (n[0], 0.0, n[1]), TRIM)
        o.moulding(M, [o.at(a, d, u - w / 2 - .36), o.at(a, d, u + w / 2 + .36)], [(0, y1 + .10), (.12, y1 + .14), (.20, y1 + .24), (0, y1 + .28)])
        for e in (-1, 1):
            o.strip(M, a, d, u + e * (w / 2 + .29), .14, y0 - .05, y1 + .12, .14)
    for i in range(many):
        o.opening(M, a, d, u - w / 2 + (i + .5) * one, clear, y0, top, arch, HOLE, frame=.10, proud=.09, o=.055 if fine else 0.0, sill=False, fine=fine)
    if fine:
        n = o.out(d)
        for i in range(many + 1):
            x = u - w / 2 + i * one
            r = min(.105, (one - clear) * .42)
            s = top - clear * (.75 if arch == 4 else .5) - .10  # where the arches spring from
            c = o.at(a, d, x, .15)
            o.lathe(M, c, [(r * 1.5, y0), (r * 1.5, y0 + .08), (r, y0 + .16), (r * .88, s - .22), (r * 1.1, s - .20), (r * 1.55, s - .03), (r * 1.55, s)], 8, TRIM, crease=.8)
            if look == "early" and top < y1 - .5 and 0 < i < many:  # the round holes, each with four lobes
                rr = min(.30, one * .30)
                P = lambda X, Y, q: (*(v := o.at(a, d, x + X, q))[:1], Y, v[1])
                cy = y1 - .47
                for lx, ly in ((0, .42), (.42, 0), (0, -.42), (-.42, 0)):
                    M.face([P(lx * rr + rr * .52 * math.cos(t), cy + ly * rr + rr * .52 * math.sin(t), .075) for t in np.linspace(0, o.TAU, 8, endpoint=False)], (n[0], 0, n[1]), IRON)
                T = np.linspace(0, o.TAU, 13)
                for t0, t1 in zip(T, T[1:]):
                    q = [P(math.cos(t) * rr * k, cy + math.sin(t) * rr * k, .13) for t, k in ((t0, 1.02), (t0, 1.30), (t1, 1.30), (t1, 1.02))]
                    M.face(q, (n[0], 0, n[1]), TRIM)


def front(M, j, p, d, L: float, foot: float, ys, ts, ground: float) -> None:
    """Dress one wall, p its left end seen from the water."""
    sea = j.tags["palazzo"][1]
    rng = np.random.default_rng(j.seed + 77)
    pts = [(p[0] + d[0] * L * t, p[1] + d[1] * L * t) for t in ts]
    for a, b, y0, y1 in zip(pts, pts[1:], ys, ys[1:]):
        M.upright(a, b, foot, y0, y1, BLANK, u0=0.0)
    eave = float(min(ys))
    base = max(ground, sea + .55)
    H = eave - base
    look = str(rng.choice(["early", "round", "late"], p=[.42, .33, .25]))
    arch = {"early": 4, "round": 2, "late": 0}[look]
    fine = True
    floors = storeys(H, rng)
    # the middle stands in the middle, or with the narrow ones to one side
    wide = L > 9.5
    many = int(np.clip(round(L * (.36 if wide else .42) / 1.25), 2, 8))
    span = many * float(np.clip(L * .38 / many, 1.05, 1.5))
    mid = L / 2 if wide or rng.random() < .3 else (L - span / 2 - .9 if rng.random() < .5 else span / 2 + .9)
    rooms = []  # where the single windows stand
    for lo, hi in ((0.0, mid - span / 2 - .45), (mid + span / 2 + .45, L)):
        k = int((hi - lo) // 2.3)
        k = min(k, 3)
        rooms += [lo + (hi - lo) * (i + .5) / k + (.18 if lo == 0 else -.18) for i in range(k)]
    # white stone up to where the tide reaches, dark and green below that: the wall's own foot
    stone = float(np.clip(base - sea + (1.5 if look == "late" else .55), .8, 3.2))
    gw = round(float(np.clip(L * .16, 1.5, 2.75)) * 4) / 4  # the gate's width
    trio = L > 13 and look != "early"  # with a smaller one on either side
    gap = gw / 2 + (2.1 if trio else .36)
    o.moulding(M, [o.at(p, d, 0), o.at(p, d, L)], [(.10, foot), (.10, sea + stone), (0, sea + stone)])
    for u0, u1 in ((0.0, mid - gap), (mid + gap, L)):
        if u1 - u0 > .2:
            o.moulding(M, [o.at(p, d, u0), o.at(p, d, u1)], [(.10, sea + stone - .10), (.17, sea + stone - .04), (.17, sea + stone + .04), (0, sea + stone + .08)])
    y = base
    for i, (kind, h) in enumerate(floors):
        top = y + h
        if kind == "gate":
            gh = min(h * .82, gw * 1.75)
            o.opening(M, p, d, mid, gw, base - .1, base + gh, 2 if look != "early" else 4, HOLE, frame=.26, proud=.20, o=.10, sill=False, fine=True)
            for k in range(4):  # steps down into the water
                b = base - .12 - k * .19
                if b > sea - .35:
                    M.ledge(o.at(p, d, mid - gw / 2 - .35 - k * .1), o.at(p, d, mid + gw / 2 + .35 + k * .1), sea - 1.2, b, .42 + k * .34)
            if trio:  # a second and a third gate beside the great one
                for e in (-1, 1):
                    o.opening(M, p, d, mid + e * (gw * .5 + 1.35), 1.0, base - .1, base + gh * .80, arch, HOLE, frame=.18, proud=.14, o=.10, sill=False, fine=True)
            for x in rooms:
                w = 1.0
                if abs(x - mid) > gw / 2 + (2.4 if trio else 1.0):
                    y0 = base + h * .36
                    o.opening(M, p, d, x, w, y0, y0 + min(1.25, h * .34), 0, HOLE, frame=.16, proud=.09, fine=True)
                    if o.afford(M, "grilles", 1, 6):
                        for g in np.linspace(-w * .34, w * .34, 4):
                            M.ledge(o.at(p, d, x + g - .014), o.at(p, d, x + g + .014), y0, y0 + min(1.25, h * .34), .14, kind=IRON, ends=False)
        elif kind == "low":
            hh = min(1.5, h * .52)
            for x in [*rooms, *(mid + (q - (many // 2 - 1) / 2) * span / max(many // 2, 1) for q in range(many // 2))]:
                o.opening(M, p, d, x, 1.0, y + h * .24, y + h * .24 + hh, 0, HOLE, frame=.14, proud=.08, fine=True)
        else:
            y0, y1 = y + (.22 if kind == "noble" else .75), top - h * .17
            y1 = min(y1, y0 + 4.4)
            row(M, p, d, mid, span, y0, y1, many, arch if arch else 2, look if kind == "noble" else "plain", fine)
            if kind == "noble":
                balcony(M, p, d, mid, span + .5, y + .10)
            for x in rooms:
                light(M, p, d, x, float(np.clip(L * .075, .8, 1.25)), y + (.85 if kind == "noble" else .9), y1 - (.95 if look == "early" else .45), arch, look, True)
                M.ledge(o.at(p, d, x - .85), o.at(p, d, x + .85), y + .62, y + .76, .20)
                if kind == "noble" and L > 14 and rng.random() < .35:
                    balcony(M, p, d, x, 1.7, y + .72, .55)
            if look == "late" and L > 9:  # flat columns between the windows
                for x in (.45, L - .45):
                    o.pilaster(M, p, d, x, .55, y + .1, top - .12, .16, rich=False)
        if i < len(floors) - 1:
            o.moulding(M, [o.at(p, d, 0), o.at(p, d, L)], [(0, top - .16), (.07, top - .13), (.11, top - .02), (.18, top + .04), (.18, top + .10), (0, top + .12)])
        y = top
    # corners of white stone in long and short, and the gutter on its little blocks
    if look != "late":
        for e in (0, 1):
            for q in range(int(H / .42)):
                w = .52 if q % 2 else .30
                u0, u1 = (0.0, w) if e == 0 else (L - w, L)
                M.ledge(o.at(p, d, u0), o.at(p, d, u1), base + stone * .2 + q * .42 + .01, min(base + stone * .2 + (q + 1) * .42 - .01, eave - .45), .035, ends=False) if base + stone * .2 + q * .42 + .1 < eave - .5 else None
    o.moulding(M, [o.at(p, d, 0), o.at(p, d, L)], [(0, eave - .42), (.10, eave - .38), (.10, eave - .26), (.42, eave - .20), (.46, eave - .04), (.52, eave + .02), (0, eave + .04)])
    for x in np.arange(.25, L - .1, .62):
        M.ledge(o.at(p, d, x - .08), o.at(p, d, x + .08), eave - .36, eave - .20, .34, ends=True)
    # its poles in the water, and the boats' own path between them
    for q in range(int(rng.integers(2, 6))):
        x = mid + (1 if q % 2 else -1) * (1.7 + .95 * (q // 2) + rng.uniform(-.1, .1))
        if .3 < x < L - .3:
            c = o.at(p, d, x, 2.1 + rng.uniform(-.25, .5))
            if shapely.contains_xy(j.tags["palazzo"][0], *c):
                pole(M, c, sea - 1.6, 1.6 + rng.uniform(2.2, 3.1), int(rng.integers(1 << 20)))
