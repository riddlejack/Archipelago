"""A street of houses that stand each in its own garden, as North America and Australia lay it out: a poured kerb and gutter, a mown strip with
the trees in it, and only then the sidewalk, which a drive to every garage crosses. A dead end widens to a circle that a fire engine can turn in.

What the map has comes first: the sidewalks it draws give the strip its breadth and the street its own. Where a town has none on the map they are
laid as such towns have them, and so are the drives, which hardly any map holds. Whoever lives there sees from their window what is here."""

from __future__ import annotations

import math
import zlib
from collections import defaultdict

import numpy as np
import shapely
from scipy import spatial
from . import nd as ndimage

from . import lanes, surface
from .raster import Grid
from .sources.overture import Feature

LANDS = {"US", "CA", "AU", "NZ"}
CLASSES = ("residential", "unclassified", "tertiary", "secondary")
WALK = 1.5  # metres: five feet, by every town's rules
STRIP = {"US": 2.0, "CA": 1.8, "AU": 2.4, "NZ": 1.6}  # of grass, where no map tells
STREET = 8.6  # from kerb to kerb: two lanes and room for a car that calls
BACK = 6.0  # a house no nearer to the kerb than this has a garden before it
ROW = .82  # and where fronts fill more of the street than this it is a row in a town
TALL, ALONE = 14.0, .62  # metres: what is higher is no house; and the share of what stands along it that must be houses with air round them
CLOSE = {**dict.fromkeys(LANDS, 4.0)}  # houses on a hectare along a street from which on it is a town's, however green it looks from space
CLOSE_ELSEWHERE = 9.0
KERB = 3  # what a kerb's points say of what ends them (paving.kerbs): grass, as high as the kerb is
POURED = {**dict.fromkeys(("IA", "NE"), .75), **dict.fromkeys(("TX", "LA"), .6), "OK": .55, "MO": .4, "MI": .35, "KS": .35, "SD": .3, "ND": .3, "IN": .2, "WI": .2, "MN": .12, "OH": .15, "FL": .02}  # of such streets, the share poured in concrete; everywhere else they are tarred
HOME = .42  # of the places on the drives, how many have a car
ACROSS = .02  # metres that a strip or a sidewalk falls towards the street for each one across


def _luck(*at) -> float:
    return (zlib.crc32(",".join(f"{v:.0f}" if isinstance(v, float) else str(v) for v in at).encode()) % 9973) / 9973


def housed(w) -> int:
    """Streets under old trees, or between broad lawns, look like open country from space, and are none where house stands beside house. How many there were."""
    n, least = 0, CLOSE.get(w.place.get("cc"), CLOSE_ELSEWHERE)
    for scope in ("near", "mid"):
        homes = [f.geom.centroid for f in w.data.get(scope, {}).get("building", []) if 60 < f.geom.area < 1500 and not f.props.get("is_underground")]
        some = [s for s in w.data[scope].get("segment", []) if s.props.get("country") and s.props.get("class") in (*CLASSES, "living_street") and s.geom.geom_type == "LineString" and s.geom.length > 1]
        if not some:
            continue
        walks = [s.geom for s in w.data[scope]["segment"] if s.props.get("subclass") == "sidewalk"]
        if walks:  # whoever has a sidewalk lives in a town
            foot = shapely.union_all(walks)
            for s in some:
                if foot.intersection(s.geom.buffer(13, cap_style="flat")).length > .7 * s.geom.length:
                    s.props["country"], s.props["apart"], n = False, False, n + 1
        some = [s for s in some if s.props["country"]]
        if not homes or not some:
            continue
        tree = shapely.STRtree(homes)
        # (judged by what of it lies on the map, which has no houses past its edge)
        half = max(float(np.abs(shapely.get_coordinates(homes)).max()), 60)
        about = [s.geom.intersection(shapely.box(-half, -half, half, half)).buffer(45) for s in some]
        count = np.bincount(tree.query(about, predicate="contains")[0], minlength=len(some))
        for s, a, c in zip(some, about, count):
            if c >= 4 and c / max(a.area / 1e4, 1e-3) >= least:
                s.props["country"], s.props["apart"], n = False, False, n + 1
    return n


def _sides(line, half: float, step: float = 4.0):
    """Points along both edges of a way, and which way is out: (points, out, side)."""
    s = np.arange(min(step, line.length) / 2, line.length, step)
    at = shapely.get_coordinates(shapely.line_interpolate_point(line, s))[:, :2]
    to = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(s + .5, line.length)))[:, :2] - shapely.get_coordinates(shapely.line_interpolate_point(line, np.maximum(s - .5, 0)))[:, :2]
    to /= np.maximum(np.hypot(*to.T), 1e-6)[:, None]
    out = np.stack([-to[:, 1], to[:, 0]], 1)
    return at, out


def _ways(w, scope: str = "near") -> list:
    return [s for s in w.data.get(scope, {}).get("segment", []) if s.props.get("subtype") == "road" and s.geom.geom_type == "LineString" and s.geom.length > 1 and not surface.raised(s)]


