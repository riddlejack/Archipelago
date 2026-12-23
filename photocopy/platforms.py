"""Stations the map has drawn roof by roof: the tracks on their deck, a platform with its long roof between them, and trains standing at some.

A map that gives every platform's roof as a part of its own gives the deck they stand on too: the low part most of the ground is
covered by. What is as long and narrow as a platform and a storey higher than that deck is a roof on posts, open all round, and
not a building; so the tracks between them can be seen, as they are from any window above a station.
"""

from __future__ import annotations

import numpy as np
import shapely

from . import kit as K
from .buildings import ACCENT, BLANK, GILT, GLASS, IRON, LEVEL, SHEET, TRIM

PLATFORM = .95  # metres from the bed of the track up to the platform
CAR = (20.2, 1.4, 3.75)  # a coach between its couplings, half its width, its height over the rails
# body, the band along its foot, doors, face
LIVERIES = {
    "britain": [("#d9dcdf", "#33475f", "#e0b400", "#e0b400"), ("#c9cfd4", "#7a2338", "#3a4a5a", "#e0b400"), ("#e6e6e2", "#2d5b46", "#2d5b46", "#e0b400")],
    "": [("#c3c8cb", "#2f4a78", "#2f4a78", "#23272c"), ("#b9bfc2", "#8d2630", "#6d7478", "#23272c"), ("#dfe2e2", "#3d6a55", "#3d6a55", "#2b2f33")],
}


def number(v) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def _long(g) -> float:
    """How wide a long narrow outline is on the whole; a square counts as its side."""
    return 2 * g.area / g.length * (1 + 4 * g.area / g.length ** 2 * 4)


def sort(w, parts: list[tuple[dict, object]], at: float) -> tuple[list[tuple[dict, object]], dict | None]:
    """What of a station stays a building, and what `raise_` draws. With no tracks through it everything stays."""
    from . import halls
    low = [(q, g) for q, g in parts if number(q.get("min_height")) < 3]
    sums: dict[float, float] = {}
    for q, g in ((q, g) for q, g in low if _long(g) > 24 or g.length < 90):
        h = round(q["height"], 1)
        sums[h] = sums.get(h, 0) + g.area
    deck = max(sums, key=sums.get, default=0.0)
    if deck > 11 or sums.get(deck, 0) < .3 * sum(g.area for _, g in low):  # no deck of its own: the tracks run on the ground
        deck = 0.0
    roofs = [(q, g) for q, g in low if deck + 2.2 < q["height"] < deck + 8 and _long(g) < 24 and g.length > 90]
    if len(roofs) < 2:
        return parts, None
    kept = [(q, g) for q, g in parts if not any(g is r for _, r in roofs)]
    halls_ = [g for q, g in kept if q["height"] > deck + 2.2 and number(q.get("min_height")) < 3]
    ground = shapely.union_all([g for _, g in low]) if deck else shapely.union_all([g for _, g in roofs]).buffer(9)
    free = ground.buffer(.5).difference(shapely.union_all(halls_).buffer(.3)) if halls_ else ground.buffer(.5)
    lines = []
    for t in halls.tracks(w):
        q = t.intersection(free)
        lines += [np.asarray(s.simplify(.06).coords)[:, :2] for s in getattr(q, "geoms", [q]) if s.geom_type == "LineString" and s.length > 25]
    if not lines:
        return parts, None
    if deck:  # the deck reaches under the platforms' roofs wherever no other part says so
        bare = shapely.union_all([g for _, g in roofs]).difference(shapely.union_all([g for q, g in kept if abs(q["height"] - deck) < 1.5]).buffer(.2))
        kept += [({"id": f"deck/{i}", "height": deck, "roof_shape": "flat", "facade_material": "brick"}, g) for i, g in enumerate(getattr(bare, "geoms", [bare])) if g.geom_type == "Polygon" and g.area > 30]
    if deck:  # gravel from wall to wall, and nothing on it but what runs there
        kept = [({**q, "deck": True, "roof_color": "#7b746a"} if abs(q["height"] - deck) < 1.5 and g.area > 200 else q, g) for q, g in kept]
    return kept, dict(is_="platforms", at=at, deck=deck, tracks=lines, roofs=[(q["height"], g, q.get("roof_color")) for q, g in roofs], ground=ground)


def _steps(line: np.ndarray, every: float, first: float = 0.0):
    """Places along a line, `every` metres apart, and the way it runs there."""
    ln = shapely.LineString(line)
    for s in np.arange(first, ln.length, every):
        a, b = ln.interpolate(max(s - .5, 0)), ln.interpolate(min(s + .5, ln.length))
        d = np.array([b.x - a.x, b.y - a.y])
        p = ln.interpolate(s)
        yield np.array([p.x, p.y]), d / max(np.hypot(*d), 1e-9)


