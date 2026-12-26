"""Walls that hold the ground up in a town: the quays of a river, the street above a street, the square cut into a hill.

A survey with a point every metre or finer has them, but a height field makes a wall into a slope as wide as its cells are, and a river bed cut beside it makes
that worse. So the steps are found in the survey as it came, their line is drawn between the high ground and the low, both are carried
level up to that line, and a wall of the country's stone stands on it. Where the survey is too coarse to see a step, a river that runs through dense
town has one wall along its mapped bank, up to the height of the streets behind.
"""

from __future__ import annotations

import math
import re
from dataclasses import replace

import numpy as np
import shapely
import shapely.ops
from . import nd as ndimage

from . import bridges, quays, surface, water
from .raster import Grid

LEAST = 1.2  # metres a step must drop to be a wall
OUT = 6.0  # metres: how far out in the water, by the map, the survey may still have the wall of the bank
RAIL = 2.4  # over which people are kept from falling
REACH = 3  # cells over which a survey smears a wall
PIECE = 14.0
DRIVEN = ("motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified")


def _disk(r: float) -> np.ndarray:
    k = int(r)
    y, x = np.mgrid[-k:k + 1, -k:k + 1]
    return np.hypot(x, y) <= r + .3


def built(roofs: np.ndarray, wet: np.ndarray | None, cell: float, wides=(140, 320)) -> np.ndarray:
    """How much of the land round each cell lies under roofs. A great square is no sign of open country, and nor is a river, or the lawns before a palace with the city
    on every side of them: by the Eiffel Tower the walls of the Seine were missing."""
    share = np.zeros(roofs.shape, np.float32)
    for wide in (*wides, 900):
        k = int(wide / cell) | 1
        q = ndimage.uniform_filter(roofs.astype(np.float32), k)
        q = q if wet is None else q / np.maximum(1 - ndimage.uniform_filter(wet.astype(np.float32), k), .25)
        share = np.maximum(share, q * (1.3 if wide == 900 else 1))
    return share