def _homes(w) -> tuple[list, list]:
    """The outlines of the houses near, and whose each is."""
    some = [(q, f) for f in w.data["near"].get("building", []) if not f.props.get("is_underground") for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon" and q.area > 25]
    return [q for q, _ in some], [f for _, f in some]


def _named(ways: list, streets: list) -> None:
    """A footpath that keeps beside a street for most of its way is that street's sidewalk, whether the map says so or not."""
    tree = shapely.STRtree([s.geom for s in streets])
    for s in ways:
        if s.props.get("class") != "footway" or s.props.get("subclass") or s.geom.length < 12:
            continue
        n = max(3, int(s.geom.length / 6))
        at, out = _sides(s.geom, 0, s.geom.length / n)
        near, d = tree.query_nearest(shapely.points(at), max_distance=16, return_distance=True, all_matches=False)
        if len(d) < .7 * len(at):
            continue
        p, o = at[near[0]], out[near[0]]
        q = np.array([streets[k].geom.interpolate(streets[k].geom.project(shapely.Point(c))).coords[0][:2] for k, c in zip(near[1], p)]) - p
        if (np.abs((q * o).sum(1)) > .94 * np.maximum(np.hypot(*q.T), 1e-6)).mean() > .7 and np.median(d) > 3:
            s.props["subclass"] = "sidewalk"


def find(w) -> None:
    """Which streets are such, in their properties: `lawn`, how broad the strip is on either hand (left, right) or 0. The sidewalks the map lacks, the
    circles at dead ends (`bulbs`) and the drives (`drives`) go into w.data."""
    near = w.data["near"]
    near["segment"] = [s for s in near.get("segment", []) if not s.props.get("guess")]
    w.data["bulbs"], w.data["drives"] = [], []
    for s in near["segment"]:
        s.props.pop("lawn", None)
        s.props.pop("strip", None)
    cc = w.place.get("cc")
    if cc not in LANDS:
        return
    ways, (homes, whose) = _ways(w), _homes(w)
    for f in whose:
        f.props.pop("garage", None), f.props.pop("home", None)
    streets = [s for s in ways if s.props.get("class") in CLASSES and not s.props.get("country")]
    _wires(w, streets)
    if not streets or not homes:
        return
    tree, fronts = shapely.STRtree(homes), np.asarray(homes, object)
    _named(ways, streets)
    # houses that stand each by itself, and are houses
    a, b = tree.query(fronts, predicate="dwithin", distance=.5)
    alone = np.bincount(a[a != b], minlength=len(fronts)) == 0
    alone &= np.array([q.area < 700 and (f.props.get("height") or 0) < TALL and (f.props.get("num_floors") or 0) < 4 for q, f in zip(homes, whose)])
    walks = [s for s in ways if s.props.get("class") == "footway" and s.props.get("subclass") == "sidewalk"]
    paths = shapely.STRtree([s.geom for s in walks]) if walks else None
    seen = []
    for s in streets:
        half = surface.width_of(s) / 2
        at, out = _sides(s.geom, half)
        got, own = [], []
        for side in (-1, 1):
            o = out * side
            rays = shapely.linestrings(np.stack([at + o * .5, at + o * 45], 1))
            a, b = tree.query(rays, predicate="intersects")
            own += list(np.unique(b))
            d = np.full(len(at), np.inf)
            np.fmin.at(d, a, shapely.distance(shapely.points(at[a]), shapely.intersection(rays[a], fronts[b])))
            hit = np.isfinite(d)
            back = float(np.quantile(d[hit], .25)) - half if hit.sum() > 1 else np.inf
            off = np.full(len(at), np.nan)
            if paths is not None:
                rays = shapely.linestrings(np.stack([at + o * min(half, 2.5), at + o * (half + 9)], 1))
                a, b = paths.query(rays, predicate="intersects")
                if len(a):
                    e = np.full(len(at), np.inf)
                    np.minimum.at(e, a, shapely.distance(shapely.points(at[a]), shapely.intersection(rays[a], np.asarray(paths.geometries, object)[b])))
                    off = np.where(np.isfinite(e), e, np.nan)
            got.append((back, float((d < half + 14).mean()), np.isfinite(off).mean(), float(np.nanmedian(off)) if np.isfinite(off).any() else None))
        seen.append((s, got, own))
    # a street that runs on from one piece to the next is judged as one
    whole = defaultdict(list)
    for s, got, own in seen:
        whole[s.name or id(s)].append((s.geom.length, got, own))
    lawned = []
    for s, got, _ in seen:
        own = np.unique(np.concatenate([np.asarray(q[2], int) for q in whole[s.name or id(s)]]))
        if not len(own) or alone[own].mean() < ALONE:
            continue
        same = [q[:2] for q in whole[s.name or id(s)]]
        n = sum(q[0] for q in same)
        back = min((np.average([min(g[i][0], 45) for _, g in same], weights=[q[0] for q in same]) for i in (0, 1)))
        full = max(sum(l * g[i][1] for l, g in same) / n for i in (0, 1))
        if back >= BACK and full < ROW and any(np.isfinite(g[i][0]) for _, g in same for i in (0, 1)):
            lawned.append((s, got))
    if not lawned:
        return
    # is the town's map one that has sidewalks? Then a street without any has none.
    total = sum(s.geom.length for s, _ in lawned)
    mapped = sum(s.geom.length * np.mean([g[2] > .5 for g in got]) for s, got in lawned) / max(total, 1)
    for s, got in lawned:
        p, told = s.props, any(r.get("value") for r in s.props.get("width_rules") or [])
        offs = [g[3] for g in got if g[2] > .4 and g[3] is not None]
        if not told and p["class"] in ("residential", "unclassified"):
            wide = min(p.get("fits") or STREET, STREET)
            if offs:  # as broad as its sidewalks leave room for, with some grass between
                wide = min(wide, max(6.4, 2 * (min(offs) - WALK / 2 - 1.2)))
            p["fits"] = round(float(wide), 2)
        half, lawn = surface.width_of(s) / 2, []
        for g in got:
            if g[2] > .4 and g[3] is not None:
                lawn.append(round(max(0.0, g[3] - half - WALK / 2), 2))
            else:
                lawn.append(STRIP[cc] if mapped < .3 else 0.0)
        p["lawn"] = lawn
        p["strip"] = mapped < .3 and not all(g[2] > .4 for g in got)  # its sidewalks are ours to lay
    lawn_ = [s for s, _ in lawned]
    w.data["bulbs"] = _bulbs(w, lawn_, ways, homes, walks)
    _lay(w, lawn_, ways, homes, walks)
    w.data["drives"] = _drives(w, lawn_, ways, homes, whose)


def _wires(w, streets: list) -> None:
    """From about 1970 on a new neighbourhood had to put its wires under the ground, and it is known by its plan: streets that bend and end in circles, where older ones make a
    grid (Barrington-Leigh and Millard-Ball, 2015). What the map has seen of poles counts for more."""
    if lanes.year(w) < 1970:
        return
    poles = [f.geom.centroid for scope in ("near", "mid") for f in w.data.get(scope, {}).get("infrastructure", []) if f.props.get("class") in ("power_pole", "utility_pole", "minor_line")]
    held = shapely.STRtree(poles) if poles else None
    some = [s for scope in ("near", "mid") for s in _ways(w, scope) if s.props.get("class") in (*CLASSES, "primary", "living_street", "trunk")]
    ends: dict[tuple, set] = defaultdict(set)
    for s in some:
        c = shapely.get_coordinates(s.geom)[:, :2]
        for q, r in ((c[0], c[1]), (c[-1], c[-2])):
            ends[round(q[0]), round(q[1])].add(round(math.degrees(math.atan2(*(r - q))) / 20))
    if not ends:
        return
    at, arms = np.array(list(ends), float), np.array([len(v) for v in ends.values()])
    edge = np.abs(at).max(1) > .97 * w.grids[1 if w.data.get("mid", {}).get("segment") else 0].half  # (what runs off the map ends nowhere)
    at, arms = at[~edge], arms[~edge]
    knots = spatial.cKDTree(at) if len(at) else None
    middle = shapely.STRtree([s.geom for s in some])
    for s in streets:
        m = s.geom.centroid
        if knots is None or s.props.get("wires") is not None or held is not None and len(held.query(s.geom.buffer(25), predicate="contains")) > 1:
            continue
        i = np.array(knots.query_ball_point((m.x, m.y), 380), int)
        a = arms[i]
        dead, three, four = (int((a == 1).sum()), int((a == 3).sum()), int((a >= 4).sum()))
        if dead + three + four < 5:
            continue
        bent = [_bend(some[k].geom) for k in middle.query(m.buffer(380), predicate="intersects") if some[k].props["class"] == "residential"]
        # (streets that only bend are older: Levittown's of 1947 do, and have their poles)
        if dead / (dead + three + four) > (.1 if bent and np.average(bent) > .0045 else .14) and four / max(three + four, 1) < .5:
            s.props["wires"] = False


def _bend(line) -> float:
    """How much a way turns, in radians for each metre."""
    d = np.diff(shapely.get_coordinates(line.simplify(.5))[:, :2], axis=0)
    return float(np.abs((np.diff(np.arctan2(d[:, 1], d[:, 0])) + math.pi) % (2 * math.pi) - math.pi).sum() / max(line.length, 20))


def _bulbs(w, streets: list, ways: list, homes: list, walks: list) -> list:
    """The circles that dead ends widen to: as broad as the sidewalk round it says, else as the houses about it leave room for."""
    cars = [s for s in ways if s.props.get("class") in surface.CARRIAGE]
    tree, edge, out = shapely.STRtree([s.geom for s in cars]), w.grids[0].half - 20, []
    house, foot = shapely.STRtree(homes), shapely.union_all([s.geom for s in walks]) if walks else None
    for s in streets:
        if s.props["class"] not in ("residential", "unclassified"):
            continue
        c = shapely.get_coordinates(s.geom)[:, :2]
        for end, before in ((c[0], c[1]), (c[-1], c[-2])):
            p = shapely.Point(end)
            if np.abs(end - [w.grids[0].cx, w.grids[0].cz]).max() > edge or len(tree.query(p, predicate="dwithin", distance=1.0)) != 1:
                continue
            on = (end - before) / max(math.dist(end, before), 1e-6)
            r = None
            if foot is not None:
                rim = shapely.get_coordinates(foot.intersection(p.buffer(27)).segmentize(1.5))[:, :2] - end if foot.intersects(p.buffer(27)) else np.zeros((0, 2))
                d = np.hypot(*rim.T)
                ahead = d[(rim @ on) > .2 * d]
                if len(ahead) > 8 and np.ptp(np.quantile(ahead, [.15, .85])) < 5:
                    r = float(np.median(ahead)) - WALK / 2 - 1.8
            if r is None:
                i = house.query(p, predicate="dwithin", distance=48)
                d = np.array([homes[k].distance(p) for k in i])
                q = np.array([np.asarray(homes[k].centroid.coords[0]) - end for k in i]).reshape(-1, 2)
                if len(i) < 3 or not ((q @ on) > .55 * np.hypot(*q.T)).any() or d.min() < 15:
                    continue
                r = min(12.5, float(d.min()) - 7.5)
            r = min(r, 15.0)
            if r > surface.width_of(s) / 2 + 2.5:
                out.append(p.buffer(r, quad_segs=16))
    return out


def edge(plan_roads: list, bulbs: list):
    """What is road, its circles eased into the streets that lead to them."""
    road = shapely.union_all([s.geom.buffer(surface.width_of(s) / 2, cap_style="flat") for s in plan_roads])
    if not bulbs:
        return road, None
    round_ = shapely.union_all(bulbs)
    whole = road.union(round_)
    neck = whole.buffer(5).buffer(-5).intersection(round_.buffer(9)).difference(road)
    return whole.union(neck).buffer(.05).buffer(-.05), neck


def _lay(w, streets: list, ways: list, homes: list, walks: list) -> None:
    """The sidewalks no map has: round every block of a town whose map has none at all, as far from the kerb as is usual there."""
    mine = [s for s in streets if s.props.get("strip")]
    if not mine:
        return
    cars = [s for s in ways if s.props.get("class") in surface.CARRIAGE]
    road, _ = edge(cars, w.data["bulbs"])
    off = STRIP[w.place["cc"]] + WALK / 2
    reach = max(surface.width_of(s) for s in mine) / 2 + off + 9
    lines = shapely.boundary(road.buffer(4.5).buffer(-4.5).buffer(off).simplify(.05))
    zone = shapely.union_all([*(s.geom.buffer(min(reach, surface.width_of(s) / 2 + off + .4), cap_style="flat") for s in mine), *(b.buffer(off + .4) for b in w.data["bulbs"])])
    others = [s.geom.buffer(surface.width_of(s) / 2 + off + .3) for s in cars if not s.props.get("strip")]
    keep = zone.buffer(3).buffer(-3).difference(shapely.union_all([*others, *(q.buffer(1.2) for q in homes), *(s.geom.buffer(5) for s in walks)]))
    segs = w.data["near"]["segment"]
    foot = lambda line, sub: segs.append(Feature(line, dict(subtype="road", **{"class": "footway"}, subclass=sub, guess=True)))
    left = lines.intersection(keep)
    left = shapely.line_merge(left) if left.geom_type != "LineString" else left
    for q in getattr(left, "geoms", [left]):
        if q.geom_type == "LineString" and q.length > 12:
            foot(q.simplify(.05), "sidewalk")
    # and across the arms of every corner, from one to the next
    n = _knots(cars)
    for s in mine:
        c, half = shapely.get_coordinates(s.geom)[:, :2], surface.width_of(s) / 2
        for q in (c[0], c[-1]):
            if n[round(q[0]), round(q[1])] < 3 or not keep.buffer(4).intersects(shapely.Point(q).buffer(half + off + 2)):
                continue
            others = [surface.width_of(o) / 2 for o in cars if o is not s and min(math.dist(o.geom.coords[0][:2], q), math.dist(o.geom.coords[-1][:2], q)) < 1.5]
            back = max(others, default=half) + off
            if s.geom.length < back + 8:
                continue
            line = s.geom if math.dist(c[0], q) < 1.5 else s.geom.reverse()
            a, b = (np.asarray(line.interpolate(back + e).coords[0][:2]) for e in (-.5, .5))
            t = (b - a) / max(math.dist(a, b), 1e-6)
            o = np.array([-t[1], t[0]]) * (half + off)
            foot(shapely.LineString([(a + b) / 2 - o, (a + b) / 2 + o]), "crosswalk")


def _alleys(ways: list):
    back = [s.geom for s in ways if s.props.get("class") == "service" and s.props.get("subclass") in ("alley", None) and s.geom.length > 50]
    return shapely.STRtree(back) if back else None


def _backs(home, street, alleys) -> bool:
    """Does its plot end at an alley? Then that is where its garage is."""
    if alleys is None:
        return False
    c = home.centroid
    i = alleys.query_nearest(c, max_distance=45, all_matches=False)
    if not len(i):
        return False
    a, b = (np.asarray(g.interpolate(g.project(c)).coords[0]) - c.coords[0] for g in (alleys.geometries[int(i[0])], street.geom))
    return bool(a @ b < -.5 * np.hypot(*a) * np.hypot(*b))


def _drives(w, streets: list, ways: list, homes: list, whose: list) -> list:
    """From every garage to the kerb: (outline, whether it is tar, where it meets the house, the way out from there, how broad, how far to the kerb)."""
    cars = [s for s in ways if s.props.get("class") in surface.CARRIAGE]
    road, _ = edge(cars, w.data["bulbs"])
    rim = road.buffer(.1)  # a little under the kerb, whose bends are drawn finer than this: or the ground shows between them
    streets = [s for s in streets if s.props["class"] != "secondary"]  # nobody backs out into those
    if not streets:
        return []
    own = shapely.STRtree([s.geom for s in streets])
    tree = shapely.STRtree(homes)
    has = [s.geom for s in ways if s.props.get("class") == "service"]
    lanes_ = shapely.STRtree(has) if has else None
    box = shapely.box(*(v - w.grids[0].half * k for v, k in ((w.grids[0].cx, .98), (w.grids[0].cz, .98), (w.grids[0].cx, -.98), (w.grids[0].cz, -.98))))
    corners = [shapely.Point(c) for c, n in _knots(cars).items() if n > 2]
    knots = shapely.STRtree(corners) if corners else None
    out, taken = [], []
    todo = []
    for k, h in enumerate(homes):
        if not 70 < h.area < 700 or not box.contains(h):
            continue
        i = own.query_nearest(h.centroid, max_distance=60, all_matches=False)
        if len(i):
            todo.append((k, h, streets[int(i[0])]))
    behind = _alleys(ways)
    todo = [q for q in todo if not _backs(q[1], q[2], behind)]
    for k, _, s in todo:  # whoever has a firm on the map in such a house has no shop window
        if s.props["class"] == "residential" and whose[k].props.get("subtype") in (None, "residential", "outbuilding"):
            whose[k].props["home"] = True
    said, lost = w.data.get("tract") or {}, set()  # what is known of the garages of a subdivision (tract.py)
    known = [lanes_ is not None and len(lanes_.query(h, predicate="dwithin", distance=7)) > 0 for _, h, _ in todo]
    if todo and np.mean(known) > .3:  # a map that has them has them all
        some = [bool(said.get(whose[q[0]].props.get("id"))) for q in todo]
        todo, known = ([v for v, ok in zip(q, some) if ok] for q in (todo, known))
    if not todo:
        return []
    for (k, h, s), there in zip(todo, known):
        own = said.get(whose[k].props.get("id"))
        if own is not None:
            there = not own or lanes_ is not None and len(lanes_.query(shapely.Point(own["at"]), predicate="dwithin", distance=5)) > 0
        if there:
            continue
        c = shapely.get_coordinates(shapely.geometry.polygon.orient(shapely.Polygon(h.exterior).simplify(.3)))[:, :2]
        a, b = c[:-1], c[1:]
        d = b - a
        long = np.hypot(*d.T)
        n = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(long, 1e-6)[:, None]
        m = (a + b) / 2
        to = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, shapely.line_locate_point(s.geom, shapely.points(m))))[:, :2] - m
        far = np.hypot(*to.T)
        look = (n * to).sum(1) / np.maximum(far, 1e-6)
        ok = (look > .8) & (long > 2.6)
        if not ok.any():
            continue
        u = _luck(float(h.centroid.x), float(h.centroid.y), "drive")
        t = np.array([-to[np.argmin(far)][1], to[np.argmin(far)][0]]) / max(far.min(), 1e-6)
        broad = np.ptp(c @ t)
        f = np.flatnonzero(ok)
        wide = 5.2 if u < .78 or w.place["cc"] in ("US", "CA") and broad > 15 else 3.4
        juts = [i for i in f if 4.6 <= long[i] <= 9.5 and far[i] < far[f].max() - .8]  # a garage stands out before the house
        if broad < 9.5:  # a narrow house on an old, narrow plot: along its side, to what stands behind
            e = 1 if u < .5 else -1
            i = f[np.argmin(far[f])]
            side = (max if e > 0 else min)((c @ t))
            foot = m[i] + t * (side + e * 1.75 - m[i] @ t)
            wide, start, way, deep = 2.6, foot, n[i], 5.0
        else:
            i = min(juts, key=lambda i: far[i]) if juts else f[np.argmax(long[f])]
            along = d[i] / long[i]
            wide = min(wide, max(long[i] - .5, 2.8))
            if juts or long[i] < wide + 2:
                start = m[i]
            else:  # no garage is to be seen in the outline: it is at one end of the front, away from the corner
                e = 1 if _luck(s.name or "", round(float(u) * 3)) < .5 else -1
                start = m[i] + along * e * (long[i] / 2 - wide / 2 - .45)
            way, deep = n[i], 0.0
        if own:
            start, (x, z), wide, deep = np.array(own["at"]), own["along"], min(own["wide"] - .7, 5.4), 0.0
            way = np.array([-z, x])
            lost.add(whose[k].props["id"])
        ray = shapely.LineString([start + way * .3, start + way * 34])
        hit = ray.intersection(surface.cut(road, *ray.buffer(1).bounds))
        if hit.is_empty:
            continue
        run = shapely.Point(start).distance(hit)
        end = start + way * run
        if run < 4 or knots is not None and len(knots.query(shapely.Point(end), predicate="dwithin", distance=surface.width_of(s) / 2 + (4 if own else 7))):
            continue
        line = shapely.LineString([start - way * (deep if deep else .15), end + way * .4])
        shape = line.buffer(wide / 2, cap_style="flat")
        side = np.array([-way[1], way[0]])
        flare = shapely.Polygon([end + side * (wide / 2 + .75) + way * .8, end - side * (wide / 2 + .75) + way * .8, end - side * wide / 2 - way * 1.5, end + side * wide / 2 - way * 1.5])
        others = [homes[j] for j in tree.query(shape, predicate="intersects") if j != k and homes[j].intersection(shape).area > .5]
        if others and not deep or any(shape.distance(q) < .6 for q in taken):
            continue
        shape = shapely.union_all([shape, flare]).difference(shapely.union_all([surface.cut(rim, *shape.buffer(3).bounds), h, *others]))
        shape = max(getattr(shape, "geoms", [shape]), key=lambda q: q.area)
        if shape.geom_type != "Polygon" or shape.area < 8:
            continue
        taken.append(shape)
        if own:
            lost.discard(whose[k].props["id"])
        elif not deep:
            whose[k].props["garage"] = [round(float(v), 3) for v in (*start, *way, wide)]
        tar = (own or {}).get("tar")  # as the picture from the air has it
        out.append((shape, _luck(float(h.centroid.x), float(h.centroid.y), "tar") < TARRED.get(w.place.get("rc") or "", .12) if tar is None else tar, start, way, wide, run))
    said.update({key: {} for key in lost})  # where no drive can come there is no garage either
    return out


