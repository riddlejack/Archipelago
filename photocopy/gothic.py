"""The great Gothic cathedrals: Notre-Dame, Reims, Amiens, Chartres, Cologne and their kin, wherever the map has drawn one part by part.

The map's parts say where the nave, the transept, the towers, the aisles and the piers of the flying buttresses stand and how high each is;
that is all they say. `read` turns them into a scheme, and `raise_` builds a cathedral on it the way its masons did: bays of tall windows with
stone tracery cut right through, a pier and a flyer to every bay, a steep lead roof, and to the west three deep portals under a rose between
towers. What one of them has that no other has stands in FAMOUS.

Everything is told in the church's own axes: u from the west front eastward, v to the right hand of whoever walks in (so v > 0 is mostly the
south side), y up from the ground.
"""

from __future__ import annotations

import math
from contextlib import nullcontext
from dataclasses import dataclass, field, replace

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from . import soot
from .buildings import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, triangles
from .roofs import principal
from .greats import cusped, foils, pierced, quad, wearing

WHOLE = 5.1  # a stone that is all one piece (bridges.py)
LEAST = 28.5  # metres to the ridge: a church lower than that is no cathedral of theirs

# What the map cannot say. lat, lon; `front` its west front: "tier" storeys and a gallery with two flat towers (Paris), "gable" gables over the portals
# and open towers (Reims, Amiens), "spire" two spires (Chartres, Cologne), `royal` all three doors close together between the towers; `rose` its radius in metres; `kings` the row of kings over the portals
FAMOUS = [
    dict(name="Notre-Dame de Paris", at=(48.8530, 2.3499), front="tier", rose=4.8, kings=0, stone="#cdc6b7", trim="#d5cebf", lead="#83898d", fleche="#6d7274"),
    dict(name="Reims", portals="deep", at=(49.2537, 4.0340), front="gable", rose=6.0, kings=1, stone="#c9c2b3", trim="#d3ccbd", lead="#7d8488"),
    dict(name="Amiens", portals="deep", alike=False, at=(49.8947, 2.3022), front="gable", rose=5.5, kings=0, stone="#cbc4b5", trim="#d4cdbe", lead="#777e84"),
    dict(name="Chartres", alike=False, at=(48.4478, 1.4878), front="spire", royal=True, rose=6.0, kings=0, stone="#b8b3a9", trim="#c2bdb3", lead="#8d9e93"),
    dict(name="Cologne", wheel=False, at=(50.9413, 6.9583), front="spire", single=True, rose=0, kings=-1, stone="#5f594e", trim="#827b6e", lead="#6b7478"),
    dict(name="Rouen", alike=False, at=(49.4402, 1.0950), front="gable", rose=5.0, kings=-1, stone="#c6bfb0", trim="#cfc8b9", lead="#777e84"),
    dict(name="Westminster Abbey", english=True, at=(51.4994, -0.1275), front="gable", rose=0, kings=-1, stone="#c3bcad", trim="#cec8b8", lead="#7c8488", tops=68.6),
    dict(name="York Minster", wheel=False, english=True, at=(53.9624, -1.0819), front="gable", rose=0, kings=-1, stone="#c6bfb0", trim="#d0caba", lead="#7c8488", tops=60.0),
    dict(name="Saint Patrick's, New York", at=(40.7585, -73.9762), front="spire", rose=4.0, kings=-1, stone="#d3d0c6", trim="#dcd9d0", lead="#707a7c",
         told=dict(long=86.0, half=7.4, eave=30.0, ridge=42.0, steps=[(18.4, 12.5), (13.6, 19.5)], cross=(54.5, 7.4, 23.5, 23.5), tower=(9.6, 9.6), top=42.0, drum=16.5)),  # (the map has its outline and its two spires)
    dict(name="Milan", at=(45.4641, 9.1916), front="duomo", rose=0, kings=-1, stone="#d9d0c5", trim="#e0d8ce", lead="#b9b2a6"),  # (duomo.py)
]


# Any other cathedral of these countries whose parts read as one of theirs, with two towers to the west, a transept and a steep roof: what its stone is like
KIN = {"FR": ("#c6bfb0", "#d0c9ba"), "BE": ("#c2bbac", "#cdc6b7"), "GB": ("#c3bcad", "#cec7b8")}
STONES = [((47.2, -5.2, 49.8, -1.0), "#a8a092", "#b3ab9d")]  # where they had another stone to build with. (south, west, north, east): the granite of Brittany and the Cotentin


@dataclass
class Tower:
    u: float
    v: float
    a: float  # along the church
    b: float  # across it
    top: float  # of its walls
    tip: float  # of its spire, or the same
    drum: float = 0.0  # how high its eight-sided storey is, under the spire


@dataclass
class Scheme:
    c: np.ndarray  # the middle of the west front
    e: np.ndarray  # eastward
    y: float
    long: float  # from the front to the middle of the apse
    half: float  # half the nave's breadth
    eave: float
    ridge: float
    steps: list  # the aisles, from the outside in: (half breadth, height)
    cross: tuple | None  # the transept: (its middle, half its breadth, how far it reaches to each side)
    towers: list
    wide: float  # half the west front's breadth
    deep: float  # of the west block
    fleche: tuple | None = None  # (u, the top, half its breadth)
    lantern: tuple | None = None  # a broad tower over the crossing: (u, half its breadth, its top, the tip of its spire or the same)
    square: bool = False  # the choir ends in a flat wall with one great window, the English way
    chapels: list = field(default_factory=list)  # round the choir: (u, v, radius, height)
    style: dict = field(default_factory=dict)
    choir: tuple | None = None  # one built after the nave, higher or broader: (its steps, its eave, its ridge)
    plain: bool = False  # its nave is older than flying arches
    old: bool = False  # and than pointed ones: thick walls, small round-headed windows one to a bay, no roses, no pinnacles; only a choir of its own is Gothic
    low: float = -.6  # how far down its walls go: on a hill to the lowest ground
    under: object = None  # its outline on the ground, where only that was known
    helm: float = 0.0  # the tip of a steep roof of slate on the lantern, out of which the fleche grows

    @property
    def raised(self) -> list:
        """The towers that stand over the gallery: at Troyes the money for the second ran out."""
        lone = (self.style.get("known") or {}).get("lone")
        return [t for t in self.towers if not lone or t.v * lone > 0]

    @property
    def east(self) -> tuple[list, float, float]:
        return self.choir or (self.steps, self.eave, self.ridge)

    def w(self, u: float, v: float) -> tuple[float, float]:
        q = self.c + self.e * u + np.array([-self.e[1], self.e[0]]) * v
        return float(q[0]), float(q[1])


# ------------------------------------------------------------------------------------------------ reading the map

def _box(g) -> tuple[np.ndarray, float, float]:
    """The long way of an outline, how long it is and how broad."""
    q = np.asarray(shapely.minimum_rotated_rectangle(g).exterior.coords)[:4, :2]
    a, b = q[1] - q[0], q[2] - q[1]
    la, lb = float(np.hypot(*a)), float(np.hypot(*b))
    return (a / la, la, lb) if la >= lb else (b / lb, lb, la)


ROSES = ("FR", "ES", "PT", "IT", "MC", "US", "CA")  # where a great church has a wheel window as a matter of course


def famous(lat: float, lon: float) -> dict | None:
    return next((f for f in FAMOUS if abs(f["at"][0] - lat) < .002 and abs(f["at"][1] - lon) < .003), None)


def _told(parts: list, at: float, style: dict) -> Scheme | None:
    """A cathedral measured by somebody, where the map has only its two spires to say where it stands and which way it looks."""
    q, n = style["told"], lambda v: float(v or 0)
    P = sorted(((n(p.get("height")), g) for p, g in parts if n(p.get("roof_height")) > 12 and g.area < 300), key=lambda t: -t[0])[:2]
    if len(P) < 2:
        return None
    a, b = (np.array(g.centroid.coords[0]) for _, g in P)
    whole = np.array(shapely.union_all([g for _, g in parts]).centroid.coords[0])
    m, d = (a + b) / 2, (b - a) / np.hypot(*(b - a))
    e = np.array([-d[1], d[0]])
    e = e if e @ (whole - m) > 0 else -e
    long, v = q["tower"][0], float(np.hypot(*(b - a))) / 2
    towers = [Tower(long / 2, k * v, *q["tower"], q["top"], P[0][0], q["drum"]) for k in (-1, 1)]
    return Scheme(m - e * long / 2, e, at, q["long"], q["half"], q["eave"], q["ridge"], q["steps"], q["cross"], towers, v + q["tower"][1] / 2, long, style=style)


def read(p: dict, poly, parts: list, at: float, style: dict) -> Scheme | None:
    """The scheme of a cathedral, or None if its parts do not add up to one."""
    if style.get("told"):
        return _told(parts, at, style)
    n = lambda v: float(v or 0)
    Q = [(q, max(getattr(g, "geoms", [g]), key=lambda h: h.area), n(q.get("height"))) for q, g in parts if q.get("height")]
    naves = [(L, h, d, W, q, g) for q, g, h in Q if h > LEAST and g.area > 300 for d, L, W in [_box(g)] if L > 45 and 7 < W and L / W > 2.5 and n(q.get("roof_height")) > 3]
    if not naves:
        return None
    ridge = max(h for _, h, *_ in naves)
    L, ridge, d, W, q0, nave = max((t for t in naves if t[1] > .9 * ridge), key=lambda t: t[0])
    eave = ridge - n(q0.get("roof_height"))
    if not .5 * ridge < eave < .93 * ridge:
        eave = .74 * ridge
    e = d if d[0] > 0 or d[0] == 0 and d[1] < 0 else -d  # altars look east
    s = np.array([-e[1], e[0]])
    mid = np.asarray(shapely.minimum_rotated_rectangle(nave).centroid.coords[0])
    U = lambda g: (np.asarray(g.exterior.coords)[:, :2] - mid) @ e
    V = lambda g: (np.asarray(g.exterior.coords)[:, :2] - mid) @ s
    # towers: what stands higher than the ridge and is broad, at either end
    tall = [(q, g, h) for q, g, h in Q if h > 1.08 * ridge and 25 < g.area < 700 and _box(g)[1] < 2.2 * _box(g)[2]]
    ends = [t for t in tall if abs(np.mean([U(t[1]).min(), U(t[1]).max()])) > .30 * L and abs(np.mean([V(t[1]).min(), V(t[1]).max()])) > .3 * W]
    if ends and sum(np.sign(U(g).mean()) for _, g, _ in ends) > 0:
        e, s = -e, -s
    towers: list[Tower] = []
    for side in (-1, 1):
        own = [(q, g, h) for q, g, h in ends if np.sign(V(g).mean()) == side and U(g).mean() < 0]
        if not own:
            continue
        ground = max(own, key=lambda t: t[1].area)
        u0, u1, v0, v1 = U(ground[1]).min(), U(ground[1]).max(), V(ground[1]).min(), V(ground[1]).max()
        core = np.sqrt(ground[1].area)  # (buttresses reach out of the box)
        a, b = min(u1 - u0, core * 1.12), min(v1 - v0, core * 1.12)
        spires = [(h, h - n(q.get("roof_height")), n(q.get("min_height"))) for q, g, h in own if q.get("roof_shape") in ("pyramidal", "cone") and n(q.get("roof_height")) > 12]
        top = max(h - n(q.get("roof_height")) for q, g, h in own if g.area > .3 * ground[1].area)
        tip, drum = top, 0.0
        if spires:
            tip, foot, low = max(spires)
            top = low if low > 20 else foot
            drum = foot - low if low > 20 else 0.0
        if not spires and (slim := [h for _, g, h in Q if h > top + 9 and u0 < U(g).mean() < u1 and v0 < V(g).mean() < v1]):  # a spire drawn as a stack of ever smaller storeys
            base = max(h for q, g, h in own if g.area > .6 * ground[1].area)
            tip, top, drum = max(slim), base, (top - base) * .8
        towers.append(Tower((u0 + u1) / 2, (v0 + v1) / 2, a, b, top, tip, drum))
    if style.get("front") == "spire" and style.get("alike", True) and len(towers) == 2 and (own := max(towers, key=lambda t: t.tip - t.top)).tip > own.top + 8:
        # twins, whatever roof somebody gave the second one on the map
        towers = [replace(t, top=own.top, tip=own.tip, drum=own.drum) for t in towers]
    west = min([U(nave).min(), *(t.u - t.a / 2 for t in towers)])
    # (nave and choir are often two roofs on the map, and so are the arms of the transept)
    lies = lambda g, a: abs(_box(g)[0] @ a) > .95
    line = [g for q, g, h in Q if h > .93 * ridge and h < 1.05 * ridge and n(q.get("roof_height")) > 3 and _box(g)[1] > 1.15 * _box(g)[2] and .75 * W < np.ptp(V(g)) < 1.3 * W and abs(V(g).min() + V(g).max()) < 4 and lies(g, e)]
    west = min([west, *(U(g).min() for g in line)])
    east = max([U(nave).max(), *(U(g).max() for g in line)])
    # aisles: how far out the lower parts reach beside the nave, level by level
    out = shapely.transform(poly if poly.geom_type == "Polygon" else max(poly.geoms, key=lambda h: h.area), lambda q: np.column_stack([(q - mid) @ e, (q - mid) @ s]))
    # the transept is the high roof that lies the other way
    cross = None
    arms_ = [(g, float(U(g).min() + U(g).max()) / 2, float(np.ptp(U(g)))) for q, g, h in Q if .85 * ridge < h < 1.15 * ridge and n(q.get("roof_height")) > 3 and g not in line and g is not nave
             and _box(g)[1] > 1.15 * _box(g)[2] and .6 * W < np.ptp(U(g)) < 2.2 * W and np.ptp(V(g)) > .8 * W and lies(g, s)]
    if arms_:
        _, u0, _ = max(arms_, key=lambda t: t[0].area)
        own = [t for t in arms_ if abs(t[1] - u0) < 4]
        cross = (u0, min(float(np.median([t[2] for t in own])), 1.2 * W) / 2, float(-min(V(t[0]).min() for t in own)), float(max(V(t[0]).max() for t in own)))
        if min(cross[2:]) < .7 * max(cross[2:]):  # one arm only was drawn
            cross = (*cross[:2], max(cross[2:]), max(cross[2:]))
    if cross is None:
        us = np.linspace(-.3 * L, .4 * L, 60)
        lo, hi = zip(*[(lambda b: (b[1], b[3]) if len(b) else (0, 0))(out.intersection(shapely.LineString([(u, -99), (u, 99)])).bounds) for u in us])
        span = np.array(hi) - np.array(lo)
        far = span > np.median(span) + .35 * W
        if far.any() and far.mean() < .45:
            cross = (float(us[far].mean()), W / 2, float(-np.array(lo)[far].min()), float(np.array(hi)[far].max()))
    clear = [u for u in np.linspace(west + .2 * L, .3 * L, 24) if cross is None or abs(u - cross[0]) > cross[1] + 6]
    spans = [np.abs(np.array(b)[[1, 3]]).min() for u in clear if len(b := out.intersection(shapely.LineString([(u, -99), (u, 99)])).bounds)]
    reach = float(np.median(spans)) if spans else W * 1.6
    low = sorted({(round(max(abs(V(g).min()), abs(V(g).max())), 1), h - (n(q.get("roof_height")) if q.get("roof_shape") in ("skillion", "gabled") else 0) * .5) for q, g, h in Q
                  if g.area > 60 and .12 * ridge < h < .86 * eave and _box(g)[1] > 9 and max(abs(V(g).min()), abs(V(g).max())) < reach + 3 and max(abs(V(g).min()), abs(V(g).max())) > W / 2 + 2}, reverse=True)
    steps: list[tuple[float, float]] = []
    if low:
        inner = max((t for t in low), key=lambda t: t[1])
        outer = min((t for t in low if t[0] > inner[0] - 1), key=lambda t: t[1], default=inner)
        if inner[0] > reach - 2.5 or outer[0] < inner[0] + 2.5 or outer[1] > .85 * inner[1]:
            steps = [(min(max(inner[0], outer[0]), reach) - .6, inner[1])]
        else:
            steps = [(reach - .6, outer[1]), (inner[0], inner[1])]
    else:
        steps = [(reach - .6, .38 * eave)]
    if len(steps) == 1 and steps[0][1] > 15 and steps[0][0] > W / 2 + 7:  # one roof on the map, but no church of theirs has aisles that high: chapels below, a gallery above them
        w, h = steps[0]
        steps = [(w, h * .52), (W / 2 + (w - W / 2) * .52, h)]
    steps = [(float(np.clip(w, W / 2 + 3, W / 2 + 18)), float(np.clip(h, .3 * eave, .66 * eave))) for w, h in steps]
    thin = [(q, g, h) for q, g, h in Q if h > 1.15 * ridge and g.area < 130 and cross and abs(U(g).mean() - cross[0]) < 9 and abs(V(g).mean()) < 6]
    fleche = None
    if thin:
        q, g, h = max(thin, key=lambda t: t[2])
        fleche = (cross[0], h, float(np.clip(math.sqrt(g.area) / 2, 1.8, 4.5)))
    half = W / 2
    lantern = None
    if cross and (broad := [(g, h) for q, g, h in Q if h > 1.12 * ridge and 130 <= g.area < 700 and h - n(q.get("roof_height")) > 1.12 * ridge and abs(U(g).mean() - cross[0]) < 9 and abs(V(g).mean()) < 6]):
        g, h = max(broad, key=lambda t: t[1])
        over = fleche[1] if fleche and fleche[1] > h + 9 else h
        lantern = (cross[0], math.sqrt(broad[0][0].area) / 2, h, h if style.get("fleche") else over)  # a spire on it is of stone, unless somebody says that it is iron
        fleche = fleche if style.get("fleche") and over > h else None
    corner = [out.buffer(1).contains(shapely.Point(east - 2, k * (steps[0][0] - 2))) for k in (-1, 1)]
    square = all(corner) and not out.contains(shapely.Point(east + steps[0][0] - half, 0))
    chapels = []
    for q, g, h in Q:
        cu, cv = float(U(g).mean()), float(V(g).mean())
        r = math.sqrt(g.area / math.pi)
        if 2.4 < r < 8.5 and cu > east - half - 2 and h < .75 * eave and math.hypot(cu - (east - half), cv) > steps[-1][0] and q.get("roof_shape") in ("pyramidal", "cone", "dome", "hipped", None) and not n(q.get("min_height")) > 3:
            if all(math.hypot(cu - a, cv - b) > .8 * (r + c) for a, b, c, _ in chapels):
                chapels.append((cu, cv, r, h - n(q.get("roof_height"))))
    c = mid + e * west
    move = lambda u: float(u - west)
    towers = [Tower(move(t.u), t.v, t.a, t.b, t.top, t.tip, t.drum) for t in towers]
    wide = max([abs(t.v) + t.b / 2 for t in towers], default=steps[0][0])
    deep = max([t.u + t.a / 2 for t in towers], default=6.0)
    if len(towers) == 2:  # the masons meant them alike
        t0, t1 = towers
        for k in ("u", "a", "b"):
            setattr(t0, k, (getattr(t0, k) + getattr(t1, k)) / 2)
            setattr(t1, k, getattr(t0, k))
        if style.get("alike", True):
            for k in ("top", "tip", "drum"):
                setattr(t0, k, max(getattr(t0, k), getattr(t1, k)))
                setattr(t1, k, getattr(t0, k))
        wide = (abs(t0.v) + abs(t1.v) + t0.b) / 2
        mean = (abs(t0.v) + abs(t1.v)) / 2
        t0.v, t1.v = math.copysign(mean, t0.v), math.copysign(mean, t1.v)
    if style.get("tops"):
        for t in towers:
            t.tip, t.top = t.tip + style["tops"] - t.top, style["tops"]
    return Scheme(c, e, at, move(east) - (half if not square else 0), half, eave, ridge, steps, (move(cross[0]), *cross[1:]) if cross else None, towers, wide, deep,
                  (move(fleche[0]), *fleche[1:]) if fleche else None, (move(lantern[0]), *lantern[1:]) if lantern else None, square, [(move(a), b, r, h) for a, b, r, h in chapels] if not square else [], style)


