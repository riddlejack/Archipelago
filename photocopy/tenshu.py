"""The great keeps of Japan: white floors under sweeping roofs, each smaller than the one below, on a foot of dry stone that curves outward.

A European castle's teeth and arrow slits stand on none of them. What the map gives is an outline, now and then a height and a number of floors; the rest is
the common plan of the twelve that still stand (Himeji, Matsumoto, Hikone, Inuyama ...): the stone foot a fifth to a third of the height, a roof to every floor
or two, and gables on the slopes, by turns on the long and on the short side."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import masses as ms
from . import ornament as o
from .masses import gable
from .ornament import ACCENT, BLANK, GILT, IRON, TIMBER, TRIM


def height(poly) -> float:
    """What a keep of that outline stands to, foot and all: Matsumoto's 585 m² carry 29 m, Hikone's 340 carry 21."""
    return round(float(np.clip(1.2 * math.sqrt(poly.area), 12, 50)), 1)


def tiers(H: float, floors: int | None) -> int:
    """How many roofs lie one above another."""
    return int(np.clip(round((H * .8) / 6.6), 2, 5) if not floors else np.clip(round(floors * .8), 2, 5))


def stone(j) -> float:
    """How high its foot of dry stone is. What lies under a house's own ground is drawn as rough stone (buildings.record, facade.ts), great stones under so high a one."""
    from . import towers
    H = towers.mapped(j) or height(j.poly)
    return H * float(np.interp(H, (26, 44), (.2, .31)))  # (Himeji's fifteen metres carry thirty-one)


def _rect(c, d, a, b):
    n = np.array([-d[1], d[0]])
    return [tuple(np.array(c) + np.array(d) * a * x + n * b * y) for x, y in ((1, 1), (1, -1), (-1, -1), (-1, 1))]


def raise_keep(j, M, rng):
    """(top, whether the laser was used, nothing else to be put on it)"""
    from . import roofs, towers
    g, near = j.ground, j.near
    rect = shapely.minimum_rotated_rectangle(j.poly)
    ang, L, W = roofs.principal(rect)
    c, d = (rect.centroid.x, rect.centroid.y), np.array([math.cos(ang), math.sin(ang)])
    fill = math.sqrt(j.poly.area / rect.area)  # (annexes and stairs make the outline wider than the keep is)
    a, b = L / 2 * fill, W / 2 * fill
    H = towers.mapped(j) or height(j.poly)
    n, foot = tiers(H, j.tags.get("num_floors")), stone(j)
    for k in range(4):  # the stone foot: steep at the top, spreading below
        y0, y1 = (g + foot * f for f in (k / 4, (k + 1) / 4))
        s0, s1 = (.32 * foot * (1 - f) ** 1.7 for f in (k / 4, (k + 1) / 4))
        P, Q = _rect(c, d, a + s0, b + s0), _rect(c, d, a + s1, b + s1)
        for i in range(4):
            m = (i + 1) % 4
            o.pane(M, [(P[i][0], y0 if k else min(j.base, g) - .4, P[i][1]), (P[m][0], y0 if k else min(j.base, g) - .4, P[m][1]), (Q[m][0], y1, Q[m][1]), (Q[i][0], y1, Q[i][1])], BLANK, (c[0], y0 - 30, c[1]))
    crown = .3 * b + 2.2  # the topmost roof
    step = (H - foot - crown) / n
    y = g + foot
    shrink = min(.62 / n, .19)
    for k in range(n):
        f = 1 - shrink * k
        A, B = a * f, max(b * f, a * f * .55)
        q, last = _rect(c, d, A, B), k == n - 1
        o.slab(M, q, y - (.8 if k else 0), y + step, BLANK)
        for i in range(4) if near else ():
            p, r = np.array(q[i]), np.array(q[(i + 1) % 4])
            l = math.hypot(*(r - p))
            e = (r - p) / l
            m = max(1, round(l / 3.4))
            h0 = y + step * (.36 if not last else .3)
            high = h0 + min(1.6, step * .32)
            for v in range(m):
                for f in (-1, 1):  # windows go in pairs behind upright bars of white plaster
                    u, w_ = l * (v + .5) / m + f * .62, min(.98, l / m * .3)
                    o.opening(M, p, e, u, w_, h0, high, 0, TIMBER, frame=.08, proud=.06)
                    for x in (-.25, 0, .25):
                        a_, b_ = (o.at(p, e, u + w_ * x + t, .1) for t in (-.055, .055))
                        o.pane(M, [(a_[0], h0, a_[1]), (b_[0], h0, b_[1]), (b_[0], high, b_[1]), (a_[0], high, a_[1])], BLANK, (c[0], h0, c[1]))
            M.ledge(o.at(p, e, 0, .06), o.at(p, e, l, .06), y + .1, y + min(1.0, step * .2), .07, kind=ACCENT if j.tags["eastern"].get("boards") else BLANK, ends=False)
        y += step
        if last:
            break
        over, inner = min(1.8, .22 * B + .5), (1 - shrink * (k + 1)) / f
        rise = (B * (1 - inner) + over) * .62
        towers.sweep_roof(M, q, y - .55, over, rise, inner - .02, near)
        # gables on the slopes: a great one on the ends, then by turns one, two side by side, and one again on the long sides, as Himeji has them
        for side, half, reach, many in ((d, B, A, 1 if k % 2 else 0), (np.array([-d[1], d[0]]), A, B, (1, 2, 1, 2)[k % 4] if n > 3 else 1 - k % 2)):
            wide = half * (.62 if k == 0 else .5) * (.78 if many > 1 else 1)
            deep = reach * (1 - inner) + over * .75
            cross = np.array([-side[1], side[0]])
            for s in (-1, 1):
                for g_ in range(many):
                    z = np.array(c) + side * s * (reach * inner + deep / 2) + cross * (g_ - (many - 1) / 2) * half * .92
                    box = shapely.Polygon([tuple(z + side * u * deep / 2 + cross * v * wide / 2) for u, v in ((1, 1), (-1, 1), (-1, -1), (1, -1))])
                    t = gable(box, y - .3, y - .05, wide * .36, math.atan2(side[1], side[0]))
                    ms.sides(j, [t], t, None, M, BLANK)
                    ms.roof(j, M, t, .4, near)
    f = 1 - shrink * (n - 1)
    top = towers.irimoya(j, M, _rect(c, d, a * f, max(b * f, a * f * .55)), y - .2, .62, near)
    if near and j.poly.area > 350:  # the two gilded fish
        for s in (-1, 1):
            z = np.array(c) + d * s * (a * f - max(b * f, a * f * .55) * .34)
            o.lathe(M, tuple(z), [(.28, top - .1), (.4, top + .35), (.2, top + 1.0), (.3, top + 1.5), (0, top + 1.8)], 8, GILT, crease=.8)
    return top, False, False
