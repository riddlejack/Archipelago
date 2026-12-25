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


GUNS = re.compile(r"^\s*(old |castillo |citadel )?(fort|fortress)\b", re.I)  # in the New World: laid out for cannon, with neither turrets nor teeth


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
    hills = _hills(raw, near)
    if not seeds and not hills:
        return 0
    G = np.array([raw[i][1] for i in near], object)
    tree, a, b = shapely.STRtree(G), *shapely.STRtree(G).query(G, predicate="dwithin", distance=3.0)
    next_ = [b[a == k] for k in range(len(near))]
    free = [raw[i][0].get("class") in FREE and raw[i][0].get("subtype") in SORTS for i in near]
    paved = [f.geom for f in w.data["near"].get("land_use", []) if f.props.get("class") in ("pedestrian", "plaza") and f.geom.geom_type.endswith("Polygon")]
    done, n = set(), 0
    for ward in hills:
        done |= ward
        n += _dress(w, raw, near, G, ward, paved, HILL.get(w.place.get("cc") or ""))
        for k in ward:
            _stand(w, raw, near[k])
    for s in seeds:
        first = [int(k) for k in tree.query(s, predicate="dwithin", distance=12) if free[k] and k not in done]
        if known := any(s is q for q in sure):  # Edinburgh's has a barracks, a hospital and a governor's house that touch nothing: the map has them down as sights
            first += [int(k) for k in tree.query(s, predicate="dwithin", distance=.75 * FAR) if free[k] and k not in done and raw[near[k]][0].get("subtype") in WINGS]
        ward, todo = set(first), list(first)
        # in the thick of a town whatever leans on it is the neighbours' unless the map says otherwise: Vernazza's fishermen had a castle of twelve houses
        crowd = len(tree.query(s, predicate="dwithin", distance=100)) >= 40
        own = lambda k: not crowd or raw[near[k]][0].get("class") in FREE[1:] or _called(raw[near[k]][0].get("name") or "", w.place.get("cc") or "") or _towered(raw[near[k]][0], G[k])
        if crowd and first:
            theirs = [k for k in first if own(k)]
            if not theirs and any(raw[near[k]][0].get("castle") for k in tree.query(s, predicate="dwithin", distance=60)):
                continue  # (`yards` has it already)
            first = theirs or [max(first, key=lambda k: (G[k].intersects(s), G[k].area))]
            ward, todo = set(first), list(first)
        while todo:
            for k in next_[todo.pop()]:
                if int(k) not in ward and free[k] and own(k) and G[k].distance(s) < FAR:
                    ward.add(int(k))
                    todo.append(int(k))
        # a castle has a tower and is more than one house, or those who list places are sure of it; all else that is called one is an inn, or a row of houses in Burg Street
        if len(ward) > 60 or not known and not any(_towered(raw[near[k]][0], G[k]) for k in ward) or sum(G[k].area for k in ward) < 400:
            continue
        if known and len(ward) > 3:  # nobody has a town house inside a fortress: what stands among its ranges and is called nothing else is the garrison's
            court = shapely.concave_hull(shapely.union_all([G[k] for k in ward]), ratio=.5)
            ward |= {int(k) for k in tree.query(court, predicate="intersects") if free[k] and k not in done and G[k].area > 60 and raw[near[k]][0].get("name") is None and court.contains(G[k].centroid)}
        done |= ward
        n += _dress(w, raw, near, G, ward, paved)
    if n:
        w.note("castle", "mapped", "Overture places and buildings", f"{n} outlines wall to wall with the castle's name; their heights and roofs are the map's, their windows a castle's as a rule")
    return n


