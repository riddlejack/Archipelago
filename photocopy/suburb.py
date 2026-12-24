"""The subdivisions of North America since the war: which streets are one, which of a house's walls has the garage, and the drive to it.

A town laid out before the car has straight streets that cross at right angles, and sheds and coach houses along its alleys. A subdivision has
bent streets and dead ends, hardly a shed, and a garage under the house's own roof with its drive to the street. The map alone tells the one
from the other: tried on forty-one quarters whose age is known, from Savannah to Boise, it took at most seven houses in a hundred of any old town for
one, and found most of every subdivision but the straight-lined ones of the fifties, which keep the houses of their region.

`plan` runs before the ground is painted, since a drive is ground; `family` picks the kind of house, `fit` finds the walls once the
houses are cut to shape, and `front` builds a front with a garage, one door, and perhaps bricks up to the first floor."""

from __future__ import annotations

import hashlib
import math
from dataclasses import replace

import numpy as np
import shapely
from scipy.spatial import cKDTree

from . import facades as fa
from .sources.overture import Feature

LANDS = ("US", "CA")
QUIET = ("residential", "unclassified", "living_street", "tertiary")
HOMES = (None, "house", "detached", "residential", "bungalow", "semidetached_house")
AROUND = 300.0  # metres that say what kind of quarter a house stands in
BENDS, LOOSE, SHEDS, ENOUGH = 4.0, .4, 4.0, 1.05  # see `quarter`
BIG = 620.0  # square metres, over which it is no one family's house
LOT = 150.0  # square metres: where most houses are smaller, they were built before two cars were
# of a hundred houses: with a garage on the street, and of those with room for two cars; drives of concrete, the others of tar (viewer/src/draft/yards.ts)
HAVE = {"US": (.86, .75, .72), "CA": (.82, .7, .4)}
TWO, ONE = 6.2, 3.7  # metres of wall that a garage for two cars takes up, or for one
DRIVE = {True: 5.4, False: 3.0}
STANDS = .38  # how many places on a drive have a car on them by day

# what a house is faced with, after the Census (Characteristics of New Housing, the wall's main material by region): boards all round, or bricks; and of
# those with boards how many have bricks on the front of the ground floor. The dry West and Florida are faced with stucco and keep their region's houses.
SOUTH = set("VA NC SC GA AL MS TN KY AR LA MD DE WV DC".split())
NORTHEAST = set("ME NH VT MA RI CT NY NJ PA".split())
WEST = set("CA OR WA NV AZ UT NM HI ID MT WY CO AK".split())
OWN = {"ranch stucco", "florida block", "texas brick", "adobe", "log cabin", "arctic cabin"}  # already houses of that age


def habit(place: dict) -> tuple[float, float]:
    """(how many are of brick all round, how many of the others have it on the ground floor's front)."""
    cc, st = place.get("cc"), (place.get("rc") or "").split("-")[-1]
    if cc == "CA":
        return (.75, .6) if st == "ON" else (.03, .3)
    return (.42, .4) if st in SOUTH else (.02, .2) if st in NORTHEAST else (0.0, .16) if st in WEST else (.07, .5)


def luck(key: str, what: str) -> float:
    """A house's own draw, the same whoever asks."""
    return int(hashlib.sha1(f"{key}/{what}".encode()).hexdigest()[:8], 16) / 2**32


# ------------------------------------------------------------------------------------------------ what kind of quarter

def _pieces(streets) -> np.ndarray:
    """x, z, length, bearing and turn to the next of every dozen metres of street."""
    out = []
    for g in streets:
        for line in getattr(g, "geoms", [g]):
            if line.geom_type != "LineString" or line.length < 6:
                continue
            c = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, max(2, round(line.length / 12) + 1))))
            d = np.diff(c, axis=0)
            a = np.arctan2(d[:, 1], d[:, 0])
            t = np.abs((np.diff(a) + np.pi) % (2 * np.pi) - np.pi)
            out.append(np.column_stack([(c[1:] + c[:-1]) / 2, np.hypot(*d.T), a, np.r_[np.where(t < 1, t, 0), 0]]))
    return np.concatenate(out) if out else np.zeros((0, 5))


