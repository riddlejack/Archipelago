"""The palaces that the free towns of Italy built for themselves between 1200 and 1400, and the tower houses of their great families.

A name tells them: a Palazzo Vecchio, Pubblico, dei Priori or del Podestà is no Renaissance palace with a gable over every window. It is a strong house: rough
walls with hardly an opening below, two rows of windows two or three arches wide, and on top a gallery that stands out on corbels with teeth along its edge.
Tuscany and Umbria built them of brown stone as it broke; Siena of brick over stone; the plain of the Po of brick, with arcades to walk under and teeth notched
like a swallow's tail. Where the map draws a tower in one, it ends in a gallery of its own with a small open belfry above.

The map knows neither their age nor their stone, so the region says both (`one`, `family`); outline, floors and the tower's height are the map's."""

from __future__ import annotations

import math
import re
from dataclasses import replace

import numpy as np
import shapely

from . import facades as fa, masses as ms, ornament as o, roofs
from .ornament import BLANK, SHEET, at

NAME = re.compile(r"palazzo\s+(vecchio|pubblico|pretorio|spini|davanzati|della signoria|dei priori|dei consoli|dei capitani|del capitano|del popolo|del podest[àa]|(di )?re enzo|d[’']accursio|dei notai|"
                  r"degli anziani|del broletto|del governatore)\b|(palazzo del |^)bargello\b|^(il )?broletto\b|\barengario\b", re.I)
TOWN = re.compile(r"palazzo\s+(comunale|del comune|civico)\b", re.I)  # in Tuscany and Umbria most of these are as old; elsewhere few
TOWER = re.compile(r"^(casa[- ])?torre\s+(dei|degli|della|delle|del|di|de['’])\s*\w", re.I)
NOT = re.compile(r"\b(hotel|b&b|residenza|ristorante|museo del|teatro|scuola)\b", re.I)
HILLS = (42.2, 44.15, 9.9, 13.4)  # south, north, west, east: Tuscany, Umbria and the Marche
SIENA = (43.318, 11.331, .12)  # and how far, in degrees, they burnt bricks for want of good stone
STONE = ("#c39c62", "#ba9259", "#caa66f")  # (the sandstone of the hills has gone brown and gold with age; pictures of rough stone take color away)
BRICK = ("#a5664a", "#ad7152", "#9c5f45")
TRAVERTINE = "#b9ab95"
TRODDEN = "#947464"  # (bricks underfoot are rubbed and gray with dust: Sentinel-2 has the Campo at 140, 122, 108, its haze and pale lines with it)


def called(p: dict) -> str:
    return p.get("name") or (p.get("names") or {}).get("primary") or ""


def of(lat: float, lon: float) -> str:
    """How they are built there: "stone", "siena" or "plain"."""
    if math.hypot(lat - SIENA[0], (lon - SIENA[1]) * .73) < SIENA[2]:
        return "siena"
    return "stone" if lat < HILLS[1] else "plain"


FIELDS = 9  # of brick, for the Nine who ruled Siena when its Campo was laid
RIB = .55  # metres: how broad the lines of pale stone between them are