def _silhouette(p: dict) -> list:
    """The parts of a castle of which the map tells the outlines and the roofs, but no height: a keep is known by the turrets round its edge and stands well over the ranges,
    a round hat is a tower's and looks over the roof beside it. All at one height, Segovia's Alcázar was a box of brown stone."""
    parts, H = p["parts"], max(p.get("height") or 0, 13.0)
    if any((q.get("height") or q.get("num_floors")) for q, _ in parts):
        return parts
    tiny = [k for k, (q, g) in enumerate(parts) if g.area < 14 and q.get("roof_shape") not in TOWERS]
    hats = [k for k, (q, g) in enumerate(parts) if g.area < 130 and q.get("roof_shape") in TOWERS]
    if len(tiny) + len(hats) < 4:
        return parts
    ring = {k: [t for t in tiny if g.distance(parts[t][1]) < .8] for k, (_, g) in enumerate(parts) if g.area > 90 and k not in hats}
    keeps = {k for k, on in ring.items() if len(on) >= 4}
    of, high, out = {t: k for k in keeps for t in ring[k]}, max(1.8 * H, H + 13), []
    for k, (q, g) in enumerate(parts):
        wide = math.sqrt(4 * g.area / math.pi)
        if k in keeps:
            q = {**q, "height": high}
        elif k in of:
            q = {**q, "min_height": .74 * high, "height": high + 1.4}
        elif k in hats:
            eave = H + 1.5 + .35 * min(wide, 9)
            q = {**q, "roof_shape": "cone", "roof_height": round(1.75 * wide, 1), "height": round(eave + 1.75 * wide, 1), **({"min_height": round(.45 * H, 1)} if g.area < 14 else {})}
        out.append((q, g))
    return out


def _dress(w, raw, near, G, ward: set, paved: list, plain: dict | None = None) -> int:
    """Put the word on all outlines of one castle, and one coat of stone or plaster. `plain`: what it is when nobody has told."""
    plain_top = w.place.get("cc") in PLAIN and not any(ROMANTIC.search(raw[near[k]][0].get("name") or "") for k in ward)
    coat = {**(plain or {}), **_coat([(q, b) for k in ward for q, b in [(raw[near[k]][0], G[k]), *(raw[near[k]][0].get("parts") or [])]])}
    if not coat.get("facade_color") and w.place.get("cc") in ("GB", "IE"):  # rain and coal smoke on gray and pink stone; the evening sun does the rest (Edinburgh's barracks stood there in butter yellow)
        coat["facade_color"] = "#948d81"
    for k in ward:
        p, *rest = raw[near[k]]
        p = _capped(_slated(_clad({**p, "castle": True}, coat)), G[k])
        if not p.get("parts") and (p.get("height") or 0) > max(25, 6 * math.sqrt(G[k].area)):  # that is how high it stands over the sea, not over its rock
            p["height"] = round(6 * math.sqrt(G[k].area), 1)
        if w.place.get("cc") in ("US", "CA", "AU", "NZ") and G[k].area > 400 and any(GUNS.match(raw[near[m]][0].get("name") or "") for m in ward):
            p = {**{k: v for k, v in p.items() if k != "parts"}, "guns": True}
        if p.get("parts"):
            p["parts"] = _silhouette(p)
            p["parts"] = [(_capped(_clad({"roof_shape": "flat", **{k: v for k, v in q.items() if v is not None}, "castle": True}, {**coat, **{k: p[k] for k in COAT if p.get(k)}}), g), g) for q, g in p["parts"]]  # (a stage of a tower whose roof nobody told carries the next)
        if (p.get("height") or 0) <= 8 and p.get("roof_shape") in (None, "flat") and not p.get("parts") and G[k].area > 200 and sum(q.intersection(G[k]).area for q in paved) > .7 * G[k].area:
            p |= {"roof_shape": "flat", "roof_material": "paving"}  # an upper court on its own wall is walked on, and not roofed with slate
            p.pop("roof_color", None)
        if plain_top:
            p["untoothed"] = True
        raw[near[k]] = (p, *rest)
    return len(ward)


