"""The paint on the road, as each country lays it: what its book of road signs says of colours, dashes and widths (road_tables.py),
on the strips a street is divided into (lanes.py), and gone first where the tyres run."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import lanes, road_tables, surface
from .carriage import GROUND, RANK, Way

COLOURS = ("white", "yellow", "red", "blue", "green", "orange", "lightblue", "turquoise", "brown", "black", "darkred", "lightgreen")
# a strip of paint: x, z, x, z, how wide at either end, colour, how worn at either end, height at either end, where along it began
STRIP = 12
BIG = ("motorway", "trunk", "primary", "secondary", "tertiary")
DRIVEN = ("cars", "turn", "bus")
PARKED = ("park", "angled", "square", "half")
TRACK = .87  # how far a car's wheels run from the middle of its lane

# letters as they are drawn on a road, four wide and six tall, a point's y from the foot
GLYPHS = {
    "A": "0,0 0,4.5 1,6 3,6 4,4.5 4,0|0,2.6 4,2.6", "B": "0,0 0,6 3,6 4,5 4,4 3,3.1 0,3.1|3,3.1 4,2.2 4,1 3,0 0,0", "C": "4,4.6 3.2,6 .8,6 0,4.8 0,1.2 .8,0 3.2,0 4,1.4", "D": "0,0 0,6 2.6,6 4,4.6 4,1.4 2.6,0 0,0",
    "E": "4,6 0,6 0,0 4,0|0,3 3.2,3", "F": "4,6 0,6 0,0|0,3 3.2,3", "G": "4,4.6 3.2,6 .8,6 0,4.8 0,1.2 .8,0 3.2,0 4,1.2 4,2.8 2.2,2.8", "H": "0,0 0,6|4,0 4,6|0,3 4,3", "I": "2,0 2,6", "J": "4,6 4,1.2 3.2,0 .8,0 0,1.4",
    "K": "0,0 0,6|4,6 0,2.4|1.3,3.6 4,0", "L": "0,6 0,0 4,0", "M": "0,0 0,6 2,2.6 4,6 4,0", "N": "0,0 0,6 4,0 4,6", "O": ".8,0 0,1.2 0,4.8 .8,6 3.2,6 4,4.8 4,1.2 3.2,0 .8,0", "P": "0,0 0,6 3,6 4,5 4,3.6 3,2.6 0,2.6",
    "Q": ".8,0 0,1.2 0,4.8 .8,6 3.2,6 4,4.8 4,1.2 3.2,0 .8,0|2.4,1.6 4,-.2", "R": "0,0 0,6 3,6 4,5 4,3.8 3,2.9 0,2.9|2.2,2.9 4,0", "S": "4,4.8 3.2,6 .8,6 0,4.9 .4,3.7 3.6,2.4 4,1.2 3.2,0 .8,0 0,1.2", "T": "0,6 4,6|2,6 2,0",
    "U": "0,6 0,1.2 .8,0 3.2,0 4,1.2 4,6", "V": "0,6 2,0 4,6", "W": "0,6 1,0 2,3.6 3,0 4,6", "X": "0,0 4,6|0,6 4,0", "Y": "0,6 2,3 4,6|2,3 2,0", "Z": "0,6 4,6 0,0 4,0",
    "0": ".8,0 0,1.2 0,4.8 .8,6 3.2,6 4,4.8 4,1.2 3.2,0 .8,0", "1": ".8,4.8 2,6 2,0", "2": "0,4.7 .8,6 3.2,6 4,4.8 4,3.8 0,0 4,0", "3": "0,4.9 .8,6 3.2,6 4,4.9 4,4 3,3.1 1.4,3.1|3,3.1 4,2.2 4,1.1 3.2,0 .8,0 0,1.1", "4": "3,0 3,6 0,1.7 4,1.7",
    "5": "4,6 .3,6 0,3.2 3,3.6 4,2.6 4,1.1 3.2,0 .8,0 0,1", "6": "3.8,5 3.1,6 .8,6 0,4.8 0,1.2 .8,0 3.2,0 4,1.2 4,2.4 3.2,3.5 0,3", "7": "0,6 4,6 1.6,0", "8": "1,3.1 0,4 0,5 .8,6 3.2,6 4,5 4,4 3,3.1 1,3.1 0,2.2 0,1.1 .8,0 3.2,0 4,1.1 4,2.2 3,3.1",
    "9": ".2,1 .9,0 3.2,0 4,1.2 4,4.8 3.2,6 .8,6 0,4.8 0,3.7 .8,2.6 4,3",
    "止": "2,6 2,0|2,3.4 3.6,3.4|.8,3.6 .8,0|0,0 4,0", "ま": ".5,5 3.5,5|.7,3.7 3.3,3.7|2,6 2,1 1.3,.2 .5,.6 .8,1.5 2,1.6 3.6,.5", "れ": "1,6 1,0|.1,4.4 1.6,4.4 .1,1.6|.8,2.8 2,4.4 2.9,4.2 2.7,1.2 3.2,.4 4,1", "停": "1,6 0,3.8|.7,4.6 .7,0|2.6,6 2.6,5.3|1.4,5.2 4,5.2|1.9,4.5 3.6,4.5 3.6,3.6 1.9,3.6 1.9,4.5|1.4,2.4 1.4,3 4,3 4,2.4|1.8,2 3.7,2|2.8,2 2.8,.1 2.2,.3",
    "慢": ".7,6 .7,0|.1,4.8 .1,3.6|1.2,4.9 1.3,4|1.8,6 3.7,6 3.7,4.4 1.8,4.4 1.8,6|1.8,5.2 3.7,5.2|1.6,3.8 3.9,3.8 3.9,2.6 1.6,2.6 1.6,3.8|2.4,3.8 2.4,2.6|3.1,3.8 3.1,2.6|1.7,2 3.6,2 1.6,0|2,1.3 3.9,0",
}

EASE = 5.0  # metres before and after a corner of the map's line over which paint goes round it


class Paint:
    def __init__(self):
        self.rows: list[tuple] = []
        self.studs: list[tuple] = []  # x, z, which way the road runs, colour

    def put(self, q: Way, s0, t0, s1, t1, w0, colour, wear0=.3, wear1=None, w1=None, along=0.0, eased=False) -> None:
        """One straight strip between two places of a street."""
        spot = _eased if eased else _spot
        (x0, z0), (x1, z1) = spot(q, s0, t0), spot(q, s1, t1)
        y0, y1 = (float(q.up(s0)), float(q.up(s1))) if q.bridge is not None else (GROUND, GROUND)
        self.rows.append((x0, z0, x1, z1, w0, w0 if w1 is None else w1, COLOURS.index(colour), wear0, wear0 if wear1 is None else wear1, y0, y1, along))

    def along(self, q: Way, spans, t, width, colour, dash=None, wear=.3) -> None:
        """A line beside the middle of the street, whole or in dashes, over these stretches of it."""
        if not width:
            return
        # the dashes of a whole street keep step
        on, off = dash or (0, 0)
        for a, b in spans:
            if b - a < .4:
                continue
            marks = [(a, b)] if not on else [(max(a, k), min(b, k + on)) for k in np.arange(math.floor(a / (on + off)) * (on + off) + off / 2, b, on + off)]
            for c, d in marks:
                if d - c < min(.4, on or 1):
                    continue
                n = max(1, math.ceil((d - c) / (3.0 if q.bridge is None and len(q.c) < 3 else 2.4)))
                s = np.linspace(c, d, n + 1)
                if q.bridge is None and len(bends := q.bends[(q.bends > c - EASE) & (q.bends < d + EASE)]):
                    s = np.unique(np.round(np.concatenate([[c, d], s[1:-1], *(np.clip(b + np.linspace(-EASE, EASE, 9), c, d) for b in bends)]), 2))
                    s = s[np.r_[True, np.diff(s) > .2]]
                for e, f in zip(s, s[1:]):
                    self.put(q, e, t, f, t, width, colour, wear, along=e - c, eased=True)

    def across(self, q: Way, s, t0, t1, width, colour, dash=None, base=.3) -> None:
        """A line over the road, more worn in the tracks of the wheels."""
        t0, t1 = min(t0, t1), max(t0, t1)
        on, off = dash or (t1 - t0, 0)
        for a in np.arange(t0, t1 - .1, on + off):
            b = min(a + on, t1)
            v = np.linspace(a, b, max(1, round((b - a) / .4)) + 1)
            for c, d in zip(v, v[1:]):
                self.put(q, s, c, s, d, width, colour, worn(q, c, base), worn(q, d, base), along=c - a)


def _spot(q: Way, s, t):
    o, r = q.at(s, 0.0), q.at(s, 1.0)
    return o + (r - o) * t


def _eased(q: Way, s, t):
    """The same, where the map's line turns at a point and the paint goes round in a curve."""
    if q.bridge is not None or not len(q.bends) or (near := np.abs(q.bends - s).min()) >= EASE:
        return _spot(q, s, t)
    d = min(EASE - near, s, q.length - s) * .5
    return .5 * _spot(q, s, t) + .25 * _spot(q, s - d, t) + .25 * _spot(q, s + d, t) if d > .05 else _spot(q, s, t)


