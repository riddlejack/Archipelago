"""Ships that stay: museum ships, hotel ships and tall ships on their moorings, which the map keeps among its buildings.

A ship is known by its name and its shape, long and drawn to a point. Where people have mapped it in parts, its houses, funnels, guns
and masts are the map's; where there is only an outline it gets what a ship of that length has. Hull, deck, boot top, portholes and
rails are made here. They go into the kit with the bridges, as painted steel."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import kit as K
from .buildings import ACCENT, BLANK, IRON, TRIM, triangles

NAMED = re.compile(r"^(?:HMS|HMCS|HMAS|HMNZS|USS|USCGC|USNS|S\.?S|RMS|M\.?S|M\.?V|M/S|S/S|MY|RRS|TSS|PS|TS|SV|HNLMS|Hr\.? ?Ms\.?|ORP|ARA|BAP|INS|TCG|HDMS|HSwMS|HNoMS|LV|ROKS|KRI|BRP)\b\.? ?[A-Z]", re.U)
KNOWN = re.compile(r"\b(?:museum ship|battleship|cutty sark|götheborg|viking \(ship\)|museumsschiff|navire|af chapman|passat|peking|gorch fock|vasa|star of india|balclutha|aurora \(cruiser\)|hikawa maru|nippon maru|queen mary|rickmer rickmers|cap san diego)\b", re.I)
WAR = re.compile(r"^(?:HMS|HMCS|HMAS|HMNZS|USS|ORP|ARA|BAP|INS|TCG|HDMS|HSwMS|HNoMS|HNLMS|ROKS|KRI|BRP)\b")


def _sides(poly) -> tuple[np.ndarray, float, float]:
    """The way it points, its length and its breadth."""
    q = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)[:3]
    a, b = q[1] - q[0], q[2] - q[1]
    if np.hypot(*a) < np.hypot(*b):
        a, b = b, a
    return a / np.hypot(*a), float(np.hypot(*a)), float(np.hypot(*b))


def afloat(p: dict, poly) -> bool:
    name = str(p.get("name") or (p.get("names") or {}).get("primary") or "")
    if not (NAMED.search(name) or KNOWN.search(name)) or p.get("subtype") in ("religious", "residential") or p.get("class") in ("church", "chapel", "cathedral"):
        return False
    _, long, wide = _sides(poly)
    return long > 24 and long > 3.4 * wide and poly.area < .92 * long * wide  # a street's end house of that name fills its box


def _prism(M, g, y0: float, y1: float, kind, top=None, tuck: float = 0.0) -> None:
    """An outline raised. `tuck` draws its foot in, as a hull's is."""
    g = shapely.geometry.polygon.orient(g, 1)
    c = np.asarray(g.exterior.coords)[:-1, :2]
    foot, u = c, 0.0
    if tuck:
        m, (d, long, wide) = np.array(g.centroid.coords[0]), _sides(g)
        s = np.array([-d[1], d[0]])
        q = c - m
        foot = m + np.outer(q @ d, d) * (1 - tuck * .5) + np.outer(q @ s, s) * (1 - tuck)
    n = len(c)
    for i in range(n):
        j = (i + 1) % n
        e = c[j] - c[i]
        l = float(np.hypot(*e))
        if l < .02:
            continue
        P = [np.array(v) for v in ((c[i][0], y1, c[i][1]), (c[j][0], y1, c[j][1]), (foot[j][0], y0, foot[j][1]), (foot[i][0], y0, foot[i][1]))]
        N = np.cross(P[1] - P[0], P[3] - P[0])
        N /= max(np.linalg.norm(N), 1e-9)
        mid, out = (P[0] + P[1]) / 2, np.array([e[1], 0, -e[0]])
        if float(N @ out) < 0:
            N, P = -N, P[::-1]
        if float(np.cross(P[1] - P[0], P[2] - P[0]) @ N) < 0:
            P = P[::-1]
        M.face([tuple(map(float, v)) for v in P], tuple(map(float, N)), kind, [(u + float(np.dot(np.array([v[0], v[2]]) - c[i], e / l)), float(v[1])) for v in P])
        u += l
    for t in triangles(g):
        M.level([tuple(v) for v in np.asarray(t)[:, :2]], y1, kind if top is None else top)


