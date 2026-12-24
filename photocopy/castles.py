"""Which buildings are a castle's.

The map seldom says it of the buildings: Neuschwanstein is a point with a name and twenty outlines round a court that say only that they are of stone. A builder
that knew no better gave them what stands that high elsewhere, floors of offices. So a castle's name is carried over to whatever stands wall to wall with it, and
those outlines get walls of cut stone or plaster with small windows (facades.py, "castle"), and steep caps on their towers."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

NAME = re.compile(r"\bcastle\b|schloss\b|\bburg\b|festung|ch[âa]teau|castell[oa]?\b|\bcastillo\b|\bcastelo\b|\balc[áa]zar\b|\bz[áa]mek\b|\bhrad\b|\bslott?\b|\bkasteel\b|\bkastély\b|\bvár\b|\bfort(ress|eresse|aleza|ezza)\b", re.I)
BURG = re.compile(r"(?!(?:hamburg|salzburg|freiburg|augsburg|würzburg|regensburg|magdeburg|brandenburg|duisburg|wolfsburg|oldenburg|lüneburg|flensburg|ravensburg|offenburg|naumburg|merseburg|klosterneuburg|neuburg|luxemburg)\b)\w{3,}burg\b", re.I)  # the Wartburg, and no town
TOWER = re.compile(r"\b(tower|tour|torre|torri|turm|toren|bastion|baluarte|bastione|kula|baszta|věž)\b|\w{3,}(turm|toren)\b", re.I)
KINDS = {"castle", "historic_site", "palace", "monument", "landmark", "fort", "museum", "attraction"}  # what those who list places call one
TOWERS = {"pyramidal", "onion", "cone", "dome"}
COAT = ("facade_color", "facade_material", "roof_color", "roof_material")
FREE, SORTS = (None, "castle", "palace", "museum", "tower", "chapel", "gatehouse"), (None, "civic", "entertainment", "military")  # what a wing of one is on the map
WINGS = {"entertainment", "military"}
LIMESTONE = "#ddd8cb"
WHITE = {"#ffffff", "#fff", "white", LIMESTONE}
FAR = 200.0  # metres from the name
GREEN = re.compile(r"green|#00(80|ff)00|#0f0", re.I)


def _called(name: str, cc: str) -> bool:
    return bool(NAME.search(name) or cc in ("DE", "AT", "CH", "IT", "LU") and BURG.match(name))


def _towered(p: dict, g) -> bool:
    """Has it a slim tower of its own, or is it one?"""
    return any((q.get("height") or 0) > max(16, 2.2 * math.sqrt(b.area)) and b.area < 260 for q, b in [(p, g), *(p.get("parts") or [])])


def mark(w, raw) -> int:
    """Put `castle` on the outlines of `raw` [(tags, outline, near, …)] that make up one, and steep caps on their towers. Returns how many there were."""
    near = [i for i, r in enumerate(raw) if r[2]]
    if not near or w.place.get("cc") in ("JP", "KR", "CN", "TW", "VN"):  # (their castles have neither teeth nor arrow slits: eastern.py)
        return 0
    sure = [f.geom for f in w.data["near"].get("place", []) if f.geom.geom_type == "Point" and f.props.get("basic_category") == "castle" and (f.props.get("confidence") or 0) >= .9 and _called(f.name or "", w.place.get("cc") or "")]
    seeds = sure + [f.geom for f in w.data["near"].get("place", []) if f.geom.geom_type == "Point" and f.props.get("basic_category") in KINDS and (f.props.get("confidence") or 0) >= .5 and _called(f.name or "", w.place.get("cc") or "")]
    seeds += [f.geom for k in ("land_use", "infrastructure") for f in w.data["near"].get(k, []) if f.props.get("class") == "castle"]
    seeds += [raw[i][1] for i in near if raw[i][0].get("class") == "castle"]
    if not seeds:
        return 0
    G = np.array([raw[i][1] for i in near], object)
    tree, a, b = shapely.STRtree(G), *shapely.STRtree(G).query(G, predicate="dwithin", distance=3.0)
    next_ = [b[a == k] for k in range(len(near))]
    free = [raw[i][0].get("class") in FREE and raw[i][0].get("subtype") in SORTS for i in near]
    paved = [f.geom for f in w.data["near"].get("land_use", []) if f.props.get("class") in ("pedestrian", "plaza") and f.geom.geom_type.endswith("Polygon")]
    done, n = set(), 0
    for s in seeds:
        first = [int(k) for k in tree.query(s, predicate="dwithin", distance=12) if free[k] and k not in done]
        if known := any(s is q for q in sure):  # Edinburgh's has a barracks, a hospital and a governor's house that touch nothing: the map has them down as sights
            first += [int(k) for k in tree.query(s, predicate="dwithin", distance=.75 * FAR) if free[k] and k not in done and raw[near[k]][0].get("subtype") in WINGS]
        ward, todo = set(first), list(first)
        while todo:
            for k in next_[todo.pop()]:
                if int(k) not in ward and free[k] and G[k].distance(s) < FAR:
                    ward.add(int(k))
                    todo.append(int(k))
        # a castle has a tower and is more than one house, or those who list places are sure of it; all else that is called one is an inn, or a row of houses in Burg Street
        if len(ward) > 60 or not known and not any(_towered(raw[near[k]][0], G[k]) for k in ward) or sum(G[k].area for k in ward) < 400:
            continue
        done |= ward
        coat = _coat([(q, b) for k in ward for q, b in [(raw[near[k]][0], G[k]), *(raw[near[k]][0].get("parts") or [])]])
        for k in ward:
            p, *rest = raw[near[k]]
            p = _capped(_clad({**p, "castle": True}, coat), G[k])
            if p.get("parts"):
                p["parts"] = [(_capped(_clad({"roof_shape": "flat", **{k: v for k, v in q.items() if v is not None}, "castle": True}, {**coat, **{k: p[k] for k in COAT if p.get(k)}}), g), g) for q, g in p["parts"]]  # (a stage of a tower whose roof nobody told carries the next)
            if (p.get("height") or 0) <= 8 and p.get("roof_shape") in (None, "flat") and not p.get("parts") and G[k].area > 200 and sum(q.intersection(G[k]).area for q in paved) > .7 * G[k].area:
                p |= {"roof_shape": "flat", "roof_material": "paving"}  # an upper court on its own wall is walked on, and not roofed with slate
                p.pop("roof_color", None)
            raw[near[k]] = (p, *rest)
            n += 1
    if n:
        w.note("castle", "mapped", "Overture places and buildings", f"{n} outlines wall to wall with the castle's name; their heights and roofs are the map's, their windows a castle's as a rule")
    return n


def on_walls(w, raw) -> int:
    """The towers in a town's wall look along it: they stand 2 or 3 m above it, and not as high as a tower that stands alone."""
    walls = [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") in ("city_wall", "castle_wall")]
    strong = [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") in ("defensive", "watchtower") and f.geom.geom_type.endswith("Polygon")]
    if not walls:
        return 0
    tree, forts, n = shapely.STRtree(walls), shapely.STRtree(strong), 0
    for i, (p, g, near, *rest) in enumerate(raw):
        if not near or p.get("height") or p.get("num_floors") or p.get("parts") or not 12 < g.area < 500 or not len(tree.query(g, predicate="dwithin", distance=1.5)):
            continue
        same = any(strong[k].intersection(g).area > .5 * g.area for k in forts.query(g, predicate="intersects"))
        if same or p.get("class") is None and p.get("subtype") is None and TOWER.search(p.get("name") or ""):
            raw[i] = ({**p, "height": 9.5 if g.area < 220 else 8.0}, g, near, *rest)  # (the wall itself: 7 m, landmarks.things)
            n += 1
    return n


def asked(w) -> list:
    """The outlines of the castle whose own place was given, or nothing."""
    here, near, cc = shapely.Point(0, 0), w.data["near"], w.place.get("cc") or ""
    walls = [f for f in near.get("building", []) if f.geom.area > 25 and f.props.get("class") in FREE and f.props.get("subtype") in SORTS and f.geom.distance(here) < 130]
    named = any(f.geom.distance(here) < 30 and (f.props.get("class") == "castle" or _called(f.name or "", cc)) for f in walls)
    named = named or any(f.geom.distance(here) < 60 and f.props.get("basic_category") in KINDS and (f.props.get("confidence") or 0) >= .5 and _called(f.name or "", cc) for f in near.get("place", []))
    return walls if named and sum(f.geom.area for f in walls) > 400 else []


def _coat(said) -> dict:
    """What most of a castle's walls and roofs are said to be, by the ground they cover."""
    out = {}
    for k in COAT:
        by: dict[str, float] = {}
        for q, g in said:
            if q.get(k):
                by[q[k]] = by.get(q[k], 0) + g.area
        if by:
            out[k] = max(by, key=by.get)
    return out


def _clad(p: dict, coat: dict) -> dict:
    """A part of which nobody told anything is of the same stone, under the same slate, as the rest: one lord built it all."""
    walls, roof = [k for k in COAT if k[0] == "f"], [k for k in COAT if k[0] == "r"]
    for one in (walls, roof):
        if not any(p.get(k) for k in one):
            p |= {k: coat[k] for k in one if k in coat}
    own, all_ = ((q.get("facade_color") or "").strip().lower() for q in (p, coat))
    if (own == all_ or own in WHITE and all_ in WHITE) and not p.get("facade_material") and coat.get("facade_material"):  # (white like the rest of it, and nobody added that it is the same stone)
        p["facade_material"] = coat["facade_material"]
    return p


def _capped(p: dict, g) -> dict:
    """A spire that the map calls an onion, for want of a better word, is a steep cone if it stands much higher than it is broad."""
    wide = math.sqrt(4 * g.area / math.pi)
    if p.get("roof_shape") in ("onion", "dome") and (p.get("roof_height") or 0) > 1.5 * wide:
        p["roof_shape"] = "pyramidal"
    if p.get("roof_color") and GREEN.fullmatch(p["roof_color"].strip()):
        p["roof_color"] = "#5d6b62"  # copper that has stood in the rain, and no paint
    if p.get("facade_material") == "stone" and (p.get("facade_color") or "").strip().lower() in WHITE:
        p["facade_color"] = LIMESTONE
    return p