def _runs(ok: np.ndarray) -> list[tuple[int, int]]:
    """Where a row of yes and no says yes: [first, last]."""
    d = np.diff(np.concatenate([[0], ok.astype(int), [0]]))
    return list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1) - 1))


def guess(p: dict, poly, parts: list, at: float, style: dict) -> Scheme | None:
    """The scheme of a great church of which the map has only the outline, buttresses and chapels and all, and at best a tower and a spire: Mont-Saint-Michel.
    Where things stand is read off the outline, for parts are drawn from the air, where a tall roof leans over; how high they are, off the parts."""
    n = lambda v: float(v or 0)
    poly = poly if poly.geom_type == "Polygon" else max(poly.geoms, key=lambda g: g.area)
    corners = np.asarray(poly.exterior.coords)[:, :2]
    if poly.area < 900 or len(corners) < 60 or poly.exterior.length < 1.12 * shapely.simplify(poly, 3.0).exterior.length:
        return None  # no teeth along its walls: no buttresses
    if len(parts) > 40:
        return None  # somebody drew it whole
    unsaid = [(q, g) for q, g in parts if not q.get("height")]
    all_ = parts = [(q, max(getattr(g, "geoms", [g]), key=lambda h: h.area)) for q, g in parts if q.get("height") and g.area < .6 * poly.area]
    ang, *_ = principal(poly)
    d = np.array([math.cos(ang), math.sin(ang)])
    span = lambda a: np.ptp(corners @ a)
    s = np.array([-d[1], d[0]])
    if abs(s[0]) > abs(d[0]) and span(s) > 1.05 * span(d):
        d = s
    if span(d) < 1.25 * span(np.array([-d[1], d[0]])) or span(d) < 42 or abs(d[0]) < .5:
        return None
    e = d if d[0] > 0 else -d  # altars look east
    s = np.array([-e[1], e[0]])
    # how far the walls reach to each side, half a metre by half a metre from west to east
    u = corners @ e
    us = np.arange(u.min() + .25, u.max(), .5)
    mid = float(np.median(corners @ s))
    lo, hi = np.zeros(len(us)), np.zeros(len(us))
    for _ in range(2):  # (the second time from the nave's own middle)
        for i, x in enumerate(us):
            a, b = e * x + s * (mid - 99), e * x + s * (mid + 99)
            cut = poly.intersection(shapely.LineString([a, b]))
            row = [sorted(float(np.array(q) @ s) for q in g.coords) for g in getattr(cut, "geoms", [cut]) if g.geom_type == "LineString" and g.length > .2]
            own = min(row, key=lambda r: max(r[0] - mid, mid - r[-1], 0), default=(mid, mid))
            lo[i], hi[i] = own[0], own[-1]
        wide = hi - lo
        third = slice(int(.06 * len(us)), int(.36 * len(us)))
        base = float(np.median(wide[third]))
        ok = np.abs(wide - base) < 2.5
        mid = float(np.median(((lo + hi) / 2)[ok]))
    reach = base / 2
    # the transept: a stretch that is much broader, between .25 and .75 of the way
    # (many a French one reaches out only a few metres beyond its aisles, or not at all)
    arms = next((r for least in (max(1.35 * base, .72 * wide.max()), base + 8, base + 5, base + 3)
                 if (r := [(a, b) for a, b in _runs(wide > least) if .22 * len(us) < (a + b) / 2 < .72 * len(us) and 5 < (b - a + 1) / 2 < 22])), [])
    if reach < 6.5 or not arms and p.get("class") != "cathedral":
        return None
    a, b = max(arms, key=lambda r: r[1] - r[0], default=(int(.55 * len(us)) - 14, int(.55 * len(us)) + 14))
    high = lambda f: max((n(q["height"]) - (n(q.get("roof_height")) if f else 0) for q, g in parts if q.get("roof_shape") == "gabled" and _box(g)[1] > 6), default=0.0)
    half = float(np.clip(min((_box(g)[2] / 2 for q, g in parts if q.get("roof_shape") == "gabled" and _box(g)[1] > 6), default=.5 * reach), 3.8, 7.6))
    half = min(half, reach - 3.4)
    west = float(us[0]) - .25
    w = float(np.clip((us[b] - us[a] + .5) / 2 - .8, half * .9, half * 1.35))
    x = float(us[a] + us[b]) / 2 - west
    top = (float(np.median((mid - lo)[a:b + 1])) - 1.6, float(np.median((hi - mid)[a:b + 1])) - 1.6)
    # the choir, and the round it ends in
    rest = wide[b + 2:]
    if len(rest) < 14:
        return None
    out = float(np.percentile(rest, 70)) / 2
    last = len(us) - 1 - int(np.argmax(wide[::-1] > .55 * out * 2))
    square = wide[max(last - 3, 0):last].mean() > 1.7 * out
    edge = float(us[last]) - west
    wa = max(out - 1.4, half + 3)
    long = edge if square else max(edge - math.sqrt(max(1 - .55 ** 2, 0)) * out, x + w + 4)
    # heights: what is told, or as high for its breadth as such churches are
    if 0 < high(0) < 3.2 * half:  # (a round number of somebody's)
        parts = [(q, g) for q, g in parts if n(q["height"]) > 3.2 * half]
    along = lambda g: float(np.array(g.centroid.coords[0]) @ e) - west
    tall = [(q, g) for q, g in parts if 40 < g.area < 420 and _box(g)[1] < 1.6 * _box(g)[2] and n(q["height"]) - n(q.get("roof_height")) > max(high(1), 18)]
    fore = [(q, g) for q, g in tall if along(g) < .22 * len(us) / 2 and n(q["height"]) > 1.2 * max(high(0), 24)]
    tower = max(((q, g) for q, g in tall if g.area > 60 and abs(along(g) - x) < 15), key=lambda t: n(t[0]["height"]), default=None)
    tips = [n(q["height"]) for q, g in parts if g.area < 40 and abs(along(g) - x) < 15 and n(q["height"]) > 1.15 * max(high(0), 20)]
    ridge = high(0) or float(np.clip(5.2 * half, 22, 42))
    eave = high(1) if high(0) else ridge - 1.2 * half
    said = n(p.get("height"))
    if not high(0) and not tower and not tips and .62 * ridge < said < 1.5 * ridge:  # (the map often has 12 to 18 m for one of forty)
        ridge = said
        eave = ridge - 1.2 * half
    if ridge - eave < half:  # (a roof told too flat)
        eave = ridge - 1.15 * half
    if sober := bool(style.get("sober")):  # the brick and slate towns by the North Sea: roofs twice as steep
        eave = ridge - 1.95 * half
    choir = low = None
    if tower:  # a tower over the crossing stands clear of the nave by its own breadth, and a choir higher than that is a later one
        r, t = min(math.sqrt(tower[1].area) / 2, w), n(tower[0]["height"])
        t0 = t - n(tower[0].get("roof_height"))
        if ridge > t0 - 1.4 * r:
            low = max(t0 - 2 * r, .6 * ridge)
    levels = lambda reach, eave: [(max(reach, half + 3), .5 * eave)] if reach < half + 6.5 else [(reach, .34 * eave), (half + (reach - half) * .52, .58 * eave)]
    if low or wa > reach + 1.5:
        choir = (levels(wa, eave), eave, ridge)
    if low:
        ridge, eave = low, low - 1.2 * half
    helm = lantern = fleche = None
    if tower:
        lantern = (x, r, t0, t0)
        helm = t if t - t0 > r else None
        if tips:
            fleche = (x, max(tips), 1.7 if helm else 2.2)
    else:
        top_ = max(tips, default=said if said > 1.35 * ridge else 0.0)
        fleche = (x, top_, 2.2) if top_ else (x, ridge + 1.35 * half, .36 * half) if sober else None  # (a needle that nobody tells of is Notre-Dame's)
        if sober and not top_:
            style = style | {"turret": True}
    chapels = []
    if not square:
        c = e * (long + west) + s * mid
        far = lambda t: poly.intersection(shapely.LineString([c, c + 80 * (e * math.cos(t) + s * math.sin(t))]))
        for t in np.radians((-64, -32, 0, 32, 64)):
            if (more := max(shapely.Point(c).distance(shapely.Point(q)) for a in (t, -t) for h in getattr(far(a), "geoms", [far(a)]) for q in h.coords) - wa) > 1.8:
                r_ = float(np.clip(wa * math.sin(math.radians(16)) * .92, 2.4, 3.8))
                at_ = wa + min(more, r_ + 2.5) - r_
                chapels.append((long + at_ * math.cos(t), at_ * math.sin(t), r_, (choir or ([(0, .5 * eave)],))[0][0][1] * .92))
    steps = levels(reach - 1.5, eave)
    c = e * west + s * mid
    # the west front: a pair of towers where the map has them, or where a French cathedral of this size is as broad at its front as behind it
    towers, off = [], [float(np.array(g.centroid.coords[0]) @ s) - mid for _, g in fore]
    if len(fore) == 1:  # (its twin has often lost its height)
        for q, g in unsaid:
            if 40 < g.area < 420 and along(g) < .22 * len(us) / 2 and (v := float(np.array(g.centroid.coords[0]) @ s) - mid) * off[0] < 0 and abs(v + off[0]) < 3:
                fore, off = [*fore, (fore[0][0], g)], [*off, v]
                break
    bell = next(((q, g) for q, g in sorted(all_, key=lambda t: -n(t[0]["height"])) if sober and 80 < g.area < 420 and _box(g)[1] < 1.6 * _box(g)[2] and along(g) < .22 * len(us) / 2
                 and abs(float(np.array(g.centroid.coords[0]) @ s) - mid) < 5 and n(q["height"]) > 1.12 * max((n(r["height"]) for r, h in all_ if h is not g), default=1e9)), None)
    if bell:  # one great tower to the west, as broad as the nave, and many a one was never finished. It is as much higher than the nave as the map says
        q, g = bell
        size, u0 = math.sqrt(g.area) * .97, along(g)
        t = n(q["height"]) / max(n(r["height"]) for r, h in all_ if h is not g) * ridge
        style = style | {"bell": Tower(u0, float(np.array(g.centroid.coords[0]) @ s) - mid, size, size, t, t)}
        return Scheme(c, e, at, long, half, eave, ridge, steps, (x, w, *top), [], size / 2, u0 + size / 2 - .6, fleche, lantern, square, chapels, style, choir=choir, plain=True, helm=helm or 0.0)
    if fore and not min(off) < -4 < 4 < max(off):
        return None  # (one great tower in the middle is another kind of church)
    if fore or style.get("pair") and not tower and poly.area > 2400 and np.median(wide[16:30]) > .86 * base:
        size = float(np.clip(1.08 * math.sqrt(np.median([g.area for _, g in fore])) if fore else reach - half, 7, 11.5))
        first = int(np.argmax(wide > .8 * base)) / 2 + size / 2  # (steps and porches stand before it)
        out_ = max(half + size / 2 - .5, reach - 1 - size / 2)
        for side in (-1, 1):
            own = [q for (q, _), v in zip(fore, off) if v * side > 0]
            tip = max((n(q["height"]) for q in own), default=1.5 * ridge)
            stump = min((n(q["height"]) - n(q.get("roof_height")) for q in own), default=tip)
            towers.append(Tower(first, side * out_, size, size, stump, tip if tip > stump + 6 else stump, 0.0))
    front = (max(steps[0][0], towers[0].b / 2 + abs(towers[0].v)), towers[0].u + towers[0].a / 2) if towers else (steps[0][0], 5.0)
    # nobody told its age: an abbey's or a town's church is oftener older than pointed arches than a cathedral is
    old = bool(style.get("old")) and not towers
    if old:
        helm = max(helm or 0.0, lantern[2] + 2.3 * lantern[1]) if lantern else None
        if not lantern:
            lantern = (x, w * .95, ridge + 1.3 * w, ridge + 1.3 * w)
            helm, fleche = lantern[2] + 2.0 * w, fleche if tips else None
        chapels = chapels if choir else []
    return Scheme(c, e, at, long, half, eave, ridge, steps, (x, w, *top), towers, *front, fleche, lantern, square, chapels, style, choir=choir, plain=bool(low), old=old, helm=helm or 0.0)


def _ground(w, poly, share: float = 80) -> float:
    """The floor of a church on a hill: on the top of it, whatever its middle does."""
    b = poly.bounds
    X, Z = np.meshgrid(np.linspace(b[0], b[2], 24), np.linspace(b[1], b[3], 24))
    on = shapely.contains_xy(poly, X, Z)
    return float(np.percentile(w.height(X[on], Z[on]), share)) if on.any() else 0.0


# ------------------------------------------------------------------------------------------------ the mason's yard

class Wall:
    """A stretch of wall from p to q in the church's axes, left to right as seen from outside: x along it, y up from the ground, z out of it."""

    def __init__(self, M, S: Scheme, p, q):
        self.M, self.S = M, S
        self.a, b = np.array(S.w(*p)), np.array(S.w(*q))
        self.L = float(np.hypot(*(b - self.a)))
        self.d = (b - self.a) / max(self.L, 1e-6)
        self.n = np.array(o.out(self.d))
        self.face = (float(self.n[0]), 0.0, float(self.n[1]))
        self.plates = []  # what stands of it, and how far out, for the soot under its ledges

    def P(self, x, y, z=0.0):
        q = self.a + self.d * x + self.n * z
        return float(q[0]), self.S.y + y, float(q[1])

    def plate(self, g, z, back, kind=BLANK):
        pierced(self.M, self.P, self.face, g, z, back, kind)
        if kind == BLANK:
            self.plates.append((g, z))

    def soot(self, y, deep, x0, x1, z) -> None:
        """Where a ledge keeps the rain off, a hundred years of smoke stay: darkest right under it, gone a man's height below."""
        M = self.M
        stuff, colour, size = (getattr(M, "wear", None) or {}).get(BLANK) or (None, "#000000", 0)
        if not getattr(M, "fine", False) or stuff != K.STONE or x1 - x0 < .8:
            return
        band = shapely.box(x0, y - deep, x1, y)
        for g, out in self.plates:
            if abs(out - z) < .06 and not (g := g.intersection(band)).is_empty:
                n = len(M.C)
                self.flat(g, out + .02, BLANK)
                for i in range(n, len(M.C)):
                    k = .78 + .22 * round(min(max((self.S.y + y - M.P[i][1]) / deep, 0), 1) * 12) / 12
                    M.C[i] = "#" + "".join(f"{round(int(colour[j:j + 2], 16) * k):02x}" for j in (1, 3, 5))

    def flat(self, g, z, kind):
        for q in shapely.get_parts(g):
            if q.geom_type == "Polygon" and q.area > 1e-3:
                for t in triangles(shapely.geometry.polygon.orient(q, 1.0)):
                    quad(self.M, [self.P(x, y, z) for x, y in t], self.face, kind)

    def box(self, x0, x1, y0, y1, z0, z1, kind=BLANK, top=None):
        """A block that stands out of the wall from z0 to z1; `top`: how much lower its outer edge is than its inner one, a weathering."""
        P, t = self.P, top or 0
        d, f = self.d, self.face
        quad(self.M, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1 - t, z1), P(x0, y1 - t, z1)], f, kind)
        quad(self.M, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1 - t, z1), P(x0, y1 - t, z1)], (f[0] * .2, 1, f[2] * .2), kind)
        for x, m in ((x0, -1), (x1, 1)):
            quad(self.M, [P(x, y0, z0), P(x, y0, z1), P(x, y1 - t, z1), P(x, y1, z0)], (d[0] * m, 0, d[1] * m), kind)
        if y0 > .5:
            quad(self.M, [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], (0, -1, 0), kind)

    def ledge(self, y, high=.4, proud=.45, x0=0.0, x1=None, z=0.0):
        """A string course that throws the rain off."""
        x1 = self.L if x1 is None else x1
        self.box(x0, x1, y - high, y - high * .45, z, z + proud * .55, TRIM)
        self.box(x0 - .02, x1 + .02, y - high * .45, y, z, z + proud, TRIM, top=high * .2)
        if proud > .3:
            self.soot(y - high, .9 + 1.6 * min(proud, 1.0), x0, x1, z)


