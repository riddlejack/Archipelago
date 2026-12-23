"""The dress of towers from before 1945: a base of pale stone under a cornice, a plain shaft, and a head with order to it.

facades.py knows their colours and windows (KINDS). `suit` gives such a building its stone base and round-headed top floor, which the
page's wall shader draws; `front` puts what stands out from each wall into the mesh: cornices over the base and under the head,
pilasters and little arches between them, strips up the corners, and on a tower of the 1930s the piers that rise past the parapet."""

from __future__ import annotations

from dataclasses import replace

import numpy as np

KINDS = {"prewar tower", "deco tower"}
LEAST = 26.0  # metres high


def _lines(tall: float, g) -> tuple[float, float]:
    """Where the base ends and where the head begins, both at a floor, on a tower that is `tall`."""
    foot = g.first + (0 if tall < 34 else 1 if tall < 55 else 2) * g.storey
    head = g.first + (g.floors - (1 if tall < 34 else 2 if tall < 80 else 3)) * g.storey
    return foot, head


def suit(j) -> None:
    f = j.family
    if f.name not in KINDS or j.height < LEAST or f.told or j.min_height:
        return
    from .buildings import storeys
    g = storeys(f, j.ground, j.ground + j.height, max(f.cornice[1], .2), j.floors)
    if g.floors < 6:
        return
    deco = f.name == "deco tower"
    foot, _ = _lines(j.height, g)
    j.family = replace(f, dado=(round(foot - j.ground - .1, 1),), arched=0 if deco or j.seed % 3 == 0 else 1)


def front(M, p, d, L: float, g, n: int, j, street: bool, whole: bool = True) -> None:
    """One wall. `whole`: it stands on the ground, and has a base."""
    from .buildings import BLANK, TRIM
    f = j.family
    if f.name not in KINDS or f.told or not f.dado or g.floors < 2 or n < 2 or L < 5:
        return
    deco, nx, nz, bw = f.name == "deco tower", -d[1], d[0], L / n
    at = lambda u, o: (p[0] + d[0] * u + nx * o, p[1] + d[1] * u + nz * o)
    q = at(L, 0)
    foot, head = j.ground + f.dado[0] + .1, _lines(j.height, g)[1]  # every wall has its base as high, whatever step of the tower it climbs to
    top = g.top + max(f.cornice[1], .2)

    def post(u, w, o, y0, y1, kind=BLANK):
        M.box(at(u, o / 2 - .1), d, (w / 2, o / 2 + .1), y0, y1, kind)

    if whole and foot + 1 < top:  # architrave, frieze and corona over the base
        for a, b, o in ((-.62, -.44, .12), (-.44, -.12, .20), (-.12, .12, .46), (.12, .20, .52)):
            M.ledge(p, q, foot + a, foot + b, o)
        if street and bw > 1.7:  # the base's own piers
            for i in range(n + 1):
                post(min(max(i * bw, .32), L - .32), .5, .16, j.ground + .2, foot - .62, TRIM)
    if whole and head < foot + g.storey:
        return
    if deco:
        every = max(1, f.every[j.seed % len(f.every)])
        for i in range(n + 1):
            k = min(i, n - i)
            if k % every and i != n - i:
                continue
            u, end = min(max(i * bw, f.pier), L - f.pier), k == 0
            up = 1.9 if end else 1.25 if k % (2 * every) == 0 else .7
            post(u, 2 * f.pier + (.3 if end else 0), .34, foot + .2 if end else head, top + up * .8)
            post(u, 2 * f.pier + (.5 if end else .16), .42, top + up * .8, top + up, TRIM)
        M.ledge(p, q, head - .5, head - .2, .10)
        for y in (top - .55, top - .25):  # two thin lines round the parapet
            M.ledge(p, q, y, y + .12, .12)
        return
    for u in (.45, L - .45):  # the corners stand out a brick or two
        post(u, .9, .13, foot + .2 if whole else g.ground, head - .5)
    for a, b, o in ((-.50, -.34, .10), (-.34, -.06, .16), (-.06, .16, .38), (.16, .24, .44)):
        M.ledge(p, q, head + a, head + b, o)
    if bw > 1.7 and bw - f.ww > .7:
        for i in range(n + 1):
            u = min(max(i * bw, .26), L - .26)
            y1 = top - f.cornice[1] - .05
            post(u, .40, .20, head + .24, y1, TRIM)
            post(u, .56, .28, head + .24, head + .60, TRIM)
            post(u, .56, .30, y1 - .34, y1, TRIM)
    if f.cornice[0] > .3 and L < 90:  # brackets under the great cornice
        for u in np.arange(.3, L - .2, max(.62, L / 120)):
            M.box(at(float(u), f.cornice[0] * .32), d, (.11, f.cornice[0] * .32), top - f.cornice[1] * .62, top - f.cornice[1] * .30, TRIM, under=True)


def corners(M, j, blocks) -> None:
    """On each step of the tower's top, urns or little obelisks at its corners."""
    from . import ornament as o
    from .buildings import FLAT, TRIM
    f = j.family
    if f.name not in KINDS or j.height < 34 or j.seed % 5 < 2:
        return
    for b in blocks:
        if b.kind != FLAT or b.poly.area < 40:
            continue
        ring = np.asarray(b.poly.simplify(.5).exterior.coords)[:-1, :2]
        if len(ring) > 10:
            continue
        c = np.array(b.poly.centroid.coords[0])
        for v in ring:
            w = v + (c - v) / max(np.hypot(*(c - v)), 1e-6) * .55
            y = float(b.top(*v)) + (.9 if f.cornice[1] > .45 else .45)
            if f.name == "deco tower":
                M.box(tuple(w), (1, 0), (.45, .45), y - .2, y + 1.3, TRIM)
                o.pinnacle(M, tuple(w), (1, 0), .6, y + 1.3, 1.8, TRIM)
            else:
                M.box(tuple(w), (1, 0), (.4, .4), y - .2, y + .8, TRIM)
                o.finial(M, tuple(w), y + .8, 1.5)
