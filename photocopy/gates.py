"""Torii: the gate before a Shinto shrine, which maps hardly ever have, for everybody knows it stands there.

`find` takes the shrines from the map's buildings and puts a gate where the way in leaves the street; `raise_torii` builds it."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely
import shapely.ops

from . import ornament as o
from . import surface

SHRINE = re.compile(r"(?:神社|神宮|八幡宮|八幡神社|天満宮|天神社|大社|東照宮|稲荷(?:神社|大明神|社)?|大明神|權現|権現)$|\b(?:shrine|jinja|jingu|jingū|taisha|inari|hachimangu|hachimangū|tenmangu)\b", re.I)
GREAT = re.compile(r"神宮$|大社$|\b(?:jingu|jingū|taisha)\b", re.I)
INARI = re.compile(r"稲荷|豐榮|豊栄|\binari\b", re.I)
NOT = ("residential", "commercial", "education", "medical", "industrial", "transportation")
FAR = 75.0  # metres from a shrine to the street its gate stands on


def _name(p: dict) -> str:
    return str(p.get("name") or (p.get("names") or {}).get("primary") or "")


def find(w, raw) -> list[tuple[object, dict]]:
    """(outline of its two feet and what is between them, tags) of each gate."""
    if (w.place.get("cc") or "") != "JP":
        return []
    halls: list[tuple[str, object]] = []
    for p, poly, near, *_ in sorted(raw, key=lambda r: -r[1].area):  # the great hall speaks for the small ones about it
        name = _name(p)
        if near and SHRINE.search(name) and p.get("subtype") not in NOT and poly.area < 2500 and all(poly.distance(q) > 45 for _, q in halls):
            halls.append((name, poly))
    if not halls:
        return []
    ways = [f for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("subtype") == "road" and not surface.raised(f)]
    streets = [f for f in ways if f.props.get("class") not in ("footway", "path", "steps", "cycleway", "motorway", "trunk", "track", None)]
    if not streets:
        return []
    tree, houses = shapely.STRtree([f.geom for f in streets]), shapely.STRtree([r[1] for r in raw])
    paths = [f for f in ways if f.props.get("class") in ("footway", "path", "steps", "pedestrian")]
    walks = shapely.STRtree([f.geom for f in paths]) if paths else None
    g, out = w.grids[0], []
    for name, poly in halls:
        c = poly.centroid
        best = None
        if walks is not None:  # the path that comes to the shrine from the street, where it was mapped
            for k in walks.query(poly.buffer(9), predicate="intersects"):
                for end in (0, -1):
                    e = shapely.Point(paths[k].geom.coords[end])
                    s = streets[int(tree.nearest(e))]
                    if 7 < e.distance(poly) < 2 * FAR and e.distance(s.geom) < surface.width_of(s) / 2 + 4 and (best is None or e.distance(c) < best[0].distance(c)):
                        inner = paths[k].geom.interpolate(6 if end == 0 else paths[k].geom.length - 6)
                        best = e, s, np.array([inner.x - e.x, inner.y - e.y])
        if best is None:
            for k in tree.query_nearest(c, max_distance=FAR):
                e = shapely.ops.nearest_points(streets[k].geom, c)[0]
                best = e, streets[k], np.array([c.x - e.x, c.y - e.y])
        if best is None or np.hypot(*best[2]) < 1:
            continue
        e, s, way = best
        way = way / np.hypot(*way)
        tall = float(np.clip(2.5 + .11 * math.sqrt(poly.area) + (4.2 if GREAT.search(name) else 0), 2.8, 10))
        foot = shapely.ops.nearest_points(s.geom, e)[0]
        edge = shapely.ops.nearest_points(poly, e)[0]
        for q in [np.array([foot.x, foot.y]) + way * on for on in np.arange(surface.width_of(s) / 2 + 1.6, 22, 1.2)] + [np.array([edge.x, edge.y]) - way * on for on in np.arange(14, 4, -1.2)]:  # on the street, or before the hall if its neighbours leave no room there
            across = np.array([-way[1], way[0]]) * tall * .5
            shape = shapely.LineString([q - across, q + across]).buffer(tall * .07, cap_style="square")
            if g.contains(*q, 6) and poly.distance(shape) > 2 and not len(houses.query(shape.buffer(.3), predicate="intersects")):
                out.append((shape, dict(class_="torii", name=name, height=tall, min_height=0.0, way=(float(way[0]), float(way[1])), red=bool(INARI.search(name)) or poly.area < 200 and (int(abs(c.x) * 7 + abs(c.y) * 3) % 10 < 4))))
                break
    return out


def _beam(M, c, along, half, y, high, deep, lift, kind, flare=0.0) -> None:
    """A beam across the gate that rises toward its ends."""
    a, d = np.array(along), np.array([-along[1], along[0]])
    t = np.linspace(-1, 1, 13)
    x, up, w = t * half, lift * np.abs(t) ** 2.4, deep * (1 + flare * np.abs(t) ** 2)
    def P(i, side, top):
        q = np.array(c) + a * x[i] + d * side * w[i] / 2
        return float(q[0]), float(y + up[i] + (high * (1 + .25 * flare * t[i] ** 2) if top else 0)), float(q[1])

    for i in range(len(t) - 1):
        for side in (1, -1):
            n = (float(d[0] * side), 0.0, float(d[1] * side))
            q = [P(i, side, 0), P(i + 1, side, 0), P(i + 1, side, 1), P(i, side, 1)]
            _put(M, q, n, kind)
        for top in (0, 1):
            s = (up[i + 1] - up[i]) / (x[i + 1] - x[i])
            n = np.array([-s * a[0], 1.0, -s * a[1]]) / math.sqrt(1 + s * s) * (1 if top else -1)
            _put(M, [P(i, -1, top), P(i + 1, -1, top), P(i + 1, 1, top), P(i, 1, top)], tuple(map(float, n)), kind)
    for i, s in ((0, -1), (len(t) - 1, 1)):
        _put(M, [P(i, -1, 0), P(i, 1, 0), P(i, 1, 1), P(i, -1, 1)], (float(a[0] * s), 0.0, float(a[1] * s)), kind)


def _put(M, q, n, kind) -> None:
    if float(np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0])) @ np.array(n)) < 0:
        q = q[::-1]
    M.face(q, n, kind, [M.lay(p[0], p[2]) if abs(n[1]) > .7 else (p[0] + p[2], p[1]) for p in q])


def raise_torii(j, M, look, rng):
    """Two posts leaning in a little, a tie beam through them, and two beams on top, the upper one curved up at its ends."""
    from .buildings import BLANK, IRON, TRIM
    t = j.tags
    c, H, way = (j.poly.centroid.x, j.poly.centroid.y), float(t["height"]), t["way"]
    along, g, red = (-way[1], way[0]), j.ground, t["red"]
    r, half = H * .042, H * .40
    a = np.array(along)
    for s in (-1, 1):
        foot = np.array(c) + a * s * half
        o.lathe(M, tuple(foot), [(r * 1.7, j.base - .3), (r * 1.7, g + r * .9), (r * 1.45, g + r * 1.4), (0, g + r * 1.4)], 16, TRIM)
        n, y = 14, [g + r * 1.2, g + H * .90]
        last = None
        for k, h in enumerate(np.linspace(*y, 6)):  # it leans in by a hand's breadth or two
            m = foot - a * s * H * .035 * (h - g) / H
            ring = [(m + r * (1 - .14 * (h - g) / H) * np.array([math.cos(q), math.sin(q)]), q) for q in np.arange(n) * o.TAU / n]
            if last:
                for i in range(n):
                    (p0, q0), (p1, _) = last[1][i], last[1][(i + 1) % n]
                    (u0, _), (u1, _) = ring[i], ring[(i + 1) % n]
                    q = q0 + math.pi / n
                    _put(M, [(p0[0], last[0], p0[1]), (p1[0], last[0], p1[1]), (u1[0], h, u1[1]), (u0[0], h, u0[1])], (math.cos(q), 0.0, math.sin(q)), IRON if red and k == 1 and H < 5 else BLANK)
            last = (h, ring)
    M.box(c, along, (half + H * .11, r * .55), g + H * .70, g + H * .765, BLANK, under=True)  # the tie
    for s in (-1, 1):  # wedges where it goes through the posts
        q = np.array(c) + a * s * (half - H * .025 + r * 1.25)
        M.box(tuple(q), along, (r * .35, r * .75), g + H * .765, g + H * .785, BLANK)
    M.box(c, along, (H * .035, r * .5), g + H * .765, g + H * .90, BLANK)
    M.box((c[0] - way[0] * r * .7, c[1] - way[1] * r * .7), along, (H * .045, r * .2), g + H * .755, g + H * .91, IRON if red else TRIM, under=True)  # the shrine's name, on a board
    _beam(M, c, along, half + H * .13, g + H * .89, H * .05, r * 2.0, H * .035, BLANK)
    _beam(M, c, along, half + H * .19, g + H * .94, H * .055, r * 2.7, H * .05, IRON if red else BLANK, flare=.25)
    if j.near:  # a rope of rice straw under the tie, with paper streamers folded like lightning
        y = lambda v: g + H * (.665 - .035 * (1 - v * v))
        P = [np.array(c) + a * v * (half - r) for v in np.linspace(-1, 1, 11)]
        for u, v, p, q in zip(np.linspace(-1, 1, 11), np.linspace(-1, 1, 11)[1:], P, P[1:]):
            k = H * .012 * (1.6 - abs(u + v) / 2)
            for sx, sy in ((1, 0), (0, 1), (-1, 0), (0, -1)):
                e = lambda m, h, i, l: (m[0] + way[0] * k * i, h + k * l, m[1] + way[1] * k * i)
                i0, l0, i1, l1 = sx - sy, sy + sx, sx + sy, sy - sx
                _put(M, [e(p, y(u), i0, l0), e(q, y(v), i0, l0), e(q, y(v), i1, l1), e(p, y(u), i1, l1)], (float(way[0] * sx), float(sy), float(way[1] * sx)), TRIM)
        for v in (-.6, -.2, .2, .6):
            m, wide, h = np.array(c) + a * v * (half - r), H * .016, y(v)
            for k in range(4):
                M.box(tuple(m + a * wide * (.7 if k % 2 else -.3)), along, (wide, .006), h - H * .026 * (k + 1), h - H * .026 * k, TRIM)
    return g + H, False, False
