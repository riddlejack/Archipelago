"""Towers as the open map has them in 3D: their steps, spires, domes and slanted glass, near by and miles off.

People have drawn many of the world's tall buildings on OpenStreetMap part by part: an outline each, from what height to what height,
and the shape of its top. `sort` takes such a building apart. Its upright parts go back to buildings.py as walls with windows, all of
one kind. What no wall with windows can be is told in w.data["sheer"] and stood up by `stand`, among what is built by parts (kit.py):

    a slope as high as a house (the Shard's faces), a spire, a dome, and a pile of round slices, which becomes one smooth skin (London's
    City Hall, the Gherkin).

The great Gothic cathedrals go to gothic.py whole.
"""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import kit as K
from . import barges, facades, floodlight, gothic, landmarks, marvels
from . import ornament as o
from . import platforms as station
from . import plinths
from . import ships
from .buildings import BLANK, IRON, NAMED, TRIM

TALL = 35.0  # metres: from here up a building counts for the skyline, and its parts are asked for miles off
STEEP = 9.0  # a roof that climbs more than this is no roof but a slanted wall
GLASS = ("#9fb4bf", "#8ea3a8", "#a9b6b4", "#8399a8")


STEEL = "#c3c8cb"


def _square(g) -> bool:
    return g.area > .9 * shapely.minimum_rotated_rectangle(g).area


def hue(v) -> str | None:
    """A colour from the map as #rrggbb, if it is one."""
    v = NAMED.get(str(v or "").strip().lower(), str(v or "").strip().lower())
    return v if len(v) == 7 and v[0] == "#" and all(c in "0123456789abcdef" for c in v[1:]) else None


def number(v) -> float:
    return float(v or 0)


def worth(p: dict, parts) -> bool:
    """Is it tall enough for its parts to show from far away?"""
    return max([number(p.get("height")) or number(p.get("num_floors")) * 3.4, *(number(q.get("height")) for q, _ in parts)]) >= TALL


def tracks_between(p: dict, sub) -> bool:
    """A station whose every roof over a platform is a part of its own, not one great hall."""
    return p.get("class") == "train_station" and len(sub or ()) > 3 and sum(g.area for q, g in sub if number(q.get("height")) < 16) > .7 * sum(g.area for _, g in sub)


def _all_glass(sub) -> bool:
    """Has somebody drawn it in parts, and nearly all of them of glass? Then it's no old palace, whatever its name (London's City Hall)."""
    return len(sub or ()) > 3 and sum(g.area for q, g in sub if q.get("facade_material") == "glass") > .7 * sum(g.area for _, g in sub)


def _wet_round(w, poly) -> float:
    """What share of the line nine metres off a building lies in water."""
    wet = (w.data.get("wet") or {}).get(0)
    if wet is None:
        return 0.0
    r = poly.buffer(9).exterior
    x, z = np.array([r.interpolate(k / 32, normalized=True).coords[0] for k in range(32)]).T
    g = w.grids[0]
    i, j = (np.rint(q).astype(int) for q in g.rc(x, z))
    ok = (i >= 0) & (i < g.n) & (j >= 0) & (j < g.n)
    return float(np.asarray(wet)[i, j].mean()) if ok.all() else 0.0


def _stages(w, found) -> dict[int, float]:
    """Which buildings are landing stages, by place in the list, and how high the water stands there: what floats by itself, and the halls and gangways that reach from it to the quay."""
    got = {i: at for i, (p, poly, near) in enumerate(found) if (near or p.get("afloat")) and not ships.afloat(p, poly) and (at := _pontoon(w, p, poly)) is not None}
    fresh = [i for i in got if found[i][0].get("class") != "houseboat"]
    if not fresh:
        return got
    tree = shapely.STRtree([poly for _, poly, _ in found])
    while fresh:
        i = fresh.pop()
        for k in map(int, tree.query(found[i][1], predicate="dwithin", distance=2.5)):
            p, poly, near = found[k]
            if near and k not in got and poly.area < 420 and p.get("subtype") != "residential" and p.get("class") not in ("apartments", "house", "detached", "terrace") and (p.get("num_floors") or 1) < 3 and _wet_round(w, poly) > .2:
                got[k] = got[i]
                fresh.append(k)
    return got


def _pontoon(w, p: dict, poly) -> float | None:
    """A nameless building that has water nearly all round it is a landing stage, and one the map calls a houseboat is that. The height of its water, or None."""
    wet, boat = (w.data.get("wet") or {}).get(0), p.get("class") == "houseboat"
    if wet is None or not 20 < poly.area < 4000 or not boat and (p.get("num_floors") or p.get("class") not in (None, "pier", "ferry_terminal", "transportation") or p.get("name") or (p.get("names") or {}).get("primary") or poly.area < 50):
        return None
    if _wet_round(w, poly) < .7 and not p.get("afloat"):
        return None
    return ships.water_at(w, poly)


def _told(p: dict, whole: float) -> dict:
    """A part with its heights filled in, as far as they follow from its floors."""
    q = dict(p)
    low = number(q.get("min_height"))
    if not q.get("height") and q.get("num_floors"):
        q["height"] = low + q["num_floors"] * 3.5
    if q.get("height") and number(q.get("roof_height")) > q["height"] - low:
        q["roof_height"] = q["height"] - low
    return q


