"""Ships that stay: museum ships, hotel ships and tall ships on their moorings, which the map keeps among its buildings.

A ship is known by its name and its shape, long and drawn to a point. Where people have mapped it in parts, its houses, funnels, guns
and masts are the map's; where there is only an outline it gets what a ship of that length has. Hull, deck, boot top, portholes and
rails are made here. They go into the kit with the bridges, as painted steel. Warships under steam have a yard of their own: warship.py."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import kit as K
from . import warship
from .buildings import ACCENT, BLANK, IRON, TRIM, triangles

NAMED = re.compile(r"^(?:HMS|HMCS|HMAS|HMNZS|USS|USCGC|USNS|S\.?S|RMS|M\.?S|M\.?V|M/S|S/S|MY|RRS|TSS|PS|TS|SV|HNLMS|Hr\.? ?Ms\.?|ORP|ARA|BAP|INS|TCG|HDMS|HSwMS|HNoMS|LV|ROKS|KRI|BRP)\b\.? ?[A-Z]", re.U)
KNOWN = re.compile(r"\b(?:museum ship|battleship|cutty sark|götheborg|viking \(ship\)|museumsschiff|navire|af chapman|passat|peking|gorch fock|vasa|star of india|balclutha|aurora \(cruiser\)|hikawa maru|nippon maru|queen mary|rickmer rickmers|cap san diego)\b", re.I)
WAR = re.compile(r"^(?:HMS|HMCS|HMAS|HMNZS|USS|ORP|ARA|BAP|INS|TCG|HDMS|HSwMS|HNoMS|HNLMS|ROKS|KRI|BRP)\b")

NAVAL = re.compile(r"\b(?:battleship|cruiser|destroyer|submarine)\b", re.I)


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


def hull(p: dict, poly) -> bool:
    """Has it the outline of a ship, whatever its name says? Only for what has water about it (the Tattershall Castle on the Thames had become a house)."""
    if poly.geom_type != "Polygon" or not 150 < poly.area < 9000 or p.get("class") in ("houseboat", "pier", "bridge_structure") or p.get("subtype") in ("religious", "residential"):
        return False
    along, long, wide = _sides(poly)
    if not 3.8 * wide < long < 340 or not .6 < poly.area / (long * wide) < .9 or poly.area < .9 * poly.convex_hull.area:
        return False
    at = np.asarray(poly.exterior.segmentize(1).coords) @ along  # at one end at least it runs to a point
    t = (at - at.min()) / (at.max() - at.min())
    across = np.asarray(poly.exterior.segmentize(1).coords) @ np.array([-along[1], along[0]])
    return min(np.ptp(across[t < .04]), np.ptp(across[t > .96])) < .5 * wide


def moored(w, poly, town: bool):
    """The outline of some water without the holes that the ships lying in it have on the map: each came out as an island with walls of its own (the Thames). A ship is told by a building of
    such a name, and in a town by the shape of a hull with no island, street or tree of the map upon it."""
    rings = [shapely.Polygon(r) for p in getattr(poly, "geoms", [poly]) if p.geom_type == "Polygon" for r in p.interiors]
    rings = [r for r in rings if 40 < r.area < 12000]
    if not rings:
        return poly
    near, gone = shapely.STRtree(rings), set()
    of = lambda *kinds: [f for scope in ("near", "mid") for kind in kinds for f in (w.data.get(scope) or {}).get(kind, [])]
    for f in of("building"):
        if f.geom.geom_type == "Polygon" and afloat(f.props, f.geom):
            gone |= {i for i in near.query(f.geom, predicate="intersects") if f.geom.intersection(rings[i]).area > .5 * rings[i].area}
    if town:
        land = set()
        for f in of("land", "land_use", "segment", "place"):
            if f.geom.length < 5000:
                land |= set(near.query(f.geom, predicate="intersects"))
        for i, r in enumerate(rings):
            _, long, wide = _sides(r)
            if i not in land and long > 14 and 3.4 * wide < long < 340 and wide < 45 and .55 < r.area / (long * wide) < .92:
                gone.add(i)
    return shapely.union_all([poly, *(rings[i].buffer(.05) for i in gone)]) if gone else poly


def water_at(w, poly) -> float:
    """The height of the water a hull lies in, or of the ground it was drawn up on."""
    c = poly.centroid
    for g, wet, level in zip(w.grids[:2], w.data.get("water_wet") or [], w.data.get("water_level") or []):
        if wet is None or level is None:
            continue
        x0, z0, x1, z1 = poly.buffer(6).bounds
        (r0, r1), (c0, c1) = g.rc(np.zeros(2), np.array([z0, z1]))[0], g.rc(np.array([x0, x1]), np.zeros(2))[1]
        here = slice(max(int(np.floor(r0)) + 1, 0), max(int(np.ceil(r1)), 0)), slice(max(int(np.floor(c0)) + 1, 0), max(int(np.ceil(c1)), 0))  # (a corner of the ground, and not all of it for each of a town's quays)
        near = np.asarray(wet)[here] > 0
        if near.sum() > 3:
            return float(np.median(np.asarray(level)[here][near]))
    return float(np.ravel(w.height(np.array([c.x]), np.array([c.y])))[0])


def core(p: dict, poly):
    """The part of a ship's outline that a low block may fill, as something for trees and traffic to keep away from, and not show through her sides."""
    name = str(p.get("name") or (p.get("names") or {}).get("primary") or "")
    within = warship.core(name, poly) if WAR.search(name) or NAVAL.search(name) else None
    return poly.buffer(-2.5) if within is None else within