def _town(w, g) -> tuple[np.ndarray, np.ndarray]:
    """Cells of built-up town, and the ground under houses."""
    near = w.data["near"]
    houses = [f.geom for f in near.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    roofs = surface.rasterize([(q, 1) for q in houses], g) > 0
    wet = w.data["wet"].get(0) if w.data.get("wet") else None
    share = built(roofs, wet, g.cell)
    made = [(f.geom.buffer(surface.width_of(f) / 2 + 5), 1) for f in near.get("segment", []) if f.props.get("subtype") == "road" and not surface.raised(f) and f.props.get("class") not in ("track", "path", None)]
    made += [(f.geom.buffer(5), 1) for f in near.get("land_use", []) if f.props.get("class") in ("pedestrian", "plaza") and f.geom.area > 0]
    by = ndimage.binary_dilation(roofs, iterations=int(6 / g.cell)) | (surface.rasterize(made, g) > 0)
    if wet is not None and wet.any():
        by |= ndimage.distance_transform_edt(~wet) * g.cell < 40
    town = (share > .16) & by
    from . import eastern
    if (ward := eastern.wards(w)) is not None:  # nobody lives in a castle of Japan, but every step of its hill is a wall
        town |= surface.rasterize([(ward, 1)], g) > 0
    return town, roofs


GREENS = ("park", "grass", "garden", "recreation_ground", "cemetery", "meadow", "golf_course", "nature_reserve", "grassland", "wood", "forest", "scrub", "village_green", "pitch", "playground", "farmland")


def _hard(w, g, shape) -> np.ndarray:
    """Where a town's ground is built over and nobody mapped a green. Paving isn't laid on a slope that nobody could stand on: where a survey has one, it smeared a wall over some metres
    (beside the street behind Tower Bridge flagstones ran down two metres like a dune)."""
    cover = (w.data.get("covers") or [None])[0]
    if cover is None or cover.shape[0] < shape[0]:
        return np.zeros(shape, bool)
    n = cover.shape[0] // shape[0]
    hard = cover[n // 2::n, n // 2::n][:shape[0], :shape[1]] == 50
    green = [(f.geom, 1) for q in ("land_use", "land") for f in w.data["near"].get(q, []) if f.props.get("class") in GREENS and f.geom.area > 0]
    return hard & (surface.rasterize(green, g) == 0) if green else hard


def _surveyed(w, g, town, roofs, survey) -> tuple[np.ndarray, np.ndarray]:
    """Height over the middle of the nearest step, and where a step is, from a survey fine enough to have it."""
    S = survey.astype(np.float32)
    f = ndimage.gaussian_filter(S, .6)
    s = np.hypot(*np.gradient(f, g.cell))
    foot = _disk(REACH)
    lo, hi = ndimage.minimum_filter(f, footprint=foot), ndimage.maximum_filter(f, footprint=foot)
    step, weak = (hi - lo > LEAST) & (s > .8), (hi - lo > .8 * LEAST) & (s > .42)
    flat = ndimage.uniform_filter((s < .22).astype(np.float32), 21)  # between a wall's top and its foot there is somewhere to stand
    from . import eastern
    enough = np.float32(.26) if (ward := eastern.wards(w)) is None else np.where(surface.rasterize([(ward, 1)], g) > 0, np.float32(.08), np.float32(.26))  # (a castle's banks rise straight out of the moat to a narrow rim)
    ok = (flat > enough) & town & ~ndimage.binary_dilation(roofs, iterations=1)
    wet = w.data["wet"].get(0) if w.data.get("wet") else None
    if wet is not None and wet.any():  # by the water the survey's own surface hides the wall's foot
        step |= weak & (ndimage.distance_transform_edt(~wet) * g.cell < 5)
    step |= weak & (hi - lo > LEAST) & _hard(w, g, S.shape)
    step = ndimage.binary_propagation(step & ok, np.ones((3, 3)), mask=weak & ok)
    step = ndimage.binary_closing(step, np.ones((3, 3)))
    lab, n = ndimage.label(step, np.ones((3, 3)))
    if n:
        long = np.array([0] + [math.hypot(*(b.stop - b.start for b in q)) for q in ndimage.find_objects(lab)])[lab] * g.cell
        step = long > 9
    # the middle of the drop, carried smoothly along it
    mid = np.where(step, (lo + hi) / 2, 0)
    k = ndimage.gaussian_filter(step.astype(np.float32), 2)
    mid = np.where(k > 1e-3, ndimage.gaussian_filter(mid.astype(np.float32), 2) / np.maximum(k, 1e-3), f)
    return f - mid, step


LANE = 14.0  # metres: how broad a stream between houses may be that has walls like a canal


def _lanes(w) -> list:
    """The mill streams and small rivers. Where houses stand along one it has no more of a shore than a canal, whatever the map calls it: Colmar's Lauch was drawn from wall to wall,
    and half of it was left for a beach of cobbles."""
    return [f.geom for f in w.data["near"].get("water", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.props.get("subtype") in ("stream", "river")
            and 2 * f.geom.area < LANE * f.geom.length and f.geom.area > 60]


def _mapped(w, g, town, wet=None, by=None, port=None) -> tuple[np.ndarray, np.ndarray]:
    """The same from the map alone, where a river, canal or dock runs between houses; or from the water as it lies (`wet`).
    `by`: where a park has a walk along the water, and so an edge of stone."""
    water, sorts = w.data["near"].get("water", []), ("river", "canal", "human_made")
    # many a canal is drawn as plain water, with the canal itself a line down its middle
    runs = shapely.union_all([f.geom for f in water if f.geom.geom_type in ("LineString", "MultiLineString") and f.props.get("subtype") in sorts])
    shapes = [f.geom for f in water if f.geom.geom_type in ("Polygon", "MultiPolygon") and (
        f.props.get("subtype") in sorts or f.props.get("subtype") == "water" and f.geom.intersection(runs).length > max(8, .5 * math.sqrt(f.geom.area)))] + _lanes(w)
    # a lake's shore shelves, but not where somebody built out into it: a pier, or a promenade along the front
    lakes = [f.geom for f in water if f.props.get("subtype") in ("lake", "water", "reservoir") and f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 2e4] if wet is not None else []
    built = [(f.geom.buffer(1), 1) for k in ("land_use", "infrastructure") for f in w.data["near"].get(k, []) if f.props.get("class") in ("pedestrian", "plaza", "pier", "quay") and f.geom.area > 0]
    front = np.zeros((g.n, g.n), bool)
    if lakes and built:
        front = (surface.rasterize([(q, 1) for q in lakes], g) > 0) & ndimage.binary_dilation(surface.rasterize(built, g) > 0, iterations=max(1, round(6 / g.cell)))
    # (and where the sea, or a lake, comes up to a harbour's quays)
    sea = w.data["wet"][0] & (ndimage.distance_transform_edt(~port) * g.cell < 30) if port is not None and port.any() else None
    if not shapes and not front.any() and sea is None:
        return np.ones((g.n, g.n), np.float32), np.zeros((g.n, g.n), bool)
    mapped = (surface.rasterize([(q, 1) for q in shapes], g) > 0 if shapes else np.zeros_like(front)) | front
    river = mapped
    if sea is not None:
        mapped = mapped | sea
    wet = mapped if wet is None else ndimage.gaussian_filter((wet & ndimage.binary_dilation(mapped, iterations=3)).astype(np.float32), 1.2) > .5
    d = (ndimage.distance_transform_edt(~wet) - ndimage.distance_transform_edt(wet)) * g.cell
    d = d - np.sign(d) * g.cell / 2
    green = [(f.geom, 1) for k in ("land_use", "land") for f in w.data["near"].get(k, []) if f.geom.area > 0 and f.props.get("class") in ("park", "grass", "wood", "forest", "scrub", "wetland", "beach", "sand", "garden", "meadow", "farmland")]
    soft = surface.rasterize(green, g) > 0 if green else np.zeros_like(wet)
    if by is not None:
        soft &= ~by
    step = (np.abs(d) < 2.5) & (ndimage.uniform_filter(town.astype(np.float32), 15) > .30) & (ndimage.uniform_filter(soft.astype(np.float32), 9) < .35)
    if sea is not None:
        step &= port | ndimage.binary_dilation(river, iterations=max(1, round(3 / g.cell))) & ~ndimage.binary_dilation(sea, iterations=max(1, round(3 / g.cell)))
    return d.astype(np.float32), step


def _fronted(w, g, roofs: np.ndarray, r: int = 0, wet: np.ndarray | None = None) -> np.ndarray:
    """Where a broad river's bank is a wall, as far as a map can tell: before a dense town whose houses or streets stand at the very edge of the water, or where a quay is
    mapped. Elsewhere the bank of a great river is earth, as steep as it must be, with gardens and trees on it. (Luang Prabang had eight metres of concrete along the Mekong
    and the Nam Khan. A coarse survey can't show which it is; a canal or a narrow river between houses has its walls all the same.)"""
    near, wet = w.data["near" if r == 0 else "mid"], (w.data.get("wet") or {}).get(r) if wet is None else wet
    if wet is None or not wet.any():
        return np.ones((g.n, g.n), bool)
    if len(sea := w.data.get("water_sea") or []) > r and sea[r] is not None:  # (a sea front is another matter)
        wet = wet & ~sea[r]
    broad = ndimage.distance_transform_edt(wet) * g.cell > 22
    broad = ndimage.distance_transform_edt(~broad) * g.cell < 34 + g.cell if broad.any() else broad
    streets = [(f.geom.buffer(surface.width_of(f) / 2 + 1), 1) for f in near.get("segment", []) if f.props.get("subtype") == "road" and not surface.raised(f) and f.props.get("class") not in ("track", "path", "footway", "steps", "cycleway", None)]
    laid = [(f.geom.buffer(8), 1) for k in ("infrastructure", "land_use") for f in near.get(k, []) if f.props.get("class") in ("quay", "retaining_wall", "pedestrian", "plaza")]
    edge = roofs | (surface.rasterize(streets, g) > 0) if streets else roofs
    edge = ndimage.uniform_filter((ndimage.distance_transform_edt(~edge) * g.cell < max(9, 1.5 * g.cell)).astype(np.float32), int(50 / g.cell) | 1) > .42 if edge.any() else edge
    return ~broad | edge & (built(roofs, wet, g.cell) > .27) | (surface.rasterize(laid, g) > 0 if laid else np.zeros_like(broad))


def _among(town: np.ndarray, g) -> np.ndarray:
    """Where a third and more of the ground some way round is town."""
    return ndimage.uniform_filter(town.astype(np.float32), 2 * int(14 / g.cell) + 1) > .3


def _dug(w, g, town: np.ndarray) -> np.ndarray | None:
    """Where a canal's edge runs through dense town. However low its streets lie over the water it has walls from end to end: Amsterdam's stand a metre high, which was less than a step
    had to be to count, and every other stretch of the Keizersgracht was a grassy bank with a bed of pebbles."""
    water = w.data["near"].get("water", [])
    lines = [f.geom for f in water if f.geom.geom_type in ("LineString", "MultiLineString") and f.props.get("subtype") == "canal"]
    own = shapely.union_all(lines) if lines else None
    shapes = [f.geom for f in water if f.geom.geom_type in ("Polygon", "MultiPolygon") and (
        f.props.get("subtype") == "canal" or own is not None and f.props.get("subtype") in ("water", "human_made", "river") and f.geom.intersection(own).length > max(8, .5 * math.sqrt(f.geom.area)))]
    small = _lanes(w)
    lane = (surface.rasterize([(q, 1) for q in small], g) > 0) & _among(town, g) if small else np.zeros((g.n, g.n), bool)
    if not shapes:
        return lane if lane.any() else None
    return (surface.rasterize([(q, 1) for q in shapes], g) > 0) | lane


def _brim(w, g, dug: np.ndarray, town: np.ndarray) -> None:
    """Such a canal has no shore: its water goes from wall to wall, as the map draws it. (A river's bank had been laid within it, and houseboats and trees seen from the air had helped:
    of the Prinsengracht's breadth a third was beach, and its walls stood dry behind it.)"""
    wet = w.data["wet"][0]
    far, (i, j) = ndimage.distance_transform_edt(~wet, return_indices=True)
    more = dug & ~wet & (far * g.cell < 9) & _among(town, g)
    for q in ("decked", "docked"):
        if w.data.get(q) is not None:
            more &= ~ndimage.binary_dilation(w.data[q], iterations=max(1, round(2 / g.cell)))
    if not more.any():
        return
    level = w.data["water_level"][0][i, j]
    w.data["wet"][0] = wet | more
    water.flooded(w, more)
    w.data["water_level"][0] = np.where(more, level, w.data["water_level"][0]).astype(np.float32)
    w.ground[0] = np.where(more, np.minimum(w.ground[0], level - 1.2), w.ground[0]).astype(np.float32)


WALKS = ("footway", "path", "pedestrian", "cycleway", "steps", "living_street", "service")


def _berges(w, g, wet, level) -> np.ndarray | None:
    """The walks at the foot of a river's walls, which a map that draws the river from wall to wall leaves under water."""
    if (dock := w.data.get("docked")) is not None:  # under a house that stands in the water there is none: what the map draws there lies on its roof
        wet = wet & ~dock
    dry = ndimage.distance_transform_edt(wet) * g.cell  # how far out in the water
    walks = []
    for f in w.data["near"].get("segment", []):
        if f.props.get("class") not in WALKS or f.geom.geom_type != "LineString" or surface.raised(f) or f.geom.length < 10:
            continue
        n = int(f.geom.length / 2) + 2
        p = shapely.get_coordinates(shapely.line_interpolate_point(f.geom, np.linspace(0, f.geom.length, n)))
        d = g.sample(dry, *p.T)
        out = d > 0
        if out.sum() < 5 or np.quantile(d[out], .9) > 9:  # that is a ferry, or a bridge nobody marked
            continue
        walks.append((f.geom.buffer(max(surface.width_of(f) / 2, 1.2) + .6), 1))
    if not walks:
        return None
    m = surface.rasterize(walks, g) > 0
    # and what is left between them and the bank
    m = ndimage.binary_closing(m | ~wet, np.ones((3, 3)), iterations=3) & wet & (ndimage.distance_transform_edt(~m) * g.cell < 4)
    return m if m.any() else None


def _low_quays(w, g, wet, level, survey) -> np.ndarray | None:
    """A quay at the water's side, under the wall of the street: a shelf four or five metres broad that the survey has, a step or two over the river, with a walk of the map along it. The great wall
    behind took all of the slope down to the river for its own, and the shelf was dug out to the river's bed (by Notre-Dame a kilometre of promenades ran under water)."""
    off = ndimage.distance_transform_edt(~wet) * g.cell
    over, r = survey - level, lambda m: 2 * int(m / g.cell) + 1
    low = ~wet & (off < 10) & (over > .7) & (over < 3.6) & (ndimage.maximum_filter(np.where(wet, -1e4, survey), r(8)) > survey + 2)
    if not low.any():
        return None
    ways = []
    for f in w.data["near"].get("segment", []):
        if f.props.get("class") not in WALKS or f.geom.geom_type != "LineString" or surface.raised(f) or f.geom.length < 12:
            continue
        at = np.linspace(0, f.geom.length, int(f.geom.length) + 1)
        r_, c = (np.rint(q).astype(int) for q in g.rc(*shapely.get_coordinates(shapely.line_interpolate_point(f.geom, at)).T))
        there = (r_ >= 0) & (c >= 0) & (r_ < g.n) & (c < g.n)
        r_, c = r_.clip(0, g.n - 1), c.clip(0, g.n - 1)
        runs = ndimage.binary_closing(np.pad(there & low[r_, c], 4), iterations=3)[4:-4]
        for a, b in zip(*(np.flatnonzero(np.diff(np.r_[0, runs.astype(int), 0]) == q) for q in (1, -1))):
            up = over[r_[a:b], c[a:b]]
            # (it is level along its length: not the ramp that carts went down by)
            if b - a >= 12 and np.ptp(np.percentile(up, [15, 85])) < 2 and abs(np.polyfit(at[a:b], up, 1)[0]) < .05:
                ways.append((shapely.ops.substring(f.geom, at[a], at[b - 1]).buffer(max(surface.width_of(f) / 2, 1.2) + .6), 1))
    if not ways:
        return None
    on = (surface.rasterize(ways, g) > 0) & ~wet & (off < 10) & (over < 3.6)
    from . import things as told
    on &= ~ndimage.binary_dilation(told.walks(w), iterations=max(round(3 / g.cell), 1))  # (one that a thing lays has an edge of its own)
    m = ndimage.binary_closing(on & low, np.ones((3, 3)), iterations=2) & on
    m |= low & (ndimage.distance_transform_edt(~m) * g.cell < 3)  # as far as the shelf goes
    m |= ndimage.binary_closing(m | wet, np.ones((3, 3)), iterations=3) & ~wet & (over < 3.6) & (ndimage.distance_transform_edt(~m) * g.cell < 3)  # and on to the water, over an edge that the survey has washed off
    lab, n = ndimage.label(m, np.ones((3, 3)))
    if n:
        m &= np.r_[False, ndimage.sum_labels(m, lab, np.arange(1, n + 1)) * g.cell**2 >= 60][lab]
    return m if m.any() else None


def _walked(g, walk: np.ndarray, level: np.ndarray, survey: np.ndarray) -> np.ndarray:
    """How high such a walk lies: as the survey has it, which sees the bank's own promenade where a map only draws the river too wide (Tower Bridge's lay two metres
    down in a ditch of rubble before its own pavement). Where that has nothing but water, a step over the water."""
    from scipy.spatial import cKDTree
    r, c = np.nonzero(walk)
    over = survey[r, c] - level[r, c]
    at = np.column_stack([r, c]) * g.cell
    near = min(80, len(at))
    far, i = cKDTree(at).query(at, k=near)
    seen = np.where((far < 8) & (over[i] > .9), over[i], np.nan).reshape(len(at), near)
    dry = np.isfinite(seen).sum(1) > .25 * (far < 8).reshape(seen.shape).sum(1)  # (the outer half of a walk is water in a survey)
    up = np.full(walk.shape, 1.35)
    up[r[dry], c[dry]] = np.nanmedian(seen[dry], axis=1)
    on = ndimage.gaussian_filter(walk.astype(np.float64), 2)
    y = level + ndimage.gaussian_filter(np.where(walk, up, 0), 2) / np.maximum(on, 1e-3)
    i, j = ndimage.distance_transform_edt(~walk, return_distances=False, return_indices=True)
    return y[i, j].astype(np.float32)  # (beside it as on it: its wall takes its height from there)


def _driven(w, g) -> np.ndarray:
    """Where cars go. A survey may hold the step of an old underpass, or of a bridge's landing, but no wall crosses a carriageway."""
    ways = [f for f in w.data["near"].get("segment", []) if f.props.get("subtype") == "road" and f.props.get("class") in DRIVEN and not surface.raised(f)]
    return surface.rasterize([(f.geom.buffer(max(surface.width_of(f) / 2 - .5, 1.5), cap_style="flat"), 1) for f in ways], g) > 0


def _between(w, g, D: np.ndarray) -> np.ndarray:
    """Where a step may stand in what the map takes for a carriageway after all: it runs along the street and not across it, well off its middle. A map gives streets a round breadth, and where two run
    side by side at two heights, a quay's lower road and the street above it, those overlap: with no wall between them the tar hung down the bank like a cloth."""
    from scipy.spatial import cKDTree
    out = np.zeros(D.shape, bool)
    P, T, H = [], [], []
    for f in w.data["near"].get("segment", []):
        if f.props.get("subtype") != "road" or f.props.get("class") not in DRIVEN or surface.raised(f) or f.geom.geom_type != "LineString" or f.geom.length < 4:
            continue
        c = shapely.get_coordinates(shapely.line_interpolate_point(f.geom, np.arange(.5, f.geom.length, 1.0)))[:, :2]
        t = np.gradient(c, axis=0)
        P.append(c), T.append(t / np.maximum(np.hypot(*t.T), 1e-6)[:, None]), H.append(np.full(len(c), surface.width_of(f) / 2))
    r, c = np.nonzero(_driven(w, g))
    if not P or not len(r):
        return out
    P, T, H = (np.concatenate(q) for q in (P, T, H))
    v, u = np.gradient(ndimage.gaussian_filter(D.astype(np.float32), 1.5), g.cell)
    u, v = u[r, c], v[r, c]
    x, z = g.cx - g.half + (c + .5) * g.cell, g.cz - g.half + (r + .5) * g.cell
    d, i = cKDTree(P).query(np.column_stack([x, z]), workers=-1)
    along = np.abs(u * T[i, 0] + v * T[i, 1]) < .4 * np.maximum(np.hypot(u, v), 1e-6)
    out[r, c] = along & (d > np.maximum(2.2, .5 * H[i]))
    return out


def _lines(D: np.ndarray, step: np.ndarray, g) -> list[np.ndarray]:
    """Where D crosses nought on a step, as smooth lines in world metres with the high ground on their left."""
    import contourpy
    x = g.cx - g.half + (np.arange(g.n) + .5) * g.cell
    z = g.cz - g.half + (np.arange(g.n) + .5) * g.cell
    near = ndimage.binary_dilation(step, iterations=1)
    out = []
    for q in contourpy.contour_generator(x, z, np.ma.masked_array(D, ~near)).lines(0.0):
        if len(q) < 6:
            continue
        L = np.hypot(*np.diff(q, axis=0).T).sum()
        if L < 7:
            continue
        shut = np.hypot(*(q[0] - q[-1])) < .01
        if np.hypot(*np.ptp(q, axis=0)) < (34 if shut else max(6, min(L / 2.6, 40))):  # a light well or a heap, not a wall that holds up a street (a long quay may well turn back)
            continue
        s = np.column_stack([ndimage.gaussian_filter1d(q[:, i], 2.2, mode="wrap" if shut else "nearest") for i in (0, 1)])
        s[0], s[-1] = (s[0], s[0]) if shut else (q[0], q[-1])
        ln = shapely.LineString(s).simplify(.22)
        c = np.asarray(ln.coords)
        # which side is up
        m, m2 = ln.interpolate(.5, normalized=True), ln.interpolate(ln.length * .5 + .5)
        t = np.array([m2.x - m.x, m2.y - m.y]) / max(math.hypot(m2.x - m.x, m2.y - m.y), 1e-6)
        n = np.array([t[1], -t[0]])
        if g.sample(D, np.array([m.x + n[0]]), np.array([m.y + n[1]]))[0] < g.sample(D, np.array([m.x - n[0]]), np.array([m.y - n[1]]))[0]:
            c = c[::-1]
        out.append(c)
    return out


def _sides(lines, S: np.ndarray, G: np.ndarray, wet: np.ndarray, level: np.ndarray, g, hard: np.ndarray | None = None) -> dict:
    """Every half metre along the walls: where, the height of the ground at the top and at the foot, how far from the line each of them
    begins, and whether the foot is under water. The survey smears a wall over a metre or three: level ground begins where the slope ends, and where it is `hard`, paved by
    people, that is nearly flat."""
    reach = np.arange(1.0, 5.1, .5)
    P, N, Y1, Y0, D1, D0, U, at = [], [], [], [], [], [], [], [0]
    for c in lines:
        ln = shapely.LineString(c)
        n = max(3, int(ln.length / .5) + 1)
        p = shapely.get_coordinates(shapely.line_interpolate_point(ln, np.linspace(0, ln.length, n)))
        t = ndimage.gaussian_filter1d(np.gradient(p, axis=0), 2, axis=0, mode="nearest")
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        up = np.column_stack([t[:, 1], -t[:, 0]])
        side = []
        for q in (up, -up):
            x, z = p[:, :1] + q[:, :1] * reach, p[:, 1:] + q[:, 1:] * reach
            h = g.sample(S, x, z)
            slope = np.abs(np.gradient(h, .5, axis=1))
            calm = slope < (.35 if hard is None else np.where(g.sample(hard.astype(np.float32), x, z) > .5, .15, .35))
            first = np.where(calm.any(1), calm.argmax(1), slope.argmin(1))
            smooth = lambda v, k: ndimage.gaussian_filter1d(ndimage.median_filter(v.astype(float), 9, mode="nearest"), k, mode="nearest")
            y, d = smooth(h[np.arange(n), first], 3), smooth(reach[first], 3)
            side.append((y, d))
        foot = p - up * (side[1][1] + .8)[:, None]
        # (the river as mapped begins a step or two out from the wall that a survey smears)
        by = [p - up * (side[1][1] + q)[:, None] for q in (.8, 2.3)]
        under = np.maximum(*(g.sample(wet.astype(np.float32), *q.T) for q in by)) > .5
        under &= (g.sample(wet.astype(np.float32), *foot.T) > .5) | (side[1][0] < g.sample(level, *foot.T) + 1.2)
        under = ndimage.median_filter(under.astype(np.uint8), 9, mode="nearest") > 0
        bed = np.where(under, np.minimum(g.sample(G, *(p - up * 3.5).T), g.sample(level, *foot.T) - 1.2), side[1][0])
        P.append(p); N.append(up); Y1.append(side[0][0]); D1.append(side[0][1]); D0.append(side[1][1]); U.append(under)
        Y0.append(ndimage.gaussian_filter1d(bed, 1.5, mode="nearest"))
        at.append(at[-1] + n)
    return dict(lines=lines, at=at, p=np.vstack(P), up=np.vstack(N), top=np.concatenate(Y1), foot=np.concatenate(Y0), back=np.concatenate(D1), out=np.concatenate(D0), under=np.concatenate(U))


def _signed(lines, g, reach: float) -> tuple[np.ndarray, np.ndarray]:
    """For the cells within reach of a wall: metres from its line, more than nought on the high side; and which those are."""
    out = np.zeros((g.n, g.n), np.float32)
    x, z = g.centres()
    m = surface.rasterize([(shapely.LineString(c).buffer(reach), 1) for c in lines], g) > 0
    if not m.any():
        return out, m
    a = np.vstack([c[:-1] for c in lines])
    b = np.vstack([c[1:] for c in lines])
    tree = shapely.STRtree(shapely.linestrings(np.stack([a, b], 1)))
    px, pz = x[m], z[m]
    at, dist = tree.query_nearest(shapely.points(px, pz), return_distance=True, all_matches=True)
    # at a corner two pieces are as near: the one the point lies squarest to decides
    A, B = a[at[1]], b[at[1]]
    t = B - A
    cr = t[:, 0] * (pz[at[0]] - A[:, 1]) - t[:, 1] * (px[at[0]] - A[:, 0])
    square = np.abs(cr) / np.hypot(*t.T)
    order = np.lexsort((square, at[0]))
    last = np.r_[at[0][order][1:] != at[0][order][:-1], True]
    k = order[last]
    v = np.zeros(len(px), np.float32)
    v[at[0][k]] = np.where(cr[k] < 0, dist[k], -dist[k])
    out[m] = v
    return out, m


def _flood(w, g):
    """How high the water stands, carried on to the land beside it; None without water."""
    wet = w.data["wet"].get(0) if w.data.get("wet") else None
    if wet is None or not wet.any() or not w.data.get("water_level") or w.data["water_level"][0] is None:
        return None
    i, j = ndimage.distance_transform_edt(~wet, return_distances=False, return_indices=True)
    return w.data["water_level"][0][i, j]


def _dry(w, land) -> None:
    """Take these cells out of the water."""
    w.data["wet"][0] = w.data["wet"][0] & ~land
    for q in ("water_wet", "water_sea"):
        if w.data.get(q) and w.data[q][0] is not None:
            w.data[q][0] = w.data[q][0] & ~land


def _crag(w, g, k: dict, survey: np.ndarray) -> np.ndarray:
    """Which of these walls are a cliff's own ledges: as high as a house, with the slope going on up behind them and nothing on top that anybody built them for."""
    near = w.data["near"]
    lines = [f for f in near.get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f)]
    firm = [(f.geom, 1) for f in near.get("building", []) + [q for q in near.get("land_use", []) if q.props.get("class") in ("pedestrian", "plaza")] if f.geom.area > 0]
    drawn = lambda some: surface.rasterize(some, g).astype(np.float32) if some else np.zeros((g.n, g.n), np.float32)
    use = drawn([(f.geom.buffer(1.5), 1) for f in lines] + firm)
    kept = drawn([(f.geom.buffer(3), 1) for f in lines if f.props.get("class") not in ("path", "footway", "track", "bridleway")] + firm)
    back = lambda a, q: g.sample(a, *(k["p"] + k["up"] * q).T)
    out = np.zeros(len(k["p"]), bool)
    for a, b in zip(k["at"], k["at"][1:]):
        s = slice(a, b)
        walked = np.max([back(use, q)[s] for q in (1, 2, 3.5, 5, 7)], 0) > .5
        out[s] = np.median(k["top"][s] - k["foot"][s]) > 5 and np.median(back(survey, 11)[s] - k["top"][s]) > 3.5 and walked.mean() < .3
        # nor did anybody wall the brink of a sea cliff for a footpath's sake: under its foot it falls as far again (Étretat had arches there, forty metres up in the chalk)
        falls = k["foot"][s] - np.minimum(back(survey, -9)[s], back(survey, -15)[s])
        out[s] |= np.median(k["top"][s] - k["foot"][s]) > 3 and np.median(falls) > 9 and np.max([back(kept, q)[s] for q in (1, 2, 3.5, 5, 7)], 0).mean() < .15
    return out


def _trodden(w, g) -> np.ndarray:
    """Cells of the walks and squares of the map."""
    near = w.data["near"]
    on = [(f.geom.buffer(max(surface.width_of(f) / 2, 1)), 1) for f in near.get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("class") in WALKS and not surface.raised(f)]
    on += [(f.geom, 1) for f in near.get("land_use", []) if f.props.get("class") in ("pedestrian", "plaza") and f.geom.area > 0]
    return surface.rasterize(on, g) > 0 if on else np.zeros((g.n, g.n), bool)


def _past_its_pavement(w, k: dict, lines: list) -> None:
    """The map's pavement beside a street that a wall holds up lay half over the wall, and came down before it as slabs that lean on its foot."""
    segs = [f for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f)]
    walks = [f.geom.buffer(max(surface.width_of(f) / 2, .9) + .2) for f in segs if f.props.get("subclass") == "sidewalk"]
    streets = [f.geom.buffer(surface.width_of(f) / 2) for f in segs if f.props.get("class") in surface.CARRIAGE]
    if not walks or not streets:
        return
    walk, street = shapely.STRtree(walks), shapely.STRtree(streets)

    def on(tree, d):  # which of the places d metres out from the walls (behind them, where that is less than nought) lie on one of those
        q = shapely.points((k["p"][None] - k["up"][None] * np.asarray(d)[:, None, None]).reshape(-1, 2))
        got = np.zeros(len(q), bool)
        got[tree.query(q, predicate="intersects")[0]] = True
        return got.reshape(len(d), -1)
    way = np.arange(0, 2.7, .3)
    far = np.arange(2.0, 8.1, 1.5)
    held = ~k["under"] & k["good"] & on(street, -far).any(0) & ~on(street, far).any(0)
    trod = on(walk, way)
    out = np.where(held & trod.any(0), way[len(way) - 1 - trod[::-1].argmax(0)], 0)
    for n, (a, b) in enumerate(zip(k["at"], k["at"][1:])):
        if b - a < 8 or (o := ndimage.gaussian_filter1d(ndimage.median_filter(out[a:b], 9, mode="nearest"), 3, mode="nearest")).max() < .3:
            continue
        k["p"][a:b] -= k["up"][a:b] * o[:, None]
        k["back"][a:b] = np.maximum(k["back"][a:b] + o, 1)
        k["out"][a:b] = np.maximum(k["out"][a:b] - o, 1)
        lines[n] = shapely.get_coordinates(shapely.LineString(k["p"][a:b]).simplify(.05))
    k["lines"] = lines


def _outside(w, k: dict) -> list[np.ndarray]:
    """A quay stands where the map draws the water's edge, or else on the water's side of the walk that runs along it. A survey smears the drop, and the middle of the smear wavers about and
    lies under the walk: the wall is moved from there by three metres at most. So does the wall that holds up a street, on the far side of its pavement. Returns the lines of all walls."""
    near, lines = w.data["near"], list(k["lines"])
    _past_its_pavement(w, k, lines)
    walks = [f.geom.buffer(max(surface.width_of(f) / 2, .9) + .35) for f in near.get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("class") in WALKS and not surface.raised(f)]
    water = [f.geom for f in near.get("water", []) if f.geom.area > 400] + ([w.data["shore"]] if w.data.get("shore") is not None else [])
    if not k["under"].any() or not (walks or water):
        return lines
    x0, z0, x1, z1 = shapely.MultiPoint(k["p"]).bounds
    about = shapely.box(x0 - 20, z0 - 20, x1 + 20, z1 + 20)
    walk, sea = (shapely.union_all([shapely.make_valid(q).intersection(about) for q in v]) if v else shapely.Polygon() for v in (walks, water))
    shapely.prepare(walk), shapely.prepare(sea)
    way = np.arange(-1.6, 3.3, .2)
    for n, (a, b) in enumerate(zip(k["at"], k["at"][1:])):
        if k["under"][a:b].mean() < .6 or b - a < 8:
            continue
        p, up, m = k["p"][a:b], k["up"][a:b], b - a
        at = p[None] - up[None] * way[:, None, None]
        wet, trod = (shapely.contains_xy(q, at[..., 0], at[..., 1]) for q in (sea, walk))
        edge = np.where(~wet[0] & wet.any(0), way[wet.argmax(0)], np.nan)
        kept = np.where(trod.any(0), way[len(way) - 1 - trod[::-1].argmax(0)], 0).clip(0)  # the farthest place out that still lies on the walk
        known = np.isfinite(edge)
        out = np.interp(np.arange(m), np.flatnonzero(known), edge[known]) if known.mean() > .6 else ndimage.median_filter(kept, 7, mode="nearest")
        out = np.maximum(out, kept)
        if np.abs(out).max() < .3:
            continue
        out = ndimage.gaussian_filter1d(out, 2.5, mode="nearest").clip(-1.6, 3)
        k["p"][a:b] = p - up * out[:, None]
        k["back"][a:b] = np.maximum(k["back"][a:b] + out, 1)
        k["out"][a:b] = np.maximum(k["out"][a:b] - out, 1)
        lines[n] = shapely.get_coordinates(shapely.LineString(k["p"][a:b]).simplify(.05))
    k["lines"] = lines
    return lines


def _deepen(w, g, k: dict, deep: np.ndarray, foot: np.ndarray, land: np.ndarray, level: np.ndarray) -> None:
    """A river that is walled in has no shore: it stands at the wall's foot, over a bed that lies under water from there on. (A bed that rises to the bank's height, as open country
    has it, came out of the water before the wall as a second quay.)"""
    line = np.zeros((g.n, g.n), np.uint8)
    r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(*k["p"].T))
    line[r, c] = 1
    line[r[deep], c[deep]] = 2
    far, (i, j) = ndimage.distance_transform_edt(line == 0, return_indices=True)
    far *= g.cell
    under = (line[i, j] == 2) & ~land
    wet = w.data["wet"][0]
    slot = foot & under & ~wet  # between the wall and where the map has the river begin
    lab, n = ndimage.label(~(wet | slot), np.ones((3, 3)))
    if n:  # and what that leaves of the old bank, a heap of a few steps with water all round it
        ids = np.arange(1, n + 1)
        size, off, high = (np.asarray(f(q, lab, ids)) for f, q in ((ndimage.sum_labels, np.ones_like(far)), (ndimage.maximum, far), (ndimage.maximum, w.ground[0] - level)))
        slot |= np.isin(lab, ids[(size * g.cell**2 < 40) & (off < 10) & (high < 1.6)]) & under
    w.data["wet"][0] = wet = wet | slot
    water.flooded(w, slot)
    if slot.any():
        w.data["water_level"][0] = np.where(slot, level, w.data["water_level"][0]).astype(np.float32)
    bed = under & wet & (far < 14)
    w.ground[0] = np.where(bed, np.minimum(w.ground[0], level - 1.1 - .07 * far), w.ground[0]).astype(np.float32)