def shell(w) -> int:
    """The floor of the square before such a palace, where they burnt bricks for want of good stone: red brick on edge, laid herringbone, with lines of travertine that run
    together at the palace's foot. The map knows the outline of it, and at most says "paving_stones". Gives how many square metres."""
    f, near = w.frame, w.data["near"]
    if (w.place or {}).get("cc") != "IT" or of(f.lat, f.lon) != "siena":
        return 0
    halls = [q.geom for q in near.get("building", []) if one(q.props, q.geom.area, "IT", f.lat, f.lon)]
    seen = shapely.union_all([q["geom"] for q in w.data.get("grounds") or []])
    done = []
    for q in sorted((q for q in near.get("land_use", []) if (q.props.get("class") or "") in ("plaza", "pedestrian") and q.geom.geom_type == "Polygon" and
                     q.props.get("surface") in ("paving_stones", "bricks", "brick")), key=lambda q: q.geom.area):
        g = shapely.make_valid(q.geom).difference(shapely.union_all([seen, *done]))
        hall = min(halls, key=g.distance, default=None)
        if hall is None or g.is_empty or g.area < 900 or g.distance(hall) > 14:
            continue
        done.append(g)
        # its lines run from the lowest point, before the middle of the palace's front
        foot = shapely.shortest_line(g, hall)
        front = shapely.boundary(hall).intersection(g.buffer(16))
        foot = np.array(shapely.shortest_line(g, front.centroid if not front.is_empty else foot).coords[0])
        v = shapely.get_coordinates(shapely.segmentize(g.exterior if g.geom_type == "Polygon" else g.convex_hull.exterior, 1.0)) - foot
        far = np.hypot(*v.T) > 8
        mid = np.array(g.centroid.coords[0]) - foot
        turn = np.arctan2(*np.stack([mid[0] * v[:, 1] - mid[1] * v[:, 0], v @ mid]))[far]
        lo, hi, at = turn.min(), turn.max(), math.atan2(mid[1], mid[0])
        long = np.hypot(*v.T).max() + 5
        ways = at + lo + (hi - lo) * np.arange(1, FIELDS) / FIELDS
        lines = shapely.union_all([shapely.LineString([foot + 4 * d, foot + long * d]).buffer(RIB / 2, cap_style="flat") for d in np.column_stack([np.cos(ways), np.sin(ways)])]).intersection(g)
        parts = lambda q: [p for p in getattr(q, "geoms", [q]) if p.geom_type == "Polygon" and p.area > 1]
        w.data.setdefault("grounds", []).extend([dict(geom=p, laid="stone", colour=TRAVERTINE, along=None) for p in parts(lines)] +
                                                [dict(geom=p, laid="herringbone", colour=TRODDEN, along=None) for p in parts(g.difference(lines))])
    return round(sum(g.area for g in done))


def one(p: dict, area: float, cc: str, lat: float, lon: float) -> bool:
    """Is it a town's own palace of that time?"""
    name = called(p)
    if cc not in ("IT", "SM") or lat < 41.6 or area < 160 or not name or NOT.search(name):
        return False
    return bool(NAME.search(name) or HILLS[0] < lat < HILLS[1] and HILLS[2] < lon < HILLS[3] and TOWN.search(name))


def tower_house(p: dict, area: float, height: float, cc: str, lat: float, lon: float):
    """The family of a house that the map calls some family's tower, or None."""
    if cc != "IT" or not 41.6 < lat < 46 or area > 420 or height < 8 or not TOWER.match(called(p)):
        return None
    f = fa.FAMILIES["tower house"]
    if height > 3 * math.sqrt(area):  # one that kept its height is blind but for a slit here and there
        f = replace(f, fh=6.5, gh=7.5, bay=6.0, ww=.55, wh=1.4, sill=2.2, shutters=0, sides=1)
    return f if of(lat, lon) == "stone" else replace(f, skin=fa.BRICK, walls=BRICK)


def family(lat: float, lon: float, p: dict):
    f, how = fa.FAMILIES["castle hall"], of(lat, lon)
    brick = p.get("facade_material") == "brick" or how != "stone" and p.get("facade_material") is None
    return replace(f, skin=fa.BRICK if brick else fa.RUBBLE, walls=BRICK if brick else STONE, trim=("#cfc2a6", "#c6b797") if brick else ("#a5967c", "#9b8c72"), roof=("#a8704f", "#9a6448", "#b07a5a"), roof_skin=fa.TILE)


