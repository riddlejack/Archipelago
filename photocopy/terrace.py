"""The marble terraces that the great halls of China stand on: each step a moulded plinth with a rail of carved posts along its edge and a spout under every
post, and between the rails the flights of stairs, the middle one parted by a sloping slab with the Emperor's dragons on it. The map gives the outline and
height of each step and a leaning plane for each stair; how these are built is the same from Peking to Hue."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import ornament as o
from .ornament import TRIM

EVERY = 1.75  # metres from post to post
POST, RAIL = 1.3, .95
RISER, TREAD = .165, .34


def _turned(p) -> list[tuple]:
    """An outline the way walls run, left to right seen from outside."""
    p = [tuple(map(float, v)) for v in p]
    p = p[:-1] if math.dist(p[0], p[-1]) < 1e-6 else p
    a = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
    return p if a < 0 else p[::-1]


def _post(M, c, d, y: float, fine: bool) -> None:
    M.box(c, d, (.13, .13), y, y + (.98 if fine else POST))
    if fine:
        o.lathe(M, c, [(.09, y + .98), (.135, y + 1.03), (.135, y + 1.26), (.07, y + POST + .03), (0, y + POST + .05)], 7, TRIM, crease=.9)


def _panel(M, a, b, ya: float, yb: float) -> None:
    """Between two posts, on the level or down a stair: a slab, a gap, and a rail over it that one short vase holds up in the middle."""
    dx, dz = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dz)
    if L < .5:
        return
    n = (-dz / L, dx / L)
    at = lambda s, t: (a[0] + dx * s + n[0] * t, a[1] + dz * s + n[1] * t)
    y = lambda s, h: ya + (yb - ya) * s + h
    for half, lo, hi in ((.05, .06, .56), (.085, .8, RAIL)):
        p, q, r, s = at(0, half), at(1, half), at(1, -half), at(0, -half)
        M.upright(p, q, y(0, lo), y(0, hi), y(1, hi), TRIM, y0b=y(1, lo))
        M.upright(r, s, y(1, lo), y(1, hi), y(0, hi), TRIM, y0b=y(0, lo))
        o.pane(M, [(v[0], y(k, hi), v[1]) for v, k in ((p, 0), (q, 1), (r, 1), (s, 0))], TRIM, (p[0], y(0, -50), p[1]))
    M.box(at(.5, 0), (dx / L, dz / L), (.12, .06), y(.5, .5), y(.5, .84), top=TRIM)


def _rail(M, path, y0: float, y1: float, fine: bool, off=None, spout: float = 0.0) -> None:
    """Posts and panels along a line, and nothing where `off`, the mouth of a stair, lies."""
    p = np.asarray(path, float)
    for a, b, ya, yb in zip(p, p[1:], np.linspace(y0, y1, len(p)), np.linspace(y0, y1, len(p))[1:]):
        L = float(np.hypot(*(b - a)))
        if L < .3:
            continue
        n, d = max(round(L / EVERY), 1), (b - a) / L
        at = a + (b - a) * np.linspace(0, 1, n + 1)[:, None]
        h = np.linspace(ya, yb, n + 1)
        open_ = np.zeros(n + 1, bool) if off is None else shapely.contains_xy(off, *at.T)
        for i in range(n + 1):
            if open_[i] or i == n and len(p) > 2:
                continue
            _post(M, at[i], d, float(h[i]), fine)
            if spout:  # the dragon's head that lets the rain out
                out = np.array([-d[1], d[0]])
                M.box(at[i] + out * (spout + .3), out, (.42, .13), float(h[i]) - .52, float(h[i]) - .22, under=True)
        for i in range(n):
            if not (open_[i] or open_[i + 1]) and not (off is not None and off.contains(shapely.Point((at[i] + at[i + 1]) / 2))):
                _panel(M, at[i], at[i + 1], float(h[i]), float(h[i + 1]))


def flights(ramp, steps: list[tuple], high: float) -> list[tuple]:
    """A stair of the map, one leaning plane over all steps, as flights with landings between them: [(foot, head, half its width, low, high)], x and z."""
    r = shapely.get_coordinates(shapely.minimum_rotated_rectangle(ramp))[:4, :2]
    if len(r) < 4:
        return []
    c, best = r.mean(0), None
    for a, b in ((r[1] - r[0], r[2] - r[1]), (r[2] - r[1], r[1] - r[0])):
        for s in (1, -1):  # up is where it enters the step it leads to
            e = s * a / max(np.hypot(*a), 1e-6)
            half = np.hypot(*a) / 2
            head, foot = c + e * half, c - e * half
            top = [q for h, q in steps if h > high - .7]
            near = min((q.distance(shapely.Point(head)) for q in top), default=99) - min((q.distance(shapely.Point(foot)) for q in top), default=99)
            if best is None or near < best[0] - .01:
                best = near, e, half, np.hypot(*b) / 2
    _, e, half, wide = best
    t = np.linspace(-half, half, 121)
    line = c + e * t[:, None]
    at = np.zeros(len(t))
    for h, q in steps:
        if h <= high + .3:
            at = np.where(shapely.contains_xy(q.buffer(.05), *line.T), np.maximum(at, h), at)
    out, low, start = [], float(at[0]), -half
    for h in sorted({float(h) for h, _ in steps if low + .3 < h <= high + .3}):
        inside = np.flatnonzero(at >= h - .01)
        end = float(t[inside[0]]) if len(inside) else half
        long = min((h - low) * TREAD / RISER, max(end - start, 1.2))
        out.append((c + e * (end - long), c + e * end, wide, low, h))
        low, start = h, end
    return out


def _flight(M, foot, head, half: float, low: float, high: float, fine: bool, carved: bool) -> None:
    run = head - foot
    L = float(np.hypot(*run))
    e = run / L
    s = np.array([-e[1], e[0]])
    n = max(int(round((high - low) / RISER)), 1)
    cheek = min(.34, .3 * half)
    band = half * .34 if carved and half > 2.6 else 0.0
    spans = [(-half + cheek, -band), (band, half - cheek)] if band else [(-half + cheek, half - cheek)]
    P = lambda d, t: tuple(foot + e * d + s * t)
    y = lambda k: low + (high - low) * k / n
    for k in range(n):
        for a, b in spans:
            p, q = P(L * k / n, a), P(L * k / n, b)
            o.marble(M, [(p[0], y(k), p[1]), (q[0], y(k), q[1]), (q[0], y(k + 1), q[1]), (p[0], y(k + 1), p[1])], (-e[0], 0.0, -e[1]), 0)
            M.level([P(L * k / n, a), P(L * k / n, b), P(L * (k + 1) / n, b), P(L * (k + 1) / n, a)], y(k + 1), TRIM)
    lift = (high - low) / n
    slabs = [(-half, -half + cheek, lift + .06), (half - cheek, half, lift + .06)] + ([(-band, band, lift + .1)] if band else [])
    for a, b, up in slabs:  # the cheeks, and the carved slab in the middle
        q = [(*P(0, a), low + up), (*P(0, b), low + up), (*P(L, b), high + .02), (*P(L, a), high + .02)]
        if band and a == -band:
            slope = math.hypot(L, high - low)
            o.marble(M, [(v[0], v[2], v[1]) for v in q], (-e[0] * (high - low) / slope, L / slope, -e[1] * (high - low) / slope), 3)
        else:
            o.pane(M, [(v[0], v[2], v[1]) for v in q], TRIM, (q[0][0], low - 60, q[0][1]))
        M.upright(P(0, a), P(0, b), low - .3, low + up, low + up, TRIM)
        M.upright(P(L, a), P(0, a), low - .3, high + .02, low + up, TRIM)
        M.upright(P(0, b), P(L, b), low - .3, low + up, high + .02, TRIM)
    for t in (-half + cheek / 2, half - cheek / 2):
        _rail(M, [P(0, t), P(L, t)], low + lift + .06, high + .02, fine)


def build(M, hall: dict, g: float, y0: float, near: bool) -> None:
    steps = [(h, q) for h, b in hall["steps"] for q in getattr(b, "geoms", [b]) if q.area > 60]
    stairs = [(h, b, flights(b, steps, h)) for h, b in hall["ramps"]]
    broad = max((min(np.ptp(shapely.get_coordinates(shapely.minimum_rotated_rectangle(b)), 0)) for _, b, _ in stairs), default=0)
    mouth = shapely.union_all([shapely.LineString([a - (b - a) * .1, b + (b - a) * .1]).buffer(w + .05, cap_style="flat") for _, _, f in stairs for a, b, w, _, _ in f]) if stairs else None
    if mouth is not None:
        shapely.prepare(mouth)
    for h, q in steps:
        P = _turned(q.simplify(.15).exterior.coords)
        below = max((k for k, b in steps if k < h - .3 and b.intersection(q).area > .5 * q.area), default=0.0)
        foot = y0 if below == 0 else g + below - .3
        for a, b in zip(P, P[1:] + P[:1]):
            if (L := math.dist(a, b)) > .05:
                o.marble(M, [(a[0], foot, a[1]), (b[0], foot, b[1]), (b[0], g + h, b[1]), (a[0], g + h, a[1])], (-(b[1] - a[1]) / L, 0.0, (b[0] - a[0]) / L))
        M.level(P, g + h, TRIM)
        if not near or h - below < .8:
            continue
        lo, hi = g + below, g + h
        o.moulding(M, P, [(.3, lo - .3), (.3, lo + .32), (.2, lo + .4), (.12, lo + .55), (0, lo + .6)], True)
        o.moulding(M, P, [(0, hi - .55), (.1, hi - .5), (.17, hi - .36), (.26, hi - .3), (.26, hi), (0, hi)], True)
        if q.area > 300:
            L = q.exterior.length
            fine = L < 1400 and o.afford(M, "terrace posts", int(L / EVERY), 1500)
            inner = np.array(P) - o.mitre(P, True) * .02
            _rail(M, [*inner, inner[0]], hi, hi, fine, mouth, spout=.1)
    for h, b, f in stairs:
        w = min(np.ptp(shapely.get_coordinates(shapely.minimum_rotated_rectangle(b)), 0))
        for a, c, half, low, high in f:
            _flight(M, a, c, half, g + low, g + high, near, w > .8 * broad)