def _level(w, poly) -> float:
    """The ground a whole tower stands on: the middle of what lies round its walls. Under its own middle the survey has a cellar, a hump or a hole, and blocks in Warsaw and Moscow had been sunk to their windowsills."""
    q = shapely.get_coordinates(shapely.segmentize(poly.exterior, 4.0))
    return float(np.median(w.height(q[:, 0], q[:, 1])))


def _levels(w, parts: list, at: float) -> list[float]:
    """What each part stands on: `at`, the ground of the whole, or where the blocks of one address lie apart on a hill (Ramenki in Moscow), each on its own."""
    own = [at] * len(parts)
    if len(parts) < 2:
        return own
    a, b = shapely.STRtree([g for _, g in parts]).query([g for _, g in parts], "intersects")
    group = list(range(len(parts)))
    for i, k in zip(a, b):  # what lies over, or shares a wall with, another part is one with it
        if i < k and parts[i][1].buffer(.1).intersection(parts[k][1]).area > .4:
            old, new = group[k], group[i]
            group = [new if v == old else v for v in group]
    for v in set(group):
        mine = [i for i, u in enumerate(group) if u == v]
        base = max((parts[i][1] for i in mine), key=lambda g: g.area)
        if len(mine) < len(parts) and any(number(parts[i][0].get("min_height")) < 3 for i in mine) and base.area > 60 and abs((level := _level(w, base)) - at) > 1.2:
            for i in mine:
                own[i] = level
    return own


def _upheld(parts: list) -> list:
    """The parts, and what the map leaves in the air let down on what is under it: a stair's head on a station in Warsaw hung a floor over the lawn, and two halves of a tower's crown in
    New York that touch only each other hung 15 m over its roof."""
    parts = list(parts)
    low = [number(q.get("min_height")) for q, _ in parts]
    held = {i for i, v in enumerate(low) if v <= 2.5}
    near = {i: [k for k, (_, h) in enumerate(parts) if k != i and h.distance(g) < .4] for i, (_, g) in enumerate(parts) if i not in held}

    def rests(i, k):  # on it, or against it, or on a pier of it (of a gate, however thin)
        (q, g), (r, h) = parts[i], parts[k]
        if low[k] < low[i] and (low[i] - .6 < r["height"] < low[i] + .6 or r["height"] >= low[i] - .5 and h.intersection(g).area > .12 * g.area):
            return True
        return min(r["height"], q["height"]) - max(low[k], low[i]) > 1 and h.buffer(.4).intersection(g.exterior).length > 1.5
    while near:
        if on := [i for i, ks in near.items() if any(k in held and rests(i, k) for k in ks)]:
            for i in on:
                held.add(i)
                del near[i]
            continue
        foot = min(low[i] for i in near)  # nothing that stands carries the rest: the lowest come down together, and what stood on them stands
        for i in [i for i in near if low[i] < foot + 1]:
            q, g = parts[i]
            under = max((parts[k][0]["height"] for k in near.pop(i) if k in held and low[k] < foot and parts[k][1].intersection(g).area > .12 * g.area), default=0.0)
            if under < low[i] - .5:
                parts[i] = ({**q, "min_height": under}, g)
                low[i] = under
            held.add(i)
    return parts


def _open(g, over: list):
    """The largest piece of a part that no other part covers, or None: a survey sees the tower that stands on a foot, not the foot."""
    free = shapely.make_valid(g).difference(shapely.union_all(over)) if over else g
    most = max((q for q in shapely.get_parts(free) if q.geom_type == "Polygon"), key=lambda q: q.area, default=None)
    return most if most is not None and most.area > max(40, .25 * g.area) else None


def _measured(w, g, at: float, near: bool) -> float | None:
    """How high the laser saw a piece of a tower that the map gives no height: its floors alone put it metres off, and nothing at all made a low wing of a whole tower (Optima Signature in Chicago)."""
    scans = w.data.get("scans") or [None, None]
    if g is None or any(q is None for q in scans[:2]) or not np.any(getattr(scans[0], "measured", False)):
        return None
    from .buildings import _laser
    high = _laser(w, g, at, None, near)[1]
    return float(high) if high and high > 2.5 else None


def _round(g) -> bool:
    return len(g.exterior.coords) > 12 and 4 * math.pi * g.area / g.length ** 2 > .8


def _pile(parts: list[tuple[dict, object]]) -> list[int]:
    """Which of the parts lie on one another as slices of one round thing, from the ground up."""
    most = max(g.area for _, g in parts)
    can = sorted((i for i, (p, g) in enumerate(parts) if p.get("height") and g.area > .2 * most and _round(g)), key=lambda i: number(parts[i][0].get("min_height")))
    out: list[int] = []
    for i in can:
        p, g = parts[i]
        if not out:
            if number(p.get("min_height")) < 3:
                out = [i]
            continue
        q, h = parts[out[-1]]
        if abs(number(p.get("min_height")) - q["height"]) < .7 and .5 < g.area / h.area < 1.7 and g.centroid.distance(h.centroid) < .3 * math.sqrt(h.area):
            out.append(i)
    return out if len(out) >= 4 else []


