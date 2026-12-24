"""Which quarters of a town are its old center, told from the shapes on the map alone.

A map seldom says when a house was built. A quarter that grew before the car still tells: nearly every house stands against the next, together they
fill half of the ground, the plots are small, and the corners are seldom square, because lanes were there before the houses. Tried on ninety quarters
of Europe whose age is known: of forty-nine old centers from Lisbon to Tallinn all but one are found (Split by two houses in five), and of the newer ones
those that keep the lanes of an older town are taken for old. Mostly they burnt in the war, which no shape tells, so `REBUILT` lists such. A quarter
with towers is none.

buildings.py asks for each house: one of an old center of which the map gives no year or material is never of a kind that was built since the First
World War (facades.py), and one whose height nobody knows stands as high as those round it."""

from __future__ import annotations

import numpy as np
import shapely
from scipy.ndimage import convolve
from scipy.spatial import cKDTree

LANDS = {"britain", "low", "north", "france", "germany", "alps", "italy", "iberia", "balkans", "east_europe", "greece", "caucasus"}  # regions (facades.py) with towns so old
AROUND, CELL = 150.0, 25.0  # metres that say what kind of quarter a house stands in, and the cells they are counted in
TOUCH, COVER, SKEW, PLOT, EVEN = 10.3, .45, 5.2, -1.52, -1.96  # weights of the four signs, fitted on the ninety quarters
TOWERS, TALL = 36.0, .1  # metres: no old house is so high, and with so many of them it is no old center
MINSTER, CLOSE = 2500.0, 130.0  # square metres of a great cathedral, and how far from its walls its square and the houses round that reach
SMALL, SHED = 25.0, 40.0  # square metres: sheds and kiosks don't count, and what is no larger than the second stands in a yard
STREETS = {"residential", "unclassified", "living_street", "pedestrian", "tertiary", "secondary", "primary", "trunk"}
# towns burnt down in the war and built anew on the old streets: middle, and kilometres round it
REBUILT = ((51.920, 4.480, 1.5), (50.938, 6.955, 1.6), (50.113, 8.682, 1.5), (51.050, 13.738, 1.5), (53.550, 10.000, 2.0), (51.315, 9.495, 1.5), (52.374, 9.735, 1.5), (51.514, 7.465, 1.5), (51.456, 7.012, 1.5),
           (51.481, 7.217, 1.5), (48.891, 8.703, 1.5), (48.777, 9.180, 1.5), (49.141, 9.220, 1.2), (52.131, 11.640, 1.5), (49.488, 8.467, 1.5), (54.323, 10.135, 1.5), (52.520, 13.400, 4.0), (49.494, .108, 2.0),
           (48.390, -4.487, 1.2), (49.183, -.363, 1.2), (52.408, -1.510, 1.2), (50.371, -4.143, 1.2), (52.232, 21.005, 1.5), (51.441, 5.478, 1.2), (54.710, 20.510, 2.5))


def skewed(G: np.ndarray) -> np.ndarray:
    """For each outline, the share of its corners that are more than four degrees off square."""
    xy, i = shapely.get_coordinates(shapely.get_exterior_ring(shapely.simplify(G, .4)), return_index=True)
    a, b = xy[:-1], xy[1:]
    own = i[:-1] == i[1:]  # sides of one outline, in order
    d, i = (b - a)[own], i[:-1][own]
    first = np.r_[True, i[1:] != i[:-1]]
    n = np.bincount(i, minlength=len(G))
    before = np.arange(len(i)) - 1
    before[first] += n[i[first]]  # the side before the first is the last
    angle, long = np.degrees(np.arctan2(d[:, 1], d[:, 0])), np.hypot(*d.T)
    off = np.abs((angle - angle[before] + 45) % 90 - 45) > 4
    true = np.minimum(long, long[before]) > 2.5
    return np.bincount(i, off & true, len(G)) / np.maximum(np.bincount(i, true, len(G)), 1)