def _middle(poly) -> tuple[np.ndarray, float]:
    """The line that a long thin outline runs along, and how broad it is."""
    q = poly.exterior.segmentize(6.0)
    c = shapely.get_coordinates(q)[:-1]
    i, j = np.unravel_index(np.hypot(*(c[:, None] - c[None]).transpose(2, 0, 1)).argmax(), (len(c), len(c)))
    i, j = min(i, j), max(i, j)
    a, b = shapely.LineString(c[i:j + 1]), shapely.LineString(np.concatenate([c[j:], c[:i + 1]])[::-1])
    n = max(int(a.length / 8), 1)
    one = shapely.get_coordinates(shapely.line_interpolate_point(a, np.linspace(0, 1, n + 1), normalized=True))
    other = shapely.get_coordinates(shapely.line_interpolate_point(b, b.project([shapely.Point(p) for p in one])))
    return (one + other) / 2, 2 * poly.area / poly.exterior.length


def curtains(w, raw: list) -> list:
    """Walls between towers that the map holds for buildings: long, a few steps broad and without a word on what they are. The wall of the Kremlin stood there with three rows of sash windows, front doors and stoops."""
    from .sources.overture import Feature
    towers = [r[1] for r in raw if r[2] and TOWER.search(r[0].get("name") or "")]
    if len(towers) < 3:
        return raw
    tree, out, things = shapely.STRtree(towers), [], w.data["near"].setdefault("infrastructure", [])
    known, n = {f.props.get("id") for f in things}, 0
    for f in things:
        if f.props.get("class") in ("defensive", "watchtower") and f.geom.geom_type.endswith("Polygon"):
            f.props = _over_its_rock(f.props, f.geom)
    raw = [(_over_its_rock(p, poly), poly, *rest) if poly.area < 120 and any(f.geom.intersects(poly) for f in things if f.props.get("class") in ("defensive", "watchtower")) else (p, poly, *rest)
           for p, poly, *rest in raw]
    towers = [poly for p, poly, *_ in raw if poly.area < 120 and (p.get("height") or 0) > 1.8 * math.sqrt(poly.area)]
    for r in raw:
        p, poly, near = r[:3]
        thin = near and poly.exterior.length > 60 and 2 * poly.area / poly.exterior.length < 6.5 and not poly.interiors
        if not thin or p.get("name") or p.get("class") or p.get("subtype") or (p.get("height") or 6) > 20 or not len(tree.query(poly, predicate="dwithin", distance=4)):
            out.append(r)
            continue
        line, broad = _middle(poly)
        n += 1
        if f"wall of {p['id']}" not in known:
            own = {k: p[k] for k in ("facade_color", "facade_material") if p.get(k)}
            things.append(Feature(shapely.LineString(line), {**own, "id": f"wall of {p['id']}", "class": "castle_wall", "height": p.get("height"), "thick": broad / 2}))
    if n:
        w.note("walls between towers", "mapped", "Overture buildings", f"{n} long thin outlines that run from tower to tower, as walls with teeth and no windows")
    return out


RUIN = re.compile(r"\b(castell[oa]?|rocca|fortezza|castillo|castelo|castell?u|kastro|kaštel|kale(si)?)\b|κάστρο", re.I)
SOUTH = {"IT", "ES", "PT", "GR", "HR", "ME", "AL", "TR", "MT", "CY"}  # where the coast's watch was kept from a wall and a tower


def _over_its_rock(p: dict, g) -> dict:
    """No watch tower is twelve times as high as it is broad (Bologna's tallest is eleven times): such a number tells how high it stands over the sea.
    Vernazza's, four metres broad, stood sixty metres high over the harbour like a chimney."""
    side = math.sqrt(g.area)
    return {**p, "height": round(4.6 * side, 1)} if (p.get("height") or 0) > max(20, 12 * side) else p