def _down(p: dict, g, whole) -> np.ndarray:
    """The way a slanted face looks, seen from above: as the map says, or else outward."""
    if p.get("roof_direction") is not None:
        a = math.radians(float(p["roof_direction"]))
        return np.array([math.sin(a), -math.cos(a)])
    c = np.array(shapely.geometry.polygon.orient(g, 1).exterior.coords)[:, :2]
    best, way = 0.0, np.array([0.0, 1.0])
    edge = whole.boundary.buffer(.4)
    for a, b in zip(c, c[1:]):
        d = b - a
        l = float(np.hypot(*d))
        on = shapely.LineString([a, b]).intersection(edge).length
        if l > .5 and on > best:
            best, way = on, np.array([d[1], -d[0]]) / l
    return way


REACH = 13000  # metres to the farthest tower that still stands up from the horizon


def giants(w) -> dict:
    """The great towers past the edge of the city that is drawn, four kilometres off: the Empire State Building from Brooklyn, Canary Wharf from Tower Bridge.
    {type: features}, only what rises a good degree over the horizon. A second or two, for the map keeps its heights apart."""
    from .sources import overture
    idx = overture.index()
    out = {"building": [], "building_part": []}
    for f in overture.query("building", w.frame, REACH, idx, taller=70):
        c = f.geom.centroid
        d = math.hypot(c.x, c.y)
        if max(abs(c.x), abs(c.y)) > 4000 and f.props["height"] / d > .019:
            out["building"].append(f)
    if ids := {f.props["id"] for f in out["building"] if f.props.get("has_parts")}:
        out["building_part"] = [f for f in overture.query("building_part", w.frame, REACH, idx, taller=20) if f.props.get("building_id") in ids]
    return out


def _belled(p: dict, poly, parts: list) -> list:
    """The bell towers of a church of which the map draws nothing else in height: one or two slender parts on the ground. Segovia's cathedral had been a stack of offices with a flat hall by it."""
    if landmarks.told(p.get("name")) not in (None, "church") or landmarks.CLASSES.get(p.get("class"), "church") != "church":
        return []
    slim = [(q, g) for q, g in parts if g.area < 420 and q["height"] > 24 and q["height"] > 2.4 * math.sqrt(g.area) and number(q.get("min_height")) < 3]
    return slim if 0 < len(slim) < 3 and sum(g.area for q, g in parts if not any(g is h for _, h in slim)) < .3 * poly.area and poly.area > 3 * sum(g.area for _, g in slim) else []


