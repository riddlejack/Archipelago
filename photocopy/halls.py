"""The roofs of the very large and low: stations, warehouses, factories, market halls.

A roof of a hectare is never one bare sheet, because daylight has to reach the middle. A station has a long canopy over every
platform, glazed along its ridge, or one great arch of iron and glass; a factory has a sawtooth of north lights; a warehouse has
rows of plain rooflights. `plan` says which buildings are such halls and which way they run, from the map's tracks where there
are any; `roof` draws it on every level block. Where the laser saw a roof with a shape, that shape stays.
"""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import shapely

from . import facades as fa
from . import roofs
from .roofs import FLAT, rings

GREAT = 1500.0  # square metres from which a roof needs light from above
IRON_AGE = {"britain", "france", "germany", "low", "italy", "iberia", "alps", "north", "east_europe", "balkans"}  # where trains came in under one arch
BRICK = {"britain", "low", "nyc", "us_east", "north", "germany"}
SHOPS_ABOVE = {"japan", "china"}  # where the railway builds a department store on top of its station


def tracks(w) -> list:
    """Every railway line on the ground or above it near by."""
    out = []
    for s in w.data["near"].get("segment", []):
        p = s.props
        if p.get("subtype") != "rail" or p.get("class") in ("tram", "subway") or s.geom.geom_type != "LineString":
            continue
        out.append(s.geom)
    return out


def station(p: dict, poly, lines=()) -> bool:
    return p.get("class") == "train_station" or p.get("subtype") == "transportation" and p.get("class") in (None, "transportation") and over(poly, lines)[0] >= 2


def over(poly, lines) -> tuple[int, float | None]:
    """How many tracks run under a roof, and which way (radians, in x-z)."""
    n, s, c = 0, 0.0, 0.0
    far = math.sqrt(poly.area)
    for g in lines:
        if not g.intersects(poly):
            continue
        q = g.intersection(poly)
        if q.length < .5 * far:
            continue
        n += 1
        for part in getattr(q, "geoms", [q]):
            if part.geom_type == "LineString":
                d = np.diff(np.asarray(part.coords)[:, :2], axis=0)
                a, l = np.arctan2(d[:, 1], d[:, 0]), np.hypot(d[:, 0], d[:, 1])
                s, c = s + float((l * np.sin(2 * a)).sum()), c + float((l * np.cos(2 * a)).sum())
    return n, math.atan2(s, c) / 2 if n else None


def walls(fam, where: str, part: bool = False, high: float = 0.0):
    """A station's long walls: brick, stone or metal with a few high windows, and no floors of offices. A `part` of one that the map
    draws by itself is a roof over platforms, metal all round. In East Asia one of three floors and up is shops and offices over the tracks."""
    if not part and where in SHOPS_ABOVE and high >= 8.5:
        return fa.FAMILIES["office ribbon"]
    shed = replace(fa.FAMILIES["shed"], name="station", roof=("#8f9496", "#a3a7a8", "#7f8588"))
    if part:
        return replace(shed, walls=("#b4b8b8", "#a5abad"), trim=("#c3c6c4",))
    if where in BRICK:
        return replace(shed, skin=fa.BRICK, walls=fa.FAMILIES["london stock" if where == "britain" else "rowhouse brick"].walls, trim=("#d9d2c2", "#c9c0ac"))
    return replace(shed, skin=fa.ASHLAR if where in IRON_AGE else shed.skin, walls=fam.walls if where in IRON_AGE else shed.walls)


def plan(w, jobs) -> int:
    """Marks the halls among the near buildings; how many there are."""
    lines, n = None, 0
    for j in jobs:
        p, f = j.tags, j.family
        if not j.near or j.poly.area < (300 if f.name == "station" else GREAT) or p.get("thing") or p.get("deck") or p.get("part") and f.name != "station" or j.height > 26 or j.shape not in (None, "flat", "round", "sawtooth"):
            continue
        if lines is None:
            lines = tracks(w)
        rng = np.random.default_rng(j.seed + 31)
        ang, L, W = roofs.principal(j.poly)
        k, way = over(j.poly, lines)
        broad = 2 * j.poly.area / j.poly.length  # of a long strip, its width
        if f.name == "station" and broad < 26 and j.poly.length > 5 * broad:
            form = "canopy"
        elif f.name == "station" or station(p, j.poly, lines) or k >= 3:
            whole = j.poly.area > .82 * L * W
            form = "arch" if j.shape == "round" or whole and 18 < W < 75 and L > 1.3 * W and j.where in IRON_AGE and k != 1 and rng.random() < .5 else "canopies"
        elif f.wall == fa.SHEDS and p.get("class") not in ("greenhouse", "roof"):
            way = None
            form = "sawtooth" if j.shape == "sawtooth" or p.get("class") in ("industrial", "manufacture", "factory") and rng.random() < .4 else "lights"
        else:
            continue
        j.family = replace(f, accent=("#9ba0a1", "#aeb2b2", "#888e90"))  # the colour of sheet metal
        j.tags = {**p, "hall": (form, ang if way is None or form == "arch" else way)}
        n += 1
    return n