def yards(w, raw: list) -> list:
    """A small castle drawn as one outline, of which nobody says how high it is or what roof it has, is a wall round a yard with a tower in it, and not a house:
    Vernazza's stood over its harbour like a silo, forty metres broad and plastered to the edge."""
    from .sources.overture import Feature
    if w.place.get("cc") not in SOUTH:
        return raw
    out, things = [], w.data["near"].setdefault("infrastructure", [])
    known, n = {f.props.get("id") for f in things}, 0
    for f in things:
        if f.props.get("class") in ("defensive", "watchtower") and f.geom.geom_type.endswith("Polygon"):
            f.props = _over_its_rock(f.props, f.geom)
    raw = [(_over_its_rock(p, poly), poly, *rest) if poly.area < 120 and any(f.geom.intersects(poly) for f in things if f.props.get("class") in ("defensive", "watchtower")) else (p, poly, *rest)
           for p, poly, *rest in raw]
    towers = [poly for p, poly, *_ in raw if poly.area < 120 and (p.get("height") or 0) > 1.8 * math.sqrt(poly.area)]
    for r in raw:
        p, poly, near = r[:3]
        said = any(p.get(k) for k in ("height", "num_floors", "class", "roof_shape", "parts")) or poly.interiors
        core = poly.buffer(-7)
        if not near or said or not RUIN.search(p.get("name") or "") or not 250 < poly.area < 2600 or core.is_empty:
            out.append(r)
            continue
        q = np.array(shapely.get_coordinates(shapely.segmentize(core.boundary, 2.0)))[:, :2]
        top = q[int(np.argmax(w.height(*q.T)))]  # it looks out from the highest of its rock
        wall = shapely.simplify(poly.buffer(-.7, join_style="mitre"), .3)
        wall = max(getattr(wall, "geoms", [wall]), key=lambda g: g.area)
        if f"wall of {p.get('id')}" not in known:
            things.append(Feature(shapely.LineString(wall.exterior.coords), {"id": f"wall of {p.get('id')}", "class": "castle_wall", "height": 5.5, "thick": .7}))
        own = {k: v for k, v in p.items() if k in ("id", "name", *COAT)}
        if not any(t.distance(poly) < 3 for t in towers):  # (unless the map has the tower by itself)
            out.append(({**own, "class": "tower", "castle": True, "height": 15.0, "roof_shape": "flat", "untoothed": True}, shapely.Point(*top).buffer(3.6, 8), *r[2:]))
        n += 1
    if n:
        w.note("castle", "inferred", "Overture buildings", "drawn as one outline without a height: a wall round a yard, and one bare round tower on the highest of its rock")
    return out


PLAIN = {"AT", "CH", "LI", "CZ", "DE", "HU", "SI", "SK"}  # where a castle has parapets, and teeth are a romantic's
ROMANTIC = re.compile(r"neuschwanstein|hohenzollern|hohenschwangau|marienburg|lichtenstein|stolzenfels|hluboká|bojnice|smolenice", re.I)
HILL = {"AT": {"facade_color": "#ded9cc", "facade_material": "plaster"}, "ES": {"facade_color": "#b98d69"}, "PT": {"facade_color": "#cdb998"}}  # Salzburg's is limed, the red earth of the Alhambra gave it its name


def _hills(raw, near) -> list[set]:
    """Whole hills of towers and ranges that nobody has called a castle: each house of the Hohensalzburg has a name of its own on the map (the granary, the armoury, the smith's tower) and stood
    there as a street of town houses in pink and orange. Known by their towers, a few steps from one another and with much open ground between; a town with towers is thick with houses."""
    named = [k for k, i in enumerate(near) if TOWER.search(raw[i][0].get("name") or "") and raw[i][1].area < 700]
    if len(named) < 5:
        return []
    C = [raw[near[k]][1].centroid for k in named]
    out = []
    for q in shapely.get_parts(shapely.union_all(shapely.buffer(C, 65))):
        own = [c for c in C if q.contains(c)]
        whole = shapely.convex_hull(shapely.MultiPoint(own)).buffer(12)
        inside = [k for k, i in enumerate(near) if whole.contains(raw[i][1].centroid)]
        free = {k for k in inside if raw[near[k]][0].get("class") in FREE and raw[near[k]][0].get("subtype") in SORTS}
        if len(own) >= 5 and len(inside) <= 120 and len(own) >= .15 * len(inside) and len(free) > .6 * len(inside) and sum(raw[near[k]][1].area for k in inside) < .42 * whole.area:
            out.append(free)
    return out