def sort(w, found: list[tuple[dict, object, bool]], marks: dict) -> tuple[list[tuple[dict, object, bool]], dict]:
    """`found` with its tall buildings taken apart; landmarks that have a builder of their own (`marks`, by place in the list) stay whole. The list, and the marks by their places in it."""
    out, sheer, n, kept, stages = [], [], 0, {}, _stages(w, found)
    found = [*found, *marvels.alone(w)]
    for i, (p, poly, near) in enumerate(found):
        p = marvels.yard(w, p, poly)
        sub = p.get("parts")
        if ships.afloat(p, poly) or ships.hull(p, poly) and _wet_round(w, poly) > .5:
            at = ships.water_at(w, poly)
            colour = hue(p.get("facade_color")) or next((c for q, _ in sub or [] if (c := hue(q.get("facade_color")))), None)
            sheer.append(dict(is_="ship", p=p, g=poly, parts=[(_told(q, 0), g) for q, g in sub or [] if g.geom_type == "Polygon" and _told(q, 0).get("height")], at=at, colour=colour))
            out.append(({**{k: v for k, v in p.items() if k != "parts"}, "part": True, "stands": at, "min_height": None, "whole": 3.0, "height": 2.5, "num_floors": None, "roof_height": None, "roof_shape": "flat"}, ships.core(p, poly), near))
            continue
        if (at := stages.get(i)) is not None:
            if p.get("class") == "houseboat" and barges.is_one(poly):
                sheer.append(dict(is_="barge", g=poly, at=at, seed=sum(map(ord, p["id"])), venue=bool(p.get("venue")), bank=barges.quay(w, poly) if near else None, fine=near and math.hypot(poly.centroid.x, poly.centroid.y) < 600))
                out.append(({**{k: v for k, v in p.items() if k != "parts"}, "part": True, "stands": at, "min_height": None, "whole": 3.0, "height": .8, "num_floors": None, "roof_height": None, "roof_shape": "flat"}, poly.buffer(-.8), near))
                continue
            sheer.append(dict(is_="pontoon", g=poly, at=at, boat=p.get("class") == "houseboat", seed=sum(map(ord, p["id"]))))
            out.append(({**{k: v for k, v in p.items() if k != "parts"}, "part": True, "stands": at, "min_height": None, "whole": 3.0, "height": 1.5, "num_floors": None, "roof_height": None, "roof_shape": "flat"}, poly.buffer(-1.6), near))
            continue
        if marvels.gone(w, poly):
            continue
        if scheme := gothic.find(w, p, poly, sub, p.get("stands")):
            sheer.append(dict(is_="cathedral", scheme=scheme, near=near))
            west = [scheme.w(*q) for q in ((4, -scheme.wide), (4, scheme.wide), (-14, scheme.wide), (-14, -scheme.wide))]
            w.data.setdefault("minster", []).extend([poly.buffer(4.5), shapely.Polygon(west)])  # no tree in its porches or before its doors
            out.append(({**{k: v for k, v in p.items() if k != "parts"}, "part": True, "stands": scheme.y, "min_height": None, "whole": 3.0, "height": .3 if scheme.under is not None or scheme.style.get("front") == "marvel" else 1.5, "num_floors": None, "roof_height": None, "roof_shape": "flat"}, scheme.under if scheme.under is not None else gothic.core(scheme), near))
            n += 1
            continue
        if sub and marvels.grounds(w):  # what is part of a neighbor on the map: the bridge between the Petronas Towers
            sub = [(q, g) for q, g in sub if number(q.get("min_height")) < 30 or not marvels.holds(w, g.centroid)]
        if plinths.is_one(p, poly, sub):
            rows = [(number(q.get("min_height")), number(q.get("height")), g) for q, g in sub or [] if number(q.get("height")) - number(q.get("min_height")) > .1] or [(0.0, max(number(p.get("height")), .3), poly)]
            sheer.append(dict(is_="plinth", at=p.get("stands") if p.get("stands") is not None else _level(w, poly), colour=hue(p.get("facade_color")), parts=rows))
            continue
        platforms = tracks_between(p, sub)
        if i in marks and not platforms and not (marks[i].get("what") in ("palace", "hall") and _all_glass(sub) and worth(p, sub)) and not (marks[i].get("what") == "palace" and number(p.get("height")) > 70 and p.get("subtype") not in ("civic", "religious", "education") and p.get("class") not in ("civic", "public", "government")):
            kept[len(out)] = marks[i]
            out.append((p, poly, near))
            continue
        gate = near and p.get("subtype") in (None, "civic") and p.get("class") in (None, "civic", "gatehouse", "tower") and landmarks.GATE.search(p.get("name") or "")  # the gate of a town's wall is put up storey by storey with its castle windows (buildings._apart)
        if not sub or gate or not platforms and not worth(p, sub) and not any(number(q.get("roof_height")) > STEEP for q, _ in sub):
            out.append((p, poly, near))
            continue
        whole = max(number(p.get("height")), *(number(q.get("height")) for q, _ in sub))
        foot = p.get("stands") if p.get("stands") is not None else _level(w, poly)
        sub = [({**q, "height": high} if not q.get("height") and number(q.get("min_height")) < 3 and (high := _measured(w, _open(g, [h for r, h in sub if h is not g and r.get("height")]), foot, near)) else q, g) for q, g in sub]
        parts = [(_told(q, whole), g) for q, g in sub if g.area > (1.5 if near else 5)]
        parts = [(q, g) for q, g in parts if q.get("height") and q["height"] - number(q.get("min_height")) > .4]
        ground = [g for q, g in parts if number(q.get("min_height")) < 3]
        if not ground and parts and (foot := min(number(q.get("min_height")) for q, _ in parts)) < .5 * whole and shapely.union_all([g for _, g in parts]).area > .4 * poly.area:
            # all its parts begin up in the air, for the map gives its lowest floors to a neighbour (the MetLife Building's to Grand Central): they stand on the outline
            parts.append(({"id": p["id"] + "/foot", "height": foot, **{k: p[k] for k in ("facade_color", "facade_material") if p.get(k)}}, poly))
            ground = [poly]
        if not ground:
            out.append((p, poly, near))
            continue
        parts = _upheld(parts)
        cover = shapely.union_all(ground)
        if cover.area < .85 * poly.area and number(p.get("height")) > .9 * whole and all(number(q.get("min_height")) < 3 and q["height"] > .92 * whole and not number(q.get("roof_height")) > 2 for q, _ in parts):
            # somebody began to draw its parts and stopped: it is one building still, as high as the map says
            most = max(parts, key=lambda t: t[1].area)[0]
            out.append(({k: v for k, v in p.items() if k != "parts"} | {k: most[k] for k in ("facade_color", "facade_material", "roof_color", "roof_material", "num_floors") if most.get(k) and not p.get(k)}, poly, near))
            continue
        at = p.get("stands")
        at = _level(w, poly) if at is None else at
        if p.get("roof_shape") in ("pyramidal", "cone") and number(p.get("roof_height")) > .8 * whole > 40:  # one great pyramid, however many slices somebody has put into it
            sheer.append(dict(is_="cap", g=shapely.make_valid(poly.simplify(.5)).convex_hull, low=0.0, high=whole, form="cone", of=K.STOREYS, colour=hue(p.get("facade_color")) or "#d8d4ca", at=at))
            out.append(({**{k: v for k, v in p.items() if k != "parts"}, "part": True, "stands": at, "whole": whole, "height": 4.0, "roof_height": None, "roof_shape": "flat"}, poly.buffer(-3), near))
            n += 1
            continue
        glass = not platforms and any(q.get("facade_material") == "glass" for q, _ in parts) or p.get("facade_material") == "glass"
        lean = [q for q, _ in parts if q.get("roof_shape") == "skillion" and number(q.get("roof_height")) > 40]
        prayed = p.get("subtype") == "religious" or landmarks.CLASSES.get(p.get("class")) in ("church", "mosque", "temple", "synagogue")
        if prayed and (bells := _belled(p, poly, parts)):
            kin = {k: p.get(k) for k in ("class", "subtype", "names", "name")} | {"part": True, "stands": at}
            for q, g in bells:
                kept[len(out)] = dict(what="bell tower")
                out.append(({**q, **kin}, g, near))
            nave = max(shapely.get_parts(poly.difference(shapely.union_all([g for _, g in bells]).buffer(.3))), key=lambda g: g.area)
            kept[len(out)] = dict(what="church", belled=True)
            high = number(p.get("height"))
            out.append(({**{k: v for k, v in p.items() if k != "parts"}, "height": high if 0 < high < .7 * whole else float(np.clip(.4 * whole, 10, 36))}, nave, near))
            n += 1
            continue
        pile = _pile(parts) if not platforms and not prayed else []
        glass = glass or not prayed and (bool(lean) or len(pile) > 3 and p.get("facade_material") is None)
        kin = {k: p.get(k) for k in ("class", "subtype", "names", "name")} | {"part": True, "kin": p["id"], "whole": whole, "stands": at}
        if glass:
            kin["facade_material"] = "glass"
        paint = next((c for q in [p, *(q for q, _ in parts)] if (c := hue(q.get("facade_color")))), None)
        tint = paint or "#cfc6b4" if prayed else paint or GLASS[sum(map(ord, p["id"])) % len(GLASS)]
        own, n = [], n + 1
        if platforms:
            parts, rails = station.sort(w, parts, at)
            if rails:
                sheer.append(rails)
        crown = whole > 150 and sum(q.get("roof_shape") == "round" and number(q.get("roof_height")) > 3 for q, _ in parts) > 5  # arches over arches, crossed: sheets of steel, with a fan of windows in each
        if pile:
            top = parts[pile[-1]][0]
            sheer.append(dict(is_="skin", rings=[(number(parts[k][0].get("min_height")), parts[k][0]["height"], parts[k][1]) for k in pile], dome=number(top.get("roof_height")) if top.get("roof_shape") in ("dome", "onion", "round") else 0,
                              of=K.GLAZING if glass else K.STONE, colour=tint, at=at))
            parts = [q for k, q in enumerate(parts) if k in pile[:1] or k not in pile and not (q[1].area < .1 * parts[pile[0]][1].area and q[1].distance(parts[pile[0]][1]) < 12)]
        whole_, kin_ = at, kin
        for (q, g), at in zip(parts, _levels(w, parts, whole_)):
            kin = {**kin_, "stands": at}
            low, high, up, form = number(q.get("min_height")), q["height"], number(q.get("roof_height")), q.get("roof_shape")
            if pile and g is parts[0][1]:
                own.append(({**q, **kin, "height": min(high, 4.0), "roof_height": None, "roof_shape": "flat"}, g.buffer(-1.2)))
                continue
            sheet = low > 6 and up > .3 and high - low - up < .4  # nothing under it: one pane of a bent roof, as on the Walkie-Talkie
            if form == "skillion" and (up > STEEP or sheet):
                sheer.append(dict(is_="slope", g=g, low=low, high=high, up=up, way=_down(q, g, cover), of=K.GLAZING if glass or sheet and "glass" in (q.get("roof_material"), q.get("facade_material")) else K.STOREYS if up > 20 and g.area > 200 else K.METAL, colour=hue(q.get("facade_color")) or tint, at=at))
                if low < 3:  # so that something stands there for the trees and the light to go round
                    own.append(({**q, **kin, "height": 3.0, "roof_height": None, "roof_shape": "flat"}, g.buffer(-1.2)))
                continue
            if form == "round" and (up > STEEP or crown and up > 3) and _square(g):
                up = min(up, high - low)
                sheer.append(dict(is_="vault", g=g, low=high - up, high=high, fan=crown, of=K.METAL if crown or not glass else K.GLAZING, colour=hue(q.get("roof_color")) or (STEEL if crown else tint), at=at))
                if high - up - low > .5:
                    own.append(({**q, **kin, "height": high - up, "roof_height": None, "roof_shape": "flat"}, g))
                continue
            if form in ("pyramidal", "cone", "dome", "onion", "round", "spherical", "hipped") and (up > STEEP or form in ("dome", "onion") and up > 1.5):
                thin = high > 60 and g.area < 160
                stuff = K.METAL if thin or form in ("dome", "onion") and not glass else K.GLAZING if glass else K.SLATE if form == "hipped" else K.METAL
                sheer.append(dict(is_="cap", g=g, low=high - up, high=high, form=form, of=stuff, colour=hue(q.get("roof_color")) or (hue(q.get("facade_color")) if thin or glass else None) or (STEEL if crown else tint if glass else "#8b959a" if p.get("class") == "mosque" else "#7f918a"), at=at))
                if high - up - low > .5:
                    own.append(({**q, **kin, "height": high - up, "roof_height": None, "roof_shape": "flat"}, g))
                elif low < 3:
                    own.append(({**q, **kin, "height": low + 3.0, "roof_height": None, "roof_shape": "flat"}, g.buffer(-1.2)))
                continue
            own.append(({**q, **kin, "stately": not glass and landmarks.clocked(p, q, g, (getattr(w, "place", None) or {}).get("cc") or "")}, g))
        at, kin = whole_, kin_
        rest = poly.difference(cover.buffer(.3))  # what of the outline no part speaks for is a low wing
        bell = next((q for q, _ in own if q.get("stately")), None)
        for g in getattr(rest, "geoms", [rest]) if not pile else ():
            if g.geom_type == "Polygon" and g.area > max(60, .12 * poly.area) and not g.buffer(-2).is_empty:
                flat = min(q["height"] for q, h in parts if number(q.get("min_height")) < 3)
                own.append(({**p, **kin, "id": p["id"] + "/rest", "height": _measured(w, g, at, near) or min(flat, 24.0), "num_floors": None, "roof_shape": "flat", "roof_height": None, **landmarks.beneath(p, bell)}, g))
        for q, g in own:
            q = {k: v for k, v in q.items() if k != "parts"}
            if paint and not q.get("facade_color"):
                q["facade_color"] = paint
            if q.pop("stately", False):  # the clock tower of a town hall or a college
                kept[len(out)] = dict(what="civic tower")
            out += [(q, h, near) for h in getattr(g, "geoms", [g]) if h.geom_type == "Polygon" and h.area > 3]
    if more := barges.tied(w, [q["g"] for q in sheer if q["is_"] in ("barge", "ship", "pontoon")]):
        sheer += more
        w.note("barges at the quays", "invented", "", f"{len(more)} tied up along the river's walls, where the map draws none")
    w.data["sheer"], w.data["taken apart"] = sheer, n
    return out, kept