def quarter(at: np.ndarray, streets, homes: np.ndarray, areas: np.ndarray, sheds: np.ndarray, high: np.ndarray | None = None) -> np.ndarray:
    """For every point how surely it lies in a subdivision: from `ENOUGH` up it does. Bent streets speak for it (so many radians a kilometre), and
    streets that run every way; against it speak sheds behind the houses, and houses of every size and height (`high`, NaN where nobody
    knows): one builder makes them alike, three generations do not. No quarter of small houses is one, nor a few farms on a winding road."""
    S = _pieces(streets)
    if not len(S) or not len(homes):
        return np.zeros(len(at))
    st, ht, sd = cKDTree(S[:, :2]), cKDTree(homes), cKDTree(sheds) if len(sheds) else None
    out = np.zeros(len(at))
    for i, p in enumerate(at):
        s, h = S[st.query_ball_point(p, AROUND)], ht.query_ball_point(p, AROUND)
        long = s[:, 2].sum()
        middle = np.median(areas[h]) if h else 0
        if long < 250 or len(h) < (12 if middle > 200 else 25) or middle < LOT:
            continue
        one_way = abs((s[:, 2] * np.exp(4j * s[:, 3])).sum()) / long  # 1 where all streets are parallel or square to each other
        few = len(sd.query_ball_point(p, AROUND)) / len(h) if sd else 0
        out[i] = min(s[:, 4].sum() / long * 1000 / BENDS, 1.2) + min((1 - one_way) / LOOSE, 1.2) - SHEDS * max(few - .05, 0)
        out[i] -= 4 * max(np.subtract(*np.quantile(np.log(areas[h]), (.75, .25))) - .38, 0)
        known = high[h][np.isfinite(high[h])] if high is not None else ()
        out[i] -= max(np.subtract(*np.quantile(known, (.84, .16))) / 2 - 1.7, 0) if len(known) > 9 else 0
    return out


# ------------------------------------------------------------------------------------------------ garages and drives

def walls(ring: np.ndarray) -> list[tuple[np.ndarray, np.ndarray, float]]:
    """The straight walls of an outline: where each begins, which way it runs (seen from outside to the right), how long it is."""
    c = np.asarray(ring, float)[:, :2]
    c = c[:-1] if np.allclose(c[0], c[-1]) else c
    if np.sum(c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1]) > 0:
        c = c[::-1]  # as buildings.rings has them: the way out is (-dz, dx)
    out = []
    for a, b in zip(c, np.roll(c, -1, 0)):
        L = float(np.hypot(*(b - a)))
        if L < .05:
            continue
        d = (b - a) / L
        if out and abs(out[-1][1] @ np.array([-d[1], d[0]])) < .05 and out[-1][1] @ d > 0:
            a0 = out[-1][0]
            out[-1] = (a0, (b - a0) / np.hypot(*(b - a0)), float(np.hypot(*(b - a0))))
        else:
            out.append((a, d, L))
    return out


class _Air:
    """What lies before a wall, by the picture from the air: a drive is neither green nor in leaf."""

    def __init__(self, w):
        self.a, self.g = w.data.get("aerial"), w.grids[0]

    def strip(self, m, n, wide: float, far: float) -> tuple[float, float] | None:
        """(how much of it is no lawn, 0 to 1; how bright that is) in front of a garage's door."""
        if self.a is None or far < 3:
            return None
        s, t = np.meshgrid(np.arange(1.5, far, .5), np.linspace(-.35, .35, 5) * wide)
        x, z = m[0] + n[0] * s - n[1] * t, m[1] + n[1] * s + n[0] * t
        k = self.a.shape[0] / (2 * self.g.half)
        c, r = ((v - o + self.g.half) * k for v, o in ((x, self.g.cx), (z, self.g.cz)))
        if min(c.min(), r.min()) < 0 or max(c.max(), r.max()) >= self.a.shape[0]:
            return None
        v = np.asarray(self.a[r.astype(int), c.astype(int)], float)
        bare = (2 * v[..., 1] - v[..., 0] - v[..., 2]) / v.sum(-1) < .035
        return float(bare.mean()), float(np.median(v.mean(-1)[bare])) if bare.any() else 0.0