def _bare(poly, war: bool) -> list[tuple[float, float, object, str]]:
    """What stands on a deck nobody has mapped: from what height, to what, over which outline, and of what."""
    d, long, wide = _sides(poly)
    s, c = np.array([-d[1], d[0]]), np.array(poly.centroid.coords[0])
    hull = min(.055 * long + 1.5, 15)
    if war or long > 60:
        tiers = [(-.02, .46, .72, .035), (.02, .32, .60, .065), (.06, .18, .46, .095), (.09, .08, .34, .125)]
    else:
        tiers = [(-.08, .34, .60, .07), (-.04, .16, .46, .12)]
    out, low = [], hull
    for at, l, w, high in tiers:
        q = [c + d * long * (at + a * l / 2) + s * wide * b * w / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        top = hull + high * long * .9
        out.append((low, top, shapely.Polygon(q).intersection(poly), "house"))
        low = top
    for k in (-.06, -.20)[: 2 if long > 120 else 1]:
        out.append((hull, hull + .15 * long * .9, shapely.Point(c + d * long * k).buffer(max(.9, wide * .13)), "funnel"))
    for k in (.10, -.30)[: 2 if long > 50 else 1]:
        out.append((hull, hull + min(.24 * long, 38), shapely.Point(c + d * long * k).buffer(.32), "mast"))
    return out


def raise_ship(s: dict) -> K.Kit:
    """The whole of one, into a kit of its own. Heights are over the water it lies in."""
    p, poly, at = s["p"], s["g"], s["at"]
    name = str(p.get("name") or (p.get("names") or {}).get("primary") or "")
    war = bool(WAR.search(name))
    grey = s["colour"] or ("#8b969c" if war else "#23282d")
    house = s["colour"] or ("#8b969c" if war else "#e9e7df")
    H = K.Kit({BLANK: (K.METAL, grey, 0), ACCENT: (K.METAL, house, 0), TRIM: (K.WOOD, "#9a8f7c", 0), IRON: (K.METAL, "#1d1f22", 0)})
    parts = s["parts"]
    d, long, wide = _sides(poly)
    if parts:
        low = [(q["height"], g) for q, g in parts if float(q.get("min_height") or 0) < 1 and g.area > .10 * poly.area]
        deck = min((h for h, g in low), default=.05 * long + 1.5) if low else .05 * long + 1.5
        deck = max((h for h, g in low if g.area > .4 * poly.area), default=deck)
    else:
        deck = min(.055 * long + 1.5, 15)
    shell = poly.simplify(.15)
    _prism(H, shell, at - 1.2, at + .55, IRON, tuck=.10)  # the boot top, black at the water
    ground = [(float(q["height"]), g) for q, g in parts if float(q.get("min_height") or 0) < 1 and g.area > .03 * poly.area and g.buffer(.4).intersection(poly.boundary).length > .25 * g.length]
    sides = ground or [(deck, shell)]
    rest = poly.difference(shapely.union_all([g for _, g in sides]).buffer(.2)) if ground else shapely.Polygon()
    sides += [(deck, g) for g in getattr(rest, "geoms", [rest]) if g.geom_type == "Polygon" and g.area > 4]
    for h, g in sides:
        _prism(H, g.simplify(.1), at + .55, at + h, BLANK, TRIM, tuck=.04)
    taken = {id(g) for _, g in ground}
    if parts:
        for q, g in parts:
            if id(g) in taken:
                continue
            y0, y1, up = float(q.get("min_height") or 0), float(q["height"]), float(q.get("roof_height") or 0)
            y0 = max(y0, deck - .3)
            if y1 - y0 < .3:
                continue
            c = g.centroid
            dark = str(q.get("roof_color") or "").lower() in ("#000000", "black") or str(q.get("facade_color") or "").lower() in ("#000000", "black")
            if g.area < 40 and y1 - y0 > 6 and (up > .3 * (y1 - y0) or g.area < 6):  # a mast on its legs, with a yard or two
                r = max(.16, .20 * math.sqrt(g.area))
                H.bar((c.x, at + y0, c.y), (c.x, at + y1, c.y), max(.12, r * .5), None, K.ROD, ACCENT)
                for a in range(3) if g.area > 5 else ():
                    b = np.array([math.cos(a * 2.094), math.sin(a * 2.094)]) * math.sqrt(g.area) * .62
                    H.bar((c.x + b[0], at + y0, c.y + b[1]), (c.x, at + y0 + (y1 - y0) * .72, c.y), .26, None, K.ROD, ACCENT)
                x = np.array([-d[1], d[0]]) * wide * .22
                for t in (.70, .86):
                    H.bar((c.x - x[0], at + y0 + (y1 - y0) * t, c.y - x[1]), (c.x + x[0], at + y0 + (y1 - y0) * t, c.y + x[1]), .12, None, K.ROD, ACCENT)
                continue
            _prism(H, g.simplify(.05), at + y0, at + y1 - (up if q.get("roof_shape") == "pyramidal" else 0), IRON if dark else ACCENT)
            if q.get("roof_shape") == "skillion" and g.area < 5:  # small, and sloping: the barrels of a turret
                a = math.radians(float(q.get("roof_direction") or 0))
                f = np.array([math.sin(a), -math.cos(a)])
                H.bar((c.x, at + y1 - .9, c.y), (c.x + f[0] * 5.2, at + y1 - .35, c.y + f[1] * 5.2), .2, None, K.ROD, ACCENT)
    else:
        for y0, y1, g, what in _bare(poly, war):
            if g.is_empty or g.geom_type != "Polygon":
                continue
            if what == "mast":
                H.bar((g.centroid.x, at + y0, g.centroid.y), (g.centroid.x, at + y1, g.centroid.y), .34, None, K.ROD, ACCENT)
                continue
            _prism(H, g, at + y0 - .1, at + y1, ACCENT)
            if what == "funnel":
                _prism(H, g.buffer(.05), at + y1 - (y1 - y0) * .14, at + y1 + .1, IRON)
    for h, g in sides:  # portholes along the plates, and rails round the deck
        ring = np.asarray(shapely.geometry.polygon.orient(g.simplify(.1), 1).exterior.coords)[:, :2]
        for a, b in zip(ring, ring[1:]):
            e = b - a
            l = float(np.hypot(*e))
            m = shapely.Point((a + b) / 2)
            if l < 1 or m.distance(poly.boundary) > .6:
                continue
            e, n = e / l, np.array([e[1], -e[0]]) / l
            for k in range(max(1, math.ceil(l / 12))):
                u, v = a + e * l * k / math.ceil(l / 12), a + e * l * (k + 1) / math.ceil(l / 12)
                H.bar((u[0], at + h, u[1]), (v[0], at + h, v[1]), .02, 1.05, K.RAIL, ACCENT, size=.33)
            y = at + h - 1.9
            if h < 3.4:
                continue
            tuck = .04 * wide / 2 * (1.9 / max(h - .55, 1))
            for t in np.arange(1.6, l - 1.2, 2.9):
                c = a + e * t + n * (.03 - tuck)
                w = [(c + e * math.cos(q) * .19, y + math.sin(q) * .19) for q in np.arange(8) * math.pi / 4]
                P = [(float(z[0]), float(j), float(z[1])) for z, j in w]
                N = (float(n[0]), 0.0, float(n[1]))
                if float(np.cross(np.subtract(P[1], P[0]), np.subtract(P[2], P[0])) @ N) < 0:
                    P = P[::-1]
                H.face(P, N, IRON, [(0.0, 0.0)] * 8)
    return H