def _unwalled(w, g, k: dict, stands: list, ground: np.ndarray, wet: np.ndarray, level: np.ndarray, foot: np.ndarray) -> None:
    """The ground is dug away right behind a wall, which hides it. Where the wall stops short, or a pier is so narrow that the walls of its two sides rounded it off, nothing hides the hole,
    and the water hung over it: there the land comes back as it was. What is as low before
    a wall (`foot`) is under water."""
    now = w.data["wet"].get(0) if w.data.get("wet") else None
    if now is None or not now.any():
        return
    walls = [shapely.LineString(k["p"][i:j]) for i, j in stands if j - i > 1]
    bare, open_ = (surface.rasterize([(q.buffer(m), 1) for q in walls], g) == 0 if walls else np.ones_like(now) for m in (2.4, 5))  # (up to its wall the river has to come)
    back = ~wet & (now & open_ | ~now & bare & (w.ground[0] < level - .3)) & (ground > level) & (w.ground[0] < ground - .3)
    slot = foot & ~now & ~back & (w.ground[0] < level - .3) & ndimage.binary_dilation(now, iterations=3)
    # a landing that the survey found awash: its hollow with no wall about it is under water, and so is the low rim about it (by Westminster it stood in the Thames as a broken ring)
    low, n = ndimage.label(~now & ~back & (w.ground[0] < level - .3) & (ground < level + .3))
    if n:
        size, shut = np.bincount(low.ravel()) * g.cell ** 2, np.bincount(low.ravel(), weights=(~bare).ravel()) > 0
        wetted = np.zeros(n + 1, bool)
        wetted[np.unique(low[ndimage.binary_dilation(now, iterations=max(1, round(3 / g.cell)))])] = True  # (over its rim)
        hollow = (wetted & (size < 160) & ~shut)
        hollow[0] = False
        if (pool := hollow[low]).any():
            rim = ndimage.binary_dilation(pool, np.ones((3, 3)), iterations=max(1, round(2 / g.cell))) & ~now & ~pool & (w.ground[0] < level + .8)
            w.ground[0] = np.where(rim, np.minimum(w.ground[0], level - .8), w.ground[0]).astype(np.float32)
            slot |= pool | rim
    if slot.any():
        w.data["wet"][0] = now = now | slot
        water.flooded(w, slot)
        w.data["water_level"][0] = np.where(slot, level, w.data["water_level"][0]).astype(np.float32)
    if not back.any():
        return
    back |= ndimage.binary_closing(back | ~now & (w.ground[0] > level), iterations=max(1, round(1.5 / g.cell))) & ~wet & ndimage.binary_dilation(back, iterations=max(1, round(3 / g.cell))) & (ground > level)
    w.ground[0] = np.where(back, np.maximum(w.ground[0], ground), w.ground[0]).astype(np.float32)
    _dry(w, back)


def trued(w) -> None:
    """Once every floor is laid. What `sharp` and `moved` put on the ground beside a wall counts from where the ground lay then: a floor that has raised it since stood there twice as high, as a row of
    gray cones behind the railing of the quay (under Trump Tower, on the Chicago River). And where somebody has told of a quay in a town's river, the bank that the survey had before it is gone."""
    from . import things
    g, G, q = w.grids[0], w.ground[0], w.data.get("close")
    if q is not None and q.get("edge") is not None and q.get("beside") is not None:
        on = q["edge"] > .02
        x, z = (np.broadcast_to(a, on.shape)[on] for a in q["grid"].centres())
        q["edge"][on] = np.clip(q["beside"][on] - g.sample(G, x, z), 0, q["edge"][on])
    lines, wet = [q for q in w.data.get("cut") or [] if not q.is_empty], (w.data.get("wet") or {}).get(0)
    if not lines or wet is None or not wet.any() or not _built(w) or (level := _flood(w, g)) is None:
        return
    floor = surface.rasterize([(q, 1) for q in lines], g) > 0
    if not floor.any():
        return
    by, (i, j) = ndimage.distance_transform_edt(~floor, return_indices=True)
    told = surface.rasterize([(q, 1) for q in [*lines, *(w.data.get("told_level") or [])] if not q.is_empty], g) > 0
    roofs = surface.rasterize([(q.geom, 1) for q in w.data["near"].get("building", [])], g) > 0
    shore = (~wet | (G > level - DEEP)) & ~told & ~roofs & ~things.walks(w) & ~_trodden(w, g) & (by * g.cell < SHORE) & (ndimage.distance_transform_edt(~wet) * g.cell < SHORE)
    shore &= (G[i, j] > level + .5) & (G < G[i, j] + 1)
    lab, _ = ndimage.label(shore | wet)
    shore &= np.isin(lab, np.unique(lab[wet]))
    G[shore] = np.minimum(G, level - DEEP)[shore]


def aground(w) -> None:
    """A gangway of the map that lies along the edge of a quay that somebody told of is a step or two off, and lay half in the quay, its glass rail hanging before the wall: no bridge."""
    told = [q for q in w.data.get("told_level") or [] if not q.is_empty]
    if told and w.data.get("bridges"):
        quay = shapely.union_all(told).buffer(1.5)
        lies = lambda b: not b.road and b.length < 30 and (ln := shapely.LineString(b.c)).intersection(quay).length > .6 * ln.length
        w.data["bridges"] = [b for b in w.data["bridges"] if not lies(b)]


DEEP = 1.6  # metres of water before such a quay
SHORE = 9.0  # metres: how broad a strip of bank before such a quay, in the middle of a town, is taken for what lay there before it


def _built(w) -> bool:
    """Whether a river goes through the middle of a town, held at one level: all of its banks are built there."""
    if not w.data.get("held"):
        return False
    from . import folk
    return folk.where(w).town > .55


def _faced(w, k: np.ndarray) -> np.ndarray:
    """What is steep between the streets of a city is the side of a ramp, a cutting or a cellar, and is masonry: rock comes to light only where there is a cliff. (Downtown Chicago, which stands
    on clay, had eight thousand square metres of bare gray rock.)"""
    from . import folk
    g = w.grids[0]
    if folk.where(w).town <= .55:
        return k
    crag = (w.data.get("cliff") or {}).get(0)
    wild = [q for q in (crag, w.data.get("foreshore"), (w.data.get("reef") or {}).get(0)) if q is not None and q.shape == (g.n, g.n) and q.any()]
    n = k.shape[0] // g.n
    rock = (k == surface.ROCK) & np.kron(_hard(w, g, (g.n, g.n)), np.ones((n, n), bool))  # (not the outcrops in Central Park)
    if wild:
        rock &= ~np.kron(ndimage.distance_transform_edt(~np.logical_or.reduce(wild)) * g.cell < 30, np.ones((n, n), bool))
    return np.where(rock, surface.PAVING, k).astype(k.dtype) if rock.any() else k


def dressed(w, k: np.ndarray) -> np.ndarray:
    """In the middle of a town nothing beside a river is bare rock: where the ground comes down to the water steeper than any pavement, between a pier and a quay, it is walled there too."""
    g, wet = w.grids[0], (w.data.get("wet") or {}).get(0)
    k = _faced(w, k)
    if wet is None or not wet.any() or not _built(w) or (level := _flood(w, g)) is None:
        return k
    G = ndimage.maximum_filter(w.ground[0], 3)  # (a face stands between a high cell and one in the water)
    bank = (ndimage.distance_transform_edt(~wet) * g.cell < 16) & (G > level + .6)
    if (rock := w.data.get("foreshore")) is not None:
        bank &= ~rock
    n = k.shape[0] // g.n
    return np.where(np.kron(bank, np.ones((n, n), bool)) & np.isin(k, (surface.ROCK, surface.BED)), surface.PAVING, k).astype(k.dtype)


def _steps_on(v: np.ndarray, band: np.ndarray, r: np.ndarray, c: np.ndarray, cell: float, on: float) -> tuple[np.ndarray, np.ndarray]:
    """For cells behind walls, whose distances `v` and `band` are as `_signed` gives them: the cells straight behind those, `on` metres from the wall."""
    d = np.column_stack([u[r, c] for u in np.gradient(ndimage.gaussian_filter(np.where(band, v, 0.), 1.0))])
    d *= ((on - v[r, c]) / cell / np.maximum(np.hypot(*d.T), 1e-6))[:, None]
    return tuple(np.clip(np.rint(p + q).astype(int), 0, len(v) - 1) for p, q in zip((r, c), d.T))