def garage(ring, key: str, streets: shapely.STRtree, lines: np.ndarray, have: tuple, drives=None, air: _Air | None = None) -> dict | None:
    """Which stretch of which wall has the garage: a wing that stands forward and is as wide as one, else one end of the front. A drive on the map or in
    the picture from the air settles which."""
    poly = shapely.Polygon(ring)
    if not 75 < poly.area < BIG:
        return None
    c = poly.centroid
    i = streets.query_nearest(c, max_distance=48, all_matches=False)
    if not len(i):
        return None
    to = lambda p: shapely.get_coordinates(shapely.shortest_line(shapely.Point(p), lines[i[0]]))[1]
    on = to((c.x, c.y))
    look = (on - (c.x, c.y)) / max(np.hypot(*(on - (c.x, c.y))), 1e-6)
    front = [(a, d, L, float(np.hypot(*(to(a + d * L / 2) - (a + d * L / 2))))) for a, d, L in walls(ring) if L > 3.3 and -d[1] * look[0] + d[0] * look[1] > .7]
    if not front or len(front) == 1 and front[0][2] < 7.4:
        return None  # a narrow house: whoever lives there leaves the car in the street, or behind it
    first, two = min(f[3] for f in front), luck(key, "cars") < have[1] * min(1, poly.area / 170)
    best = None
    for a, d, L, far in front:
        if far > first + 9:
            continue
        want = TWO if two else ONE
        wide = L if L - want < 2.4 else want
        if wide > 8.6:
            wide = want
        n = np.array([-d[1], d[0]])
        for end in ((0.0,) if wide >= L - .01 else (0.0, L - wide)):
            m = a + d * (end + wide / 2)
            score = (3 if 5.3 <= L < 8.6 else 1.6 if L > 9 else 0) - .25 * (far - first) + .5 * luck(key, f"{L:.1f}/{end > 0}")
            if drives is not None and drives.distance(shapely.Point(m + n * 4)) < 3.2:
                score += 6
            if air and (seen := air.strip(m, n, min(wide, 5.4), min(far - 4.5, 13))):
                score += 4 * (seen[0] - .4)
            if best is None or score > best[0]:
                best = (score, m, d, n, wide, seen if air else None)
    _, m, d, n, wide, seen = best
    if luck(key, "garage") > have[0] and not (air and seen and seen[0] > .7):
        return None
    return dict(at=[float(m[0]), float(m[1])], along=[float(d[0]), float(d[1])], wide=float(wide), two=bool(wide >= 5.6), seen=seen)


def _drive(g: dict, streets, lines, solid: shapely.STRtree, shapes) -> shapely.LineString | None:
    """Straight out of the garage to the middle of the street, if nothing stands in the way."""
    m, d = np.array(g["at"]), np.array(g["along"])
    n = np.array([-d[1], d[0]])
    ray = shapely.LineString([m + n * .4, m + n * 46])
    hits = [q for i in streets.query(ray, predicate="intersects") for q in shapely.get_coordinates(ray.intersection(lines[i]))]
    if not hits:
        return None
    end = min(hits, key=lambda q: np.hypot(*(q - m)))
    out = shapely.LineString([m + n * .05, end])
    return None if out.length < 8 or any(shapes[i].intersection(out.buffer(1.2, cap_style="flat")).area > 1.5 for i in solid.query(out)) else out


def _joined(line: shapely.LineString, points: list) -> shapely.LineString:
    """A street with a corner wherever a drive comes out, so that both know of each other."""
    c = np.asarray(line.coords)
    at = np.r_[0, np.cumsum(np.hypot(*np.diff(c[:, :2], axis=0).T))]
    new = [(line.project(shapely.Point(p)), p) for p in points]
    rows = [(s, tuple(q)) for s, q in zip(at, c)] + [(s, (*p, *([0.0] * (c.shape[1] - 2)))) for s, p in new if np.abs(at - s).min() > .3]
    return shapely.LineString([q for _, q in sorted(rows, key=lambda r: r[0])])


