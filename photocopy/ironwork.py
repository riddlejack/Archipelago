"""Open ironwork in three words, for whatever the great age of iron left standing: the Eiffel Tower and its children in Tokyo, Blackpool and
Prague, radio masts, gasholders, station halls, piers and big wheels. Every piece is a member (kit.py), which the page draws no thinner
than a pixel and as faint as it is thin, so that a tower miles off is a veil one sees the sky through and never a solid spike.

    truss   a shaft or a leg: `rings` [[height, across, deep, x, z], ...] from the bottom up, bent on smoothly between them, in so many `panels`, each about as
            tall for its breadth as the next. A post at every corner, `post` wide (or [foot, top]); between the posts on all four sides rails and braces
            `web` wide (or [foot, top]), `brace` star (a cross, and through its middle a rail and an upright), x, z or none, in so many `columns` side by side.
            "inner": true ties the four sides across the hollow
    girder  a flat web between four `corners` [[x, y, z], ...], from the lower left one round by the right: a `rim`, and `fields` [along, up] parted by uprights,
            each with a `brace`: xx (two crosses through one another), x, z, star or none, `web` wide
    arch    a ring of iron in the upright plane that faces the front: the middle of its circle `at` [x, y, z], `radius` of its inner edge, `half` degrees to
            each side of its crown, `ring` thick, in `cells` filled by a `brace`: fan (rays under a small bow), x, z or none. `deep` puts the same ring once more so many
            metres behind it, and braces between. `lean`: how far its plane falls back for each metre up. `spandrel` [height, half its breadth there, half its breadth
            where it meets the ring] fills the corners over it with a plate up to a level beam, pierced by so many `loops` to each side

"sort" is how the braces are made: laced (the rule), open, rolled or box; `rim` and `post` are always riveted boxes.
"""

from __future__ import annotations

import math

import numpy as np
import shapely
from scipy.interpolate import PchipInterpolator

from . import kit as K
from .buildings import BLANK

WORDS = ("truss", "girder", "arch")
SORTS = {"laced": K.LACED, "open": K.OPEN, "rolled": K.ROLLED, "box": K.BOX}


def words(number, several, among, colour, size) -> dict[str, tuple[dict, dict]]:
    from .earth import No
    far, up = number(-400, 400), number(-30, 850)
    at3 = several(far, up, far)

    def ends(v):
        """One breadth, or one at the foot and one at the top."""
        return several(size(6), size(6))(v) if isinstance(v, list) else size(6)(v)

    def rings(v):
        if not isinstance(v, list) or not 2 <= len(v) <= 40:
            raise No("is a list of 2 to 40 rings")
        for q in v:
            if not isinstance(q, list) or len(q) not in (3, 5):
                raise No("has rings of a height, across and deep, and may add x and z")
            for k, w in zip((up, number(.05, 400), number(.05, 400), far, far), q):
                k(w)
        if any(b[0] - a[0] < .01 for a, b in zip(v, v[1:])):
            raise No("has to rise from ring to ring")
        return v

    def corners(v):
        if not isinstance(v, list) or len(v) != 4:
            raise No("is a list of 4 points")
        return [at3(q) for q in v]

    def yes(v):
        if not isinstance(v, bool):
            raise No("is true or false")
        return v
    sort = among(*SORTS)
    return {
        "truss": ({"rings": rings, "panels": number(1, 80, True), "post": ends, "web": ends}, {"brace": among("star", "x", "z", "none"), "columns": number(1, 6, True), "inner": yes, "sort": sort}),
        "girder": ({"corners": corners, "fields": several(number(1, 120, True), number(1, 12, True)), "rim": size(6), "web": size(6)}, {"brace": among("xx", "x", "z", "star", "none"), "deep": size(6), "sort": sort}),
        "arch": ({"radius": size(200), "half": number(5, 180), "ring": size(20), "cells": number(2, 120, True), "rim": size(6), "web": size(6)},
                 {"at": at3, "brace": among("fan", "x", "z", "none"), "deep": size(60), "lean": number(-3, 3), "spandrel": several(up, size(), size()), "loops": number(0, 20, True), "sort": sort}),
    }


def _pair(v) -> tuple[float, float]:
    return (float(v[0]), float(v[1])) if isinstance(v, list) else (float(v), float(v))


def _fill(put, a0: float, a1: float, b0: float, b1: float, brace: str) -> list:
    """The braces of one field, as pairs of points; `put` takes how far along it and how far up."""
    P = lambda s, t: put(a0 + (a1 - a0) * s, b0 + (b1 - b0) * t)
    if brace == "none":
        return []
    if brace == "z":
        return [(P(0, 0), P(1, 1))]
    out = [(P(0, 0), P(1, 1)), (P(1, 0), P(0, 1))]
    if brace == "star":
        out += [(P(0, .5), P(1, .5)), (P(.5, 0), P(.5, 1))]
    if brace == "xx":
        out += [(P(0, .5), P(.5, 1)), (P(.5, 0), P(1, .5)), (P(1, .5), P(.5, 1)), (P(.5, 0), P(0, .5))]
    return out