# ------------------------------------------------------------------------------------------------ standing them up

def _by_angle(g, n=64) -> np.ndarray:
    """An outline as `n` points round its middle, the first due east."""
    c, far = np.array(g.centroid.coords[0]), 2 * math.hypot(g.bounds[2] - g.bounds[0], g.bounds[3] - g.bounds[1])
    out = []
    for a in np.arange(n) * o.TAU / n:
        d = np.array([math.cos(a), math.sin(a)])
        hit = shapely.LineString([c, c + d * far]).intersection(g.exterior)
        q = shapely.get_coordinates(hit)
        out.append(q[np.argmax((q - c) @ d)] if len(q) else c)
    return np.array(out)


def _skin(M, s: dict) -> None:
    from .things import _skin as bend
    R = s["rings"]
    P, Y = [_by_angle(R[0][2])], [R[0][0]]
    for low, high, g in R[:-1] if s["dome"] else R:
        P.append(_by_angle(g))
        Y.append((low + high) / 2)
    low, high, g = R[-1]
    last = _by_angle(g)
    if s["dome"]:
        c, foot = last.mean(0), high - s["dome"]
        for t in np.sin(np.linspace(0, math.pi / 2, 13)):
            P.append(c + (last - c) * math.sqrt(max(1 - t * t, 0)))
            Y.append(foot + s["dome"] * t)
    else:
        P.append(last)
        Y.append(high)
    keep = [0]
    for i in range(1, len(Y)):
        if Y[i] > Y[keep[-1]] + .05:
            keep.append(i)
    P, Y = np.array([P[i] for i in keep]), np.array([Y[i] for i in keep]) + s["at"]
    P, wide = np.concatenate([P, P[:, :1]], 1), int(np.argmax([np.ptp(p[:, 0]) for p in P]))
    along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P[wide], axis=0).T))])
    X = np.stack([P[..., 0], np.repeat(Y[:, None], P.shape[1], 1), P[..., 1]], 2)
    mid = np.stack([P.mean(1)[:, 0], Y, P.mean(1)[:, 1]], 1)[:, None]
    bend(M, X, np.stack([np.repeat(along[None], len(P), 0), X[..., 1]], 2), mid)
    if not s["dome"]:
        M.level(P[-1][:-1], float(Y[-1]), BLANK)