def lancet(x, w, y0, y1, n=7):
    """The outline of a pointed opening."""
    h = w / 2
    rise = min(w * .95, (y1 - y0) * .8)
    r = (h * h + rise * rise) / (2 * h)
    a = np.linspace(0, math.asin(min(rise / r, 1)), n)
    right = [(x + h - r + r * math.cos(t), y1 - rise + r * math.sin(t)) for t in a]
    left = [(2 * x - q, y) for q, y in right[::-1]]
    return shapely.make_valid(shapely.Polygon([(x - h, y0), (x + h, y0), *right, *left[1:]]))


def rib(g, w):
    """A band that follows an opening, w broad, outside it."""
    x0, y0, x1, _ = g.bounds
    return g.buffer(w, join_style="mitre", quad_segs=2).difference(g).intersection(shapely.box(x0 - 9, y0, x1 + 9, 999))


def tracery(x, w, y0, y1, many=2, bar=.13, foil=True):
    """The stone in a window: `many` lights with cusped heads, and a round one of leaves over each pair."""
    whole = lancet(x, w, y0, y1)
    n = max(1, many)
    one = w / n
    head = y1 - min(w * .95, (y1 - y0) * .8)
    if n >= 6:  # three windows of two lights in one, the middle one taller, and wheels of leaves over them
        k, holes = w / 3, []
        for i, up in ((-1, .62), (0, 1.0), (1, .62)):
            q = (x + i * k, k - bar * 1.6, y0, head + up * k)
            holes.append(lancet(*q).difference(tracery(*q, 2, bar * .8)))
        r = k * .52
        holes += [foils(x + s * k * .62, head + k * 1.33, r * .8, 6, 0, 3) for s in (-1, 1)] + [foils(x, head + k * 1.95, r, 6, math.pi / 6, 3)]
        holes += [foils(x, head + k * 1.95 + r * 1.55, r * .3, 3, math.pi / 2, 2)] + [foils(x + s * k * 1.22, head + k * .78, r * .3, 3, math.pi / 2, 2) for s in (-1, 1)]
        return whole.difference(shapely.union_all(holes).intersection(whole.buffer(-bar * .8)))
    holes = []
    spring = head + (one * .30 if n > 1 else 0)
    for i in range(n):
        holes.append(cusped(x - w / 2 + one * (i + .5), one / 2 - bar, y0 + .1, (y1 - w * .16) if n == 1 else spring + one * .38))
    if n > 1 and foil:
        r = w * (.205 if n == 2 else .235)
        holes.append(foils(x, head + (y1 - head) * (.60 if n == 2 else .56), r, 4 if n == 2 else 6, math.pi / 4 if n == 2 else 0, 3))
        if n >= 4:
            for s in (-1, 1):
                holes.append(foils(x + s * w * .25, spring + one * .72, one * .42, 4, math.pi / 4, 2))
    return whole.difference(shapely.union_all(holes).intersection(whole.buffer(-bar * .8)))


def blind(W: Wall, x0, x1, y0, y1, z=0.0, step=1.1, proud=.13):
    """Tracery with nothing behind it but the wall: tall panels with leaves in their heads, on whatever is too plain."""
    if x1 - x0 < .8 or y1 - y0 < 1.6:
        return
    n = max(1, round((x1 - x0) / step))
    s = (x1 - x0) / n
    for i in range(0, n, 10):
        k = min(10, n - i)
        W.plate(shapely.box(x0 + s * i, y0, x0 + s * (i + k), y1).difference(shapely.union_all([cusped(x0 + s * (i + j + .5), s * .37, y0 + .25, y1 - .2) for j in range(k)])), z + proud, z, TRIM)


def clad(W: Wall, x0, x1, y0, y1, taken, z=0.0, step=1.0, proud=.2) -> None:
    """Blind panels on all of a wall that nothing else has: `taken` are boxes (x0, x1, y0, y1), and a new row begins wherever one of them does."""
    cuts = sorted({y0, y1, *(y for q in taken if q[0] < x1 and q[1] > x0 for y in q[2:] if y0 < y < y1)})
    for lo, hi in zip(cuts, cuts[1:]):
        left = shapely.box(x0, 0, x1, 1).difference(shapely.union_all([shapely.box(q[0], -1, q[1], 2) for q in taken if q[2] < hi - .01 and q[3] > lo + .01]))
        for g in getattr(left, "geoms", [left]):
            if not g.is_empty:
                blind(W, g.bounds[0], g.bounds[2], lo + .15, hi - .15, z, step, proud)


def window(W: Wall, x, w, y0, y1, many=2, deep=.75, hood=True, gable=0.0, glass=GLASS):
    """What fills an opening cut in a wall: glass far back, tracery before it, a splayed jamb of rolls, a hood on the wall."""
    g = lancet(x, w, y0, y1)
    W.flat(g, -deep + .02, glass)
    W.plate(tracery(x, w, y0, y1, many), -deep + .34, -deep + .04, TRIM)
    inner = g.buffer(-.16, join_style="mitre", quad_segs=2)
    if not inner.is_empty and hood:
        W.plate(g.difference(inner).intersection(shapely.box(x - w, y0, x + w, y1 + 1)), -.24, -deep + .3, TRIM)
        W.plate(rib(g, .26).intersection(shapely.box(x - w, y1 - w * 1.05, x + w, y1 + 9)), .16, 0, TRIM)
    if hood:
        W.box(x - w / 2 - .1, x + w / 2 + .1, y0 - .34, y0, -.2, .16, TRIM, top=.14)
    if gable:
        gablet(W, x, w * .62, y1 - w * .42, gable, 0, .34)


def louvres(W: Wall, x, w, y0, y1, deep=1.0, step=.62):
    """The boards before a chamber of bells, that let the sound out and keep the rain off: each leans outward and down, in the gray of the wall, with the dark between."""
    g = lancet(x, w - .1, y0, y1).buffer(0)
    for y in np.arange(y0 + .25, y1 - .3, step):
        row = g.intersection(shapely.box(x - w, y, x + w, y + step * .62))
        if row.is_empty:
            continue
        a, _, b, _ = row.bounds
        top = y + step * .62
        quad(W.M, [W.P(a, y, -deep + .42), W.P(b, y, -deep + .42), W.P(b, top, -deep + .06), W.P(a, top, -deep + .06)], (W.face[0] * .85, .5, W.face[2] * .85), BLANK)


def round_(x, w, y0, y1):
    """An opening under a round arch, from y0 to its top at y1."""
    return shapely.union_all([shapely.box(x - w / 2, y0, x + w / 2, y1 - w / 2), shapely.Point(x, y1 - w / 2).buffer(w / 2, quad_segs=6)])


def lights(W: Wall, holes, y0, y1, x0=0.0, x1=None, deep=.9, fine=True, glass=GLASS):
    """A thick wall with small round-headed openings [(x, breadth, foot, top)], each stepped back once, a bare ring of cut stone round its head."""
    x1 = W.L if x1 is None else x1
    H = [round_(*q) for q in holes]
    wall = shapely.box(x0, y0, x1, y1)
    W.plate(wall.difference(shapely.union_all(H)) if H else wall, 0, -deep if H else 0, BLANK)
    for q in holes:
        _light(W, *q, deep, fine, glass)


def _light(W: Wall, x, w, a, b, deep=.9, fine=True, glass=GLASS):
    """What fills one of them."""
    g = round_(x, w, a, b)
    W.flat(g, -deep + .02, glass)
    if fine and w > .5:
        inner = g.buffer(-.13, join_style="mitre", quad_segs=3)
        W.plate(g.difference(inner), -.34, -deep + .1, TRIM)
        W.plate(g.buffer(.24, quad_segs=6).difference(g).intersection(shapely.box(x - w, b - w * .56, x + w, b + 1)), .05, 0, TRIM)


def _old_bays(M, S, p, q, y0, y1, n, foot, top, fine=True):
    """A wall of n bays between flat strips, one small window in each."""
    W = Wall(M, S, p, q)
    if W.L < 1.2:
        return W
    b = W.L / n
    tall = top - foot
    lights(W, [(b * (i + .5), min(b * .26, tall * .42, 1.7), foot + tall * .12, top - tall * .1) for i in range(n)] if tall > 1.6 else [], y0, y1, fine=fine)
    for i in range(n + 1):
        x = min(max(b * i, .45), W.L - .45)
        W.box(x - .45, x + .45, y0, y1 - .5, 0, .42, BLANK, top=.3)
    W.ledge(y1, .35, .4)
    if fine:
        for x in np.arange(.5, W.L, 1.3):  # corbels under the eaves
            W.box(x - .13, x + .13, y1 - .65, y1 - .35, 0, .3, TRIM)
    return W


def _old_end(M, S, p, q, eave, ridge, fine, door=True):
    """A gable end of such a church: a door in stepped rings, windows by twos and threes, a small round one under the ridge, flat buttresses with sloping tops."""
    W = Wall(M, S, p, q)
    c, L = W.L / 2, W.L
    dw, dh = min(L * .24, 3.6), min(eave * .30, 6.6)
    H = [(c, dw, -.7, dh)] if door else []
    w = min(L * .105, 1.7)
    a, b = eave * .42, eave * .62
    H += [(c + k * L * .21, w, a, b) for k in (-1, 0, 1)]
    a, b = eave * .70, eave * .92
    H += [(c + k * L * .15, w * .95, a, b) for k in (-1, 1)]
    lights(W, H, S.low, eave, fine=fine)
    for k in range(3 if door else 0):  # rings of the door, each a step farther out
        g = round_(c, dw + .5 * k, -.7, dh + .25 * k)
        W.plate(round_(c, dw + .5 * (k + 1), -.7, dh + .25 * (k + 1)).difference(g).intersection(shapely.box(0, 0, L, eave)), .1 + .16 * k, 0, TRIM if k % 2 else BLANK)
    eye = shapely.Point(c, eave + (ridge - eave) * .34).buffer(L * .075, quad_segs=7)
    g = shapely.Polygon([(-.2, eave), (L + .2, eave), (c, ridge + .9)])
    W.plate(g.difference(eye), 0, -.7, BLANK)
    W.flat(eye, -.6, GLASS)
    W.plate(eye.buffer(.28).difference(eye), .08, 0, TRIM)
    W.plate(g.difference(shapely.Polygon([(.35, eave - .1), (L - .35, eave - .1), (c, ridge + .35)])), .2, -.7, TRIM)  # the coping
    W.ledge(eave * .36, .28, .22)
    W.ledge(eave * .66, .28, .22)
    if door:
        W.flat(round_(c, dw * .98, -.7, dh), -.62, TIMBER)
    for x in (.8, L - .8):
        for y0, y1, z in ((S.low, eave * .36, 1.25), (eave * .36, eave * .86, .85)):
            W.box(x - .75, x + .75, y0, y1, 0, z, BLANK, top=.6)
    o.cross(M, W.P(c, 0, -.3)[::2], S.y + ridge + .8, 1.9, W.d, "latin", ball=False, kind=TRIM)
    return W


def _old_belfry(M, S, t: Tower, y0, y1, fine):
    """A tower with two storeys of round-headed openings two by two, flat strips up its corners, and nothing on its corners."""
    a, b = t.a / 2, t.b / 2
    C = [(t.u - a, t.v - b), (t.u - a, t.v + b), (t.u + a, t.v + b), (t.u + a, t.v - b)]
    k = max(1, round((y1 - y0) / (.72 * t.a)))
    for p, q in zip(C, C[1:] + C[:1]):
        W = Wall(M, S, p, q)
        for i in range(k):
            f, g = y0 + (y1 - y0) * i / k, y0 + (y1 - y0) * (i + 1) / k
            m = 3 if i == k - 1 and W.L > 9 else 2
            w = W.L * (.115 if m == 3 else .13)
            lights(W, [(W.L * (.5 + (j - (m - 1) / 2) * .205), w, f + (g - f) * .22, f + (g - f) * .80) for j in range(m)], f, g, deep=1.0, fine=fine, glass=SHEET)
            W.ledge(g, .35, .35 if i < k - 1 else .55)
        for x in (.7, W.L - .7):
            W.box(x - .7, x + .7, y0, y1 - .6, 0, .4, BLANK, top=.3)


def gablet(W: Wall, x, half, y, rise, z0, z1, leaves=3, bloom=True, open_=True):
    """A steep gable of stone over an opening, a trefoil sunk in it, leaves up its slopes and a flower on its top."""
    g = shapely.Polygon([(x - half, y), (x + half, y), (x, y + rise)])
    t = max(.2, min(half * .13, .38))
    inner = shapely.Polygon([(x - half + t * 2.1, y + t * .4), (x + half - t * 2.1, y + t * .4), (x, y + rise - t * 2.4)])
    W.plate(g.difference(inner), z1, z0, TRIM)
    if open_ and half > .9:
        cut, face = foils(x, y + rise * .30, min(half * .34, rise * .2), 3, math.pi / 2, 3), z1 - .14
        if half > 2 and (leaves > 4 or half > 2.8 and leaves > 1):  # a great one is half openings: a wheel, lights that climb with the slope under it, a clover over it
            r, mid, holes = min(half * .31, rise * .17), y + rise * .44, []
            holes.append(foils(x, mid, r, 6, math.pi / 2, 2))
            step = half * .27
            for u in (np.arange(6) - 2.5) * step:
                hw = step * .36
                top = y + rise * (1 - (abs(u) + hw) / half) - t * 2.6
                top = min(top, mid - math.sqrt(max((r * 1.12) ** 2 - max(abs(u) - hw, 0) ** 2, 0)) - .1) if abs(u) - hw < r * 1.12 else top
                if top - y - t > 2.6 * hw:
                    holes.append(cusped(x + u, hw, y + t * .9, top))
            holes.append(foils(x, y + rise * .70, half * .115, 3, math.pi / 2, 2))
            cut = shapely.union_all(holes).intersection(inner.buffer(-.05))
            eyes = [shapely.Point(x, mid).buffer(r * .24, 2)] + [shapely.Point(x + r * .60 * math.cos(q), mid + r * .60 * math.sin(q)).buffer(r * .25, 2) for q in np.arange(6) * math.pi / 3 + math.pi / 6]
            W.plate(holes[0].buffer(.04).difference(shapely.union_all(eyes)), face - .07, face - .3, TRIM)
        W.plate(inner.difference(cut), face, z0, BLANK)
        if z1 - z0 > .5:  # thick enough for a wall behind it, or one sees the arch and the string course through it
            W.plate(cut.buffer(.05), max(face - .3, z0 + .04), z0, BLANK)
        if half > 2:
            W.plate(cut.buffer(half * .045).difference(cut), face + .09, face - .06, TRIM)
    run = math.hypot(half, rise)
    h = float(np.clip(half * .15, .32, .62))
    n = max(leaves, min(int(run / (h * 2.6)), 7)) if leaves else 0
    for s in (-1, 1):
        for k in np.linspace(.10, .90, n) if n else ():
            c = W.P(x + s * half * (1 - k), 0, (z0 + z1) / 2 if z1 - z0 < 1 else z1 - .3)[::2]
            leaf(W.M, c, W.S.y + y + rise * k, h, W.d * s, half / run)
    if bloom:
        flower(W.M, W.P(x, 0, (z0 + z1) / 2)[::2], W.S.y + y + rise - .1, max(.8, half * .5, rise * .17 if half > 2 else 0))


BUD = ((0, 0, .17), (.34, .10, .12), (.60, .32, .15), (.72, .62, .26), (.42, .86, .03))  # out, up, half its width: a stalk that leans out, a leaf that curls back over it


