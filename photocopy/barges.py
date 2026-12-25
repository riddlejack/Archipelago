"""River barges that never leave: the péniches of the Seine, the canal barges of the north, tied up for good and lived in, or turned into
bars and little theaters. The map draws them as buildings, by their outline. A full bow and stern, black sides with a painted strake, a hold
under a long low roof with skylights and portholes, a wheelhouse aft, a mast laid down, a gangway to the quay."""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

from . import kit as K
from .buildings import ACCENT, BLANK, GILT, GLASS, IRON, LEVEL, SHEET, TIMBER, TRIM

# hull, strake, cabin, roof, wheelhouse
PAINT = [
    ("#1d1f22", "#d9d6cc", "#e2ddcf", "#5d6664", "#7a5433"), ("#1b2a3a", "#e0ddd3", "#dfe0da", "#40566a", "#8a6440"), ("#22301f", "#d8c98f", "#e4dcc4", "#4d5f49", "#6f4a2c"),
    ("#3a1c1a", "#ddd8ca", "#e3dbc8", "#7b3a30", "#7a5433"), ("#1d1f22", "#2f6f73", "#dcdcd4", "#8b8f8c", "#5e5a50"), ("#26282b", "#b8402f", "#d9d3c4", "#6c706e", "#7a5433")]


def is_one(poly) -> bool:
    """A long narrow outline, as no house on land has: 38.5 by 5.05 m are the locks' own measure."""
    from .ships import _sides
    _, long, wide = _sides(poly)
    return 17 < long < 95 and 3.4 < wide < 11.6 and long / wide > 3.6 and poly.area > .78 * long * wide


def told(p: dict) -> bool:
    """Whether people go there for a drink or a play."""
    return p.get("subtype") in ("commercial", "entertainment", "civic", "education") or p.get("class") in ("restaurant", "bar", "theatre", "hotel", "commercial", "retail") or bool(p.get("name")) and p.get("subtype") != "residential"


def quay(w, poly) -> tuple | None:
    """Which side of it the bank is on (1 to the right of the way `_sides` gives), how far off, and how high over the water; None out in the stream."""
    from .ships import _sides, water_at
    wet = (w.data.get("wet") or {}).get(0)
    if wet is None:
        return None
    d, _, wide = _sides(poly)
    m, r, g, at = np.array(poly.centroid.coords[0]), np.array([-d[1], d[0]]), w.grids[0], water_at(w, poly)
    best = None
    for side in (1, -1):
        for far in np.arange(.2, 7.5, .4):
            q = m + r * side * (wide / 2 + far)
            i, j = (int(np.rint(v[0])) for v in g.rc(np.array([q[0]]), np.array([q[1]])))
            if not (0 <= i < g.n and 0 <= j < g.n):
                break
            if not wet[i, j]:
                q = m + r * side * (wide / 2 + far + 1.2)
                up = float(np.ravel(w.height(np.array([q[0]]), np.array([q[1]])))[0]) - at
                if -.5 < up < 4.2 and (best is None or far < best[1]):
                    best = (side, float(far), float(max(up, .3)))
                break
    return best


#: countries whose rivers carry them, tied up for good at the quays of the towns
RIVERS = frozenset("FR BE NL LU DE CZ GB CH AT HU SK PL".split())
#: most in one place, and the least breadth of river that is left free past them
MOST, FREE = 14, 38.0