def _slope(M, s: dict) -> None:
    """A part cut off aslant: upright where it is high, its long face leaning in."""
    g = shapely.geometry.polygon.orient(s["g"].simplify(.05), -1)  # as buildings have their outlines, wall by wall with the outside on the left
    c = np.array(g.exterior.coords)[:-1, :2]
    if shapely.Polygon(c).exterior.is_ccw:
        c = c[::-1]
    t = c @ s["way"]
    y = s["at"] + s["high"] - s["up"] * (t - t.min()) / max(float(np.ptp(t)), 1e-6)
    foot, mid = s["at"] + s["low"], np.array(g.representative_point().coords[0])
    u = 0.0
    for i in range(len(c)):
        j = (i + 1) % len(c)
        l = float(np.hypot(*(c[j] - c[i])))
        pts = [(c[i][0], foot, c[i][1]), (c[j][0], foot, c[j][1]), (c[j][0], y[j], c[j][1]), (c[i][0], y[i], c[i][1])]
        pts = [p for k, p in enumerate(pts) if k < 2 or p[1] > foot + .02]
        if l > .05 and len(pts) > 2:
            d = (c[j] - c[i]) / l
            n = np.array([-d[1], d[0]])
            if shapely.contains_xy(g, *((c[i] + c[j]) / 2 + n * .02)):
                n, pts = -n, pts[::-1]
            a, b, e = (np.array(p) for p in pts[:3])
            if float(np.cross(b - a, e - a) @ [n[0], 0, n[1]]) < 0:
                pts = pts[::-1]
            M.face(pts, (float(n[0]), 0.0, float(n[1])), BLANK, [(u + float((np.array([p[0], p[2]]) - c[i]) @ d), p[1]) for p in pts])
        u += l
    k = s["up"] / max(float(np.ptp(t)), 1e-6)
    n = np.array([s["way"][0] * k, 1.0, s["way"][1] * k])
    n /= np.linalg.norm(n)
    side = np.array([-s["way"][1], s["way"][0]])
    from .buildings import triangles
    lift = lambda p: s["at"] + s["high"] - s["up"] * (float(np.dot(p, s["way"])) - t.min()) / max(float(np.ptp(t)), 1e-6)
    for tri in triangles(shapely.Polygon(c)):
        q = [np.array([p[0], lift(p[:2]), p[1]]) for p in np.asarray(tri)]
        if float(np.cross(q[1] - q[0], q[2] - q[0]) @ n) < 0:
            q = q[::-1]
        M.face([tuple(map(float, p)) for p in q], tuple(map(float, n)), BLANK, [(float(np.dot([p[0], p[2]], side)) + 1000, float(p[1])) for p in q])
    if s["of"] == K.GLAZING and s["high"] > 140:  # a tower folded like that shows its edges: pale tubes along them, and lit after dark
        top = [np.array([c[i][0], y[i], c[i][1]]) for i in range(len(c))]
        for i in range(len(c)):
            _tube(M, np.array([c[i][0], foot, c[i][1]]), top[i])
            _tube(M, top[i], top[(i + 1) % len(c)])


