"""Filling stations: a bright flat roof on a few posts, the pumps under it, and the price on a pole by the road.

The map has the roof, and a list of places has the name. Which way the pumps run follows from the roof, and where the sign stands from
the nearest road. Colours are those of the brand, as near as paint comes to them; no brand's badge is copied.
"""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import ornament as o
from .buildings import ACCENT, GLASS, IRON, LAMP, SHEET, TRIM

# (name, the band round the roof, the second colour)
BRANDS = ((r"shell", "#f2c21d", "#c8261f"), (r"chevron", "#1c4f93", "#b9263c"), (r"\bbp\b|arco|q8|petronas", "#157a45", "#e3c72c"), (r"exxon|esso|mobil", "#c5232a", "#1b4a94"), (r"texaco|caltex|conoco|circle k", "#c22a2b", "#2c2c2e"),
          (r"total|repsol|gulf|valero|76", "#d9552b", "#234b8c"), (r"sunoco|\bjet\b|shel?l", "#e3be2a", "#2a4d93"), (r"aral|q1|omv|gazprom", "#1f58a5", "#dfe3e6"), (r"eni|agip|ip\b", "#e2b72b", "#2c2c2e"), (r"cepsa|avia|tamoil", "#c4312c", "#dfe3e6"))
PLAIN = (("#b3302a", "#e8e8e4"), ("#245a94", "#e8e8e4"), ("#2f7a4a", "#e3c72c"), ("#c9762a", "#2c2c2e"))
SEGMENTS = {"0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg"}


def brand(name: str | None, seed: int) -> tuple[str, str]:
    for r, a, b in BRANDS:
        if name and re.search(r, name, re.I):
            return a, b
    return PLAIN[seed % len(PLAIN)]


def find(w, raw, near: list[int], marks: dict) -> None:
    """Of the canopies in `marks`, those that a filling station is listed at become one, with a spot for its sign."""
    from . import surface
    spots = [f for f in w.data["near"].get("place", []) if f.geom.geom_type == "Point" and (f.props.get("basic_category") or "") in ("gas_station", "fueling_station", "truck_gas_station") and (f.props.get("confidence") or 0) > .5]
    can = [i for i in near if marks.get(i, {}).get("what") == "canopy" and 40 < raw[i][1].area < 900]
    if not spots or not can:
        return
    roads = [(s.geom, surface.width_of(s) / 2) for s in w.data["near"].get("segment", []) if s.props.get("class") in surface.CARRIAGE and s.props.get("class") != "service" and not surface.raised(s)]
    all_ = shapely.STRtree([r[1] for r in raw])
    for f in sorted(spots, key=lambda f: -(f.props.get("confidence") or 0)):
        i = min(can, key=lambda i: raw[i][1].distance(f.geom))
        if raw[i][1].distance(f.geom) > 24 or marks[i]["what"] != "canopy":
            continue
        at = None
        if roads:
            c = raw[i][1].centroid
            line, half = min(roads, key=lambda r: r[0].distance(c) - r[1])
            p = line.interpolate(line.project(c))
            d = np.array([c.x - p.x, c.y - p.y])
            l = float(np.hypot(*d))
            if 6 < l < 45:
                along = np.array([-d[1], d[0]]) / l
                for side in (6.0, -6.0, 9.0, -9.0, 0.0):  # to one side of the way in, clear of everything
                    q = np.array([p.x, p.y]) + d / l * (half + 3.6) + along * side
                    if not len(all_.query(shapely.Point(*q).buffer(1.6), predicate="intersects")):
                        at = (*map(float, q), *map(float, d / l))
                        break
        marks[i] = dict(what="filling station", fuel=f.name or "", sign=at)


def _digits(M, text: str, c, d, u, y: float, h: float) -> None:
    """Figures as a price board has them, seven strokes to a digit, centred on c. d runs to the reader's right, u to the reader."""
    w, t, gap = .52 * h, .13 * h, .22 * h
    long = sum(gap * .9 if ch == "." else w + gap for ch in text) - gap
    x = -long / 2
    put = lambda px, py, a, b: M.box((c[0] + d[0] * px + u[0] * .02, c[1] + d[1] * px + u[1] * .02), d, (a, .02), y + py - b, y + py + b, IRON)
    for ch in text:
        if ch == ".":
            put(x + .5 * t, -.5 * h + .5 * t, .5 * t, .5 * t)
            x += gap * .9
            continue
        for s in SEGMENTS[ch]:
            px, py, a, b = {"a": (w / 2, h / 2 - t / 2, w / 2, t / 2), "g": (w / 2, 0, w / 2, t / 2), "d": (w / 2, -h / 2 + t / 2, w / 2, t / 2), "f": (t / 2, h / 4, t / 2, h / 4), "e": (t / 2, -h / 4, t / 2, h / 4),
                            "b": (w - t / 2, h / 4, t / 2, h / 4), "c": (w - t / 2, -h / 4, t / 2, h / 4)}[s]
            put(x + px, py, a, b)
        x += w + gap