def roof(j, M, b, rng) -> list:
    """Draws the hall's roof on one level block; the ground it takes, for the machines to keep clear of."""
    if "hall" not in j.tags or b.kind != FLAT or b.extra or b.poly.area < 250:
        return []
    form, ang = j.tags["hall"]
    inner = b.poly.buffer(-1.3, join_style="mitre")
    if inner.is_empty:
        return []
    y = float(b.top(b.poly.centroid.x, b.poly.centroid.y))
    if form == "canopy":
        return _canopy(M, b.poly, y, ang)
    turned = shapely.transform(inner, lambda p: np.column_stack(roofs._uv(p, ang)))
    u0, v0, u1, v1 = turned.bounds
    return {"arch": _arch, "canopies": _canopies, "sawtooth": _sawtooth, "lights": _lights}[form](M, inner, y, ang, (u0, v0, u1, v1), rng)


def _strips(inner, ang, box, wide, share, least=6.0):
    """Bands of the outline that run the way `ang`, `wide` apart: (outline, the band's middle, half its width)."""
    u0, v0, u1, v1 = box
    n = max(1, round((v1 - v0) / wide))
    step = (v1 - v0) / n
    for i in range(n):
        v, h = v0 + step * (i + .5), step * share / 2
        for p in roofs._parts(roofs._box(u0, v - h, u1, v + h, ang).intersection(inner), 12):
            if p.area > least * 2 * h:
                yield p, v, h


def _cover(M, poly, planes, y0, skins, high=None):
    """A roof of planes over an outline, closed at its sides down to y0; `skins` says what each plane is made of, and `high` what its sides are."""
    from . import buildings as B
    for plane, kind in zip(planes, skins):
        for g, q in roofs.facets(poly, planes):
            if q != plane:
                continue
            for t in roofs.triangles(g):
                n = len(M.K)
                B._slope(M, t, q)
                if kind is not None:
                    M.K[n:] = [kind] * (len(M.K) - n)
    top = lambda s: min(a * s[0] + c * s[1] + k for a, c, k in planes)
    for ring in rings(poly):
        for i in range(len(ring)):
            p, q = ring[i], ring[(i + 1) % len(ring)]
            ts = B._breaks(p, q, planes)
            P = [p + (q - p) * t for t in ts]
            for a, c in zip(P, P[1:]):
                if max(top(a), top(c)) - y0 > .03:
                    M.upright(tuple(a), tuple(c), y0, max(top(a), y0), max(top(c), y0), high if high is not None and min(top(a), top(c)) - y0 > .8 else B.TRIM)


def _tilted(ang, v, slope, y):
    """The plane through height y at the line `v` across, rising by `slope` a metre across."""
    return -slope * math.sin(ang), slope * math.cos(ang), y - slope * v


def _bars(M, inner, ang, us, across, lift=.05, half=.05):
    """Glazing bars: thin strips laid over the glass, across[k] = (v, y) from one side to the other."""
    from . import buildings as B
    c, s = math.cos(ang), math.sin(ang)
    at = lambda u, v, y: (u * c - v * s, y + lift, u * s + v * c)
    ends = np.array([[(u * c - v * s, u * s + v * c) for v in (across[0][0], across[-1][0])] for u in us]).reshape(-1, 2)
    if not len(ends):
        return
    ok = shapely.contains_xy(inner, *ends.T).reshape(-1, 2).all(1)
    for u in np.asarray(us)[ok]:
        for (v, y), (V, Y) in zip(across, across[1:]):
            l = math.hypot(V - v, Y - y)
            g = -(Y - y) / l
            q = [at(u - half, v, y), at(u - half, V, Y), at(u + half, V, Y), at(u + half, v, y)]
            M.face(q[::-1] if _down(q) else q, (-s * g, (V - v) / l, c * g), B.TRIM)


def _down(q) -> bool:
    (ax, _, az), (bx, _, bz), (cx, _, cz) = q[:3]
    return (bx - ax) * (cz - az) - (cx - ax) * (bz - az) > 0


def _canopies(M, inner, y, ang, box, rng):
    from . import buildings as B
    taken, wide, share = [], float(rng.uniform(13, 17)), .86
    fall, lift = float(rng.uniform(.16, .24)), .45
    for p, v, h in _strips(inner, ang, box, wide, share):
        glass = h * .42  # half the width of the glazed ridge, which stands a little over the metal
        rim = y + lift
        _cover(M, p, [_tilted(ang, v - h, fall, rim), _tilted(ang, v + h, -fall, rim)], y, (B.SHEET, B.SHEET))
        ridge = roofs._box(box[0] + 2, v - glass, box[2] - 2, v + glass, ang).intersection(p.buffer(-.8, join_style="mitre"))
        foot = rim + fall * (h - glass) + .3
        for g in roofs._parts(ridge, 8):
            _cover(M, g, [_tilted(ang, v - glass, fall * 1.5, foot), _tilted(ang, v + glass, -fall * 1.5, foot)], foot - .5, (B.GLASS, B.GLASS))
            _bars(M, g, ang, np.arange(box[0] + 3, box[2] - 2, 3.0), [(v - glass + .02, foot), (v, foot + fall * 1.5 * glass), (v + glass - .02, foot)])
        taken.append(p)
    return taken