def _stand(w, raw, i: int) -> None:
    """How high a part of such a hill stands when nobody has said: the great hall over its wings, the towers over both, and what hangs on a steep side only as a wall."""
    p, g, *rest = raw[i]
    if p.get("height") or p.get("num_floors") or p.get("parts"):
        return
    side, y = math.sqrt(g.area), w.height(*shapely.get_coordinates(g).T)
    if TOWER.search(p.get("name") or "") and g.area < 700:
        high = min(max(15.0, 2.1 * side), 28.0)
    elif float(np.ptp(y)) > 9:
        high = 4.5
    else:
        high = 5.0 if side < 8 else 10.5 if side < 15 else 13.0 if side < 27 else 19.0
    raw[i] = ({**p, "height": high}, g, *rest)


ABBEY = re.compile(r"\babb(ey|aye|azia|adia|adía|atia(?:le?|ux)|tei)\b|\bmonast|\bpriory\b|\bprieur|\bkloster|\bstift\b|\bklasztor|\bconvento?\b|\bcertosa\b|\bchartreuse\b", re.I)


SERVES = re.compile(r"bauh[uü]tte|sakristei|sacrist|sagrestia|schatzkammer|kapitel|chapter ?house|cloister|clo[iî]tre|claustro|chiostro|kreuzgang|kruisgang|tr[eé]sor\b|treasury", re.I)


def cloisters(w, raw) -> int:
    """The ranges joined to an abbey's church (refectory, dormitory, the abbot's lodging) are one house with it: halls of its stone, whatever the town around has. How many."""
    from . import gothic
    near = [i for i, r in enumerate(raw) if r[2]]
    church = [i for i in near if raw[i][0].get("subtype") == "religious" and raw[i][1].area > 700 and ABBEY.search(" ".join([str(raw[i][0].get("name") or ""), str((raw[i][0].get("names") or {}).get("primary") or ""), str(((raw[i][0].get("names") or {}).get("rules") or ""))]))]
    # (and what leans on a great cathedral, a sacristy, a chapter room or its masons' yard, is no townhouse either)
    minster = [i for i in near if i not in church and raw[i][0].get("class") in ("cathedral", "basilica") and raw[i][1].area > 2500]
    if not church and not minster:
        return 0
    G = np.array([raw[i][1] for i in near], object)
    a, b = shapely.STRtree(G).query(G, predicate="dwithin", distance=1.5)
    called = lambda k: ABBEY.search(str((raw[near[k]][0].get("names") or {}).get("primary") or raw[near[k]][0].get("name") or ""))
    own = [k for k, i in enumerate(near) if i not in church and not raw[i][0].get("castle") and G[k].area > 70 and raw[i][0].get("class") in (None, "religious", "church", "monastery", "abbey", "museum") and raw[i][0].get("subtype") in (None, "religious")
           and (raw[i][0].get("subtype") is None or not (raw[i][0].get("names") or {}).get("primary") or called(k))]
    n = 0
    for i in church + minster:
        if i in minster:
            ward, todo = {k for k, r in enumerate(near) if r != i and not raw[r][0].get("castle") and 20 < G[k].area < 700 and G[k].distance(raw[i][1]) < 1 and raw[r][0].get("subtype") in (None, "religious", "outbuilding", "residential")
                          and raw[r][0].get("class") in (None, "house", "residential", "religious", "chapel", "shed", "roof") and not (raw[r][0].get("names") or {}).get("primary")}, []
        else:
            ward = {k for k in own if called(k) and G[k].distance(raw[i][1]) < 20}  # (the abbot's lodging across a court, by its name)
            todo = [near.index(i), *ward]
        if i in minster:  # what serves it says so by its name, whatever class the map gives it (Cologne wore a white cottage at its feet: the masons' yard, "retail")
            ward |= {k for k in range(len(near)) if near[k] != i and not raw[near[k]][0].get("castle") and 20 < G[k].area < 1500 and G[k].distance(raw[i][1]) < 6
                     and (raw[near[k]][0].get("height") or 0) < 25 and SERVES.search(str((raw[near[k]][0].get("names") or {}).get("primary") or ""))}
        while todo:
            for k in b[a == todo.pop()]:
                if (k := int(k)) in own and k not in ward and G[k].distance(raw[i][1]) < 45:
                    ward.add(k)
                    todo.append(k)
        c = raw[i][1].centroid
        coat = {k: v for k, v in raw[i][0].items() if k in COAT and v}
        coat = {"facade_material": "stone", "facade_color": gothic.stone(w, c.x, c.y), "roof_material": "slate", "roof_color": "#5f666c"} | coat
        for k in ward:
            p, *rest = raw[near[k]]
            if sum(q.area for _, q in p.get("parts") or [] if q.area < .9 * G[k].area) < .5 * G[k].area:  # (a stair or a chimney, and no more)
                p = {a_: v for a_, v in p.items() if a_ != "parts"}
            p = {**p, "castle": True, "range": True, "class": None, "subtype": None}
            p = _clad(p, coat)
            if p["facade_material"] == "stone" and coat["facade_color"] in {q[1] for q in gothic.STONES}:
                p["facade_material"] = "granite"  # too hard to saw: laid as it broke, in rough courses
            raw[near[k]] = (p, *rest)
            n += 1
    if n:
        w.note("abbey", "invented", "", f"{n} ranges wall to wall with an abbey's church, of its stone")
    return n