def _tube(M, p, q, r: float = .28) -> None:
    """A square tube from p to q."""
    d = q - p
    l = float(np.linalg.norm(d))
    if l < .5:
        return
    a, b = K.frame(d / l)
    ring = [a * r + b * r, b * r - a * r, -a * r - b * r, a * r - b * r]
    for u, v in zip(ring, ring[1:] + ring[:1]):
        n = (u + v) / np.linalg.norm(u + v)
        f = [p + u, p + v, q + v, q + u]
        if float(np.cross(f[1] - f[0], f[2] - f[0]) @ n) < 0:
            f = f[::-1]
        M.face([tuple(map(float, t)) for t in f], tuple(map(float, n)), TRIM, [(0.0, 0.0), (2 * r, 0.0), (2 * r, l), (0.0, l)])


def _cap(M, s: dict) -> None:
    from .things import _loft
    g = s["g"]
    c, (x0, z0, x1, z1) = g.centroid, g.bounds
    w, d = 2 * max(x1 - c.x, c.x - x0), 2 * max(z1 - c.y, c.y - z0)
    plan = [((x - c.x) / w * 2, (z - c.y) / d * 2) for x, z in g.simplify(.2 if g.area > 100 else .05).exterior.coords[:-1]]
    y0, h = s["at"] + s["low"], s["high"] - s["low"]
    if s["form"] in ("dome", "round", "spherical"):
        rings = [[y0 + h * t, w * k, d * k, c.x, c.y] for t, k in ((math.sin(a), math.cos(a)) for a in np.linspace(0, math.pi / 2, 11))]
        rings[-1][1:3] = 0, 0
    elif s["form"] == "onion":
        rings = [[y, 2 * r * w, 2 * r * d, c.x, c.y] for r, y in o.onion_profile(.5, y0, h)]
        rings = [r for i, r in enumerate(rings) if not i or r[0] > rings[i - 1][0] + 1e-3]
    else:
        rings = [[y0, w, d, c.x, c.y], [y0 + h, 0, 0, c.x, c.y]]
    _loft(M, dict(plan=plan, rings=rings))


def _vault(M, s: dict) -> None:
    """A round roof over a rectangle, its ridge along the longer side, and the arches at its two ends."""
    q = np.asarray(shapely.minimum_rotated_rectangle(s["g"]).exterior.coords)[:4, :2]
    a, b = q[1] - q[0], q[3] - q[0]
    if np.hypot(*a) < np.hypot(*b):
        a, b = b, a
    c, L, W = q.mean(0), float(np.hypot(*a)), float(np.hypot(*b))
    a, b, y0, up = a / L, b / W, s["at"] + s["low"], s["high"] - s["low"]
    T = np.linspace(0, math.pi, 25 if W > 6 else 13)
    P = lambda along, t, k=1.0: (float(c[0] + a[0] * along + b[0] * math.cos(t) * W / 2 * k), float(y0 + math.sin(t) * up * k), float(c[1] + a[1] * along + b[1] * math.cos(t) * W / 2 * k))

    def put(pts, n, kind=BLANK):
        if float(np.cross(np.subtract(pts[1], pts[0]), np.subtract(pts[2], pts[0])) @ np.asarray(n)) < 0:
            pts = pts[::-1]
        M.face(pts, tuple(float(v) for v in n), kind, [(p[0] * b[0] + p[2] * b[1] + 900, p[1]) for p in pts])
    for t0, t1 in zip(T, T[1:]):
        t = (t0 + t1) / 2
        n = np.array([b[0] * math.cos(t) * up, math.sin(t) * W / 2, b[1] * math.cos(t) * up])
        put([P(-L / 2, t0), P(L / 2, t0), P(L / 2, t1), P(-L / 2, t1)], n / np.linalg.norm(n))
    for e in (-1, 1):
        n, out = (a[0] * e, 0.0, a[1] * e), e * L / 2
        put([P(out, t) for t in T], n)
        if not s["fan"]:
            continue
        rim = min(.35, W * .03)  # a raised hem round the arch, and pointed windows standing round it like rays
        for t0, t1 in zip(T, T[1:]):
            put([P(out + e * rim, t0), P(out + e * rim, t1), P(out + e * rim, t1, .94), P(out + e * rim, t0, .94)], n)
            put([P(out, t0, .94), P(out + e * rim, t0, .94), P(out + e * rim, t1, .94), P(out, t1, .94)], (-b[0] * math.cos(t0), -math.sin(t0), -b[1] * math.cos(t0)))
            put([P(out, t0), P(out + e * rim, t0), P(out + e * rim, t1), P(out, t1)], (b[0] * math.cos(t0), math.sin(t0), b[1] * math.cos(t0)))
        many = 7 if W > 12 else 5 if W > 7 else 3
        for k in range(many):
            t, w = math.pi * (k + .5) / many, math.pi / many * .36
            put([P(out + e * .04, t - w, .60), P(out + e * .04, t + w, .60), P(out + e * .04, t, .89)], n, IRON)


