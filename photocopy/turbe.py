"""An Ottoman tomb: a room of eight sides, or as many as the map draws, in pale stone, two rows of windows, a dome of lead on a low drum, and a porch before its door.
Istanbul's sultans lie in them beside their mosques. Drawn as houses they were blocks of flats with shops."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import ornament as o
from .buildings import BLANK, LEVEL, SHEET, TRIM


def raise_one(j, M, look, rng):
    from . import towers
    near, g = j.near, j.ground
    poly = shapely.make_valid(j.poly.simplify(.35))
    poly = max(getattr(poly, "geoms", [poly]), key=lambda q: q.area)
    ring = np.array(poly.exterior.coords)[:-1]
    if poly.exterior.is_ccw:
        ring = ring[::-1]
    inner = shapely.maximum_inscribed_circle(poly, .2)
    c, R = np.array(inner.coords[0]), inner.length
    told = j.height if j.height and .7 * R < j.height < 3.2 * R else 1.35 * R
    eave = g + float(np.clip(.82 * told, 4.0, 15.0))
    turn = max(((math.atan2(*(q - p)[::-1]), float(np.hypot(*(q - p)))) for p, q in zip(ring, np.roll(ring, -1, 0))), key=lambda t: t[1])[0]
    room = np.array(o.ngon(tuple(c), 1.02 * R / math.cos(math.pi / 8), 8, turn + math.pi / 8))
    cut = shapely.Polygon(room).intersection(poly.buffer(-.2, join_style=2))  # (never out through its porch)
    if cut.geom_type == "Polygon":
        room = np.array(shapely.geometry.polygon.orient(cut, -1).exterior.coords)[:-1]
    if poly.area > 1.18 * shapely.Polygon(room).area:  # the room under the dome stands out over its porch
        _walls(M, ring, g, j.base - .4, g + .56 * (eave - g), near, porch=True)
        _walls(M, room, g, g, eave, near, foot=g + .56 * (eave - g))
    else:
        _walls(M, ring, g, j.base - .4, eave, near)
    r = .86 * R
    n = o.sides_for(r, near)
    o.lathe(M, tuple(c), [(r, eave), (r, eave + .1 * R), (r + .25, eave + .12 * R), (r + .25, eave + .15 * R)], n, TRIM)
    top = eave + .15 * R
    o.lathe(M, tuple(c), o.dome_profile(r + .1, top, .62 * r, 9), n, SHEET)
    if near:
        towers.crescent(M, tuple(c), top + .62 * r - .1, .9, (1.0, 0.0))
    return top + .62 * r, False, False


def _walls(M, ring, g, low, eave, near, porch=False, foot=None):
    """Walls round an outline: a door in the broadest, windows with flat heads below and round ones above; `porch`: the lower row alone; `foot`: where what stands before it ends."""
    o.slab(M, ring, low, eave, BLANK, top=LEVEL)
    o.cornice(M, [tuple(q) for q in ring], eave + .1, .6 if not porch else .4, .5 if not porch else .3, closed=True)
    sides = [(ring[i], ring[(i + 1) % len(ring)] - ring[i]) for i in range(len(ring))]
    broad = max(range(len(sides)), key=lambda i: (round(float(np.hypot(*sides[i][1])) / 2), -i))
    H = eave - g
    for i, (a, v) in enumerate(sides):
        L = float(np.hypot(*v))
        if L < 2.2:
            continue
        d, n = v / L, max(1, round(L / 3.4))
        for q in range(n):
            u, w = (q + .5) * L / n, min(1.25, .42 * L / n)
            if foot is None:
                if i == broad and q == n // 2:
                    o.door(M, a, d, u, min(1.9, .6 * L), g + .3, min(3.4, .62 * H), arch=2, fine=near, y_ground=g)
                elif porch:
                    o.opening(M, a, d, u, 1.3 * w, g + 1.0, g + .8 * H, 2, frame=.2, fine=near)
                else:
                    o.opening(M, a, d, u, w, g + 1.2, g + 1.2 + .24 * H, 0, frame=.2, fine=near)
            if not porch:
                o.opening(M, a, d, u, w, max(g + .55 * H, (foot or 0) + .5), g + .86 * H, 2, frame=.18, fine=near)
        if near and foot is None and not porch:  # a string between the storeys
            o.cornice(M, [tuple(a), tuple(a + v)], g + .47 * H, .22, .14)