def buttresses(M, p, d, L: float, n: int, foot: float, top: float) -> None:
    """The tall walls of an abbey's ranges stand on a slope and carry vaults: a pier between every other pair of windows, thinner above, its heads sloping."""
    from .buildings import BLANK
    step = max(1, round(6 / (L / n)))
    out = np.array([-d[1], d[0]])
    at = lambda x, z: (p[0] + d[0] * x + out[0] * z, p[1] + d[1] * x + out[1] * z)
    if L / n < 3:
        step += step % 2  # (their windows stand two by two)
    first = n % step // 2
    for i in range(first, n + 1, step):
        x = min(max(L * i / n, .7), L - .7)
        for y0, y1, deep in ((foot, foot + .58 * (top - foot), 1.25), (foot + .58 * (top - foot), top - 1.9, .7)):
            M.box(at(x, deep / 2 - .1), d, (.62, deep / 2 + .1), y0, y1, BLANK)
            A, B = [at(x + s, deep) for s in (-.66, .66)], [at(x + s, -.05) for s in (.66, -.66)]
            M.face([(a, y, b) for (a, b), y in ((A[0], y1), (A[1], y1), (B[0], y1 + deep * 1.1), (B[1], y1 + deep * 1.1))], (out[0] * .74, .67, out[1] * .74), BLANK)


RAILWAY = re.compile(r"ch[âa]teau (frontenac|laurier|lake louise)|banff springs|\bempress\b|\bfort garry\b|\bbessborough\b|hotel macdonald|\bplace viger\b|ch[âa]teau montebello|\bdigby pines\b", re.I)