def _sign(M, x: float, z: float, back, g: float, rng, small: bool) -> None:
    """The board stands across the kerb, so that both ways of traffic read it."""
    u = np.array([-back[1], back[0]])
    d = np.array(back)
    H, W = (4.4, .85) if small else (6.4, 1.15)
    for s in (-1, 1):
        M.box((x + d[0] * s * (W - .1), z + d[1] * s * (W - .1)), tuple(d), (.08, .08), g - .2, g + H, SHEET)
    M.box((x, z), tuple(d), (W, .14), g + H - 1.35, g + H, ACCENT)
    M.box((x, z), tuple(d), (W - .05, .12), g + H - 1.4 - .62 * 3, g + H - 1.4, TRIM)
    base = rng.uniform(1.2, 1.9) if not small else rng.uniform(3.2, 4.9)
    for k in range(3):
        y = g + H - 1.4 - .62 * (k + .5)
        text = f"{base + .2 * k:.2f}"
        for s in (1, -1):
            way = u * s
            _digits(M, text, (x + way[0] * .125, z + way[1] * .125), (-way[1] * -1, way[0] * -1), way, y, .4)


def _pump(M, c, d, g: float) -> None:
    n = (-d[1], d[0])
    M.box(c, d, (.42, .26), g + .15, g + 1.62, SHEET)
    M.box(c, d, (.45, .29), g + 1.62, g + 2.0, ACCENT)
    M.box(c, d, (.45, .29), g + .15, g + .42, IRON)
    for s in (1, -1):
        q = (c[0] + n[0] * s * .27, c[1] + n[1] * s * .27)
        M.box(q, d, (.24, .015), g + 1.18, g + 1.5, GLASS)
        for t in (-.36, .36):  # the nozzles in their holsters, and a hose from each
            a = np.array([c[0] + d[0] * t + n[0] * s * .29, c[1] + d[1] * t + n[1] * s * .29])
            M.box(tuple(a), d, (.045, .05), g + .85, g + 1.15, IRON)
            b = a + np.array(n) * s * .16
            for (p, y0), (q2, y1) in (((a, 1.0), (b, .45)), ((b, .45), (a * .5 + np.array([c[0] + d[0] * t * .5, c[1] + d[1] * t * .5]) * .5 + np.array(n) * s * .13, 1.5))):
                e = np.array(q2) - np.array(p)
                m = (np.array(p) + np.array(q2)) / 2
                M.box(tuple(m), d, (.02, max(abs(float(e @ n)) / 2, .02)), g + min(y0, y1), g + max(y0, y1), IRON)


def filling_station(j, M, look, rng):
    from . import masses as ms
    from . import roofs
    from .towers import mapped
    g, p = j.ground, j.poly.simplify(.2)
    H = float(np.clip(mapped(j) or 5.2, 4.6, 6.6))
    deep = .95 if p.area > 90 else .7
    q = ms.corners(p)
    o.moulding(M, q, [(0, g + H - deep), (0, g + H)], True)
    o.moulding(M, q, [(.05, g + H - deep * .72), (.05, g + H - deep * .24)], True, kind=ACCENT)
    for v in roofs.triangles(p):
        M.level([tuple(x) for x in v], g + H - .08, TRIM)
        M.level([tuple(x) for x in v], g + H - deep, TRIM, up=False)
    ang, L, W = roofs.principal(p)[:3]
    if L < W:
        ang, L, W = ang + math.pi / 2, W, L
    c, d = np.array(p.centroid.coords[0]), np.array([math.cos(ang), math.sin(ang)])
    n = np.array([-d[1], d[0]])
    inn = p.buffer(-1.2)
    rows = [0.0] if W < 9.5 else [-W / 4, W / 4] if W < 20 else [-W / 3, 0, W / 3]
    k = max(1, round(L / 7.5))
    for r in rows:
        for i in range(k):
            a = c + n * r + d * (i - (k - 1) / 2) * L / k
            if not inn.contains(shapely.Point(*a)):
                continue
            M.box(tuple(a), tuple(d), (min(2.5, .42 * L / k), .55), g - .3, g + .15, TRIM)
            for s in ((-1.05, 1.05) if L / k > 5 else (0,)):
                _pump(M, tuple(a + d * s), tuple(d), g)
            M.box(tuple(a), tuple(d), (.17, .17), g, g + H - deep + .05, SHEET)
            for s in (-1, 1):  # lamps let into the ceiling
                for t in (-1, 1):
                    b = a + n * s * min(1.9, W / 5) + d * t * L / k / 4
                    if inn.contains(shapely.Point(*b)):
                        M.box(tuple(b), tuple(d), (.3, .3), g + H - deep - .04, g + H - deep + .02, LAMP, under=True)
    if s := j.tags.get("sign"):
        _sign(M, s[0], s[1], s[2:], g, rng, j.where in ("sf", "nyc", "us_west", "us_east", "mountain"))
    return g + H, False, True