def plan(w, log=lambda s: None) -> None:
    """w.data["suburb"]: every house of a subdivision by its id, with where its garage is, if it has one; and their drives, among the roads."""
    w.data["suburb"] = {}
    cc = w.place.get("cc")
    if cc not in LANDS:
        return
    near = w.data["near"]
    roads = [s for s in near.get("segment", []) if s.props.get("subtype") == "road" and s.geom.geom_type == "LineString"]
    streets = [s for s in roads if s.props.get("class") in QUIET and s.geom.length > 3]
    # (only a house by itself: what a subdivision of row houses has for garages is another matter)
    found = [b for b in near.get("building", []) if b.geom.geom_type == "Polygon" and not b.props.get("is_underground")]
    homes = [b for b in found if b.props.get("class") in HOMES and b.props.get("subtype") in (None, "residential") and 60 < b.geom.area < BIG]
    if not streets or len(homes) < 25:
        return
    mid = shapely.get_coordinates(shapely.centroid([b.geom for b in homes]))
    sheds = shapely.get_coordinates(shapely.centroid([b.geom for b in found if 12 < b.geom.area < 60]))
    sure = quarter(mid, [s.geom for s in streets if s.props["class"] != "tertiary"], mid, np.array([b.geom.area for b in homes]), sheds,
                   np.array([b.props.get("height") or np.nan for b in homes], float))
    lines = np.array([s.geom for s in streets], dtype=object)
    tree, shapes = shapely.STRtree(lines), np.array([b.geom for b in found], dtype=object)
    solid = shapely.STRtree(shapes)
    mapped = [s.geom for s in roads if s.props.get("subclass") == "driveway"]
    mapped_all = shapely.union_all(mapped) if mapped else None
    air, laid, joins, tone = _Air(w), [], {}, []
    for b, s in zip(homes, sure):
        if s < ENOUGH:
            continue
        key, g = b.props["id"], None
        if shapely.distance(b.geom, shapes[solid.query(b.geom, predicate="dwithin", distance=1.0)]).size < 2:  # nobody's wall against it
            g = garage(np.asarray(b.geom.exterior.coords), key, tree, lines, HAVE[cc], mapped_all, air)
        if g and not (mapped_all is not None and mapped_all.distance(shapely.Point(g["at"])) < 5):
            way = _drive(g, tree, lines, solid, shapes)
            if way is None:
                g = None  # one that no car could come to is none
            else:
                laid.append((key, g, way))
        w.data["suburb"][key] = g or {}
    for key, g, way in laid:
        end = way.coords[-1]
        joins.setdefault(int(tree.query_nearest(shapely.Point(end), all_matches=False)[0]), []).append(end)
        if g["seen"] and g["seen"][0] > .6:
            tone.append(g["seen"][1])
    dark, pale = np.quantile(tone, (.1, .9)) if len(tone) > 9 else (0.0, 0.0)
    split = float(dark + pale) / 2
    for key, g, way in laid:
        poured = luck(key, "drive") < HAVE[cc][2]
        if g["seen"] and g["seen"][0] > .6 and pale - dark > .15 and abs(g["seen"][1] - split) > .04 and g["seen"][1] > dark + .03:  # the picture shows it plainly, pale or dark, and not in the shade
            poured = g["seen"][1] > split
        near["segment"].append(Feature(way, {"id": f"{key}/drive", "subtype": "road", "class": "service", "subclass": "driveway", "poured": "concrete" if poured else "tar", "road_surface": [{"value": "paved", "between": None}], "lots": True, "drive": DRIVE[g["two"]]}))
    for i, points in joins.items():
        streets[i].geom = _joined(streets[i].geom, points)
        streets[i].props["lots"] = True
    if n := len(w.data["suburb"]):
        log(f"houses in subdivisions: {n}, {len(laid)} new drives")
        w.note("houses of subdivisions", "inferred", "Overture Maps", f"{n:,}: told by bent streets, large outlines and few sheds; which wall has the garage follows the outline"
               + (" and the picture from the air" if air.a is not None else "") + ", and its doors, bricks and paint are invented")
        if laid:
            w.note("drives", "inferred", "NAIP aerial imagery" if air.a is not None else "", f"{len(laid):,} from a garage straight to the street, where the map has none")


def cars(w) -> np.ndarray:
    """What stands on the drives, as carparks.py has its bays: x, z, the way it looks, 1 for there it stands. Most drove in nose first."""
    out = []
    for s in w.data["near"].get("segment", []):
        if not s.props.get("drive"):
            continue
        a, b = (np.array(q[:2]) for q in (s.geom.coords[0], s.geom.coords[-1]))
        n, key = (b - a) / s.geom.length, s.props["id"]
        room = s.geom.length - 9.5  # clear of the road and of who walks along it
        if room < 5.4:
            continue
        for side in (-1.3, 1.3) if s.props["drive"] > 4 else (0.0,):
            if luck(key, f"car{side}") < STANDS:
                c = a + n * (3 + min(3, room - 5.4) * luck(key, f"back{side}")) + np.array([-n[1], n[0]]) * side
                f = n if luck(key, f"nose{side}") < .2 else -n
                out.append((*c, math.atan2(f[0], f[1]), 1))
    return np.array(out, np.float32).reshape(-1, 4)


# ------------------------------------------------------------------------------------------------ the houses