def truss(M: K.Kit, p: dict) -> tuple[float, float]:
    R = np.array([[*q, 0, 0][:5] for q in p["rings"]], float)
    at = PchipInterpolator(R[:, 0], R[:, 1:]) if len(R) > 2 else lambda y: R[0, 1:] + (R[1, 1:] - R[0, 1:]) * ((np.asarray(y, float) - R[0, 0]) / (R[1, 0] - R[0, 0]))[..., None]
    n, many = int(p["panels"]), int(p.get("columns", 1))
    fine = np.linspace(R[0, 0], R[-1, 0], 400)
    wide = np.maximum(np.array([at(y) for y in fine])[:, :2].max(1) / many, .05)
    count = np.concatenate([[0], np.cumsum(np.diff(fine) * (1 / wide[1:] + 1 / wide[:-1]) / 2)])
    Y = np.interp(np.linspace(0, count[-1], n + 1), count, fine)
    size = lambda v, y: (lambda e: e[0] + (e[1] - e[0]) * (y - Y[0]) / (Y[-1] - Y[0]))(_pair(v))
    sort, brace = SORTS[p.get("sort", "laced")], p.get("brace", "x")
    box = np.array([(-.5, .5), (.5, .5), (.5, -.5), (-.5, -.5)])  # front left, then round

    def corner(k, y):
        a, d, x, z = at(y)
        w = size(p["post"], y)
        return np.array([x + box[k][0] * max(a - w, .01), y, z + box[k][1] * max(d - w, .01)])
    for y0, y1 in zip(Y, Y[1:]):
        w, web = size(p["post"], (y0 + y1) / 2), size(p["web"], (y0 + y1) / 2)
        for k in range(4):
            M.bar(corner(k, y0), corner(k, y1), w, w, K.BOX, BLANK, up=(0, 0, 1))
            a0, b0, a1, b1 = corner(k, y0), corner((k + 1) % 4, y0), corner(k, y1), corner((k + 1) % 4, y1)
            put = lambda s, t: (a0 + (b0 - a0) * s) * (1 - t) + (a1 + (b1 - a1) * s) * t
            out = np.cross(b0 - a0, a1 - a0)
            for a, b in [(a1, b1), *([(a0, b0)] if y0 == Y[0] else []), *((put(c / many, 0), put(c / many, 1)) for c in range(1, many))]:
                M.bar(a, b, web, web, K.BOX if many > 1 and a[1] != b[1] else sort, BLANK, up=out)
            for c in range(many):
                for a, b in _fill(put, c / many, (c + 1) / many, 0, 1, brace):
                    M.bar(a, b, web * .9, web * .8, sort, BLANK, up=out)
        if p.get("inner"):
            for y in (y1, (y0 + y1) / 2):
                for k in (0, 1):
                    M.bar(corner(k, y), corner(k + 2, y), web * .7, web * .7, sort, BLANK)
            for k in (0, 1):
                M.bar(corner(k, y0), corner(k + 2, y1), web * .6, web * .6, sort, BLANK)
    return float(R[0, 3]), float(R[0, 4])


def girder(M: K.Kit, p: dict) -> tuple[float, float]:
    C = np.array(p["corners"], float)
    put = lambda s, t: (C[0] + (C[1] - C[0]) * s) * (1 - t) + (C[3] + (C[2] - C[3]) * s) * t
    out = np.cross(C[1] - C[0], C[3] - C[0])
    if np.linalg.norm(out) < 1e-6:
        out = np.cross(C[2] - C[3], C[3] - C[0])
    n, m = (int(v) for v in p["fields"])
    rim, web, brace, sort = float(p["rim"]), float(p["web"]), p.get("brace", "x"), SORTS[p.get("sort", "rolled")]
    deep = float(p.get("deep", rim))
    for k in range(4):
        M.bar(C[k], C[(k + 1) % 4], rim, deep, K.BOX, BLANK, up=out)
    for i in range(1, n):
        M.bar(put(i / n, 0), put(i / n, 1), web * 1.3, deep * .8, sort, BLANK, up=out)
    for j in range(1, m):
        M.bar(put(0, j / m), put(1, j / m), web * 1.3, deep * .8, sort, BLANK, up=out)
    for i in range(n):
        for j in range(m):
            for e, (a, b) in enumerate(_fill(put, i / n, (i + 1) / n, j / m, (j + 1) / m, brace)):
                M.bar(a, b, web, deep * (.55 + .02 * (e % 2)), sort, BLANK, up=out)
    c = C.mean(0)
    return float(c[0]), float(c[2])


