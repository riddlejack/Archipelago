"""Small boats of a harbour town: at their moorings in water that land shelters, and drawn up on the hard above it.

A village on the sea is not itself without them, and no map draws one. So they lie where boats must: within a few lengths of the shore of a town, where most
ways out to open water are shut; and ashore on paving that is all but level, near the water and little above it, clear of houses, roads and walls.
What they are like goes by the coast: double-ended and painted in the Mediterranean, clinker and tarred farther north, long and narrow in Asia.
In a town built on canals they lie alongside, bow to stern, tied to the quay. Where the map has piers they are built, and boats lie on both sides of them;
in a northern fishing harbour most of those have a wheelhouse, and a few big ones lie along the quay.
"""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

from . import facades, surface
from . import kit as K
from .buildings import ACCENT, BLANK, TRIM
from .quays import LONG

MOST = 46
HULL, WALE, DECK_, COVER = 20, 21, 22, 23  # wear of a boat's own, over the kinds a building has
TUB, BOX_, NET, FLOAT = 24, 25, 26, 27
HOUSE_, WORK, DARK = 28, 29, 30
SOUTH = ("italy", "france", "iberia", "greece", "cyclades", "levant", "balkans", "latin", "caribbean", "tropics")
PAINT = {
    "south": (("#efede5", "#2f74b5", "#c9a26a"), ("#e9e7df", "#2f6ea3", "#c9a26a"), ("#eceae2", "#a8382e", "#b98a55"), ("#f0eee6", "#2c6a48", "#c09560"), ("#e6e4da", "#1f4f7d", "#b98a55"), ("#eeebe0", "#5f8fb0", "#c9a26a"),
              ("#2f74b5", "#f0eee6", "#c9a26a"), ("#e9e7df", "#2f6ea3", "#c9a26a"), ("#2a8f8a", "#efe9d8", "#b98a55"), ("#3f86c4", "#c23a2c", "#b98a55"), ("#eceae2", "#a8382e", "#b98a55"), ("#3d7d55", "#efe9d8", "#c09560"),
              ("#69b3cf", "#f0eee6", "#c9a26a"), ("#b83a2d", "#efe9d8", "#c09560"), ("#e8c65a", "#2f6ea3", "#b98a55"), ("#234f86", "#e8c65a", "#c9a26a"), ("#e9e7df", "#2c6a48", "#c09560")),
    "north": (("#20262c", "#c9c6bb", "#8a6a47"), ("#24405c", "#e6e3d8", "#8a6a47"), ("#e6e3d8", "#24405c", "#97764f"), ("#3c5a45", "#d9d5c8", "#8a6a47"), ("#7a2f28", "#e6e3d8", "#8a6a47"), ("#8d6b45", "#5b4029", "#8a6a47"), ("#dcdad3", "#8d9294", "#9a9a94")),
    "canal": (("#1f2a26", "#c9b58a", "#8f6a42"), ("#1d2c44", "#e9e4d6", "#9a7448"), ("#23262a", "#7d2b26", "#8a6a47"), ("#e4e0d4", "#24405c", "#97764f"), ("#6b4326", "#3a2517", "#a07a4c"), ("#2c4a3a", "#e0d9c4", "#8f6a42"), ("#8b9196", "#24282c", "#7d766a"),
              ("#33404a", "#c9c6bb", "#8f6a42"), ("#74302a", "#e6e0d0", "#8f6a42")),
}
SORTS = ("row", "decked", "motor")  # and "cutter", a fishing boat with a wheelhouse, where one is asked for
BERTHS = 44  # most boats along piers
SHARE = {"south": (.28, .38, .34), "north": (.45, .20, .35), "canal": (.55, .05, .40)}  # how many are of each sort
ALONG = 55  # most boats tied up along the canals of a town
COVERS = ("#2f5f94", "#3a6f8f", "#4d7a5f", "#c9ccc8", "#8fa6b3", "#35506b", "#b7a98c")


def _land_near(wet: np.ndarray, cell: float, reach: float) -> np.ndarray:
    """What share of the ways out from a cell meet land within reach: 1 in a dock, 0 out at sea."""
    near = np.zeros(wet.shape, np.float32)
    for k in range(16):
        a = k * math.pi / 8
        hit = np.zeros(wet.shape, bool)
        for r in np.arange(cell * 3, reach, max(cell * 4, 4)):
            hit |= ndimage.shift(~wet, (round(math.sin(a) * r / cell), round(math.cos(a) * r / cell)), order=0, cval=False)
        near += hit
    return near / 16


def _spread(x, z, room: float, most: int, had: list, rng) -> list[int]:
    """Some of these places, none within `room` of another."""
    out = []
    for i in rng.permutation(len(x)):
        if all((x[i] - a) ** 2 + (z[i] - b) ** 2 > room * room for a, b in had):
            had.append((x[i], z[i]))
            out.append(int(i))
            if len(out) >= most:
                break
    return out


def _rows(g, free: np.ndarray, reach: np.ndarray, best: float, gap: tuple[float, float], left: int, had: list, rng, seeds: np.ndarray | None = None) -> list[tuple]:
    """Places side by side in rows that keep one distance (`reach`, near `best` meters) from the waterline: where, which way is away from it, and the cell."""
    zz, xx = np.gradient(reach, g.cell)
    x, z = g.centres()
    i, j = np.nonzero(free if seeds is None else free & seeds)
    out = []
    for k in np.argsort(np.abs(reach[i, j] - best) + rng.uniform(0, 5, len(i))):
        if left <= 0:
            break
        a, b = int(i[k]), int(j[k])
        keep, row, need, home = float(reach[a, b]), [], int(rng.integers(4, 9)), (float(x[a, b]), float(z[a, b]))
        for way in (1, -1):
            px, pz = home
            while len(row) < need:
                r, c = (int(round(float(v))) for v in g.rc(px, pz))
                if not (0 <= r < free.shape[0] and 0 <= c < free.shape[1]) or not free[r, c] or abs(reach[r, c] - keep) > .9 or any(math.hypot(px - q[0], pz - q[1]) < gap[0] - .05 + (.45 if t else 0) for t, q in [(1, q) for q in had] + [(0, q) for q in row if not (way < 0 and (px, pz) == home)]):
                    break
                n = np.array([xx[r, c], zz[r, c]]) / max(math.hypot(xx[r, c], zz[r, c]), 1e-6)
                if not (row and way < 0 and (px, pz) == home):  # the one it grew from is in it already
                    row.append((px, pz, n, r, c))
                step = rng.uniform(*gap)
                px, pz = px - n[1] * step * way + n[0] * (keep - reach[r, c]), pz + n[0] * step * way + n[1] * (keep - reach[r, c])
        if len(row) < 3 and rng.random() < .8:
            continue
        had += [(px, pz) for px, pz, *_ in row[:left]]
        out += row[:left]
        left -= len(row)
    return out


def _by_the_way(g, firm: np.ndarray, ways: list, left: int, had: list, rng) -> list[tuple]:
    """Places in rows along a harbor's ways, aslant to them, that leave the way itself free: where, how each is turned, and the cell."""
    out = []
    for line in sorted(ways, key=lambda q: -q.length):
        for side, off in ((1, 3.35), (-1, 3.35), (1, 8.6), (-1, 8.6)):  # a second row where there is room for it
            s, lean, rest = 2.0, .62 + rng.normal(0, .05), int(rng.integers(5, 11))
            while s < line.length - 1.5 and left > 0:
                p, q = line.interpolate(s), line.interpolate(s + .6)
                s += rng.uniform(2.55, 2.9)
                d = np.array([q.x - p.x, q.y - p.y]) / max(math.hypot(q.x - p.x, q.y - p.y), 1e-6)
                n = np.array([-d[1], d[0]]) * side
                x, z = np.array([p.x, p.y]) + n * off
                t = d * math.cos(lean) - n * math.sin(lean)  # bows to the way
                cells = [tuple(int(round(float(v))) for v in g.rc(x + t[0] * k, z + t[1] * k)) for k in (0, -1.5, 1.3)]
                if not all(0 <= r < firm.shape[0] and 0 <= c < firm.shape[1] and firm[r, c] for r, c in cells) or any(math.hypot(x - u, z - v) < 2.3 for u, v in had):
                    continue
                if any(w is not line and w.distance(shapely.Point(x, z)) < 2.2 for w in ways):
                    continue
                rest -= 1
                if rest < 0:  # a gap to walk through
                    rest = int(rng.integers(5, 11))
                    continue
                had.append((float(x), float(z)))
                out.append((float(x), float(z), math.atan2(t[1], t[0]) + rng.normal(0, .05), *cells[0]))
                left -= 1
    return out


def _in_canals(where: str, lat: float, lon: float) -> bool:
    """Towns whose canals are streets: those of the Low Countries, Venice and its islands, Copenhagen."""
    return where == "low" or 45.2 < lat < 45.6 and 12.0 < lon < 12.7 or 55.6 < lat < 55.75 and 12.5 < lon < 12.7