def leaf(M, c, y, h, way, up=.35):
    """A crocket, plain enough for a thousand of them. It grows square out of the slope: `up` of its way is upward."""
    a = math.sqrt(max(1 - up * up, 0))
    side, P = np.array([-way[1], 0, way[0]]), []
    grow, over = np.array([way[0] * a, up, way[1] * a]), np.array([-way[0] * up, a, -way[1] * up])
    foot = np.array([c[0], y, c[1]]) - grow * h * .12
    path = [foot + (grow * u + over * v) * h for u, v, _ in BUD]
    for i, (_, _, w) in enumerate(BUD):
        on = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        out = np.cross(side, on)
        out /= max(np.linalg.norm(out), 1e-9)
        P.append([path[i] + side * w * h, path[i] + out * w * h * .75, path[i] - side * w * h])  # three-sided
    P = np.array(P)
    P = np.concatenate([P, P[:, :1]], 1)
    mid = np.array(path)[:, None]
    N = P - mid
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    o.sheet(M, P, N, TRIM)


def flower(M, c, y, h):
    """What stands on every point: a stem, a collar, a crown of leaves."""
    o.lathe(M, c, [(h * .11, y), (h * .07, y + h * .3), (h * .26, y + h * .44), (h * .24, y + h * .54), (h * .07, y + h * .6), (h * .15, y + h * .78), (0, y + h)], 7, TRIM, crease=1.3)