def behind(w, k: np.ndarray, reach: float = 3.6, on: float = 4.4) -> np.ndarray:
    """Right behind a wall the ground is dug down to its foot, which looks as steep as a crag to whoever paints it. It is laid with what lies a few steps on."""
    lines, g = [q for q in standing(w) if len(q) > 1], w.grids[0]
    if not lines or not (k == surface.ROCK).any():
        return k
    f = w.data.get("fine") or Grid(g.half, k.shape[0], g.cx, g.cz)
    v, band = _signed(lines, f, on + 2)
    strip = band & (v > -.4) & (v < reach) & (k == surface.ROCK)
    if (wet := (w.data.get("wet") or {}).get(0)) is not None:
        strip &= ~np.kron(wet, np.ones((k.shape[0] // g.n,) * 2, bool))
    if not strip.any():
        return k
    r, c = np.nonzero(strip)
    k, there = k.copy(), k[_steps_on(v, band, r, c, f.cell, on)]
    k[r, c] = np.where(np.isin(there, (surface.PAVING, surface.COBBLE, surface.ASPHALT, surface.GRASS, surface.GRAVEL)), there, k[r, c])
    return k


def no_crag(w, g, steep: np.ndarray, reach: float = 4.6, on: float = 5.6) -> np.ndarray:
    """The cells at a wall that are no cliff, however `steep` they are there: a step before it, and behind it as far as the ground was dug down to its foot, unless what lies farther on is as steep
    itself. A ridge of crag stood between the sea wall's flagstones and the square they belong to, all round Liberty Island."""
    lines = [q for q in standing(w) if len(q) > 1]
    if not lines:
        return np.zeros(steep.shape, bool)
    v, band = _signed(lines, g, on + 2)
    r, c = np.nonzero(band & (v > 0) & (v < reach))
    out = band & (np.abs(v) < 2)
    out[r, c] |= steep[_steps_on(v, band, r, c, g.cell, on)] < .5
    return out


def pits(w) -> None:
    """Where a ramp goes down under a town's pavement, to a garage or a passage, a survey from the air has a trench some metres deep, and the stones laid over it sank into it and heaved
    round it. Without its walls and its roof such a way down is only a hole, so the pavement runs on over it. A street that is truly lower than the land beside it stays."""
    from . import folk
    ways = [f for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f) and f.props.get("subtype", "road") == "road"]
    if not w.data["near"].get("building") or not ways or folk.where(w).town < .7:
        return
    g, h = w.grids[0], w.data["survey"]
    k = int(PIT / g.cell) | 1
    full = ndimage.grey_closing(h, footprint=np.hypot(*np.mgrid[-(k // 2):k // 2 + 1, -(k // 2):k // 2 + 1]) <= k / 2)
    deep = full - h
    lab, n = ndimage.label(deep > .35, np.ones((3, 3)))
    if not n:
        return
    low = [f.geom.buffer(1) for f in ways if f.props.get("class") not in ("service", "steps", "footway", "path", "cycleway", "pedestrian", "unknown", None)]
    paved = [f.geom.buffer(surface.width_of(f) / 2 + 3) for f in ways]
    street, town = (surface.rasterize([(q, 1) for q in some], g) > 0 if some else np.zeros(h.shape, bool) for some in (low, paved))
    wet = (w.data.get("wet") or {}).get(0)
    near_water = np.zeros(h.shape, bool) if wet is None or not wet.any() else ndimage.distance_transform_edt(~wet) * g.cell < 4
    on = np.zeros(h.shape, bool)
    for m, at in enumerate(ndimage.find_objects(lab), 1):
        at = tuple(slice(max(q.start - 3, 0), q.stop + 3) for q in at)
        hole = lab[at] == m
        if not 4 <= hole.sum() * g.cell**2 <= 900 or deep[at][hole].max() < .7 or near_water[at][hole].any() or street[at][hole].mean() > .1:
            continue
        rim = ndimage.binary_dilation(hole, iterations=2) & ~hole
        lo, hi = np.percentile(h[at][rim], [15, 85])
        if hi - lo < 1.2 and town[at][rim].mean() > .3:  # in the middle of what is level and walked on
            on[at] |= hole
    if not on.any():
        return
    on = ndimage.binary_dilation(on, iterations=1)
    for name in ("survey", None):
        q = h if name else w.ground[0]
        new = np.where(on, np.maximum(q, full), q).astype(q.dtype)
        if name:
            w.data["survey"] = new
        else:
            w.ground[0] = new
    if fine := w.data.get("close"):  # the finer points know the hole
        fine["more"] = fine["more"] * (1 - np.clip(g.sample(ndimage.gaussian_filter(ndimage.binary_dilation(on).astype(np.float32), .5), *fine["grid"].centres()), 0, 1))
    w.data["made_ground"] = {**(w.data.get("made_ground") or {}), 0: on | (w.data.get("made_ground") or {}).get(0, False)}
    w.note("ways down under a pavement", "inferred", "", f"{on.sum() * g.cell**2:,.0f} m² of ramps and shafts closed over: the survey has them as holes, without their walls and roofs")


def fronts(w) -> None:
    """In a hill town the few steps between a house and its pavement are a wall, a flight of steps or a sill, and never a bank of bare rock: a survey drew one there out of a point on the
    pavement and the next one on a porch. Such a strip is dug away to the height of the pavement before it, up to the house, and where the garden beyond it stands higher a wall is found
    (`_surveyed`). Not in a village on a crag, whose rock is its own."""
    from . import folk
    g, near = w.grids[0], w.data["near"]
    houses = [f.geom for f in near.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and not surface.raised(f)]
    ways = [f for f in near.get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f) and f.props.get("class") not in ("track", "path", "bridleway", None) and f.props.get("subtype", "road") == "road"]
    if not houses or not ways or folk.where(w).town < .7:
        return
    roofs = surface.rasterize([(q, 1) for q in houses], g) > 0
    walks = ("footway", "steps", "pedestrian", "cycleway")
    road = surface.rasterize([(f.geom.buffer(surface.width_of(f) / 2 + (.4 if f.props["class"] in walks else 2.2)), 1) for f in ways], g) > 0
    road &= ~roofs
    if not road.any():
        return
    h = w.data["survey"]
    far, (i, j) = ndimage.distance_transform_edt(~road, return_indices=True)
    by = ndimage.distance_transform_edt(~roofs) * g.cell
    f = ndimage.gaussian_filter(h, .6)
    low = ndimage.minimum_filter(np.where(road, f, 1e4), 5)[i, j]  # the pavement it stands beside
    strip = (far * g.cell < STRIP) & (by < STRIP) & ~roofs & ~road & (low < 1e3)
    if (wet := (w.data.get("wet") or {}).get(0)) is not None and wet.any():
        strip &= ndimage.distance_transform_edt(~wet) * g.cell > 12
    up = f - low
    steep = strip & (np.hypot(*np.gradient(f, g.cell)) > .8) & (up > .5)
    lab, n = ndimage.label(strip & (up > .35) & (up < HEAVED), np.ones((3, 3)))
    if not n:
        return
    at = np.arange(n + 1)
    size, share = np.bincount(lab.ravel(), minlength=n + 1), np.bincount(lab.ravel(), steep.ravel().astype(float), n + 1)
    dig = (at > 0) & (size * g.cell**2 >= 3) & (share > .3 * size)
    on = dig[lab]
    if not on.any():
        return
    under = roofs & (ndimage.distance_transform_edt(~on) * g.cell < 1.7)  # or a wedge of it would lean out of the house's wall
    r, c = ndimage.distance_transform_edt(~on, return_distances=False, return_indices=True)
    for name in ("survey", None):
        q = w.data["survey"] if name else w.ground[0]
        new = np.where(on, np.minimum(q, low + .12), q)
        new = np.where(under, np.minimum(q, new[r, c]), new).astype(q.dtype)
        if name:
            w.data["survey"] = new
        else:
            w.ground[0] = new
    if fine := w.data.get("close"):  # the finer points know only the bank
        fine["more"] = fine["more"] * (1 - np.clip(g.sample(ndimage.gaussian_filter(ndimage.binary_dilation(on | under).astype(np.float32), .5), *fine["grid"].centres()), 0, 1))
    w.data["made_ground"] = {**(w.data.get("made_ground") or {}), 0: on | (w.data.get("made_ground") or {}).get(0, False)}
    w.note("ground before houses", "inferred", "", f"{on.sum() * g.cell**2:,.0f} m² of steep bank between houses and their pavements dug away to the pavement: a town has walls and steps there")


PIT = 9.0  # metres: how wide a ramp or a shaft may be that goes down under a pavement
STRIP, HEAVED = 6.0, 4.5  # metres: how near to a house and to a pavement such a bank lies, and higher than that it is a hill


def lay(w) -> None:
    """Carry the ground level up to every wall, and list the walls in w.data["embanked"]: (line, height of the top, of the foot, whether
    water lies at the foot), the heights one to each point of the line."""
    w.data["embanked"] = []
    if not w.data["near"].get("building"):
        return
    g = w.grids[0]
    town, roofs = _town(w, g)
    fine, city = float(np.median(w.data["native"][0])) <= 2, _built(w)
    if fine:
        pits(w)
        fronts(w)
    port = quays.harbour(w, g, sea=not fine) if (w.data.get("wet") or {}).get(0) is not None else None
    if port is not None and port.any():
        town |= port
        if (salt := (w.data.get("water_sea") or [None])[0]) is not None and salt.any():
            w.data["port"] = port & (ndimage.distance_transform_edt(~salt) * g.cell < 12)
    if not town.any():
        return
    level = _flood(w, g)
    canal = _dug(w, g, town) if level is not None else None
    if canal is not None:
        _brim(w, g, canal, town)
        level = _flood(w, g)
        canal = ndimage.distance_transform_edt(~(w.data["wet"][0] & canal)) * g.cell < 6
    survey = w.data["survey"]
    if (decked := w.data.get("decked")) is not None:  # under a house by the water the survey has only the mud
        survey = np.where(decked, w.ground[0], survey).astype(np.float32)
    if told := [(q, 1) for q in w.data.get("told_level") or [] if not q.is_empty]:  # and where somebody has told of a floor the survey is older than it: Tyburn Quay fell back into its builders' pit
        survey = np.where(surface.rasterize(told, g) > 0, w.ground[0], survey).astype(np.float32)
    walk = None
    if fine and level is not None:
        found = [m for m in (_berges(w, g, w.data["wet"][0], level), _low_quays(w, g, w.data["wet"][0], level, survey) if city else None) if m is not None]
        walk = np.any(found, axis=0) if found else None
    if walk is not None:
        walk = walk & ndimage.binary_dilation(town, iterations=3)  # (on a wild shore a path goes out over the flats at low tide: walled and paved it was a ramp of concrete)
        walk = walk if walk.any() else None
    if walk is not None:
        lies = _walked(g, walk, level, survey)
        survey = np.where(walk, lies, survey).astype(np.float32)
        # and the land behind it, which had been dug down as the shore of the map's river
        dug = ~w.data["wet"][0] & ~walk & (ndimage.distance_transform_edt(~walk) * g.cell < 3) & (w.ground[0] < survey - .3) & (survey > lies - .5)
        w.ground[0] = np.where(walk, lies, np.where(dug, survey, w.ground[0])).astype(np.float32)
        _dry(w, walk)
        w.data["made_ground"] = {**(w.data.get("made_ground") or {}), 0: walk | (w.data.get("made_ground") or {}).get(0, False)}
    out = (w.data.get("wet") or {}).get(0)
    if fine and level is not None and out is not None and out.any():  # out in the stream the survey met bridges and barges, not walls
        stream = ndimage.distance_transform_edt(out) * g.cell > 1.6
        if stream.any():
            low = float(np.percentile((survey - level)[stream], 30))  # as the survey has the water itself
            survey = np.where(stream & (survey - level > low + .7), level + low, survey).astype(np.float32)
    D, step = _surveyed(w, g, town, roofs, survey) if fine else _mapped(w, g, town, port=port)
    if not fine and step.any():
        step &= _fronted(w, g, roofs) | (False if port is None else port)
    step &= ~_driven(w, g) | (_between(w, g, D) if fine else False)
    if fine and out is not None and out.any():  # a wall has land behind it: one that the survey shows well out in the stream is a barge, a pier's fender or the seam between two flights
        step &= ndimage.distance_transform_edt(out) * g.cell < OUT
    if (dock := w.data.get("docked")) is not None:  # a building stands there in the water, on a foot of its own
        dock = ndimage.binary_dilation(dock, iterations=max(round(3 / g.cell), 1))
        step &= ~dock
    if (flights := w.data.get("ghat_ground")) is not None:  # where a town goes down to its river on stairs there is no wall
        step &= ~flights
    rim = int(14 / g.cell)
    step[:rim] = step[-rim:] = step[:, :rim] = step[:, -rim:] = False
    wet = w.data["wet"].get(0) if w.data.get("wet") else None
    if fine and canal is not None:  # (along a canal the map knows better where its walls are than a survey does, which met houseboats and trees there: two thirds of the Prinsengracht was a grassy bank)
        step &= ~canal
    lines = _lines(D, step, g) if step.any() else []
    if fine and wet is not None and wet.any():  # and along the water, wherever a town's bank stands over it with no wall seen
        by = ndimage.distance_transform_edt(~_trodden(w, g)) * g.cell < 6 if city else None
        if city:  # but not under a walk that a thing lays there: that one has an edge, and whoever stood near it would stand behind this wall's
            from . import things as told
            by &= ~ndimage.binary_dilation(told.walks(w), iterations=max(round(3 / g.cell), 1))
        D, edge = _mapped(w, g, town, wet, by, port)
        have = surface.rasterize([(shapely.LineString(c).buffer(2), 1) for c in lines], g) > 0 if lines else np.zeros_like(wet)
        high = ndimage.maximum_filter(np.where(wet, -1e4, survey), 7) - ndimage.minimum_filter(np.where(wet, level, 1e4), 7)
        least = LEAST if by is None else np.where(by, .55, LEAST)  # a walk along such a river lies a step over the water, with a kerb of stone
        if canal is not None:
            least = np.where(canal, -1e3, least)
        lines += _lines(D, edge & ~have & (high > least) & (high < 1e3) & (True if dock is None else ~dock) & (True if flights is None else ~flights), g)
    if not lines:
        return
    wet = np.zeros((g.n, g.n), bool) if wet is None else wet
    G = w.ground[0]
    if level is None:
        level = np.full_like(G, -1e4)
    base = survey
    if not fine:
        # one height along each bank, as its streets have it, and never less than a step over the water
        back = ndimage.distance_transform_edt(~wet) * g.cell
        i, j = ndimage.distance_transform_edt(~((back > 7) & (back < 26)), return_distances=False, return_indices=True)
        street = ndimage.gaussian_filter(G[i, j], 14 / g.cell)
        L = ndimage.gaussian_filter(level, 14 / g.cell)
        top = np.clip(street, L + (1.4 if w.data.get("port") is None else np.where(w.data["port"], 2.1, 1.4)), L + 8)
        near, nb = _signed(lines, g, 16)
        t = np.clip((near - 5) / 10, 0, 1)
        G = np.where(nb & (near > 0) & ~wet, top * (1 - t) + np.maximum(G, top * (1 - t) + G * t) * t, G).astype(np.float32)
        base = np.where(wet, level, G)
    if fine and wet.any():
        lines = _rejoined(lines, wet, g)
    k = w.data["ledges"] = _sides(lines, base, G, wet, level, g, _hard(w, g, G.shape) if fine else None)
    _afloat(k, g.sample(level, *k["p"].T))
    if walk is not None:  # the wall between a riverside walk and the water is as high as the walk, not as the street behind it
        low = k["under"] & (g.sample(ndimage.binary_dilation(walk).astype(np.float32), *(k["p"] + k["up"] * 1.2).T) > .4)
        k["top"] = np.where(low, np.minimum(k["top"], g.sample(lies, *(k["p"] + k["up"] * 1.2).T)), k["top"])
    kept = None
    if canal is not None:  # a canal's wall is as high as the street it holds up, a few steps back, and never less than a step over the water
        kept = k["under"] & (g.sample(canal.astype(np.float32), *k["p"].T) > .5)
        flood = g.sample(level, *k["p"].T)
        back = np.median([g.sample(base, *(k["p"] + k["up"] * q).T) for q in (3.5, 5, 6.5, 8)], 0)
        k["top"] = np.where(kept, np.maximum(k["top"], np.clip(back, flood + .9, flood + 2.6)), k["top"])
    for a, b in zip(k["at"], k["at"][1:]):  # a quay runs level past a rock or a hut that the survey has behind it
        if k["under"][a:b].mean() > .6 and b - a > 20:
            usual = ndimage.median_filter(k["top"][a:b], min(61, (b - a) | 1), mode="nearest")
            k["top"][a:b] = ndimage.gaussian_filter1d(np.where(k["top"][a:b] > usual + .35, usual, k["top"][a:b]), 1.5, mode="nearest")
    # a cliff has no even top: a wall built to hold up a street has; but beside a ramp or a stair its top slopes, and there are no cliffs on a city's river
    even = .35 if city else .09
    over = k["top"] - np.where(k["under"], g.sample(level, *k["p"].T), k["foot"])
    k["good"] = (k["top"] - k["foot"] > LEAST) & (over > .6)
    if kept is not None:
        k["good"] |= kept
    for a, b in zip(k["at"], k["at"][1:]):
        if b - a < 12 or np.median(k["top"][a:b] - k["foot"][a:b]) > 14 or np.median(np.abs(np.diff(ndimage.gaussian_filter1d(k["top"][a:b], 2)))) > even:
            k["good"][a:b] = False
    if not city:
        k["good"] &= ~_crag(w, g, k, survey)
    if fine and wet is not None:  # nor does one stand out in the stream
        k["good"] &= ~_adrift(g, k, wet)
    _closed(k)
    if (rock := w.data.get("foreshore")) is not None:  # nor does anybody wall up the back of a rock
        behind = np.max([g.sample(rock.astype(np.float32), *(k["p"] + k["up"] * q).T) for q in (1.5, 3, 4.5, 6)], 0) > .5
        for a, b in zip(k["at"], k["at"][1:]):
            behind[a:b] = ndimage.median_filter(behind[a:b].astype(np.uint8), 9, mode="nearest") > 0
        k["good"] &= ~behind
    if not city and (rock := w.data.get("skerry")) is not None and rock.any():  # nor round a rock out in the sea
        out = np.mean([g.sample(rock.astype(np.float32), *(k["p"] + k["up"] * q).T) for q in (1.5, 3, 4.5, 6)], 0) > .7
        for a, b in zip(k["at"], k["at"][1:]):
            out[a:b] = ndimage.median_filter(out[a:b].astype(np.uint8), 9, mode="nearest") > 0
        k["good"] &= ~out
    if not city:
        k["good"] &= ~_kept_low(k, _buries(w, g, k, survey))
    way = bridges.landings(w)  # where a bridge comes in there is no parapet to climb over
    way = shapely.contains_xy(way, *k["p"].T) if way is not None else np.zeros(len(k["p"]), bool)
    stands = _pieces(k, way)
    k["good"] &= np.isin(np.arange(len(k["p"])), np.concatenate([np.arange(i, j) for i, j in stands] or [[]]))  # (or a scrap too short for a wall still had its ground raised and paved: a slab of concrete on a wild beach)
    k["top"] = np.where(k["under"], np.maximum(k["top"], g.sample(level, *k["p"].T) + 1.2), k["top"])  # no quay is built that the sea washes over
    if fine:
        lines = _outside(w, k)
    v, band = _signed(lines, g, 4.2)
    x, z = g.centres()
    was = w.ground[0].copy(), wet.copy()
    new, inside = _ground(k, v[band], x[band], z[band], G[band], 1.6)
    G = G.copy()
    G[band] = new - .03 * (inside & (v[band] > 0))  # a hand's breadth under the flagstones along the wall
    w.ground[0] = G.astype(np.float32)
    touched = np.zeros((g.n, g.n), bool)
    touched[band] = inside
    land = touched & (v > 0) & wet
    if (deep := k["under"] & k["good"]).any() and wet.any():
        _deepen(w, g, k, deep, touched & (v < 0), land, level)
        if (port := w.data.get("port")) is not None and port.any():  # a harbour is dredged as deep as its boats, all the way across or till well out from the quay
            far = ndimage.distance_transform_edt(~port) * g.cell
            w.ground[0] = np.where(w.data["wet"][0] & ~land & (far < 90), np.minimum(w.ground[0], level - 4 + .1 * np.maximum(far - 45, 0)), w.ground[0]).astype(np.float32)
    if k["under"].any() and wet.any():  # what lies between a river's walls is paved, not a shore
        quay = np.zeros((g.n, g.n), bool)
        r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(*k["p"][k["under"] & k["good"]].T))
        quay[r, c] = True
        if quay.any():
            by = (ndimage.distance_transform_edt(~quay) * g.cell < 14) & ~wet & (ndimage.distance_transform_edt(~wet) * g.cell < 16)
            touched |= ndimage.binary_propagation(by & ndimage.binary_dilation(quay, iterations=3), mask=by)  # (on this side of the water: the grassy bank across a brook became a pavement that hung into it)
    if (port := w.data.get("port")) is not None and port.any():  # what lies behind a harbour's quays is a floor to work on
        touched |= (ndimage.distance_transform_edt(~port) * g.cell < 20) & ~w.data["wet"][0]
    w.data["made_ground"] = {**(w.data.get("made_ground") or {}), 0: touched | (w.data.get("made_ground") or {}).get(0, False)}
    if land.any():
        _dry(w, land)
    _unwalled(w, g, k, stands, *was, level, touched & (v < 0))
    sharp(w)

    total = 0.0
    for i, j in stands:
        q = shapely.LineString(k["p"][i:j]).simplify(.12)
        n = np.searchsorted(np.arange(j - i) * .5, [q.project(shapely.Point(c)) for c in q.coords]).clip(0, j - i - 1) + i
        w.data["embanked"].append((np.asarray(q.coords)[:, :2], k["top"][n], k["foot"][n], bool(k["under"][i:j].mean() > .5), bool(way[i:j].mean() > .5)))
        total += q.length
    _met(w.data["embanked"])
    if w.data["embanked"]:
        w.note("quays and retaining walls", "surveyed" if fine else "inferred", "", f"{total:,.0f} m of wall, " + ("where the survey has the ground step up inside the town; their stone is the country's usual" if fine else "along the river's mapped banks inside the town, as high as the streets behind"))


def _pieces(k: dict, way: np.ndarray) -> list[tuple[int, int]]:
    """Where a wall is built, in pieces of some metres: from which point to before which."""
    out = []
    for a, b in zip(k["at"], k["at"][1:]):
        cuts = sorted({*range(a, b - 1, int(PIECE * 2)), *(np.flatnonzero(way[a + 1:b] != way[a:b - 1]) + a + 1).tolist(), b - 1})
        cuts = [a, *(c for q, c in zip([a, *cuts[1:-1]], cuts[1:-1]) if c - q > 2 and b - 1 - c > 2), b - 1]  # (no scrap so short that it is left out, a hole in the wall)
        out += [(i, j + 1) for i, j in zip(cuts, cuts[1:]) if j + 1 - i >= 3 and k["good"][i:j + 1].mean() > .6]
    return out


def _adrift(g, k: dict, wet: np.ndarray) -> np.ndarray:
    """Where a wall would stand in a river with water behind it too: there the map's bank is newer than the survey, which still has an old landing or a builder's dam."""
    out = np.min([g.sample(wet.astype(np.float32), *(k["p"] + k["up"] * q).T) for q in (3.0, 4.5)], 0) > .5
    for a, b in zip(k["at"], k["at"][1:]):
        out[a:b] = ndimage.median_filter(out[a:b].astype(np.uint8), 9, mode="nearest") > 0
    return out


def _closed(k: dict, most: float = 9.0) -> None:
    """A river's wall in a town goes on where the survey lost it for a few metres, behind a landing, a barge or a tree: as high there as on either side."""
    for a, b in zip(k["at"], k["at"][1:]):
        lab, n = ndimage.label(~k["good"][a:b])
        for i in range(1, n + 1):
            q = np.flatnonzero(lab == i) + a
            if q[0] == a or q[-1] == b - 1 or not k["under"][q[0] - 1] or not k["under"][q[-1] + 1]:
                continue
            i0, i1 = q[0] - 1, q[-1] + 1
            if np.linalg.norm(np.diff(k["p"][i0:i1 + 1], axis=0), axis=1).sum() > most or abs(k["top"][i0] - k["top"][i1]) > .8:
                continue
            for name in ("top", "foot"):
                k[name][q] = np.interp(q, (i0, i1), (k[name][i0], k[name][i1]))
            k["good"][q] = k["under"][q] = True


def _rejoined(lines: list, wet: np.ndarray, g, most: float = 7.0) -> list:
    """Two walls along one water that end a few steps short of each other, each on the other's way, are one: there a stair, a tree or a drain had the survey see a slope, and one looked
    through the gap at bare earth behind both (Setenil). They all have their high ground on the same hand, so the end of one goes on at the start of another."""
    lines = [np.asarray(q, float)[:, :2] for q in lines]
    near = ndimage.distance_transform_edt(~wet).astype(np.float32) * g.cell

    def way(q, last):  # which way it goes at its end, over the last three metres
        ln = shapely.LineString(q)
        a, b = (ln.length - min(3, ln.length), ln.length) if last else (0, min(3, ln.length))
        t = np.subtract(*shapely.get_coordinates(ln.interpolate([b, a])))
        return t / max(np.hypot(*t), 1e-6)
    pairs = []
    for i, a in enumerate(lines):
        for j, b in enumerate(lines):
            if i == j or not .05 < (d := np.hypot(*(b[0] - a[-1]))) < most:
                continue
            on = (b[0] - a[-1]) / d
            if min(way(a, True) @ on, way(b, False) @ on) > (.8 if d > 1.5 else .5) and g.sample(near, *np.linspace(a[-1], b[0], 5).T).max() < 4:
                pairs.append((d, i, j))
    after, before = {}, {}
    for _, i, j in sorted(pairs):
        if i in after or j in before:
            continue
        head = i
        while head in before and head != j:
            head = before[head]
        if head != j:  # (no ring of them)
            after[i], before[j] = j, i
    out = []
    for i in range(len(lines)):
        if i in before:
            continue
        run = [lines[i]]
        while i in after:
            i = after[i]
            run.append(lines[i])
        out.append(np.concatenate(run))
    return out


def _afloat(k: dict, level: np.ndarray, most: float = 9.0) -> None:
    """Where a wall stands in the water on either side of a few metres that seem dry, it stands in it there too: what lies before it is a heap of the old bank, and it stuck out of the
    river as a hump of gravel."""
    for a, b in zip(k["at"], k["at"][1:]):
        lab, n = ndimage.label(~k["under"][a:b])
        for i in range(1, n + 1):
            q = np.flatnonzero(lab == i) + a
            if q[0] == a or q[-1] == b - 1 or np.linalg.norm(np.diff(k["p"][q[0] - 1:q[-1] + 2], axis=0), axis=1).sum() > most or (k["foot"][q] > level[q] + 1).any():
                continue
            k["foot"][q] = np.minimum(k["foot"][q], np.interp(q, (q[0] - 1, q[-1] + 1), k["foot"][[q[0] - 1, q[-1] + 1]]))
            k["under"][q] = True


def _met(runs: list, most: float = 3.0) -> None:
    """Two runs of one wall that end a step short of each other, alike in height, meet: the survey lost it there for a moment, behind a tree or a mast."""
    ends = [(q, e) for q in range(len(runs)) for e in (0, -1)]
    P = np.array([runs[q][0][e] for q, e in ends]).reshape(-1, 2)
    if len(P) < 2:
        return
    far = np.hypot(*(P[:, None] - P[None]).transpose(2, 0, 1))
    far[np.arange(len(P)), np.arange(len(P))] = np.inf
    done = set()
    for a, b in sorted(((a, int(far[a].argmin())) for a in range(len(P))), key=lambda t: far[t]):
        if a in done or b in done or not .3 < far[a, b] < most:
            continue
        (q, e), (r, f) = ends[a], ends[b]
        if q == r or runs[q][3] != runs[r][3] or abs(runs[q][1][e] - runs[r][1][f]) > .6:
            continue
        line, top, foot, *more = runs[q]
        if len(line) > 1 and (line[e] - line[-2 if e == -1 else 1]) @ (runs[r][0][f] - line[e]) < 0:
            continue  # (they overlap already: it would go there and back)
        on = (lambda v, u: np.concatenate([v, [u]])) if e else (lambda v, u: np.concatenate([[u], v]))
        runs[q] = (on(line, runs[r][0][f]), on(top, runs[r][1][f]), on(foot, runs[r][2][f]), *more)
        done |= {a, b}


def joined(w, most: float = 9.0) -> None:
    """A walk that has a wall under it, then none for a few steps and then one again has one all along: what the survey smeared there was no gap for people to fall through."""
    runs = w.data.get("embanked") or []
    ways = [f for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f)]
    walks = [f.geom for f in ways if f.props.get("class") in ("footway", "path", "pedestrian", "cycleway", "living_street") and f.props.get("subclass") not in ("sidewalk", "crosswalk")]
    if len(runs) < 2 or not walks:
        return
    near, every = shapely.STRtree(walks), shapely.STRtree([f.geom for f in ways])
    houses = shapely.STRtree([f.geom for f in w.data["near"].get("building", [])])
    more, used = [], set()
    first, last = (np.array([np.asarray(a[0], float)[k] for a in runs]) for k in (0, -1))
    gaps = np.hypot(first[None, :, 0] - last[:, None, 0], first[None, :, 1] - last[:, None, 1])  # (the high ground is to the right of both, so one's end meets the other's beginning)
    np.fill_diagonal(gaps, 0)
    for far, i, j in sorted((float(gaps[i, j]), int(i), int(j)) for i, j in np.argwhere((gaps > 1) & (gaps < most))):
        a, b = runs[i], runs[j]
        p, q = np.asarray(a[0], float), np.asarray(b[0], float)
        if (i, 1) in used or (j, 0) in used or abs(a[1][-1] - b[1][0]) > 1.6:
            continue
        line, over = shapely.LineString([p[-1], q[0]]), (q[0] - p[-1]) / far
        turn = [float(v @ over / max(np.hypot(*v), 1e-6)) for v in (p[-1] - p[-2], q[1] - q[0])]
        beside = shapely.LineString([p[-1] + np.array([over[1], -over[0]]) * 2, q[0] + np.array([over[1], -over[0]]) * 2])
        if min(turn) < .3 or not len(near.query(beside.interpolate(.5, True), predicate="dwithin", distance=2.2)) or len(every.query(line, predicate="crosses")) or len(houses.query(line, predicate="intersects")):
            continue
        n = max(2, int(far) + 1)
        t = np.linspace(0, 1, n)
        more.append((p[-1] + (q[0] - p[-1]) * t[:, None], a[1][-1] + (b[1][0] - a[1][-1]) * t, np.full(n, min(a[2][-1], b[2][0])), bool(a[3] or b[3]), True, *(a[5:6] or b[5:6] or (_broad(w, np.array([p[-1], q[0]]), np.array([a[1][-1], b[1][0]])),))))
        used |= {(i, 1), (j, 0)}
    w.data["embanked"] = [*runs, *more]


def returned(w, most: float = 4.5, side: float = 1.6) -> int:
    """Where a wall that holds up the ground before a house ends beside it, it turns the corner and runs back to the house. The survey gives such a wall its long side alone, and at its end the
    ground stood open, as a slab of black rock as high as the wall between it and the door (Lombard Street). Gives how many corners were turned."""
    runs, more = w.data.get("embanked") or [], []
    houses = [q for f in w.data["near"].get("building", []) for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon" and q.area > 30]
    if not runs or not houses:
        return 0
    tree = shapely.STRtree(houses)
    ends = np.array([np.asarray(q[0], float)[e, :2] for q in runs for e in (0, -1)])
    for n, (q, top, foot, under, way, *far) in enumerate(runs):
        if under or far or len(q) < 3:
            continue
        q, top, foot = np.asarray(q, float), np.asarray(top, float), np.asarray(foot, float)
        for e in (0, -1):
            p, high = q[e], top[e] - foot[e]
            if high < 1.2 or (np.hypot(*(ends - p).T) < 1.5).sum() > 1:
                continue
            on = p - q[min(2, len(q) - 1) if e == 0 else max(-3, -len(q))]
            on = on / max(np.hypot(*on), 1e-6)  # out past the end
            up = np.array([on[1], -on[0]]) * (1 if e else -1)  # (where the high ground is)

            def back(s: float) -> float:
                """How far behind the wall's line the house stands, `s` metres past its end."""
                line = shapely.LineString([p + on * s, p + on * s + up * most])
                met = [line.intersection(houses[i]) for i in tree.query(line, predicate="intersects")]
                return min((shapely.Point(p + on * s).distance(m) for m in met if not m.is_empty), default=np.inf)
            deep = back(0)
            if not .4 < deep < most:
                continue
            s, b = np.arange(-.6, side + 1.01, .2), np.linspace(.4, max(deep - .2, .5), 4)
            at = p + on * s[:, None, None] + up * b[:, None]
            y = np.median(w.height(at[..., 0].ravel(), at[..., 1].ravel()).reshape(at.shape[:2]), 1)
            low = np.flatnonzero(y < (top[e] + foot[e]) / 2)
            if y[:3].min() < top[e] - .35 * high or not len(low) or s[low[0]] > side or y[low[0]:].max() > top[e] - .4 * high:
                continue  # (nothing stands behind it, or it goes on past the wall's end)
            s0 = max(float(s[low[0]]), 0) + .1
            if not .4 < (deep := back(s0)) < most:
                continue
            c = p + on * s0
            line = c + up * np.linspace(0, deep + .15, max(3, int(deep / .7) + 2))[:, None]
            beside = line + on * .6
            feet = np.minimum(w.height(beside[:, 0], beside[:, 1]), top[e] - .3)
            new = (line, np.full(len(line), top[e]), feet)
            more.append((*(v if e else v[::-1] for v in new), False, False))
            add = (lambda v, u: np.concatenate([v, [u]])) if e else (lambda v, u: np.concatenate([[u], v]))
            q, top, foot = add(q, c), add(top, top[e]), add(foot, feet[0])
        runs[n] = (q, top, foot, under, way, *far)
    w.data["embanked"] = [*runs, *more]
    return len(more)


def _bridged(D: np.ndarray, shore: np.ndarray, town: np.ndarray, g, most: float = 900.0) -> np.ndarray:
    """The shore of the town itself, and between two such stretches the piece where a broad square or an esplanade comes down to the river: the Seine had grassy slopes for half a mile
    before the Place de la Concorde, where hardly a house stands near."""
    fill = []
    for c in _lines(D, shore, g):
        ln = shapely.LineString(c)
        s = np.arange(0, ln.length, g.cell)
        on = town[tuple(np.clip(((q - o + g.half) / g.cell).astype(int), 0, g.n - 1) for q, o in zip(shapely.get_coordinates(ln.interpolate(s)).T[::-1], (g.cz, g.cx)))]
        at = np.flatnonzero(on)
        fill += [(shapely.ops.substring(ln, s[a], s[b]).buffer(1.5 * g.cell), 1) for a, b in zip(at, at[1:]) if g.cell < s[b] - s[a] < most]
    return shore & (town | (surface.rasterize(fill, g) > 0 if fill else False))


def afar(w) -> None:
    """The quays of the rest of the town, past the near square, in the ground of eight metre cells: one wall along the water as high as the streets behind
    it, set out over the water by as much as such a ground slopes there, and paved back to where it is level."""
    g, wet = w.grids[1], (w.data.get("wet") or {}).get(1)
    levels, mid = w.data.get("water_level") or [], w.data["mid"]
    if wet is None or not wet.any() or len(levels) < 2 or levels[1] is None or not mid.get("building"):
        return
    roofs = surface.rasterize([(f.geom, 1) for f in mid["building"] if f.geom.geom_type in ("Polygon", "MultiPolygon")], g) > 0
    size = lambda metres: int(metres / g.cell) | 1
    dry = 1 - ndimage.uniform_filter(wet.astype(np.float32), size(240))
    town = ndimage.uniform_filter(roofs.astype(np.float32), size(240)) / np.maximum(dry, .25) > .2
    green = [(f.geom, 1) for k in ("land_use", "land") for f in mid.get(k, []) if f.geom.area > 0 and f.props.get("class") in ("park", "grass", "wood", "forest", "scrub", "wetland", "beach", "sand", "garden", "meadow", "farmland", "nature_reserve", "golf_course")]
    soft = surface.rasterize(green, g) > 0 if green else np.zeros_like(wet)
    lab, n = ndimage.label(wet)
    wide = np.r_[0, np.bincount(lab.ravel(), minlength=n + 1)[1:]][lab] * g.cell**2 > 2e4  # a river or a dock, not a pond
    d = ndimage.gaussian_filter((wet & wide).astype(np.float32), .8)
    D = .5 - d
    x, z = g.centres()
    n0 = w.grids[0]
    out = np.maximum(np.abs(x - n0.cx), np.abs(z - n0.cz)) > n0.half - 14  # the near square has its own
    shore = (np.abs(D) < .34) & (d > .02) & (ndimage.uniform_filter(soft.astype(np.float32), 5) < .4)
    step = _bridged(D, shore, town, g) & out if (shore & town).any() else shore & town
    if float(np.median(w.data["native"][0])) > 2 and step.any():
        step &= _fronted(w, g, roofs, 1)
    lines = _lines(D, step, g) if step.any() else []
    if not lines:
        return
    G, L = w.ground[1], levels[1]
    i, j = ndimage.distance_transform_edt(~wet, return_distances=False, return_indices=True)
    L = L[i, j]
    back = ndimage.distance_transform_edt(~wet) * g.cell
    i, j = ndimage.distance_transform_edt(~((back > 14) & (back < 44)), return_distances=False, return_indices=True)
    top = _as_inside(w, g, ndimage.gaussian_filter(G[i, j], 3))
    top = np.clip(top, L + 1.6, L + 7)
    by = ~wet & (surface.rasterize([(shapely.LineString(c).buffer(13), 1) for c in lines], g) > 0)
    front = wet & (surface.rasterize([(shapely.LineString(c).buffer(1.6 * g.cell), 1) for c in lines], g) > 0)  # (a bed that shelved up to the shore lay before the wall as a bank of earth)
    w.ground[1] = np.where(by, top, np.where(front, np.minimum(G, L - 1.4), G)).astype(np.float32)
    w.data["made_ground"] = {**(w.data.get("made_ground") or {}), 1: by | (w.data.get("made_ground") or {}).get(1, False)}
    total, reach = 0.0, .42 * g.cell
    ends = _at_the_rim(w)
    for c in lines:
        ln = shapely.LineString(c)
        ln = ln.offset_curve(reach).simplify(.6)  # (the high ground is on its left seen from above, which is shapely's right: z runs south)
        for ln, held in [_led_on(ln, ends, n0) for ln in getattr(ln, "geoms", [ln])]:
            many = max(1, math.ceil(ln.length / 60))
            for k in range(many) if ln.length > 12 else ():
                q = np.asarray(shapely.ops.substring(ln, k / many, (k + 1) / many, normalized=True).coords)[:, :2]
                if len(q) > 1:
                    y = g.sample(top, *q.T)
                    for (x0, z0), high in held.items():
                        y = np.where(np.hypot(q[:, 0] - x0, q[:, 1] - z0) < .05, high, y)
                    w.data["embanked"].append((q, y, g.sample(L, *q.T) - 1.2, True, True, 2 * reach + .6))
            total += ln.length
            _to_the_rim(w, ln, g, top, list(held))
    if total:
        w.note("quays farther off", "inferred", "", f"{total:,.0f} m of wall along the water inside the town, as high as the streets behind")


def _at_the_rim(w) -> list[tuple[np.ndarray, float]]:
    """Where the near square's own river walls end at its edge, and how high they stand there."""
    n, out = w.grids[0], []
    for line, top, _, under, *_ in w.data["embanked"]:
        for e in (0, -1) if under else ():
            p = np.asarray(line[e], float)[:2]
            if max(abs(p[0] - n.cx), abs(p[1] - n.cz)) > n.half - 8:
                out.append((p, float(top[e])))
    return out


def _led_on(ln, ends: list, n, most: float = 28.0) -> tuple:
    """The near square's wall goes on as this one past its edge. By eight metre cells it lay a road's width farther out over the river and ran on inside the square, before the wall that already
    stands there, to end in the water as a stump (Paris, by the Pont de Bir-Hakeim). Gives the line, and the heights of the points it has from the other wall."""
    box, held = shapely.box(n.cx - n.half, n.cz - n.half, n.cx + n.half, n.cz + n.half), {}
    for _ in (0, 1) if ends else ():
        ln = ln.reverse()  # (each end in its turn, and at last it runs as it did)
        if ln.length < 30 or box.distance(shapely.Point(ln.coords[0])) > 14:
            continue
        cut = ln.intersection(box.exterior)
        at = min((ln.project(q) for q in getattr(cut, "geoms", [cut]) if q.geom_type == "Point"), default=0.0)
        if at > 120 or ln.length < at + 24:
            continue
        p = np.array(ln.interpolate(at).coords[0])[:2]
        q, high = min(ends, key=lambda t: np.hypot(*(t[0] - p)))
        if np.hypot(*(q - p)) > most:
            continue
        held[tuple(q)] = high
        ln = shapely.LineString([q, *np.asarray(shapely.ops.substring(ln, at + 12, ln.length).coords)[:, :2]])
    return ln, held


def _as_inside(w, g, top: np.ndarray) -> np.ndarray:
    """How high the streets lie behind the walls past the near square, brought to what the finer ground has just inside its edge: from cells of eight metres, smoothed, Tower Bridge's south bank had
    its walk half a metre lower beyond the edge than before it."""
    n, wet = w.grids[0], (w.data.get("wet") or {}).get(0)
    if wet is None or not wet.any():
        return top
    back = ndimage.distance_transform_edt(~wet) * n.cell
    land = (back > 14) & (back < 44)
    x, z = g.centres()
    x, z = np.broadcast_arrays(x - n.cx, z - n.cz)
    t = np.clip(1.25 - (np.maximum(np.abs(x), np.abs(z)) - n.half) / 48, 0, 1)
    j, i = np.nonzero(t > 0)
    if not land.any() or not len(j):
        return top
    m = n.half - 6  # (where the two grounds meet, the finer is already drawn to the coarser)
    r, c = (np.clip(np.rint(q).astype(int), 0, n.n - 1) for q in n.rc(np.clip(x[j, i], -m, m) + n.cx, np.clip(z[j, i], -m, m) + n.cz))
    far = ndimage.distance_transform_edt(~land)
    fine = ndimage.gaussian_filter(_from(w.ground[0], land), 2)[r, c]
    near = (far[r, c] * n.cell < 24) & (abs(fine - top[j, i]) < 2)  # (else there is no such bank inside, or it is a lower quay, as Paris has them)
    out = np.array(top)
    out[j, i] += np.where(near, (fine - out[j, i]) * t[j, i], 0).astype(out.dtype)
    return out


def _to_the_rim(w, ln, g, top: np.ndarray, held: list = ()) -> None:
    """Such a wall runs a few metres into the near square, whose own walls stop short of its edge. The fine ground there still went down to the river as the survey smeared the wall, and the walk
    behind the parapet fell into a paved trough (Tower Bridge's south bank)."""
    n = w.grids[0]
    if ln.distance(shapely.box(n.cx - n.half, n.cz - n.half, n.cx + n.half, n.cz + n.half)) > 16 or ln.length < 4:
        return
    behind = surface.rasterize([(ln.buffer(-16, single_sided=True, cap_style="flat"), 1)], n) > 0  # (land lies on shapely's right)
    x, z = n.centres()
    rim = np.clip((np.maximum(np.abs(x - n.cx), np.abs(z - n.cz)) - n.half + 20) / 6, 0, 1)
    for a, b in held:  # (there the square has a wall of its own out to the edge, and the river before it)
        rim = np.where(np.hypot(x - a, z - b) < 40, 0, rim)
    j, i = np.nonzero(behind & (rim > 0))
    G = w.ground[0]
    G[j, i] += (np.maximum(g.sample(top, x[j, i], z[j, i]) - G[j, i], 0) * rim[j, i]).astype(G.dtype)


def _shored(G: np.ndarray, L: np.ndarray, wet: np.ndarray, part: np.ndarray | None = None) -> np.ndarray:
    """The land beside water in cells of several metres, so that the two meet along a line and not along the cells' corners: a high bank next to a deep bed crossed the water's level now here,
    now there within each cell, and Chicago's river had teeth of eight metres. From one cell and a half out in the water to as far up the bank the ground goes evenly, as deep and as high as it is there.
    `part`: how much of each cell the map has under water, which tells the line finer than the cells do."""
    if part is None:
        part = wet
    else:  # (a scan knows better where they differ by more than the shore runs through a cell)
        near = ndimage.uniform_filter(wet.astype(np.float32), 3)
        part = np.where((part > .5) == wet, part, np.where((part > .02) & (part < .98) & (near > 0) & (near < 1), part, wet))
    D = 1 - 2 * ndimage.gaussian_filter(part.astype(np.float32), 1.0, truncate=3)  # -1 out in the water, 1 on land, 0 where they meet
    by = np.abs(D) < .92
    # (on an islet or in a ditch there is no cell so far from the shore: there it is as high or as deep as anything close by)
    most = lambda q, on: ndimage.maximum_filter(np.where(on, q, 0), 5)
    rise = ndimage.gaussian_filter(np.minimum(_from(G - L, ~wet & ~by), most(G - L, ~wet)), 1.0)
    fall = ndimage.gaussian_filter(np.minimum(_from(L - G, wet & ~by), most(L - G, wet)), 1.0)
    even = L + np.where(D > 0, np.clip(rise, .5, None), np.clip(fall, .6, None)) * D
    much = np.clip((.92 - np.abs(D)) / .2, 0, 1)
    return np.where(by, G + (even - G) * much, G).astype(G.dtype)


def _from(q: np.ndarray, there: np.ndarray) -> np.ndarray:
    """What the nearest of those cells has."""
    if not there.any():
        return q
    return q[tuple(ndimage.distance_transform_edt(~there, return_distances=False, return_indices=True))]


def shores(w) -> None:
    """The banks of rivers and lakes past the near square, where no wall stands: `_shored`."""
    g, wet = w.grids[1], (w.data.get("wet") or {}).get(1)
    levels, n0 = w.data.get("water_level") or [], w.grids[0]
    if wet is None or len(levels) < 2 or levels[1] is None or not wet.any():
        return
    sea = w.data.get("water_sea") or []
    fresh = wet & ~sea[1] if len(sea) > 1 and sea[1] is not None else wet
    if not fresh.any():
        return
    G = w.ground[1]
    L = _from(np.asarray(levels[1]), fresh)
    x, z = g.centres()
    skip = np.maximum(np.abs(x - n0.cx), np.abs(z - n0.cz)) < n0.half + 1.5 * g.cell
    skip = skip | (ndimage.distance_transform_edt(~(wet & ~fresh)) * g.cell < 40) if (wet & ~fresh).any() else skip
    walls = [shapely.LineString(q[0]).buffer(2.2 * g.cell) for q in w.data.get("embanked") or [] if len(q[0]) > 1]
    if walls:
        skip = skip | (surface.rasterize([(q, 1) for q in walls], g) > 0)
    many = 4
    fine = type(g)(g.half, g.n * many, g.cx, g.cz)
    part = surface.rasterize([(q["poly"], 1) for q in w.data.get("water") or []], fine).reshape(g.n, many, g.n, many).mean((1, 3), dtype=np.float32)
    w.ground[1] = np.where(skip, G, _shored(G, L, fresh, part)).astype(G.dtype)


def _buries(w, g, k: dict, survey: np.ndarray) -> np.ndarray:
    """Where a wall would lift its ground over the path that runs along it, on a slope that goes on up behind: the path is a shelf in a cliff, and what the survey has as a wall is the cliff over it
    (ledge.py builds what holds such a path)."""
    ways = [f.geom for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("class") in ("footway", "path", "pedestrian", "cycleway", "track") and not surface.raised(f)]
    out = np.zeros(len(k["p"]), bool)
    if not ways or not len(out):
        return out
    pts = shapely.points(k["p"])
    (i, j), far = shapely.STRtree(ways).query_nearest(pts, max_distance=2.5, return_distance=True, all_matches=False)
    if not len(i):
        return out
    q = shapely.get_coordinates(shapely.line_interpolate_point(np.asarray(ways, object)[j], shapely.line_locate_point(np.asarray(ways, object)[j], pts[i])))[:, :2]
    up = k["up"][i]
    out[i] = (((q - k["p"][i]) * up).sum(1) > -.5) & (k["top"][i] - g.sample(survey, *q.T) > 1.2) & (g.sample(survey, *(k["p"][i] + up * 6).T) > k["top"][i] + 1.5)
    for a, b in zip(k["at"], k["at"][1:]):
        out[a:b] = ndimage.maximum_filter1d(ndimage.median_filter(out[a:b].astype(np.uint8), 5, mode="nearest"), 5, mode="nearest") > 0
    return out


def inland(w) -> None:
    """A walk along the water runs on the quay. A map draws it a step or two off, over the brink, and what it is paved with hung down before the wall like a cloth:
    it is moved in until its edge lies behind the coping."""
    from scipy.spatial import cKDTree
    k = w.data.get("ledges")
    if not k or not (on := k["good"]).any():
        return
    p, up, top, sea = k["p"][on], k["up"][on], k["top"][on], k["under"][on]
    tree = cKDTree(p)
    for s in w.data["near"].get("segment", []):
        if s.props.get("class") not in ("footway", "path", "pedestrian", "cycleway") or s.props.get("subclass") in ("sidewalk", "crosswalk") or s.geom.geom_type != "LineString" or s.geom.length < 4 or surface.raised(s):
            continue
        n = max(3, int(s.geom.length) + 1)
        q = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, n)))[:, :2]
        far, i = tree.query(q, distance_upper_bound=4)
        near = np.isfinite(far)
        i = np.where(near, i, 0)
        t = np.gradient(q, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        v, half = ((q - p[i]) * up[i]).sum(1), max(surface.width_of(s), 1.5) / 2
        # behind the slabs along the brink if there is room for both, or else on them
        want = np.where(w.height(*(p[i] + up[i] * (2 * half + 2.2)).T) < top[i] + 1.4, half + 2.2, half + 1.1)
        near &= (np.abs((t * up[i]).sum(1)) < .6) & (v > np.where(sea[i], -3, 0)) & (v < want)  # (one that crosses the wall is a gangway, or steps down to the water; before a dry wall another way may run along its foot)
        if near.sum() < 3:
            continue
        raw = up[i] * np.where(near, want - v, 0)[:, None]
        gap, m = ndimage.label(~near)
        for j in range(1, m + 1):  # past steps that come up through the wall it runs straight on
            e = np.flatnonzero(gap == j)
            if len(e) < 18 and e[0] > 0 and e[-1] < n - 1:
                raw[e] = np.column_stack([np.interp(e, [e[0] - 1, e[-1] + 1], raw[[e[0] - 1, e[-1] + 1], c]) for c in (0, 1)])
        move = ndimage.gaussian_filter1d(ndimage.median_filter(raw, (5, 1), mode="nearest"), 1.5, axis=0, mode="nearest")
        for e, o in ((0, np.arange(n)), (n - 1, np.arange(n)[::-1])):  # its ends go where the next way's go
            move += (raw[e] - move[e]) * np.exp(-o / 2.5)[:, None]
        s.geom = shapely.LineString(q + move).simplify(.08)


def _kept_low(k: dict, over: np.ndarray) -> np.ndarray:
    """Such a stretch over the water is the harbour's wall all the same, and stays as high as the walk on it is elsewhere. Gives the stretches that are to go."""
    over = over.copy()
    for a, b in zip(k["at"], k["at"][1:]):
        wet = k["under"][a:b]
        rest = k["top"][a:b][wet & ~over[a:b]]
        if (quay := over[a:b] & wet).any() and len(rest) > 12:
            k["top"][a:b] = np.where(quay, np.minimum(k["top"][a:b], np.percentile(rest, 60)), k["top"][a:b])
            over[a:b] &= ~quay
    return over


def _ground(k: dict, v: np.ndarray, x: np.ndarray, z: np.ndarray, now: np.ndarray, over: float) -> tuple[np.ndarray, np.ndarray]:
    """The ground beside walls, level up to them: v is how far each point is from the nearest line. The high ground begins `over`
    metres behind it: between points a metre apart the ground is a ramp, and the wall has to hide it."""
    from scipy.spatial import cKDTree
    i = cKDTree(k["p"]).query(np.column_stack([x, z]))[1]
    reach = np.where(v > 0, np.maximum(k["back"][i], over + 1.1), k["out"][i]) + .3
    inside = (np.abs(v) < reach) & k["good"][i]
    return np.where(inside, np.where(v > over, k["top"][i], k["foot"][i]), now), inside


SHORED = .7  # metres behind a wall's line up to where the ground may be filled again beside a street


def again(w) -> None:
    """Pavements and paths are laid level after the walls, and take the ground beside them along: past a wall's brink it would come down before its face, as slabs leaning
    there. It is taken away again, but where a way goes through, and only before walls that still stand: many a wall the survey seemed to see held nothing
    up once the street was laid (paving._unheld), and a pavement would cave in there."""
    from scipy.spatial import cKDTree
    k, g = w.data.get("ledges"), w.grids[0]
    if not k or not k["good"].any():
        return
    v, band = _signed(k["lines"], g, 2.2)
    if not band.any():
        return
    walls = shapely.STRtree([shapely.LineString(q) for q in k["lines"]])
    ways = [f for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f)]
    hit = np.unique(walls.query([f.geom for f in ways], predicate="crosses")[0]) if ways else []
    if len(hit):
        band &= surface.rasterize([(ways[i].geom.buffer(surface.width_of(ways[i]) / 2 + 1.5), 1) for i in hit], g) == 0
    band &= (v < 1.3) & (v > -2)
    if (tar := w.data.get("tar")) is not None and not tar.is_empty:  # nor from under the kerb of a street that runs close behind the wall: it hung down into the ditch
        band &= (v < .35) | (surface.rasterize([(tar.buffer(1.3), 1)], g) == 0)
        if not band.any():
            return
    x, z = g.centres()
    far, i = cKDTree(k["p"]).query(np.column_stack([x[band], z[band]]))
    left = [shapely.LineString(q[0]) for q in w.data.get("embanked") or [] if len(q[0]) > 1]
    if not left:
        return
    stands = k["good"] & (shapely.distance(shapely.union_all(left), shapely.points(k["p"])) < 1)
    G = w.ground[0].copy()
    # nor where the street has been laid level on both sides of it: there it was a trench along the Colosseum's square
    low = np.minimum(*(g.sample(G, *(k["p"] - k["up"] * q).T) for q in (2.7, 3.6)))
    stands &= low < k["foot"] + .5 * np.maximum(k["top"] - k["foot"], .3)
    G[band] = np.where(stands[i] & (far < 2.3), np.minimum(G[band], k["foot"][i] + .02), G[band])
    w.ground[0] = _shored_up(w, g, k, G, stands)


def _shored_up(w, g, k: dict, G: np.ndarray, stands: np.ndarray) -> np.ndarray:
    """The ground right behind a wall is dug down to its foot, and between points a metre apart it comes up again as a ramp two and a half metres broad. Where a street's kerb stands on that
    ramp the ground is filled up as high as the street lies, as near to the wall as its stones still hide the ramp: the cars parked by the river in Paris leaned over."""
    from scipy.spatial import cKDTree
    if (tar := w.data.get("tar")) is None or tar.is_empty:
        return G
    v, band = _signed(k["lines"], g, 2.8)
    band &= (v > SHORED) & (surface.rasterize([(tar.buffer(1.5), 1)], g) > 0)
    if not band.any():
        return G
    x, z = (c[band] for c in np.broadcast_arrays(*g.centres()))
    i = cKDTree(k["p"]).query(np.column_stack([x, z]))[1]
    up = k["up"][i] * (3.6 - v[band])[:, None]
    lies = g.sample(G, x + up[:, 0], z + up[:, 1])
    ok = stands[i] & (np.abs(lies - k["top"][i]) < .6)
    G = G.copy()
    G[band] = np.where(ok, np.maximum(G[band], np.minimum(lies, k["top"][i] + .05)), G[band])
    return G


def sunk(w, x, z) -> np.ndarray:
    """How far under the top of a wall the ground lies at these places, where it was dug away right behind the wall: a tree at a quay's edge stood at the bottom of that, in the harbour."""
    from scipy.spatial import cKDTree
    k, out = w.data.get("ledges"), np.zeros(len(x))
    if not k or not len(x) or not k["good"].any():
        return out
    far, i = cKDTree(k["p"][k["good"]]).query(np.column_stack([x, z]), distance_upper_bound=2.6)
    on = np.flatnonzero(np.isfinite(far))
    if len(on):
        p, up, top = (k[q][k["good"]][i[on]] for q in ("p", "up", "top"))
        side = ((np.column_stack([x, z])[on] - p) * up).sum(1)
        out[on] = np.where(side > 0, np.maximum(top - w.height(x[on], z[on]), 0), 0)
    return out


def afoot(w, x, z) -> np.ndarray:
    """Which of these places lie at the foot of a wall on the water's side, half a metre down or more. The strip there is dug as deep as the bed, but no cell of it counts as water:
    trees whose crowns hang over Colmar's river stood in it with their feet."""
    out, flood = np.zeros(len(x), bool), _flood(w, w.grids[0]) if w.data.get("ledges") and len(x) else None
    if flood is None:
        return out
    r, c = (np.clip(np.rint(v).astype(int), 0, w.grids[0].n - 1) for v in w.grids[0].rc(x, z))
    deep = np.flatnonzero(w.height(x, z) < flood[r, c] - .5)
    if len(deep):
        near, band = _signed(w.data["ledges"]["lines"], w.grids[0], 4)
        out[deep] = (band & (near < 0))[r[deep], c[deep]]
    return out


def sharp(w) -> None:
    """The same edge in the quarter-metre ground round the photographer, where it can be a real one."""
    q, k = w.data.get("close"), w.data.get("ledges")
    if q is None or k is None:
        return
    g, f = w.grids[0], q["grid"]
    q["edge"] = None
    here = [c for c in k["lines"] if shapely.LineString(c).distance(shapely.box(f.cx - f.half, f.cz - f.half, f.cx + f.half, f.cz + f.half)) < 1]
    if not here:
        return
    v, band = _signed(here, f, 4.2)
    x, z = f.centres()
    band &= np.maximum(np.abs(x - f.cx), np.abs(z - f.cz)) < f.half - 9
    if not band.any():
        return
    from scipy.spatial import cKDTree
    G, v, x, z = w.ground[0], v[band], x[band], z[band]
    i = cKDTree(k["p"]).query(np.column_stack([x, z]))[1]
    now = g.sample(G, x, z)
    # the metre grid is level from here on either side; nearer the wall it is a ramp, which this makes a step
    up, down, over = 2.4, -1.5, .2
    inside = (v < up) & (v > down) & k["good"][i]
    at = lambda to: g.sample(G, x + k["up"][i, 0] * (to - v), z + k["up"][i, 1] * (to - v))
    level = at(np.where(v > over, up, down))
    back = at(np.full(len(v), up + .7))  # (on a slant the ramp's last cell reaches a little further in, and a walk would sag along its whole quay)
    sags = (v > over) & (v < up + .7) & (back - np.minimum(level, now) > .1) & (back < k["top"][i] + .3) & k["good"][i]
    inside |= sags
    want = np.where(sags, back, np.where(inside, level, now))
    edge, quiet = np.zeros((f.n, f.n), np.float32), np.zeros((f.n, f.n), bool)
    edge[band], quiet[band] = want - now, inside
    q["edge"], q["quiet"], q["beside"] = edge, quiet, g.sample(G, *np.broadcast_arrays(*f.centres())) + edge


def eased(w, was: np.ndarray, anew: bool = False) -> None:
    """Where the metre grid was laid anew after `sharp`, its quarter-metre edge is one of ground that is gone: it stood up in spikes there. `anew`: the walls are the
    same, and only what they stand between was evened, so the edge is reckoned again (a pavement went over one man's height of hump at the head of Lombard Street)."""
    q = w.data.get("close")
    if q is None or q.get("edge") is None:
        return
    x, z = q["grid"].centres()
    g = w.grids[0]
    new = np.abs(g.sample(w.ground[0], x, z) - g.sample(was, x, z)) > (.004 if anew else .05)
    if anew:
        if told := w.data.get("faced"):  # (`moved` has reckoned those)
            new &= surface.rasterize([(shapely.LineString(c).buffer(4), 1) for c in told if len(c) > 1], q["grid"]) == 0
        edge, quiet = q["edge"], q["quiet"]
        sharp(w)
        if q["edge"] is None:
            q["edge"], q["quiet"] = edge, quiet
        else:
            q["edge"], q["quiet"] = np.where(new, q["edge"], edge), np.where(new, q["quiet"], quiet)
        return
    q["edge"][new], q["quiet"][new] = 0, False


def moved(w, runs: list, reach: float = 2.2) -> None:
    """Where a place tells a wall of its own (things.faced), the ground is high up to that one, not up to where the survey had it, half a step before it:
    what stuck out there showed as gray rock on its face. It ends within the wall, or the wider mesh that is drawn from further off would still come through at every
    bend. `runs`: (line of its face, heights of the top and of the foot along it, how thick it is), the high ground on the side where `_signed` has it."""
    if not runs:
        return
    from scipy.spatial import cKDTree
    w.data.setdefault("faced", []).extend(q for q, *_ in runs)
    lines, foot, thick = [q for q, *_ in runs], np.concatenate([q[2] for q in runs]), np.concatenate([q[3] for q in runs])
    tree, g, q = cKDTree(np.vstack(lines)), w.grids[0], w.data.get("close")
    ends = shapely.union_all([_along(c, reach) for c in lines])  # past its ends the survey's wall goes on
    fine = None
    if q is not None:
        v, near = _signed(lines, q["grid"], reach + 2)
        x, z = (c[near] for c in q["grid"].centres())
        edge = np.zeros((q["grid"].n,) * 2, np.float32) if q.get("edge") is None else q["edge"]
        quiet = np.zeros(edge.shape, bool) if q.get("quiet") is None else q["quiet"]
        fine = v[near], g.sample(w.ground[0], x, z) + edge[near]

    def lowered(v, x, z, now, more):
        i = tree.query(np.column_stack([x, z]))[1]
        out = (v < thick[i] + more) & (v > -reach) & shapely.contains_xy(ends, x, z)
        return np.where(out, np.minimum(now, foot[i]), now), out
    v, band = _signed(lines, g, reach + 1)
    X, Z = (c[band] for c in g.centres())
    w.ground[0][band] = lowered(v[band], X, Z, w.ground[0][band], .3 * g.cell)[0]
    if fine:
        want, out = lowered(fine[0], x, z, fine[1], -.1)
        edge[near] = want - g.sample(w.ground[0], x, z)
        quiet[near] |= out
        q["edge"], q["quiet"] = edge, quiet
        if q.get("beside") is None:
            q["beside"] = g.sample(w.ground[0], *np.broadcast_arrays(*q["grid"].centres())) + edge
        q["beside"][near] = want


def standing(w) -> list[np.ndarray]:
    """The lines of all walls that hold up ground, the survey's and those that a place tells in their stead."""
    return [np.asarray(q[0]) for q in w.data.get("embanked") or [] if len(q[0]) > 1] + list(w.data.get("faced") or [])


def brinks(w, streets: list[tuple], wide: float = 5.0, most: float = 2.0) -> list:
    """What lies between a street for walking and the wall or the railing that keeps people from falling off it belongs to the street: it is as level, and is paved. A survey has it
    as a ridge of spoil with a railing on it. `streets` are (its line, metres from its middle to its side); gives the outlines of those strips."""
    g, y = w.grids[0], w.ground[0]
    held = [shapely.LineString(ln).buffer(.4) for ln in standing(w)]
    held += [f.geom.buffer(.3) for f in w.data["near"].get("infrastructure", []) if f.props.get("class") in ("guard_rail", "handrail", "fence", "wall", "retaining_wall") and f.geom.geom_type == "LineString"]
    lines = [q.buffer(reach, cap_style="flat") for q, reach in streets]
    if not held or not lines:
        return []
    way, edge = (surface.rasterize([(q, 1) for q in shapes], g, all_touched=True) > 0 for shapes in (lines, held))
    n = round(wide / 2 / g.cell)
    room = np.pad(way | edge, n)
    near = ndimage.distance_transform_edt(ndimage.distance_transform_edt(~room) <= n) > n  # (closed by a disk: what is no wider than `wide` between the two)
    strip = near[n:-n, n:-n] & ~way & (ndimage.distance_transform_edt(~edge) * g.cell < wide)
    strip &= surface.rasterize([(f.geom.buffer(.5), 1) for f in w.data["near"].get("building", [])], g) == 0
    far, (i, j) = ndimage.distance_transform_edt(~way, return_indices=True)
    on = way.astype(np.float32)  # (the street's own height, without what lies beside it)
    more = (ndimage.gaussian_filter(y * on, 1 / g.cell) / np.maximum(ndimage.gaussian_filter(on, 1 / g.cell), 1e-3))[i, j] - y
    strip &= (far * g.cell < wide) & (np.abs(more) < most)
    strip = ndimage.binary_opening(strip | way, iterations=max(1, round(.8 / g.cell))) & strip
    if not strip.any():
        return []
    w.ground[0] = (y + more * strip).astype(y.dtype)
    if fine := w.data.get("close"):
        fine["more"] = fine["more"] * (1 - np.clip(g.sample(strip.astype(np.float32), *fine["grid"].centres()), 0, 1))
    from rasterio.features import shapes
    from rasterio.transform import Affine
    at = Affine(g.cell, 0, g.cx - g.half, 0, g.cell, g.cz - g.half)
    out = [q for q in (shapely.geometry.shape(q) for q, v in shapes(strip.astype(np.uint8), mask=strip, transform=at) if v) if q.area > 2]
    w.note("strips between a street and its wall", "inferred", "", f"{sum(q.area for q in out):,.0f} m² laid level with the street")
    return out


def below(w):
    """The cells at the foot of walls, or None where there are none."""
    k, g = w.data.get("ledges"), w.grids[0]
    if k is None or not k["good"].any():
        return None
    v, band = _signed(k["lines"], g, 16)
    from scipy.spatial import cKDTree
    foot = np.zeros((g.n, g.n), bool)
    x, z = g.centres()
    i = cKDTree(k["p"]).query(np.column_stack([x[band], z[band]]))[1]
    y = w.ground[0][band]
    foot[band] = (v[band] < 0) & k["good"][i] & (y < (k["top"][i] + k["foot"][i]) / 2)
    return foot


def _along(ln: np.ndarray, far: float, **how):
    """A strip along a line. Where the line folds so sharply that the whole of it can't be drawn at once, piece by piece."""
    try:
        return shapely.LineString(ln).buffer(far, cap_style="flat", **how)
    except shapely.errors.GEOSException:
        return shapely.union_all([shapely.LineString(q).buffer(far, cap_style="flat", **how).buffer(.01) for q in zip(ln[:-1], ln[1:])])


def cut(w):
    """The ground a wall stands on, with the ramp that is hidden behind it: no paving is to be laid over it in one piece, or the terrace's
    stone would hang down through the wall to the foot of it. None without walls."""
    close, out = w.data.get("close"), []
    for ln in standing(w):
        near = close is not None and close["grid"].contains(ln[:, 0], ln[:, 1], 1).all()
        for side in (-.55, .35) if near else (-2.3, .9):  # the high ground lies to the line's right
            out.append(_along(ln, side, join_style="mitre", single_sided=True))
    return shapely.union_all([q.buffer(.02) for q in out if not q.is_empty]) if out else None


def _worn(trim: str, wall: str) -> str:
    """The coping of a quay that people sit and haul ropes on: hardly paler than the wall, and grayer."""
    a, b = ([int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in (trim, wall))
    m = [.45 * x + .55 * y for x, y in zip(a, b)]
    gray = sum(m) / 3
    return "#" + "".join(f"{round((.55 * x + .45 * gray) * .97):02x}" for x in m)


def stone(where: str, plain, p: dict | None = None):
    """What such walls are built of there. One river is walled in one stone: `kin` keeps its pieces alike."""
    from . import facades as fa
    walls, skin, trim = {
        "france": (("#b3ab9c", "#a9a192", "#bcb4a6"), fa.ASHLAR, ("#c2bbad", "#b7b0a2")), "italy": (("#a5937a", "#9b8b76", "#b09f86"), fa.ASHLAR, ("#c3b8a4",)), "iberia": (("#b3a58a", "#a99d88"), fa.ASHLAR, ("#c4baa6",)),
        "britain": (("#8d8a83", "#97928a", "#7f7b74"), fa.ASHLAR, ("#a9a59c",)), "low": (("#7a4b3c", "#84574a", "#6f4538"), fa.BRICK, ("#878680", "#7b7a75")), "north": (("#8b8985", "#96918b", "#7d7a77"), fa.ASHLAR, ("#a5a29c",)),
        "germany": (("#9a9184", "#a3988a", "#8d8477"), fa.ASHLAR, ("#b1aaa0",)), "alps": (("#918b80", "#9d978c"), fa.ASHLAR, ("#aaa59b",)), "east_europe": (("#978e80", "#a1998b"), fa.ASHLAR, ("#b1aa9e",)), "balkans": (("#b3a88f", "#a79c85"), fa.ASHLAR, ("#c2b9a5",)),
        "greece": (("#b9ae98", "#ada38f"), fa.ASHLAR, ("#cbc3b2",)), "levant": (("#c2ae88", "#b7a480"), fa.ASHLAR, ("#cdbd9c",)), "caucasus": (("#94897a", "#8a8073"), fa.ASHLAR, ("#aca497",)),
    }.get(where, (("#a5a199", "#9c9890", "#aeaaa1"), fa.CONCRETE, ("#b6b2a9",)))
    trim = tuple(_worn(t, t if skin == fa.BRICK else walls[0]) for t in trim)  # (on brick lies bluestone: half of the bricks' red in it, the quays of Bruges and Ghent were edged in pink)
    if p and (p.get("under") or skin == fa.ASHLAR):  # by a river it is of big blocks, black with crust and green where the water stands (viewer/src/facade.ts reads that off `stain` and `reveal`)
        return replace(plain, name="quay", walls=walls[:1], skin=skin, trim=trim[:1], roof=("#656259",), stain=2.4 if p.get("under") else plain.stain, reveal=p["tide"] if p.get("tide") is not None else plain.reveal)
    return replace(plain, walls=walls, skin=skin, trim=trim, roof=("#7d7a73", "#86827a"))


def village(w) -> bool:
    """Whether so little is built for a few kilometres round that it is a village or less, whatever its square is called."""
    if not hasattr(w, "data"):
        return False
    if "village" not in w.data:
        mid = w.data.get("mid")  # (without it nobody knows)
        w.data["village"] = mid is not None and sum(f.geom.area for f in mid.get("building", w.data["near"].get("building", [])) if f.geom.geom_type == "Polygon") < 4e5
    return w.data["village"]


def _holds(w, q: np.ndarray, tops: np.ndarray, now: np.ndarray, back: float = 4.0) -> bool:
    """Whether there is ground behind a wall yet that would come down without it: more than half as high as the wall, along most of it."""
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    s = np.linspace(0, run[-1], max(5, int(run[-1] / 1.5)))
    p = np.column_stack([np.interp(s, run, v) for v in q.T])
    t = np.gradient(p, axis=0)
    p = p + np.column_stack([t[:, 1], -t[:, 0]]) / np.maximum(np.hypot(*t.T), 1e-6)[:, None] * back
    return bool(np.mean(w.height(*p.T) > (np.interp(s, run, tops) + np.interp(s, run, now)) / 2) > .6)


def _grounded(w, q: np.ndarray, y0: np.ndarray, tops: np.ndarray | None = None, most: float = 2.5) -> np.ndarray | None:
    """The feet of a wall let down to the ground as it is now, or None where the brink it was to hold has gone: cliffs are cut to their rock after the walls are found,
    and along Ronda's gorge pieces of wall were left in the air before the face."""
    from . import ornament as o
    q, y0 = np.asarray(q, float), np.asarray(y0, float)
    now = np.asarray(w.height(*(q + o.mitre(q) * .3).T), float)
    gap = y0 - .9 - now  # (raise_wall lets it nine tenths of a metre into the ground)
    if np.median(gap) > most or np.mean(gap > most) > .4:
        # (but where the street still lies behind it, only the ground at its foot went: the river's bed before a stair in Paris. Then it goes down to that)
        if tops is None or np.max(tops - now) > 14 or np.median(gap) > 6 or not _holds(w, q, np.asarray(tops, float), now):
            return None
    return np.where(gap > -.3, now + .6, y0)


def _unspurred(q: np.ndarray, *more: np.ndarray, short: float = 1.5) -> tuple:
    """A wall that steps back a pace and goes on the way it came has no such corner: where two pieces were joined end to end its flagstones stuck out over the street like a tongue."""
    q, more = np.asarray(q, float), [np.asarray(m) for m in more]
    while len(q) > 2:
        d = np.diff(q, axis=0)
        l = np.maximum(np.hypot(*d.T), 1e-6)
        back = ((d[:-1] * d[1:]).sum(1) < -.5 * l[:-1] * l[1:]) & (np.minimum(l[:-1], l[1:]) < short)
        if not back.any():
            break
        i = int(np.argmax(back)) + 1
        q, more = np.delete(q, i, 0), [np.delete(m, i, 0) for m in more]
    return q, *more


def _spot(v) -> tuple:
    return tuple(np.round(np.asarray(v, float), 2))


def _once(runs: list, aside: float = 1.0, apart: float = .5) -> list:
    """No wall is built twice: one that lies all along another, as high as it, is left out. Two rails and two walks of flagstones shimmered through each other, and at its end the walk
    turned round to follow the wrong one."""
    lines = [shapely.LineString(np.asarray(q[0], float)[:, :2]) for q in runs]
    tree, gone = shapely.STRtree(lines), set()
    for i in sorted(range(len(runs)), key=lambda i: lines[i].length):
        a = lines[i]
        for j in tree.query(a, predicate="dwithin", distance=aside) if a.length > .5 else []:
            b = lines[j]
            if j == i or j in gone or b.length < a.length or len(runs[i]) != len(runs[j]) and runs[i][3] != runs[j][3] or a.difference(b.buffer(aside, cap_style="flat")).length > 1.2:
                continue
            p, on = shapely.get_coordinates(a.interpolate([.4 * a.length, .6 * a.length])), b.project(a.interpolate(.5 * a.length))
            way = np.subtract(*shapely.get_coordinates(b.interpolate([min(on + .3, b.length), max(on - .3, 0)])))
            top = np.interp(on, [b.project(shapely.Point(c)) for c in b.coords], runs[j][1])
            if (p[1] - p[0]) @ way > 0 and abs(np.median(runs[i][1]) - top) < apart:
                gone.add(i)
                break
    return [q for i, q in enumerate(runs) if i not in gone]


def _walks(w, walls: list, small: bool, comes: dict, goes: dict) -> list:
    """Of each piece of wall its flagstones (`_deck`), how broad they are where it has none, and how high those lie at the back (`_rear`)."""
    out, wide = [], []
    for q, y1, _, _, _, *far in walls:
        broad, rear = (far[0], None) if far else _rear(w, q, y1, _broad(w, q, y1))
        if (room := _room(w, q)) < broad:
            broad, rear = room, None
        deck, slim, back = None, small or len(far) > 1, 0  # (a path's own ledge is as broad as the path, and no broader)
        full = min(BACK[0], room)  # beside the wall the ground is dug away, up to here: a narrower walk has holes under its rear edge (Hallstatt)
        if full < BACK[0] and _ditch(w, q, y1, full):
            full = BACK[0]  # (better over a street's gutter than a row of holes beside it)
        if slim and (len(far) > 1 or _climbs(w, q, y1, full)[0] > (1.1 if _ditch(w, q, y1, broad) else .5)):
            full = broad
        for back in (full, broad, 1.4, .9) if slim else (full,):  # (under a hillside a narrower one still finds level ground)
            if back <= full:
                deck = _deck(w, q, y1, comes.get(_spot(q[0])), goes.get(_spot(q[-1])), back)
                if deck is not None:
                    break
        out.append((deck, broad, rear))
        wide.append(back if deck is not None and len(far) < 2 else None)
    # where two pieces meet the broader one grows as narrow as the other
    starts, stops = {}, {}
    for v, b in zip(walls, wide):
        for at, i in ((starts, 0), (stops, -1)):
            if b is not None:
                at[_spot(v[0][i])] = min(b, at.get(_spot(v[0][i]), b))
    for k, ((q, y1, *_), b) in enumerate(zip(walls, wide)):
        if b is not None:
            ends = tuple(None if e is None or e >= b else e for e in (stops.get(_spot(q[0])), starts.get(_spot(q[-1]))))
            if ends != (None, None):
                out[k] = _deck(w, q, y1, comes.get(_spot(q[0])), goes.get(_spot(q[-1])), b, ends), *out[k][1:]
    _joined([v[0] for v in out], [v[0] for v in walls])
    return out


def things(w):
    """(outline, tags) of each piece of wall."""
    if not w.data.get("embanked"):
        return
    w.data["embanked"] = _once(w.data["embanked"])
    from . import ships
    over = [f.geom.buffer(surface.width_of(f) / 2) for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString"]
    over = shapely.STRtree(over) if over else None
    crag, own = w.data.get("cliff", {}).get(0), _native(w)
    # a village builds with what it finds; cut blocks are for cities
    from . import facades, harbour
    canals = harbour._in_canals(facades.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation), w.frame.lat, w.frame.lon)
    small = village(w)
    spot = _spot
    comes, goes = {spot(q[0][-1]): q[0][-2] for q in w.data["embanked"] if len(q[0]) > 1}, {spot(q[0][0]): q[0][1] for q in w.data["embanked"] if len(q[0]) > 1}
    walls = [(*_unspurred(q, y1, y0), under, way, *far) for q, y1, y0, under, way, *far in w.data["embanked"]]
    walls = [(q, y1, y0 if under else _grounded(w, q, y0, y1), under, way, *far) for q, y1, y0, under, way, *far in walls
             if np.hypot(*np.diff(q, axis=0).T).sum() > .05]  # (not there and back again: Chicago's river wall had such a spur, and nothing is left of it)
    walls = [v for v in walls if v[2] is not None]
    decks = _walks(w, walls, small, comes, goes)
    for (q, y1, y0, under, way, *far), (deck, broad, rear) in zip(walls, decks):
        ln = shapely.LineString(q)
        crossed = over is not None and len(over.query(ln, predicate="crosses")) > 0
        fall = float(np.median(y1 - y0)) - (1.2 if under else 0)
        # along a tidal river or a harbor in a city people are kept from the edge; a canal is a street, and has none
        port = under and w.data.get("port") is not None and w.grids[0].sample(w.data["port"].astype(np.float32), *np.array(ln.interpolate(.5, normalized=True).coords[0])[:, None])[0] > .5
        kept = under and not small and .9 < fall and not way and not canals and not port  # (nor is a quay that ships lie at fenced off)
        yield ln.buffer(.4, cap_style="flat", join_style="mitre"), {"line": q, "deck": deck, "kept": kept, "tops": y1, "broad": broad, "rear": rear, "feet": y0, "kin": "quay", "tide": ships.water_at(w, ln.buffer(3)) if under else None, "rail": fall > RAIL and not crossed and not port and (not way or bool(far)), "under": under, "port": port, "embankment": True, "arcade": len(far) > 1,
                                                                      **({"stone": own or "#8f897d"} if small or own and crag is not None and _by(w.grids[0], crag, q) else {}),
                                                                      "joins": (comes.get(spot(q[0])), goes.get(spot(q[-1]))), **(way and up_to_a_bridge(w, ln) or dressed_as(w, ln))}


def dressed_as(w, ln) -> dict:
    """Beside paving of cut stone whose colour somebody has told, a wall is of that stone and as smooth: the terrace of a monument is no field wall, however few houses stand near."""
    near = [(q["geom"].distance(ln), q["colour"]) for q in w.data.get("grounds") or [] if q.get("colour") and q["laid"] in ("stone", "paving_stones", "marble", "granite", "tiles")]
    far, colour = min(near, default=(99, None), key=lambda q: q[0])
    if far < 25:
        return {"stone": colour, "dressed": True}
    return before_a_church(w, ln)


def up_to_a_bridge(w, g, far: float = 90.0) -> dict:
    """The walls beside the road up to a bridge are of the bridge's stone, where that is known to be another than the country's."""
    return next(({"stone": b.more["stone"], "dressed": True} for b in w.data.get("bridges") or [] if b.more.get("stone") and b.outline is not None and b.outline.distance(g) < far), {})


def before_a_church(w, g) -> dict:
    """The terrace and the stairs before a great church of cut stone are of that stone, whatever the town builds with (Brussels' cathedral stood on a bank of red brick)."""
    if "minsters" not in w.data:
        near = w.data["near"].get("building", []) if "near" in w.data else []
        w.data["minsters"] = [f.geom for f in near if f.geom.area > 1500 and (f.props.get("class") in ("cathedral", "basilica") or f.props.get("subtype") == "religious" and f.geom.area > 2500) and "brick" not in str(f.props.get("facade_material"))]
    if not (great := next((q for q in w.data["minsters"] if q.distance(g) < 30), None)):
        return {}
    from . import gothic
    c = great.centroid
    return {"stone": "#" + "".join(f"{round(int(h, 16) * .93):02x}" for h in re.findall("..", gothic.stone(w, c.x, c.y)[1:])), "dressed": True}


def _native(w) -> str | None:
    """The colour of the rock of the place, as a wall built of it has: fresher than a weathered face, and so a little paler."""
    seen = w.data.get("rock_seen")
    if seen is None:
        return None
    v = np.clip(np.asarray(seen, float) * 1.25, .05, .6)
    return "#" + "".join(f"{round(255 * (1.055 * c ** (1 / 2.4) - .055)):02x}" for c in v)


def _by(g, crag: np.ndarray, q: np.ndarray) -> bool:
    """Whether a wall stands on or beside bare rock: there it was built of what was broken out of it."""
    r, c = (np.rint(v).astype(int) for v in g.rc(*np.asarray(q)[:, :2].T))
    k = crag.shape[0] // g.n or 1
    n = max(1, round(8 / g.cell))
    return any(crag[max(a * k - n, 0):a * k + n + 1, max(b * k - n, 0):b * k + n + 1].any() for a, b in zip(r, c) if 0 <= a < g.n and 0 <= b < g.n)


def _behind(w, q: np.ndarray, *backs: float) -> tuple[np.ndarray, np.ndarray]:
    """How high the ground lies so many metres behind a wall, metre by metre along it; and how far along that is."""
    ln = shapely.LineString(q)
    s = np.linspace(0, ln.length, max(4, int(ln.length)))
    p = shapely.get_coordinates(shapely.line_interpolate_point(ln, s))
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    return np.stack([w.height(p[:, 0] + t[:, 1] * back, p[:, 1] - t[:, 0] * back) for back in backs]), s


def _climbs(w, q: np.ndarray, y1: np.ndarray, *backs: float) -> np.ndarray:
    """How far over a wall's top the ground lies so many metres behind it."""
    ln = shapely.LineString(q)
    y, s = _behind(w, q, *backs)
    return np.quantile(y - np.interp(s, [ln.project(shapely.Point(c)) for c in q], y1), .9, axis=1)


def _ditch(w, q: np.ndarray, y1: np.ndarray, back: float) -> bool:
    """Whether the ground dug away behind a wall is still open so many metres back."""
    (by, *land), s = _behind(w, q, back + .15, 3.2, 3.8)
    ln = shapely.LineString(q)
    top = np.interp(s, [ln.project(shapely.Point(c)) for c in q], y1)
    return float(np.mean(by < np.minimum(np.max(land, 0), top) - .4)) > .1


def _broad(w, q: np.ndarray, y1: np.ndarray) -> float:
    """How far back from a wall its flagstones can lie before the ground comes up through them."""
    best = .9
    for back, over in zip(BROAD, _climbs(w, q, y1, *BROAD)):
        if over > .01:
            break
        best = back
    return best


BROAD = (1.4, 2.0, 2.8)


HIGH = 1.8  # metres behind a wall's line where the ground has its full height for certain: nearer it is dug down to the wall's foot


def _room(w, q: np.ndarray) -> float:
    """How far back from a wall its flagstones may lie at most: a street that runs along the top keeps its gutter and its kerb. They lay out over
    the yellow lines, beside Tower Bridge."""
    if (tar := w.data.get("tar")) is None or tar.is_empty:
        return math.inf
    ln = shapely.LineString(q)
    p = shapely.get_coordinates(shapely.line_interpolate_point(ln, np.linspace(0, ln.length, max(4, int(ln.length)))))
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    tar = tar.intersection(shapely.box(*ln.buffer(5).bounds))
    for back in np.arange(1.0, BACK[0] + 1.2, .3):
        if shapely.contains_xy(tar, p[:, 0] + t[:, 1] * back, p[:, 1] - t[:, 0] * back).mean() > .1:
            return max(float(back) - .5, HIGH)  # (nearer the ground is dug down, and there would be a ditch)
    return math.inf


def _rear(w, q: np.ndarray, y1: np.ndarray, broad: float) -> tuple[float, np.ndarray | None]:
    """How far back a wall's flagstones reach at least, and how high they lie there at each of its corners. Where the ground stands a finger over the coping they ended short of it,
    and one saw down behind the wall."""
    if broad >= HIGH:
        return broad, None
    from . import ornament as o
    q = np.asarray(q, float)
    x, z = (q - np.asarray(o.mitre([tuple(v) for v in q]), float) * HIGH).T
    lies = np.max([w.height(x + a, z + b) for a, b in ((0, 0), (.5, 0), (-.5, 0), (0, .5), (0, -.5))], 0) + .02
    if np.max(lies - y1) > 1.1:
        return broad, None  # (a bank goes up there)
    return HIGH, np.maximum(lies, np.asarray(y1, float) + .01)


BACK = (2.8, 2.78, 2.3, 1.8, 1.2, .7, .2)  # metres behind the wall's line where its flagstones are bent to the ground; they end in one straight edge a finger above the paving that goes on there, which else came through them in teeth


TAPER = 3.0  # metres before a joint over which the broader of two walks grows as narrow as the other


def _deck(w, q: np.ndarray, y1: np.ndarray, before=None, after=None, broad: float = BACK[0], ends=(None, None)):
    """The walk of flagstones behind a wall, laid on the ground as it comes up: points along it by rows from the back, each x, y, z. None where that is too steep for one. In a village it is
    as narrow as the ground behind the wall is level (`broad`); as one flat slab from bend to bend, it had the ground come up through it (Hallstatt).
    `before`, `after`: where the wall comes from and goes on to, if this is a piece of a longer one: at a bend two pieces share one joint, or a wedge stays open between them.
    `ends`: how broad it is at either joint, where the next piece is narrower."""
    from . import ornament as o
    ln = np.asarray(q, float)
    whole = [*([] if before is None else [before]), *ln, *([] if after is None else [after])]
    m = np.asarray(o.mitre(whole), float)[before is not None:][:len(ln)]
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(ln, axis=0).T))]
    L = run[-1]
    if L < .05:
        return None  # (two corners on one spot: a piece of Chicago's river wall)
    s = np.unique(np.r_[run, np.linspace(0, L, max(2, int(L / 1.5) + 1)), [v for v, e in ((TAPER, ends[0]), (L - TAPER, ends[1])) if e is not None and 0 < v < L]])
    at = lambda v: np.column_stack([np.interp(s, run, v[:, 0]), np.interp(s, run, v[:, 1])])
    c, n, top = at(ln), at(m), np.interp(s, run, y1)
    broad = np.full(len(s), max(broad, .8))
    for e, far in zip(ends, (s, L - s)):
        if e is not None:
            broad = np.minimum(broad, np.interp(far, (0, TAPER), (max(e, .8), broad.max())))
    T = BACK[-1] + (np.array(BACK)[:, None] - BACK[-1]) / (BACK[0] - BACK[-1]) * (broad - BACK[-1])  # (row by row)
    X, Z = c[:, 0] - n[:, 0] * T, c[:, 1] - n[:, 1] * T
    ground = w.height(X, Z)
    if ends == (None, None) and np.quantile(ground[0] - top, .9) > 1.1:
        return None
    level = _land(w, c, n, s, broad) - top
    if (some := level > -2).any() and not some.all():
        level = np.interp(s, s[some], level[some])  # (where the ground behind the wall is gone altogether the walk goes on as it lay)
    level = top + np.maximum(level, -2) + .07  # (and it is no slide down to the bottom)
    down = np.clip((T - .7) / (broad - .7), 0, 1)  # where the wall stands higher than what is behind it, the walk slopes down to that
    Y = np.maximum(ground + .07, (top + .012) * (1 - down) + level * down)
    # between those points the ground goes on rising: each slab is lifted by as much as it comes up through it, and no more, or the walk's rear edge stood on a step over the paving
    f = np.linspace(0, 1, 5)
    a, b = f[:, None, None, None], f[None, :, None, None]
    lerp = lambda V: (V[:-1, :-1] * (1 - b) + V[:-1, 1:] * b) * (1 - a) + (V[1:, :-1] * (1 - b) + V[1:, 1:] * b) * a
    up = np.maximum(w.height(lerp(X), lerp(Z)) + .04 - lerp(Y), 0).max((0, 1))
    lift = np.zeros_like(Y)
    for i, j in ((0, 0), (0, 1), (1, 0), (1, 1)):
        lift[i:len(Y) - 1 + i, j:len(s) - 1 + j] = np.maximum(lift[i:len(Y) - 1 + i, j:len(s) - 1 + j], up)
    Y += lift
    Y[0] = Y[1] - .19
    return np.stack([X, Y, Z], -1), s