def family(w, key: str, f: fa.Family, height: float, seed: int) -> fa.Family:
    """The kind of house that stands in a subdivision there; `f` is what an old town of the region would have."""
    if f.name in OWN:
        return replace(f, garage=0.0)
    rng, (brick, _) = np.random.default_rng(seed + 21), habit(w.place)
    k = fa.FAMILIES["suburb brick" if luck(key, "brick") < brick else "suburb house"]
    one = lambda t: (t[int(rng.integers(len(t)))],)
    k = replace(k, trim=one(k.trim), sash=one(k.sash), accent=one(k.accent))
    if height < 4.6:  # of one floor: long and low, with broad windows
        return replace(k, bay=3.6, ww=1.55, wh=1.25, sill=.92, panes=(2, 1), pitch=.4, eaves=.55, shutters=.35, porch=.35, full=.45)
    return replace(k, panes=((1, 2), (3, 4), (2, 4))[int(rng.integers(3))], porch=.5, full=.22)


def fit(w, jobs: list, keys: list[str]) -> int:
    """Tell every house of a subdivision which stretches of its front are the garage and the door; returns how many got a front of bricks,
    each a thin building of its own before the other (`veneer`), appended to `jobs` and `keys`."""
    from .buildings import FRONT, rings
    said, more = w.data.get("suburb") or {}, []
    _, faced = habit(w.place)
    for j, key in zip(list(jobs), list(keys)):
        g = said.get(key)
        if g is None or not j.near or j.edges is None or not j.family.name.startswith("suburb") and j.family.name not in OWN or j.tags.get("told"):
            continue
        E = [(np.asarray(r[i]), np.asarray(r[(i + 1) % len(r)])) for r in rings(j.poly) for i in range(len(r))]
        if len(E) != len(j.edges):
            continue
        fronts: dict[int, list] = {}
        if g:
            m, d = np.array(g["at"]), np.array(g["along"])
            near = [(abs(float((m - a) @ (-e[1], e[0]))), k, float((m - a) @ e), L) for k, (a, b) in enumerate(E) if (L := float(np.hypot(*(b - a)))) > 3 and (e := (b - a) / L) @ d > .97]
            near = [q for q in near if q[0] < .8 and -.5 < q[2] < q[3] + .5]
            if near:
                _, k, u, L = min(near)
                a, b = max(0.0, u - g["wide"] / 2), min(L, u + g["wide"] / 2)
                a, b = (0.0, L) if L - (b - a) < 3.0 else (a, b)  # (a wing is the garage's from corner to corner)
                if b - a > 2.6:
                    j.edges[k][0] = FRONT
                    fronts[k] = [q for q in ((0.0, a, "wall"), (a, b, "garage"), (b, L, "wall")) if q[1] - q[0] > .01]
        for k, (a, b) in enumerate(E):
            if j.edges[k][0] == FRONT and k not in fronts:
                fronts[k] = [(0.0, float(np.hypot(*(b - a))), "wall")]
        # one front door: on a broad stretch, near the street, beside the garage rather than far from it
        way = np.array([-g["along"][1], g["along"][0]]) if g and g.get("along") else None
        best = None
        for k, parts in fronts.items():
            a, b = E[k]
            e = (b - a) / max(np.hypot(*(b - a)), 1e-6)
            for i, (u, v, what) in enumerate(parts):
                if what != "wall" or v - u < 1.7:
                    continue
                m = a + e * (u + v) / 2
                score = min(v - u, 5) - (.35 * max(0, float((np.array(g["at"]) - m) @ way)) + .12 * float(np.hypot(*(np.array(g["at"]) - m))) if way is not None else 0)
                if best is None or score > best[0]:
                    best = (score, k, i)
        door = None
        if best:  # beside the garage, or in the middle of a wall of its own
            _, k, i = best
            u, v, _ = fronts[k][i]
            by = [q[2] for q in fronts[k]]
            door = (k, u + 2.6 if i and by[i - 1] == "garage" and v - u > 5 else v - 2.6 if i + 1 < len(by) and by[i + 1] == "garage" and v - u > 5 else (u + v) / 2)
        bricks = j.family.name == "suburb house" and luck(key, "front") < faced and not j.tags.get("facade_material")
        j.tags = {**j.tags, "suburb": dict(fronts=fronts, door=door, bricks=bricks)}
        if bricks:
            f, own = j.family, fa.FAMILIES["suburb brick"]
            skin = replace(f, name=own.name, skin=own.skin, walls=own.walls, surround=own.surround, reveal=own.reveal)
            more.append((replace(j, family=skin, tags={**j.tags, "facade_color": None, "suburb": dict(fronts=fronts, door=door, bricks=bricks, only=f)}, shops=[]), f"{key}/bricks"))
    _paint([j for j in jobs if j.tags.get("suburb") and j.family.name == "suburb house"])
    for j, key in more:
        jobs.append(j)
        keys.append(key)
    return len(more)


