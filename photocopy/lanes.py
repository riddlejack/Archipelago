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

from . import road_tables, surface, traffic_tables

PARKS = {"primary": .35, "secondary": .6, "tertiary": .8, "residential": 1, "living_street": .8, "unclassified": .7}  # how often such a street is parked on, where the country parks at all
DEEP = {"park": 2.15, "angled": 4.7, "square": 4.9, "half": 1.15}
KIND = {"parallel": "park", "angled": "angled", "perpendicular": "square", "half_on_pavement": "half", "none": None}
LEAST, USUAL = 2.6, 3.15
BUSY = ("motorway", "trunk", "primary", "secondary")


def look(w) -> road_tables.Look:
    return road_tables.look(w.place.get("cc"), w.place.get("rc"))


def traffic(w) -> traffic_tables.Traffic:
    """The country's, and the city's own where the map knows its name under any of the levels it has."""
    p = w.place
    base = traffic_tables.traffic(p.get("cc"), p.get("rc"))
    for k in ("locality", "localadmin", "county", "macrohood", "neighborhood", "region"):
        for name in {p.get(k), (p.get(k) or "").removesuffix(" County").removeprefix("City of ")} - {None, ""}:
            t = traffic_tables.traffic(p.get("cc"), p.get("rc"), name)
            if t != base:
                return t
    return base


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
    need = one if way else one + .5 if c in ("residential", "living_street", "service", "unclassified", "unknown") else 2 * one

    def put(side, width, use, d=0):
        nonlocal room
        side.append((width, use, d))
        room -= width

    if not town:
        shoulder = 0 if wide < 5.4 else min(1.5, .2 + max(0, wide - 6.6) / 2) if c in BUSY else .22
        for side in (left, right):
            if shoulder:
                put(side, shoulder, "edge")
    elif c in PARKS and luck(1) < PARKS[c]:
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
    if town and c in ("primary", "secondary", "tertiary", "residential") and luck(4) < lane * (1.6 if c != "residential" else .4):
        for side, d in ((right, 1), (left, -1)):
            d *= keep
            if (not way or side is (right if keep * way > 0 else left)) and room - 1.6 >= max(need, 2 * one if not way else one):
                put(side, 1.6, "cycle", way or d)
    a, z = -wide / 2 + sum(q[0] for q in left), wide / 2 - sum(q[0] for q in right)
    n = max(1, int(room / USUAL + .12))
    lanes: list[tuple[str, int]]
    if way:
        lanes = [("cars", way)] * min(n, 5)
    elif room < 2 * LEAST - .25:
        lanes = [("cars", 0)]
    else:
        n = max(2, n)
        middle = n >= 3 and n % 2 == 1 and town and c in BUSY + ("tertiary",)
        half = min(n // 2, 4)
        lanes = [("cars", -keep)] * half + [("turn", 0)] * middle + [("cars", keep)] * half
    if town and c in ("primary", "secondary") and t.bus_lane and luck(5) < .3:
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