def _land(w, c: np.ndarray, n: np.ndarray, s: np.ndarray, broad: np.ndarray, reach: float = 3.0) -> np.ndarray:
    """How high the land lies behind a wall, `broad` metres back. By the wall it is dug away down to the wall's foot (`again`), in places a pace farther than that: such pits of a few metres
    are none of the land's, and the walk must not go down into them."""
    d = np.arange(s[0] - reach, s[-1] + reach + .25, .5)
    at = lambda v: np.interp(d, s, v)
    out = d - np.clip(d, s[0], s[-1])  # (beyond its ends the line runs on straight)
    way = np.where(out[:, None] < 0, c[1] - c[0], c[-1] - c[-2])
    way = way / np.maximum(np.hypot(*way.T), 1e-6)[:, None] * out[:, None]
    x, z = at(c[:, 0]) + way[:, 0], at(c[:, 1]) + way[:, 1]
    near, far = (w.height(x - at(n[:, 0]) * (at(broad) + b), z - at(n[:, 1]) * (at(broad) + b)) for b in (0, .5))
    g = np.where(far - near > .6, far, near)
    k = 2 * int(reach / .5) + 1
    return np.interp(s, d, ndimage.minimum_filter1d(ndimage.maximum_filter1d(g, k), k))


def _joined(decks: list, lines: list) -> None:
    """Two walks that meet at a corner of their wall are as high as each other there: the ground lifts each for itself, and a dark crack ran across the way (Hallstatt)."""
    ends = {}
    for k, q in enumerate(lines):
        if decks[k] is not None:
            for i in (0, -1):
                ends.setdefault((_spot(q[i]), i), k)
    for (at, i), k in ends.items():
        if i == -1 and (n := ends.get((at, 0))) is not None:
            a, b = decks[k][0][:, -1], decks[n][0][:, 0]
            one = np.hypot(*(a - b)[:, [0, 2]].T) < .3
            a[one, 1] = b[one, 1] = np.maximum(a[one, 1], b[one, 1])