# how many drives are of tar, by state: where frost breaks concrete and tar is cheap they mostly are
TARRED = {**dict.fromkeys("US-ME US-NH US-VT US-MA US-CT US-RI US-NY US-NJ US-PA".split(), .85), **dict.fromkeys("US-MD US-DE US-VA US-WV US-OH US-MI US-IL US-WI US-MN CA-ON CA-QC CA-NS CA-NB".split(), .5)}


def _knots(cars: list) -> dict:
    n: dict[tuple, int] = defaultdict(int)
    for s in cars:
        for q in (s.geom.coords[0], s.geom.coords[-1]):
            n[round(q[0]), round(q[1])] += 1
    return n


def walks(w, plan) -> list[tuple]:
    """The sidewalks beyond such a strip, what leads from them to a crossing, and the drives: (outline, laid with)."""
    from .paving import CONCRETE, TAR
    if not any(s.props.get("lawn") for s in plan.roads):
        return []
    streets = [s for s in plan.kerbed if s.props.get("lawn")]
    if not streets:
        return []
    zone = shapely.union_all([*(s.geom.buffer(surface.width_of(s) / 2 + 11) for s in streets), *(b.buffer(9) for b in w.data.get("bulbs") or [])])
    other = [s.geom.buffer(surface.width_of(s) / 2 + 5, cap_style="flat") for s in plan.kerbed if not s.props.get("lawn")]
    foot = [s.geom for s in w.data["near"].get("segment", []) if s.props.get("class") == "footway" and s.props.get("subclass") in ("sidewalk", "crosswalk") and not surface.raised(s) and s.geom.intersects(zone)]
    if other:
        other = shapely.union_all(other)
        edge_ = zone.intersection(other)
        zone = zone.difference(other)
        # (one that comes to a street with its sidewalk at the kerb goes on up to that; one that runs along there is that)
        last = [q for g in foot for q in getattr(g.intersection(edge_), "geoms", [g.intersection(edge_)]) if q.geom_type == "LineString" and .1 < q.length < 5.6 and q.distance(zone) < .1]
        lines = [g.intersection(zone) for g in foot if g.intersects(zone)] + last
    else:
        lines = [g.intersection(zone) for g in foot]
    if not lines:
        paved = []
    else:
        paved = shapely.union_all([q.buffer(WALK / 2, cap_style="square", join_style="round") for q in lines if q.length > .4]).buffer(.4).buffer(-.4)
        paved = [q for q in getattr(paved, "geoms", [paved]) if q.geom_type == "Polygon" and q.area > 1]
        paved, w.data["walk_lines"] = _stretches(paved, lines)
    drives = w.data.get("drives") or []
    held = shapely.STRtree(paved) if paved else None
    out = [(q, CONCRETE) for q in paved]
    for shape, tar, start, d, wide, run in drives:
        way = shapely.union_all([paved[i] for i in held.query(shape.buffer(1), predicate="intersects")]) if paved else shapely.Polygon()
        if tar:  # from the sidewalk on it is the town's, and poured, whatever the rest is
            end, side = start + d * run, np.array([-d[1], d[0]])
            deep = max(way.intersection(shapely.LineString([start, end])).distance(shapely.Point(end)) + WALK, 1.8) if way.intersects(shapely.LineString([start, end])) else 1.8
            mouth = shape.intersection(shapely.Polygon([end + side * 6 + d, end - side * 6 + d, end - side * 6 - d * deep, end + side * 6 - d * deep]))
            parts = [(mouth, CONCRETE), (shape.difference(mouth.buffer(.01)), TAR)]
        else:
            parts = [(shape, CONCRETE)]
        for g, kind in parts:  # the sidewalk goes on across it
            g = g.difference(way.buffer(.012))
            out += [(p, kind) for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > .4]
    return out