def railway(w, raw) -> int:
    """Canada's railways built their hotels as castles on the Loire: brick over a stone foot, steep roofs of green copper, gabled windows in them, turrets."""
    if w.place.get("cc") != "CA":
        return 0
    near = [f.geom for f in w.data["near"].get("place", []) if f.geom.geom_type == "Point" and RAILWAY.search(f.name or "") and f.props.get("basic_category") in ("hotel", "accommodation", "lodging", "resort", "historic_site", "landmark", None)]
    n = 0
    for i, (p, g, close, *rest) in enumerate(raw):
        if close and g.area > 700 and p.get("class") not in ("church", "parking", "garage") and (RAILWAY.search(p.get("name") or "") or p.get("name") is None and any(g.distance(q) < 1 for q in near)):
            own = {k: v for k, v in p.items() if k not in ("facade_color", "facade_material", "roof_color", "roof_material", "castle")}
            if own.get("parts"):
                own["parts"] = [({**{k: v for k, v in q.items() if k not in ("facade_color", "facade_material", "roof_color", "roof_material")}, "railway": True}, b) for q, b in own["parts"]]
            raw[i] = ({**own, "railway": True}, g, close, *rest)
            n += 1
    return n


def stronghold(w, walls) -> bool:
    """A small walled place in France that held out in the Hundred Years' War was given the parapet of its day: solid, on a row of brackets (towers.brackets)."""
    return bool(walls) and (w.place.get("cc") or "") in ("FR", "BE", "LU") and 400 < sum(q.length for q in walls) < 2500