def _great(M, ln, run, y1, y0) -> tuple[float, float] | None:
    """Where a wall is high and long enough for boats to be drawn in under the square: a wide low arch in its highest stretch. Returns what it takes of the wall."""
    from . import ornament as o
    from .ornament import HOLE
    if run[-1] < 11:
        return None
    s = np.linspace(4, run[-1] - 4, 24)
    high = np.interp(s, run, np.asarray(y1) - np.asarray(y0))
    u = float(s[np.argmax(high - .04 * abs(s - run[-1] / 2))])
    H = float(np.interp(u, run, np.asarray(y1) - np.asarray(y0)))
    if H < 4.6:
        return None
    h = min(4.4, H - 1.3)
    w = float(np.clip(h * 1.5, h + .5, min(6.5, run[-1] * .5)))
    at = lambda v: np.array([np.interp(v, run, ln[:, 0]), np.interp(v, run, ln[:, 1])])
    a, b = at(u - w / 2), at(u + w / 2)
    d = (b - a) / np.hypot(*(b - a))
    n = np.array(o.out(d))
    proud = max(max(float((at(v) - a) @ n) for v in np.linspace(u - w / 2 - .5, u + w / 2 + .5, 7)), 0) + .27  # clear of the wall where that bends outward
    foot = float(max(np.interp(v, run, y0) for v in (u - w / 2, u, u + w / 2))) - .15
    o.opening(M, tuple(a + n * proud), tuple(d), float(np.hypot(*(b - a))) / 2, round(w * 4) / 4, foot, foot + h, 2, HOLE, frame=.55, proud=.16, sill=False)  # (turned in a ring of long stones: without it the arch was a black sheet hung on a blank wall)
    return u - w / 2 - .9, u + w / 2 + .9