def _canopy(M, poly, y, ang):
    """One roof over one platform, which bends as the platform does: metal that rises from its edges to a long skylight."""
    from . import buildings as B
    wide = 2 * poly.area / poly.length
    poly = poly.simplify(.25)
    glass = max(roofs._parts(poly.buffer(-.3 * wide, join_style="mitre").simplify(.05), 1), key=lambda g: g.area, default=None)
    if glass is None or glass.area < .1 * poly.area or poly.interiors:
        return []
    y0, y1 = y + .1, y + .35 + .05 * wide
    # what is not glass falls from the skylight's edge to the outline
    for t in roofs.triangles(poly.difference(glass)):
        h = [y1 if glass.distance(shapely.Point(p)) < .01 else y0 for p in t]
        n = len(M.K)
        B._slope(M, t, tuple(np.linalg.solve(np.column_stack([t, np.ones(3)]), h)))
        M.K[n:] = [B.SHEET] * (len(M.K) - n)
    for g, a, c in ((poly, y, y0), (glass, y1, y1 + .3)):
        ring = rings(g)[0]
        for p, q in zip(ring, np.roll(ring, -1, 0)):
            M.upright(tuple(p), tuple(q), a, c, c, B.TRIM)
    ring = rings(glass)[0]
    for p, q in zip(ring, np.roll(ring, -1, 0)):  # bars from one side over to the other
        l = math.hypot(*(q - p))
        n = np.array([p[1] - q[1], q[0] - p[0]]) / max(l, .01)
        if n @ (-math.sin(ang), math.cos(ang)) < .5:
            continue
        for t in np.arange(1.5, l - .5, 3.0):
            a = p + (q - p) / l * t
            bar = shapely.LineString([a, a - n * wide]).intersection(glass)
            if bar.geom_type == "LineString" and bar.length > 1:
                e, f = np.asarray(bar.coords)[[0, -1]]
                M.box((e + f) / 2, tuple(n), (bar.length / 2, .06), y1 + .3, y1 + .38)
    M.level([tuple(p) for p in ring], y1 + .3, B.GLASS)
    return [poly]


def _arch(M, inner, y, ang, box, rng):
    from . import buildings as B
    u0, v0, u1, v1 = box
    mid, half = (v0 + v1) / 2, (v1 - v0) / 2
    rise, n = min(.36 * half, 8.0), 11
    t = np.linspace(-1 + 1 / n, 1 - 1 / n, n) * half
    planes = [_tilted(ang, mid + a, -2 * rise * a / half**2, y + .3 + rise * (1 - (a / half) ** 2)) for a in t]
    _cover(M, inner, planes, y, [B.GLASS if abs(a) < .62 * half else B.SHEET for a in t], high=B.GLASS)
    line = [(mid + a, y + .3 + rise * (1 - (a / half) ** 2)) for a in np.linspace(-.98, .98, 13) * half]
    _bars(M, inner, ang, np.arange(u0 + 1, u1, 3.4), line, .12, .07)
    return [inner]


def _sawtooth(M, inner, y, ang, box, rng):
    from . import buildings as B
    taken, wide, high = [], float(rng.uniform(7, 9)), 2.4
    for p, v, h in _strips(inner, ang, box, wide, 1.0):  # each tooth's glass looks away from the sun
        up = 1 if math.cos(ang) < 0 else -1
        foot = v - up * h
        plane = _tilted(ang, foot, up * high / (2 * h), y + .05)
        _cover(M, p, [plane], y, (B.SHEET,), high=B.GLASS)
        taken.append(p)
    return taken


def _lights(M, inner, y, ang, box, rng):
    """Long low rooflights in rows, with room to walk between."""
    from . import buildings as B
    taken, wide, long, gap = [], float(rng.uniform(9, 13)), float(rng.uniform(6, 14)), float(rng.uniform(3, 6))
    u0, v0, u1, v1 = box
    n, m = int((v1 - v0) // wide), int((u1 - u0) // (long + gap))
    for i in range(n):
        for k in range(m):
            v, u = v0 + (v1 - v0) * (i + .5) / n, u0 + (u1 - u0) * (k + .5) / m
            g = roofs._box(u - long / 2, v - .9, u + long / 2, v + .9, ang)
            if inner.contains(g):
                _cover(M, g, [_tilted(ang, v - .9, .3, y + .3), _tilted(ang, v + .9, -.3, y + .3)], y, (B.GLASS, B.GLASS))
                taken.append(g)
    return taken