def _stretches(paved: list, lines: list) -> tuple[list, list]:
    """Sidewalks cut where they turn, so that the slabs of each stretch lie along it; and the lines down the middle of them."""
    runs = shapely.line_merge(shapely.union_all([q for g in lines for q in getattr(g, "geoms", [g]) if q.geom_type == "LineString"]))
    straight = []
    for q in getattr(runs, "geoms", [runs]):
        c = shapely.get_coordinates(q.simplify(.1))[:, :2]
        d = np.diff(c, axis=0)
        turn = np.abs(np.angle(np.exp(1j * np.diff(np.arctan2(d[:, 1], d[:, 0]))))) > .2
        at = [0, *(np.flatnonzero(turn) + 1), len(d)]
        straight += [shapely.LineString(c[i:j + 1]) for i, j in zip(at[:-1], at[1:])]
    straight.sort(key=lambda q: -q.length)
    strips = [q.buffer(WALK / 2 + .02, cap_style="flat") for q in straight if q.length > .6]
    if not strips:
        return paved, []
    tree, held = shapely.STRtree(strips), shapely.STRtree(paved)
    out, rest = [], []
    for i, q in enumerate(strips):
        first = [strips[k] for k in tree.query(q, predicate="intersects") if k < i]  # (a longer one goes through)
        q = q.difference(shapely.union_all(first)) if first else q
        got = shapely.union_all([paved[k].intersection(q) if paved[k].area < 60 else surface.cut(paved[k], *q.bounds).intersection(q) for k in held.query(q, predicate="intersects")])
        out += [p for p in getattr(got, "geoms", [got]) if p.geom_type == "Polygon" and p.area > .05]
    every = shapely.union_all(strips)
    for g in paved:
        left = g.difference(every)
        rest += [p for p in getattr(left, "geoms", [left]) if p.geom_type == "Polygon" and p.area > 1e-3]
    tree = shapely.STRtree(out)
    for q in rest:  # the wedge at a bend goes with the one it touches longest
        near = [k for k in tree.query(q, predicate="dwithin", distance=1e-6) if q.area < 1.5 and shapely.union(out[k], q).geom_type == "Polygon"]
        if near:
            k = max(near, key=lambda k: out[k].boundary.intersection(q.boundary.buffer(1e-6)).length)
            out[k] = shapely.union(out[k], q)
        else:
            out.append(q)
    return out, straight