def _plain(colour: str) -> str:
    """Ship's paint is hardly a colour at all. What a map says of it is often one picked by eye against a blue sky."""
    c = np.array([int(colour[k:k + 2], 16) for k in (1, 3, 5)], float)
    if c.max() - c.min() > 70:
        return colour  # really red, or green
    c = c.mean() + (c - c.mean()) * .3
    return "#%02x%02x%02x" % tuple(int(round(v)) for v in c)


def _decks(H, g, y0: float, y1: float, out, away) -> None:
    """What makes a block of steel a ship's house: a row of ports to every deck, the bridge's windows under the roof of the highest, a rail round the top."""
    ring = np.asarray(shapely.geometry.polygon.orient(g.simplify(.1), 1).exterior.coords)[:, :2]
    tall, bridge = y1 - y0, away and g.area > 60 and y1 - y0 > 4
    rows = [(y0 + 2.6 * k + 1.55, .2, 2.4) for k in range(int(tall / 2.6))]
    if bridge and rows:
        rows[-1] = (y1 - 1.05, 0, 1.5)
    for a, b in zip(ring, ring[1:]):
        e, l = b - a, float(np.hypot(*(b - a)))
        if l < 1.2:
            continue
        e = e / l
        n = np.array([e[1], -e[0]])
        if g.contains(shapely.Point((a + b) / 2 + n * .1)):
            n = -n
        N = (float(n[0]), 0.0, float(n[1]))
        for u in range(max(1, math.ceil(l / 12))) if g.area > 9 else ():
            q = [a + e * l * k / math.ceil(l / 12) for k in (u, u + 1)]
            H.bar((q[0][0], y1, q[0][1]), (q[1][0], y1, q[1][1]), .02, 1.0, K.RAIL, ACCENT, size=.33)
        if out.distance(shapely.Point((a + b) / 2 + n * .5)) < .01:
            continue  # against the next house
        for y, r, step in rows:
            many = int((l - .8) / step)
            for t in range(many):
                c = a + e * (l / 2 + (t - (many - 1) / 2) * step) + n * .03
                box = [(math.cos(q) * r, math.sin(q) * r) for q in np.arange(8) * math.pi / 4] if r else [(-.62, -.45), (.62, -.45), (.62, .45), (-.62, .45)]
                P = [(float(c[0] + e[0] * i), float(y + j), float(c[1] + e[1] * i)) for i, j in box]
                if float(np.cross(np.subtract(P[1], P[0]), np.subtract(P[2], P[0])) @ N) < 0:
                    P = P[::-1]
                H.face(P, N, IRON, [(0.0, 0.0)] * len(P))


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
    if (war or NAVAL.search(name)) and (H := warship.raise_warship(s, name)):
        return H
    grey = _plain(s["colour"]) if s["colour"] else ("#8b969c" if war else "#23282d")
    house = grey if s["colour"] else ("#8b969c" if war else "#e9e7df")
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
    houses = [(float(q.get("min_height") or 0), float(q["height"]), g) for q, g in parts if id(g) not in taken and 14 < g.area and str(q.get("roof_shape")) != "skillion"]
    guns = shapely.union_all([g for q, g in parts if q.get("roof_shape") == "skillion" and g.area < 5] or [shapely.Point(1e6, 1e6)])
    summit = max((y for _, y, g in houses if g.area > 60), default=0)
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
            if g.area > 14 and y1 - y0 > 1.8 and not dark and g.distance(guns) > 1 and g.area > .12 * g.length ** 1.5:
                _decks(H, g, at + y0, at + y1, shapely.union_all([o for a, b, o in houses if o is not g and b > y1 - 1] or [shapely.Point(1e6, 1e6)]), y1 > summit - .5)
            if q.get("roof_shape") == "skillion" and g.area < 5:  # small, and sloping: the barrels of a turret
                a = math.radians(float(q.get("roof_direction") or 0))
                f = np.array([math.sin(a), -math.cos(a)])
                H.bar((c.x, at + y1 - .9, c.y), (c.x + f[0] * 5.2, at + y1 - .35, c.y + f[1] * 5.2), .2, None, K.ROD, ACCENT)
    else:
        plain = _bare(poly, war)
        hulltop = max(y for _, y, _, what in plain if what == "house") - .1
        for y0, y1, g, what in plain:
            if g.is_empty or g.geom_type != "Polygon":
                continue
            if what == "mast":
                H.bar((g.centroid.x, at + y0, g.centroid.y), (g.centroid.x, at + y1, g.centroid.y), .34, None, K.ROD, ACCENT)
                continue
            _prism(H, g, at + y0 - .1, at + y1, ACCENT)
            if what == "house":
                _decks(H, g, at + y0 - .1, at + y1, shapely.Point(1e6, 1e6), y1 > hulltop)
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
