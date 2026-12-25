"""What still stands of the houses of an old site: walls of stone with a gap where the door was, and no roofs.

The map draws a ruined town as it draws any other, an outline for each house, and a builder that didn't know better would give Machu Picchu tiled roofs and
curtains. So the outlines that nobody lives in become walls (fences.py stands them up), and so do the walls that hold up the site's terraces."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import chandi, greatwall, necropolis, registan, teocalli

FALLEN = {"ruins", "archaeological_site", "ruin"}
SITES = {"historic_site", "archaeological_site", "ruin", "ruins", "monument"}  # what those who list places call one
STREETS = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "living_street"}
LEFT = 1.7, 3.3  # metres: how much of a wall is left
DOOR = 1.1  # metres
THIN = 1.6  # metres: no house is as narrow as that all through
TRADES = re.compile(r"hotel|lodging|bed_and_breakfast|hostel|restaurant|cafe|coffee|eatery|bar$|pub$|bakery|store|shop|school|salon|pharmacy|bank$|mosque|church")  # what people run who live in a place
TIMBER = {"JP", "KR", "KP", "CN", "TW", "HK", "MO", "VN"}  # where houses are of wood no walls are left of one: what has an outline there has a roof


def _tags(f) -> dict:
    t = f.props.get("source_tags") or []
    return {str(k): str(v) for k, v in (t.items() if isinstance(t, dict) else t)}


def _said(f) -> bool:
    t = _tags(f)
    return f.props.get("class") in FALLEN or t.get("historic") in FALLEN or t.get("ruins") == "yes" or t.get("building") in FALLEN


def _lived_in(f) -> bool:
    """Does the map know anything of a building that only one in use has? A guard's hut and a hotel stand among the ruins too."""
    p = f.props
    return bool(p.get("has_parts") or p.get("class") or p.get("subtype") or p.get("num_floors") or p.get("roof_material") or p.get("roof_shape")) or bool(p.get("names") and re.search(r"(?i)hotel|lodge|museum|museo|caf|office|toilet|baño|church|iglesia", str(p["names"].get("primary"))))


def _bare(f) -> bool:
    """Did somebody draw the walls themselves and not the house they stood round? A comb or a maze of strips a metre wide: the gladiators' barracks beside
    the Colosseum stood there in yellow plaster with shutters and shops, and no roof, for there was none to put on."""
    g = f.geom
    if g.geom_type != "Polygon" or g.area < 20 or (f.props.get("height") or 0) > 4 or _lived_in(f):
        return False
    round_ = g.length  # (inner rings too)
    return 2 * g.area / round_ < THIN and len(g.exterior.coords) + sum(len(q.coords) for q in g.interiors) > 14


