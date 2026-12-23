"""Streets as they are laid: kerbs, the pavements behind them, and the paint on the road, each as the country does it.

The ground is a grid with a point every metre, too coarse for a step of twelve centimetres or a line of ten. So both go to
the viewer as lines: along every kerb a row of points with how broad the pavement is there and which way it lies, and for
the paint a list of strips."""

from __future__ import annotations

import math
from dataclasses import dataclass, replace

import numpy as np
import shapely
from shapely import ops
from scipy import ndimage, spatial

from . import embank, lanes as strips, surface

# what a pavement is laid with; viewer/src/paving.ts keeps the order
CONCRETE, SLABS, SMALL, SETTS, TAR, BLOCKS, STONE = range(7)
LAID = {"paving_stones": BLOCKS, "sett": SETTS, "cobblestone": SETTS, "unhewn_cobblestone": SETTS, "concrete_plates": CONCRETE, "bricks": BLOCKS, "stone": STONE}
LOOSE = {"unpaved", "gravel", "dirt", "grass", "ground", "sand", "fine_gravel", "compacted", "earth", "mud", "wood"}
WHITE, YELLOW = 0, 1
STEP = 1.1
DRIVES_LEFT = set("GB IE IM JE GG MT CY AU NZ JP HK MO TH MY SG ID BN TL PG IN PK BD LK NP BT MV ZA NA BW ZW ZM MZ MW TZ KE UG LS SZ MU SC JM BB TT BS GD LC VC DM KN AG AI VG VI MS KY TC BM GY SR FK SH FJ TO WS TV KI SB".split())


@dataclass
class Habit:
    """How a country lays its streets."""
    walk: tuple = ((TAR, 1), (CONCRETE, 1))  # surfaces and how often
    tint: tuple = ((.29, .28, .265),)
    kerb: tuple = (.36, .35, .33)
    kerb2: tuple | None = None  # painted in bands with this
    band: float = 0.0  # length of a band
    painted: float = 0.0  # how many streets have their kerbs painted
    wide: float = 1.0
    high: float = .12
    middle: int = WHITE
    double: bool = False  # two unbroken lines in the middle of big roads
    zebra: float = .5  # width of a bar; 0 for two lines across
    corners: bool = False  # crossings at the corners of streets whether the map has them or not
    edge: float = 0.0  # how many streets have lines along the kerb
    foot: tuple = ((STONE, 2), (SETTS, 2), (BLOCKS, 1))  # streets for walking, from wall to wall
    shared: float = 0.0  # how many narrow lanes are laid like that too
    setts: int = SETTS  # what a street of stones between kerbs is laid with