def _steps(w, k: np.ndarray) -> list:
    """Where one steps off the kerb to cross: the spot, the way out over the road, how broad it is let down."""
    m = np.flatnonzero((k[:, 7] == KERB) & (k[:, 10] > .05))
    lines = [s.geom for s in w.data["near"].get("segment", []) if s.props.get("subclass") == "crosswalk" and s.geom.geom_type == "LineString"]
    if not len(m) or not lines:
        return []
    tree, out = spatial.cKDTree(k[m, :2]), []
    for q in lines:
        n = max(2, int(q.length / .3) + 1)
        p = shapely.get_coordinates(shapely.line_interpolate_point(q, np.linspace(0, q.length, n)))[:, :2]
        d, i = tree.query(p, distance_upper_bound=1.2)
        for at in np.split(np.flatnonzero(np.isfinite(d)), np.flatnonzero(np.diff(np.flatnonzero(np.isfinite(d))) > 1) + 1):
            if len(at):
                j = m[i[at[np.argmin(d[at])]]]
                out.append((k[j, :2].astype(float), -k[j, 2:4].astype(float), 1.3))
    return out


def poured(w) -> float:
    cc, state = w.place.get("cc"), str(w.place.get("rc") or "").split("-")[-1]
    return POURED.get(state, .05) if cc == "US" else .02