def scores(G: np.ndarray, high: np.ndarray, at: np.ndarray) -> np.ndarray:
    """How surely each of the points `at` lies in an old center, over nought for yes. `G` are the outlines round them and `high` their heights, nan
    where nobody knows."""
    if not len(G):
        return np.full(len(at), -9.0)
    i, j = shapely.STRtree(G).query(G, predicate="dwithin", distance=.3)
    touch = np.bincount(i[i != j], minlength=len(G)) > 0
    area, mid = shapely.area(G), shapely.get_coordinates(shapely.centroid(G))
    lo = np.minimum(mid.min(0), at.min(0)) - AROUND - CELL
    cell = lambda q: np.clip(((q - lo) // CELL).astype(int), 0, None)
    size = cell(np.maximum(mid.max(0), at.max(0)) + AROUND)[::-1] + 2
    r = int(AROUND / CELL)
    y, x = np.mgrid[-r:r + 1, -r:r + 1]
    disk = (np.hypot(x, y) * CELL <= AROUND).astype(float)
    c = cell(mid)

    def round_it(v):
        g = np.zeros(size)
        np.add.at(g, (c[:, 1], c[:, 0]), v)
        return convolve(g, disk, mode="constant")
    known = np.isfinite(high)
    n = np.maximum(round_it(np.ones(len(G))), 1)
    s = (TOUCH * round_it(touch) + SKEW * round_it(skewed(G)) + PLOT * round_it(np.log(area))) / n + COVER * round_it(area) / (disk.sum() * CELL ** 2) + EVEN
    s[(n < 12) | (round_it(known & (high > TOWERS)) > TALL * np.maximum(round_it(known), 8))] = -9
    q = cell(at)
    return s[q[:, 1], q[:, 0]]


def old(w, where: str, at: np.ndarray) -> np.ndarray:
    """Which of the points `at` lie in an old center."""
    if where not in LANDS or not len(at):
        return np.zeros(len(at), bool)
    B = [f for k in ("mid", "near") for f in w.data.get(k, {}).get("building", ()) if f.geom is not None and f.geom.geom_type == "Polygon"]
    B = list({f.props.get("id", id(f)): f for f in B}.values())
    G = np.array([f.geom for f in B], object)
    if not len(G):
        return np.zeros(len(at), bool)
    big = shapely.area(G) > SMALL
    high = np.array([height(f.props) or np.nan for f in B], float)
    yes = scores(G[big], high[big], at) > 0
    if sees := [f.geom for f in B if f.props.get("class") in ("cathedral", "basilica") and f.geom.area > MINSTER]:
        # the square before a great cathedral is old too, though its houses are palaces as large as a whole block and stand at right angles (Milan)
        yes |= shapely.distance(shapely.points(at), shapely.union_all(sees)) < CLOSE
    lat, lon = w.frame.latlon(at[:, 0], at[:, 1])
    for a, b, km in REBUILT:
        yes &= np.hypot((lon - b) * np.cos(np.radians(a)), lat - a) * 111.2 > km
    return yes


def height(p: dict) -> float | None:
    return p.get("height") or (p["num_floors"] * 3.2 + .6 if p.get("num_floors") else None)


def doubted(w, polys: np.ndarray, at: np.ndarray, area: np.ndarray, told: np.ndarray, center: np.ndarray) -> np.ndarray:
    """Houses of an old center that a register gives one floor and that can't be so low: a wide front on a street where those about it have four. (In
    Prague that is every fourth house of the Old Town.) A yard behind them may well have one."""
    out = np.zeros(len(at), bool)
    q = np.flatnonzero(center & (told == 1) & (area > 90))
    streets = [f.geom for f in w.data["near"].get("segment", ()) if f.props.get("subtype") == "road" and f.props.get("class") in STREETS and not f.props.get("is_tunnel")]
    k = np.flatnonzero(told > 0)
    if not len(q) or not streets:
        return out
    q = q[np.unique(shapely.STRtree(streets).query(polys[q], predicate="dwithin", distance=9)[0])]
    tree = cKDTree(at[k])
    for i in q:
        r = told[k[tree.query_ball_point(at[i], 80)]]
        out[i] = len(r) >= 6 and np.quantile(r, .6) >= 3
    return out


def neighbours(at: np.ndarray, area: np.ndarray, told: np.ndarray, high: np.ndarray, which: np.ndarray, seeds) -> np.ndarray:
    """Floors of the houses `which`, of which nobody knows them: those of a house of about its size close by, drawn from all that are known, or nan
    where fewer than six are. Floors that somebody counted (`told`) go before heights (`high`), which are mapped for wings and yards as well."""
    out = np.full(len(at), np.nan)
    for know, floors in ((np.isfinite(told), told), (np.isfinite(high), np.round((high - .6) / 3.3))):
        k = np.flatnonzero(know & (floors >= 1) & (floors < 10) & (area > SHED))
        todo = np.flatnonzero(which & np.isnan(out) & (area > SHED))
        if len(k) < 6 or not len(todo):
            continue
        tree = cKDTree(at[k])
        for i in todo:
            q = k[tree.query_ball_point(at[i], AROUND)]
            q = q[np.abs(np.log(area[q] / area[i])) < 1.1]
            if len(q) >= 6:
                out[i] = floors[q[int(np.random.default_rng(seeds[i]).integers(len(q)))]]
    return out