def merlons(M, a, d, L: float, y: float, h: float, tail: bool, thick: float = .55) -> None:
    """The teeth along one side: blocks a little higher than wide, or each notched like a swallow's tail."""
    n = max(1, round(L / 2.3 - .5))
    w = L / (2 * n + 1)
    for k in range(n + 1):
        u = (2 * k + .5) * w
        if not tail:
            M.box(at(a, d, u, -thick / 2), d, (w / 2, thick / 2), y, y + h, BLANK)
            continue
        q = lambda x, v, e: ((c := at(a, d, u + x, e))[0], y + v, c[1])
        r, s, low = w / 2, o.out(d), h * .62
        for x0, x1, v0, v1 in ((-r, 0, h * 1.15, low), (0, r, low, h * 1.15)):
            M.face([q(x0, 0, 0), q(x1, 0, 0), q(x1, v1, 0), q(x0, v0, 0)], (s[0], 0, s[1]), BLANK, [(x0 + 4, 0), (x1 + 4, 0), (x1 + 4, 1), (x0 + 4, 1)])
            M.face([q(x1, 0, -thick), q(x0, 0, -thick), q(x0, v0, -thick), q(x1, v1, -thick)], (-s[0], 0, -s[1]), BLANK, [(4 - x1, 0), (4 - x0, 0), (4 - x0, 1), (4 - x1, 1)])
            t, l = (v1 - v0) / (x1 - x0), math.hypot(1, (v1 - v0) / (x1 - x0))
            M.face([q(x0, v0, 0), q(x1, v1, 0), q(x1, v1, -thick), q(x0, v0, -thick)], (-d[0] * t / l, 1 / l, -d[1] * t / l), BLANK, [(x0 + 4, 0), (x1 + 4, 0), (x1 + 4, thick), (x0 + 4, thick)])
        for x, way in ((-r, -1), (r, 1)):
            e = [q(x, 0, -thick), q(x, 0, 0), q(x, h * 1.15, 0), q(x, h * 1.15, -thick)]
            M.face(e if way < 0 else e[::-1], (d[0] * way, 0, d[1] * way), BLANK, [(0, 0), (thick, 0), (thick, 1), (0, 1)])


def gallery(M, poly, y: float, deep: float, high: float, tail: bool, fine: bool, bay: float = 1.55) -> float:
    """A walk that stands out all round over little arches on corbels, its wall and its teeth. `y` is where it begins; the height of its floor comes back."""
    ring = shapely.geometry.polygon.orient(poly, 1)
    wide = ring.buffer(deep, join_style="mitre", mitre_limit=2.5)
    P = ms.corners(shapely.Polygon(wide.exterior))
    rise, floor = bay * .95, y + bay * .95 + .35
    top = floor + high
    for i in range(len(P)):
        a, b = np.asarray(P[i], float), np.asarray(P[(i + 1) % len(P)], float)
        L = math.hypot(*(b - a))
        if L < .15:
            continue
        d, n = (b - a) / L, max(1, round(L / bay))
        M.upright(a, b, floor, top, top, BLANK)
        back = lambda u: at(a, d, u, -.55)
        M.upright(back(L), back(0), floor, top, top, BLANK)
        M.face([(*(q := at(a, d, 0))[:1], top, q[1]), (*(q := at(a, d, L))[:1], top, q[1]), (*(q := back(L))[:1], top, q[1]), (*(q := back(0))[:1], top, q[1])], (0, 1, 0), BLANK, [(0, 0), (L, 0), (L, 1), (0, 1)])
        merlons(M, a, d, L, top, 1.25, tail)
        s, out = L / n, o.out(d)
        if not fine:
            M.upright(a, b, y + rise * .55, floor, floor, BLANK)
            continue
        q = lambda x, v, e=0.0: ((c := at(a, d, x, e))[0], v, c[1])
        r = s * .40
        A = [(r * math.cos(t), y + rise - r + r * math.sin(t)) for t in np.linspace(math.pi, 0, 7)]
        for k in range(n):
            m = (k + .5) * s
            edge = [(-s / 2, A[0][1]), *A, (s / 2, A[-1][1])]
            for (x0, v0), (x1, v1) in zip(edge, edge[1:]):
                M.face([q(m + x0, v0), q(m + x1, v1), q(m + x1, floor), q(m + x0, floor)], (out[0], 0, out[1]), BLANK, [(m + x0, 0), (m + x1, 0), (m + x1, 1), (m + x0, 1)])
            for (x0, v0), (x1, v1) in zip(A, A[1:]):  # the vault behind each arch
                l = math.hypot(x1 - x0, v1 - v0)
                nx, ny = (v1 - v0) / l, -(x1 - x0) / l
                M.face([q(m + x0, v0, -deep), q(m + x1, v1, -deep), q(m + x1, v1), q(m + x0, v0)], (d[0] * nx, ny, d[1] * nx), BLANK, [(0, 0), (l, 0), (l, deep), (0, deep)])
        for k in range(n + 1):  # three stones one over another, each farther out
            u = min(max(k * s, .12), L - .12)
            for v, e in ((0, .42), (.33, .72), (.66, 1.0)):
                e, v0 = e * deep, y - .35 + v * (rise - r + .35)
                M.box(at(a, d, u, e / 2 - deep), d, (s * .09, e / 2), v0, y + rise - r + .02, BLANK, under=True)
    return floor