def let_down(w, k: np.ndarray) -> None:
    """The kerb is let down before every drive, and where one crosses."""
    w.data["stepped"] = _steps(w, k)
    for end, way, wide in [*((q[2] + q[3] * q[5], q[3], q[4]) for q in w.data.get("drives") or []), *w.data["stepped"]]:
        side = np.array([-way[1], way[0]])
        m = np.flatnonzero((k[:, 7] == KERB) & (np.abs((k[:, :2] - end) @ way) < 2.5) & (np.abs((k[:, :2] - end) @ side) < wide / 2 + 2.4))
        if len(m):
            f = np.clip((np.abs((k[m, :2] - end) @ side) - wide / 2 - .55) / .9, 0, 1)
            k[m, 5] = np.minimum(k[m, 5], .025 + (k[m, 10] - .025) * f)


PAST = 2.5  # metres that a lawn goes on past the last stone of a kerb as if there were more of them


def raise_(w, k: np.ndarray, tar=None) -> None:
    """The ground behind such a kerb is as high as the kerb, and falls towards it a little: strip and sidewalk lie in one slope, and the gardens come down to it. `tar`: the streets, which stay as they
    are. Past the end of a kerb, at a corner, the middle of the side street lies behind it too, and a hump went across Kirkwood Avenue."""
    from .paving import LOW
    stand = np.flatnonzero((k[:, 7] == KERB) & (k[:, 10] > .05) & (k[:, 10] < LOW))
    if len(stand) < 4:
        return
    at, out = k[stand, :2].astype(float), k[stand, 2:4].astype(float)
    foot = w.height(*(at - out * .15).T)
    tree = spatial.cKDTree(at)
    d, i = tree.query(at, k=min(9, len(at)), distance_upper_bound=6)
    g = np.where(np.isfinite(d), np.exp(-(np.where(np.isfinite(d), d, 0) / 2.5) ** 2), 0)
    foot = (np.append(foot, 0)[i] * g).sum(1) / g.sum(1)
    broad, top = _broad(w, at, out), k[stand, 5].astype(float)
    aprons = [q[0] for q in w.data.get("drives") or []] + [shapely.LineString([p + d * .3, p - d * 5]).buffer(wide / 2 + .15, cap_style="flat") for p, d, wide in w.data.get("stepped") or []]

    def lifted(x, z, now, first: float, reach: float = 3.5):
        """Heights there as they should be, or as they are where no such strip is near. `first`: how far behind the kerb the step up is done."""
        d, i = tree.query(np.column_stack([x, z]), k=4, distance_upper_bound=16)
        ok = np.isfinite(d[:, 0])
        j = np.where(np.isfinite(d), i, 0)
        g = np.where(np.isfinite(d), 1 / np.maximum(d, .2) ** 3, 0)
        g /= np.maximum(g.sum(1), 1e-9)[:, None]
        off = ((np.column_stack([x, z])[:, None] - at[j]) * out[j]).sum(2)
        off = np.where((off * g).sum(1) > 0, np.minimum(np.where(ok, d[:, 0], 99), np.abs((off * g).sum(1)) + 2), -1)
        far, base = (broad[j] * g).sum(1), (foot[j] * g).sum(1)
        t = np.clip(1 - (off - far) / reach, 0, 1)
        t = np.where(off < first, 0, t * t * (3 - 2 * t)) * ok
        # Past the end of a kerb the street climbs on and that end's height says nothing: held for sixteen metres, a lawn stood 70 cm over the lane beside it and the lane was torn between the two.
        # (as far as a drive is broad, where the kerb lies down, it goes on)
        by = np.column_stack([x, z]) - at[j[:, 0]]
        past = np.sqrt(np.maximum((by**2).sum(1) - (by * out[j[:, 0]]).sum(1) ** 2, 0))
        t = t * np.clip(1 - (past - PAST) / 2, 0, 1)
        if tar is not None:
            on = np.flatnonzero(t > 0)
            r, c = (np.clip(np.floor((q[on] - o + half.half) / half.cell).astype(int), 0, half.n - 1) for q, o in ((z, half.cz), (x, half.cx)))
            t[on[tar[r, c]]] = 0
        lip = np.minimum((top[j] * g).sum(1) - .012, w._high)  # beside a drive, where the kerb comes down, the earth does too
        high = lip + (w._high - lip) * np.clip((off - .3) / 1.2, 0, 1)
        if aprons:  # the apron climbs from the gutter to the sidewalk, and the earth stays under the lip of the kerb
            on = np.flatnonzero((t > 0) & (off < far))
            hit = np.unique(shapely.STRtree(shapely.points(x[on], z[on])).query(shapely.union_all(aprons), predicate="intersects")) if len(on) else on
            up = high.copy()
            up[on[hit]] = w._high * np.clip((off[on[hit]] - .3) / np.maximum(far[on[hit]] - 1.1, .7), 0, 1)
            high = up
        return now + t * (base + high + ACROSS * np.maximum(off, 0) - now)

    ring = w.grids[0]
    if tar is not None:
        half = Grid(ring.half, 2 * ring.n, ring.cx, ring.cz)
        tar = ndimage.binary_erosion(surface.rasterize([(tar, 1)], half) > 0)
    w._high = float(np.median(k[stand, 10])) - .012
    x, z = ring.centres()
    near = tree.query(np.column_stack([x.ravel(), z.ravel()]), distance_upper_bound=16, workers=-1)[0].reshape(x.shape) < 15
    full = w.height(x[near], z[near])
    fine = w.data.get("close")
    if fine:
        fine.pop("lawn", None)
        a, b = fine["grid"].centres()
        before = w.height(a.ravel(), b.ravel())
    w.ground[0][near] += (lifted(x[near], z[near], full, .75) - full).astype(w.ground[0].dtype)
    if fine:
        after = lifted(a.ravel(), b.ravel(), before, .13)
        fine["lawn"] = (after - w.height(a.ravel(), b.ravel())).reshape(a.shape).astype(np.float32)
    del w._high