GREY, PALE, WARM, RED = (.27, .265, .255), (.33, .32, .30), (.30, .265, .22), (.30, .15, .11)
BLACK, YOLK = (.05, .05, .05), (.62, .40, .05)
US = Habit(((CONCRETE, 1),), foot=((BLOCKS, 2), (CONCRETE, 1)), tint=((.265, .258, .24), (.225, .22, .205), (.245, .235, .215)), kerb=(.25, .245, .235), high=.14, wide=1.15, middle=YELLOW, double=True, zebra=.6, corners=True)
UK = Habit(((SLABS, 3), (TAR, 1)), ((.30, .285, .26), GREY), (.30, .29, .28), high=.11, zebra=.6, edge=.35, foot=((STONE, 3), (SMALL, 1), (BLOCKS, 1)))
SOUTH = Habit(((STONE, 2), (TAR, 2), (SMALL, 1)), ((.27, .26, .25), WARM), (.40, .39, .37), wide=.8, foot=((STONE, 3), (SETTS, 1)), shared=.45)
CENTRE = Habit(((SMALL, 3), (SETTS, 1), (TAR, 1)), ((.30, .295, .28), (.27, .265, .26)), (.33, .325, .31), foot=((SETTS, 3), (STONE, 1), (SMALL, 1)), shared=.25)
EAST = Habit(((SMALL, 2), (TAR, 2), (BLOCKS, 1)), ((.29, .28, .27), GREY), (.34, .335, .32), wide=1.1)
SOUTH_ASIA = Habit(((BLOCKS, 3), (CONCRETE, 1)), ((.30, .28, .25), RED, (.31, .27, .15)), (.42, .41, .38), BLACK, .9, .7, wide=.75, high=.17)
GULF = Habit(((BLOCKS, 1),), ((.40, .35, .28), (.33, .22, .17)), (.48, .47, .44), BLACK, 1.0, .75, high=.16)
AFRICA = Habit(((BLOCKS, 2), (CONCRETE, 1)), (WARM, (.30, .27, .24), RED), (.42, .41, .39), BLACK, 1.0, .45, wide=.9, high=.16)
SE_ASIA = Habit(((SMALL, 2), (BLOCKS, 2), (CONCRETE, 1)), ((.31, .29, .27), RED, (.30, .28, .22)), (.42, .41, .39), BLACK, 1.0, .5, wide=.9, high=.15)
LATIN = Habit(((CONCRETE, 2), (SMALL, 2)), ((.31, .30, .28), WARM), (.38, .37, .35), YOLK, 40.0, .3, middle=YELLOW, double=True, high=.15)
JAPAN = Habit(((BLOCKS, 2), (TAR, 2)), ((.33, .31, .29), (.30, .21, .17)), (.44, .43, .42), setts=BLOCKS, wide=.85, high=.13, zebra=.45, corners=True)
CHINA = Habit(((BLOCKS, 2), (SMALL, 2)), ((.32, .31, .29), (.31, .22, .18)), (.40, .39, .38), wide=1.3, middle=YELLOW, zebra=.45, corners=True, setts=BLOCKS)
HABITS: dict[str, Habit] = {
    **dict.fromkeys("US CA PR".split(), US), **dict.fromkeys("GB IE IM JE GG".split(), UK), **dict.fromkeys("AU NZ".split(), replace(US, middle=WHITE, double=False, zebra=.6, tint=(PALE,))),
    **dict.fromkeys("IT VA SM MT GR CY HR AL ME FR MC GE AM AZ TR".split(), SOUTH), "ES": replace(SOUTH, walk=((SMALL, 4), (STONE, 1)), tint=((.33, .32, .30), WARM), wide=1.0), "AD": SOUTH,
    "PT": replace(SOUTH, walk=((SETTS, 1),), tint=((.46, .45, .42),), kerb=(.45, .44, .42), foot=((SETTS, 1),), shared=.8), "BR": replace(LATIN, walk=((SETTS, 1), (CONCRETE, 2)), tint=((.40, .39, .37), (.31, .30, .28))),
    **dict.fromkeys("DE AT CH LI LU BE NL DK CZ SI SK HU PL".split(), CENTRE), **dict.fromkeys("SE NO FI IS EE LV LT RU UA BY MD RO BG RS BA MK XK KZ KG UZ TJ TM MN".split(), EAST),
    "NL": replace(CENTRE, walk=((SMALL, 3), (BLOCKS, 2)), tint=((.31, .305, .29), (.27, .15, .11)), setts=BLOCKS),
    **dict.fromkeys("IN PK BD LK NP BT MV AF".split(), SOUTH_ASIA), "MV": replace(SOUTH_ASIA, walk=((BLOCKS, 1),), tint=((.34, .33, .31), (.33, .22, .17)), painted=.5, wide=.6, foot=((BLOCKS, 1),), shared=1.0),
    **dict.fromkeys("SA AE QA KW BH OM YE IQ IR JO SY LB EG LY TN DZ MA PS IL".split(), GULF), "IL": replace(GULF, painted=.3, kerb2=(.10, .20, .45)),
    **dict.fromkeys("TH VN LA KH MM MY SG ID PH BN TL TW".split(), SE_ASIA), "TH": replace(SE_ASIA, kerb2=(.45, .05, .04), painted=.45), "SG": replace(SE_ASIA, painted=0, walk=((CONCRETE, 1),)), "TW": replace(SE_ASIA, painted=.2, kerb2=(.45, .05, .04), middle=YELLOW, corners=True),
    **dict.fromkeys("MX GT BZ HN SV NI CR PA CU DO HT JM CO VE EC PE BO CL AR UY PY GY SR TT BB BS LC GD VC DM AG KN AW CW".split(), LATIN), **dict.fromkeys("JP KR".split(), JAPAN), "KR": replace(JAPAN, middle=YELLOW),
    **dict.fromkeys("CN HK MO".split(), CHINA), "HK": replace(UK, walk=((SMALL, 1),), tint=((.32, .28, .26), GREY), edge=.7), "KP": CHINA,
    **dict.fromkeys("ZA NA BW".split(), replace(AFRICA, painted=.1)),
}
WALK = {"motorway": 0, "trunk": 2.4, "primary": 4.2, "secondary": 3.8, "tertiary": 3.4, "residential": 2.9, "unclassified": 2.6}
BIG = ("motorway", "trunk", "primary", "secondary", "tertiary")


def habit(cc: str | None) -> Habit:
    return HABITS.get(cc or "", AFRICA)


def _pick(options, u):
    total = sum(n for _, n in options)
    for v, n in options:
        u -= n / total
        if u < 0:
            return v
    return options[-1][0]