HULLS = ("#23303d", "#3c2b26", "#24382f", "#1f2224", "#4d5356", "#5b2620")
CABINS = ("#8a6a47", "#c9c4b6", "#5f7480", "#77816c", "#a58a5f", "#37474a")


def _stage(out: K.Kit, s: dict) -> None:
    """A landing stage: a floating deck held by piles, with a low glass hall under one flat roof. Or a houseboat: a hull, a cabin of boards with a band of windows, and its roof."""
    from .things import _drawn_in
    y, c, k = s["at"], s["g"].centroid, s["seed"]
    hull, cabin = HULLS[k % len(HULLS)], CABINS[k // 7 % len(CABINS)]
    boat = ((0, -.6, .75, K.PLATE, hull, 0), (.06, .75, .87, K.WOOD, "#6f5a41", 0), (-.55, .87, 3.0, K.WOOD, cabin, 0), (-.52, 1.75, 2.45, K.GLAZING, "#5d6f77", 1.3), (-.25, 3.0, 3.14, K.METAL, "#c9cbc8" if k % 3 else "#59605f", 0))
    for far, y0, y1, stuff, colour, step in boat if s["boat"] else ((1.4, -.7, .85, K.CONCRETE, "#85888a", 0), (-1.1, .85, 3.5, K.GLAZING, "#7f959b", 2.4), (.5, 3.5, 3.78, K.METAL, "#8f979a", 0)):
        g = s["g"].simplify(.3).buffer(far, join_style="mitre")
        for q in getattr(g, "geoms", [g]):
            if q.geom_type == "Polygon" and q.area > 8:
                M = K.Kit({BLANK: (stuff, colour, step), TRIM: (stuff, colour, step)})
                _drawn_in(M, [tuple(v) for v in np.asarray(q.exterior.coords)[:-1, :2]], y + y0, y + y1, 1.0, (c.x, c.y))
                out.join(M)
    if s["boat"]:
        return
    M = K.Kit({BLANK: (K.METAL, "#2c3033", 0), IRON: (K.METAL, "#2c3033", 0)})
    box = np.asarray(shapely.minimum_rotated_rectangle(s["g"].buffer(1.9)).exterior.coords)[:4, :2]
    for v in box:
        o.lathe(M, tuple(v), [(.38, y - 3), (.38, y + 4.6), (.02, y + 5.1)], 12, BLANK)
    out.join(M)


def shell(w) -> tuple[np.ndarray, np.ndarray] | None:
    """The cathedrals and monuments that are raised whole, as plain corners and triangles: for whoever asks what is in the way of a look, or where the sun falls (there had been
    a flat floor where the Lincoln Memorial stands, and the hour that suits the paving before it)."""
    P, T, n = [], [], 0
    for s in w.data.get("sheer") or []:
        if s["is_"] != "cathedral" or not s["near"] and np.hypot(*s["scheme"].c) > 1500:
            continue
        p, q, _ = K.solid(K.pack(gothic.raise_(s["scheme"], False)), .1)
        if len(q):
            P.append(p)
            T.append(q + n)
            n += len(p)
    return (np.vstack(P), np.vstack(T)) if P else None


def stand(w, out: K.Kit) -> int:
    """Everything `sort` left over, into the kit. How many pieces."""
    made, w.data["floodlit"] = 0, []
    for s in w.data.get("sheer") or []:
        if s["is_"] == "ship":
            out.join(ships.raise_ship(s))
            made += 1
            continue
        if s["is_"] == "cathedral":
            out.join(M := gothic.raise_(s["scheme"], s["near"]))
            floodlight.add(w, s["scheme"].style.get("name") or "", M, s["scheme"].y)
            made += 1
            continue
        if s["is_"] == "plinth":
            out.join(plinths.raise_(s))
            made += 1
            continue
        if s["is_"] == "barge":
            out.join(barges.raise_(s))
            made += 1
            continue
        if s["is_"] == "pontoon":
            _stage(out, s)
            continue
        if s["is_"] == "platforms":
            station.raise_(out, s, facades.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation))
            continue
        M = K.Kit({BLANK: (s["of"], s["colour"], {K.GLAZING: 1.5, K.STOREYS: 3.0}.get(s["of"], 0)), IRON: (K.METAL, "#23272c", 0), **({TRIM: (K.LIT, "#dfe4e8", 0)} if s["is_"] == "slope" else {})})
        try:
            {"skin": _skin, "slope": _slope, "cap": _cap, "vault": _vault}[s["is_"]](M, s)
        except (ValueError, shapely.errors.GEOSException):  # an outline that is no outline
            continue
        out.join(M)
        made += 1
    if n := w.data.get("taken apart"):
        w.note("towers' steps, spires and domes", "surveyed", "OpenStreetMap's 3D parts", f"{n} tall buildings, {made} slanted, domed or pointed pieces")
    return made