def tied(w, had: list) -> list[dict]:
    """More of them along the walled banks of a town's broad river, where the map has drawn few or none: one to three end to end, then a hundred metres of nothing, clear of the
    bridges and of whatever else is mapped by the water. `had`: the outlines of what lies or stands there already."""
    wet = (w.data.get("water_wet") or [None])[0]
    if wet is None or not wet.any() or (w.place or {}).get("cc") not in RIVERS or (year := w.when.year) < 1960:
        return []
    salt = (w.data.get("water_sea") or [None])[0]
    if salt is not None and (wet & salt).any():
        return []
    g, near = w.grids[0], w.data["near"]
    walls = [shapely.LineString(q[0]) for q in w.data.get("embanked") or [] if q[3] and len(q[0]) > 1]
    if not walls:
        return []
    lines = shapely.line_merge(shapely.set_precision(shapely.union_all(walls), .05))
    midst = ndimage.distance_transform_edt(wet) * g.cell > 6

    def at(mask, px, pz) -> np.ndarray:
        i, j = (np.rint(v).astype(int) for v in g.rc(np.asarray(px, float), np.asarray(pz, float)))
        ok = (i >= 0) & (i < g.n) & (j >= 0) & (j < g.n)
        return ok & mask[np.clip(i, 0, g.n - 1), np.clip(j, 0, g.n - 1)]

    swims = lambda px, pz: at(wet, px, pz)
    # (a street along the quay is no bridge: only what goes out over the water keeps them away)
    over = [f.geom.buffer(14) for f in near.get("segment", []) if f.geom.geom_type == "LineString" and f.geom.length > 4
            and at(midst, *shapely.get_coordinates(shapely.segmentize(f.geom, 2.0)).T).any()]
    over += [f.geom.buffer(9) for f in near.get("infrastructure", []) if f.props.get("class") in ("pier", "ferry_terminal", "bridge", "breakwater", "lock_gate", "weir", "dam")]
    full = shapely.union_all([*over, *(q.buffer(9) for q in had)]) if over or had else shapely.Point(1e7, 1e7)
    shapely.prepare(full)

    rng = np.random.default_rng(int(abs(w.frame.lat * 1e4) + abs(w.frame.lon * 1e4)) + 11)
    out = []
    for line in sorted(getattr(lines, "geoms", [lines]), key=lambda q: -q.length):
        s, left = rng.uniform(5, 40), int(rng.integers(1, 4))
        while s < line.length - 20:
            L, B = (38.5, 5.05) if rng.random() < .6 else (float(rng.uniform(22, 31)), float(rng.uniform(4.2, 5.05)))
            a, b = (np.array(line.interpolate(v).coords[0]) for v in (s, s + L))
            s += L + rng.uniform(3, 8)
            d = b - a
            if np.hypot(*d) < .985 * L:
                s -= .6 * L
                continue
            d /= np.hypot(*d)
            n, m = np.array([-d[1], d[0]]), (a + b) / 2
            n = n if swims(*(m + 6 * n)[:, None])[0] else -n
            bow = max(abs(float((np.array(line.interpolate(s - L + L * t).coords[0]) - a) @ n)) for t in (.0, .25, .5, .75))  # how far the quay bends out along it
            m = m + n * (B / 2 + .9 + min(bow, 2.0))
            q = np.array([m + d * u * L / 2 + n * v * (B / 2 + .3) for u in (-1, -.5, 0, .5, 1) for v in (-1, 1)])
            room = m + n * np.arange(B / 2 + 2, B / 2 + FREE, 3.0)[:, None]
            hull = shapely.Polygon([m + d * u * L / 2 + n * v * B / 2 for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            bank = None
            if bow < 2.0 and swims(*q.T).all() and swims(*room.T).all() and not full.intersects(hull) and (bank := quay(w, hull)) is not None:
                from .ships import water_at
                out.append(dict(is_="barge", g=hull, at=water_at(w, hull), seed=int(rng.integers(1 << 20)), venue=bool(rng.random() < .25), bank=bank, fine=math.hypot(*m) < 300))
                left -= 1
            if bank is None or left <= 0:
                s, left = s + rng.uniform(40, 130), int(rng.integers(1, 4))
    return sorted(out, key=lambda q: math.hypot(q["g"].centroid.x, q["g"].centroid.y))[:max(MOST - len(had), 0)]


def _hull(L: float, B: float, n: int = 41):
    """Stations from stern to bow: how far along, half the breadth on deck and at the water, and how high the deck stands."""
    a = np.concatenate([[0, .12, .4, .9, 1.6, 2.6], np.linspace(4.0, L - 5.2, n - 14), L - np.array([4.0, 3.0, 2.1, 1.35, .75, .33, .1, 0])])
    aft, fore = np.clip(a / 2.7, 0, 1), np.clip((L - a) / 5.0, 0, 1)
    top = B / 2 * np.minimum((1 - (1 - aft) ** 2.3) ** .5, (1 - (1 - fore) ** 2.4) ** .5)
    low = B / 2 * np.minimum((1 - (1 - np.clip(a / 4.5, 0, 1)) ** 2) ** .62, (1 - (1 - np.clip((L - a) / 6.5, 0, 1)) ** 2) ** .72)
    y = 1.0 + .85 * np.clip((a - .80 * L) / (.2 * L), 0, 1) ** 2 + .4 * np.clip((.16 * L - a) / (.16 * L), 0, 1) ** 2
    return a - L / 2, np.maximum(top, .002), np.maximum(low, .001), y


def raise_(s: dict) -> K.Kit:
    """One of them. s: g its outline, at the height of the water, seed, venue (a bar or a stage, no home), bank (the side the quay is on, how far, how high) or None."""
    from .harbour import _sheet
    from .ships import _sides
    rng, fine = np.random.default_rng(s["seed"]), s.get("fine", True)
    hull, strake, cabin, roof, wheel = PAINT[s["seed"] % len(PAINT)]
    M = K.Kit({BLANK: (K.PLATE, hull, 0), ACCENT: (K.PLATE, strake, 0), TRIM: (K.PLATE, cabin, 0), SHEET: (K.PLATE, roof, 0), LEVEL: (K.PLATE, "#5c5f5e", 0), TIMBER: (K.WOOD, wheel, 0),
               GLASS: (K.PANE, "#39464b", 1.4), GILT: (K.PLATE, "#e4e2d9", 0), IRON: (K.METAL, "#24272a", 0)})
    d, L, B = _sides(s["g"])
    m = np.array(shapely.minimum_rotated_rectangle(s["g"]).centroid.coords[0])
    c = np.array(d) * (1 if s["seed"] % 2 else -1)
    r = np.array([-c[1], c[0]])

    def at(a, q, y):
        a, q, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(q, float), np.asarray(y, float))
        return np.stack([m[0] + c[0] * a + r[0] * q, s["at"] + y, m[1] + c[1] * a + r[1] * q], -1)

    out = lambda n, side=0.0, up=0.0: (float(c[0] * n + r[0] * side), float(up), float(c[1] * n + r[1] * side))

    def slab(P, N, kind, uv=None):
        P = [np.asarray(p, float) for p in P]
        if float(np.cross(P[1] - P[0], P[2] - P[0]) @ np.asarray(N)) < 0:
            P = P[::-1]
        M.face([tuple(map(float, p)) for p in P], N, kind, uv or [(0.0, 0.0)] * len(P))

    def box(a0, a1, q0, q1, y0, y1, kind, top=None):
        for q, n in ((q0, -1), (q1, 1)):
            slab([at(a0, q, y0), at(a1, q, y0), at(a1, q, y1), at(a0, q, y1)], out(0, n), kind, [(a0, y0), (a1, y0), (a1, y1), (a0, y1)])
        for a, n in ((a0, -1), (a1, 1)):
            slab([at(a, q0, y0), at(a, q1, y0), at(a, q1, y1), at(a, q0, y1)], out(n), kind, [(q0, y0), (q1, y0), (q1, y1), (q0, y1)])
        slab([at(a0, q0, y1), at(a1, q0, y1), at(a1, q1, y1), at(a0, q1, y1)], (0.0, 1.0, 0.0), kind if top is None else top)

    A, top, low, deck = _hull(L, B)
    if not fine:
        A, top, low, deck = (q[::3] if len(q) % 3 == 1 else np.append(q[::3], q[-1]) for q in (A, top, low, deck))
    v = np.linspace(0, 1, 6 if fine else 3)
    for side in (1, -1):
        w = low[:, None] + (top - low)[:, None] * v ** .7
        y = -.7 + (deck - .30 + .7)[:, None] * v
        _sheet(M, at(A[:, None], side * w, y), BLANK, flip=side < 0)
        band = np.stack([at(A, side * (top + .015), deck - .30), at(A, side * (top + .03), deck + .02)], 1)
        _sheet(M, band, ACCENT, flip=side < 0)
        for i in range(0, len(A) - 1 if fine else 0):  # the rubbing strake, a half round bar
            M.bar(at(A[i], side * (top[i] + .03), deck[i] - .31), at(A[i + 1], side * (top[i + 1] + .03), deck[i + 1] - .31), .085, sort=K.ROD, kind=IRON)
        # a bulwark round the bow, and a rail along the stern
        f = A > L / 2 - 6.5
        up = .42 * np.clip((A[f] - (L / 2 - 6.5)) / 1.2, 0, 1)
        _sheet(M, np.stack([at(A[f], side * (top[f] + .02), deck[f] - .02), at(A[f], side * (top[f] + .05), deck[f] + up)], 1), BLANK, flip=side < 0)
        _sheet(M, np.stack([at(A[f], side * (top[f] - .06), deck[f] - .02), at(A[f], side * (top[f] - .03), deck[f] + up)], 1), ACCENT, flip=side > 0)
    _sheet(M, np.stack([at(A, -top, deck), at(A, np.zeros_like(A), deck + .03), at(A, top, deck)], 1), LEVEL, flip=True)
    dk = lambda a: float(np.interp(a, A, deck))

    # the hold, under one long roof
    a0, a1 = -L / 2 + max(.215 * L, 6.4), L / 2 - max(.18 * L, 6.0)
    q1 = B / 2 - .58
    if s.get("venue"):  # a hall of glass on it, and seats on its roof
        y0, h = 1.0, 2.55
        box(a0, a1, -q1, q1, y0, y0 + .42, TRIM)
        for side in (-1, 1):
            slab([at(a0, side * (q1 - .03), y0 + .42), at(a1, side * (q1 - .03), y0 + .42), at(a1, side * (q1 - .03), y0 + h), at(a0, side * (q1 - .03), y0 + h)], out(0, side), GLASS, [(a0, 0), (a1, 0), (a1, h - .42), (a0, h - .42)])
            for a in np.linspace(a0, a1, max(2, round((a1 - a0) / 1.55)) + 1):
                M.bar(at(a, side * q1, y0 + .4), at(a, side * q1, y0 + h), .07, .07, kind=GILT)
            M.bar(at(a0, side * q1, y0 + h * .72), at(a1, side * q1, y0 + h * .72), .05, .05, kind=GILT)
        for a, n in ((a0, -1), (a1, 1)):
            slab([at(a, -q1, y0 + .42), at(a, q1, y0 + .42), at(a, q1, y0 + h), at(a, -q1, y0 + h)], out(n), GLASS, [(-q1, 0), (q1, 0), (q1, h), (-q1, h)])
            for q in np.linspace(-q1, q1, 4):
                M.bar(at(a, q, y0 + .4), at(a, q, y0 + h), .07, .07, kind=GILT)
        box(a0 - .35, a1 + .35, -q1 - .28, q1 + .28, y0 + h, y0 + h + .16, GILT, SHEET)
        y = y0 + h + .16
        posts = np.linspace(a0 + .1, a1 - .1, max(2, round((a1 - a0) / 1.9)) + 1)
        for side in (-1, 1):
            for a in posts:
                M.bar(at(a, side * q1, y), at(a, side * q1, y + 1.02), .035, sort=K.ROD, kind=GILT)
            for t in (.36, .69, 1.02):
                M.bar(at(posts[0], side * q1, y + t), at(posts[-1], side * q1, y + t), .032 if t < 1 else .045, sort=K.ROD, kind=GILT)
        for a in np.arange(a0 + 1.6, a1 - 1.2, 2.5) if fine else ():  # tables, each with two chairs
            q = float(rng.uniform(-.5, .5)) * q1
            M.bar(at(a, q, y), at(a, q, y + .72), .05, sort=K.ROD, kind=IRON)
            box(a - .34, a + .34, q - .34, q + .34, y + .72, y + .755, TIMBER)
            for k in (-1, 1):
                box(a + k * .72 - .2, a + k * .72 + .2, q - .2, q + .2, y + .42, y + .46, TIMBER)
                box(a + k * .92 - .02, a + k * .92 + .02, q - .2, q + .2, y + .46, y + .86, TIMBER)
                for i, j in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
                    M.bar(at(a + k * .72 + i * .17, q + j * .17, y), at(a + k * .72 + i * .17, q + j * .17, y + .42), .03, sort=K.ROD, kind=IRON)
    else:
        y0, h = 1.0, .92
        k = np.linspace(-1, 1, 9)
        over = np.concatenate([[y0], y0 + h - .06 + .26 * (1 - k ** 2), [y0]])
        across = np.concatenate([[-1.0], k * 1.04, [1.0]]) * q1
        for side in (-1, 1):
            slab([at(a0, side * q1, y0), at(a1, side * q1, y0), at(a1, side * q1, y0 + h), at(a0, side * q1, y0 + h)], out(0, side), TRIM, [(a0, y0), (a1, y0), (a1, y0 + h), (a0, y0 + h)])
            n = max(3, round((a1 - a0) / 2.35)) if fine else 0
            broad = rng.random() < .55
            for a in a0 + (np.arange(n) + .5) * (a1 - a0) / max(n, 1):  # low windows, or portholes with a brass ring
                e, yy = side * (q1 + .012), y0 + h * .52
                if broad:
                    slab([at(a - .55, e, yy - .22), at(a + .55, e, yy - .22), at(a + .55, e, yy + .24), at(a - .55, e, yy + .24)], out(0, side), GLASS, [(-.55, 0), (.55, 0), (.55, .46), (-.55, .46)])
                    for i, j in (((-.58, -.25), (.58, -.25)), ((.58, -.25), (.58, .27)), ((.58, .27), (-.58, .27)), ((-.58, .27), (-.58, -.25))):
                        M.bar(at(a + i[0], e, yy + i[1]), at(a + j[0], e, yy + j[1]), .055, .05, kind=GILT)
                else:
                    w = np.linspace(0, 2 * np.pi, 13)
                    slab([at(a + .21 * math.cos(t), e, yy + .21 * math.sin(t)) for t in w[:-1]], out(0, side), GLASS)
                    for t, u in zip(w, w[1:]):
                        M.bar(at(a + .23 * math.cos(t), e, yy + .23 * math.sin(t)), at(a + .23 * math.cos(u), e, yy + .23 * math.sin(u)), .05, sort=K.ROD, kind=GILT)
        a_ = np.linspace(a0 - .12, a1 + .12, 5)
        _sheet(M, at(a_[:, None], across[1:-1], over[1:-1]), SHEET, flip=True)
        for a, n in ((a0, -1), (a1, 1)):
            P = [at(a, -q1, y0), at(a, q1, y0)] + [at(a, q * q1, y0 + h - .07 + .25 * (1 - q ** 2)) for q in np.linspace(1, -1, 7)]
            slab(P, out(n), TRIM)
        y = y0 + h + .18
        for a in np.arange(a0 + 2.2, a1 - 1.5, rng.uniform(4.0, 6.0)) if fine else ():
            what = rng.integers(0, 5)
            if what < 2:  # a skylight
                box(a - .62, a + .62, -.5, .5, y - .1, y + .14, GILT)
                slab([at(a - .55, -.43, y + .145), at(a + .55, -.43, y + .145), at(a + .55, .43, y + .145), at(a - .55, .43, y + .145)], (0.0, 1.0, 0.0), GLASS, [(0, 0), (1.1, 0), (1.1, .86), (0, .86)])
            elif what == 2:  # two panels for the sun
                for i in (-.88, .88):
                    P = [at(a + i - .82, -.5, y + .05), at(a + i + .82, -.5, y + .05), at(a + i + .82, .5, y + .42), at(a + i - .82, .5, y + .42)]
                    N = np.cross(P[1] - P[0], P[3] - P[0])
                    N /= np.linalg.norm(N) * (1 if N[1] > 0 else -1)
                    slab(P, tuple(map(float, N)), GLASS)
                    M.bar(P[2], P[2] - (0, .4, 0), .03, sort=K.ROD, kind=IRON)
                    M.bar(P[3], P[3] - (0, .4, 0), .03, sort=K.ROD, kind=IRON)
            elif what == 3:  # a bench of boards and a table
                box(a - .8, a + .8, .25, .62, y + .38, y + .43, TIMBER)
                box(a - .7, a + .7, -.55, .0, y + .68, y + .72, TIMBER)
                for i in (-.6, .6):
                    box(a + i - .03, a + i + .03, .3, .56, y - .06, y + .38, TIMBER)
                    box(a + i - .03, a + i + .03, -.45, -.1, y - .06, y + .68, TIMBER)
            else:  # bikes lie there, and tubs
                for i in (-.5, .3, .9):
                    M.bar(at(a + i, .1, y - .08), at(a + i, .1, y + .34), .42, sort=K.ROD, kind=TIMBER)

    # the wheelhouse, boards below and glass above
    w1 = a0 - .5
    w0, wq, y = w1 - 2.5, min(1.25, B / 2 - .7), dk(w1 - 1.2)
    box(w0, w1, -wq, wq, y, y + 1.0, TIMBER)
    for side in (-1, 1):
        slab([at(w0, side * wq, y + 1), at(w1, side * wq, y + 1), at(w1, side * wq, y + 1.98), at(w0, side * wq, y + 1.98)], out(0, side), GLASS, [(0, 0), (2.5, 0), (2.5, .98), (0, .98)])
    for a, n in ((w0, -1), (w1, 1)):
        slab([at(a, -wq, y + 1), at(a, wq, y + 1), at(a, wq, y + 1.98), at(a, -wq, y + 1.98)], out(n), GLASS, [(0, 0), (2 * wq, 0), (2 * wq, .98), (0, .98)])
        for q in np.linspace(-wq, wq, 4):
            M.bar(at(a, q, y + .98), at(a, q, y + 2), .08, .08, kind=TIMBER)
    for side in (-1, 1):
        for a in np.linspace(w0, w1, 4)[1:-1]:
            M.bar(at(a, side * wq, y + .98), at(a, side * wq, y + 2), .07, .07, kind=TIMBER)
    box(w0 - .22, w1 + .38, -wq - .2, wq + .2, y + 1.98, y + 2.10, GILT, SHEET)
    if not fine:
        return M
    M.bar(at(w0 + .5, 0, y + 2.1), at(w0 + .5, 0, y + 3.5), .045, sort=K.ROD, kind=GILT)
    # the cabin aft of it, its flue, the rail round the stern
    s0 = -L / 2 + 1.7
    if w0 - .4 - s0 > 1.2:
        box(s0, w0 - .35, -wq * .92, wq * .92, dk(s0 + 1), dk(s0 + 1) + .55, TRIM, SHEET)
        M.bar(at(w0 - .8, wq * .6, dk(s0) + .5), at(w0 - .8, wq * .6, dk(s0) + 1.5), .14, sort=K.ROD, kind=IRON)
    t = [(float(a), float(q)) for a, q in zip(A[:8], top[:8])]
    ring = [(a, q - .06) for a, q in t[::-1]] + [(a, -q + .06) for a, q in t]
    for i, (p, q) in enumerate(zip(ring, ring[1:])):
        for up in (.5, .95):
            M.bar(at(*p, dk(p[0]) + up), at(*q, dk(q[0]) + up), .034, sort=K.ROD, kind=GILT)
        if i % 2 == 0:
            M.bar(at(*p, dk(p[0])), at(*p, dk(p[0]) + .95), .034, sort=K.ROD, kind=GILT)
    # fore: the winch, bollards in pairs, the mast laid down along the roof, an anchor at the bow
    f = L / 2 - 3.1
    M.bar(at(f, -.62, dk(f) + .48), at(f, .62, dk(f) + .48), .34, sort=K.ROD, kind=IRON)
    for q in (-.7, .7):
        box(f - .22, f + .22, q - .05, q + .05, dk(f), dk(f) + .74, IRON)
    for a in (L / 2 - 4.9, -L / 2 + 4.6):
        for side in (-1, 1):
            for i in (-.2, .2):
                q = side * (float(np.interp(a, A, top)) - .3)
                M.bar(at(a + i, q, dk(a)), at(a + i, q, dk(a) + .44), .17, sort=K.ROD, kind=IRON)
    if not s.get("venue"):
        e = a1 + 1.0
        M.bar(at(e, 0, dk(e)), at(e, 0, dk(e) + 1.5), .2, sort=K.ROD, kind=TIMBER)
        M.bar(at(e + .5, 0, dk(e) + 1.42), at(e - min(8.5, .4 * (a1 - a0)), 0, 2.5), .13, sort=K.ROD, kind=TIMBER)
    for side in (-1, 1):
        x = L / 2 - 2.2
        q = side * (float(np.interp(x, A, top)) + .09)
        M.bar(at(x, q, dk(x) + .05), at(x - .1, q * .97, dk(x) - .8), .09, sort=K.ROD, kind=IRON)
        M.bar(at(x - .42, q * 1.01, dk(x) - .62), at(x + .30, q * .93, dk(x) - .78), .11, sort=K.ROD, kind=IRON)
    if bank := s.get("bank"):  # the gangway, two lines and a few old tires between her and the wall
        side, far, up = bank
        side = side if float(np.dot(r, np.array([-d[1], d[0]]))) > 0 else -side
        g = a0 - .15 + (a1 - a0) * (.12 + .5 * rng.random())
        p0, p1 = at(g, side * (B / 2 - .2), 1.06), at(g, side * (B / 2 + far + .9), up + .05)
        M.bar(p0, p1, .95, .07, kind=TIMBER)
        for i in (-.44, .44):
            u = np.array([c[0] * i, 0, c[1] * i])
            M.bar(p0 + u + (0, 1.0, 0), p1 + u + (0, 1.0, 0), .04, sort=K.ROD, kind=GILT)
            for t in np.linspace(0, 1, 4):
                q = p0 + (p1 - p0) * t + u
                M.bar(q, q + (0, 1.0, 0), .035, sort=K.ROD, kind=GILT)
        for a, lean in ((L / 2 - 4.9, 3.0), (-L / 2 + 4.6, -3.0)):
            M.bar(at(a, side * (B / 2 - .3), dk(a) + .3), at(a + lean, side * (B / 2 + far + .5), up + .2), .045, sort=K.ROPE, kind=TRIM)
        for a in np.linspace(-.34 * L, .34 * L, 5):
            M.bar(at(a, side * (B / 2 + .04), .55), at(a, side * (B / 2 + .26), .55), .62, sort=K.ROD, kind=IRON)
    return M