class Plan:
    """The near ring's roads: which have kerbs, where they meet, and the ground they cover."""

    def __init__(self, w):
        g = w.grids[0]
        self.box = shapely.box(g.cx - g.half + 6, g.cz - g.half + 6, g.cx + g.half - 6, g.cz + g.half - 6)
        near = w.data["near"]
        roads = [s for s in near.get("segment", []) if s.props.get("subtype") == "road" and s.props.get("class") in surface.CARRIAGE and s.geom.geom_type == "LineString" and s.geom.length > 1]
        self.up = [s for s in roads if surface.raised(s)]
        self.roads = [s for s in roads if not surface.raised(s)]
        self.main = [s for s in self.roads if s.props["class"] not in ("service", "living_street", "unknown")]
        said = lambda s: {r.get("value") for r in s.props.get("road_surface") or []} & set(surface.SURFACE)
        self.kerbed = [s for s in self.main if not s.props.get("country") and surface.width_of(s) >= 4.6 and WALK.get(s.props["class"], 0) and not said(s) - {"paved", "paving_stones"}]
        self.houses = [q for f in near.get("building", []) if not f.props.get("is_underground") for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon" and q.area > 12]
        ends: dict[tuple, list] = {}
        for s in self.main:
            for q in (s.geom.coords[0], s.geom.coords[-1]):
                ends.setdefault((round(q[0]), round(q[1])), []).append(s)
        self.knots = {k: v for k, v in ends.items() if len(v) >= 3}
        self.crossings = [f for f in near.get("infrastructure", []) if f.props.get("class") == "crossing" and f.geom.geom_type == "Point"]


def _seed(s) -> float:
    c = s.geom.coords[0]
    n = s.name or f"{c[0]:.0f}{c[1]:.0f}"
    return (sum(ord(ch) * (i * 7 + 3) for i, ch in enumerate(n)) * 0.61803398875) % 1


def kerbs(w, plan: Plan) -> tuple[np.ndarray, list]:
    """(points, runs). A point: x, z, the way out over the pavement, how broad it is, how high, metres along, and 1 where a
    wall ends it. A run: first point, how many, surface, its tint, the kerb's two colours and the length of a band."""
    empty = np.zeros((0, 8), np.float32), []
    if not plan.kerbed:
        return empty
    h = habit(w.place.get("cc"))
    asphalt = shapely.union_all([s.geom.buffer(surface.width_of(s) / 2, cap_style="flat") for s in plan.roads])
    if plan.knots:  # a corner is rounded for cars to turn
        round_ = asphalt.buffer(4.5).buffer(-4.5).intersection(shapely.union_all([shapely.Point(k).buffer(20) for k in plan.knots]))
        asphalt = asphalt.union(round_).buffer(.05)
        w.data["corners"] = round_
    asphalt = asphalt.simplify(.06)
    c = [np.asarray(r.coords)[:, :2] for q in getattr(asphalt, "geoms", [asphalt]) for r in (q.exterior, *q.interiors)]
    sides = shapely.linestrings(np.concatenate([np.stack([r[:-1], r[1:]], 1) for r in c]))
    edges = shapely.STRtree(sides)
    shapely.prepare(plan.box)
    lifted = shapely.union_all([s.geom.buffer(surface.width_of(s) / 2 + 1.5) for s in plan.up]) if plan.up else shapely.Polygon()
    shapely.prepare(lifted)
    own = shapely.STRtree([s.geom for s in plan.roads])
    ok = {id(s) for s in plan.kerbed}
    houses = shapely.STRtree(plan.houses) if plan.houses else None
    mids = shapely.STRtree([q.centroid for q in plan.houses]) if plan.houses else None
    tops = np.array([f.geom.coords[0][:2] for f in plan.crossings]).reshape(-1, 2)
    P, runs = [], []
    count = 0
    for poly in getattr(asphalt, "geoms", [asphalt]):
        if poly.geom_type != "Polygon":
            continue
        poly = shapely.geometry.polygon.orient(poly)
        for ring in (poly.exterior, *poly.interiors):
            if ring.length < 14:
                continue
            n = max(8, round(ring.length / STEP))
            s = np.arange(n) * ring.length / n
            at = shapely.get_coordinates(shapely.line_interpolate_point(ring, s))
            t = np.roll(at, -1, 0) - np.roll(at, 1, 0)
            t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
            out = np.stack([t[:, 1], -t[:, 0]], 1)
            pts = shapely.points(at)
            i = own.nearest(pts)
            good = np.array([id(plan.roads[k]) in ok for k in i]) & shapely.contains_xy(plan.box, *at.T) & ~shapely.contains_xy(lifted, *at.T)
            if mids is not None:  # open ground between towns has none
                near = np.bincount(mids.query(pts, predicate="dwithin", distance=55)[0], minlength=n)
                good &= near >= 2
            if good.sum() < 4:
                continue
            most = np.array([WALK.get(plan.roads[k].props["class"], 2.6) for k in i]) * h.wide
            reach = most * 1.5 + 2.5  # paved to the wall, where one stands not much farther back
            rays = shapely.linestrings(np.stack([at + out * .35, at + out * reach[:, None]], 1))
            wide, wall = most.copy(), np.zeros(n)
            a, b = edges.query(rays, predicate="intersects")
            hit = np.full(n, np.inf)
            np.minimum.at(hit, a, shapely.distance(pts[a], shapely.intersection(rays[a], sides[b])))
            wide = np.minimum(wide, hit / 2 + .02)
            if houses is not None:
                a, b = houses.query(rays, predicate="intersects")
                d = np.full(n, np.inf)
                np.minimum.at(d, a, shapely.distance(pts[a], shapely.intersection(rays[a], np.asarray(plan.houses, object)[b])))
                wall = (d < np.where(np.isfinite(hit), wide, reach)).astype(float)
                wide = np.where(wall > 0, d + .12, wide)
            if n > 5:  # no slivers up the gaps between houses
                wide = np.minimum(wide, ndimage.grey_opening(wide, 5, mode="nearest") + .15)
            good &= wide > .45
            high = np.full(n, h.high)
            if len(tops):  # let down where people cross
                near = np.sqrt(((at[:, None] - tops[None]) ** 2).sum(-1)).min(1) - np.array([surface.width_of(plan.roads[k]) / 2 for k in i])
                high = np.minimum(high, .02 + (h.high - .02) * np.clip((near - .9) / 1.6, 0, 1))
            if good.all():
                cut = [(0, n + 1)]
            else:
                j = int(np.argmin(good))
                g = np.roll(good, -j)
                e = np.flatnonzero(np.diff(np.concatenate([[0], g.astype(int), [0]])))
                cut = [(a + j, b + j) for a, b in zip(e[::2], e[1::2]) if b - a >= 4]
            for a, b in cut:
                q = np.arange(a, b) % n
                along = np.arange(b - a) * ring.length / n
                hi = high[q]
                if not good.all():  # it runs out into the ground at its ends
                    hi = hi * np.clip(np.minimum(along, along[::-1]) / 2 + .1, 0, 1)
                P.append(np.column_stack([at[q], out[q], wide[q], hi, along, wall[q]]))
                road = plan.roads[int(np.bincount(i[q]).argmax())]
                u = _seed(road)
                painted = h.kerb2 is not None and (u * 7.3) % 1 < h.painted
                runs.append([count, b - a, _pick(h.walk, (u * 3.7) % 1), *h.tint[int(u * 97) % len(h.tint)], *h.kerb, *(h.kerb2 if painted else h.kerb), h.band if painted else 0, round(u, 3)])
                count += b - a
    return (np.concatenate(P).astype(np.float32), runs) if P else empty


def unkerbed(w, plan: Plan) -> list[tuple]:
    """The streets with no kerb that are laid from wall to wall, and with what: those for walking, and the narrow lanes of old towns."""
    h = habit(w.place.get("cc"))
    tags = lambda s: {r.get("value") for r in s.props.get("road_surface") or []}
    pick = []
    for s in w.data["near"].get("segment", []):
        c = s.props.get("class")
        if s.props.get("subtype") != "road" or s.geom.geom_type != "LineString" or s.geom.length < 6 or surface.raised(s) or s.props.get("country"):
            continue
        said, narrow = tags(s), c in ("residential", "unclassified", "living_street", "service", "tertiary", "secondary") and surface.width_of(s) < 6.5
        stones = next((LAID[v] for v in said if v in LAID), None)
        if c == "pedestrian" and not said & LOOSE or narrow and s not in plan.kerbed and not said & LOOSE:
            if stones is None:  # tar, but for the streets that never got any
                stones = _pick(h.foot, _seed(s)) if c == "pedestrian" or (_seed(s) * 5.3) % 1 < h.shared * (1.5 if c == "living_street" else 1) else TAR
            pick.append((s, stones))
    return pick


def lanes(w, plan: Plan, first: int = 0) -> tuple[np.ndarray, list]:
    """Those streets, written as `kerbs` writes a pavement."""
    h, pick = habit(w.place.get("cc")), unkerbed(w, plan)
    setts = [s for s in plan.kerbed if "paving_stones" in {r.get("value") for r in s.props.get("road_surface") or []} and s.props["class"] not in ("motorway", "trunk")]
    if not pick and not setts or not plan.houses:
        return np.zeros((0, 8), np.float32), []
    houses, solid = shapely.STRtree(plan.houses), np.asarray(plan.houses, object)
    mids = shapely.STRtree([q.centroid for q in plan.houses])
    mine = {id(s) for s, _ in pick}
    road = shapely.union_all([s.geom.buffer(surface.width_of(s) / 2 + .2, cap_style="flat") for s in plan.main if id(s) not in mine] or [shapely.Polygon()])
    P, runs, count = [], [], first
    for k, (s, laid) in enumerate(pick):
        line = s.geom.intersection(plan.box).difference(road)
        for piece in getattr(line, "geoms", [line]):
            if piece.geom_type != "LineString" or piece.length < 5:
                continue
            n = max(5, round(piece.length / 1.4) + 1)
            at = shapely.get_coordinates(shapely.line_interpolate_point(piece, np.linspace(0, piece.length, n)))
            t = ndimage.gaussian_filter1d(np.gradient(at, axis=0), 1.2, axis=0, mode="nearest")
            t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
            out = np.stack([t[:, 1], -t[:, 0]], 1)
            pts = shapely.points(at)
            if np.bincount(mids.query(pts, predicate="dwithin", distance=40)[0], minlength=n).mean() < 3:
                continue
            good = np.ones(n, bool)
            good[houses.query(pts, predicate="intersects")[0]] = False
            half = surface.width_of(s) / 2
            far, sides, walls = half + (2.2 if laid == TAR else 7), [], []
            for d in (-1, 1):
                rays, hit = shapely.linestrings(np.stack([at, at + out * d * far], 1)), np.full(n, np.inf)
                a, b = houses.query(rays, predicate="intersects")
                np.minimum.at(hit, a, shapely.distance(pts[a], shapely.intersection(rays[a], solid[b])))
                wall = np.isfinite(hit)
                wide = np.where(wall, hit, np.median(hit[wall]) if wall.mean() > .15 else half + .3)
                sides.append(np.minimum(wide, ndimage.grey_opening(wide, 5, mode="nearest") + .1) + np.where(wall, .2, 0))
                walls.append(wall)
            if laid == TAR and (walls[0] | walls[1]).mean() < .4:  # a drive or a yard, better left to the ground
                continue
            e = np.flatnonzero(np.diff(np.concatenate([[0], good.astype(int), [0]])))
            u = _seed(s)
            tint = h.tint[int(u * 97) % len(h.tint)]
            for a, b in zip(e[::2], e[1::2]):
                if b - a < 4:
                    continue
                q = np.arange(a, b)
                P.append(np.column_stack([at[q] - out[q] * sides[0][q, None], out[q], sides[0][q] + sides[1][q], np.full(b - a, .024 + k % 5 * .004), (q - a) * piece.length / (n - 1), walls[1][q].astype(float)]))
                runs.append([count, b - a, laid, *tint, *h.kerb, *h.kerb, 0.0, round(u, 3)])
                ring = np.concatenate([at[q] - out[q] * sides[0][q, None], (at[q] + out[q] * sides[1][q, None])[::-1]])
                w.data["laid"].append((shapely.Polygon(ring).buffer(0), surface.ASPHALT if laid == TAR else surface.PAVING))
                count += b - a
    # a carriageway between kerbs that the map calls paved with stones is one of setts: the map folds the two together
    for k, s in enumerate(setts):
        line, half, u = s.geom.intersection(plan.box), surface.width_of(s) / 2 - .3, _seed(s)
        for piece in getattr(line, "geoms", [line]):
            if piece.geom_type != "LineString" or piece.length < 5:
                continue
            n = max(5, round(piece.length / 1.4) + 1)
            at = shapely.get_coordinates(shapely.line_interpolate_point(piece, np.linspace(0, piece.length, n)))[:, :2]
            t = ndimage.gaussian_filter1d(np.gradient(at, axis=0), 1.2, axis=0, mode="nearest")
            t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
            out = np.stack([t[:, 1], -t[:, 0]], 1)
            P.append(np.column_stack([at - out * half, out, np.full(n, 2 * half), np.full(n, .02 + k % 4 * .003), np.linspace(0, piece.length, n), np.zeros(n)]))
            runs.append([count, n, h.setts, *(GREY if h.setts == SETTS else h.tint[0]), *h.kerb, *h.kerb, 0.0, round(u, 3)])
            w.data["laid"].append((piece.buffer(half + .3, cap_style="flat"), surface.ASPHALT))
            count += n
    return (np.concatenate(P).astype(np.float32) if P else np.zeros((0, 8), np.float32)), runs


def level(w, plan: Plan) -> None:
    """A street is laid true: the lumps a survey leaves in it, of cars and rubbish it took for ground, are pressed out."""
    walk = [q for q in w.data["near"].get("segment", []) if q.props.get("class") in ("pedestrian", "living_street") and q.geom.geom_type == "LineString" and not surface.raised(q)]
    _paths(w)
    if not plan.kerbed and not walk:
        return
    shapes = [(q.geom.buffer(surface.width_of(q) / 2 + 8), 1) for q in plan.kerbed] + [(q.geom.buffer(surface.width_of(q) / 2 + 3), 1) for q in walk]
    g, y = w.grids[0], w.ground[0]
    on = surface.rasterize(shapes, g).astype(np.float32)
    if on.shape != y.shape:
        return
    s = 2.4 / g.cell
    even = lambda on: ndimage.gaussian_filter(y * on, s) / np.maximum(ndimage.gaussian_filter(on, s), 1e-3)
    smooth = even(on)
    foot = embank.below(w)
    if foot is not None:  # what lies under a wall has no say in the street above it
        smooth = np.where(foot, even(on * foot), even(on * ~foot))
    k = ndimage.gaussian_filter(on, 1.2 / g.cell) * on
    w.ground[0] = (y + np.clip(smooth - y, -.5, .5) * k).astype(y.dtype)
    if fine := w.data.get("close"):  # nor do finer points add any
        fine["more"] = fine["more"] * (1 - ndimage.gaussian_filter(surface.rasterize(shapes, fine["grid"]).astype(np.float32), 4))
    _grade(w, [(q, surface.width_of(q) / 2 + 3.2) for q in plan.kerbed] + [(q, surface.width_of(q) / 2 + 5) for q, _ in unkerbed(w, plan)])


def _paths(w) -> None:
    """A path across a hillside is a shelf cut into it, which a survey with a point every few metres has smoothed away."""
    out = []
    for s in w.data["near"].get("segment", []):
        if s.props.get("class") not in ("footway", "path", "cycleway", "track", "pedestrian", "living_street") or s.props.get("subclass") in ("sidewalk", "crosswalk", "cycle_crossing") or \
                s.geom.geom_type != "LineString" or s.geom.length < 4 or surface.raised(s):
            continue
        n = max(3, int(s.geom.length / 3) + 1)
        p = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, n)))[:, :2]
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        o = np.stack([-t[:, 1], t[:, 0]], 1) * 1.5
        if np.quantile(np.abs(w.height(*(p + o).T) - w.height(*(p - o).T)) / 3, .8) > .14:
            out.append((s, max(surface.width_of(s) / 2, .7) + .3))
    if out:
        _grade(w, out, 1.3)