def _paint(jobs: list) -> None:
    """No two houses that one sees at once in the same colour: whoever paints looks at the neighbours."""
    if not jobs:
        return
    at = np.array([(j.poly.centroid.x, j.poly.centroid.y) for j in jobs])
    done: dict[int, str] = {}
    for i, near in enumerate(cKDTree(at).query_ball_point(at, 42)):
        own = fa.FAMILIES[jobs[i].family.name].walls
        if len(jobs[i].family.walls) == 1 and jobs[i].family.walls[0] not in own:
            continue  # somebody has seen it
        taken = [done[k] for k in near if k in done]
        u = np.random.default_rng(jobs[i].seed + 23).random(len(own))
        done[i] = min(zip(own, u), key=lambda q: (taken.count(q[0]), q[1]))[0]
        jobs[i].family = replace(jobs[i].family, walls=(done[i],))


PROUD = .11  # metres that bricks stand before the boards


def front(j, M, p, d, L, pts, ts, ys, g, foot, k, along, style, rng, room) -> None:
    """A wall on the street, from the street: the garage's door, the front door, windows between; over them the upper floor in one."""
    from . import carpentry
    from .buildings import BLANK, FRONT, TIMBER, TRIM, WALL, Grid, _slope, wall_row
    f, said = j.family, j.tags["suburb"]
    at = lambda u, o=0.0: (p[0] + d[0] * u - d[1] * o, p[1] + d[1] * u + d[0] * o)
    # the laser may have found a wing of its own here, a little narrower or broader than was thought: whichever piece holds most of the garage has it
    door = said["door"][1] - along if said.get("door") and said["door"][0] == k and 0 <= said["door"][1] - along < L else None
    parts = [(0.0, L, "wall")]
    for a, b, what in said["fronts"][k]:
        if what == "garage" and min(b - along, L) - max(a - along, 0) > .5 * (b - a):
            wide = min(b - a, L)
            u = min(max(a - along, 0), L - wide)
            a, b = (0.0, L) if L - wide < 3 and (door is None or L < TWO + 1.6) else (u, u + wide)
            parts = [q for q in ((0.0, a, "wall"), (a, b, "garage"), (b, L, "wall")) if q[1] - q[0] > .02]
    at_door = next((i for i, (a, b, what) in enumerate(parts) if door is not None and what == "wall" and a <= door < b and b - a > 1.5), None)
    first, low = g.first, Grid(g.ground, g.first, g.storey, 0, g.first)
    out = PROUD if said["bricks"] else 0.0
    if "only" in said or not out:  # (the bricks are a building of their own, and that one draws nothing else: buildings.build_one)
        into = M.bricks if out else M
        for i, (a, b, what) in enumerate(parts):
            n = 1 if what == "garage" else max(1, round((b - a) / f.bay)) if b - a > 1.5 else 0
            row = wall_row(into, at(a, out), d, b - a, low, n, FRONT, fa.GARAGE if what == "garage" else 0, 0, 0, int((door - a) / (b - a) * n) if i == at_door else -1)
            into.upright(at(a, out), at(b, out), foot, first, first, WALL, row)
        if out:
            for a, b in ((at(L, out), at(L)), (at(0), at(0, out))):  # the ends of the bricks, and a course on edge along their top
                into.upright(a, b, foot, first, first, BLANK)
            into.box(at(L / 2, out / 2), d, (L / 2 + .02, out / 2 + .025), first - .07, first + .02, BLANK, under=True)
            return
    n = max(1, round(L / f.bay)) if L > 1.5 else 0
    row = wall_row(M, p, d, L, replace(g, ground=first), n, FRONT, 0, 1 if max(ys) - min(ys[0], ys[-1]) > 2.3 else 0)
    for i in range(len(ts) - 1):
        M.upright(pts[i], pts[i + 1], first, max(ys[i], first), max(ys[i + 1], first), WALL, row, u0=ts[i] * L)
    if at_door is not None and style["porch"]:
        a, b, _ = parts[at_door]
        n = max(1, round((b - a) / f.bay))
        carpentry.porch(M, at(a, out), d, b - a, g, f, int((door - a) / (b - a) * n), n, room, foot, rng, _slope, TIMBER, TRIM)