def draw_in(w, by: float = .2) -> None:
    """The tar ends under the gutter and not at the kerb, where the ground begins to climb and would lift its edge."""
    k, road = w.data["kerbs"], w.data.get("carriage")
    if road is None or not len(k) or not (k[:, 7] == KERB).any():
        return
    P = road[0]
    d, i = spatial.cKDTree(k[:, :2]).query(P[:, :2], distance_upper_bound=1.2)
    m = np.flatnonzero(np.isfinite(d))
    m = m[k[i[m], 7] == KERB]
    out = k[i[m], 2:4]
    off = ((P[m, :2] - k[i[m], :2]) * out).sum(1)
    P[m, :2] -= out * np.maximum(off + by, 0)[:, None].astype(P.dtype)
    T = road[1]
    a, b = P[T[:, 1], :2] - P[T[:, 0], :2], P[T[:, 2], :2] - P[T[:, 0], :2]
    w.data["carriage"] = (P, T[a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0] < 0], *road[2:])  # slivers at the kerb that this turned over


def _broad(w, at: np.ndarray, out: np.ndarray) -> np.ndarray:
    """How far from the kerb the sidewalk's far edge is, for points along it."""
    lines = [s.geom for s in w.data["near"].get("segment", []) if s.props.get("class") == "footway" and s.props.get("subclass") == "sidewalk"]
    d = np.full(len(at), 3.0)
    if lines:
        tree = shapely.STRtree(lines)
        i, e = tree.query_nearest(shapely.points(at + out * 1.5), max_distance=8, return_distance=True, all_matches=False)
        d[i[0]] = np.clip(e + 1.5 + WALK / 2 + .2, 2, 10)
    return ndimage.median_filter(d, 5, mode="nearest")