def _grade(w, streets: list[tuple], soft: float = 2.5) -> None:
    """Streets climb along their length and hardly at all across it, whatever a survey makes of the foot of the walls.
    Each with how far from its middle it is level; `soft` metres further out the ground is its own again."""
    at, up, broad = [], [], []
    for s, reach in streets:
        n = max(3, round(s.geom.length / 1.5) + 1)
        p = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, n)))[:, :2]
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        side = np.stack([-t[:, 1], t[:, 0]], 1)
        y = np.median([w.height(*(p + side * o).T) for o in (-1, 0, 1)], axis=0)
        m = min(n - 1, 8)
        y = ndimage.gaussian_filter1d(np.pad(y, m, mode="reflect", reflect_type="odd"), 2.5)[m:-m]  # its ends stay where the next street begins
        at.append(p), up.append(y), broad.append(np.full(n, reach))
    if not at:
        return
    at, up, broad = np.concatenate(at), np.concatenate(up), np.concatenate(broad)
    g = w.grids[0]
    x, z = g.centres()
    near = surface.rasterize([(shapely.MultiPoint(at[a:a + 400]).buffer(broad[a:a + 400].max() + soft), 1) for a in range(0, len(at), 400)], g) > 0
    x, z = x[near], z[near]
    tree = spatial.cKDTree(at)
    d, i = tree.query(np.column_stack([x, z]), k=6)
    i = np.minimum(i, len(at) - 1)
    k = 1 / np.maximum(d, .3) ** 3
    target, reach = (up[i] * k).sum(1) / k.sum(1), (broad[i] * k).sum(1) / k.sum(1)
    t = np.clip((reach + soft - d[:, 0]) / soft, 0, 1)
    more = target - w.ground[0][near]
    keep = np.clip(more * .15, -.15, .15)
    level = np.clip((4 - np.abs(more)) / 2, 0, 1)  # farther off than that it is another street, or the river
    w.ground[0][near] += (np.clip(more - keep, -1.6, 1.6) * t * t * (3 - 2 * t) * level).astype(w.ground[0].dtype)
    # and on out to the walls that line it, where a survey takes steps, stalls and the foot of a front for a bank of earth
    walls = [(q, 1) for f in w.data["near"].get("building", []) if not f.props.get("is_underground") for q in (f.geom.buffer(2.6).difference(f.geom.buffer(-2)),) if not q.is_empty]
    if not walls or soft < 2:
        return
    foot = surface.rasterize(walls, g) > 0
    x, z = (q[foot] for q in g.centres())
    d, i = tree.query(np.column_stack([x, z]), k=6)
    i = np.minimum(i, len(at) - 1)
    k = 1 / np.maximum(d, .3) ** 3
    more = (up[i] * k).sum(1) / k.sum(1) - w.ground[0][foot]
    t = np.clip((broad[i[:, 0]] + 7.5 - d[:, 0]) / 2, 0, 1) * np.clip((2.4 - np.abs(more)) / .5, 0, 1)
    lift = np.zeros(w.ground[0].shape, np.float32)
    lift[foot] = (more - np.clip(more * .15, -.15, .15)) * t
    w.ground[0] += ndimage.gaussian_filter(lift, .8 / g.cell).astype(w.ground[0].dtype)