def fallen(near: dict, cc: str = "") -> list:
    """The buildings that are ruins: those that the map calls so, and in the midst of an old site away from any street those that it knows nothing else of."""
    houses = [f for f in near.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    if cc in TIMBER:  # (the turrets and corridors of Himeji castle and the animal houses of the zoo below it stood as walls without roofs, and nobody lives in the Forbidden City either)
        return [f for f in houses if _said(f)]
    site = [f.geom for k in ("land_use", "land", "infrastructure") for f in near.get(k, []) if _said(f) and f.geom.geom_type in ("Polygon", "MultiPolygon")]
    known = [f.geom for f in near.get("place", []) if f.props.get("basic_category") in SITES and f.geom.geom_type == "Point"]
    streets = [f.geom for f in near.get("segment", []) if f.props.get("class") in STREETS]
    ground = shapely.union_all([shapely.make_valid(q) for q in site]) if site else None
    street = shapely.STRtree(streets) if streets else None
    homes = shapely.STRtree([f.geom.centroid for f in houses if _lived_in(f) or f.props.get("height")])
    every = shapely.STRtree([f.geom.centroid for f in houses])

    def town(at) -> bool:  # (a harbour town that no car gets into has its sights and no street either: Manarola lost the crown of its village)
        n = len(homes.query(at, predicate="dwithin", distance=200))
        return n >= 8 and n > .2 * len(every.query(at, predicate="dwithin", distance=200))

    trades = [f.geom for f in near.get("place", []) if f.geom.geom_type == "Point" and TRADES.search(f.props.get("basic_category") or "")]
    trade = shapely.STRtree(trades) if trades else None

    def lively(at) -> bool:
        """Six inns, shops or schools round it (Chefchaouen's old town, all lanes and steps, lost 293 houses to its five sights; Machu Picchu has one café)."""
        return trade is not None and len(trade.query(at, predicate="dwithin", distance=150)) >= 6

    out = []
    for f in houses:
        if _said(f) or _bare(f):
            out.append(f)
            continue
        if _lived_in(f) or f.props.get("height"):
            continue
        at = f.geom.centroid
        if ground is not None and ground.contains(at):
            out.append(f)
        elif sum(q.distance(at) < 200 for q in known) >= 4 and (street is None or not len(street.query(at, predicate="dwithin", distance=120))) and not town(at) and not lively(at):
            out.append(f)
    return out


def _walls(ring: np.ndarray, rng) -> list[np.ndarray]:
    """An outline without the gap where one went in, in the middle of one of its long sides, and here and there without a stretch that has come down."""
    line = shapely.LineString(ring)
    d = np.hypot(*np.diff(ring, axis=0).T)
    long = np.flatnonzero(d > max(.7 * d.max(), 2.2))
    if not len(long):
        return [ring]
    i = int(rng.choice(long))
    mid = float(d[:i].sum() + d[i] / 2)
    gaps = [(mid - DOOR / 2, mid + DOOR / 2)]
    if line.length > 24 and rng.random() < .4:
        s = float(rng.uniform(0, line.length))
        gaps.append((s, s + float(rng.uniform(1.5, 4))))
    cut = shapely.union_all([shapely.ops.substring(line, max(a, 0), min(b, line.length)).buffer(.02, cap_style="flat") for a, b in gaps])
    left = line.difference(cut)
    return [np.asarray(p.coords) for p in getattr(left, "geoms", [left]) if p.geom_type == "LineString" and p.length > .8]


def fell(w) -> int:
    """Take the ruins out of the houses and put their walls among the walls. Returns how many there were."""
    from .sources.overture import Feature
    near = w.data["near"]
    cc = (getattr(w, "place", None) or {}).get("cc") or ""
    greatwall.take(w)
    gone = registan.take(w, cc, chandi.take(w, cc, teocalli.take(w, cc, necropolis.take(w, cc, fallen(near, cc)))))  # (the tombs of Egypt are no houses, with a roof or without, nor are Mexico's pyramids and Java's temples)
    if not gone:
        return 0
    ids = {id(f) for f in gone}
    near["building"] = [f for f in near["building"] if id(f) not in ids]
    keys = {f.props.get("id") for f in gone} - {None}
    if "mid" in w.data:
        w.data["mid"]["building"] = [f for f in w.data["mid"].get("building", []) if f.props.get("id") not in keys]
    out = []
    for f in gone:
        name = str(f.props.get("id") or f.geom.centroid.wkt)
        rng = np.random.default_rng(sum(map(ord, name)) * 131)
        high = float(rng.uniform(*LEFT)) * (1 if f.geom.area > 25 else .8)
        for part in getattr(f.geom, "geoms", [f.geom]):
            inner = part.buffer(-.26)  # its outer face stands on the outline
            for q in getattr(inner, "geoms", [inner]):
                if q.geom_type != "Polygon" or q.area < 2:
                    continue
                for n, p in enumerate(_walls(np.asarray(q.exterior.coords)[:, :2], rng)):
                    out.append(Feature(shapely.LineString(p), {"id": f"{name}-{n}", "class": "wall", "subtype": "barrier", "height": high, "source_tags": [("wall", "dry_stone"), ("ruins", "yes")]}))
    round_ = shapely.union_all([f.geom.centroid.buffer(160) for f in gone])
    held = 0
    for f in near.get("infrastructure", []):
        if f.props.get("class") == "retaining_wall" and f.geom.intersects(round_):
            f.props.update({"class": "wall", "height": f.props.get("height") or 1.5, "source_tags": [*_tags(f).items(), ("wall", "dry_stone")], "terrace": True})
            held += 1
    near.setdefault("infrastructure", []).extend(out)
    if len(gone) >= 10:  # nobody has set street lamps along the lanes of a dead city
        w.data["dark"] = [*(w.data.get("dark") or []), *((float(p.centroid.x), float(p.centroid.y), math.sqrt(p.area / math.pi) + 25) for q in [shapely.union_all([f.geom.centroid.buffer(35) for f in gone])] for p in getattr(q, "geoms", [q]))]
    area = math.ceil(sum(f.geom.area for f in gone))
    w.note("ruins", "mapped", "Overture buildings", f"{len(gone)} houses of an old site, {area:,} m² in all, stand as walls without roofs, and {held} walls hold up its terraces. Their lines are the map's; how high they still stand is guessed")
    return len(gone)