def _vaults(j, M, ln, y1, y0) -> None:
    """In a high wall of rough stone by a harbour or under a terrace: dark arched vaults where boats and nets are kept, and the spouts that drain it."""
    from . import ornament as o
    from .ornament import HOLE
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(ln, axis=0).T))]
    if j.tags.get("tide") is not None:  # nobody stores nets where the sea comes in: over the highest water, or none
        y0 = np.maximum(y0, j.tags["tide"] + 1.0)
    great = _great(M, ln, run, y1, y0)  # the harbour's own wall stands on one wide arch
    for i in range(len(ln) - 1):
        l = float(run[i + 1] - run[i])
        if l < 1.6 or great and great[0] < run[i + 1] and great[1] > run[i]:
            continue
        d, m = (ln[i + 1] - ln[i]) / l, ln[i]
        a = tuple(m + np.array(o.out(d)) * .25)
        for k in range(max(1, int(l / 5.2))):
            u = l * (k + .5) / max(1, int(l / 5.2))
            top, foot = float(np.interp(u, (0, l), y1[i:i + 2])), float(np.interp(u, (0, l), y0[i:i + 2]))
            odd = (int(abs(a[0] * 13 + a[1] * 7)) + 5 * k + j.seed) % 5
            if top - foot > 3.3 and l > 3 and odd < 4:
                w = min(1.5 + .35 * odd, l * .5)
                high = min(top - foot - .9, 1.5 + w * .7)
                o.opening(M, a, d, u, w, foot - .3 if odd else top - .7 - high * .62, foot + high if odd else top - .7, 2, HOLE, frame=0, sill=False)
            elif top - foot > 1.6:
                o.opening(M, a, d, u, .16, foot + (top - foot) * .45, foot + (top - foot) * .45 + .2, 0, HOLE, frame=.03, proud=.02, sill=False)