def on_walls(w, raw) -> int:
    """The towers in a town's wall look along it: they stand 2 or 3 m above it, and not as high as a tower that stands alone."""
    walls = [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") in ("city_wall", "castle_wall")]
    strong = [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") in ("defensive", "watchtower") and f.geom.geom_type.endswith("Polygon")]
    if not walls:
        return 0
    tree, forts, n = shapely.STRtree(walls), shapely.STRtree(strong), 0
    for i, (p, g, near, *rest) in enumerate(raw):
        if not near or p.get("height") or p.get("num_floors") or any(q.get("height") for q, _ in p.get("parts") or ()) or not 12 < g.area < 500 or not len(tree.query(g, predicate="dwithin", distance=1.5)):
            continue
        same = any(strong[k].intersection(g).area > .5 * g.area for k in forts.query(g, predicate="intersects"))
        if same or p.get("class") is None and p.get("subtype") is None and TOWER.search(p.get("name") or ""):
            raw[i] = ({**{k: v for k, v in p.items() if k not in ("parts", "has_parts")}, "rampart": True, "height": 9.5 if g.area < 220 else 8.0, **({"battlements": "brackets"} if stronghold(w, walls) else {})}, g, near, *rest)  # (the wall itself: 7 m, landmarks.things)
            n += 1
    return n


def old_town(w, raw) -> int:
    """Within a town's wall nobody may put panels on a roof, or build in another way than the neighbours."""
    walls = [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") == "city_wall"]
    if not 400 < sum(q.length for q in walls) < 9000:  # (a wall as long as Xi'an's has a city of today within it)
        return 0
    from . import gothic
    rim, n = shapely.concave_hull(shapely.union_all(walls), ratio=.3).buffer(5), 0
    of = "stone" if gothic.local(w, rim.centroid.x, rim.centroid.y) else True
    for i, (p, g, near, *rest) in enumerate(raw):
        if near and rim.contains(g.centroid):
            raw[i] = ({**p, "old_town": of}, g, near, *rest)
            n += 1
    return n


DROP, REACH, STEP = 4.0, 30.0, 3.0  # metres: how far the ground has to fall in eight for an edge, how far from the houses it is looked for, and between two posts


def enceinte(w, raw) -> list:
    """A castle on a crag is closed all round: one wall along the edge of the rock, its top a walk that steps down with the ground, a turret where it turns.

    The map has a piece of it here and there, or none. The edge is where the survey's ground falls away. Gives back (line, heights along it, turrets); on level
    ground nothing, since there it may as well have had a moat, or a village at its door."""
    ward = [g for p, g, near, *_ in raw if near and p.get("castle") and not p.get("guns")]
    if len(ward) < 4:
        return []
    out, G = [], shapely.union_all([g.buffer(32) for g in ward])
    for blob in getattr(G, "geoms", [G]):
        own = [g for g in ward if g.intersects(blob)]
        hull = shapely.union_all(own).convex_hull.buffer(6)
        if len(own) < 4 or hull.area < 5000 or not bool(w.grids[0].contains(hull.centroid.x, hull.centroid.y, 40)):
            continue
        ring = shapely.geometry.polygon.orient(hull, 1.0).exterior
        n = max(24, int(ring.length / STEP))
        p = np.array([ring.interpolate(k / n, normalized=True).coords[0] for k in range(n)])
        t = np.roll(p, -2, 0) - np.roll(p, 2, 0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        o = np.column_stack([t[:, 1], -t[:, 0]])
        d = np.arange(-REACH, REACH + 9)
        h = w.height((p[:, :1] + o[:, :1] * d).ravel(), (p[:, 1:] + o[:, 1:] * d).ravel()).reshape(n, -1)
        fall = h[:, :-8] - h[:, 8:]
        crag = fall.max(1) > DROP
        if crag.mean() < .5:
            continue
        # the wall stands where the fall begins: at the first spot from which the ground goes down three fifths as fast as it ever does on that side
        steep = np.where(crag[:, None], fall > np.maximum(.6 * fall.max(1), DROP)[:, None], False)
        at = np.where(crag, d[steep.argmax(1)], 0.0)
        near = [np.roll(at, k) for k in range(-4, 5)]
        at = np.where(np.abs(at - np.median(near, 0)) > 7, np.median(near, 0), at)  # a wall runs straight past a notch in the rock
        at = np.mean([np.roll(at, k) for k in range(-2, 3)], 0)
        q = shapely.union_all([shapely.Polygon(p + o * at[:, None]).buffer(0), *[g.buffer(2.0, join_style="mitre") for g in own]]).buffer(17, join_style="mitre").buffer(-17, join_style="mitre").buffer(-3).buffer(3)
        q = max(getattr(q, "geoms", [q]), key=lambda g: g.area).simplify(1.6)
        xy = np.asarray(q.exterior.coords)[:-1]
        turn = lambda i: math.degrees(abs((math.atan2(*(xy[(i + 1) % len(xy)] - xy[i])[::-1]) - math.atan2(*(xy[i] - xy[i - 1])[::-1]) + math.pi) % math.tau - math.pi))
        posts, last = [], None
        for i in range(len(xy)):
            if turn(i) > 38 and (last is None or np.hypot(*(xy[i] - last)) > 26):
                posts.append(xy[i])
                last = xy[i]
        out.append((q.exterior, posts))
    return out


def asked(w) -> list:
    """The outlines of the castle whose own place was given, or nothing."""
    here, near, cc = shapely.Point(0, 0), w.data["near"], w.place.get("cc") or ""
    walls = [f for f in near.get("building", []) if f.geom.area > 25 and f.props.get("class") in FREE and f.props.get("subtype") in SORTS and f.geom.distance(here) < 130]
    if any(f.geom.distance(here) < 2 and f.geom.area > 150 and f.props.get("class") not in (*FREE, "church", "cathedral", "mosque", "monastery") for f in near.get("building", [])):  # the Château Frontenac is a hotel, whatever it is called
        return []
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


def _slated(p: dict) -> dict:
    """Gray metal, says the map, and a satellite sees a roof as dark as slate: then it is slate or old lead, and no bright sheet."""
    c, seen = p.get("roof_color") or "", p.get("roof_seen")
    if p.get("roof_material") in (None, "metal") and re.fullmatch(r"#[0-9a-fA-F]{6}", c) and seen and seen[3] > .5 and sum(seen[:3]) / 3 < .15:
        rgb = [int(c[i:i + 2], 16) for i in (1, 3, 5)]
        if max(rgb) - min(rgb) < 45 and sum(rgb) > 270:
            return {k: v for k, v in p.items() if k not in ("roof_color", "roof_material")}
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
