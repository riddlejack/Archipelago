"""Small boats of a harbour town: at their moorings in water that land shelters, and drawn up on the hard above it.

A village on the sea is not itself without them, and no map draws one. So they lie where boats must: within a few lengths of the shore of a town, where most
ways out to open water are shut; and ashore on paving that is all but level, near the water and little above it, clear of houses, roads and walls.
What they are like goes by the coast: double-ended and painted in the Mediterranean, clinker and tarred farther north, long and narrow in Asia.
In a town built on canals they lie alongside, bow to stern, tied to the quay.
"""

from __future__ import annotations

import math

import numpy as np
import shapely
from scipy import ndimage

from . import facades, surface
from . import kit as K
from .buildings import ACCENT, BLANK, TRIM

MOST = 46
HULL, WALE, DECK_, COVER = 20, 21, 22, 23  # wear of a boat's own, over the kinds a building has
SOUTH = ("italy", "france", "iberia", "greece", "cyclades", "levant", "balkans", "latin", "caribbean", "tropics")
PAINT = {
    "south": (("#efede5", "#2f74b5", "#c9a26a"), ("#e9e7df", "#2f6ea3", "#c9a26a"), ("#eceae2", "#a8382e", "#b98a55"), ("#f0eee6", "#2c6a48", "#c09560"), ("#e6e4da", "#1f4f7d", "#b98a55"), ("#eeebe0", "#5f8fb0", "#c9a26a"),
              ("#2f74b5", "#f0eee6", "#c9a26a"), ("#e9e7df", "#2f6ea3", "#c9a26a"), ("#2a8f8a", "#efe9d8", "#b98a55"), ("#3f86c4", "#c23a2c", "#b98a55"), ("#eceae2", "#a8382e", "#b98a55"), ("#3d7d55", "#efe9d8", "#c09560"),
              ("#69b3cf", "#f0eee6", "#c9a26a"), ("#b83a2d", "#efe9d8", "#c09560"), ("#e8c65a", "#2f6ea3", "#b98a55"), ("#234f86", "#e8c65a", "#c9a26a"), ("#e9e7df", "#2c6a48", "#c09560")),
    "north": (("#20262c", "#c9c6bb", "#8a6a47"), ("#24405c", "#e6e3d8", "#8a6a47"), ("#e6e3d8", "#24405c", "#97764f"), ("#3c5a45", "#d9d5c8", "#8a6a47"), ("#7a2f28", "#e6e3d8", "#8a6a47"), ("#8d6b45", "#5b4029", "#8a6a47"), ("#dcdad3", "#8d9294", "#9a9a94")),
    "canal": (("#1f2a26", "#c9b58a", "#8f6a42"), ("#1d2c44", "#e9e4d6", "#9a7448"), ("#23262a", "#7d2b26", "#8a6a47"), ("#e4e0d4", "#24405c", "#97764f"), ("#6b4326", "#3a2517", "#a07a4c"), ("#2c4a3a", "#e0d9c4", "#8f6a42"), ("#8b9196", "#24282c", "#7d766a"),
              ("#33404a", "#c9c6bb", "#8f6a42"), ("#74302a", "#e6e0d0", "#8f6a42")),
}
SORTS = ("row", "decked", "motor")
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
                if not (0 <= r < free.shape[0] and 0 <= c < free.shape[1]) or not free[r, c] or abs(reach[r, c] - keep) > .9 or any(math.hypot(px - u, pz - v) < gap[0] + .4 for u, v in had):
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
    w.data["boats"] = []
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
    # drawn up side by side, all their bows to the water, in rows that keep one distance from it, as far from walls as the place lets them
    reach = ndimage.gaussian_filter(dry * g.cell, 1.2 / g.cell)
    room = ndimage.distance_transform_edt(hard) * g.cell
    for px, pz, n, r, c in _rows(g, hard, reach, 5.0, (2.35, 2.75), MOST // 2, had, rng, (room > .8) & (reach > 2.2)):
        turn = math.atan2(-n[1], -n[0]) + rng.normal(0, .05)
        boats.append(dict(at=(px, float(ground[r, c]), pz), way=(math.cos(turn), math.sin(turn)), long=float(rng.uniform(3.7, 5.6)), ashore=True, look=int(rng.integers(1 << 30)), kind=kind,
                          pitch=float(np.clip(gx[r, c] * math.cos(turn) + gz[r, c] * math.sin(turn), -.15, .15))))
    if sum(b["ashore"] for b in boats) > 7:  # where there is a hard to draw them up on, few are left in the water
        few = [b for b in boats if not b["ashore"]][:max(5, 20 - sum(b["ashore"] for b in boats))]
        boats = few + [b for b in boats if b["ashore"]]
    w.data["boats"] = boats
    if boats:
        ashore = sum(b["ashore"] for b in boats)
        w.note("small boats", "invented", "", f"{len(boats) - ashore} moored where land shelters the water, {ashore} drawn up on the hard beside it")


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
    sort = SORTS[int(np.random.default_rng(b["look"] + 5).choice(3, p=SHARE[b["kind"]]))]
    motor, decked = sort == "motor", sort == "decked"
    if motor:
        hull, wale, wood = ("#eceae4", "#e4e6e4", "#f0efea")[rng.integers(3)], ("#24405c", "#2f6ea3", "#d9d8d2", "#7d2b26", "#3b4146")[rng.integers(5)], "#d8d6ce"
    L, B = b["long"], b["long"] * rng.uniform(.34, .39)
    H, draft = L * .17, L * .055
    ends = (b["kind"] == "south" and rng.random() < .75 or decked) and not motor  # pointed at both ends
    if motor:
        B, H = L * .37, L * .135
    M = K.Kit({BLANK: (K.PLATE, hull, 0), TRIM: (K.WOOD, wood, 0), HULL: (K.PLATE, hull, 0), WALE: (K.PLATE, wale, 0), DECK_: (K.WOOD, wood, 0), COVER: (K.PLASTER, COVERS[rng.integers(len(COVERS))], 0)})
    t = np.linspace(0, 1, 15)  # stern to bow
    full = np.sin(np.pi * np.clip(t, 0, 1)) ** .62 if ends else np.where(t < .45, .80 + .20 * np.sin(np.pi * t / .9), np.maximum(np.cos(np.pi * (t - .45) / 1.1), 0) ** .7)
    half, sheer = B / 2 * np.maximum(full, .012), H + L * (.055 * (2 * t - 1) ** 2 + .045 * np.maximum(2 * t - 1, 0) ** 2) * {"row": 1.0, "decked": .62, "motor": .42}[sort]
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
        _sheet(M, inner[2:-2] if ends else inner[:-2], DECK_, flip=side < 0)  # (at the very ends the two sides are one post)
        top, low = half, half * (.985) + .025
        # a strake in the second colour under the gunwale, and the gunwale itself
        _sheet(M, np.stack([at(along, side * (low + .004), sheer - .13), at(along, side * (low + .012), sheer + .005)], 1), WALE, flip=side > 0)
        _sheet(M, np.stack([at(along, side * (top + .045), sheer + .012), at(along, side * np.maximum(top - .06, 0), sheer + .012)], 1), DECK_, flip=side > 0)
    if not ends:  # a transom
        q = [at(along[0], sd * half[0] * f, yy) for sd, f, yy in [(1, flare[k], y[0, k]) for k in (4, 3, 2, 1, 0)] + [(-1, flare[k], y[0, k]) for k in (1, 2, 3, 4)]]
        M.face([tuple(p) for p in q], (-c[0], 0.0, -c[1]), WALE)
        M.face([tuple(p) for p in q[::-1]], (c[0], 0.0, c[1]), DECK_)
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
    if rng.random() < (.62 if b["ashore"] else .34 if b["kind"] == "canal" else .42):  # a tarpaulin over all of it, high along the middle and tied down at the sides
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
    if motor or not ends and rng.random() < .6:  # an outboard motor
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
    else:  # its line to the shore, dipping into the water
        p = at(along[-1], 0.0, float(sheer[-1]) - .05)
        q = p + np.array([c[0] * 2.4, -(p[1] - b["at"][1]) - .1, c[1] * 2.4])
        M.bar(p, q, .024, sort=K.ROPE, kind=DECK_)
    return M


def stand(w, out: K.Kit) -> int:
    for b in w.data.get("boats") or []:
        out.join(boat(b))
    return len(w.data.get("boats") or [])