def arch(M: K.Kit, p: dict) -> tuple[float, float]:
    x0, y0, z0 = (float(v) for v in p.get("at", (0, 0, 0)))
    r, t, half, lean, n = float(p["radius"]), float(p["ring"]), math.radians(float(p["half"])), float(p.get("lean", 0)), int(p["cells"])
    rim, web, brace, sort, deep = float(p["rim"]), float(p["web"]), p.get("brace", "fan"), SORTS[p.get("sort", "rolled")], float(p.get("deep", 0))
    out = np.array([0, lean, 1.0]) / math.hypot(1, lean)

    def on(a, q, back=0.0):
        """A point of the ring: `a` from the crown to the right, `q` of its thickness out."""
        h = (r + t * q) * math.cos(a)
        return np.array([x0 + (r + t * q) * math.sin(a), y0 + h, z0 - lean * h - back])
    A = np.linspace(-half, half, n + 1)
    for back in (0.0, deep) if deep else (0.0,):
        for a, b in zip(A, A[1:]):
            for q in (0, 1):
                M.bar(on(a, q, back), on(b, q, back), rim, rim * 1.4, K.BOX, BLANK, up=out)
            put = lambda s, v: on(a + (b - a) * s, v, back)
            if brace == "fan" and not back:
                foot = put(.5, .06)
                for s, v in ((.1, .42), (.2, .74), (.5, .92), (.8, .74), (.9, .42)):
                    M.bar(foot, put(s, v), web, web, sort, BLANK, up=out)
                bow = [put(.5 - .41 * math.cos(k), .30 + .62 * math.sin(k)) for k in np.linspace(0, math.pi, 7)]
                for c, d in zip(bow, bow[1:]):
                    M.bar(c, d, web * .8, web, K.BOX, BLANK, up=out)
            elif brace != "fan" or back:
                for c, d in _fill(put, 0, 1, 0, 1, "x" if brace == "fan" else brace):
                    M.bar(c, d, web, web, sort, BLANK, up=out)
        for a in A:
            M.bar(on(a, 0, back), on(a, 1, back), web * 1.6, rim, K.BOX, BLANK, up=out)
    if deep:
        for i, a in enumerate(A):
            for q in (0, 1):
                M.bar(on(a, q), on(a, q, deep), rim * .8, rim * .8, K.BOX, BLANK)
        for a, b in zip(A, A[1:]):  # the soffit
            M.bar(on(a, 0), on(b, 0, deep), web * 1.4, web, sort, BLANK)
            M.bar(on(b, 0), on(a, 0, deep), web * 1.4, web, sort, BLANK)
    if p.get("spandrel"):
        _spandrel(M, p, r + t, half, lambda x, h, s: (x0 + x, h, z0 - lean * (h - y0) + s), y0)
    return x0, z0


def _spandrel(M: K.Kit, p: dict, R: float, half: float, put, y0: float) -> None:
    from .things import _slab
    top, wide, foot = (float(v) for v in p["spandrel"])
    over = min(math.asin(min(foot / R, 1)), half)
    bow = [(R * math.sin(a), y0 + R * math.cos(a)) for a in np.linspace(-over, over, 61)]
    plate = shapely.Polygon([*bow, (wide, top), (-wide, top)])
    if not plate.is_valid:
        plate = max(shapely.get_parts(shapely.make_valid(plate)), key=lambda g: g.area)
    n, web, holes = int(p.get("loops", 0)), float(p["web"]), []
    if n:
        step = over / n
        for side in (-1, 1):
            for i in range(n):
                a, w = side * step * (i + .5), .37 * step * R
                way = np.array([math.sin(a), math.cos(a)])
                foot_ = R + .45 + w
                line = shapely.LineString([(way[0] * foot_, y0 + way[1] * foot_), (way[0] * (R + 60), y0 + way[1] * (R + 60))])
                line = line.intersection(plate.buffer(-(w + max(1.6 * web, .3))))
                if not line.is_empty and line.geom_type == "LineString":
                    holes.append(line.buffer(w, quad_segs=5))
    thick = float(p["rim"]) * .6
    for g in shapely.get_parts(plate.difference(shapely.union_all(holes)) if holes else plate):
        if g.geom_type == "Polygon":
            _slab(M, g, put, thick, 0)


def build(M: K.Kit, p: dict) -> tuple[float, float]:
    return {"truss": truss, "girder": girder, "arch": arch}[p["is"]](M, p)
