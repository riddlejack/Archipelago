"""What a street holds from kerb to kerb: bays to park in, lanes and which way each goes, a strip for bicycles. Settled once, so
that the paint, the wear of the tar and the traffic all keep to the same lines.

A section is a list of strips from left to right of the way the line runs, [from, to, use, way]: metres right of the middle
(so the first are negative), and way 1 along the line, -1 against it, 0 both. The uses are

    cars     a lane                      turn     a lane in the middle to turn off from, for both ways
    bus      a lane for buses            cycle    a lane for bicycles
    park     cars stand along the kerb   angled   at a slant to it     square   nose to it
    half     two wheels on the pavement  edge     tar beyond the edge line, where nobody drives

The same list, with `foot`, `rail`, `tram` and `verge` besides, tells what is where on a bridge (bridges.py, `strips`)."""

from __future__ import annotations

import math
from dataclasses import asdict, replace
from itertools import combinations

import numpy as np
import shapely

from . import dress, road_tables, surface, traffic_tables

PARKS = {"primary": .35, "secondary": .6, "tertiary": .8, "residential": 1, "living_street": .8, "unclassified": .7}  # how often such a street is parked on, where the country parks at all
WAYS = {"primary": 2, "secondary": 1.3}  # lanes one way, of such a street in a town that nobody counted
DEEP = {"park": 2.15, "angled": 4.7, "square": 4.9, "half": 1.15}
KIND = {"parallel": "park", "angled": "angled", "perpendicular": "square", "half_on_pavement": "half", "none": None}
LEAST, USUAL = 2.6, 3.15
BUSY = ("motorway", "trunk", "primary", "secondary")


def year(w) -> int:
    from .buildings import era
    return era(w) if getattr(w, "when", None) else 2026


def look(w) -> road_tables.Look:
    place = getattr(w, "place", None) or {}
    at = road_tables.dated(road_tables.look(place.get("cc"), place.get("rc")), year(w), place.get("cc"), place.get("rc"))
    if place.get("rc") == "US-NY" and _city(w)[1] in ("New York", "Manhattan"):  # the city hangs its lights from steel arms, the state from wires
        at = replace(at, signals={**at.signals, "mount": "mast_arm"})
    if seen := w.data.get("seen"):  # a photo that shows a road says what colour it is
        on = w.data["classes"][0] == surface.ASPHALT
        if on.any() and (own := dress.tarmac(seen, np.median(w.data["colours"][0][on], 0))) is not None:
            tar = np.exp((1 - own[1]) * np.log(at.tar) + own[1] * np.log(own[0]))
            at = replace(at, tar=tuple(round(float(v), 3) for v in tar))
    return at


#: a part of a town that has a row of its own, where the map gives the town's name and only the county tells which part
PARTS = {("US-NY", "New York County"): "Manhattan"}


def _city(w):
    """The row, and the name it went by if it is a town's own."""
    p = getattr(w, "place", None) or {}
    base = traffic_tables.traffic(p.get("cc"), p.get("rc"))
    if part := PARTS.get((p.get("rc"), p.get("county"))):
        return traffic_tables.traffic(p.get("cc"), p.get("rc"), part), part
    for k in ("locality", "localadmin", "county", "macrohood", "neighborhood", "region"):
        for name in {p.get(k), (p.get(k) or "").removesuffix(" County").removeprefix("City of ")} - {None, ""}:
            t = traffic_tables.traffic(p.get("cc"), p.get("rc"), name)
            if t != base:
                return t, name
    return base, None


def traffic(w) -> traffic_tables.Traffic:
    """The country's, and the city's own where the map knows its name under any of the levels it has."""
    return _city(w)[0]


def _pick(shares: dict, u: float):
    for k, v in shares.items():
        u -= v
        if u < 0:
            return k
    return next(iter(shares), None)