def paint(w, plan: Plan) -> np.ndarray:
    """Strips of paint: x, z, x, z, width, colour. The bars of a crossing lie along the road."""
    cc = w.place.get("cc")
    h, left = habit(cc), cc in DRIVES_LEFT
    rows: list[tuple] = []

    def draw(line, width, colour, dash=None):
        for ln in getattr(line, "geoms", [line]):
            if ln.is_empty or ln.geom_type != "LineString" or ln.length < .3:
                continue
            on, off = dash or (ln.length, 0)
            for s in np.arange(0 if not dash else off / 2, max(ln.length - .3, .1), on + off):
                c = np.asarray((ops.substring(ln, s, min(s + on, ln.length)) if dash else ln).simplify(.03).segmentize(3).coords)[:, :2]
                rows.extend((*a, *b, width, colour) for a, b in zip(c, c[1:]))

    sealed = [s for s in plan.main if not {r.get("value") for r in s.props.get("road_surface") or []} & {"unpaved", "gravel", "dirt", "paving_stones"}]
    half = {id(s): surface.width_of(s) / 2 for s in plan.main}
    # crossings: where the map has them, and at the corners of streets where the country always paints them
    cross = []  # (road, metres along, painted how)
    if sealed:
        tree = shapely.STRtree([s.geom for s in sealed])
        for f in plan.crossings:
            tag = dict(f.props.get("source_tags") or [])
            i = tree.query_nearest(f.geom, max_distance=6, all_matches=False)
            if len(i) and tag.get("crossing") not in ("unmarked", "no") and tag.get("crossing:markings") not in ("no",):
                s = sealed[int(i[0])]
                cross.append((s, s.geom.project(f.geom), "lines" if tag.get("crossing:markings") in ("lines", "dashes", "dots") or not h.zebra else "bars", tag.get("crossing") == "traffic_signals"))
        if h.corners:
            for k, arms in plan.knots.items():
                if sum(a.props["class"] in BIG or a.props["class"] == "residential" for a in arms) < 3 or any(a.props.get("country") for a in arms):
                    continue
                for s in arms:
                    if s not in sealed or s.geom.length < 26:
                        continue
                    back = max((half[id(o)] for o in arms if o is not s), default=4) + 3.2
                    t = back if math.dist(s.geom.coords[0][:2], k) < 1.5 else s.geom.length - back
                    if not any(o is s and abs(t - v) < 14 for o, v, *_ in cross):
                        big = s.props["class"] in BIG
                        cross.append((s, t, "bars" if big or _seed(s) < .35 else "lines", True))
    shut = {}
    for s, t, how, stop in cross:
        a, b = s.geom.interpolate(max(t - 1, 0)), s.geom.interpolate(min(t + 1, s.geom.length))
        L = math.hypot(b.x - a.x, b.y - a.y) or 1
        d, m = np.array([(b.x - a.x) / L, (b.y - a.y) / L]), np.array(s.geom.interpolate(t).coords[0][:2])
        n = np.array([-d[1], d[0]])  # to the right of the line's own way
        H = half[id(s)] - .35
        shut.setdefault(id(s), []).append((t - 2.6, t + 2.6))
        if how == "bars":
            k = max(2, round(2 * H / (h.zebra * 2)))
            for j in range(k):
                c = m + n * ((j + .5) / k * 2 - 1) * H
                rows.append((*(c - d * 1.5), *(c + d * 1.5), h.zebra, WHITE))
        else:
            for e in (-1.5, 1.5):
                rows.append((*(m + d * e - n * H), *(m + d * e + n * H), .3, WHITE))
        if stop:
            way = surface.one_way(s)
            for e in (-1, 1):  # a line to stop at on each side that is driven toward it
                if way and way == e:
                    continue
                at = t + e * 2.9
                if not 0 < at < s.geom.length:
                    continue
                side = e * (1 if left else -1)  # those who come from t+ drive against the line
                c = m + d * e * 2.9
                lo, hi = (-H, H) if way else (.15, H)
                rows.append((*(c + n * lo * (1 if way else side)), *(c + n * hi * (1 if way else side)), .42, WHITE))
                shut[id(s)].append((min(t, at) - .3, max(t, at) + .3))
    rounds = shapely.union_all([shapely.Point(k).buffer(max(half[id(a)] for a in v) + 1.5) for k, v in plan.knots.items()]) if plan.knots else None
    for s in sealed:
        wd, line, c = 2 * half[id(s)], s.geom, s.props["class"]
        gaps = sorted(shut.get(id(s), []))
        pieces, at = [], 0.0
        for a, b in gaps:
            if a > at + .5:
                pieces.append(ops.substring(line, at, a))
            at = max(at, b)
        if at < line.length - .5:
            pieces.append(ops.substring(line, at, line.length))
        big, way = c in BIG, surface.one_way(s)
        for ln in pieces:
            if rounds is not None:
                ln = ln.difference(rounds)
            if not way and (big and wd > 5.4 or wd > 8.5 and (c != "residential" or not h.double)):
                if h.double and big:
                    for o in (-.12, .12):
                        draw(shapely.offset_curve(ln, o), .1, h.middle)
                else:
                    draw(ln, .12, h.middle, (3, 6) if not h.double else (3, 9))
            if wd >= 11 and (big or way):
                lanes = [0.0] if way and wd < 15 else [-wd / 4, wd / 4] if not way else [-wd / 6, wd / 6]
                for o in lanes:
                    draw(shapely.offset_curve(ln, o), .1, WHITE, (3, 9))
            if h.edge and _seed(s) < h.edge and not s.props.get("country"):
                for o in (wd / 2 - .28, wd / 2 - .5):
                    for e in (-1, 1):
                        draw(shapely.offset_curve(ln, o * e), .07, YELLOW)
            elif s.props.get("country") and big and wd > 6:
                for e in (-1, 1):
                    draw(shapely.offset_curve(ln, e * (wd / 2 - .25)), .1, WHITE)
    out = np.array(rows, np.float32).reshape(-1, 6)
    if len(out):
        out = out[shapely.contains_xy(plan.box, out[:, 0], out[:, 1]) & shapely.contains_xy(plan.box, out[:, 2], out[:, 3])]
    return out