def pinnacle(M, S, u, v, w, y, h, shaft=.40, leaves=3, turn=0.0):
    """A shaft with a little gable on every side and a spike with leaves up its edges."""
    c, d = S.w(u, v), np.array([math.cos(turn), math.sin(turn)])
    d = S.e * d[0] + np.array([-S.e[1], S.e[0]]) * d[1]
    y0, y1, y2 = S.y + y, S.y + y + h * shaft, S.y + y + h
    M.box(c, d, (w / 2, w / 2), y0, y1, BLANK)
    M.box(c, d, (w * .60, w * .60), y1 - w * .16, y1, TRIM, under=True)
    for a in range(4):
        t = a * math.pi / 2
        f = d * math.cos(t) + np.array([-d[1], d[0]]) * math.sin(t)
        s = np.array([-f[1], f[0]])
        q = np.array(c) + f * w * .56
        A, B, T = q - s * w * .54, q + s * w * .54, (q[0], y1 + w * .95, q[1])
        quad(M, [(A[0], y1, A[1]), (B[0], y1, B[1]), T], (f[0], 0, f[1]), TRIM)
        for p, m in ((A, -1), (B, 1)):
            quad(M, [(p[0], y1, p[1]), T, (c[0], y1 + w * .95, c[1])], (s[0] * m, .6, s[1] * m), TRIM)
    base = [np.array(c) + d * i * w * .38 + np.array([-d[1], d[0]]) * j * w * .38 for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
    o.tent(M, base, y1 + w * .2, (c[0], y2 - w * .35, c[1]), BLANK)
    for q in base:
        way = (q - np.array(c)) / np.hypot(*(q - np.array(c)))
        for k in np.linspace(.22, .86, leaves) if leaves else ():
            leaf(M, tuple(np.array(c) + (q - np.array(c)) * (1 - k)), y1 + w * .2 + (y2 - y1 - w * .5) * k, w * .24, way)
    flower(M, c, y2 - w * .7, w * .95)


def rail(W: Wall, y, h=1.5, x0=0.0, x1=None, z=0.0, step=.9):
    """A parapet of pierced stone: a row of leaves, or of little arches, between two bars."""
    x1 = W.L if x1 is None else x1
    n = max(1, round((x1 - x0) / step))
    s = (x1 - x0) / n
    if x1 - x0 < .5:
        return
    for i in range(0, n, 12):  # in lengths, or the cutting takes for ever
        k = min(12, n - i)
        g = shapely.box(x0 + s * i, y, x0 + s * (i + k), y + h).difference(shapely.union_all([cusped(x0 + s * (i + j + .5), s * .36, y + h * .16, y + h * .84) for j in range(k)]))
        W.plate(g, z + .11, z - .11, TRIM)
    W.box(x0, x1, y + h, y + h + .16, z - .2, z + .2, TRIM)


def saint(M, c, y, h, way, seed=0, size="t"):
    """A figure: `size` n for one that people stand under, f for one in a gallery, t for the little ones in rows over a door."""
    l = math.hypot(*way)
    o.carved(M, f"{size}{seed % 6}", c, y, (way[0] / l, way[1] / l), (h, h, h))


# ------------------------------------------------------------------------------------------------ the body of the church

def _flyer(M, S, u0, v0, u1, v1, y0, y1, thick=.85, lean=.55):
    """An arch thrown from a pier at (u0, v0) up to the wall at (u1, v1): straight on top, hollow under it."""
    a, b = np.array(S.w(u0, v0)), np.array(S.w(u1, v1))
    L = float(np.hypot(*(b - a)))
    d = (b - a) / L
    s = np.array([-d[1], d[0]])
    X = np.linspace(0, L, 11)
    top = y0 + (y1 - y0) * X / L
    t = X / L  # thinnest at two thirds of the way, and swelling in a curve to where it springs from the pier (a steep one was a plank)
    under = top - .62 - np.where(t < .66, (.7 + lean * .55 * L) * (1 - t / .66) ** 2, (.25 + .05 * L) * ((t - .66) / .34) ** 2)
    P = lambda i, y, k: (float(a[0] + d[0] * X[i] + s[0] * k), S.y + float(y), float(a[1] + d[1] * X[i] + s[1] * k))
    h = thick / 2
    for i in range(len(X) - 1):
        for k in (-1, 1):
            quad(M, [P(i, under[i], k * h), P(i + 1, under[i + 1], k * h), P(i + 1, top[i + 1], k * h), P(i, top[i], k * h)], (s[0] * k, 0, s[1] * k), BLANK)
        quad(M, [P(i, under[i], -h), P(i + 1, under[i + 1], -h), P(i + 1, under[i + 1], h), P(i, under[i], h)], (d[0] * .5, -1, d[1] * .5), BLANK)
    c = h + .14
    quad(M, [P(0, top[0] + .18, -c), P(10, top[10] + .18, -c), P(10, top[10] + .18, c), P(0, top[0] + .18, c)], (0, 1, 0), TRIM)
    for k in (-1, 1):
        quad(M, [P(0, top[0] - .1, k * c), P(10, top[10] - .1, k * c), P(10, top[10] + .18, k * c), P(0, top[0] + .18, k * c)], (s[0] * k, 0, s[1] * k), TRIM)


def _pier(M, S, u, v, way, y1, long=2.9, thick=1.15, fine=True, bare=False):
    """The pier a flyer leans on: three steps up, each with a sloping top, a gable to the street and a pinnacle (`bare`: neither). `way`: outward, in the church's axes."""
    way = np.array(way, float) / math.hypot(*way)
    side = np.array([-way[1], way[0]])
    q = np.array([u, v])
    for k, (y0, yt, reach) in enumerate(((S.low, y1 * .42, long + .9), (y1 * .42, y1 * .76, long + .35), (y1 * .76, y1, long))):
        A, B = q + way * reach - side * thick / 2, q + way * reach + side * thick / 2
        W = Wall(M, S, A, B)
        if W.n @ (S.e * way[0] + np.array([-S.e[1], S.e[0]]) * way[1]) < 0:
            W = Wall(M, S, B, A)
        W.box(0, thick, y0, yt, -reach, 0, BLANK, top=.7 if bare else .0)
        if bare:
            continue
        W.box(-.1, thick + .1, yt - .28, yt, -reach, .14, TRIM, top=.2)
        if fine and yt - max(y0, 0) > 4:
            blind(W, .12, thick - .12, max(y0, 0) + (1.4 if k else 2.6), yt - .8, 0, 9, .09)
        if k == 2 and fine:
            gablet(W, thick / 2, thick * .62, yt, thick * 1.5, -.9, .1, 2)
    if bare:
        return
    p = q + way * (long * .55)
    pinnacle(M, S, p[0], p[1], thick * .92, y1, max(4.5, y1 * .24), leaves=3 if fine else 0, turn=math.atan2(way[1], way[0]))


def _bayed(M, S, p, q, y0, y1, n, w, wy0, wy1, many=2, deep=.75, crown=True, strips=True, gable=0.0, rail_=True, fine=True):
    """A wall of n bays, a window in each."""
    W = Wall(M, S, p, q)
    if W.L < 1.2:
        return W
    b = W.L / n
    w = min(w, b * .82)
    xs = [b * (i + .5) for i in range(n)]
    wins = [lancet(x, w, wy0, wy1) for x in xs] if wy1 > wy0 + 1 else []
    for i in range(n):
        g = shapely.box(b * i, y0, b * (i + 1), y1)
        W.plate(g.difference(wins[i]) if wins else g, 0, 0 if not wins else -deep, BLANK)
        if wins:
            window(W, xs[i], w, wy0, wy1, many, deep, hood=fine, gable=gable)
    if strips:
        for i in range(n + 1):
            x = min(max(b * i, .3), W.L - .3)
            W.box(x - .3, x + .3, y0, y1, 0, .28, BLANK)
    if crown:
        W.ledge(y1, .7, .6)
        if fine:
            for x in np.arange(.5, W.L, 1.05):  # a row of leaves under the ledge
                W.box(x - .2, x + .2, y1 - 1.0, y1 - .7, 0, .26, TRIM)
        if rail_:
            rail(W, y1, 1.35, z=.32, step=1.0 if fine else 3.0)
    return W


def _ring(r, u0, k, a0=-math.pi / 2, a1=math.pi / 2):
    """Corners of a half round of k sides about (u0, 0), from the left hand (v < 0) round the east to the right. As walls run, that is from +v to -v."""
    return [(u0 + r * math.cos(t), r * math.sin(t)) for t in np.linspace(a1, a0, k + 1)]


def body(M, S: Scheme, fine: bool) -> None:
    h, uc, ct, u0 = S.half, S.long, S.cross, S.deep  # (uc: the middle of the apse)
    k = 5 if h < 6.4 else 7  # its sides
    bay = 6.4 if h > 5.8 else 5.6
    nave, choir = (S.steps, S.eave, S.ridge), S.east
    sober = bool(S.style.get("sober"))  # no arch flies there, no parapet is pierced: buttresses close to the wall and a gutter
    for (a, b), (steps, eave, _) in zip([(u0, ct[0] - ct[1]), (ct[0] + ct[1], uc)] if ct else [(u0, uc)], (nave, choir) if ct else (choir,)):
        if b - a < 3:
            continue
        wa, low, inner, high, two, lean, sill = _levels(steps, h)
        n = max(1, round((b - a) / bay))
        old = S.old and (not S.choir or bool(ct) and b < ct[0])
        for s in (1, -1):
            run = lambda v: ((a, v), (b, v)) if s > 0 else ((b, -v), (a, -v))
            if old:
                _old_bays(M, S, *run(h), high - 1, eave, n, sill, eave - .9, fine)
                _old_bays(M, S, *run(wa), S.low, high, n, high * .30, high - 1.0, fine)
                _lean(M, S, a, b, s, wa, h, high, high + min(lean * wa / max(inner, .1), eave - high - 1.2))
                continue
            _bayed(M, S, *run(h), high - 1, eave, n, bay * .66, sill, eave - 1.5, 2, fine=fine, rail_=not sober)
            # aisles, each lower one outside the next
            if two:
                _bayed(M, S, *run(inner), low - .5, high, n, bay * .50, low + 2.4, high - 1.3, 2, .6, fine=fine, rail_=False)
            _bayed(M, S, *run(wa), S.low, low if two else high, n, bay * .62, min(2.6, low * .22), (low if two else high) - 1.5, 3 if two else 2, .7, fine=fine, gable=2.6 if fine and S.style.get("front") != "spire" and not sober else 0, rail_=not sober)
            _lean(M, S, a, b, s, inner, h, high, high + lean)
            if two:
                _deck(M, S, a, b, s, wa, inner, low)
                if sober and ct and a > ct[0]:  # every chapel along the choir has a steep hat of its own
                    for i in range(n):
                        u, l = a + (b - a) * (i + .5) / n, (b - a) / n / 2
                        Q = [(u - l, s * inner), (u + l, s * inner), (u + l, s * (wa + .4)), (u - l, s * (wa + .4))]
                        for g, g1 in zip(Q, Q[1:] + Q[:1]):
                            _slope(M, S, [(g, low + .1), (g1, low + .1), ((u, s * (inner + wa) / 2), low + min(2.3 * l, eave - low - 1))])
            for i in range(n + 1):
                u = a + (b - a) * i / n
                if ct and i in ((n,) if b < ct[0] else (0,)):
                    continue  # there the transept stands
                top = min(eave * .76, high + 6.0)
                if sober:
                    _pier(M, S, u, s * (wa - .9), (0, s), (low if two else high) - .3, 1.7, .95, fine=fine, bare=True)
                    continue
                _pier(M, S, u, s * (wa - 1.2), (0, s), top, fine=fine)
                if S.plain and b < ct[0]:
                    continue  # an old nave with thick walls and no flying arches
                _flyer(M, S, u, s * (wa - .4), u, s * (h + .1), top - 1.0, eave - 2.6)
                if fine and not two and eave - 8.6 > high + 2:
                    _flyer(M, S, u, s * (wa - .4), u, s * (h + .1), top - 5.4, eave - 8.6)
    wa, low, inner, high, two, lean, sill = _levels(S.steps, h)
    for r, top in [(wa, low)] + ([(inner, high)] if two else []):  # aisles broader than the front end in a wall of their own
        if r > S.wide + .3:
            for p, q in (((u0, -r), (u0, -S.wide + .5)), ((u0, S.wide - .5), (u0, r))):
                W = Wall(M, S, p, q)
                W.plate(shapely.box(0, S.low, r - S.wide + .5, top + (0 if r == wa and two else lean * .3)), 0, -.7, BLANK)
    if S.square:
        return _flat_east(M, S, fine)
    if S.old and not S.choir:
        return _old_apse(M, S, fine)
    # the apse, and round it the ambulatory and what lies beyond
    steps, eave, _ = choir
    wa, low, inner, high, two, lean, sill = _levels(steps, h)
    P = _ring(h, uc, k)
    for p, q in zip(P, P[1:]):
        _bayed(M, S, p, q, high - 1, eave, 1, 9, sill, eave - 1.5, 2, fine=fine, rail_=not sober)
    m = k + 2 if inner < 14 else k + 4
    m = m if fine else k
    for r, y0, y1, ys, many in ([(inner, low - .5, high, low + 2.4, 2)] if two else []) + [(wa, S.low, low if two else high, 2.6, 2)]:
        Q = _ring(r, uc, m)
        for p, q in zip(Q, Q[1:]):
            _bayed(M, S, p, q, y0, y1, 1, 5.2, ys, y1 - 1.5, many, .7, fine=fine, rail_=(not two or r == wa) and not sober)
    A, B = _ring(inner + .4, uc, m), _ring(h, uc, m)
    for (a, b), (c, d) in zip(zip(A, A[1:]), zip(B, B[1:])):
        _slope(M, S, [(a, high + .1), (b, high + .1), (d, high + lean), (c, high + lean)])
    if two:
        A, B = _ring(wa, uc, m), _ring(inner, uc, m)
        for (a, b), (c, d) in zip(zip(A, A[1:]), zip(B, B[1:])):
            _slope(M, S, [(a, low), (b, low), (d, low + .6), (c, low + .6)], LEVEL)
    top = min(eave * .76, high + 6.0)
    ways = np.linspace(math.pi / 2, -math.pi / 2, k + 1)[1:-1]
    for t in ways:
        c, s = math.cos(t), math.sin(t)
        if sober:
            if not S.chapels:
                _pier(M, S, uc + (wa - .9) * c, (wa - .9) * s, (c, s), (low if two else high) - .3, 1.7, .95, fine=fine, bare=True)
            continue
        r = wa - 1.2 if not S.chapels else inner + 1.0
        _pier(M, S, uc + r * c, r * s, (c, s), top, fine=fine)
        _flyer(M, S, uc + (r + .8) * c, (r + .8) * s, uc + h * .99 * c, h * .99 * s, top - 1.0, eave - 2.6)
    for u, v, r, y in S.chapels:
        t = math.atan2(v, u - uc)
        Q = [(u + r * math.cos(a), v + r * math.sin(a)) for a in np.linspace(t + 2.1, t - 2.1, 8)]
        for p, q in zip(Q, Q[1:]):
            _bayed(M, S, p, q, S.low, y, 1, 3.0, 3.0, y - 1.6, 2, .5, fine=fine, rail_=False)
        apex = (u, v)
        for p, q in zip(Q, Q[1:]):
            _slope(M, S, [(p, y), (q, y), (apex, y + r * (2.6 if sober else .9))])


def _old_apse(M, S, fine):
    """A half round lower than the choir, under half a cone, one window to a side, and a small one to each aisle."""
    h, uc = S.half, S.long
    wa, low, inner, high, *_ = _levels(S.steps, h)
    x1 = uc + (wa - h) * .3
    for s in (1, -1):  # the choir's last stretch, and its gable over the apse
        run = lambda v: ((uc, v), (x1, v)) if s > 0 else ((x1, -v), (uc, -v))
        _old_bays(M, S, *run(h), S.low, S.eave, 1, 0, 0, fine)
    W = Wall(M, S, (x1, h), (x1, -h))
    W.plate(shapely.Polygon([(0, S.low), (W.L, S.low), (W.L, S.eave), (W.L / 2, S.ridge + .6), (0, S.eave)]), 0, -.7, BLANK)
    for v, q, y in ((0.0, h - .6, S.eave * .80), ((h + wa) / 2, (wa - h) / 2 - .2, high * .86), (-(h + wa) / 2, (wa - h) / 2 - .2, high * .86)):
        u = x1 if not v else uc
        R = [(a, v + b) for a, b in _ring(q, u, 7 if not v else 5)]
        if v:
            _old_bays(M, S, *(((uc, wa), (uc, h)) if v > 0 else ((uc, -h), (uc, -wa))), S.low, high, 1, 0, 0, False)
        for a, b in zip(R, R[1:]):
            _old_bays(M, S, a, b, S.low, y, 1, y * .38, y * .80, fine)
            _slope(M, S, [(a, y + .1), (b, y + .1), ((u, v), y + q * .75)])


def _levels(steps: list, h: float) -> tuple:
    """Outer aisle and its height, inner aisle and its height, whether they are two, how far the aisle's roof climbs up the nave's wall, and where the high windows begin."""
    (wa, low), (inner, high) = steps[0], steps[-1]
    lean = min(3.2, (inner - h) * .42)
    return wa, low, inner, high, len(steps) > 1, lean, high + lean + .5


def _flat_east(M, S, fine):
    """A choir that ends in one straight wall: a window as broad as the choir, a gable, a pier at every corner."""
    (steps, eave, ridge), u, h = S.east, S.long, S.half
    wa, high = steps[0][0], steps[-1][1]
    W = Wall(M, S, (u, h), (u, -h))
    big = (h, 1.62 * h, eave * .14, eave + (ridge - eave) * .16)
    face = shapely.Polygon([(0, S.low), (2 * h, S.low), (2 * h, eave), (h, ridge + 1.2), (0, eave)])
    W.plate(face.difference(lancet(*big, 12)), 0, -1.0, BLANK)
    window(W, *big, many=6, deep=1.0)
    for x in np.linspace(.04, .94, 12) if fine else ():
        for k in (-1, 1):
            leaf(M, W.P(h + k * h * (1 - x), 0, -.2)[::2], S.y + eave + (ridge + 1.2 - eave) * x, .7, W.d * k)
    flower(M, W.P(h, 0, -.3)[::2], S.y + ridge + 1, 2.4)
    for s in (1, -1):
        p, q = ((u, s * wa), (u, s * h)) if s > 0 else ((u, s * h), (u, s * wa))
        _bayed(M, S, p, q, S.low, high, max(1, round((wa - h) / 7)), 3.6, high * .2, high - 1.6, 3, .8, fine=fine)
        for v in (h, wa):
            top = eave if v == h else high
            _pier(M, S, u - 1.6, s * v, (1, 0), top, 2.6, fine=fine)


def _slope(M, S, pts, kind=PITCHED):
    q = [(*S.w(*p), S.y + y) for p, y in pts]
    quad(M, [(a, y, b) for a, b, y in q], (0, 1, 0), kind)


def _lean(M, S, a, b, s, v0, v1, y0, y1):
    """A lean-to roof of lead along an aisle."""
    _slope(M, S, [((a, s * (v0 + .4)), y0 + .1), ((b, s * (v0 + .4)), y0 + .1), ((b, s * v1), y1), ((a, s * v1), y1)])


def _deck(M, S, a, b, s, v0, v1, y):
    _slope(M, S, [((a, s * v0), y + .02), ((b, s * v0), y + .02), ((b, s * v1), y + .3), ((a, s * v1), y + .3)], LEVEL)


def roofs(M, S: Scheme, fine: bool) -> None:
    """The great roof over nave, choir and transept: rolls of lead down the slopes, a crest along the ridge."""
    h, y0, y1, uc = S.half + .45, S.eave + .2, S.ridge, S.long
    over = S.deep - (2 if S.towers else 0) if not S.old else .4
    e0, e1 = S.east[1] + .2, S.east[2]
    mid = S.cross[0] if S.cross else uc
    for s in (1, -1):
        for a, b, lo, hi in ((over, mid, y0, y1), (mid, uc, e0, e1)):
            if b > a:
                _slope(M, S, [((a, s * h), lo), ((b, s * h), lo), ((b, 0), hi), ((a, 0), hi)])
    if e1 > y1 + 1:  # the higher choir looks out over the nave's roof
        W = Wall(M, S, (mid, -h), (mid, h))
        W.flat(shapely.Polygon([(0, S.eave - 3), (2 * h, S.eave - 3), (2 * h, e0), (h, e1), (0, e0)]), 0, BLANK)
    G = Wall(M, S, (over, -h), (over, h))
    G.flat(shapely.Polygon([(0, y0 - 3), (2 * h, y0 - 3), (2 * h, y0), (h, y1), (0, y0)]), 0, BLANK)
    k = 5 if S.half < 6.4 else 7
    P = _ring(h, uc, k) if not S.square else []
    if S.old and not S.choir and P:  # (a gable stands there)
        P, x1 = [], uc + (S.steps[-1][0] - S.half) * .3
        for s in (1, -1):
            _slope(M, S, [((uc, s * h), e0), ((x1, s * h), e0), ((x1, 0), e1), ((uc, 0), e1)])
    for p, q in zip(P, P[1:]):
        _slope(M, S, [(p, e0), (q, e0), ((uc, 0), e1)])
    lines = [((over, 0), (mid, 0), y1)] + ([((mid, 0), (uc, 0), e1)] if uc > mid + 1 else [])
    if S.cross:
        u, w, l0, l1 = S.cross
        w += .45
        for s in (1, -1):
            _slope(M, S, [((u + s * w, -l0 + .7), y0), ((u + s * w, l1 - .7), y0), ((u, l1 - .7), y1), ((u, -l0 + .7), y1)])
        lines.append(((u, -l0 + .7), (u, l1 - .7), y1))
    if fine and not S.old and not S.style.get("sober"):  # (a crest of lead)
        with wearing(M, IRON=(K.METAL, S.style.get("lead", "#7c8387"), 0)):
            for a, b, y1 in lines:
                A, B = np.array(S.w(*a)), np.array(S.w(*b))
                L = float(np.hypot(*(B - A)))
                M.bar((A[0], S.y + y1, A[1]), (B[0], S.y + y1, B[1]), .34, .3, K.BOX, IRON)
                for x in np.arange(1, L, 1.1):
                    c = A + (B - A) * x / L
                    M.bar((c[0], S.y + y1, c[1]), (c[0], S.y + y1 + .95, c[1]), .09, None, K.BOX, IRON)
                    M.bar((c[0] - (B - A)[0] / L * .22, S.y + y1 + .62, c[1] - (B - A)[1] / L * .22), (c[0] + (B - A)[0] / L * .22, S.y + y1 + .62, c[1] + (B - A)[1] / L * .22), .09, None, K.BOX, IRON)


def rose(W: Wall, x, y, r, deep=.9, petals=12, glass=GLASS, fine=True, eyes=False):
    """A rose window: a ring of petals about an eye, twice as many outside it, and small leaves where they meet the rim. The wall must be open there.
    `eyes`: a small rose over each petal in place of the two lights."""
    seg = 12 if fine else 6
    disc = shapely.Point(x, y).buffer(r, quad_segs=seg)
    W.flat(disc, -deep + .02, glass)
    holes = [foils(x, y, r * .15, 6, 0, 2)]
    ray = lambda a, r0, r1, w0, w1: shapely.Polygon([(x + r0 * math.cos(a) - w0 * math.sin(a), y + r0 * math.sin(a) + w0 * math.cos(a)), (x + r0 * math.cos(a) + w0 * math.sin(a), y + r0 * math.sin(a) - w0 * math.cos(a)),
                                                     (x + r1 * math.cos(a) + w1 * math.sin(a), y + r1 * math.sin(a) - w1 * math.cos(a)), (x + r1 * math.cos(a) - w1 * math.sin(a), y + r1 * math.sin(a) + w1 * math.cos(a))])
    at = lambda a, q: (x + r * q * math.cos(a), y + r * q * math.sin(a))
    step = 2 * math.pi / petals
    for i in range(petals):
        a = i * step
        # a petal, drawn out from the eye to a round head
        w1 = r * .45 * math.sin(step / 2) - r * .012
        holes.append(shapely.union_all([ray(a, r * .20, r * .45, r * .20 * math.sin(step / 2) - r * .012, w1), shapely.Point(*at(a, .45)).buffer(w1, quad_segs=4), shapely.Point(*at(a, .20)).buffer(r * .03, quad_segs=2)]))
        if fine:  # three leaves in the corner between two heads
            holes.append(foils(*at(a + step / 2, .565), r * .052, 3, a + step / 2, 2))
        if eyes:
            holes.append(foils(*at(a, .765), r * .098, 8 if fine else 6, a, 2))
        for k in () if eyes else (.25, .75):  # and over it two lights side by side, each under a head of three leaves
            t = a + k * step
            w = r * .80 * math.sin(step / 4) - r * .014
            head = foils(*at(t, .80), w * 1.04, 3, t, 2) if fine else shapely.Point(*at(t, .80)).buffer(w, quad_segs=3)
            holes.append(shapely.union_all([ray(t, r * .655, r * .80, r * .655 * math.sin(step / 4) - r * .014, w * .86), head]))
    holes += [foils(*at((i + .5) * step, .88), r * .055, 4, (i + .5) * step, 2) if eyes else shapely.Point(*at(i * step, .925)).buffer(r * .045, quad_segs=2) for i in range(petals)]
    since = len(W.M.P)
    W.plate(disc.difference(shapely.union_all(holes)), -deep + .42, -deep + .04, TRIM)
    if hasattr(W.M, "F"):  # one tone all over: told corner by corner what lies over it, a wheel of stone becomes a chessboard
        W.M.F[since:] = [soot.CODE - 5.0] * (len(W.M.P) - since)
    for k, (r0, r1, z) in enumerate(((1.0, 1.05, -.5), (1.05, 1.10, -.25), (1.10, 1.17, .12))):
        W.plate(shapely.Point(x, y).buffer(r * r1, quad_segs=seg).difference(shapely.Point(x, y).buffer(r * r0, quad_segs=seg)), z, -deep, TRIM)


def portal(W: Wall, x, w, y1, deep=3.0, gable=0.0, fine=True, seed=0, side=False):
    """A great door: rings of stone stepping back into the wall, a figure on every jamb, a tympanum in bands, two leaves about a post.
    The wall must be open from the ground to y1, w broad; what is told here fills that. `side`: one of the lesser doors, told with fewer triangles."""
    steps = 6 if fine else 3
    door = w * .52
    dy = y1 - (w - door) * .46
    G = [lancet(x, w - (w - door) * i / steps, -.6, y1 - (y1 - dy) * i / steps, 9) for i in range(steps + 1)]
    for i in range(steps):
        z = -deep * (i + .35) / steps
        W.plate(G[i].difference(G[i + 1]), z, z - deep / steps, TRIM)
        if fine:  # a roll on the edge of each ring
            W.plate(rib(G[i + 1], .10).intersection(G[i]), z + .10, z, BLANK)
            mid = G[i].buffer(-(w - door) / steps * .24, join_style="mitre", quad_segs=2)  # and a row of little figures under canopies, that shows as a row of buds
            arch = max(shapely.get_parts(mid.exterior.intersection(shapely.box(x - w, y1 - w * .98, x + w, y1 + 9))) if mid.geom_type == "Polygon" else [shapely.Point(x, 0)], key=lambda q: q.length)
            for k in range(int(arch.length / .62)):
                p = arch.interpolate((k + .5) * .62)
                A, n_ = W.P(p.x, p.y, z + .02), W.n
                o.lathe(W.M, (A[0] + n_[0] * .05, A[2] + n_[1] * .05), [(.12, A[1] - .24), (.09, A[1] + .02), (.13, A[1] + .12), (0, A[1] + .27)], 5, TRIM, crease=1.2)
    head = dy - min(door * .95, (dy + .6) * .8)
    lintel = max(head - .3, 3.8)
    field_ = G[-1].intersection(shapely.box(x - w, lintel, x + w, y1))
    W.flat(field_, -deep, BLANK)
    bands = [lintel, lintel + (dy - lintel) * .30, lintel + (dy - lintel) * .58]
    for b in bands:
        W.plate(G[-1].intersection(shapely.box(x - w, b - .16, x + w, b + .16)), -deep + .26, -deep, TRIM)
    leafs = G[-1].intersection(shapely.box(x - w, -.6, x + w, lintel - .16))
    W.flat(leafs, -deep - .12, TIMBER)
    W.box(x - .32, x + .32, -.6, lintel, -deep - .1, -deep + .5, TRIM)
    with wearing(W.M, IRON=(K.METAL, "#2a2723", 0)):  # hinges like branches, and the boards between
        for s in (-1, 1):
            for yy in np.linspace(1.0, lintel - 1.0, 4):
                W.box(x + s * (door * .28) - door * .17, x + s * (door * .28) + door * .17, yy - .06, yy + .06, -deep - .12, -deep - .05, IRON)
    if fine:
        S, M = W.S, W.M
        rng = np.random.default_rng(seed + 5)
        for b, t, n in ((bands[0], bands[1], 9), (bands[1], bands[2], 7), (bands[2], dy, 3)):
            tall = (t - b) * .80 if n > 3 else (dy - b) * .72
            half = (lancet(x, door, -.6, dy, 9).intersection(shapely.LineString([(x - w, b + tall * .8), (x + w, b + tall * .8)])).length or door * .4) / 2
            for q in np.linspace(-half + tall * .22, half - tall * .22, n):
                saint(M, W.P(x + q, 0, -deep + .12)[::2], S.y + b + .16, tall * (1.12 if n == 3 and abs(q) < .1 else 1) * rng.uniform(.92, 1), W.n, int(rng.integers(0, 6)))
        saint(M, W.P(x, 0, -deep + .72)[::2], S.y + 1.7, lintel * .45, W.n, 1, "f" if side else "n")
        for i in range(steps - 1):  # a saint on every jamb, under a canopy
            z = -deep * (i + 1.0) / steps
            for s in (-1, 1):
                q = x + s * (w / 2 - (w - door) / 2 * (i + .5) / steps)
                c = W.P(q, 0, z + .28)[::2]
                way = W.n - W.d * s * .8
                o.lathe(M, c, [(.24, S.y - .5), (.24, S.y + 1.7), (.34, S.y + 1.9), (.30, S.y + 2.05)], 6, TRIM)
                saint(M, c, S.y + 2.05, min(lintel * .52, 3.0), way, i * 2 + (s > 0) + seed, "t" if side else "f")
                o.lathe(M, c, [(.2, S.y + lintel * 1.02), (.42, S.y + lintel * 1.06), (.42, S.y + lintel * 1.16), (.2, S.y + lintel * 1.2), (0, S.y + lintel * 1.42)], 6, TRIM)
    W.plate(rib(lancet(x, w, -.6, y1, 9), .4).intersection(shapely.box(x - w, y1 - w, x + w, y1 + 2)), .3, 0, TRIM)
    if gable:
        # it springs where the arch does and rides over it: on a level beam across the arch's top it looked like a hat laid on a box
        half, foot, top, base = w * .62, y1 - w * .80, y1 - w * .18 + gable, y1 + .25
        slim = half * (top - base) / (top - foot)
        side_ = shapely.Polygon([(x - half, foot), (x + half, foot), (x + slim, base), (x - slim, base)])
        arch, t = lancet(x, w * 1.01, -.6, y1, 9), max(.2, min(half * .13, .38))
        W.plate(side_.difference(arch), .96, 0, BLANK)
        W.plate(shapely.union_all([shapely.LineString([(x + k * half, foot), (x + k * slim, base)]).buffer(t, cap_style="flat", single_sided=True) if k < 0 else shapely.LineString([(x + slim, base), (x + half, foot)]).buffer(t, cap_style="flat", single_sided=True) for k in (-1, 1)]).buffer(0).intersection(side_.buffer(.02)).difference(arch), 1.1, .9, TRIM)
        W.plate(rib(arch, .26).intersection(shapely.box(x - w, foot, x + w, y1 + 2)).intersection(side_.buffer(.02)), 1.08, .9, TRIM)
        gablet(W, x, slim, base, top - base, 0, 1.1, 6)


def arcade(W: Wall, y0, y1, step, z=0.0, back=1.2, x0=0.0, x1=None, figures=0.0, wall=True, bar=.16):
    """A gallery of slender arches on shafts, open to the shade behind; `figures` high statues stand in it."""
    x1 = W.L if x1 is None else x1
    n = max(1, round((x1 - x0) / step))
    s = (x1 - x0) / n
    for i in range(0, n, 8):
        k = min(8, n - i)
        g = shapely.box(x0 + s * i, y0, x0 + s * (i + k), y1).difference(shapely.union_all([cusped(x0 + s * (i + j + .5), s / 2 - bar, y0 - .05, y1 - .35) for j in range(k)]))
        W.plate(g, z, z - .32, TRIM)
    if wall:
        W.flat(shapely.box(x0, y0, x1, y1), z - back, BLANK)
        quad(W.M, [W.P(x0, y0, z - back), W.P(x1, y0, z - back), W.P(x1, y0, z), W.P(x0, y0, z)], (0, 1, 0), LEVEL)
    if figures:
        for i in range(n):
            saint(W.M, W.P(x0 + s * (i + .5), 0, z - back * .42)[::2], W.S.y + y0, figures, W.n, (i * 5) % 6, "f")


def _belfry(M, S, t: Tower, y0, y1, fine, flat, two=False):
    """The open top of a tower: two tall lights to a side with sloping boards in them, a pier at every corner. `two`: also in England, over the crossing."""
    a, b = t.a / 2, t.b / 2
    C = [(t.u - a, t.v - b), (t.u - a, t.v + b), (t.u + a, t.v + b), (t.u + a, t.v - b)]
    h = y1 - y0
    for p, q in zip(C, C[1:] + C[:1]):
        W = Wall(M, S, p, q)
        w = W.L * (.23 if flat else .25)
        g = shapely.box(0, y0, W.L, y1)
        one = bool(S.style.get("single"))  # one great window to a side, under a gable as high as the storey lets it
        english = bool(S.style.get("english"))  # one broad window with boards in it, and no gable
        lit = [(W.L * .30, W.L * .25), (W.L * .70, W.L * .25)] if english and two else [(W.L / 2, W.L * .44)] if english else [(W.L / 2, W.L * .31)] if one else [(W.L * (.5 - .155), w), (W.L * (.5 + .155), w)]
        top = y1 - h * (.19 if one else .12)
        for x, ww in lit:
            g = g.difference(lancet(x, ww, y0 + h * .07, top, 9))
        W.plate(g, 0, -1.3, BLANK)
        for x, ww in lit:
            L = lancet(x, ww, y0 + h * .07, top, 9)
            for k in range(3 if fine else 1):  # rings that step back
                A, B = L.buffer(-.17 * k, join_style="mitre", quad_segs=2), L.buffer(-.17 * (k + 1), join_style="mitre", quad_segs=2)
                W.plate(A.difference(B).intersection(shapely.box(x - ww, y0 + h * .07, x + ww, y1)), -.28 * (k + 1), -.28 * (k + 2), TRIM)
            W.plate(rib(L, .3).intersection(shapely.box(x - ww, top - ww * 1.1, x + ww, y1)), .22, 0, TRIM)
            W.flat(L, -1.95, SHEET)
            if english:
                W.plate(tracery(x, ww, y0 + h * .07, top, 2 if two else 3, .22 if two else .3), -.6, -1.0, TRIM)
            elif one:
                W.plate(tracery(x, ww, y0 + h * .07, top, 2, .3), -.75, -1.15, TRIM)
                gablet(W, x, ww * .66, top - ww * .62, min(ww * 1.75, y1 - top + ww * .5), .2, .75, 5 if fine else 0)
            with wearing(M, TIMBER=(K.SLATE, "#5d5f60", .5)):
                for yy in np.arange(y0 + h * .09, top - ww * .5, 1.15 if fine else 3.0):
                    quad(M, [W.P(x - ww / 2, yy + .8, -1.7), W.P(x + ww / 2, yy + .8, -1.7), W.P(x + ww / 2, yy, -.95), W.P(x - ww / 2, yy, -.95)], (W.n[0], .8, W.n[1]), TIMBER)
            if fine and not one and not english:
                o.lathe(M, W.P(x, 0, -.8)[::2], [(.16, S.y + y0 + h * .07), (.16, S.y + top - ww * .9)], 8, TRIM)
        if fine and not flat and W.L > 13:
            for x0, x1 in ((2.1, W.L / 2 - .7), (W.L / 2 + .7, W.L - 2.1)):
                clad(W, x0, x1, y0 + h * .04, y1 - 1.3, [(x - ww / 2 - .4, x + ww / 2 + .4, y0 + h * .05, top + .5) for x, ww in lit], 0, .95)
        for x in ((0.0, 1.9), (W.L - 1.9, W.L), *(() if one or english else ((W.L / 2 - .5, W.L / 2 + .5),))):  # the corner piers, and one between the lights
            thick = .9 if x[1] - x[0] > 1.5 else .55
            for lo, hi, out in ((0, .46, 1.25), (.46, .78, .9), (.78, 1, .55)):  # it steps back on its way up, a sloping stone on every step (leaves grow on slopes, and on no upright edge)
                W.box(x[0], x[1], y0 + (y1 - .8 - y0) * lo, y0 + (y1 - .8 - y0) * hi, 0, thick * out, BLANK, top=.6)
        W.ledge(y1, 1.0, 1.1)
        if english:  # a pierced battlement
            rail(W, y1, 1.3, z=.7, step=1.1 if fine else 3)
            n = max(2, round(W.L / 2.6))
            for i in range(n):
                W.box(W.L * (i + .22) / n, W.L * (i + .78) / n, y1 + 1.4, y1 + 2.7, .5, .9, TRIM, top=.15)
        elif not S.style.get("bell"):
            rail(W, y1, 1.9, z=.7, step=1.1 if fine else 3)
        if fine:  # beasts that throw the rain off
            for x in (.6, W.L - .6):
                q = W.P(x, 0, .7)[::2]
                for a, b, w in (((.6, -.75), (1.5, -.35), .42), ((1.4, -.4), (2.05, -.2), .30), ((2.0, -.28), (2.3, -.42), .36)):  # haunches, neck and head
                    A, B = W.P(x, y1 + a[1], a[0]), W.P(x, y1 + b[1], b[0])
                    M.bar(A, B, w, w * 1.15, K.BOX, TRIM)


def tower(M, S, t: Tower, y0, fine, crossing=False):
    flat = S.style.get("front") == "tier"
    spire = t.tip > t.top + 8
    lead = (K.METAL, S.style.get("lead", "#7c8387"), 0)
    a, b = t.a / 2, t.b / 2
    royal = bool(S.style.get("royal")) and spire
    lace = royal and t.top - y0 > 18  # the taller of Chartres's two got its upper half four centuries later: an octagon like lace on the old square tower, and a thin spire
    if lace:
        h = .62 * (t.tip - y0)
        t = replace(t, top=y0 + .46 * h, drum=.54 * h)
    elif royal and t.top < y0 + 6:  # the plain one: an open storey as broad as its foot, an eight-sided one, and a bare spire on that
        up = .33 * (t.tip - y0) / 2
        t = replace(t, top=y0 + up, drum=up)
    if (S.old or royal) and t.top > y0:
        _old_belfry(M, S, t, y0, t.top, fine)
    elif t.top - y0 > 9:
        k = max(1, round((t.top - y0) / (2.1 * max(t.a, t.b) * (1.4 if flat else .8 if S.style.get("royal") else 1))))
        for i in range(k):
            _belfry(M, S, t, y0 + (t.top - y0) * i / k, y0 + (t.top - y0) * (i + 1) / k, fine, flat, crossing)
    elif t.top > y0:
        M.box(S.w(t.u, t.v), S.e, (a, b), S.y + y0, S.y + t.top, BLANK)
    C = [(t.u - a, t.v - b), (t.u - a, t.v + b), (t.u + a, t.v + b), (t.u + a, t.v - b)]
    with wearing(M, LEVEL=lead, PITCHED=lead):
        _slope(M, S, [(p, t.top + .1) for p in C], LEVEL)
        if not spire:
            _slope(M, S, [(C[0], t.top + .2), (C[1], t.top + .2), ((t.u, t.v), t.top + 2.2)], PITCHED)
            _slope(M, S, [(C[1], t.top + .2), (C[2], t.top + .2), ((t.u, t.v), t.top + 2.2)], PITCHED)
            _slope(M, S, [(C[2], t.top + .2), (C[3], t.top + .2), ((t.u, t.v), t.top + 2.2)], PITCHED)
            _slope(M, S, [(C[3], t.top + .2), (C[0], t.top + .2), ((t.u, t.v), t.top + 2.2)], PITCHED)
    if not flat and not S.old and not (crossing and S.style.get("name") == "York Minster"):  # (whose great tower ends in a battlement and nothing else)
        tall_ = float(np.clip(.6 * (t.drum or 0), 8, 13))
        for p in C:
            pinnacle(M, S, t.u + (p[0] - t.u) * .92, t.v + (p[1] - t.v) * .92, 1.9, t.top, (tall_ if lace else 5) if royal else max(8, (t.tip - t.top) * .28) if spire else 8.5, leaves=5 if fine else 0)
            if spire and not royal and fine and min(t.a, t.b) > 11:  # a cluster of five, not one needle with the sky about it
                for du, dv in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
                    pinnacle(M, S, t.u + (p[0] - t.u) * .92 + 1.25 * du, t.v + (p[1] - t.v) * .92 + 1.25 * dv, .95, t.top, max(8, (t.tip - t.top) * .28) * .62, shaft=.55, leaves=0)
            if lace:  # and arches as thin as ribs lean from there on the octagon
                _flyer(M, S, t.u + (p[0] - t.u) * .92, t.v + (p[1] - t.v) * .92, t.u + (p[0] - t.u) * .50, t.v + (p[1] - t.v) * .50, t.top + tall_ * .30, t.top + tall_ * .30 + .3 * math.hypot(a, b), .4, .3)
    if spire:
        r = min(a, b) * (.80 if lace else .94)
        openwork(M, S, t.u, t.v, r, t.top, t.drum or min((t.tip - t.top) * .22, 16), t.tip, fine, leaves=lace or not royal, tracing=lace, broad=.54 if lace else .56,
                 holes=S.style.get("name") == "Cologne", scales=S.style.get("scales", "#6d6a63") if royal and not lace else None, tiers=2 if lace else 1)


def openwork(M, S, u, v, r, top, drum, tip, fine, leaves=True, tracing=False, broad=.56, holes=False, scales=None, tiers=1) -> None:
    """Eight sides of tall open arches, a gable over each, and on them a spire of stone with holes cut in it like leaves. `tiers` 2: a second, narrower ring of arches on the first."""
    if tiers > 1:
        low = drum * .56
        openwork(M, S, u, v, r, top, low, None, fine, leaves, tracing, broad)
        for k in np.arange(8) * math.pi / 4 + math.pi / 8 if fine else ():
            pinnacle(M, S, u + r * .95 * math.cos(k), v + r * .95 * math.sin(k), 1.0, top + low - .6, drum * .3, leaves=3)
        return openwork(M, S, u, v, r * .78, top + low, drum - low, tip, fine, leaves, tracing, max(broad, .68), holes, scales)
    ring = [(u + r * math.cos(k), v + r * math.sin(k)) for k in np.arange(8) * math.pi / 4 + math.pi / 8][::-1]
    for p, q in zip(ring, ring[1:] + ring[:1]):
        W = Wall(M, S, p, q)
        g = shapely.box(0, top, W.L, top + drum)
        L = lancet(W.L / 2, W.L * broad, top + 1, top + drum - 1.2)
        W.plate(g.difference(L), 0, -.8, BLANK)
        if fine and (W.L > 6 or tracing):  # tracery with nothing but air behind it
            W.plate(tracery(W.L / 2, W.L * broad, top + 1, top + drum - 1.2, 2), -.3, -.7, TRIM)
            Wall(M, S, q, p).flat(g.difference(L), .8, BLANK)  # and the inside of the far wall
        else:
            W.flat(L, -1.2, SHEET)
        gablet(W, W.L / 2, W.L * .5, top + drum - 1.2, W.L * 1.05, 0, .35, 4 if fine else 0)
    up = top + drum
    if tip is None:
        return
    apex = (*S.w(u, v), 0)
    for p, q in zip(ring, ring[1:] + ring[:1]):  # eight sides of stone, holes like leaves cut in them, and leaves up every edge
        A, B = np.array(S.w(*p)), np.array(S.w(*q))
        T = np.array([apex[0], S.y + tip, apex[1]])
        a3, b3 = np.array([A[0], S.y + up, A[1]]), np.array([B[0], S.y + up, B[1]])
        m = (a3 + b3) / 2
        X, Yv = (b3 - a3) / np.linalg.norm(b3 - a3), (T - m) / np.linalg.norm(T - m)
        Z = np.cross(Yv, X)
        Z = Z if Z @ (m - np.array([apex[0], m[1], apex[1]])) > 0 else -Z
        wide, long = float(np.linalg.norm(b3 - a3)), float(np.linalg.norm(T - m))
        P = lambda x, y, z: tuple((m + X * x + Yv * y + Z * z).tolist())
        g = shapely.Polygon([(-wide / 2, 0), (wide / 2, 0), (0, long)])
        if holes and fine:
            g = g.difference(shapely.union_all([foils(0, long * f, wide * (1 - f) * .33, 4, math.pi / 4, 2) for f in np.linspace(.05, .72, 9)]))
        with wearing(M, BLANK=(K.STONE, scales, 0)) if scales else nullcontext():  # the plain one is laid in scales that have gone dark
            pierced(M, P, tuple(Z.tolist()), g, 0, -.4, BLANK)
        for f in np.linspace(.04, .93, 16 if fine and leaves else 0):
            c = a3 + (T - a3) * f
            w = np.array([c[0] - apex[0], c[2] - apex[1]])
            leaf(M, (c[0], c[2]), c[1], max(.4, r * .2 * (1 - f * .6)), w / max(np.hypot(*w), 1e-6))
    flower(M, S.w(u, v), S.y + tip - 1.5, 4.0)


def bell(M, S: Scheme, fine: bool) -> None:
    """One great square tower to the west: a door and a tall window under it, buttresses at its corners that step back, open lights at its top, and often no spire, for the money ran out."""
    t = S.style["bell"]
    a, b, mid = t.a / 2, t.b / 2, S.eave * .98
    C = [(t.u - a, t.v - b), (t.u - a, t.v + b), (t.u + a, t.v + b), (t.u + a, t.v - b)]
    for i, (p, q) in enumerate(zip(C, C[1:] + C[:1])):
        W = Wall(M, S, p, q)
        door = [(W.L / 2, W.L * .30, -.7, mid * .30)] if i == 0 else []
        lit = [(W.L / 2, W.L * .34, mid * .42, mid * .90)] if i == 0 else [(W.L / 2, W.L * .20, mid * .55, mid * .90)] if i != 2 else []
        W.plate(shapely.box(0, S.low, W.L, mid).difference(shapely.union_all([lancet(*k) for k in door + lit]) if door + lit else shapely.Point(0, 0)), 0, -1.2, BLANK)
        for x, w, y0, y1 in door:
            portal(W, x, w, y1, 1.8, 0, fine, 3, side=True)
        for k in lit:
            window(W, *k, many=4 if i == 0 else 2, deep=.9, hood=fine)
        W.ledge(mid * .36, .4, .5)
        W.ledge(mid, .6, .7)
        for x in (0.0, W.L - 2.1):
            for lo, hi, z in ((S.low, mid * .5, 2.3), (mid * .5, mid + .5, 1.7)):
                W.box(x, x + 2.1, lo, hi, 0, z, BLANK, top=.8)
    with wearing(M, LEVEL=(K.METAL, S.style.get("lead", "#7c8387"), 0)):
        _slope(M, S, [(p, t.top - .4) for p in C], LEVEL)
    _belfry(M, S, t, mid, t.top, fine, False)


def front(M, S: Scheme, fine: bool) -> None:
    """The west front, storey by storey."""
    st = S.style
    if st.get("bell"):
        return bell(M, S, fine)
    if S.old and not S.towers:
        h, (wa, low, inner, high, two, lean, _) = S.half, _levels(S.steps, S.half)
        _old_end(M, S, (0, -h - .4), (0, h + .4), S.eave, S.ridge, fine)
        for s in (1, -1):
            _old_bays(M, S, *(((0, h + .4), (0, wa)) if s > 0 else ((0, -wa), (0, -h - .4))), S.low, high, 1, high * .36, high * .72, fine)
            W = Wall(M, S, *(((0, h), (0, wa)) if s > 0 else ((0, -wa), (0, -h))))
            W.plate(shapely.Polygon([(0, high), (W.L, high), (0 if s > 0 else W.L, high + min(lean * wa / max(inner, .1), S.eave - high - 1.2))]), 0, -.7, BLANK)
            for v, y0, y1 in ((h, high - 1, S.eave), (wa, S.low, high)):
                _old_bays(M, S, *(((0, v), (S.deep, v)) if s > 0 else ((S.deep, -v), (0, -v))), y0, y1, 1, 0, 0, fine)
            _lean(M, S, 0, S.deep, s, wa, h, high, high + min(lean * wa / max(inner, .1), S.eave - high - 1.2))
        return
    kind, wide, W2 = st.get("front", "gable"), S.wide, 2 * S.wide
    W = Wall(M, S, (0, -wide), (0, wide))
    tw = S.towers[0].b if S.towers else wide - S.half
    mid = W2 - 2 * tw  # between the towers
    gal = max(S.eave, S.ridge * .78) if kind != "tier" else S.eave * 1.02  # where the block between the towers ends
    t1 = gal * (.40 if kind == "tier" else .44)  # the portals' storey
    t2 = t1 + gal * .125 if kind == "tier" else t1 + gal * .06
    t3 = gal
    xs = (tw / 2, W2 / 2, W2 - tw / 2)
    pw = (min(tw * .66, 9), min(mid * .74, 11.5), min(tw * .66, 9))
    ph = (t1 * .80, t1 * .90, t1 * .80)
    doors, lights = xs, []
    if deep := kind == "gable" and st.get("portals") == "deep":  # Reims: three porches side by side, over nearly all of the front
        pw = (min(tw * .84, 11), min(mid * .92, 13), min(tw * .84, 11))
    if english := bool(st.get("english")):  # low doors, and from close over them one great window up to the gable: at York it takes half of the height
        t1 = gal * .33
        t2 = t1 + gal * .03
        pw, ph = (min(tw * .40, 4.6), min(mid * .46, 6.2), min(tw * .40, 4.6)), (t1 * .62, t1 * .86, t1 * .62)
    if royal := bool(st.get("royal")):  # three doors and three tall lights over them, side by side in the middle; the feet of the towers are plain
        g = mid / 3
        doors, pw, ph = (W2 / 2 - g, W2 / 2, W2 / 2 + g), (g * .84, g * .96, g * .84), (t1 * .48, t1 * .56, t1 * .48)
        sill = t1 * .645  # all three begin close over the doors, and the middle one is the great one
        lights = [(x, g * (.72 if i == 1 else .46), sill, sill + (t2 + 1.0 - sill) / (1.0 if i == 1 else 1.2)) for i, x in enumerate(doors)]
    known = st.get("known") or {}  # (counts.py)
    if many := known.get("doors"):  # so many arches side by side in every bay
        doors, pw, ph = [], [], []
        for x, bay, n in zip(xs, (tw, mid, tw), many):
            w = min(bay * .84 / n - .5, 7.4)
            for i in range(n):
                doors.append(x + (i - (n - 1) / 2) * (w + .7))
                pw.append(w)
                ph.append(min(w * 1.9, t1 * .86))
    r = min(st.get("rose") or 0, mid * .42)
    if alike := known.get("middle") == "roses":
        r = min(mid * .40, tw * .40, (t3 - t2) * .40, 6.5)
    cy = t2 + (t3 - t2) * .52
    # the wall, open for doors, rose and lights
    holes = [lancet(x, w, -.7, h, 9) for x, w, h in zip(doors, pw, ph)]
    side = [(x, tw * .20, t1 * .48, t1 * .80) for x in (xs[0], xs[2])] if royal else []
    for x in (xs[0], xs[2]):
        y0, y1 = t2 + (t3 - t2) * .12, t2 + (t3 - t2) * .86
        w = tw * .30
        if alike:
            holes.append(shapely.Point(x, cy).buffer(r * 1.17, quad_segs=12))
            continue
        if royal:  # older than the nave: two storeys of small lights in thick walls, where a later front has one of great windows
            side += [(x + s * tw * .19, tw * .17, t2 + (t3 - t2) * lo, t2 + (t3 - t2) * hi) for lo, hi in ((.10, .44), (.56, .92)) for s in (-1, 1)]
            continue
        side += [(x, tw * .44, y0, y1)] if english else [(x + s * w * .60, w, y0, y1) for s in (-1, 1)]
    if r:
        holes.append(shapely.Point(W2 / 2, cy).buffer(r * 1.17, quad_segs=12))
    else:
        big = (W2 / 2, min(mid * .74, (t3 - t2) * .52), t2 + .7, t3 - 1.2) if english else (W2 / 2, mid * known.get("fill", .62), t2 + 1.5, t3 - 2)
        holes.append(lancet(*big))
    holes += [(round_ if royal else lancet)(*q) for q in side] + [(round_ if royal else lancet)(*q) for q in lights]
    wall = shapely.box(0, S.low, W2, t3)
    for x0, x1 in ((0, tw), (tw, W2 - tw), (W2 - tw, W2)):
        W.plate(wall.intersection(shapely.box(x0, -1, x1, t3)).difference(shapely.union_all(holes)), 0, -.9, BLANK)
    for i, (x, w, h) in enumerate(zip(doors, pw, ph)):
        portal(W, x, w, h, 1.8 if royal else 3.2 if fine else 1.5, 0 if kind == "tier" or royal or english or many else (t1 - h) + w * .95, fine and not known.get("bare"), i * 3)
    if r:
        for x in xs if alike else (W2 / 2,):
            rose(W, x, cy, r, fine=fine, eyes=royal)
        if kind != "tier" and not royal:
            W.plate(rib(lancet(W2 / 2, r * 2.62, cy - r * 1.1, cy + r * 1.62, 9), .4).intersection(shapely.box(0, cy - r, W2, t3 - .6)), .3, 0, TRIM)
    else:
        window(W, *big, many=8 if english and big[1] > 7 else 6, deep=.9)
    for q in side:
        great = kind == "spire" and fine and q[1] > 3.2  # as at Cologne: four lights, and a gable of its own that climbs over the ledge
        _light(W, *q, .9, fine) if royal else window(W, *q, many=4 if great or english else 2, deep=1.1 if great else .9, gable=min(1.25 * q[1], t3 + 2.4 - q[3] + .42 * q[1]) if great else 0)
    for q in lights:
        _light(W, *q, .9, fine) if royal else window(W, *q, many=1, deep=.9)
    if kind == "tier":
        for x in (xs[0], xs[2]):  # a blind arch takes the two lights together, with a round eye between their heads
            y1 = t2 + (t3 - t2) * .97
            big = lancet(x, tw * .74, t2 + .4, y1, 9)
            W.plate(rib(big, .42), .34, 0, TRIM)
            W.flat(foils(x, y1 - tw * .20, tw * .072, 4, 0, 3), .03, SHEET)
        arcade(W, t1 + .3, t2 - .6, 1.42, z=.55, back=.9, figures=(t2 - t1 - 1.6) if fine else 0)
        W.ledge(t1 + .3, .6, 1.2)
        W.ledge(t2 - .3, .7, 1.3)
        rail(W, t2 - .3, 1.3, z=.95, step=1.0 if fine else 3)
        W.ledge(t3, .9, 1.2)
        up = t3 + gal * .20  # the open gallery, higher than the nave's roof is wide
        S_ = Wall(M, S, (.5, -wide + .3), (.5, wide - .3))
        arcade(S_, t3 + .1, up, 1.5, z=0, wall=False, bar=.13)
        S_.ledge(up + .5, .7, .9)
        rail(S_, up + .5, 1.4, z=.6, step=1.0 if fine else 3)
        y0 = up + .5
    else:
        for x0, x1 in ((0, tw), (W2 - tw, W2)) if royal else ((0, W2),):
            W.ledge(t1, .6, .7, x0, x1)
            blind(W, x0 + .3, x1 - .3, t1 + .1, t2 - .7, 0, 1.0 if fine else 2.4, .22)
        W.ledge(t2 + 1.4 if royal else t2, .6, .8)
        W.ledge(t3, .8, 1.0)
        y0 = t3
        if fine and tw > 13:  # a front as great as Cologne's leaves no wall plain
            taken = [(x - w / 2 - .4, x + w / 2 + .4, a - .5, b + .5) for x, w, a, b in side] + [(x - r * 1.2, x + r * 1.2, cy - r * 1.2, cy + r * 1.2) for x in xs if alike]
            for x0, x1 in ((2.2, tw - 1.3), (W2 - tw + 1.3, W2 - 2.2)):
                clad(W, x0, x1, t2 + .5, t3 - .9, taken, 0, .95)
                clad(W, x0, x1, t1 * .14, t1 - .8, [(x - w * .62, x + w * .62, -1, h + .5) for x, w, h in zip(xs, pw, ph)] + [(x - w * .62 * max(0, 1 - k / 4), x + w * .62 * max(0, 1 - k / 4), h + (t1 - h) * k / 4, h + (t1 - h) * (k + 1) / 4) for x, w, h in zip(xs, pw, ph) for k in range(4)], 0, .95)
        if st.get("kings", 0) > 0:
            arcade(W, t3 + .1, t3 + 5.6, 1.75, z=.7, back=1.2, figures=4.3 if fine else 0)
            for x in np.arange(.9, W2, 1.75) if fine else ():
                gablet(W, x, .8, t3 + 5.6, 1.9, .4, .75, 0)
            W.ledge(t3 + 5.7, .5, 1.0)
            y0 = t3 + 5.7
        else:
            rail(W, t3, 1.4, z=.6, step=1.25 if fine else 3)
        # between the towers the nave's gable looks out
        G = Wall(M, S, (S.deep * .55, -mid / 2), (S.deep * .55, mid / 2))
        G.plate(shapely.Polygon([(0, t3 - 1), (G.L, t3 - 1), (G.L, S.eave), (G.L / 2, S.ridge + 1), (0, S.eave)]) if S.eave > t3 - 1 else shapely.Polygon([(0, t3 - 1), (G.L, t3 - 1), (G.L / 2, S.ridge + 1)]), 0, -.6, BLANK)
        flower(M, G.P(G.L / 2, 0, -.3)[::2], S.y + S.ridge + .9, 2.4)
        if st.get("single"):  # and before it stands a steep gable of tracery, flush with the front
            gablet(W, W2 / 2, mid * .46, t3 + .2, mid * 1.45, -.5, .1, 9 if fine else 0)
    # four piers climb the front from the ground to the towers
    for x in (1.0, tw, W2 - tw, W2 - 1.0):
        w = 1.0 if x in (1.0, W2 - 1.0) else 1.15
        for y0_, y1_, z in ((S.low, t1, 2.3), (t1, t2, 1.9), (t2, t3 + (0 if kind == "tier" else 1.5), 1.5)):
            W.box(x - w, x + w, y0_, y1_, 0, z, BLANK, top=.9 if y1_ != t1 else .2)
            W.box(x - w - .08, x + w + .08, y1_ - .4, y1_ - .1, 0, z + .1, TRIM)
            if kind != "tier" and fine:
                blind(W, x - w * .86, x + w * .86, max(y0_, t1 * .02) + (t1 * .74 if y0_ < 0 else .5), y1_ - 1.6 if y1_ > t2 else y1_ - .6, z, w * .86)
        if fine and not royal:
            c = W.P(x, 0, 2.5)[::2]
            o.lathe(M, c, [(.3, S.y + t1 * .38), (.5, S.y + t1 * .42), (.45, S.y + t1 * .44)], 6, TRIM)
            saint(M, c, S.y + t1 * .44, t1 * .20, W.n, int(x) % 6, "n")
            gablet(W, x, 1.0, t1 * .68, 2.2, 2.3, 2.7, 2)
        if kind != "tier":
            pinnacle(M, S, -1.0, -wide + x, 1.7, t3 + 1.0, 9.5, leaves=4 if fine else 0)
    # the block's own sides and back, up to where the towers stand free
    top = t3 if kind != "tier" else t3 + gal * .20 + .5
    for s in (1, -1):
        p, q = ((0, s * wide), (S.deep, s * wide)) if s > 0 else ((S.deep, s * wide), (0, s * wide))
        _bayed(M, S, p, q, S.low, t3, 1, tw * .3, t2, t3 - 3, 2, .8, fine=fine, rail_=False)
        A = Wall(M, S, p, q)
        stand = max(y0, top)  # where the towers' own piers begin: these carry them, or they would hang in the air
        for x in (1.0, A.L - 1.0):
            half, x = 1.2, 1.2 if x < 2 else A.L - 1.2
            for y0_, y1_, z in ((S.low, t1, 2.9), (t1 - 1.6, t2, 2.2), (t2 - 1.4, stand + .1, 1.5)):  # drawn in at every storey, under a weathering, and never a stage over the air
                A.box(x - half, x + half, y0_, y1_, 0, z, BLANK, top=1.1 if y1_ < stand else .3)
                if fine:
                    A.box(x - half - .12, x + half + .12, y1_ - 1.5, y1_ - 1.15, 0, z + .28, TRIM, top=.12)
        for y, h in ((t1, .6), (t2 - .3, .7), (t3, .8)):
            A.ledge(y, h, 1.0)
        if fine:
            blind(A, 2.2, A.L - 2.2, t1 + .1, t2 - 1.1, 0, 1.3, .24)
            blind(A, 2.2, A.L - 2.2, t1 * .12, t1 * .34, 0, 1.6, .2)
        if kind == "tier":  # the open gallery goes round the towers
            arcade(A, t3 + .1, stand - .5, 1.5, z=.55, x0=2.0, x1=A.L - 2.0, wall=False, bar=.13)
            A.ledge(stand, .7, 1.2)
            rail(A, stand, 1.4, z=.9, step=1.0 if fine else 3)
    B = Wall(M, S, (S.deep, wide), (S.deep, -wide))
    B.flat(shapely.box(0, S.steps[0][1], B.L, t3), 0, BLANK)
    for x in (.95, B.L - .95) if S.towers else ():  # and behind, down to the aisles' roofs
        B.box(x - .95, x + .95, S.steps[0][1] - 1, max(y0, top) + .1, 0, .95, BLANK, top=.1)
    if S.towers and max(y0, top) > t3 + .1:  # the towers' own stumps, behind the gallery
        for t in S.raised:
            M.box(S.w(t.u + .8, t.v), S.e, (t.a / 2 - .8, t.b / 2), S.y + t3, S.y + max(y0, top), BLANK)
    _slope(M, S, [((0, -wide), t3 + .05), ((0, wide), t3 + .05), ((S.deep, wide), t3 + .05), ((S.deep, -wide), t3 + .05)], LEVEL)
    for t in S.raised:
        tower(M, S, t, max(y0, top) if kind == "tier" else y0, fine)


def arms(M, S: Scheme, fine: bool) -> None:
    """The transept: its two fronts, each with a door, a row of lights and a rose, and the walls between them and the aisles."""
    if not S.cross:
        return
    u, w, l0, l1 = S.cross
    h, eave, ridge = S.half, S.eave, S.ridge
    inner, high = S.steps[-1]
    for s, l in ((-1, l0), (1, l1)):
        # south (v > 0) runs along the church, north against it
        if S.old:
            _old_end(M, S, *(((u - w, l), (u + w, l)) if s > 0 else ((u + w, -l), (u - w, -l))), eave, ridge, fine, door=l < 1.6 * S.wide)
            for e in (1, -1):
                for v0, y0 in ((h, high - 1), (S.steps[0][0], S.low)):
                    if l > v0 + .8:
                        a, b = (u + e * w, s * v0), (u + e * w, s * l)
                        p, q = (a, b) if (e > 0) == (s < 0) else (b, a)
                        lo, hi = (high, eave) if y0 > S.low else (0, high)
                        _old_bays(M, S, p, q, y0, hi, max(1, round((l - v0) / 5.5)), lo + (hi - lo) * .35, hi - 1.0, fine)
            continue
        W = Wall(M, S, *(((u - w, l), (u + w, l)) if s > 0 else ((u + w, -l), (u - w, -l))))
        c = W.L / 2
        r = min(W.L * .405, eave * .235, 6.8)
        cy = eave - r * 1.12 - .4
        ph = min(eave * .30, 11)
        cl0, cl1 = cy - r * 1.18 - eave * .14, cy - r * 1.22
        holes = [lancet(c, W.L * .44, -.7, ph, 9), shapely.Point(c, cy).buffer(r * 1.17, quad_segs=12), shapely.box(1.6, cl0, W.L - 1.6, cl1)]
        wheel, english = S.style.get("wheel", True), S.style.get("english")
        if not wheel:  # no rose unless one is known: Germany has one tall window over three doors (Cologne), England a row of slender ones (York)
            three = W.L > 12 and not english
            step = (W.L - 3.6) / 3
            doors = [(c + k * step, step * (.86 if k == 0 else .70), ph * (1 if k == 0 else .84)) for k in ((-1, 0, 1) if three else (0,))] if not english else [(c, min(W.L * .2, 4.2), eave * .19)]
            sill = (ph + (doors[0][1] if three else W.L * .3) * .55) if not english else eave * .30
            n = 5 if english and W.L > 14 else 3
            tall = [(c, W.L * .5, sill, eave - 1.8)] if not english else [(c + (k - (n - 1) / 2) * W.L * .74 / n, W.L * .74 / n * .66, sill, eave - 1.6) for k in range(n)]
            holes = [lancet(x, w_, -.7, h_, 9) for x, w_, h_ in doors] + [lancet(*q) for q in tall]
        W.plate(shapely.box(0, S.low, W.L, eave).difference(shapely.union_all(holes)), 0, -.9, BLANK)
        if wheel:
            portal(W, c, W.L * .44, ph, 2.2, W.L * .40, fine, 11 if s > 0 else 17, side=True)
            rose(W, c, cy, r, fine=fine, petals=16 if r > 4.5 and fine else 12)
            W.flat(shapely.box(1.6, cl0, W.L - 1.6, cl1), -.88, GLASS)
            arcade(W, cl0, cl1, (W.L - 3.2) / 8, z=-.3, x0=1.6, x1=W.L - 1.6, wall=False)
            W.ledge(cl0 - .1, .4, .5)
        else:
            for i, (x, w_, h_) in enumerate(doors):
                portal(W, x, w_, h_, 2.2, 0 if english else w_ * .9, fine, (11 if s > 0 else 17) + i, side=True)
            for q in tall:
                window(W, *q, many=1 if english else 6 if q[1] > 6 else 4, deep=.9)
            W.ledge(sill - .5, .4, .5)
        W.ledge(eave, .7, .7)
        sober = bool(S.style.get("sober"))
        if not sober:
            rail(W, eave, 1.3, z=.4, step=1.0 if fine else 3)
        G = Wall(M, S, *(((u - w, l - .9), (u + w, l - .9)) if s > 0 else ((u + w, -l + .9), (u - w, -l + .9))))
        g = shapely.Polygon([(-.3, eave), (G.L + .3, eave), (G.L / 2, ridge + 1.2)])
        eye, ey = (ridge - eave) * .19, eave + (ridge - eave) * .37
        if sober:  # three small lights in a triangle
            up, k = ridge - eave, G.L * .13
            three = [(G.L / 2 - G.L * .15, k, eave + up * .12, eave + up * .32), (G.L / 2 + G.L * .15, k, eave + up * .12, eave + up * .32), (G.L / 2, k, eave + up * .40, eave + up * .60)]
            G.plate(g.difference(shapely.union_all([lancet(*q) for q in three])), 0, -.7, BLANK)
            for q in three:
                window(G, *q, many=2, deep=.6, hood=fine)
        else:
            G.plate(g.difference(shapely.Point(G.L / 2, ey).buffer(eye * 1.17, quad_segs=6)), 0, -.7, BLANK)
            rose(G, G.L / 2, ey, eye, deep=.66, petals=6, fine=fine)
        G.plate(g.difference(shapely.Polygon([(.5, eave), (G.L - .5, eave), (G.L / 2, ridge)])), .3, 0, TRIM)
        if fine:
            for k in np.linspace(.06, .92, 9):
                for q in (-1, 1):
                    leaf(M, G.P(G.L / 2 + q * (G.L / 2 + .3) * (1 - k), 0, 0)[::2], S.y + eave + (ridge + 1.2 - eave) * k, .75, G.d * q)
        flower(M, G.P(G.L / 2, 0, -.2)[::2], S.y + ridge + 1, 2.6)
        for x in (.1, W.L - .1):  # they stand at the corners, clear of the rose
            for y0, y1, z in ((S.low, eave * .45, 2.4), (eave * .45, eave * .8, 1.9), (eave * .8, eave + .6, 1.4)):
                W.box(x - 1, x + 1, y0 - (1.4 if y0 > S.low else 0), y1, -1.2, z, BLANK, top=.9)  # (down into the weathering of the stage below)
                if fine:
                    blind(W, x - .86, x + .86, max(y0, 0) + 1.6, y1 - 1.5, z, .95, .1)
            if sober:  # a stub of a turret under a cap of slate, as high as the gable's foot
                q = S.w(u + (x - c) * (1 if s > 0 else -1), s * (l + .2))
                o.lathe(M, q, [(1.35, S.y + eave * .8), (1.35, S.y + eave + 1.5), (1.55, S.y + eave + 1.6), (1.55, S.y + eave + 1.9)], 8, BLANK)
                o.lathe(M, q, [(1.6, S.y + eave + 1.9), (0, S.y + eave + 5.2)], 8, PITCHED)
                continue
            pinnacle(M, S, u + (x - c) * (1 if s > 0 else -1), s * (l + .3), 2.0, eave + .4, (ridge - eave) * .95, leaves=5 if fine else 0)
        # the sides, over the aisles and beyond them
        n = max(1, round((l - h) / 6.2))
        sill = high + 3.4
        for e in (1, -1):
            a, b = (u + e * w, s * h), (u + e * w, s * l)
            p, q = (a, b) if (e > 0) == (s < 0) else (b, a)
            _bayed(M, S, p, q, high - 1, eave, n, 4.0, sill, eave - 1.5, 2, fine=fine, rail_=not sober)
            a, b = (u + e * w, s * h), (u + e * w, s * min(l, S.steps[0][0] + .8))  # and down to the aisle's roof, which leans away from under it
            p, q = (a, b) if (e > 0) == (s < 0) else (b, a)
            _bayed(M, S, p, q, S.low, high - 1, 1, 0, 0, 0, crown=False, strips=False, fine=fine)
            if l > S.steps[0][0] + .8:
                a, b = (u + e * w, s * S.steps[0][0]), (u + e * w, s * l)
                p, q = (a, b) if (e > 0) == (s < 0) else (b, a)
                _bayed(M, S, p, q, S.low, high, max(1, round((l - S.steps[0][0]) / 6.2)), 3.0, 3, high - 2, 2, fine=fine, crown=False)


def fleche(M, S: Scheme, fine: bool) -> None:
    """The slender spire of timber and lead over the crossing: two open storeys, gables round their heads, leaves up every edge."""
    if not S.fleche:
        return
    u, top, r = S.fleche
    if S.style.get("turret"):  # short and fat, of slate: louvres to eight sides and a steep hat, 1.8 times as high as it is broad
        c, y0 = S.w(u, 0), S.ridge - 2.2 * r
        neck = S.ridge + (top - S.ridge) * .52
        ring = [np.array(S.w(u + r * math.cos(k), r * math.sin(k))) for k in (np.arange(8) * math.pi / 4 + math.pi / 8)]
        with wearing(M, BLANK=(K.SLATE, S.style.get("lead", "#5f666c"), .3), TRIM=(K.METAL, "#4d5254", 0)):
            o.lathe(M, c, [(r, S.y + y0), (r, S.y + neck), (r * 1.18, S.y + neck + .15), (r * 1.18, S.y + neck + .4)], 8, BLANK)
            o.tent(M, [np.array(c) + (q - np.array(c)) * 1.2 for q in ring], S.y + neck + .4, (c[0], S.y + top, c[1]), BLANK)
            for a, b in zip(ring, ring[1:] + ring[:1]):
                m, d = (a + b) / 2, (b - a) / np.hypot(*(b - a))
                out = (m - np.array(c)) / np.hypot(*(m - np.array(c)))
                for yy in np.arange(S.ridge + .6, neck - .5, .42 if fine else 1.2):
                    M.box(tuple(m + out * .06), d, (.42 * r * .8, .12), S.y + yy, S.y + yy + .16, TRIM)
            o.lathe(M, c, [(.09, S.y + top - .4), (.09, S.y + top + 1.6), (.26, S.y + top + 1.75), (0, S.y + top + 2.1)], 6, TRIM)
        return
    if not S.helm:  # from the roof to the cross it is some six times as high as it is broad with its gables; what the map draws is its core
        r = min(max(r, (top - S.ridge) / 14.2), S.half * .8)
    y0 = S.helm - 2.6 * r if S.helm else S.ridge - 3.5
    H = top - y0
    lead = (K.METAL, S.style.get("fleche", S.style.get("lead", "#6f7577")), 0)
    with wearing(M, BLANK=lead, TRIM=lead, PITCHED=lead, SHEET=(K.METAL, "#2a2c2e", 0), LEVEL=lead):
        ring = lambda q: [(u + q * math.cos(k), q * math.sin(k)) for k in (np.arange(8) * math.pi / 4 + math.pi / 8)[::-1]]
        y = y0
        for i, (tall, q) in enumerate(((H * .15, r), (H * .14, r * .84))):
            R = ring(q)
            for p, n in zip(R, R[1:] + R[:1]):
                W = Wall(M, S, p, n)
                L = W.L
                hole = cusped(L / 2, L * .30, y + (3.4 if not i else .8), y + tall - .4)
                W.plate(shapely.box(0, y, L, y + tall).difference(hole), 0, -.35, BLANK)
                W.flat(hole, -.9, SHEET)
                gablet(W, L / 2, L * .48, y + tall - .3, L * 1.15, 0, .2, 3 if fine else 0)
                if fine:
                    c = W.P(0, 0, 0)[::2]
                    way = np.array(c) - np.array(S.w(u, 0))
                    o.lathe(M, tuple(np.array(S.w(u, 0)) + way * 1.12), [(.14, S.y + y), (.14, S.y + y + tall), (.26, S.y + y + tall + .15), (0, S.y + y + tall + 2.4)], 6, TRIM)
            _slope(M, S, [(p, y + tall) for p in R], LEVEL)
            y += tall
        c = S.w(u, 0)
        R = [np.array(S.w(*p)) for p in ring(r * .66)]
        o.tent(M, R, S.y + y, (c[0], S.y + top - 2.6, c[1]), BLANK)
        for p in R:
            way = (p - np.array(c)) / np.hypot(*(p - np.array(c)))
            for k in np.linspace(.03, .95, 21 if fine else 0):
                leaf(M, tuple(np.array(c) + (p - np.array(c)) * (1 - k)), S.y + y + (top - 2.6 - y) * k, .80 * (1 - k * .5), way)
        o.lathe(M, c, [(.16, S.y + top - 4), (.16, S.y + top - 2.2), (.55, S.y + top - 1.9), (.55, S.y + top - 1.5), (.12, S.y + top - 1.3)], 8, TRIM)
    d = S.e if abs(S.e[0]) < .7 else np.array([-S.e[1], S.e[0]])
    o.cross(M, c, S.y + top - 1.5, 3.2, d, "latin", ball=False, kind=GILT)
    if fine and S.style.get("name", "").endswith("Paris"):  # the twelve apostles and four beasts go down the valleys of the roof, in green copper
        with wearing(M, TRIM=(K.METAL, "#6f9a88", 0)):
            for a in (math.pi / 4, 3 * math.pi / 4, 5 * math.pi / 4, 7 * math.pi / 4):
                for i in range(4):
                    q = r + 1.0 + i * 1.95
                    x, z = u + q * math.cos(a), q * math.sin(a)
                    y = S.ridge - max(abs(math.sin(a)) * q / S.half, 0) * (S.ridge - S.eave) * .92 + .4
                    c = S.w(x, z)
                    M.box(c, S.e, (.35, .35), S.y + y - 2.2, S.y + y, TRIM)
                    saint(M, c, S.y + y, 2.7, np.array(c) - np.array(S.w(u, 0)), i + int(a * 3), "f")


def lantern(M, S: Scheme, fine: bool) -> None:
    """The broad tower over the crossing."""
    if S.lantern:
        u, r, top, tip = S.lantern
        t = Tower(u, 0.0, 2 * r, 2 * r, top, tip, 1.5 if tip > top else 0)
        M.box(S.w(u, 0), S.e, (r, r), S.y + S.eave - 1, S.y + S.eave + 1, BLANK)
        tower(M, S, t, S.eave + 1, fine, True)
        if S.helm:
            q = r + .5
            C = [(u - q, -q), (u - q, q), (u + q, q), (u + q, -q)]
            with wearing(M, PITCHED=(K.SLATE, S.style.get("lead", "#7c8387"), .4)):
                for a, b in zip(C, C[1:] + C[:1]):
                    _slope(M, S, [(a, top + .3), (b, top + .3), ((u, 0), S.helm)])


def raise_(S: Scheme, fine: bool = True) -> K.Kit:
    """The whole cathedral. `fine` False is for one seen from miles off."""
    st = S.style
    if st.get("front") == "marvel":
        from . import marvels
        return marvels.raise_(S, fine)
    stone, trim, lead = st.get("stone", "#cbbfa4"), st.get("trim", "#d4c9af"), st.get("lead", "#7c8387")
    M = K.Kit({BLANK: (K.STONE, stone, .40), TRIM: (K.STONE, trim, WHOLE), GLASS: (K.PANE, "#39424a", 0), PITCHED: (K.METAL, lead, 0), LEVEL: (K.STONE, stone, .9), SHEET: (K.METAL, "#17181a", 0),
               TIMBER: (K.WOOD, "#4a2f22", .3), IRON: (K.METAL, "#2a2723", 0), GILT: (K.GOLD, "#c9a24a", 0)})
    M.fine = fine
    if st.get("front") == "duomo":
        from . import duomo  # (it needs all of this file)
        duomo.raise_(M, S, fine)
    else:
        for part in (body, roofs, front, arms, lantern, fleche):
            part(M, S, fine)
    if fine:
        soot.lay(M)
    return M


def core(S: Scheme):
    """The ground inside it, for whatever asks where buildings stand."""
    if S.style.get("front") == "marvel":
        g = shapely.Polygon([S.w(*q) for q in S.style["outline"]])  # (well inside: on falling ground it stood before the steps of the Paris opera as a cellar with windows)
        return next((c for m in (6, 3, 1.5) if (c := g.buffer(-m)).area > 4), g.buffer(-.5))
    wa = S.steps[0][0] - 1.5
    g = shapely.box(5, -wa, S.long - 1.5, wa)
    if not S.square:
        g = g.union(shapely.Point(S.long, 0).buffer(wa, quad_segs=3))
    if S.cross:
        u, w, l0, l1 = S.cross
        g = g.union(shapely.box(u - w + 1, -l0 + 4.5, u + w - 1, l1 - 4.5))
    return shapely.transform(g, lambda q: np.array([S.w(*p) for p in q]))


def local(w, x: float, z: float) -> str | None:
    """What a stretch of country built all its walls of, where that is told in STONES."""
    lat, lon = map(float, w.frame.latlon(x, z))
    return next((q[1] for q in STONES if q[0][0] < lat < q[0][2] and q[0][1] < lon < q[0][3]), None)


def stone(w, x: float, z: float) -> str:
    """What a church here is built of, as a rule."""
    lat, lon = map(float, w.frame.latlon(x, z))
    if style := famous(lat, lon):
        return style["stone"]
    return next((q[1] for q in STONES if q[0][0] < lat < q[0][2] and q[0][1] < lon < q[0][3]), KIN.get((w.place or {}).get("cc"), ("#c4b8a0",))[0])


def _ridge(w, poly, at: float) -> float | None:
    """How high the roof of a church's nave ends, by the laser: what a tenth of the ground it covers lies under. Towers cover less."""
    from .buildings import _laser
    seen, _ = _laser(w, poly, at, None, True, True)
    if seen is None or len(seen[2]) < 200:
        return None
    y = np.sort(np.asarray(seen[2], float) - at)
    high = float(y[int(.88 * len(y))])
    return high if 14 < high < 60 else None


def find(w, p: dict, poly, parts, at: float | None) -> Scheme | None:
    """The scheme for a building of the map, if it is one of FAMOUS, a cathedral whose parts say enough, or a great church whose outline does."""
    parts = parts or []
    from . import marvels
    if m := marvels.told(w, poly):
        if at is None:
            at = float(np.median(w.height(*np.asarray(poly.exterior.coords)[:, :2].T)))
        if (own := marvels.ground_of(w, m)) is not None:  # (on a hillside)
            at = own
        return marvels.scheme(w, m, at)
    if p.get("subtype") != "religious" and p.get("class") not in ("cathedral", "church"):
        return None
    c = poly.centroid
    lat, lon = map(float, w.frame.latlon(c.x, c.y))
    style, cc = famous(lat, lon), (w.place or {}).get("cc")
    if not style and cc not in KIN:
        return None
    if at is None:
        at = float(np.ravel(w.height(np.array([c.x]), np.array([c.y])))[0])
    if style and style["front"] == "duomo":
        from . import duomo
        return duomo.scheme(parts, at, style) if parts else None
    if style:
        return read(p, poly, parts, at, style) if parts else None
    stone, trim = next((q[1:] for q in STONES if q[0][0] < lat < q[0][2] and q[0][1] < lon < q[0][3]), KIN[cc])
    style = dict(stone=stone, trim=trim, lead="#7a8186", kings=-1, alike=False, wheel=cc in ROSES, **({"english": True} if cc == "GB" else {}))
    from .counts import counted
    from .landmarks import georgian
    known = counted(lat, lon)
    if known.get("kit") is False or cc == "GB" and georgian(p.get("name") or "", lat, lon):
        return None
    style["known"] = known
    if known.get("stone"):
        style["stone"], style["trim"] = known["stone"], "#" + "".join(f"{round(int(known['stone'][i:i + 2], 16) * .82 + 255 * .18):02x}" for i in (1, 3, 5))
    S = read(p, poly, parts, at, style) if parts and p.get("class") == "cathedral" else None
    if S is None or len(S.towers) != 2 and not (S.lantern and not S.towers) or not S.cross or S.ridge - S.eave < 1.1 * S.half:
        if p.get("class") not in ("church", "cathedral", "abbey", "monastery", "basilica"):
            return None
        if w.data.get("lidar") is not None and not parts:
            if p.get("class") != "cathedral" and not known:
                return None  # (a laser knows better)
            p = {**p, "height": _ridge(w, poly, at) or p.get("height")}  # (its points lie a metre apart: they tell how high a cathedral is, and make a wall of corrugated iron of its front, as at Troyes)
        sober = cc == "BE" and p.get("class") != "cathedral" and not known  # a town's church there is no small Notre-Dame
        S = guess(p, poly, parts, max(at, _ground(w, poly)), style | {"front": "gable", "rose": 0, "lead": "#5f666c", "pair": cc == "FR" and p.get("class") == "cathedral", "old": p.get("class") != "cathedral" and poly.area < 3000 and not sober, "sober": sober})
        if S:
            if S.towers:
                S.style["rose"] = 5.0 if cc in ROSES and known.get("middle") != "window" else 0
            S.under = poly
            S.low = float(np.clip(_ground(w, poly.buffer(1.5), 3) - S.y - 1, -24, -.6))
        return S
    spires = bool(S.towers) and all(t.tip > t.top + 12 for t in S.towers)
    S.style.update(front="spire" if spires else "gable", rose=0 if spires or lat > 50.8 or cc not in ROSES or known.get("middle") == "window" else 5.0)
    return S