def section(s, t: traffic_tables.Traffic, town: bool, luck) -> list[list]:
    """`luck(n)` is a number from 0 to 1 that the street keeps, a new one for every n."""
    c, way, wide = s.props.get("class"), surface.one_way(s), surface.width_of(s)
    keep = -1 if t.left else 1  # the side one drives on
    left, right = [], []  # strips from either kerb inwards: (width, use, way)
    room = wide
    one = LEAST if c not in BUSY else 2.9
    told = s.props.get("lanes_told") or (2 if s.props.get("tracks") and not way and wide < 16 else None)  # cars drive on the tracks, one lane each way
    # (an avenue that runs one way has two lanes before anybody may stand in it)
    need = 2 * one if way and c in BUSY and wide >= 2 * one + DEEP["park"] else one if way else one + .5 if c in ("residential", "living_street", "service", "unclassified", "unknown") else 2 * one

    def put(side, width, use, d=0):
        nonlocal room
        side.append((width, use, d))
        room -= width

    if not town:
        shoulder = 0 if wide < 5.8 else min(1.5, .2 + max(0, wide - 6.6) / 2) if c in BUSY else .22
        for side in (left, right):
            if shoulder:
                put(side, shoulder, "edge")
    elif "kerbs" in s.props:  # as somebody saw it
        for side, k in zip((left, right), s.props["kerbs"]):
            if k and room - DEEP[k] >= (LEAST if way else 2 * LEAST - .25):
                put(side, DEEP[k], k)
    elif c in PARKS and luck(1) < (.94 if wide - USUAL * (told or (1 if way else 2) * WAYS.get(c, 1)) > (4.3 if wide > 9 else 2.2) else PARKS[c]):  # breadth that no lane needs is where cars stand
        # the street's own habit, and what of it there is room for; the near side of a street too narrow for both goes first
        kind = KIND[_pick(t.park, luck(2))]
        order = [left, right] if luck(3) < .5 else [right, left]
        for i, side in enumerate(order):
            k = kind if i == 0 or kind in ("park", "half") else "park"
            for q in dict.fromkeys((k, "park")) if k else ():
                if room - DEEP[q] >= (need if q in ("park", "half") else 3.6 if way else 5.8) and (q in ("park", "half") or wide >= (10 if way else 13)):
                    put(side, DEEP[q], q)
                    break
    lane = t.cycle.get("lane", 0) + t.cycle.get("track", 0) * .5
    if town and not told and c in ("primary", "secondary", "tertiary", "residential") and luck(4) < lane * (1.6 if c != "residential" else .4):
        for side, d in ((right, 1), (left, -1)):
            d *= keep
            if (not way or side is (right if keep * way > 0 else left)) and room - 1.6 >= max(need, 2 * one if not way else one):
                put(side, 1.6, "cycle", way or d)
    a, z = -wide / 2 + sum(q[0] for q in left), wide / 2 - sum(q[0] for q in right)
    n = min(told, max(1, int(room / 2.4))) if told else max(1, int(room / USUAL + .12))
    lanes: list[tuple[str, int]]
    if way:
        lanes = [("cars", way)] * (n if told else min(n, 5))
    elif room < 2 * LEAST - .25 or told == 1:
        lanes = [("cars", 0)]
    else:
        n = max(2, n)
        middle = n >= 3 and n % 2 == 1 and town and (bool(told) or c in BUSY + ("tertiary",))
        half = min(n // 2, 4)
        lanes = [("cars", -keep)] * half + [("turn", 0)] * middle + [("cars", keep)] * half
    if town and not told and c in ("primary", "secondary") and t.bus_lane and luck(5) < .3:
        if way and len(lanes) >= 3:
            lanes[-1 if keep * way > 0 else 0] = ("bus", way)
        elif not way and len(lanes) >= 4:
            lanes[0], lanes[-1] = ("bus", -keep), ("bus", keep)
    out, at = [], -wide / 2
    for width, use, d in left:
        out.append([at, at + width, use, d])
        at += width
    out += [[a + (z - a) * i / len(lanes), a + (z - a) * (i + 1) / len(lanes), use, d] for i, (use, d) in enumerate(lanes)]
    inner = []
    at = wide / 2
    for width, use, d in right:
        inner.append([at - width, at, use, d])
        at -= width
    return [[round(q[0], 2), round(q[1], 2), q[2], q[3]] for q in out + inner[::-1]]


# ------------------------------------------------------------------------------------------------ what the law and the habit say

_REST = dict(junction=5.0, crossing=5.0, hydrant=3.0, stop=12.0, driveway=1.0)  # metres clear of each, where RULES has nothing


def rules(cc: str | None, rc: str | None = None) -> dict:
    """What traffic_tables.RULES comes to in one place, as plain answers: how far parked cars keep from things; whether they may
    face the oncoming side, stand on the pavement, turn their wheels to the kerb on a hill; and where people on foot may go."""
    cc, rc = (cc or "").upper(), (rc or "").upper()

    def said(who, where, **more):
        """The rule for the region before the one for the country before the one for all."""
        best, rank = None, 0
        for r in traffic_tables.RULES:
            if r["who"] != who or r["where"] != where or any(r.get(k) != v for k, v in more.items()):
                continue
            names = (r["cc"] or "").split()
            n = 1 if r["cc"] is None else 3 if rc and rc in names else 2 if cc in names else 0
            if n > rank:
                best, rank = r, n
        return best

    out: dict = {k: float((said("car", {"stop": "bus stop"}.get(k, k)) or {}).get("metres", v)) for k, v in _REST.items()}
    out["junction"], out["hydrant"] = min(out["junction"], 10.0), min(out["hydrant"], 6.0)  # nobody measures China's fifty metres
    against, pavement = said("car", "facing the traffic"), said("car", "pavement")
    out["against"] = against is None or against["may"] == "yes"
    out["pavement"] = pavement is not None and pavement["may"] == "yes"
    out["hill"] = said("car", "hill") is not None
    out["use_crossing"] = float((said("foot", "near a crossing") or {}).get("metres", 0))
    out["cross_anywhere"] = said("foot", "anywhere") is not None
    out["filter"] = said("motorcycle", "between the lanes") is not None
    out["bicycle_on_pavement"] = said("bicycle", "pavement") is not None
    return out


def facts(w) -> dict:
    """What the viewer is told of the traffic: the place's row, and the rules that hold there."""
    from .buildings import era

    (t, city), year = _city(w), era(w)
    then = traffic_tables.dated(t, year, w.place.get("cc"), city)
    if then is not t and not any(q["part"] == "vehicles" for q in w.receipt):
        off = 100 * sum(then.bodies.get(k, 0) for k in ("suv", "suv_small"))
        w.note("vehicles", "inferred", "Photocopy", f"kinds, ages, paint and liveries worked back from today's to {year}: about {off:.0f} in a hundred are off-roaders, and the cars are of that time's shapes; lorries, buses and trams are still today's")
    air = w.data.get("weather") or {}
    then = traffic_tables.chilled(then, air.get("temperature_2m"), (air.get("snow_depth") or 0) > .03)
    return asdict(then) | dict(year=year, rules=rules(w.place.get("cc"), w.place.get("rc")))


# ------------------------------------------------------------------------------------------------ bridges
# metres for one lane, track or path, and what it may shrink to
_SPAN = {"cars": (3.2, 2.75), "bus": (3.4, 2.9), "cycle": (1.45, 1.1), "foot": (2.4, 1.3), "shared": (3.4, 2.2), "tram": (3.3, 2.9), "rail": (4.2, 3.6), "edge": (2.6, .3)}
_USE = {"motor": "cars", "bike": "cycle", "foot+bike": "shared", "moped": "cycle", "metro": "rail", "rail": "rail", "bay": "edge", "bus": "bus", "tram": "tram", "foot": "foot"}
_POINTS = {"N": (0, -1), "NE": (.7, -.7), "E": (1, 0), "SE": (.7, .7), "S": (0, 1), "SW": (-.7, .7), "W": (-1, 0), "NW": (-.7, -.7)}
_CLASS = {"footway": "foot", "path": "foot", "pedestrian": "foot", "steps": "foot", "cycleway": "cycle", "rail": "rail"}


def famous(b, w) -> dict | None:
    """The row of traffic_tables.BRIDGES for this bridge. By its name as well as its place: what runs beneath a bridge is near it too."""
    if not b.name or not getattr(w, "frame", None):
        return None
    lat, lon = w.frame.latlon(*b.at(b.length / 2))
    row = traffic_tables.bridge(lat, lon, b.name, reach=.03)
    n = traffic_tables._name(b.name)
    own = row and traffic_tables._name(row["name"]).split(",")[0].split(" (")[0]
    return row if row and (own in n or n in own) else None


def strips_of(b, w) -> list[tuple]:
    """What lies across a bridge, from left to right: (from, to, up, use, (lanes forward, lanes back)), metres right of its
    middle, `up` metres over the deck. As whoever built the bridge set it, or a known one's by BRIDGES, or by what the map draws."""
    if getattr(b, "strips", None):
        return [tuple(q) for q in b.strips]
    edge = float(np.median(b.half)) - .3
    known, keep = famous(b, w), -1 if traffic(w).left else 1
    lines = sorted((q[0], _CLASS.get(q[2], "cars"), q[3], q[1], q[2]) for q in b.lines if q[4] > .3 * b.length and abs(q[0]) < edge and (q[2] in _CLASS or q[2] in surface.CARRIAGE))
    if known is None:
        return [] if _askew(b, w) else _goes_on(b, w, edge, lines) or _drawn(b, edge, lines, keep)
    mid = b.at(b.length / 2)
    right, to = b.at(b.length / 2, 1.0) - mid, _POINTS[known["start"]]
    from_right = right[0] * to[0] + right[1] * to[1] > 0
    # the floor the most cars use is the one that is built; what has its own level and no lane of cars on it goes with it, in the gap it crosses
    floors = sorted(known["decks"], key=lambda d: -sum(q["lanes"] for q in d["across"] if q["use"] in ("motor", "bus")))
    row = [dict(q, use=_USE.get(q["use"], "edge")) for q in (reversed(floors[0]["across"]) if from_right else floors[0]["across"])]
    for d in floors[1:]:
        for q in d["across"]:
            u = _USE.get(q["use"], "edge")
            if u in ("foot", "shared", "cycle"):
                at = next((v for v, use, *_ in sorted(lines, key=lambda l: abs(l[0])) if use == ("cycle" if u == "cycle" else "foot")), 0.0)
                _, near = _lie(row, lines, edge)
                row.insert(next((i for i, l in enumerate(near) if l[0] > at), len(row)), dict(q, use=u, near=at))
    out = _across(row, lines, edge, keep)
    for v, use, way, *_ in lines:  # a roadway on another floor, where the map draws it
        if use == "cars" and not any(q[0] < v < q[1] for q in out):
            lo, hi = max([q[1] for q in out if q[1] <= v] + [v - 5, -edge]), min([q[0] for q in out if q[0] >= v] + [v + 5, edge])
            if (n := int((hi - lo) / 3)) > 0:
                out.append((round(lo, 2), round(hi, 2), 0.0, use, (n, 0) if way > 0 else (0, n) if way else (n - n // 2, n // 2)))
    return sorted(out)


def _askew(b, w) -> bool:
    """Is a bridge broader than it is long, so that what was taken for its middle line runs across the streets on it? Then nothing
    can be said by metres to the right of that line."""
    if b.outline is None:
        return False
    line, with_it, over_it = shapely.LineString(b.c), 0.0, 0.0
    for s in w.data.get("near", {}).get("segment", []):
        if s.props.get("class") not in surface.CARRIAGE or s.geom.geom_type != "LineString" or not surface.raised(s) or not s.geom.intersects(b.outline):
            continue
        on = s.geom.intersection(b.outline)
        for g in getattr(on, "geoms", [on]):
            if g.length < 1:
                continue
            d, at = np.subtract(g.coords[-1], g.coords[0])[:2], shapely.line_locate_point(line, g.interpolate(.5, normalized=True))
            e = b.at(min(at + 1, b.length)) - b.at(max(at - 1, 0))
            if abs(d @ e) < .92 * (np.hypot(*d) * np.hypot(*e) or 1):
                over_it += g.length
            else:
                with_it += g.length
    return over_it > with_it


def _lie(row, lines, edge) -> tuple[list, list]:
    """How broad each strip of a row is where there is room for `edge` metres either side, and where its middle falls, with the way
    the map's line for it runs: strip for line in order, and of more lines than strips those that lie evenly about the middle."""
    n = [max(1, q["lanes"]) for q in row]
    want = sum(k * _SPAN[q["use"]][0] for k, q in zip(n, row))
    wide = [k * _SPAN[q["use"]][0] * min(1.0, 2 * edge / want) for k, q in zip(n, row)]
    guess = [-edge + (sum(wide[:i]) + wide[i] / 2) / sum(wide) * 2 * edge for i in range(len(row))]
    at = [(q.get("near", g), 0) for q, g in zip(row, guess)]
    key = {"shared": "foot"}
    for u in {key.get(q["use"], q["use"]) for q in row}:
        mine, same = [l for l in lines if l[1] == u], [j for j, o in enumerate(row) if key.get(o["use"], o["use"]) == u and "near" not in o]
        k = min(len(mine), len(same))
        if not k or len(same) > 6:
            continue
        cost = lambda c: sum(abs(mine[i][0] - guess[j]) for i, j in zip(*c)) + 2 * abs(sum(mine[i][0] for i in c[0]))
        for i, j in zip(*min(((a, b) for a in combinations(range(len(mine)), k) for b in combinations(same, k)), key=cost)):
            if abs(mine[i][0] - guess[j]) < 9:
                at[j] = (mine[i][0], mine[i][2])
    return wide, at


def _across(row, lines, edge, keep) -> list[tuple]:
    """Lay strips side by side: each near the line the map has for it, as broad as there is room for."""
    n = [max(1, q["lanes"]) for q in row]
    wide, lie = _lie(row, lines, edge)
    at, way = [q[0] for q in lie], [q[1] for q in lie]
    for _ in range(60):  # push apart until nothing overlaps and nothing hangs over the side
        for i in range(len(row) - 1):
            over = at[i] + wide[i] / 2 - (at[i + 1] - wide[i + 1] / 2)
            if over > 0:
                at[i] -= over / 2
                at[i + 1] += over / 2
        for i in range(len(row)):
            at[i] = min(max(at[i], -edge + sum(wide[:i]) + wide[i] / 2), edge - sum(wide[i + 1:]) - wide[i] / 2)
    out = []
    for i, q in enumerate(row):
        two = q["use"] in ("foot", "shared", "cycle", "rail", "tram") and not q["way"] or q["use"] == "edge"
        d = way[i] or keep * (1 if at[i] > 0 else -1)
        lanes = (n[i] - n[i] // 2, n[i] // 2) if two else (n[i], 0) if d > 0 else (0, n[i])
        out.append((round(at[i] - wide[i] / 2, 2), round(at[i] + wide[i] / 2, 2), 0.0, q["use"], lanes))
    return out


def _goes_on(b, w, edge, lines) -> list[tuple]:
    """The road that comes to a bridge, carried on over it lane for lane: no line jumps where a deck begins, and what is a shoulder on the ground is one there. Nothing where
    the bridge has more than one road, or not the room."""
    if len(cars := [q for q in lines if q[1] == "cars"]) != 1 or any(q[1] == "tram" for q in lines):
        return []
    c, v, found = np.asarray(b.c, float), cars[0][0], None
    for e in (0, -1):
        tip, way = shapely.Point(c[e]), (c[1] - c[0]) if e == 0 else (c[-1] - c[-2])
        for s in w.data.get("near", {}).get("segment", []):
            g = s.geom
            if not s.props.get("section") or s.props.get("class") != cars[0][4] or g.geom_type != "LineString" or surface.raised(s) or g.distance(tip) > abs(v) + 2.5:
                continue
            p = np.asarray(g.coords, float)[:, :2]
            i = 0 if math.dist(p[0], c[e]) < math.dist(p[-1], c[e]) else -1
            d = p[1] - p[0] if i == 0 else p[-1] - p[-2]
            cos = float(d @ way) / max(float(np.hypot(*d) * np.hypot(*way)), 1e-9)
            if math.dist(p[i], c[e]) < abs(v) + 3 and abs(cos) > .9 and (found is None or g.length > found[0]):
                found = g.length, s, 1 if cos > 0 else -1
    if found is None:
        return []
    s, same = found[1:]
    x = [[q[0] + v, q[1] + v, "edge" if q[2] in ("park", "half", "angled", "square") else q[2], q[3]] for q in _turned(s.props["section"], same)]  # (nobody parks on a bridge)
    lo, hi, out = -edge, edge, []
    if s.props.get("walked"):
        pave = min(3.0, .17 * 2 * edge)
        drives = [q for q in x if q[2] != "edge"]
        lo, hi = min(-edge + max(pave, .9), drives[0][0]), max(edge - max(pave, .9), drives[-1][1])
        if min(lo + edge, edge - hi) < .7:
            return []
        out = [(round(-edge, 2), round(lo, 2), 0.0, "foot", (1, 1)), (round(hi, 2), round(edge, 2), 0.0, "foot", (1, 1))]
    x = [[max(q[0], lo), min(q[1], hi), *q[2:]] for q in x if q[1] > lo + .05 and q[0] < hi - .05]
    if not x or any(q[1] - q[0] < 2.5 for q in x if q[2] in ("cars", "bus", "turn")):
        return []
    for i, at, end in ((0, 0, lo), (-1, 1, hi)):  # what is left over by the parapet is shoulder
        if abs(x[i][at] - end) > .05:
            if x[i][2] == "edge":
                x[i][at] = end
            else:
                x.insert(0 if i == 0 else len(x), [end, x[i][0], "edge", 0] if i == 0 else [x[i][1], end, "edge", 0])
    return sorted(out + [(round(q[0], 2), round(q[1], 2), 0.0, q[2], (1, 0) if q[3] > 0 else (0, 1) if q[3] < 0 else (1, 1)) for q in x])


def _drawn(b, edge, lines, keep) -> list[tuple]:
    """By the map alone: every line as broad as it is said to be, up to half way to the next. A street has its pavements on a bridge
    too, whether or not the map draws them."""
    out = []
    a, z = b.road or (-edge, edge)
    for side in (-1, 1):
        last = lines[0 if side < 0 else -1] if lines else None
        if not last or last[1] != "cars" or last[4] in ("motorway", "trunk", "track", "service") or edge < 2.6:
            continue
        pave = min(max(.9, min(3.0, .17 * 2 * edge)), edge - side * last[0] - (1.4 if len(lines) > 1 or last[2] else 2.6))
        if pave < .7:
            continue
        if side < 0:
            a = max(a, -edge + pave)
        else:
            z = min(z, edge - pave)
        out.append((*((round(-edge, 2), round(-edge + pave, 2)) if side < 0 else (round(edge - pave, 2), round(edge, 2))), 0.0, "foot", (1, 1)))
    for i, (v, use, way, wide, _) in enumerate(lines):
        lo = max(v - wide / 2, (lines[i - 1][0] + v) / 2 if i else -edge, a if use == "cars" else -edge)
        hi = min(v + wide / 2, (lines[i + 1][0] + v) / 2 if i < len(lines) - 1 else edge, z if use == "cars" else edge)
        if hi - lo < (2.4 if use == "cars" else .8):
            continue
        n = max(1, int((hi - lo) / 3.15 + .1)) if use == "cars" else 1
        if use == "cars":
            n = min(n, 4) if way else max(2, n - n % 2) if hi - lo > 5 else 1
        lanes = (1, 1) if use != "cars" else (n, 0) if way > 0 else (0, n) if way < 0 else (n - n // 2, n // 2) if n > 1 else (1, 1)
        out.append((round(lo, 2), round(hi, 2), 0.0, use, lanes))
    return sorted(out)


def _bridge_under(w, geom, name=None):
    """The bridge a street runs along, and how far to the right of its middle, with 1 where both run the same way and -1 where not."""
    m, best = geom.interpolate(.5, normalized=True), None
    p, q = (np.array(geom.interpolate(t, normalized=True).coords[0]) for t in (.45, .55))
    d = (q - p) / (np.hypot(*(q - p)) or 1)
    for b in w.data.get("bridges") or []:
        if b.outline is None or not b.outline.buffer(.8).contains(m):
            continue
        s = shapely.line_locate_point(shapely.LineString(b.c), m)
        o, along = b.at(s), b.at(min(s + 1, b.length)) - b.at(max(s - 1, 0))
        cos = float(along @ d / (np.hypot(*along) or 1))
        if abs(cos) < .85:
            continue  # it crosses over or under this one
        right = b.at(s, 1.0) - o
        v = float((np.array([m.x, m.y]) - o) @ right)
        score = abs(v) / max(1.0, float(b.wide(s))) - (2 if name and b.name and (name in b.name or b.name in name) else 0)
        if best is None or score < best[0]:
            best = (score, b, v, 1 if cos > 0 else -1)
    return best and best[1:]


def on_bridge(w, s) -> list[list] | None:
    """The section of a street that runs over a bridge, as `section` gives one on the ground: the strips of cars nearest to its line."""
    if s.props.get("class") not in surface.CARRIAGE or (found := _bridge_under(w, s.geom, s.name)) is None:
        return None
    b, v, same = found
    keep, way = -1 if traffic(w).left else 1, surface.one_way(s)
    if across := strips_of(b, w):
        lines = [q[0] for q in b.lines if q[2] in surface.CARRIAGE and q[4] > .3 * b.length] or [v]
        me = min(lines, key=lambda q: abs(q - v))
        mine = [q for q in across if q[3] in ("cars", "bus", "tram", "turn") and min(lines, key=lambda l: abs(l - (q[0] + q[1]) / 2)) == me]
        if mine and any(q[3] == "cars" for q in mine):
            out = []
            for a, z, _, use, (fwd, back) in mine:
                n = max(1, fwd + back) if use != "turn" and z - a > 4.6 or fwd * back == 0 else 1
                for i in range(n):  # those who go back are on the left of those who go on, where one keeps right
                    d = 0 if n < fwd + back else 1 if (i >= back if keep > 0 else i < fwd) else -1
                    out.append([a + (z - a) * i / n - v, a + (z - a) * (i + 1) / n - v, use, d])
            return _turned(out, same)
    # a deck no table knows: what room there is, to its edge and half way to whatever runs beside
    wide = 5.2 if s.props.get("subclass") == "link" else surface.width_of(s)
    room = [wide / 2, wide / 2]
    mid = np.array(s.geom.interpolate(.5, normalized=True).coords[0])
    p, q = (np.array(s.geom.interpolate(t, normalized=True).coords[0]) for t in (.48, .52))
    d = (q - p) / (np.hypot(*(q - p)) or 1)
    right = np.array([-d[1], d[0]])
    for i, side in enumerate((-1, 1)):
        ray = shapely.LineString([mid, mid + right * side * 40])
        hit = ray.intersection(b.outline)
        room[i] = min(room[i], max(1.6, max((g.length for g in getattr(hit, "geoms", [hit]) if g.distance(shapely.Point(mid)) < .1), default=9) - .5))
        for o in w.data["near"].get("segment", []):
            if o is s or o.props.get("class") not in surface.CARRIAGE or o.geom.geom_type != "LineString" or not surface.raised(o) or not (x := ray.intersection(o.geom)).length == 0 or x.is_empty:
                continue
            gap = x.distance(shapely.Point(mid))
            if gap > 3:
                room[i] = min(room[i], gap / 2)
    a, z = -room[0], room[1]
    rim = .4 if z - a > 4.5 else .1
    inner = z - a - 2 * rim
    n = max(1, min(4, int(inner / 3.15 + .1)))
    if not way:
        n = max(2, n - n % 2) if inner >= 5 else 1
    lanes = [way or (0 if n == 1 else keep * (1 if i >= n / 2 else -1)) for i in range(n)]
    return _round([[a, a + rim, "edge", 0]] + [[a + rim + inner * i / n, a + rim + inner * (i + 1) / n, "cars", d] for i, d in enumerate(lanes)] + [[z - rim, z, "edge", 0]])


def _round(x) -> list[list]:
    return [[round(q[0], 2), round(q[1], 2), q[2], q[3]] for q in x]


def _turned(x, same: int) -> list[list]:
    """A section seen by a line that runs the other way."""
    return _round(sorted(x if same > 0 else [[-q[1], -q[0], q[2], -q[3]] for q in x]))