def _alongside(w, wet: np.ndarray, level: np.ndarray, houses: list) -> list[dict]:
    """Along the mapped banks of a town's canals: a few boats end to end, then a gap, never under a bridge or in the narrows."""
    near, g = w.data["near"], w.grids[0]
    water = near.get("water", [])
    runs = shapely.union_all([f.geom for f in water if f.geom.geom_type in ("LineString", "MultiLineString") and f.props.get("subtype") == "canal"])
    banks = [f.geom for f in water if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.intersection(runs).length > 8]
    if not banks:
        return []
    over = shapely.union_all([f.geom.buffer(surface.width_of(f) / 2 + 2.5) for f in near.get("segment", []) if f.geom.geom_type == "LineString"])
    free = shapely.union_all(banks).difference(over)
    town = shapely.STRtree(houses)
    mean = lambda a, x, z: g.sample(a.astype(np.float32), x, z)
    rng = np.random.default_rng(int(abs(w.frame.lat * 1e4) + abs(w.frame.lon * 1e4)) + 5)
    out = []
    for q in getattr(shapely.union_all(banks), "geoms", [shapely.union_all(banks)]):
        for ring in (q.exterior, *q.interiors):
            s = 0.0
            while s < ring.length:
                if rng.random() < .28:  # room for somebody to come in, or a stretch where nobody may tie up
                    s += rng.uniform(4, 26)
                long = float(rng.choice([rng.uniform(4.4, 5.6), rng.uniform(5.4, 7.6)]))
                a, b = (np.array(ring.interpolate(v).coords[0]) for v in (s, min(s + long, ring.length)))
                s += long + rng.uniform(.5, 1.6)
                t = b - a
                if np.hypot(*t) < long * .97 or np.hypot(*(a + b)) / 2 > g.half - 14:  # round a corner, or out of sight
                    continue
                t /= np.hypot(*t)
                n = np.array([-t[1], t[0]])
                m = (a + b) / 2
                n = n if shapely.contains_xy(q, *(m + n)) else -n
                m = m + n * (long * .19 + .55)
                hull = shapely.LineString([m - t * long / 2, m + t * long / 2]).buffer(long * .19, cap_style="flat")
                if not free.contains(hull) or not shapely.contains_xy(q, *(m + n * long * .9)) or (mean(wet, *np.array([m - t * long * .4, m, m + t * long * .4]).T) < .9).any():
                    continue
                if not len(town.query(shapely.Point(*m), predicate="dwithin", distance=34)):
                    continue
                if rng.random() < .5:
                    t = -t
                out.append(dict(at=(float(m[0]), float(mean(level, *m[:, None])[0]), float(m[1])), way=(float(t[0]), float(t[1])), long=long, ashore=False, look=int(rng.integers(1 << 30)), kind="canal", bank=(float(-n[0]), float(-n[1]))))
    return sorted(out, key=lambda b: math.hypot(b["at"][0], b["at"][2]))[:ALONG]