def belfry(M, poly, g: float, H: float, base: float, tail: bool, fine: bool) -> float:
    """The tower: a sheer shaft with a slit here and there, a gallery that stands out, an open belfry on four piers with teeth of its own, and a small copper cap."""
    box = np.asarray(shapely.geometry.polygon.orient(poly.minimum_rotated_rectangle, 1).exterior.coords)[:4, :2]
    c, d = box.mean(0), (box[1] - box[0]) / np.hypot(*(box[1] - box[0]))
    side = math.sqrt(poly.area)
    P = ms.corners(shapely.Polygon(box))
    y1 = g + .74 * H
    o.slab(M, P, base, y1 + 2, BLANK)
    for i in range(4):
        a, b = np.asarray(P[i], float), np.asarray(P[(i + 1) % 4], float)
        L = math.hypot(*(b - a))
        e = (b - a) / L
        for k in range(int((y1 - g - 12) // 9)):
            o.opening(M, a, e, L / 2, .6, y1 - 6 - 9 * k, y1 - 4.2 - 9 * k, 2, frame=.12, proud=.05, sill=False, fine=fine)
    floor = gallery(M, shapely.Polygon(P), y1, min(1.3, .16 * side), 2.0, tail, fine, bay=1.3)
    for t in roofs.triangles(shapely.Polygon(P).buffer(min(1.3, .16 * side) - .3, join_style="mitre")):
        _flat(M, t, floor)
    top = g + .93 * H
    half, r = side * .33, side * .085
    for x in (-1, 1):
        for z in (-1, 1):
            q = (c[0] + d[0] * x * half - d[1] * z * half, c[1] + d[1] * x * half + d[0] * z * half)
            o.lathe(M, q, [(r * 1.3, floor), (r * 1.3, floor + .4), (r, floor + .5), (r * .95, top - 2.6), (r * 1.35, top - 1.9), (r * 1.35, top - 1.5)], 12 if fine else 6, BLANK)
    lid = shapely.Polygon(o.square(c, d, half + r * 1.4))
    o.slab(M, ms.corners(lid), top - 1.5, top, BLANK)
    q = lid.exterior.coords[:4]
    q = q if shapely.LinearRing(q).is_ccw else q[::-1]
    M.face([(x, top - 1.5, z) for x, z in q], (0, -1, 0), BLANK, [(0, 0), (1, 0), (1, 1), (0, 1)])
    o.battlements(M, ms.corners(lid), top, h=1.1, step=1.1, fine=fine, proud=.25)
    o.tent(M, o.square(c, d, half * .8), top, (c[0], g + H - 1.2, c[1]), SHEET)
    o.finial(M, c, g + H - 1.4, 1.4, o.GILT)
    return g + H


def _flat(M, t, y: float) -> None:
    from . import buildings as B
    B._slope(M, t, (0.0, 0.0, y))


def tall(p: dict) -> list:
    """The towers that the map draws in it: outline and height."""
    parts = p.get("parts") or []
    body = max((q.get("height") or 0 for q, g in parts if g.area > 300), default=0) or 20
    return [(g, float(q["height"])) for q, g in parts if (q.get("height") or 0) > max(1.4 * body, 26) and 8 < g.area < 260]


def raise_one(j, M, look, rng):
    from . import buildings as B
    p, g, fine = j.tags, j.ground, j.near
    lat, lon = p.get("at") or (43.7, 11.2)
    how, A = of(lat, lon), j.poly.area
    tail = how == "plain"
    towers = tall(p)
    H = float(np.quantile(j.laser[2], .7)) - g if j.laser is not None else 0
    if not H:
        H = p.get("height") if p.get("height") and not towers else (p["num_floors"] * (7.2 if A > 2000 else 6.2) if p.get("num_floors") else 12 + .3 * math.sqrt(A))
    H = float(np.clip(H, 11, 36)) - 4.6  # to the foot of the gallery, whose teeth are the top
    body = max(roofs._parts(j.poly.simplify(.5).buffer(0)), key=lambda q: q.area)
    body = shapely.geometry.polygon.orient(body, 1)
    y1 = g + H
    P = ms.corners(shapely.Polygon(body.exterior))
    floors = 3 if H > 17 else 2
    low = H * (.40 if floors == 3 else .46)
    way = np.array([0.0, 1.0])
    if j.edges is not None:
        from .towers import street
        way = street(j)
    fronts = []
    for i in range(len(P)):
        a, b = np.asarray(P[i], float), np.asarray(P[(i + 1) % len(P)], float)
        L = math.hypot(*(b - a))
        if L < .05:
            continue
        d = (b - a) / L
        M.upright(a, b, j.base - .4, y1 + 2, y1 + 2, BLANK)
        by = min((shapely.LineString([a, b]).distance(t.centroid) for t, _ in towers), default=0.0)  # (the tower stands over the front)
        fronts.append((L / (4 + by) if towers and L > 9 else 0 if towers else L * max(0.0, float(np.dot(o.out(d), way))), len(fronts), a, d, L))
        if L < 3.2:
            continue
        n = max(1, round(L / 5.6))
        for k in range(n):
            u = (k + .5) * L / n
            for f in range(floors - 1):
                foot = g + low + f * (H - low) / (floors - 1) + .9
                high = min(3.6, (H - low) / (floors - 1) - 1.7)
                o.lights(M, a, d, u, min(2.5 if how == "stone" else 3.1, L / n * .7), foot, foot + high, 2 if how == "stone" else 3, 3 if how == "siena" else 2, fine=fine)
                if fine:  # one round arch over the pair
                    o.opening(M, a, d, u, min(2.9, L / n * .8), foot, foot + high + .75, 2, kind=None, frame=.2, proud=.09, sill=False)
            if how == "stone" and fine:
                o.opening(M, a, d, u, .8, g + low * .62, g + low * .62 + 1.1, 0, frame=.14, proud=.05)
            elif how != "stone" and low > 5 and L / n > 3.4:  # men met under these, and sold grain
                o.opening(M, a, d, u, L / n * .68, g + .05, g + min(low - 1, 5.6), 2 if how == "plain" else 3, frame=.28, proud=.12, sill=False, fine=fine)
        for f in range(floors - 1):
            y = g + low + f * (H - low) / (floors - 1) + .7
            M.ledge(a, b, y - .18, y, .14, ends=False)
    if fronts and how == "stone":
        _, _, a, d, L = max(fronts)
        o.door(M, a, d, L * (.42 if L > 14 else .5), min(2.8, L * .3), g + .3, min(4.6, low * .6), 2, steps=2, fine=fine, y_ground=j.base)
    deep = 1.15 if A > 500 else .8
    floor = gallery(M, shapely.Polygon(body.exterior), y1, deep, 1.7 if A > 500 else 1.2, tail, fine)
    deck = body.buffer(deep - .3, join_style="mitre", mitre_limit=2.5)
    for q in roofs._parts(deck):
        for t in roofs.triangles(q):
            _flat(M, t, floor)
    top = floor + 3
    for q in roofs._parts(body.buffer(-.9, join_style="mitre"), 20):
        for b in roofs.ranges(q, floor, .33):
            for f, plane in roofs.facets(b.poly, b.planes):
                for t in roofs.triangles(f):
                    B._slope(M, t, plane)
                    top = max(top, *(plane[0] * x + plane[1] * z + plane[2] for x, z in t))
    for h in body.interiors:  # the court: plain walls, a row of arches below, windows above
        q = np.asarray(h.coords)[:-1, :2]
        q = q[::-1] if shapely.LinearRing(q).is_ccw == shapely.LinearRing(P).is_ccw else q
        for i in range(len(q)):
            a, b = q[i], q[(i + 1) % len(q)]
            L = math.hypot(*(b - a))
            if L < .05:
                continue
            M.upright(a, b, j.base - .4, floor + .4, floor + .4, BLANK)
            for k in range(n := int(L // 4)):
                u = (k + .5) * L / n
                o.opening(M, a, (b - a) / L, u, 2.6, g, g + 4.4, 2, frame=.25, sill=False, fine=fine)
                o.opening(M, a, (b - a) / L, u, 1.2, g + low + 1.5, g + low + 4, 2, frame=.16, fine=fine)
    for t, h in towers:
        top = max(top, belfry(M, t, g, h, y1 - 1, tail, fine))
    return top, False, False