def kept_clear(w) -> list[tuple]:
    """Lines no trunk stands on, how far from each its bark may be, and that no bush hangs over them: the sidewalks beyond the grass, the drives, and the circles at dead ends. The strip between is where they stand."""
    if not any(s.props.get("lawn") is not None for s in w.data["near"].get("segment", [])):
        return []
    return [(s.geom, WALK / 2 + .3, True) for s in w.data["near"]["segment"] if s.props.get("class") == "footway" and s.props.get("subclass") == "sidewalk" and s.geom.length > 2] + \
        [(shapely.LineString([start, start + d * run]), wide / 2 + .3, True) for _, _, start, d, wide, run in w.data.get("drives") or []] + \
        [(b.centroid.buffer(.05).exterior, math.sqrt(b.area / math.pi) + .5, True) for b in w.data.get("bulbs") or []]


def _by(w, x, z, far) -> np.ndarray:
    """Is that near such a street? `far`: how near, for a street."""
    some = [s for s in w.data["near"].get("segment", []) if s.props.get("lawn") is not None and s.geom.length > 1]
    out = np.zeros(len(x), bool)
    if some and len(x):
        out[shapely.STRtree([s.geom.buffer(far(s), cap_style="flat") for s in some]).query(shapely.points(np.asarray(x, float), np.asarray(z, float)), predicate="within")[0]] = True
    return out


def mown(w, x, z) -> np.ndarray:
    """Front gardens, where no saplings and scrub come up under the trees."""
    return _by(w, x, z, lambda s: surface.width_of(s) / 2 + 24)


def strips(w) -> list:
    """The grass between kerb and sidewalk, road and all."""
    return [s.geom.buffer(surface.width_of(s) / 2 + max(min(s.props["lawn"]), 1) + .3, cap_style="flat") for s in w.data["near"].get("segment", []) if s.props.get("lawn") is not None and s.geom.length > 1]


def in_strips(w, T: np.ndarray) -> np.ndarray:
    """A town plants trees in its strips and no bushes: what the laser saw low there is a young one on its thin stem."""
    low = (T[:, 2] < 4.2) & (T[:, 5] == 0)
    low[low] = _by(w, T[low, 0], T[low, 1], lambda s: surface.width_of(s) / 2 + max(min(s.props["lawn"]), 1))
    T = np.array(T)
    T[low, 2], T[low, 3] = 4.3 + .25 * T[low, 2], np.minimum(T[low, 3], 1.1)
    return T


def told(w) -> dict | None:
    """The drives for the viewer: who is at home, nose to the garage as a rule (x, z, which way), and where each comes to the street, where nobody parks."""
    cars, mouths = [], []
    for _, _, start, way, wide, run in w.data.get("drives") or []:
        side = np.array([-way[1], way[0]])
        mouths.append([round(float(v), 2) for v in start + way * run])
        for e in ((-1, 1) if wide > 4.6 else (0,)):
            u = _luck(float(start[0] * 10), float(start[1] * 10), e)
            if u < HOME and run > 9:
                c, d = start + way * (3.2 + min(3.0, run - 8.6) * ((u * 77) % 1)) + side * e * 1.25, -way if (u * 191) % 1 < .8 else way
                cars.append([round(float(c[0]), 2), round(float(c[1]), 2), round(math.atan2(d[0], d[1]), 3)])
    return dict(cars=cars, mouths=mouths) if mouths else None


def lawns(w, k: np.ndarray, plan) -> list:
    """What is mown there: everything between the kerb and some way behind the sidewalk that nothing else covers."""
    m = k[:, 7] == KERB
    if not m.any():
        return []
    lines = shapely.union_all([shapely.LineString(k[f:f + n, :2].astype(float)) for f, n, *_ in w.data["kerb_runs"] if n > 1 and (k[f:f + n, 7] == KERB).mean() > .5])
    left = lines.buffer(9, cap_style="flat").difference(shapely.union_all([plan.asphalt, *(q.buffer(.3) for q in plan.houses)]))
    return [q for q in getattr(left, "geoms", [left]) if q.geom_type == "Polygon" and q.area > 1]