def moor(w) -> None:
    """Where they lie. w.data gets `boats`."""
    w.data["boats"], w.data["gear"] = [], []
    planks(w)
    near, g = w.data["near"], w.grids[0]
    if w.when.year < 1700:
        return
    if (w.data.get("water_level") or [None])[0] is not None and _in_canals(facades.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation), w.frame.lat, w.frame.lon):
        w.data["boats"] = tied = _alongside(w, np.asarray(w.data["water_wet"][0]), np.asarray(w.data["water_level"][0]), [f.geom for f in near.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 20])
        if tied:
            w.note("small boats", "invented", "", f"{len(tied)} tied up along the canals")
            return
    wet, sea = (w.data.get("wet") or {}).get(0), (w.data.get("water_sea") or [None])[0]
    if wet is None or sea is None:
        return
    wet, level = np.asarray(wet) & np.asarray(sea), np.full(np.shape(wet), -float(w.origin_elevation))
    houses = [f.geom for f in near.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 20]
    if not wet.any() or wet.all() or len(houses) < 12:
        return
    x, z = g.centres()
    roofs = surface.rasterize([(q, 1) for q in houses], g) > 0
    town = ndimage.uniform_filter(roofs.astype(np.float32), int(90 / g.cell) | 1) / np.maximum(1 - ndimage.uniform_filter(wet.astype(np.float32), int(90 / g.cell) | 1), .2) > .10
    off = ndimage.distance_transform_edt(wet, return_indices=True)
    far, (ri, ci) = off[0] * g.cell, off[1]
    shut = _land_near(wet, g.cell, 130)
    where = facades.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation)
    rng = np.random.default_rng(int(abs(w.frame.lat * 1e4) + abs(w.frame.lon * 1e4)))
    kind = "south" if where in SOUTH else "north"
    ground, had, boats = w.ground[0], [], []
    gz, gx = np.gradient(ndimage.gaussian_filter(ground, 1.5 / g.cell), g.cell)
    ring = np.hypot(x, z) < g.half - 12

    calm = wet & ring & town & (shut > .62) & (far > 3.2) & (far < 26) & (ground < level - .5)
    # most lie side by side along the shore, moored head and stern, as harbors have no room for a boat to swing
    span = ndimage.gaussian_filter(far, 1.2 / g.cell)
    most = min(MOST * 2 // 3, 3 + len(houses) // 14)
    for px, pz, n, r, c in _rows(g, calm, span, 6.0, (2.7, 3.3), most * 4 // 5, had, rng):
        turn = math.atan2(-n[1], -n[0]) + rng.normal(0, .06)
        boats.append(dict(at=(px, float(level[r, c]), pz), way=(math.cos(turn), math.sin(turn)), long=float(rng.uniform(4.2, 6.4)), ashore=False, look=int(rng.integers(1 << 30)), kind=kind))
    # a few ride to a buoy of their own, all swung about alike
    i, j = np.nonzero(calm & (far > 9))
    for k in _spread(x[i, j], z[i, j], 8.0, max(2, most - len(boats)), had, rng):
        a, b = i[k], j[k]
        turn = 2.2 + rng.normal(0, .2)
        boats.append(dict(at=(float(x[a, b]), float(level[a, b]), float(z[a, b])), way=(math.cos(turn), math.sin(turn)), long=float(rng.uniform(4.2, 6.4)), ashore=False, look=int(rng.integers(1 << 30)), kind=kind))

    berthed = _berths(w, wet, kind, had, rng) + _quayside(w, wet & town & (shut > .5), ground, float(level.flat[0]), far, (ri, ci), kind, had, rng)

    flat = np.hypot(gx, gz) < .27  # (a slip is steeper than a street)
    wide = ndimage.minimum_filter(flat & ~roofs & ~wet, int(2.1 / g.cell) | 1)
    dry, back = ndimage.distance_transform_edt(~wet, return_indices=True)
    over = ground - level[back[0], back[1]]
    roads = [f.geom.buffer(surface.width_of(f) / 2 + 1.2) for f in near.get("segment", []) if f.props.get("subtype") == "road" and f.geom.geom_type == "LineString" and f.props.get("class") in ("motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified")]
    clear = ~(surface.rasterize([(q, 1) for q in roads], g) > 0) if roads else np.ones_like(wet)
    quay = [f.geom for f in near.get("land_use", []) if f.props.get("class") in ("pedestrian", "plaza") and f.geom.area > 0]
    quay += [f.geom.buffer(4) for f in near.get("segment", []) if f.props.get("subtype") == "road" and f.geom.geom_type == "LineString" and f.props.get("class") in ("pedestrian", "footway", "living_street", "service", "track", "path")]
    quay += [f.geom for f in near.get("infrastructure", []) if f.props.get("class") in ("breakwater", "pier", "quay", "slipway", "dock") and f.geom.area > 0]
    paved = surface.rasterize([(q, 1) for q in quay], g) > 0 if quay else np.zeros_like(wet)
    paved |= dry * g.cell < 16
    hard = wide & ring & town & paved & clear & (dry * g.cell < 38) & (ndimage.distance_transform_edt(~roofs) * g.cell < 26) & (over > .3) & (over < 9) & (shut[back[0], back[1]] > .55)
    # drawn up side by side, all their bows to the water and all aslant by as much, as boats are hauled up (straight ahead of the eye a boat with its bow toward it
    # seemed to stand on its stern), in rows that keep one distance from it, as far from walls as the place lets them
    reach = ndimage.gaussian_filter(dry * g.cell, 1.2 / g.cell)
    room = ndimage.distance_transform_edt(hard) * g.cell
    for px, pz, n, r, c in _rows(g, hard, reach, 5.0, (2.35, 2.75), MOST // 2, had, rng, (room > .8) & (reach > 2.2)):
        turn = math.atan2(-n[1], -n[0]) + .52 + rng.normal(0, .06)
        boats.append(dict(at=(px, float(ground[r, c]), pz), way=(math.cos(turn), math.sin(turn)), long=float(rng.uniform(3.7, 5.6)), ashore=True, look=int(rng.integers(1 << 30)), kind=kind,
                          pitch=float(np.clip(gx[r, c] * math.cos(turn) + gz[r, c] * math.sin(turn), -.08, .08))))
    if len(boats) > 5:  # and along the ways of the harbor's yard, that may lie outside its town: Manarola's is round the foot of the cliff
        firm = ndimage.minimum_filter((np.hypot(gx, gz) < .33) & ~roofs & ~wet & clear, 3) & ring & (over > .3) & (over < 9) & (dry * g.cell < 30) & (shut[back[0], back[1]] > .5) & (ndimage.maximum_filter(town, int(130 / g.cell) | 1))
        for px, pz, turn, r, c in _by_the_way(g, firm, [f.geom for f in near.get("segment", []) if f.props.get("subtype") == "road" and f.geom.geom_type == "LineString" and f.props.get("class") in ("service", "pedestrian", "footway", "unclassified", "living_street")], MOST * 2 // 3, had, rng):
            boats.append(dict(at=(px, float(ground[r, c]), pz), way=(math.cos(turn), math.sin(turn)), long=float(rng.uniform(3.7, 5.0)), ashore=True, look=int(rng.integers(1 << 30)), kind=kind,
                              pitch=float(np.clip(gx[r, c] * math.cos(turn) + gz[r, c] * math.sin(turn), -.12, .12))))
    if sum(b["ashore"] for b in boats) > 7:  # where there is a hard to draw them up on, fewer are left in the water
        few = [b for b in boats if not b["ashore"]][:max(12, 26 - sum(b["ashore"] for b in boats))]
        boats = few + [b for b in boats if b["ashore"]]
    boats += berthed + _jetties(w, houses, kind, had, where)
    if w.when.year >= 1960:
        ends = np.zeros_like(wet)  # by the way out onto a pier most of it is needed
        for q in w.data["piers"]:
            ends |= np.hypot(x - q["line"][0][0], z - q["line"][0][1]) < 15
        _gear(w, hard & (reach < 26), np.where(roofs, 0, 1), reach, had, kind, rng, ends & wide & clear & (over > .3))
    w.data["boats"] = boats
    if boats:
        ashore = sum(b["ashore"] for b in boats)
        w.note("small boats", "invented", "", f"{len(boats) - ashore} moored where land shelters the water, {ashore} drawn up on the hard beside it")


def _city(w) -> bool:
    """So much under roofs that its piers are for ferries and yachts, and its quays for walking."""
    return sum(f.geom.area for f in w.data["near"].get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")) > 3e5


def _afloat(kind: str, rng, room: float = 99.0) -> dict:
    """What lies at a pier or a quay on that coast: which sort, and how long."""
    if kind == "city":
        return dict(sort="motor", long=float(min(rng.uniform(6.0, 9.5), room)))
    if kind == "north" and rng.random() < .62 and room > 7:
        return dict(sort="cutter", long=float(min(rng.choice([rng.uniform(7.2, 9.4), rng.uniform(9, 11.5)]), room)))
    if rng.random() < .55:
        return dict(sort="motor", long=float(min(rng.uniform(5.0, 7.4), room)))
    return dict(sort="decked", long=float(min(rng.uniform(5.2, 8.0), room)))


def planks(w) -> None:
    """Piers the map draws as lines over any water, or as outlines so narrow that quays.py made lines of them: w.data gets `piers` (a line, how high it lies, whether it floats)."""
    g, near = w.grids[0], w.data["near"]
    w.data["piers"], wet, levels = [], w.data.get("wet") or {}, w.data.get("water_level") or [None]
    if wet.get(0) is None or not wet[0].any() or w.when.year < 1700:
        return
    lines = [f for f in near.get("infrastructure", []) if f.props.get("class") == "pier" and f.geom.geom_type == "LineString" and (LONG[0] < f.geom.length < LONG[1] or f.props.get("half"))]
    if not lines:
        return
    down = [f for f in lines if f.props.get("gangway")]
    lines = [f for f in lines if not f.props.get("gangway")]
    here = np.asarray(wet[0])
    far, nearest = ndimage.distance_transform_edt(here, return_indices=True)
    far = far * g.cell
    lies = ndimage.distance_transform_edt(~here, return_distances=False, return_indices=True)
    level_, xs, zs = np.asarray(levels[0])[tuple(lies)] if levels[0] is not None else np.full(here.shape, -float(w.origin_elevation)), *g.centres()
    for f in sorted(lines, key=lambda f: -f.geom.length):
        tags, half = dict(f.props.get("source_tags") or []), f.props.get("half")
        s = np.r_[np.arange(0, f.geom.length, 1.0), f.geom.length]
        P = np.array([f.geom.interpolate(v).coords[0][:2] for v in s])
        inside = np.hypot(*P.T) < g.half - 3
        over = g.sample(here.astype(np.float32), *P.T) > .5
        if not inside.all() and len(wet) > 1 and wet.get(1) is not None:  # a long one runs out past the near ground
            over = np.where(inside, over, w.grids[1].sample(np.asarray(wet[1]).astype(np.float32), *P.T) > .5)
        if (over & inside).sum() < (4 if half else 7) or np.hypot(*P.T).min() > g.half - 10:
            continue
        if g.sample(far, *P[:1].T)[0] > g.sample(far, *P[-1:].T)[0]:  # drawn from the sea: told again from the shore
            P, over = P[::-1], over[::-1]
        if over[0] and float(g.sample(far, *P[:1].T)[0]) < 14 and not (half and len(w.data["piers"]) and min(shapely.LineString(q["line"]).distance(shapely.Point(P[0])) for q in w.data["piers"]) < 3):  # its line stops short of the shore: a gangway goes the rest
            r, c = (int(np.clip(round(float(v)), 0, here.shape[0] - 1)) for v in g.rc(*P[0]))
            land = np.array([xs[nearest[0][r, c], nearest[1][r, c]], zs[nearest[0][r, c], nearest[1][r, c]]])
            P, over = np.vstack([P[0] + (land - P[0]) * 1.08, P]), np.r_[False, over]
        way = shapely.LineString(P).simplify(.25)
        level = float(np.median(g.sample(level_, *P[over].T)))
        shore = float(np.nan_to_num(g.sample(w.ground[0], *P[:1].T)[0], nan=level))
        floats = tags.get("floating") == "yes" or tags.get("mooring") == "yes" and way.length > 30
        most = 6.5 if (half or 0) > 1.4 or way.length > 80 else 2.2  # a jetty is stepped down to; a pier that people stroll on goes out level with the street
        w.data["piers"].append(dict(line=np.asarray(way.coords), high=level + (.55 if floats else float(np.clip(shore - level, .9, most))), shore=max(shore, level + .5) if not over[0] else level + .5, level=level, floats=floats,
                                    berths=tags.get("mooring") != "no", begins=float(np.argmax(over)), **(dict(half=max(half, .6)) if half else {})))
    # an arm of a pier lies as high as the pier it leaves
    long = w.data["piers"]
    for i, q in enumerate(long):
        by = next((o for o in long[:i] if not _ashore(q, g, here) and shapely.LineString(o["line"]).distance(shapely.Point(q["line"][0])) < o.get("half", 1.2) + q.get("half", 1.2) + 1), None)
        if by is not None and by["floats"] == q["floats"]:
            q["high"], q["shore"], q["arm"] = by["high"], by["high"] - .04, True
    if long:
        w.note("piers", "mapped", "OpenStreetMap", f"{len(long)} built where the map draws them; how they are made is inferred")


    for f in down:  # from the quay to the landing stage, which it ends on
        c = shapely.get_coordinates(f.geom)
        to = min(w.data["piers"], key=lambda q: shapely.LineString(q["line"]).distance(shapely.Point(c[-1])), default=None)
        if to is not None:
            top = float(w.height(c[:1, 0], c[:1, 1])[0])
            w.data["piers"].append(dict(line=c, high=to["high"] + .08, shore=max(top, to["high"] + .08) if top > to["level"] else to["high"] + .08, level=to["level"], floats=False, berths=False, begins=0.0, half=f.props["half"], gangway=True))


def _ashore(q: dict, g, wet: np.ndarray) -> bool:
    """Whether this pier begins on land."""
    return float(g.sample(wet.astype(np.float32), *np.asarray(q["line"][:1]).T)[0]) < .5


def _berths(w, wet: np.ndarray, kind: str, had: list, rng) -> list[dict]:
    """The boats along those that stand in the sea."""
    g, out, city = w.grids[0], [], _city(w)
    piers = w.data.get("piers") or []
    hold = shapely.union_all([shapely.LineString(q["line"]).buffer(q.get("half", 1.2) + .2) for q in piers]) if piers else None
    clear = lambda q: (g.sample(wet.astype(np.float32), *np.asarray(q).T) > .9).all() and np.hypot(*np.asarray(q).T).max() < g.half - 12
    for q in piers:
        way, floats, level, half = shapely.LineString(q["line"]), q["floats"], q["level"], q.get("half", 1.2)
        if way.length < 12 or not q["berths"] or city and not floats or half > 2 or g.sample(wet.astype(np.float32), *np.asarray(way.interpolate(.6, normalized=True).coords).T)[0] < .5:
            continue
        for side in (1, -1):
            v = q["begins"] + rng.uniform(4, 7)
            while v < way.length - 1.5 and len(out) < BERTHS:
                b = _afloat("city" if city else kind, rng)
                wide = b["long"] * .36 + .7
                v += wide / 2
                p, e = (np.array(way.interpolate(min(max(u, 0), way.length)).coords[0]) for u in (v - .5, v + .5))
                v += wide / 2 + (rng.uniform(2, 9) if rng.random() < .16 else rng.uniform(0, .5))
                t = (e - p) / max(np.hypot(*(e - p)), 1e-6)
                n = np.array([-t[1], t[0]]) * side
                m = (p + e) / 2 + n * (half + .35 + b["long"] / 2)
                hull = np.array([m + n * b["long"] * i + t * wide * .45 * j for i in (-.45, 0, .5) for j in (-1, 1)])
                box = shapely.MultiPoint(hull).convex_hull
                if not clear(hull) or box.intersects(hold) or any(box.distance(shapely.Point(h)) < 1.6 for h in had) or any(box.intersects(o["hull"]) for o in out):
                    continue
                turn = math.atan2(n[1], n[0]) + (math.pi if rng.random() < .62 else 0) + rng.normal(0, .025)
                out.append(dict(at=(float(m[0]), level, float(m[1])), way=(math.cos(turn), math.sin(turn)), ashore=False, look=int(rng.integers(1 << 30)), kind=kind, berth=(float(-n[0]), float(-n[1])), hull=box, **b))
    for b in out:
        b.pop("hull")
        had.append((b["at"][0], b["at"][2]))
    return out


def _jetties(w, houses: list, kind: str, had: list, where: str) -> list[dict]:
    """Along a northern shore whoever lives by the water has a few planks on piles out into it, and a boat there. No map draws them. Out to the second ring,
    for a village is seen from across its bay. Adds to w.data's `piers`, and returns the boats."""
    if where not in PLANKS or _city(w):
        return []
    rng, out = np.random.default_rng(int(abs(w.frame.lat * 1e4) + abs(w.frame.lon * 1e4)) + 5), []
    roofs, taken = shapely.STRtree(houses), [np.asarray(q["line"], float) for q in w.data["piers"]]
    level = -float(w.origin_elevation)
    left = [q for q in houses if q.area > 34]
    for r, g in enumerate(w.grids[:2]):
        wet, sea = (w.data.get("wet") or {}).get(r), w.data["water_sea"][r] if r < len(w.data["water_sea"]) else None
        if wet is None or sea is None:
            continue
        wet, (x, z) = np.asarray(wet) & np.asarray(sea), g.centres()
        if not wet.any() or wet.all():
            continue
        dry, (ri, ci) = ndimage.distance_transform_edt(~wet, return_indices=True)
        still, far = _land_near(wet, g.cell, 160), ndimage.distance_transform_edt(wet) * g.cell
        here = [q for q in left if np.hypot(*q.centroid.coords[0]) < g.half - 40]
        left = [q for q in left if np.hypot(*q.centroid.coords[0]) >= g.half - 40]
        for k in rng.permutation(len(here)):
            c = np.array(here[k].centroid.coords[0])
            i, j = (int(np.clip(round(float(v)), 0, wet.shape[0] - 1)) for v in g.rc(*c))
            a, b = ri[i, j], ci[i, j]
            brink = np.array([x[a, b], z[a, b]])
            away = float(np.hypot(*(brink - c)))
            if away > 30 or len(out) >= JETTIES or rng.random() > .8:
                continue
            # straight out from the shore: the way in which the water widens fastest
            m, long = np.array([float(g.sample(far, *(brink + 7 * np.array([math.cos(t), math.sin(t)])))) for t in np.arange(0, 2 * np.pi, np.pi / 12)]), float(rng.uniform(8, 15))
            t = float(np.argmax(np.nan_to_num(m))) * np.pi / 12
            n = np.array([math.cos(t), math.sin(t)])
            line = shapely.LineString([brink - n * 2.6, brink + n * long])
            P = brink + n * np.linspace(1.5, long + 2, 9)[:, None]
            shore = float(np.nan_to_num(g.sample(w.ground[r], *(brink - n * 2.6)), nan=level))
            if (g.sample(wet.astype(np.float32), *P.T) < .6).any() or shore > level + 3.2 or float(g.sample(still, *(brink + n * 5))) < .3 or len(roofs.query(line.buffer(2.6), predicate="intersects")):
                continue
            if any(line.distance(shapely.LineString(q)) < 17 for q in taken) or any(line.distance(shapely.Point(h)) < 3.4 for h in had):
                continue
            taken.append(np.asarray(line.coords))
            w.data["piers"].append(dict(line=taken[-1], high=level + float(np.clip(shore - level, .8, 1.5)), shore=max(shore, level + .5), level=level, floats=False, half=.8))
            side = 1 if rng.random() < .5 else -1
            s = np.array([-n[1], n[0]]) * side
            for u, one in ((1, rng.random() < .86), (-1, rng.random() < .22)):
                b = dict(sort=("row", "decked", "decked", "motor")[int(rng.integers(4))], long=float(rng.uniform(4.4, 6.6)))
                at = brink + n * (long - b["long"] * .5 - rng.uniform(.2, 1.2)) + s * u * (.8 + b["long"] * .19 + .35)
                if one and (g.sample(wet.astype(np.float32), *(at + n * np.array([[-.5], [0], [.5]]) * b["long"]).T) > .6).all():
                    way = n * (1 if rng.random() < .4 else -1)
                    out.append(dict(at=(float(at[0]), level, float(at[1])), way=(float(way[0]), float(way[1])), ashore=False, look=int(rng.integers(1 << 30)), kind=kind, bank=(float(-s[0] * u), float(-s[1] * u)), **b))
                    had.append((out[-1]["at"][0], out[-1]["at"][2]))
    if out:
        w.note("jetties of the houses by the water", "invented", "", f"{len(out)} boats at them; such a shore has them, no map draws them")
    return out


def _quayside(w, free: np.ndarray, ground: np.ndarray, level: float, far: np.ndarray, nearest, kind: str, had: list, rng) -> list[dict]:
    """The biggest of a northern fishing fleet lie along the quay where it is straight, high and has water under it."""
    g, out = w.grids[0], []
    if kind != "north" or not w.data["piers"] or _city(w):
        return out
    x, z = g.centres()
    hard = ndimage.maximum_filter(ground, int(5 / g.cell) | 1) - level
    i, j = np.nonzero(free & (far > 2.0) & (far < 3.4) & (hard > 1.1) & (hard < 4.5) & (ground < level - .3))
    for k in rng.permutation(len(i)):
        if len(out) >= 5:
            break
        a, b = i[k], j[k]
        q = np.array([x[a, b], z[a, b]])
        r = np.array([x[nearest[0][a, b], nearest[1][a, b]], z[nearest[0][a, b], nearest[1][a, b]]]) - q
        n = r / max(np.hypot(*r), 1e-6)
        t, long = np.array([-n[1], n[0]]), float(rng.uniform(11, 16.5))
        m = q - n * (long * .17 + .9 - far[a, b])
        P = np.array([m + t * long * u - n * long * .17 * v for u in (-.5, -.25, 0, .25, .5) for v in (-.8, 0, 1)])
        E = g.sample(far, *(m + t * long * np.array([[-.45], [0], [.45]])).T)
        if np.ptp(E) > 1.1 or not (g.sample(free.astype(np.float32), *P.T) > .8).all() or (g.sample(ground, *P.T) > level - .2).any() or any(abs((np.array(h) - m) @ t) < long / 2 + 2 and abs((np.array(h) - m) @ n) < long * .17 + 6 for h in had):
            continue
        t = -t if rng.random() < .5 else t
        had += [tuple(m + t * long * u) for u in (-.4, 0, .4)]
        out.append(dict(at=(float(m[0]), level, float(m[1])), way=(float(t[0]), float(t[1])), long=long, sort="cutter", ashore=False, look=int(rng.integers(1 << 30)), kind=kind, bank=(float(n[0]), float(n[1]))))
    return out


def pier(b: dict) -> K.Kit:
    """A walk of planks out over the water: on floats held by steel posts, with a gangway down to it from the shore; or on piles, at the height of the quay."""
    M = K.Kit({BLANK: (K.WOOD, "#8d8272", 0), DECK_: (K.WOOD, "#9a8f7c", 0), TRIM: (K.WOOD, "#6f6353", 0), FLOAT: (K.CONCRETE, "#8f8f89", 0), ACCENT: (K.PLATE, "#7f868a", 0), WALE: (K.PLATE, "#c9a227", 0)})
    Q, lvl, half = np.asarray(b["line"], float), b["level"], b.get("half", 1.2)
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    down = run[-1] if b.get("gangway") else .01 if b.get("arm") else min(8.0, run[-1] * .3) if b["floats"] else 1.0
    high = lambda s: float(np.interp(s, (0, down), (max(b["shore"], b["high"]) + .04, b["high"])))
    stops = np.unique(np.r_[run, down, np.arange(0, run[-1], 6.0), run[-1]])
    at = lambda s: np.array([np.interp(s, run, Q[:, 0]), np.interp(s, run, Q[:, 1])])
    for s0, s1 in zip(stops[:-1], stops[1:]):
        if s1 - s0 < .05:
            continue
        p, q = at(s0), at(s1)
        t = (q - p) / max(np.hypot(*(q - p)), 1e-6)
        n, a, c, e = np.array([-t[1], t[0]]), high(s0), high(s1), .12  # each runs on a little under the next, so that a bend has no gap
        r = [(p - n * half - t * e, a), (p + n * half - t * e, a), (q + n * half + t * e, c), (q - n * half + t * e, c)]
        top = [(v[0], h, v[1]) for v, h in r]
        m = np.cross(np.subtract(top[1], top[0]), np.subtract(top[3], top[0]))
        M.face(top if m[1] > 0 else top[::-1], (0.0, 1.0, 0.0), DECK_)
        afloat = b["floats"] and s0 >= down - .1
        deep = .95 if afloat else .34
        for sd in (1, -1):
            u, v = p + n * half * sd - t * e, q + n * half * sd + t * e
            f = [(u[0], a - deep, u[1]), (v[0], c - deep, v[1]), (v[0], c - .16, v[1]), (u[0], a - .16, u[1])]
            k = [(u[0], a - .16, u[1]), (v[0], c - .16, v[1]), (v[0], c, v[1]), (u[0], a, u[1])]
            for face, what in ((f, FLOAT if afloat else TRIM), (k, TRIM)):
                m = np.cross(np.subtract(face[1], face[0]), np.subtract(face[3], face[0]))
                M.face(face if m @ (n[0] * sd, 0, n[1] * sd) > 0 else face[::-1], (float(n[0] * sd), 0.0, float(n[1] * sd)), what)
            if not b["floats"] and s0 > 0 and not b.get("gangway"):  # piles, and a brace across every other pair
                M.bar((u[0], lvl - 3.5, u[1]), (u[0], a - .1, u[1]), .26, sort=K.ROD, kind=TRIM)
        if afloat:
            sd = 1 if int(s0 / 6) % 2 else -1
            o = p + n * (half + .16) * sd
            M.bar((o[0], lvl - 3.5, o[1]), (o[0], lvl + 2.3, o[1]), .24, sort=K.ROD, kind=ACCENT)
            M.bar((o[0], a + .04, o[1]), (o[0], a + .16, o[1]), .40, sort=K.ROD, kind=TRIM)
            o = p + t * 3 - n * (half - .25) * sd  # a post for water and light
            M.bar((o[0], a, o[1]), (o[0], a + .95, o[1]), .15, .15, kind=ACCENT)
        for sd in (1, -1):  # cleats
            o = (p + q) / 2 + n * (half - .14) * sd
            y = (a + c) / 2 + .07
            M.bar((o[0] - t[0] * .13, y, o[1] - t[1] * .13), (o[0] + t[0] * .13, y, o[1] + t[1] * .13), .05, .06, kind=ACCENT)
        if (b["floats"] or b.get("gangway")) and s1 <= down + .1 and not b.get("arm"):  # a rail down the gangway
            for sd in (1, -1):
                u, v = p + n * (half - .1) * sd, q + n * (half - .1) * sd
                M.bar((u[0], a, u[1]), (u[0], a + 1.0, u[1]), .05, sort=K.ROD, kind=ACCENT)
                for h in (1.0, .55):
                    M.bar((u[0], a + h, u[1]), (v[0], c + h, v[1]), .045, sort=K.ROD, kind=ACCENT)
    p, q = at(run[-1]), at(run[-1] - .5)  # its end
    t = (p - q) / max(np.hypot(*(p - q)), 1e-6)
    n, y = np.array([-t[1], t[0]]), b["high"]
    u, v = p + n * half + t * .12, p - n * half + t * .12
    f = [(u[0], y - (.95 if b["floats"] else .34), u[1]), (v[0], y - (.95 if b["floats"] else .34), v[1]), (v[0], y, v[1]), (u[0], y, u[1])]
    m = np.cross(np.subtract(f[1], f[0]), np.subtract(f[3], f[0]))
    M.face(f if m @ (t[0], 0, t[1]) > 0 else f[::-1], (float(t[0]), 0.0, float(t[1])), TRIM)
    return M


JETTIES = 34  # boats at the houses' own planks
PLANKS = ("north", "us_east", "us_west")  # where a house by still water has some
HARD = (surface.ASPHALT, surface.PAVING, surface.COBBLE)


def _gear(w, hard: np.ndarray, free: np.ndarray, reach: np.ndarray, had: list, kind: str, rng, ends: np.ndarray) -> None:
    """What stands about where people work: w.data gets `gear` (what, where, which way), and `bays` a few cars more, nose to a wall."""
    g = w.grids[0]
    k = (w.data.get("classes") or [None])[0]
    if k is not None:
        n = k.shape[0] // hard.shape[0]
        hard, ends = (m & np.isin(k[::n, ::n], HARD) for m in (hard, ends))
    walls = ndimage.distance_transform_edt(free) * g.cell
    x, z = g.centres()
    zz, xx = np.gradient(ndimage.gaussian_filter(walls, 1 / g.cell), g.cell)
    # stacks and heaps keep to the walls and to the edge of the quay, and leave the middle to those who pass
    i, j = np.nonzero((hard | ends) & (walls > 1.4) & ((walls < 4.5) | (reach > 1.6) & (reach < 5)))
    n = min(34, int(len(i) * g.cell ** 2 / 45))
    w.data["gear"] = []
    ground = w.ground[0]
    for m in _spread(x[i, j], z[i, j], 3.4, n, had, rng):
        a, b = i[m], j[m]
        what = str(rng.choice(("tubs", "boxes", "net", "floats", "pallets"), p=(.26, .24, .28, .10, .12) if kind == "north" else (.05, .34, .36, .12, .13)))
        w.data["gear"].append(dict(what=what, at=(float(x[a, b]), float(ground[a, b]), float(z[a, b])), turn=math.atan2(zz[a, b], xx[a, b]) + rng.normal(0, .12), look=int(rng.integers(1 << 30))))
    # cars with their noses to a wall
    i, j = np.nonzero(hard & (walls > 2.7) & (walls < 3.4) & (reach > 5))
    cars = [m for m in _spread(x[i, j], z[i, j], 2.9, min(10, len(i) // 60), had, rng)]
    if cars and w.data.get("bays") is not None:
        a, b = i[cars], j[cars]
        new = np.column_stack([x[a, b], z[a, b], np.arctan2(-xx[a, b], -zz[a, b]), np.ones(len(cars))])
        lots = w.data.setdefault("bays_mapped", np.asarray(w.data["bays"]).reshape(-1, 4))  # (the bridges may be raised twice, and the cars stand there once)
        w.data["bays"] = np.concatenate([lots, new]).astype(np.float32)
    if w.data["gear"]:
        w.note("gear on the quay", "invented", "", f"{len(w.data['gear'])} heaps of net and stacks of boxes, tubs and pallets, and {len(cars)} cars by the walls")




def gear(b: dict) -> K.Kit:
    """Fish tubs, fish boxes, a heap of net with its floats, or pallets."""
    rng = np.random.default_rng(b["look"])
    c, s = np.array([math.cos(b["turn"]), math.sin(b["turn"])]), np.array([-math.sin(b["turn"]), math.cos(b["turn"])])
    x, y, z = b["at"]
    pick = lambda v: v[int(rng.integers(len(v)))]
    M = K.Kit({BLANK: (K.PLATE, "#8d9194", 0), TUB: (K.PLATE, pick(("#8f979b", "#4f7fa6", "#a9adab", "#c56a2e")), 0), BOX_: (K.PLATE, pick(("#3f78a8", "#c9ccc8", "#3a6a5a", "#b8502f", "#d9d4c4")), 0),
               NET: (K.PLASTER, pick(("#2f5f4c", "#3b6a78", "#4a5b3a", "#7a4a32", "#5a5f63")), 0), FLOAT: (K.PLATE, pick(("#d8622a", "#e2dfd2", "#d9a62a")), 0), DECK_: (K.WOOD, "#9a8763", 0)})
    at = lambda a, q, h: np.array([x + c[0] * a + s[0] * q, y + h, z + c[1] * a + s[1] * q])

    def block(a, q, h0, h1, la, lq, turn, kind, taper=1.0, open_=False) -> None:
        ct, st = math.cos(turn), math.sin(turn)
        r = [(-la / 2, -lq / 2), (-la / 2, lq / 2), (la / 2, lq / 2), (la / 2, -lq / 2)]
        up = [at(a + u * ct - v * st, q + u * st + v * ct, h1) for u, v in r]
        dn = [at(a + (u * ct - v * st) * taper, q + (u * st + v * ct) * taper, h0) for u, v in r]
        for i in range(4):
            j = (i + 1) % 4
            m = np.cross(up[j] - dn[i], up[i] - dn[j])
            m = m / max(np.linalg.norm(m), 1e-9)
            mid = (up[i] + up[j]) / 2 - (up[0] + up[2]) / 2
            f = [tuple(dn[i]), tuple(dn[j]), tuple(up[j]), tuple(up[i])]
            M.face(f if m @ mid > 0 else f[::-1], tuple(m if m @ mid > 0 else -m), kind)
        if open_:  # one looks into it: the rim, and the bottom of it in its own shade
            low = [p * .9 + ((up[0] + up[2]) / 2) * .1 - (0, (h1 - h0) * .72, 0) for p in up]
            for i in range(4):
                j = (i + 1) % 4
                m = ((up[0] + up[2]) / 2 - (up[i] + up[j]) / 2) * (1, 0, 1)
                m = m / max(np.linalg.norm(m), 1e-9)
                f = [tuple(up[i]), tuple(up[j]), tuple(low[j]), tuple(low[i])]
                cr = np.cross(np.subtract(f[1], f[0]), np.subtract(f[2], f[0]))
                M.face(f if cr @ m > 0 else f[::-1], tuple(m), kind)
            up = low
        cr = np.cross(up[1] - up[0], up[2] - up[0])
        M.face([tuple(p) for p in (up if cr[1] > 0 else up[::-1])], (0.0, 1.0, 0.0), kind)

    if b["what"] in ("tubs", "boxes"):
        tub = b["what"] == "tubs"
        la, lq, hh = (1.2, 1.0, .74) if tub else (.80, .46, .24)
        for i in range(int(rng.integers(2, 5))):
            for j in range(int(rng.integers(1, 3))):
                high = int(rng.integers(1, 4) if tub else rng.integers(2, 9))
                for h in range(high):
                    block((j - .5) * (lq + .1) + rng.normal(0, .02), (i - 1.5) * (la + .09) + rng.normal(0, .03), h * hh + .02, (h + 1) * hh, la, lq, math.pi / 2 + rng.normal(0, .035), TUB if tub else BOX_, .93, h == high - 1)
    elif b["what"] == "pallets":
        for h in range(int(rng.integers(3, 10))):
            dx, tw = rng.normal(0, .03), rng.normal(0, .04)
            for e in (-.45, 0, .45):
                block(e + dx, 0, h * .144, h * .144 + .10, .10, 1.2, tw, DECK_)
            block(dx, 0, h * .144 + .10, h * .144 + .138, 1.0, 1.2, tw, DECK_)
    else:
        net = b["what"] == "net"
        A, B, H = (rng.uniform(.9, 1.7), rng.uniform(.7, 1.2), rng.uniform(.45, .85)) if net else (.5, .5, 0)
        if net:
            u, v = np.linspace(0, 2 * np.pi, 21), np.linspace(0, 1, 7)
            bump = 1 + .13 * np.sin(3 * u + rng.uniform(0, 6)) + .08 * np.sin(7 * u + rng.uniform(0, 6))
            lump = rng.normal(0, .035, (7, 20))
            lump = np.concatenate([lump, lump[:, :1]], 1) * (v[:, None] < .97) * (v[:, None] > .1)
            r = (v[:, None] ** .8) * bump
            h = H * np.maximum(1 - v[:, None] ** 2.1, 0) * (1 + .12 * np.sin(2 * u + 1)) + lump
            c0 = np.stack([A * r * np.cos(u), B * r * np.sin(u)], -1)
            P = np.stack([x + c[0] * c0[..., 0] + s[0] * c0[..., 1], y + h, z + c[1] * c0[..., 0] + s[1] * c0[..., 1]], -1)
            mid = np.cross(P[2, 1] - P[1, 1], P[1, 2] - P[1, 1])[1]
            _sheet(M, P, NET, flip=mid < 0)
        for i in range(int(rng.integers(6, 15))):  # floats on their line
            t = i * .55 + rng.uniform(0, .2)
            a, q = ((A + .05) * math.cos(t), (B + .05) * math.sin(t)) if net else ((i % 4) * .33 - .5, (i // 4) * .33 - .5)
            p = at(a * (.55 if net and i % 3 == 0 else 1), q * (.55 if net and i % 3 == 0 else 1), (H * .72 if net and i % 3 == 0 else 0) + .13)
            M.bar(p - (.07, 0, 0), p + (.07, 0, .02), .26 if not net else .15, sort=K.ROD, kind=FLOAT)
    return M


def _sheet(M, P, kind, flip=False):
    """A smooth skin over rows of points, its normals from its own shape."""
    from . import ornament as o
    U, V = np.gradient(P, axis=0), np.gradient(P, axis=1)
    N = np.cross(U, V)
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    if flip:
        o.sheet(M, P[:, ::-1], -N[:, ::-1], kind)
    else:
        o.sheet(M, P, N, kind)


def boat(b: dict) -> K.Kit:
    """One of them: planked sides, a rubbing strake and a gunwale, and what lies in it or over it. Three sorts: open to row, with thwarts; a decked
    fishing boat with an engine under a box and a post at either end; and a low motorboat of white plastic with a foredeck and a windscreen."""
    rng = np.random.default_rng(b["look"])
    sets = PAINT[b["kind"]]
    hull, wale, wood = sets[rng.integers(len(sets))]
    sort = b.get("sort") or SORTS[int(np.random.default_rng(b["look"] + 5).choice(3, p=SHARE[b["kind"]]))]
    motor, decked, cutter = sort == "motor", sort == "decked", sort == "cutter"
    if motor:
        hull, wale, wood = ("#eceae4", "#e4e6e4", "#f0efea")[rng.integers(3)], ("#24405c", "#2f6ea3", "#d9d8d2", "#7d2b26", "#3b4146")[rng.integers(5)], "#d8d6ce"
    if cutter:  # white most of them, the strake in the owner's colour
        hull = rng.choice(("#e6e6e1", "#e6e6e1", "#dfe2e2", "#24486b", "#8f2f28", "#2f5a4a", "#2b3036"))
        wale, wood = ("#24486b", "#a8382e", "#2c6a48", "#24282c", "#c9862a")[rng.integers(5)] if hull[1] in "ed" else "#e6e6e1", "#7e8a86"
    L, B = b["long"], b["long"] * rng.uniform(.34, .39)
    H, draft = L * .128, L * .075
    ends = (b["kind"] == "south" and rng.random() < .75 or decked) and not motor  # pointed at both ends
    if motor:
        B, H = L * .37, L * .135
    if cutter:
        B, H, draft, ends = L * rng.uniform(.33, .37), L * .125 + .15, L * .07, False
    M = K.Kit({BLANK: (K.PLATE, hull, 0), TRIM: (K.WOOD, wood, 0), HULL: (K.PLATE, hull, 0), WALE: (K.PLATE, wale, 0), DECK_: (K.WOOD, wood, 0), COVER: (K.PLASTER, COVERS[rng.integers(len(COVERS))], 0),
               HOUSE_: (K.PLATE, "#eceae3", 0), WORK: (K.PLATE, ("#5f7a6d", "#6f7678", "#7d3f33", "#4e6a80")[rng.integers(4)], 0), DARK: (K.PLATE, "#1b2328", 0), FLOAT: (K.PLATE, ("#d8622a", "#d98a7a", "#e2dfd2")[rng.integers(3)], 0),
               TUB: (K.PLATE, ("#8f979b", "#3f78a8", "#c56a2e")[rng.integers(3)], 0)})
    t = np.linspace(0, 1, 15)  # stern to bow
    full = np.sin(np.pi * np.clip(t, 0, 1)) ** .62 if ends else np.where(t < .45, .80 + .20 * np.sin(np.pi * t / .9), np.maximum(np.cos(np.pi * (t - .45) / 1.1), 0) ** .7)
    half, sheer = B / 2 * np.maximum(full, .012), H + L * (.042 * (2 * t - 1) ** 2 + .026 * np.maximum(2 * t - 1, 0) ** 2) * {"row": 1.0, "decked": .9, "motor": .55, "cutter": 1.35}[sort]
    keel = -draft + L * .16 * np.maximum((t - .80) / .20, 0) ** 2 + (L * .12 * np.maximum((.16 - t) / .16, 0) ** 2 if ends else 0)
    along = (t - .5) * L + np.where(t > .9, (t - .9) * L * .25, 0)
    v = np.array([0, .25, .5, .75, 1.0])  # from the keel up to the gunwale
    flare = np.sin(v * np.pi / 2) ** .8
    c, s = np.array(b["way"]), np.array([-b["way"][1], b["way"][0]])
    tilt, lean = b.get("pitch", 0.0), rng.normal(0, .06) if b["ashore"] else rng.normal(0, .02)
    lift = draft * .92 if b["ashore"] else 0.0

    def at(a, q, y):
        a, q, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(q, float), np.asarray(y, float))
        y = y + lift + a * tilt + q * lean
        return np.stack([b["at"][0] + c[0] * a + s[0] * q, b["at"][1] + y, b["at"][2] + c[1] * a + s[1] * q], -1)

    y = keel[:, None] + (sheer - keel)[:, None] * v
    for side in (1, -1):
        _sheet(M, at(along[:, None], side * half[:, None] * flare, y), HULL, flip=side > 0)
        inner = at(along[:, None], side * np.maximum(half[:, None] * flare * .93 - .03, 0), y + .02 + .10 * (1 - v) * (np.abs(2 * t - 1)[:, None] ** 6))
        _sheet(M, inner[2:-2] if ends else inner[:-2], HOUSE_ if cutter else DECK_, flip=side < 0)  # (at the very ends the two sides are one post)
        top, low = half, half * (.985) + .025
        # a strake in the second colour under the gunwale, and the gunwale itself
        _sheet(M, np.stack([at(along, side * (low + .004), sheer - (.13 if not cutter else .26)), at(along, side * (low + .012), sheer + .005)], 1), WALE, flip=side > 0)
        _sheet(M, np.stack([at(along, side * (top + .045), sheer + .012), at(along, side * np.maximum(top - .06, 0), sheer + .012)], 1), DECK_, flip=side > 0)
    if not b["ashore"]:  # the dark band of bottom paint and weed where the water stands
        some = np.nonzero(keel < -.05)[0]
        lo, hi = np.full(len(some), -.10), np.full(len(some), .075)
        wide = lambda y: half[some] * np.sin(np.clip((y - keel[some]) / (sheer[some] - keel[some]), 0, 1) * np.pi / 2) ** .8 + .012
        for side in (1, -1):
            _sheet(M, np.stack([at(along[some], side * wide(lo), lo), at(along[some], side * wide(hi), hi)], 1), DARK, flip=side > 0)
    if not ends:  # a transom
        q = [at(along[0], sd * half[0] * f, yy) for sd, f, yy in [(1, flare[k], y[0, k]) for k in (4, 3, 2, 1, 0)] + [(-1, flare[k], y[0, k]) for k in (1, 2, 3, 4)]]
        M.face([tuple(p) for p in q], (-c[0], 0.0, -c[1]), WALE)
        M.face([tuple(p) for p in q[::-1]], (c[0], 0.0, c[1]), HOUSE_ if cutter else DECK_)
    inside = lambda a: float(np.interp(a, along, half))

    def deck(t0: float, t1: float, crown: float, kind) -> None:  # laid from side to side, a little higher along the middle, and closed toward the well
        k, n = np.linspace(-1, 1, 7), np.linspace(t0, t1, 7)
        a, e, y = np.interp(n, t, along), np.interp(n, t, half), np.interp(n, t, sheer)
        _sheet(M, at(a[:, None], e[:, None] * .97 * k, y[:, None] + .015 + crown * e[:, None] / B * (1 - k ** 2)), kind)
        i, way = (0, -1.0) if t0 > .5 else (-1, 1.0)
        q = [tuple(at(a[i], e[i] * .95 * u, y[i] + (crown * e[i] / B * (1 - u * u)))) for u in k] + [tuple(at(a[i], e[i] * .68 * u, H * .35)) for u in (1, -1)]
        M.face(q if way < 0 else q[::-1], (way * c[0], 0.0, way * c[1]), kind)
        M.face(q[::-1] if way < 0 else q, (-way * c[0], 0.0, -way * c[1]), kind)

    def crate(a0: float, a1: float, q0: float, q1: float, y0: float, y1: float, kind) -> None:
        r = [(a0, q0), (a0, q1), (a1, q1), (a1, q0)]
        M.face([tuple(at(a, q, y1)) for a, q in r], (0.0, 1.0, 0.0), kind)
        for (a, q), (e, f), (n0, n1) in zip(r, r[1:] + r[:1], ((-1, 0), (0, 1), (1, 0), (0, -1))):
            n = (c[0] * n0 + s[0] * n1, 0.0, c[1] * n0 + s[1] * n1)
            M.face([tuple(at(a, q, y0)), tuple(at(e, f, y0)), tuple(at(e, f, y1)), tuple(at(a, q, y1))], n, kind)
            M.face([tuple(at(a, q, y1)), tuple(at(e, f, y1)), tuple(at(e, f, y0)), tuple(at(a, q, y0))], n, kind)

    if decked:
        for i, up in ((0, .30), (-1, .46)):  # the posts at stern and bow
            p = at(along[i] * .985, 0.0, float(sheer[i]) - .15)
            M.bar(p, p + np.array([c[0] * along[i] * .015, up, c[1] * along[i] * .015]), .10, .08, kind=DECK_)
    if cutter:
        _wheelhouse(M, b, rng, at, crate, deck, inside, L, B, H, lambda a: float(np.interp(a, along, sheer)))
    elif rng.random() < (.62 if b["ashore"] else .34 if b["kind"] == "canal" else .42):  # a tarpaulin over all of it, high along the middle and tied down at the sides
        k = np.linspace(-1, 1, 7)
        crest = L * .075 * np.sin(np.pi * np.clip(t * 1.0, .04, .96)) ** .5
        fold = rng.normal(0, .012, (len(t), 7)) * (np.abs(k) < .99)
        P = at(along[:, None], (half[:, None] + .05) * k, sheer[:, None] + crest[:, None] * (1 - np.abs(k) ** 1.6) + fold - .10 * (np.abs(k) > .99))
        _sheet(M, P, COVER)
    elif motor:
        _sheet(M, np.stack([at((np.linspace(.03, .6, 6) - .5) * L, sd * .56 * np.interp((np.linspace(.03, .6, 6) - .5) * L, along, half), H * .2) for sd in (-1, 1)], 1), HULL)
        deck(.58, 1.0, .16, HULL)
        a, y = float(np.interp(.60, t, along)), float(np.interp(.60, t, sheer)) + .05
        e, top = inside(a) * .80, y + L * .075
        k = np.linspace(-1, 1, 7)  # the windscreen, wrapped round the well and leaning back
        P = np.stack([at(a - .32 * k ** 2 * e, e * k, y + 0 * k), at(a - .14 - .36 * k ** 2 * e, e * .93 * k, top - .05 * k ** 2)], 0)
        M.wear[ACCENT] = (K.PLATE, "#3b4a52", 0)
        _sheet(M, P, ACCENT)
        _sheet(M, P, ACCENT, flip=True)
        for q0, q1 in ((-.62, -.12), (.12, .62)):  # two seats, and a bench across the stern
            crate(a - L * .20, a - L * .13, q0 * e, q1 * e, H * .2, H * .72, COVER)
            crate(a - L * .215, a - L * .20, q0 * e, q1 * e, H * .2, H * 1.12, COVER)
        crate(along[0] + .30, along[0] + .72, -.62 * inside(along[0] + .5), .62 * inside(along[0] + .5), H * .2, H * .66, COVER)
    elif decked:
        _sheet(M, np.stack([at((np.linspace(.12, .8, 6) - .5) * L, sd * .62 * np.interp((np.linspace(.12, .8, 6) - .5) * L, along, half), H * .28) for sd in (-1, 1)], 1), DECK_)
        deck(.70, .985, .10, DECK_)
        deck(.015, .20, .10, DECK_)
        crate(-L * .13, L * .05, -B * .17, B * .17, H * .28, H * 1.02, TRIM if rng.random() < .5 else HULL)
        if rng.random() < .5:  # nets in a heap, or a crate of floats
            crate(-L * .27, -L * .19, -B * .2, B * .16, H * .28, H * .75, COVER)
    else:
        floor = np.linspace(.10, .88, 6)
        a = (floor - .5) * L
        _sheet(M, np.stack([at(a, sd * .62 * np.interp(a, along, half), -draft * .2) for sd in (-1, 1)], 1), DECK_)
        for u in (.22, .46, .68):  # thwarts
            m, e = (u - .5) * L, .12
            wd = inside(m) * .93
            yy = float(np.interp(m, along, sheer)) - .20
            M.face([tuple(at(m + i, j * wd, yy)) for i, j in ((-e, -1), (-e, 1), (e, 1), (e, -1))], (0.0, 1.0, 0.0), DECK_)
            M.face([tuple(at(m - e, j * wd, yy - i)) for i, j in ((0, 1), (0, -1), (.05, -1), (.05, 1))], (-c[0], 0.0, -c[1]), DECK_)
        if rng.random() < .8:  # oars along the thwarts
            for q in (-.16, .20):
                r0, r1 = at(-L * .34, q * B, float(np.interp(-L * .3, along, sheer)) - .15), at(L * .22, q * B * .7, float(np.interp(L * .2, along, sheer)) - .13)
                M.bar(r0, r1, .045, sort=K.ROD, kind=DECK_)
    if motor or not ends and not cutter and rng.random() < .6:  # an outboard motor
        from .things import _drawn_in
        e = at(along[0] - .16, 0.0, float(sheer[0]) - .1)
        r = [(e[0] + c[0] * i * .17 + s[0] * j * .13, e[2] + c[1] * i * .17 + s[1] * j * .13) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        E = K.Kit({BLANK: (K.PLATE, ("#22262a", "#e4e4df", "#35506b")[rng.integers(3)], 0), TRIM: (K.PLATE, "#22262a", 0)})
        _drawn_in(E, r, float(e[1]), float(e[1]) + .42, .78, (float(e[0]), float(e[2])))
        E.bar(e, e - (0, .7, 0), .09, kind=TRIM)
        M.join(E)
    if b["ashore"]:  # chocks under the keel
        for u in (.3, .7):
            m = (u - .5) * L
            p, q = at(m, -B * .24, 0), at(m, B * .24, 0)
            g0 = b["at"][1] + .07 + m * tilt
            M.bar((p[0], g0, p[2]), (q[0], g0, q[2]), .16, .14, kind=DECK_)
    elif bank := b.get("bank"):  # tied fore and aft to the quay it lies against, with a fender or two between
        for u, i in ((-.46, 0), (.46, len(t) - 1)):
            p = at(u * L, 0.0, float(sheer[i]) - .03)
            M.bar(p, p + np.array([bank[0] * (B / 2 + .5) + c[0] * u, .5, bank[1] * (B / 2 + .5) + c[1] * u]), .022, sort=K.ROPE, kind=DECK_)
        for u in (-.2, .22):
            side = 1 if s[0] * bank[0] + s[1] * bank[1] > 0 else -1
            f = at(u * L, side * (inside(u * L) + .09), float(np.interp(u * L, along, sheer)) - .1)
            M.bar(f, f - (0, .42, 0), .15, sort=K.ROD, kind=COVER)
    elif berth := b.get("berth"):  # two lines to the pier, from whichever end lies at it
        i = -1 if c[0] * berth[0] + c[1] * berth[1] > 0 else 0
        for sd in (-1, 1):
            p = at(along[i] * .96, sd * half[max(i, 0) if i == 0 else -3] * .8, float(sheer[i]) - .03)
            q = np.array(b["at"]) + np.array([berth[0] * (L / 2 + .75) + s[0] * sd * B * .55, .62, berth[1] * (L / 2 + .75) + s[1] * sd * B * .55])
            M.bar(p, q, .024, sort=K.ROPE, kind=DECK_)
        for sd in (-1, 1):
            for u in (-.18, .16):
                f = at(u * L, sd * (inside(u * L) + .11), float(np.interp(u * L, along, sheer)) - .12)
                M.bar(f, f - (0, .4, 0), .19, sort=K.ROD, kind=FLOAT)
    else:  # its line, slack, to a buoy
        p, away = at(along[-1], 0.0, float(sheer[-1]) - .05), rng.uniform(1.5, 2.3)
        high = float(p[1] - b["at"][1])
        k = np.linspace(0, 1, 6)
        run = np.stack([p[0] + c[0] * away * k, b["at"][1] + high * (1 - k) ** 2.6 + .02, p[2] + c[1] * away * k], 1)
        for q0, q1 in zip(run, run[1:]):
            M.bar(q0, q1, .02, sort=K.ROPE, kind=DARK)
        M.bar(run[-1] - (0, .10, 0), run[-1] + (0, .16, 0), .30, sort=K.ROD, kind=FLOAT)
    return M


def _wheelhouse(M, b, rng, at, crate, deck, inside, L: float, B: float, H: float, rim) -> None:
    """All that stands on a small fishing boat: a working deck inside the bulwarks, a raised one forward, the house with its row of windows, a mast with what
    listens and looks out, a hauler at the rail, a drum of net or tubs of line, and rails round the bow."""
    fore = rng.random() < .55  # the house forward, and the deck behind it; or aft, as the older ones have it
    floor, big = H * .62, L > 10.5
    a = np.linspace(-.47, .30, 8) * L
    _sheet(M, np.stack([at(a, sd * .95 * np.interp(a, a, [inside(v) for v in a]), floor) for sd in (-1, 1)], 1), WORK)
    deck(.74, .985, .05, WORK)
    a0, a1 = (.02 * L, .24 * L) if fore else (-.34 * L, -.10 * L)
    q, y0 = min(inside(a0), inside(a1)) * (.72 if fore else .70), floor
    y1 = max(rim((a0 + a1) / 2), floor) + (.75 if big else .55)
    y2, y3 = y1 + .68, y1 + .92
    crate(a0, a1, -q, q, y0, y1, HOUSE_)
    crate(a0 + .03, a1 - .03, -q + .03, q - .03, y1, y2, DARK)
    for u in np.linspace(a0, a1, 4):  # what stands between the panes
        crate(u - .05 + (.05 if u == a0 else 0) - (.05 if u == a1 else 0), u + .05 + (.05 if u == a0 else 0) - (.05 if u == a1 else 0), -q, -q + .05, y1, y2, HOUSE_)
        crate(u - .05 + (.05 if u == a0 else 0) - (.05 if u == a1 else 0), u + .05 + (.05 if u == a0 else 0) - (.05 if u == a1 else 0), q - .05, q, y1, y2, HOUSE_)
    for v in np.linspace(-q, q, 4)[1:-1]:
        crate(a0, a0 + .05, v - .05, v + .05, y1, y2, HOUSE_)
        crate(a1 - .05, a1, v - .05, v + .05, y1, y2, HOUSE_)
    crate(a0, a1, -q, q, y2, y3, HOUSE_)
    crate(a0 - .16, a1 + .24, -q - .10, q + .10, y3, y3 + .07, WALE if rng.random() < .4 else HOUSE_)
    crate(a0 - .012, a0, -.36, .30, y0 + .08, y2 - .05, WALE)  # the door aft
    if big:  # a second, lower house against it
        e = (a0 - L * .13, a0) if not fore else (a1, a1 + L * .10)
        k = min(inside(e[0]), inside(e[1])) * .66
        crate(*e, -k, k, y0, y1 + .12, HOUSE_)
    top, am = y3 + .07, a0 + (a1 - a0) * .3
    tall = L * .27
    bar = lambda p, q_, w, kind=HOUSE_, sort=K.ROD: M.bar(at(*p), at(*q_), w, sort=sort, kind=kind)
    bar((am, 0, top), (am - .1, 0, top + tall), .09)
    bar((am - .06, -.5, top + tall * .62), (am - .06, .5, top + tall * .62), .05)
    crate(am - .22, am + .28, -.42, .42, top + .30, top + .44, HOUSE_)  # the radar, turning in a flat box
    for v, h in ((-.44, 1.5), (.44, 1.2), (.12, 2.0)):  # aerials
        bar((am - .06, v, top + (tall * .62 if v != .12 else .05)), (am - .12, v, top + tall * .62 + h), .022)
    for to in ((.485 * L, 0, rim(.47 * L) + .7), (-.47 * L, 0, rim(-.47 * L) + .1)):
        M.bar(at(am - .1, 0, top + tall * .96), at(*to), .02, sort=K.ROPE, kind=DARK)
    # rails round the bow
    u = np.linspace(.26, .485, 5) * L
    for sd in (-1, 1):
        for i, v in enumerate(u):
            k = lambda x: (x, sd * max(inside(x) - .06, 0), rim(x))
            x, e, h = k(v)
            bar((x, e, h), (x, e, h + .72), .035)
            if i:
                x0, e0, h0 = k(u[i - 1])
                for up in (.72, .38):
                    bar((x0, e0, h0 + up), (x, e, h + up), .032)
    # the working end
    m0, m1 = (-.40 * L, a0 - .5) if fore else (a1 + .5, .22 * L)
    mid, reach = (m0 + m1) / 2, max(m1 - m0, 1.0)
    sd = 1 if rng.random() < .8 else -1
    bar((mid, sd * (inside(mid) - .12), rim(mid)), (mid, sd * (inside(mid) - .12), rim(mid) + .55), .12, kind=DARK)  # the hauler, a drum on a post at the rail
    bar((mid - .16, sd * (inside(mid) - .12), rim(mid) + .62), (mid + .16, sd * (inside(mid) - .12), rim(mid) + .62), .42, kind=TUB)
    if rng.random() < .45:  # a drum of net between two cheeks
        x = m0 + reach * .16
        bar((x, -B * .24, floor + .55), (x, B * .24, floor + .55), .66, kind=NET if NET in M.wear else COVER)
        for v in (-B * .26, B * .26):
            crate(x - .4, x + .4, v - .04, v + .04, floor, floor + .98, WALE)
    else:
        for i in range(int(rng.integers(2, 6))):
            x, v = m0 + (i // 2) * .85 + .3, (-.5 if i % 2 else .5) * B * .46
            crate(x - .36, x + .36, v - .28, v + .28, floor, floor + .44, TUB)
    if rng.random() < .6:  # a frame at the stern for lights and lines
        x, k = -.44 * L, inside(-.44 * L) * .82
        for v in (-k, k):
            bar((x, v, rim(x)), (x, v * .86, rim(x) + 1.9), .07)
        bar((x, -k * .86, rim(x) + 1.9), (x, k * .86, rim(x) + 1.9), .07)
    for i in range(int(rng.integers(3, 7))):  # floats, hung or thrown together
        x, v = m1 - .2 - (i % 3) * .3, sd * -1 * (inside(mid) * .72 - (i // 3) * .3)
        bar((x - .1, v, floor + .15), (x + .1, v, floor + .15), .28, kind=FLOAT)
    x = am + .6 if big else a0 - .1
    if big:  # the raft in its white drum
        bar((x - .5, q * .55, top + .22), (x + .4, q * .55, top + .22), .42)


def stand(w, out: K.Kit) -> int:
    for b in w.data.get("piers") or []:
        out.join(pier(b))
    for b in w.data.get("boats") or []:
        out.join(boat(b))
    for b in w.data.get("gear") or []:
        out.join(gear(b))
    return len(w.data.get("boats") or [])