def worn(q: Way, t: float, base=.3) -> float:
    """How far the tyres have rubbed off what is painted there, 0 to 1."""
    m = 0.0
    for a, z, use, _ in q.x:
        if use in DRIVEN and a - .3 <= t <= z + .3:
            v = abs(t - (a + z) / 2)
            m = max(m, math.exp(-((v - TRACK) / .3) ** 2))
    busy = {"motorway": 1, "trunk": 1, "primary": 1, "secondary": .9, "tertiary": .8}.get(q.cls, .55)
    return min(1.0, base + .62 * m * busy)


def _free(q: Way, shut, s0=0.0, s1=None):
    """The stretches of a street that are not shut."""
    out, at, end = [], s0, q.length if s1 is None else s1
    for a, b in sorted(shut):
        if a > at + .3:
            out.append((at, min(a, end)))
        at = max(at, b)
        if at >= end:
            break
    if at < end - .3:
        out.append((at, end))
    return out


def lay(w, plan, streets: list[Way], decks: list[Way]) -> np.ndarray:
    look, t = lanes.look(w), lanes.traffic(w)
    keep = -1 if t.left else 1
    P = Paint()
    eyes = road_tables.CATS_EYES.get(w.place.get("rc") or "") or road_tables.CATS_EYES.get(w.place.get("cc") or "")
    luck = lambda q, n: (q.seed * (5.13 + 2.91 * n) + .271 * n) % 1
    home = {id(s): (q, at) for q in streets for s, at in q.parts}
    lights = np.array([f.geom.coords[0][:2] for f in w.data["near"].get("infrastructure", []) if f.props.get("class") == "traffic_signals" and f.geom.geom_type == "Point"]).reshape(-1, 2)
    shut: dict[int, list] = {id(q): [] for q in [*streets, *decks]}

    # ---- where streets meet: whose lines stop, who has to wait, where people cross
    arms = []  # (way, s of the junction, which way along the street leads away from it, how far its mouth is, junction, signals)
    for k, segs in plan.knots.items():
        here = {}
        for s in segs:
            if id(s) in home:
                q, at = home[id(s)]
                for end, away in ((0, 1), (1, -1)):
                    c = s.geom.coords[-end]
                    if math.dist(c[:2], k) < 2.2:
                        here[(id(q), round(at + end * s.geom.length, 1), away)] = (q, at + end * s.geom.length, away)
        if len(here) < 3:
            continue
        signal = len(lights) > 0 and np.hypot(*(lights - k).T).min() < 24
        top = min(RANK.get(q.cls, 9) for q, *_ in here.values())
        for q, s, away in here.values():
            d = _way(q, s, away)
            # the mouth is as far back as the other streets are wide, those that run across it
            others = [(o, abs(d @ _way(o, u, v))) for o, u, v in here.values() if o is not q or v != away]
            mouth = max([o.half / max(math.sqrt(1 - min(c, .9) ** 2), .5) for o, c in others if c < .8 and o is not q], default=q.half)
            length = _leg(q, s, away, plan)
            if mouth + 1 > length:
                shut[id(q)].append((min(s, s + away * length), max(s, s + away * length)))
                continue
            shut[id(q)].append((min(s, s + away * (mouth + .4)), max(s, s + away * (mouth + .4))))
            arms.append((q, s, away, mouth, length, k, signal, RANK.get(q.cls, 9) > top, len(here)))
    cross, plain = [], []  # (way, metres along, marked how), and where people cross with no paint at all
    kind, bar, gap, deep = look.crossing
    sealed = [s for s in plan.main if id(s) in home]
    if sealed:
        tree = shapely.STRtree([s.geom for s in sealed])
        for f in plan.crossings:
            tag = dict(f.props.get("source_tags") or [])
            i = tree.query_nearest(f.geom, max_distance=6, all_matches=False)
            if len(i) and tag.get("crossing") == "unmarked" or len(i) and tag.get("crossing:markings") == "no":
                q, at = home[id(sealed[int(i[0])])]
                plain.append((q, at + sealed[int(i[0])].geom.project(f.geom)))
            elif len(i) and tag.get("crossing") != "no":
                s = sealed[int(i[0])]
                q, at = home[id(s)]
                at += s.geom.project(f.geom)
                m = tag.get("crossing:markings")
                if not any(o is q and abs(at - v) < 5 for o, v, *_ in cross):
                    cross.append((q, at, "lines" if m in ("lines", "dashes", "dots", "surface") else "zebra" if m in ("zebra", "ladder", "zebra:double", "zebra:paired") else kind, tag.get("crossing") == "traffic_signals"))
    mouths = {}
    for a in arms:
        q, s, away, mouth, length, k, signal, minor, _ = a
        found = next((c for c in cross if c[0] is q and 0 < (c[1] - s) * away < mouth + 9), None)
        busy = q.cls in BIG or q.cls == "residential"
        if found is None and q.town and busy and length > mouth + 14 and (signal or luck(q, 3 + round(s) % 7) < look.crossing_share) and RANK.get(q.cls, 9) < 8:
            found = (q, s + away * (mouth + .9 + deep / 2), kind, signal)
            cross.append(found)
        elif found is None and q.town and length > mouth + 6:  # a corner lets the kerb down whether it is painted or not
            plain.append((q, s + away * (mouth + .9 + deep / 2)))
        mouths[id(q), round(s, 1), away] = found
        if found:  # no line goes on past the crossing into the junction
            shut[id(q)].append((min(s, found[1]), max(s, found[1])))
    w.data["crossed"] = [*(c[:2] for c in cross), *plain]  # where the kerb is let down (paving.ramps)
    ground = _tarred(w, plan)
    painted = []
    for q, at, how, _ in cross:  # (those the map has come first)
        shut[id(q)].append((at - deep / 2 - .5, at + deep / 2 + .5))
        here = shapely.Polygon(np.stack([q.at(at + e * deep / 2, t)[:2] for e, t in ((-1, q.x[0][0]), (1, q.x[0][0]), (1, q.x[-1][1]), (-1, q.x[-1][1]))])).buffer(0)
        if any(here.intersection(o).area > .06 * here.area for o in painted):  # where streets meet askew the stripes of one lay across another's
            continue
        painted.append(here)
        _crossing(P, q, at, how, bar if how != "lines" or kind == "lines" else .3, gap, deep, luck(q, 5), ground)

    # ---- who waits where
    all_way = t.priority == "all_way_stop"
    for q, s, away, mouth, length, k, signal, minor, n in arms:
        found = mouths[id(q), round(s, 1), away]
        toward = -away  # those who come to the junction drive this way along the line
        if q.one and q.one != toward:
            continue
        lo, hi = _side(q, toward, keep)
        if hi - lo < 1.6:
            continue
        back = abs(found[1] - s) + deep / 2 + (1.2 if keep > 0 else 1.0) if found else mouth + .6
        if back > length - 3:
            continue
        at = s + away * back
        q.stops.append((at, toward))
        equal = not minor and not signal
        waits = signal or minor or equal and all_way and luck(q, 8) < .75
        if not waits or q.cls in ("service",) and not signal:
            continue
        shut[id(q)].append((min(s, at + away * .3), max(s, at + away * .3)))
        stop = signal or all_way or cc_stops(w) and minor
        if stop or look.give_way == "none":
            if signal or q.cls in BIG or luck(q, 9) < .6:
                P.across(q, at, lo, hi, look.stop_line_width, "white", base=.22 + .2 * q.age)
        elif look.give_way == "teeth":
            for c in np.arange(lo + .15, hi - .5, .75):  # points toward whoever has to wait
                P.put(q, at - away * .1, c + .27, at + away * .6, c + .27, .55, "white", .25 + .2 * q.age, w1=.02)
        else:
            for e in (0, .5) if look.give_way == "dashes_double" else (0,):
                P.across(q, at + away * e, lo, hi, .2 if e or look.give_way == "dashes_double" else .4, "white", (.6, .3), .22 + .2 * q.age)
        mine = [r for r in q.x if r[2] in DRIVEN and (r[3] == toward or r[3] == 0 and r[2] != "turn")]
        space = length - back
        if signal and len(mine) >= 2 and space > 22 and luck(q, 10) < look.arrows_share:
            mine.sort(key=lambda r: (r[0] + r[1]) * toward)  # from the driver's left to the right
            for i, r in enumerate(mine):
                turn = -1 if i == 0 and (keep > 0 or len(mine) > 1) and n > 3 else 1 if i == len(mine) - 1 else 0
                for more in (6, 24) if space > 40 else (6,):
                    _arrow(P, q, at + away * more, (r[0] + r[1]) / 2, toward, turn, through=turn == 0 or len(mine) == 2 or keep * turn > 0, wear=.3 + .25 * q.age)
        elif stop and not signal and space > 12 and mine:
            words = [v for v in look.words if v in ("STOP", "ALTO", "PARE", "停", "止まれ", "SLOW")] or ["STOP"]
            if words[0] != "SLOW" and luck(q, 11) < (.55 if w.place.get("cc") == "US" else .45 if w.place.get("cc") in ("JP", "MX", "BR") else .15):
                r = mine[-1 if keep * toward > 0 else 0]
                word = "止まれ" if w.place.get("cc") == "JP" else words[0]
                _word(P, q, word, at + away * (6.8 if word == "止まれ" else 3.9), (r[0] + r[1]) / 2, toward, .3 + .3 * q.age, min(2.0, (r[1] - r[0]) * .62))

    # ---- lines along the road
    for q, a, b in _over(streets):
        shut[id(q)].append((a, b))
    for q in streets:  # nor is there any line on the few metres from one mouth to the next, where three streets meet
        shut[id(q)] += [(a, b) for a, b in _free(q, shut[id(q)]) if b - a < 12 and a > .5 and b < q.length - .5]
    for q in [*streets, *decks]:
        if q.cls in ("service", "unknown", "living_street") or q.cls in ("residential", "unclassified") and not q.town and 2 * q.half < look.middle_from:
            if not any(r[2] in PARKED for r in q.x):
                continue
        free = _free(q, shut[id(q)])
        x, old = q.x, .16 + .34 * q.age
        a, z = x[0][0], x[-1][1]
        roadway = sum(r[1] - r[0] for r in x if r[2] in DRIVEN)
        big = q.cls in BIG
        striped = big or q.bridge is not None or (luck(q, 12) < (.12 if q.town else .5) and roadway > look.middle_from)
        for (a0, z0, u0, d0), (a1, z1, u1, d1) in zip(x, x[1:]):
            v = z0
            pair = {u0, u1}
            if q.bridge is not None and big and a1 - z0 > .6:  # girders stand between
                continue
            if u0 in DRIVEN and u1 in DRIVEN:
                if "turn" in pair:  # one may turn off from here, not drive on: broken inside
                    side = 1 if u1 == "turn" else -1
                    P.along(q, free, v - side * .1, .1, look.middle_colour, None, old)
                    P.along(q, free, v + side * .1, .1, look.middle_colour, look.lane[:2], old)
                elif d0 == d1:
                    if "bus" in pair and u0 != u1:
                        P.along(q, free, v, .2 if t.bus_lane else .15, "white", None if luck(q, 13) < .6 else (3, 1), old)
                    elif q.bridge is not None and w.place.get("cc") == "US" and q.length > 250 and z0 - a0 < 3.5:
                        P.along(q, free, v, .13, "white", None, old)  # on a long narrow bridge one stays in lane; beside the line are the marks of an older one
                        P.along(q, [(a, min(a + 12, b)) for a, b in free for a in np.arange(a, b, 12) if luck(q, a // 12 + 40) < .45], v + .24, .13, "white", (.07, .11), .35)
                    elif striped or q.one:
                        P.along(q, free, v, look.lane[2], "white", look.lane[:2], old)
                elif striped and roadway >= look.middle_from:
                    _middle(P, q, free, v, look, old, d1 or 1)
                    if eyes and not q.town and q.bridge is None and big:
                        _eyes(P, q, free, v, look)
            elif pair & set(PARKED) and pair & set(DRIVEN):
                if q.town and look.parking_marks != "none" and not (q.cls == "residential" and q.parts and q.parts[0][0].props.get("lawn")) and luck(q, 14) < {"line": .4, "box": .5, "T": .2}.get(look.parking_marks, .8) * (1 if big else .6):
                    P.along(q, free, v, .1, "white", None if look.parking_marks != "box" else (1, 1), old)
            elif "cycle" in pair and pair & set(DRIVEN):
                P.along(q, free, v, .15, "white", None if luck(q, 15) < .7 else (1, 1), old)
            elif "cycle" in pair and pair & set(PARKED):
                P.along(q, free, v, .1, "white", None, old)
            elif "edge" in pair and pair & set(DRIVEN):
                colour, k_, on, off, width, share = look.edge_open if not q.town or q.bridge is not None else look.edge_town
                if (big or q.bridge is not None) and (q.bridge is not None or luck(q, 16) < share + .5 * (share >= .3 and q.cls in ("motorway", "trunk"))):
                    inner = q.one and (v < 0) == (q.one * keep > 0)  # beside the median
                    P.along(q, free, v, width or .1, look.median_edge if inner else colour, (on, off) if k_ == "dash" else None, old * .7)
        if q.bridge is not None and big:  # beside a girder there is a line too
            for i, (a, b, use, _) in enumerate(x):
                for t_, o in ((a + .16, x[i - 1] if i else None), (b - .16, x[i + 1] if i + 1 < len(x) else None)):
                    if use in DRIVEN and (o is None or max(a - o[1], o[0] - b) > .6):
                        inner = q.one and i == 0
                        P.along(q, free, t_, .12, look.median_edge if inner else look.edge_open[0] or "white", None, old)
        # by the kerb of a town: a line now and then, and where one may not stop
        if q.town and q.bridge is None and big and x[0][2] in DRIVEN and x[-1][2] in DRIVEN and luck(q, 16) < look.edge_town[5]:
            for v in (a + .45, z - .45):
                P.along(q, free, v, look.edge_town[4], look.edge_town[0], look.edge_town[2:4] if look.edge_town[1] == "dash" else None, old)
        colour, k_, where, share = look.no_parking
        if where == "road" and q.town and q.bridge is None and luck(q, 17) < share * (1.3 if big else .8):
            for r, v, side in ((x[0], a, 1), (x[-1], z, -1)):
                if r[2] in PARKED:
                    continue
                for o in (.25, .43) if k_ == "double" else (.25,):
                    P.along(q, free, v + side * o, .075, colour, (1, 1) if k_ == "dash" else None, old * .8)
        elif where == "road" and share and q.town and q.bridge is None and k_ == "double":  # and round every corner
            for c in _mouths(q, free):
                for r, v, side in ((x[0], a, 1), (x[-1], z, -1)):
                    for o in (.25, .43):
                        P.along(q, [c], v + side * o, .075, colour, None, old * .8)
        # lanes with a colour of their own, and what is written on them
        for r in x:
            mid = (r[0] + r[1]) / 2
            if r[2] == "cycle":
                if t.cycle_colour and t.cycle_where == "whole":
                    P.along(q, _free(q, []), mid, r[1] - r[0] - .1, t.cycle_colour, None, .12 + .2 * q.age)
                for c, d in free:
                    for s in np.arange(c + 6, d - 3, 70):
                        for way in (r[3] or 1,):
                            _bicycle(P, q, s, mid, way, old)
            elif r[2] == "bus":
                if t.bus_lane:
                    P.along(q, free, mid, r[1] - r[0] - .25, t.bus_lane, None, .3 + .25 * q.age)
                word = next((v for v in look.words if "BUS" in v), "BUS").split()
                for c, d in free:
                    for s in np.arange(c + 14, d - 12, 80):
                        for i, part in enumerate(word):  # one reads the nearest first
                            _word(P, q, part, s + (r[3] or 1) * 4.2 * i, mid, r[3] or 1, old, 1.9)
            elif r[2] in ("angled", "square") and look.parking_marks != "none":
                _bays(P, q, free, r, old, keep)
    w.data["studs"] = eyes, [s for s in P.studs if shapely.contains_xy(plan.box, s[0], s[1])]
    out = np.array(P.rows, np.float32).reshape(-1, STRIP)
    if len(out):
        out = out[shapely.contains_xy(plan.box, out[:, 0], out[:, 1]) & shapely.contains_xy(plan.box, out[:, 2], out[:, 3])]
    return out


def cc_stops(w) -> bool:
    """Does a side street here come to a line to stop at, rather than one to give way at?"""
    return w.place.get("cc") in ("US", "CA", "JP", "KR", "MX", "BR", "AR", "CL", "ZA", "TH")


def _way(q: Way, s, away) -> np.ndarray:
    e = q.at(min(max(s + away * 3, 0), q.length)) - q.at(min(max(s, 0), q.length))
    return e / max(np.hypot(*e), 1e-6)


def _over(streets: list[Way]):
    """Where another street runs across one, whatever points the map has them meet at: (way, from, to). Two that run side by side do not count."""
    some = [q for q in streets if q.cls not in ("service", "unknown", "living_street") and q.length > 3]
    if len(some) < 2:
        return
    lines = [shapely.LineString(q.c) for q in some]
    band = [g.buffer(q.half, cap_style="flat") for g, q in zip(lines, some)]
    for i, j in np.stack(shapely.STRtree(band).query(band, predicate="intersects"), 1):
        if i == j:
            continue
        both = band[i].intersection(band[j])
        for g in getattr(both, "geoms", [both]):
            if g.geom_type != "Polygon" or g.area < 6:
                continue
            c = g.representative_point()
            if abs(np.dot(*(_way(some[k], min(lines[k].project(c), some[k].length - 3.1), 1) for k in (i, j)))) > .94:
                continue
            p = shapely.get_coordinates(g)
            s = shapely.line_locate_point(lines[i], shapely.points(p))
            t = ((p - some[i].at(s)) * (some[i].at(s, 1.0) - some[i].at(s))).sum(1)
            if t.min() > -.85 * some[i].half or t.max() < .85 * some[i].half:  # it only ends here
                continue
            yield some[i], float(s.min()), float(s.max())


def _leg(q: Way, s, away, plan) -> float:
    """How far it is from one junction to the next along a street."""
    best = q.length - s if away > 0 else s
    for g, at in q.parts:
        for end in (0, 1):
            c = g.geom.coords[-end]
            if any((round(c[0]) + i, round(c[1]) + j) in plan.knots for i in (0, -1, 1) for j in (0, -1, 1)) and (d := (at + end * g.geom.length - s) * away) > 1:
                best = min(best, d)
    return best


def _mouths(q, free):
    out = []
    for a, b in free:
        if b - a > 14:
            out += [(a, a + 6)] * (a > 1) + [(b - 6, b)] * (b < q.length - 1)
    return out


def _side(q: Way, d: int, keep: int) -> tuple[float, float]:
    """What of the street's width is driven by those who go that way."""
    r = [r for r in q.x if r[2] in ("cars", "bus", "cycle") and r[3] == d]
    if r:
        return min(v[0] for v in r) + .1, max(v[1] for v in r) - .1
    r = [r for r in q.x if r[2] in DRIVEN]
    lo, hi = (min(v[0] for v in r), max(v[1] for v in r)) if r else (-q.half, q.half)
    if q.one:
        return lo, hi
    mid = (lo + hi) / 2
    return (mid + .1, hi - .1) if d * keep > 0 else (lo + .1, mid - .1)


SIGHT, ZONE = 190, 5  # how far one must see to pass, in metres, and the fewest pieces of road that are worth letting anybody pass on


def _unseen(q: Way, e) -> list[tuple[bool, bool]]:
    """For each piece of an open road between the places `e`: may those who drive along it not pass there, and those who come the other way?
    They may where they see far enough ahead."""
    turn = np.array([q.bend(max(c - 12, 0), min(d + 12, q.length)) for c, d in zip(e, e[1:])])
    ahead = max(1, round(SIGHT / max(e[1] - e[0], 1)))
    out = []
    for t in (turn, turn[::-1]):
        sees = np.array([t[i:i + ahead].sum() < .5 and t[i] < .3 for i in range(len(t))])
        # too short a stretch to pass on is none
        edge = np.flatnonzero(np.diff(np.concatenate([[0], sees.astype(int), [0]])))
        for a, b in zip(edge[::2], edge[1::2]):
            if b - a < min(ZONE, len(t)):
                sees[a:b] = False
        out.append(~sees)
    return [(bool(a), bool(b)) for a, b in zip(out[0], out[1][::-1])]


def _middle(P: Paint, q: Way, free, v, look, old, right=1) -> None:
    """`right`: which way they drive who have this line on their left; 1 is along the way."""
    kind, on, off, width = look.middle_town if q.town else look.middle_open
    ban = look.middle_ban
    if kind == "none":
        return
    for a, b in free:
        # near a junction, and where the road bends too much to see, nobody may cross it
        cut = [(a, b, kind, look.middle_colour)]
        if kind == "dash" and big_enough(q):
            near = 12 if q.town else 30
            cut = []
            stops = {round(s) for s, _ in q.stops}
            lo, hi = a + near * any(abs(a - s) < 3 for s in stops), b - near * any(abs(b - s) < 3 for s in stops)
            if lo >= hi:
                cut = [(a, b, ban[1], ban[0])]
            else:
                if lo > a:
                    cut.append((a, lo, ban[1], ban[0]))
                step = 24
                n = max(1, round((hi - lo) / step))
                e = np.linspace(lo, hi, n + 1)
                ways = [(False, False)] * n if q.town else _unseen(q, e)
                for c, d, shut in zip(e, e[1:], ways):
                    now = (kind, look.middle_colour) if not any(shut) else (ban[1], ban[0]) if all(shut) or ban[1] != "double" else ("solid_dash" if shut[0] == (right > 0) else "dash_solid", ban[0])
                    if cut and cut[-1][2:] == now:
                        cut[-1] = (cut[-1][0], d, *now)
                    else:
                        cut.append((c, d, *now))
                if hi < b:
                    cut.append((hi, b, ban[1], ban[0]))
        for c, d, k, colour in cut:
            w_ = width or .1
            dash = (on or 3, off or 6)
            if k in ("double", "double_dash", "solid_dash", "dash_solid"):
                for i, o in enumerate((-.1 - w_ / 2 + .05, .1 + w_ / 2 - .05)):
                    P.along(q, [(c, d)], v + o, w_, colour, dash if k == "double_dash" or k == "solid_dash" and i == 0 or k == "dash_solid" and i else None, old)
            else:
                # where two lines forbid it farther on, the dashes run on in the track of the left one: one gun goes on, the other is shut off
                P.along(q, [(c, d)], v - (.05 + w_ / 2 if ban[1] == "double" and kind == "dash" else 0), w_, colour, dash if k == "dash" else None, old)


def _eyes(P: Paint, q: Way, free, v, look) -> None:
    """Studs in every second gap of the middle line, or as far apart where it is whole."""
    _, on, off, _ = look.middle_open
    step = 2 * ((on + off) or 9)
    for a, b in free:
        for s in np.arange(math.ceil(a / step) * step, b, step):
            (x, z), (x1, z1) = _spot(q, s, v), _spot(q, min(s + .5, q.length), v)
            if (x1 - x) ** 2 + (z1 - z) ** 2 > .01:
                P.studs.append((round(float(x), 2), round(float(z), 2), round(math.atan2(x1 - x, z1 - z), 3), int(look.middle_colour == "yellow")))


def big_enough(q: Way) -> bool:
    return q.length > 30


def _tarred(w, plan):
    """All that is road between the kerbs, the round corners with it."""
    parts = [g for g in (getattr(plan, "asphalt", None), w.data.get("corners")) if g is not None and not g.is_empty]
    if not parts:
        return None
    out = shapely.union_all([parts[0], *(g.buffer(.03) for g in parts[1:])])
    shapely.prepare(out)
    return out


def _reach(q: Way, s, t, ground, most=5.0) -> float:
    """How far across the street, on the side of `t`, one walks at `s` before the kerb: by a corner it stands farther out than along the street. None if there is none."""
    side = math.copysign(1, t)
    a, b = _spot(q, s, t - side * .6), _spot(q, s, t + side * most)
    line = shapely.LineString([a, b])
    if not shapely.intersects(ground, shapely.Point(a)):
        return None
    on = min((g for g in getattr(line.intersection(ground), "geoms", [line.intersection(ground)]) if g.geom_type == "LineString"), key=lambda g: g.distance(shapely.Point(a)), default=None)
    return None if on is None or on.length > most + .55 else t + side * (on.length - .6)


def _crossing(P: Paint, q: Way, at, how, bar, gap, deep, u, ground=None) -> None:
    lo, hi = q.x[0][0] + .35, q.x[-1][1] - .35
    ends = lambda s: [t if ground is None or (r := _reach(q, s, t, ground)) is None or abs(r) - .35 < abs(t) else r - math.copysign(.35, t) for t in (lo, hi)]
    base = .16 + .5 * q.age * (.35 + u)
    second = "yellow" if how == "zebra_yellow" else "white"
    if how == "lines":
        for e in (-1, 1):
            P.across(q, at + e * deep / 2, *ends(at + e * deep / 2), bar, "white", base=base)
        return
    sides = np.array([ends(at + e * deep / 2) for e in (-1, 1)])
    lo, hi = sides[:, 0].max(), sides[:, 1].min()
    n = max(2, round((hi - lo + gap) / (bar + gap)))
    step = (hi - lo + gap) / n
    for i in range(n):
        c = lo + bar / 2 + i * step
        P.put(q, at - deep / 2, c, at + deep / 2, c, bar, second, worn(q, c, base))


def _arrow(P: Paint, q: Way, s, t, d, turn, through, wear) -> None:
    """An arrow on a lane, for whoever drives the way d. `turn` -1 to the left, 1 to the right."""
    L = 4.0
    f = lambda a, b: (s + d * a, t + d * b)  # metres on from its foot and to the driver's right
    def bit(a, b, c, e, w0, w1=None):
        P.put(q, *f(a, b), *f(c, e), w0, "white", worn(q, f(a, b)[1], wear * .8), worn(q, f(c, e)[1], wear * .8), w1)
    if through:
        bit(0, 0, L * .62, 0, .15)
        bit(L * .62, 0, L, 0, .62, .02)
    if turn:
        k = L * .38
        if not through:
            bit(0, 0, k, 0, .15)
        bit(k - .1, 0, k + .5, turn * .28, .17)
        bit(k + .46, turn * .24, k + .62, turn * .42, .3)
        bit(k + .62, turn * .4, k + .72, turn * .95, .95, .03)


def _word(P: Paint, q: Way, word, s, t, d, wear, wide) -> None:
    """A word across a lane, read by who drives the way d: its foot nearest to them, drawn long because they see it so flat."""
    word = word.upper()
    if not all(c in GLYPHS for c in word.replace(" ", "")):
        return
    word = word.replace(" ", "")
    tall = word == "止まれ"  # one below another, the first read the nearest
    n = 1 if tall else len(word)
    cell = min(wide / max(n, 2.2), .62) if not tall else 1.3
    high, stroke = 2.4 if not tall else 1.5, .11 if n > 1 else .15
    for i, ch in enumerate(word):
        x0 = (-n * cell / 2 + i * cell + cell * .15) if not tall else -cell / 2
        y0 = i * 1.9 if tall else 0
        for line in GLYPHS[ch].split("|"):
            p = [tuple(map(float, v.split(","))) for v in line.split()]
            for (a, b), (c, e) in zip(p, p[1:]):
                k = cell * (.7 if not tall else 1) / 4
                v, u = np.array([y0 + b / 6 * high, x0 + a * k]), np.array([y0 + e / 6 * high, x0 + c * k])
                l = math.dist(u, v)
                v, u = v - (u - v) / l * stroke * .3, u + (u - v) / l * stroke * .3  # so that strokes meet at their corners
                n_ = max(1, math.ceil(l / .5))  # in short pieces, which lie on the road as it bends
                for f in range(n_):
                    o, z = v + (u - v) * f / n_, v + (u - v) * (f + 1) / n_
                    P.put(q, s + d * o[0], t + d * o[1], s + d * z[0], t + d * z[1], stroke, "white", wear, along=l * f / n_)


def _bicycle(P: Paint, q: Way, s, t, d, wear) -> None:
    f = lambda a, b: (s + d * a, t + d * b)
    def bit(p, r, w=.055):
        P.put(q, *f(*p), *f(*r), w, "white", wear)
    for off in (-.32, .32):  # seen from the side, as it is painted: its wheels side by side across the lane
        ring = [(.32 + .32 * math.sin(k * math.pi / 5), off + .22 * math.cos(k * math.pi / 5)) for k in range(11)]
        for p, r in zip(ring, ring[1:]):
            bit(p, r)
    a, b, c, e, g = (.32, -.32), (.36, -.02), (.95, .2), (.98, -.14), (.32, .32)
    for p, r in ((a, b), (b, c), (c, e), (e, a), (e, b), (c, g), (c, (1.2, .16)), ((1.2, .16), (1.2, .3)), (e, (1.14, -.17)), ((1.14, -.28), (1.14, -.06))):
        bit(p, r)


def _bays(P: Paint, q: Way, free, r, old, keep) -> None:
    """Lines between cars that stand at a slant to the kerb or nose to it."""
    lean = .8 if r[2] == "angled" else math.pi / 2
    pitch = 2.55 / math.sin(lean)
    right = r[0] + r[1] > 0
    kerb, inner = (r[1] - .1, r[0]) if right else (r[0] + .1, r[1])
    way = q.one or (keep if right else -keep)
    for a, b in free:
        for s in np.arange(a + 1, b - 1, pitch):
            e = s - way * abs(kerb - inner) / math.tan(lean) if lean < 1.5 else s
            if a <= e <= b:
                P.put(q, s, kerb, e, inner, .1, "white", old * .7)