def sections(w, plan: Plan) -> None:
    """What every street holds from kerb to kerb (lanes.py), kept in its properties for the paint and the traffic."""
    t, kerbed = strips.traffic(w), {id(s) for s in plan.kerbed}
    for s in plan.roads:
        u = _seed(s)
        town = id(s) in kerbed or not s.props.get("country")
        s.props["section"] = strips.section(s, t, town, lambda n: (u * (7.31 + 3.77 * n) + .137 * n) % 1)


def lay(w) -> None:
    """Work both out: w.data gets `kerbs`, `kerb_runs`, `paint` and the rounded `corners` that are road and not pavement."""
    w.data.pop("corners", None)
    plan = Plan(w)
    level(w, plan)
    sections(w, plan)
    w.data["laid"] = []  # ground that is paved now, whatever the picture from space made of it
    points, runs = kerbs(w, plan)
    more, also = lanes(w, plan, len(points))
    w.data["kerbs"], w.data["kerb_runs"] = np.concatenate([points, more]).astype(np.float32), runs + also
    w.data["paint"] = paint(w, plan)
    if len(w.data["kerbs"]):
        w.note("kerbs and pavements", "inferred", "Overture Maps", f"{w.data['kerbs'][:, 6][np.r_[np.diff(w.data['kerbs'][:, 6]) < 0, True]].sum() / 1000:.1f} km along mapped streets; how broad and what they are laid with follows the country and the room between road and walls")
    if len(w.data["paint"]):
        w.note("road markings", "invented", "", "crossings where the map has them; the rest as that country paints roads of that size")
