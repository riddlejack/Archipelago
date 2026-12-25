"""The Basteibrücke in Saxony (1851): seven uneven arches of sandstone over the Mardertelle, on the heads of the rocks that stand in it.

Its length of 76.5 m is published. The arches, the two bastions and the slope of the deck are read off photographs from the Ferdinandstein by the
even posts of its parapet; laid along the map's line they fall into the survey's rocks and gaps, the widest over the deepest cleft."""
from __future__ import annotations

import numpy as np
import shapely

MIDDLE = (50.96176, 14.07295)
WEST, EAST = 14.5, 91.0  # where the bridge itself begins and ends, metres from the west end of the map's line, which goes on over rock
ARCHES = ((17.5, 25.7), (29.8, 39.0), (45.7, 53.1), (59.9, 70.1), (74.5, 78.6), (80.8, 84.5), (86.9, 91.0))
BASTIONS = ((39.6, 43.7), (53.3, 57.1))
HALF, OUT = 1.6, .95
FALL = .022  # metres a metre, down to the east
# The open ground survey was cleared of whatever stands up steeply, and the rocks went with the trees: it keeps their feet. As the photographs have
# them: how far along and across (south is more), half as long and half as wide, and how high over the deck (under it, those that bear the piers).
ROCKS = ((51.5, 9.0, 8.5, 5.4, 20.0), (61.5, 9.5, 5.0, 5.2, 16.0), (68.0, 8.5, 3.2, 4.0, 11.0),  # the great one behind the middle
         (97.8, 3.6, 2.5, 2.3, 15.0), (96.8, -3.0, 2.0, 1.6, 9.0), (99.5, -8.0, 5.0, 3.6, 7.0),  # the gate at the east end
         (55.2, -1.5, 5.4, 5.0, -6.5), (53.0, -9.0, 6.5, 5.5, -11.0), (41.7, -.5, 3.8, 4.4, -9.5), (27.8, 0.0, 3.4, 4.2, -9.0), (80.5, -.5, 13.0, 4.6, -8.5))


def _rocks(w, first, d, n, k, deck) -> None:
    """Stand the rocks back on their feet, steep all round and domed on top."""
    g, G = w.grids[0], w.ground[0]
    x, z = g.centres()
    p = np.stack([x - first[0], z - first[1]], -1)
    s, v = p @ d - k, p @ n
    near = (np.abs(s - 60) < 75) & (np.abs(v) < 35)
    s, v = s[near], v[near]
    out = G[near].copy()
    for i, (a, b, l, h, top) in enumerate(ROCKS):
        u, q = (s - a) / l, (v - b) / h
        t = np.arctan2(q, u)
        r = (np.abs(u) ** 3 + np.abs(q) ** 3) ** (1 / 3) * (1 + .07 * np.sin(3 * t + i * 1.7) + .05 * np.sin(5 * t + i * 2.9))
        out = np.maximum(out, deck(a) + top - min(l, h) * (.35 * np.minimum(r, 1) ** 3 + 12 * np.maximum(r - 1, 0)))
    G[near] = out


def settle(w, B) -> None:
    """Lay the deck as it runs, let it out into the bastions, and give it the arches it has."""
    from .bridges import _band
    for b in B:
        if b.more.get("build") != "bastei":
            continue
        b.more.pop("build")
        mid = np.array(w.frame.xz(*MIDDLE), float).ravel()
        if b.length < 80 or shapely.LineString(b.c).distance(shapely.Point(mid)) > 15:  # another of that name, or a piece of it
            continue
        c = b.c if b.c[0, 0] < b.c[-1, 0] else b.c[::-1]
        first, last = c[0].copy(), c[-1].copy()
        L = float(np.hypot(*(last - first)))
        d = (last - first) / L
        k = (L - 95.3) / 2  # the ends of the line move a little with the ground they come down to
        edge = [q + k + e for a, z in BASTIONS for q, e in ((a, -.04), (a, .04), (z, -.04), (z, .04))]
        s = np.unique(np.round(np.r_[np.arange(0, L, 2.0), WEST + k, EAST + k, L, edge], 3))
        y0, y1 = (float(np.median(w.height(*(p + d * t * np.arange(1, 4)[:, None]).T))) for p, t in ((first, -1), (last, 1)))
        n = np.array([-d[1], d[0]])
        rock = float(np.max(w.height(*np.array([first + d * q + n * v for q in (WEST + k - 3, WEST + k) for v in (0, 3)]).T)))
        top = float(np.clip(rock + .8, y1 + FALL * (EAST - WEST) + .5, max(y0, y1 + 4)))
        b.s, b.c, b.n = s, first + s[:, None] * d, np.repeat(n[None], len(s), 0)
        b.half = np.where(np.any([(s > a + k) & (s < z + k) for a, z in BASTIONS], 0), HALF + OUT, HALF)
        b.y = np.interp(s, [0, WEST + k, EAST + k, L], [max(y0, top), top, top - FALL * (EAST - WEST), y1])
        _rocks(w, first, d, n, k, lambda a: float(np.interp(a + k, s, b.y)))
        w.note("rocks beside the bridge", "inferred", "", "the survey has their feet; how high they stand, and those under the piers, is read off photographs")
        b.low = np.minimum(w.height(*b.c.T), b.y)
        b.outline = _band(b)
        b.tags = {**b.tags, "surface": "asphalt"}  # the map's word for it is of the wooden one that stood there before
        b.lines = [(0.0, 2 * HALF - 1, "footway", 0, L)]
        b.kind, b.road = "arch", None
        b.more |= {"arches": tuple((a + k, z + k) for a, z in ARCHES), "rail": "barrels", "course": .34, "cap": "#857d6b"}