def _landing(run, y1, bed: float) -> bool:
    """Whether a boat can lie along it: as good as level, and no higher over the bed than one climbs. The rest is a road above a lake, with a railing (Hallstatt)."""
    return float(np.max(y1)) - bed < 5.5 and float(np.ptp(y1)) < .3 + .02 * float(run[-1] - run[0])


def _fenders(j, M, ln, y1, bed: float) -> None:
    """What a quay has where boats come alongside to work, in the north: timbers bolted to its face, a beam along its edge to trip on before the water does it,
    and a ladder now and then."""
    from . import ornament as o
    from .buildings import IRON, TIMBER
    for i in range(len(ln) - 1):
        l = float(np.hypot(*(ln[i + 1] - ln[i])))
        if l < .8 or abs(y1[i + 1] - y1[i]) > .3 * l:
            continue
        d, m = (ln[i + 1] - ln[i]) / l, max(1, round(l / 2.4))
        n = np.array(o.out(d))
        top = lambda u: float(y1[i] + (y1[i + 1] - y1[i]) * u)
        for k in range(m):
            u = (k + .5) / m
            c = ln[i] + d * l * u
            if top(u) - bed < 1.4:
                continue
            M.box(tuple(c + n * .36), tuple(d), (.13, .11), bed - .4, top(u) + .16, TIMBER)
            M.box(tuple(c - n * .02), tuple(d), (l / m / 2, .11), top(u) + .14, top(u) + .34, TIMBER, under=True)
            if (int(abs(c[0]) * 3 + abs(c[1]) * 5) + j.seed) % 9 == 0:
                e = c + d * min(.8, l / m / 2)
                for q in (-.22, .22):
                    M.box(tuple(e + d * q + n * .34), tuple(d), (.03, .03), bed - .2, top(u) + .75, IRON)
                for r in np.arange(bed, top(u) + .1, .3):
                    M.box(tuple(e + n * .34), tuple(d), (.22, .018), float(r), float(r) + .035, IRON, under=True)


def _moorings(M, ln, y1, bed: float) -> None:
    """Along a quay that ships lie at: black rubber on its face every five metres, and an iron bollard on its edge every fifteen."""
    from . import ornament as o
    from .buildings import IRON
    run = 2.5
    for i in range(len(ln) - 1):
        l = float(np.hypot(*(ln[i + 1] - ln[i])))
        if l < .3:
            continue
        d = (ln[i + 1] - ln[i]) / l
        n = np.array(o.out(d))
        while run < l:
            c, y = ln[i] + d * run, float(y1[i] + (y1[i + 1] - y1[i]) * run / l)
            spot = int(abs(c[0]) + abs(c[1]))
            if y - bed > 1.6:
                M.box(tuple(c + n * .4), tuple(d), (.17 + .05 * (spot % 3), .15), max(bed, y - 1.7), y - .2, IRON, under=True)
                if spot % 3 == 0:
                    b = c - n * .55 + d * 1.1
                    M.box(tuple(b), tuple(d), (.13, .13), y, y + .34, IRON)
                    M.box(tuple(b), tuple(d), (.21, .19), y + .34, y + .46, IRON, under=True)
            run += 5.0
        run -= l


def _arcade(M, ln, y1, y0) -> None:
    """A high wall under a path is a row of arches filled in: that takes less stone and stands as firm. Each is a round-headed niche, turned in the wall's own stone with no rim to it."""
    from . import ornament as o
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(ln, axis=0).T))]
    at = lambda s: np.array([np.interp(s, run, ln[:, 0]), np.interp(s, run, ln[:, 1])])
    n = int(run[-1] / 4.4)
    for k in range(n):
        s = run[-1] * (k + .5) / n
        a, b, top = at(s - 1.3), at(s + 1.3), float(np.interp(s, run, y1))
        low = float(np.interp([s - 1.3, s, s + 1.3], run, y0).max())
        if top - low < 3.3 or np.hypot(*(b - a)) < 2.5:
            continue  # (nor does an arch go round a corner)
        d = (b - a) / np.hypot(*(b - a))
        bulge = max(float((at(s + q) - a) @ np.array(o.out(d))) for q in (-.6, 0, .6))
        o.opening(M, tuple(a + np.array(o.out(d)) * (.25 + max(bulge, 0))), d, 1.3, 2.4, max(low + .2, top - 4.3), top - .75, 2, frame=0, sill=False, hollow=True)


def _railing(M, ln, y, crossed=False) -> None:
    """Posts, a hand rail and two bars that follow the wall's slope, as they stand along any harbour; `crossed`: a white one with a cross in every bay, as round a square over the sea."""
    from .buildings import IRON, TRIM
    for i in range(len(ln) - 1):
        l = float(np.hypot(*(ln[i + 1] - ln[i])))
        if l < .3 or abs(y[i + 1] - y[i]) > .45 * l:  # (nobody leans on a wall's end that runs down to the water)
            continue
        d, n = (ln[i + 1] - ln[i]) / l, max(1, round(l / 1.7))
        m = (-d[1], d[0])

        def bar(a, b, low, high, half, kind):
            """From `a` to `b` along the wall, each (x, z, height of the coping); `low` and `high` over that."""
            for f in (1, -1):
                M.face([(q[0] + m[0] * half * f, q[2] + h, q[1] + m[1] * half * f) for q, h in ((a, low), (b, low), (b, high), (a, high))[::f]], (m[0] * f, 0.0, m[1] * f), kind)
            for h, up in ((high, -1), (low, 1)):
                M.face([(q[0] + m[0] * half * f, q[2] + h, q[1] + m[1] * half * f) for q, f in ((a, 1), (b, 1), (b, -1), (a, -1))[::-up]], (0.0, -float(up), 0.0), kind)
        at = [(*(ln[i] + d * l * k / n), float(y[i] + (y[i + 1] - y[i]) * k / n)) for k in range(n + 1)]
        for a, b in zip(at, at[1:]):
            if crossed:
                M.box(a[:2], tuple(d), (.05, .05), a[2] - .1, a[2] + 1.08, TRIM)
                bar(a, b, .98, 1.05, .045, TRIM)
                bar(a, b, .10, .15, .03, TRIM)
                a, b = ((*(np.array(p[:2]) + d * .05 * e), p[2]) for p, e in ((a, 1), (b, -1)))
                for (p, q), (r, t) in (((.12, .19), (.92, .99)), ((.92, .99), (.12, .19))):
                    for f in (1, -1):
                        P = [(a[0], a[2] + p, a[1]), (b[0], b[2] + r, b[1]), (b[0], b[2] + t, b[1]), (a[0], a[2] + q, a[1])][::f]
                        M.face([(x + m[0] * .02 * f, h, z + m[1] * .02 * f) for x, h, z in P], (m[0] * f, 0.0, m[1] * f), TRIM)
                continue
            M.box(a[:2], tuple(d), (.022, .022), a[2] - .1, a[2] + 1.02, IRON)
            for h, r in ((1.0, .022), (.66, .011), (.33, .011)):
                bar(a, b, h - r, h + r, r, IRON)


BEND = math.cos(math.radians(32))  # what turns by more has a corner


def _facing(ln: np.ndarray, before=None, after=None) -> np.ndarray:
    """Which way a wall looks at each of its points, x, y and z. `before` and `after`: the next points of the pieces it joins."""
    e = np.diff(np.vstack([*([before] if before is not None else []), ln, *([after] if after is not None else [])]), axis=0)
    e = e / np.maximum(np.hypot(*e.T), 1e-6)[:, None]
    n = np.column_stack([-e[:, 1], e[:, 0]])
    at = np.arange(len(ln)) + (before is not None)
    a, b = n[np.maximum(at - 1, 0)], n[np.minimum(at, len(n) - 1)]
    s = a + b
    s /= np.maximum(np.hypot(*s.T), 1e-6)[:, None]
    if ((a * b).sum(1) < BEND).any():  # (one normal to a point: a wall with a corner in it keeps its flat sides)
        s = np.where(((a * b).sum(1) < BEND)[:, None], np.nan, s)
    return np.column_stack([s[:, 0], np.zeros(len(s)), s[:, 1]])


def raise_wall(j, M, look, rng):
    """Coursed stone with a coping, and a parapet over a deep drop."""
    from . import facades as fa
    from . import harbour
    from . import ornament as o
    from .buildings import BLANK, TRIM
    from .spans import FLAGS
    ln, y1, y0 = j.tags["line"], np.asarray(j.tags["tops"]), np.asarray(j.tags["feet"])
    if j.tags.get("fitted"):
        from . import ishigaki
        return ishigaki.raise_wall(M, ln, y1, y0, *j.tags.get("joins", (None, None))), False, True
    m, round_ = o.mitre(ln), _facing(ln, *(j.tags.get("joins") or (None, None)))
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(ln, axis=0).T))] + (j.seed % 100) * .9
    working = False
    iron = j.tags["rail"] and j.family.skin == fa.RUBBLE  # over rough stone people put up a railing; a parapet is for a quay of cut blocks
    rail = .92 if j.tags["rail"] and not iron else .06
    for half, back, a, b, kind in ((.25, .25, y0 - .9, y1 + rail - (.16 if rail > .5 else .22), BLANK), (.31, .31 if rail > .5 else .45, y1 + rail - (.16 if rail > .5 else .22), y1 + rail, TRIM)):
        U, D = ln - m * back, ln + m * half
        for side, s, t in ((D, a, b), (U[::-1], a[::-1], b[::-1])):
            for i in range(len(side) - 1):
                o_ = len(M.N)
                M.upright(side[i], side[i + 1], s[i], t[i], t[i + 1], kind, y0b=s[i + 1])
                if side is D and len(M.N) == o_ + 4:  # a wall that bends a little is one wall, not a row of flat boards, each in a light of its own
                    flat = M.N[o_]
                    p, q = (flat if v[0] != v[0] else tuple(map(float, v)) for v in (round_[i], round_[i + 1]))
                    M.N[o_:] = [p, q, q, p]
        for p, r, i in ((U[0], D[0], 0), (D[-1], U[-1], -1)):
            M.upright(p, r, a[i], b[i], b[i], kind)
        if kind == TRIM:
            for i in range(len(ln) - 1):
                q = [(U[i][0], b[i], U[i][1]), (U[i + 1][0], b[i + 1], U[i + 1][1]), (D[i + 1][0], b[i + 1], D[i + 1][1]), (D[i][0], b[i], D[i][1])]
                M.face(q[::-1], (0.0, 1.0, 0.0), TRIM, [M.lay(p[0], p[2]) for p in q[::-1]])
    if j.tags.get("arcade"):
        _arcade(M, ln, y1, y0)
    elif working := j.family.skin == fa.RUBBLE and j.tags.get("under") and j.where not in harbour.SOUTH and _landing(run, y1, float(np.max(y0))):
        _fenders(j, M, ln, y1, float(np.max(y0)))
    elif j.family.skin == fa.RUBBLE and not j.tags.get("under"):  # (no cellar opens into the sea)
        _vaults(j, M, ln, y1, y0)
    if j.tags.get("port") and not working and not j.tags.get("arcade"):
        _moorings(M, ln, y1, float(np.max(y0)))
    if j.tags.get("kept") and not j.tags["rail"]:
        _railing(M, ln, y1 + rail)
    if iron and not working:
        _railing(M, ln, y1 + rail, crossed=j.where == "italy" and float(np.max(y1 - y0)) > 4.6 and not j.tags.get("arcade") and run[-1] - run[0] > 9 and float(np.ptp(y1)) < .12 * (run[-1] - run[0]))
    # farther from the photographer the ground only comes up to its height a metre behind the wall: a walk of flagstones hides that
    if j.tags.get("deck") is not None:
        P, along = j.tags["deck"]
        off = shapely.distance(shapely.LineString(ln), shapely.points(P[..., 0], P[..., 2]))  # (slabs of one size, however broad the walk is)
        for r in range(len(P) - 1):
            for i in range(len(along) - 1):
                q = [P[r + 1][i], P[r + 1][i + 1], P[r][i + 1], P[r][i]]
                M.face([tuple(map(float, p)) for p in q], (0.0, 1.0, 0.0), FLAGS, [(run[0] + along[i + b], float(off[r + a, i + b])) for a, b in ((1, 0), (1, 1), (0, 1), (0, 0))])
        return float(np.max(y1)) + rail, False, True
    broad = j.tags.get("broad", 2.8)
    N, F = ln - m * .2, ln - m * broad
    back = y1 + .01 if j.tags.get("rear") is None else np.asarray(j.tags["rear"], float)
    for i in range(len(ln) - 1):
        q = [(F[i][0], back[i], F[i][1]), (F[i + 1][0], back[i + 1], F[i + 1][1]), (N[i + 1][0], y1[i + 1] + .04, N[i + 1][1]), (N[i][0], y1[i] + .04, N[i][1])]
        M.face(q[::-1], (0.0, 1.0, 0.0), FLAGS, [(run[i], .2), (run[i + 1], .2), (run[i + 1], broad), (run[i], broad)])
    return float(np.max(y1)) + rail, False, True