def _strip(M, line, half: float, y: float, kind) -> None:
    """A flat band along a line."""
    d = np.diff(line, axis=0)
    d /= np.maximum(np.hypot(d[:, 0], d[:, 1])[:, None], 1e-9)
    m = np.vstack([d[:1], (d[1:] + d[:-1]) / 2, d[-1:]])
    n = np.stack([-m[:, 1], m[:, 0]], 1) * half
    for i in range(len(line) - 1):
        q = [line[i] - n[i], line[i] + n[i], line[i + 1] + n[i + 1], line[i + 1] - n[i + 1]]
        M.level([tuple(v) for v in q], y, kind)


def _slab(M, g, y0: float, y1: float, side, top, under=False) -> None:
    g = shapely.geometry.polygon.orient(shapely.Polygon(g.exterior), -1)
    r = [tuple(v) for v in np.asarray(g.exterior.coords)[:-1, :2]]
    a = sum(r[i][0] * r[(i + 1) % len(r)][1] - r[(i + 1) % len(r)][0] * r[i][1] for i in range(len(r)))
    for p, q in zip(r, r[1:] + r[:1]):
        M.upright(p, q, y0, y1, y1, side) if a < 0 else M.upright(q, p, y0, y1, y1, side)
    M.level(r, y1, top)
    if under:
        M.level(r, y0, side, up=False)


def _middle(g, tracks) -> np.ndarray | None:
    """A line down the middle of a platform's roof, found from the track that runs along it."""
    best = max(tracks, key=lambda t: shapely.LineString(t).intersection(g.buffer(6)).length)
    out = []
    for p, d in _steps(best, 5):
        n = np.array([-d[1], d[0]])
        cut = shapely.LineString([p - n * 16, p + n * 16]).intersection(g)
        cut = max(getattr(cut, "geoms", [cut]), key=lambda c: c.length)
        if cut.length > 2:
            m = cut.interpolate(.5, normalized=True)
            out.append((m.x, m.y))
    return np.array(out) if len(out) > 3 else None


def _car(M, c, d, y: float, ends: tuple[bool, bool]) -> None:
    """A coach: skirts and wheels in the dark, a body with its band of windows and doors, a rounded roof."""
    l, w, h = CAR[0] / 2 - .3, CAR[1], CAR[2]
    n = np.array([-d[1], d[0]])
    P = lambda x, z, v: (float(c[0] + d[0] * x + n[0] * z), y + v, float(c[1] + d[1] * x + n[1] * z))
    M.box(c, d, (l - .5, w - .22), y + .12, y + .95, IRON)
    ring = [(w, 1.0), (w, 1.35), (w, 2.95), (w - .22, 3.42), (w - .75, 3.70), (0.0, h)]
    kinds = (ACCENT, BLANK, BLANK, LEVEL, LEVEL)
    for s in (-1, 1):
        for (z0, v0), (z1, v1), k in zip(ring, ring[1:], kinds):
            t = np.array([v1 - v0, z0 - z1])
            t = t / np.hypot(*t)
            q = [P(-l, s * z0, v0), P(l, s * z0, v0), P(l, s * z1, v1), P(-l, s * z1, v1)]
            M.face(q if s > 0 else q[::-1], (float(n[0] * s * t[0]), float(t[1]), float(n[1] * s * t[0])), k)
        flat = (float(n[0] * s), 0.0, float(n[1] * s))
        for x0, x1 in ((-l + 1.0, -l * .56), (-l * .56 + 1.5, l * .56 - 1.5), (l * .56, l - 1.0)):
            q = [P(x0, s * (w + .012), 1.78), P(x1, s * (w + .012), 1.78), P(x1, s * (w + .012), 2.66), P(x0, s * (w + .012), 2.66)]
            M.face(q if s > 0 else q[::-1], flat, GLASS)
        for x in (-l * .56 + .75, l * .56 - .75):
            q = [P(x - .66, s * (w + .02), 1.06), P(x + .66, s * (w + .02), 1.06), P(x + .66, s * (w + .02), 2.95), P(x - .66, s * (w + .02), 2.95)]
            M.face(q if s > 0 else q[::-1], flat, GILT)
    for s, face in zip((-1, 1), ends):
        out = (float(d[0] * s), 0.0, float(d[1] * s))
        q = [(-w, 1.0), (w, 1.0), (w, 2.95), (w - .22, 3.42), (w - .75, 3.7), (-w + .75, 3.7), (-w + .22, 3.42), (-w, 2.95)]
        r = [P(s * l, z, v) for z, v in q]
        M.face(r[::-1] if s > 0 else r, out, SHEET if face else IRON)
        if face:  # the driver's window
            r = [P(s * (l + .015), z, v) for z, v in [(-w + .16, 1.95), (w - .16, 1.95), (w - .3, 2.95), (-w + .3, 2.95)]]
            M.face(r[::-1] if s > 0 else r, out, GLASS)


