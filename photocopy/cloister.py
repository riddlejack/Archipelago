"""The monasteries of Greece's mainland: Meteora's on their rocks, Athos, Hosios Loukas.

The map draws such a house as one outline, or as a few that touch, round a court. Nobody ever built it whole. It grew wing by wing for five hundred years, each of rough
stone laid in much lime, of its own height, under its own low roof of clay tiles, with small windows below and a wooden gallery that stands out over the drop at
the top. So an outline is cut into the straight pieces it is made of and every piece gets its own floors; and the church in the court is of stone with
brick between, with eight-sided domes of brick on it under tiles. None of it has a height on the map: the receipt says that these are guessed."""

from __future__ import annotations

import hashlib
import math

import numpy as np
import shapely

from . import roofs

FREE = {None, "monastery", "religious", "house", "residential", "roof", "shed", "museum"}
STONE = ("#b3a184", "#a99879", "#bba98c", "#a5937a", "#b09a7c")
STOREY = 3.0


def here(w) -> bool:
    """Whether people built that way there: Greece without the white islands in the south."""
    place = getattr(w, "place", None) or {}
    return place.get("cc") == "GR" and w.frame.lat > 37.0 and not (w.frame.lon > 24.2 and w.frame.lat < 39.7)


def _pieces(poly) -> list:
    """The outline in its straight wings, none longer than about 17 metres or deeper than 13."""
    ang, boxes = roofs.wings(poly, most=max(3, round(poly.area / 95)), full=.9)
    c, s = math.cos(ang), math.sin(ang)
    out = []
    for a, b, e, f in boxes:
        nu, nv = max(1, round((e - a) / 13.5)), max(1, round((f - b) / 12.0))
        for i in range(nu):
            for k in range(nv):
                u, v = np.array([i, i + 1, i + 1, i]) / nu * (e - a) + a, np.array([k, k, k + 1, k + 1]) / nv * (f - b) + b
                q = shapely.make_valid(poly.intersection(shapely.Polygon(np.column_stack([u * c - v * s, u * s + v * c]))))
                out += [g for g in shapely.get_parts(q) if g.geom_type == "Polygon" and g.area > 1]
    big, small = [g for g in out if g.area > 26], [g for g in out if g.area <= 26]
    if not big:
        return [poly]
    for g in small:  # what is left over goes to the wing it leans on
        k = int(np.argmax([g.buffer(.05).intersection(b).area for b in big]))
        whole = shapely.union_all([big[k].buffer(.02, join_style="mitre"), g.buffer(.02, join_style="mitre")])
        if whole.geom_type == "Polygon":
            big[k] = whole.simplify(.1)
    return big


def mark(w, raw: list) -> int:
    """Put the wings of each such house in the place of its outline in `raw` [(tags, outline, near, ...)], and tell the churches among them whose they are."""
    if not here(w):
        return 0
    G = np.array([r[1] for r in raw], object)
    of = lambda p: p.get("class") == "monastery"
    own = [i for i, r in enumerate(raw) if r[2] and of(r[0]) and G[i].area > 90 and not r[0].get("part")]
    if not own:
        return 0
    tree, ward, todo = shapely.STRtree(G), set(own), list(own)
    while todo:  # what touches it is of it too, though nobody wrote that on the map
        for k in tree.query(G[todo.pop()], predicate="dwithin", distance=1.2):
            p = raw[k][0]
            if (k := int(k)) not in ward and raw[k][2] and G[k].area > 25 and p.get("class") in FREE and p.get("subtype") in (None, "religious", "residential") and not p.get("part"):
                ward.add(k)
                todo.append(k)
    for k in {int(k) for i in own for k in tree.query(G[i], predicate="dwithin", distance=9.0)} - ward:
        if raw[k][0].get("class") in ("church", "chapel"):
            raw[k] = ({**raw[k][0], "cloister": True}, *raw[k][1:])
    for i in sorted(ward, reverse=True):
        p, poly, *rest = raw[i]
        parts = sorted(_pieces(poly), key=lambda g: -g.area)
        ground = [w.height(*np.r_[shapely.get_coordinates(g), shapely.get_coordinates(g.centroid)].T) for g in parts]
        crest = float(np.quantile(np.concatenate(ground), .85))  # the top of the rock: a wing that hangs over the edge has more wall under it, not a lower roof
        most = 3 if poly.area > 300 else 2
        new = []
        for k, (g, y) in enumerate(zip(parts, ground)):
            seed = int(hashlib.sha1(f"{p['id']}/{k}".encode()).hexdigest()[:8], 16)
            floors = max(1, most - seed % 2 - (seed // 7 % 3 == 0))
            floor = max(float(np.median(y)), crest - 7.0)
            own_ = {a: b for a, b in p.items() if a not in ("height", "num_floors", "roof_shape", "roof_height", "roof_orientation", "min_height", "names", "name", "class", "subtype", "parts")}
            new.append(({**own_, "id": p["id"] if not k else f"{p['id']}/{k}", "name": p.get("name") if not k else None, "names": p.get("names") if not k else None, "monastic": True, "stands": floor, "height": float(p["height"]) if p.get("height") and k == 0 else floors * STOREY + .5 + (seed // 11 % 5) * .25,
                         "num_floors": None, "roof_shape": "hipped" if seed % 3 else "gabled", "facade_material": "granite", "facade_color": STONE[seed // 5 % len(STONE)], "roof_material": "roof_tiles"}, g, *rest))
        raw[i:i + 1] = new
    w.note("monasteries of Greece", "invented", "Overture buildings, class monastery", f"{len(ward)} outlines cut into their wings; floors, galleries and stone by the way they are built there")
    return len(ward)