def raise_(out: K.Kit, s: dict, where: str = "", seed: int = 1) -> int:
    """Tracks, platforms, their roofs, and trains at about half of them. How many trains."""
    rng, y = np.random.default_rng(seed), s["at"] + s["deck"] + .03
    M = K.Kit({BLANK: (K.RUBBLE, "#6f675d", .25), TRIM: (K.CONCRETE, "#8d8a83", 0), LEVEL: (K.CONCRETE, "#98958d", 0), ACCENT: (K.METAL, "#6d6660", 0), IRON: (K.METAL, "#3a3f43", 0), GILT: (K.CONCRETE, "#d8d6cc", 0)})
    lines = [shapely.LineString(t) for t in s["tracks"]]
    all_ = shapely.union_all(lines)
    for t in s["tracks"]:
        _strip(M, t, 1.65, y + .10, BLANK)
        near = shapely.LineString(t).distance(shapely.Point(0, 0)) < 500
        for p, d in _steps(t, .72, .3) if near else ():
            n = np.array([-d[1], d[0]])
            M.level([tuple(p + d * a * .13 + n * b * 1.28) for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1))], y + .15, TRIM)
        d = np.diff(t, axis=0)
        n = np.stack([-d[:, 1], d[:, 0]], 1) / np.maximum(np.hypot(d[:, 0], d[:, 1])[:, None], 1e-9)
        for i in range(len(t) - 1):
            for e in (-.75, .75):
                a, b = t[i] + n[i] * e, t[i + 1] + n[i] * e
                M.bar((a[0], y + .24, a[1]), (b[0], y + .24, b[1]), .075, .17)
    clear = all_.buffer(1.62, cap_style="flat")
    stood = []
    for h, g, colour in s["roofs"]:
        base = g.buffer(1.0, join_style="mitre").difference(clear).intersection(s["ground"].buffer(.5))
        for q in getattr(base, "geoms", [base]):
            if q.geom_type == "Polygon" and q.area > 40:
                q = shapely.Polygon(q.exterior).simplify(.1)
                stood.append(q)
                _slab(M, q, y, y + PLATFORM, TRIM, LEVEL)
                c = np.asarray(q.buffer(-.45).exterior.coords)[:, :2] if q.buffer(-.45).geom_type == "Polygon" and not q.buffer(-.45).is_empty else []
                for a, b in zip(c, c[1:]):
                    M.bar((a[0], y + PLATFORM + .004, a[1]), (b[0], y + PLATFORM + .004, b[1]), .10, .012, kind=GILT)
        top = s["at"] + h
        over = K.Kit({BLANK: (K.METAL, "#b9bdbd", 0), LEVEL: (K.METAL, "#aeb2b1", .45), GLASS: (K.GLAZING, "#8fa3a8", 1.2), IRON: (K.METAL, "#4a5156", 0)})
        _slab(over, g.simplify(.15), top - .42, top - .1, BLANK, LEVEL, True)
        mid = _middle(g, s["tracks"])
        if mid is not None:
            for a, b in zip(mid, mid[1:]):  # glazed along its ridge
                l = float(np.hypot(*(b - a)))
                if l < 12:
                    over.box(tuple((a + b) / 2), tuple((b - a) / max(l, 1e-6)), (l / 2 + .05, .85), top - .1, top + .28, BLANK, GLASS)
            for p, d in _steps(mid, 9.0, 3.0):
                over.box(tuple(p), tuple(d), (.16, .16), y + PLATFORM, top - .4, IRON)
                n = np.array([-d[1], d[0]]) * 2.6
                over.bar((p[0] - n[0], top - .55, p[1] - n[1]), (p[0] + n[0], top - .55, p[1] + n[1]), .14, .26, kind=IRON)
        out.join(over)
    out.join(M)
    trains, look = 0, LIVERIES.get(where) or LIVERIES[""]
    beside = shapely.union_all(stood) if stood else None
    for t, ln in zip(s["tracks"], lines):
        if beside is None or ln.length < 95 or ln.intersection(beside.buffer(2.4)).length < 60 or rng.random() > .5:
            continue
        body, foot, door, face = look[int(rng.integers(len(look)))]
        T = K.Kit({BLANK: (K.METAL, body, 0), ACCENT: (K.METAL, foot, 0), GILT: (K.METAL, door, 0), SHEET: (K.METAL, face, 0), LEVEL: (K.METAL, "#8b9093", 0), IRON: (K.METAL, "#1f2326", 0), GLASS: (K.GLAZING, "#1c242b", 1.6)})
        n = min(int((ln.length - 8) // CAR[0]), int(rng.choice([4, 5, 8, 8, 10])))
        s0 = 4 + rng.random() * (ln.length - 8 - n * CAR[0])
        for i in range(n):
            a, b = (ln.interpolate(s0 + CAR[0] * (i + f)) for f in (.15, .85))
            d = np.array([b.x - a.x, b.y - a.y])
            _car(T, ((a.x + b.x) / 2, (a.y + b.y) / 2), tuple(d / np.hypot(*d)), y + .32, (i == 0, i == n - 1))
        out.join(T)
        trains += 1
    return trains
