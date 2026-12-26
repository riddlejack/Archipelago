"""What the ground is made of and what colour it is, on each ring."""

from __future__ import annotations

import math
import re
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import cv2
import numpy as np
import shapely
from scipy.spatial import cKDTree
from shapely.ops import substring
from . import nd as ndimage

from . import geo
from .raster import Grid, closed

# the viewer's material table (viewer/src/ground.ts) keeps the same order
SOIL, GRASS, FOREST, ASPHALT, PAVING, SAND, ROCK, GRAVEL, FIELD, SNOW, SCRUB, BED, COBBLE, PITCH, ROOFTOP, DECK = range(16)
NAMES = "soil grass forest asphalt paving sand rock gravel field snow scrub bed cobble pitch rooftop deck".split()

# linear albedo where nothing measured says otherwise
ALBEDO = np.array([
    [.17, .125, .085], [.075, .115, .035], [.055, .06, .03], [.075, .075, .077], [.26, .25, .235], [.40, .33, .23], [.23, .215, .195], [.24, .215, .18],
    [.16, .14, .065], [.80, .82, .85], [.13, .125, .06], [.12, .115, .09], [.17, .16, .15], [.07, .13, .05], [.2, .2, .2], [.2, .15, .1]], np.float32)

WC = {10: FOREST, 20: SCRUB, 30: GRASS, 40: FIELD, 50: PAVING, 60: SOIL, 70: SNOW, 80: BED, 90: GRASS, 95: FOREST, 100: SCRUB}

LAND_USE = {
    "grass": GRASS, "park": GRASS, "garden": GRASS, "lawn": GRASS, "village_green": GRASS, "cemetery": GRASS, "grave_yard": GRASS, "meadow": GRASS, "golf_course": GRASS,
    "fairway": GRASS, "green": PITCH, "bunker": SAND, "beach": SAND, "sand": SAND, "dune": SAND, "forest": FOREST, "wood": FOREST, "scrub": SCRUB, "heath": SCRUB,
    "pitch": PITCH, "playground": SAND, "farmland": FIELD, "orchard": GRASS, "vineyard": SOIL, "allotments": GRASS, "bare_rock": ROCK, "rock": ROCK, "stone": ROCK,
    "scree": GRAVEL, "shingle": GRAVEL, "glacier": SNOW, "wetland": GRASS, "grassland": GRASS, "pedestrian": PAVING, "plaza": PAVING, "pier": DECK, "track": PITCH,
    "parking": ASPHALT, "runway": ASPHALT, "taxiway": ASPHALT, "apron": ASPHALT, "construction": SOIL, "quarry": GRAVEL, "recreation_ground": GRASS, "fell": SCRUB,
    "tree_row": GRASS, "cliff": ROCK, "breakwater": ROCK, "groyne": ROCK, "jetty": PAVING, "mole": PAVING, "quay": PAVING,
}

ROAD_WIDTH = {"motorway": 15, "trunk": 13, "primary": 12, "secondary": 10.5, "tertiary": 9, "residential": 8, "living_street": 6, "unclassified": 6, "service": 4.5,
              "pedestrian": 6, "track": 3, "footway": 2, "path": 1.4, "cycleway": 2.4, "bridleway": 2, "steps": 2.2, "unknown": 5}
# streets laid out for parked cars on both sides and two lanes between
WIDE = {"residential": 11, "tertiary": 13, "secondary": 15, "primary": 17, "unclassified": 8}
WIDE_LANDS = {"US", "CA", "AU", "NZ", "MX", "AR", "UY", "PY", "ZA"}
CARRIAGE = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "living_street", "unclassified", "service", "unknown"}
SURFACE = {"paved": ASPHALT, **dict.fromkeys(("paving_stones", "sett", "cobblestone", "unhewn_cobblestone"), PAVING), "unpaved": GRAVEL, "gravel": GRAVEL, "dirt": SOIL}


# what the map says an open place is laid with, and the lands whose squares are laid with small stones where it says nothing
LAID_WITH = {**dict.fromkeys(("sett", "cobblestone", "unhewn_cobblestone", "cobblestone:flattened", "pebblestone"), COBBLE), **dict.fromkeys(("paving_stones", "stone", "bricks", "brick", "marble", "granite", "tiles"), PAVING),
             **dict.fromkeys(("asphalt", "concrete", "concrete:plates"), ASPHALT), **dict.fromkeys(("gravel", "fine_gravel", "compacted"), GRAVEL), **dict.fromkeys(("ground", "dirt", "earth", "unpaved"), SOIL), "grass": GRASS, "wood": DECK, "sand": SAND, "rock": ROCK}
OPEN = {"pedestrian", "plaza", "marketplace", "parking", "playground", "jetty", "quay"}
SMALL_STONES = set("IT VA SM CZ SK PL AT DE HU LU BE DK SE LV LT EE PT".split())


MOLES = {"breakwater", "groyne", "mole", "jetty"}  # stone in the sea
LAID = MOLES | {"quay", "pier", "parking"}


def rasterize(shapes, grid: Grid, dtype=np.uint8, all_touched=False, fill=0):
    """Burn (geometry, value) pairs, later ones on top."""
    from rasterio.features import rasterize as burn
    from rasterio.transform import Affine
    shapes = [(g, v) for g, v in shapes if g is not None and not g.is_empty]
    if len(shapes) > 50:  # (each one is walked corner by corner: not those that lie outside)
        lo = shapely.bounds(np.array([g for g, _ in shapes], object))
        h = grid.half + 2 * grid.cell
        inside = (lo[:, 2] > grid.cx - h) & (lo[:, 0] < grid.cx + h) & (lo[:, 3] > grid.cz - h) & (lo[:, 1] < grid.cz + h)
        shapes = [q for q, k in zip(shapes, inside) if k]
    h = grid.half + 3 * grid.cell  # (nor the far shores of a sea that is here but for a corner: Stockholm's has a thousand islands)
    shapes = [(cut(g, grid.cx - h, grid.cz - h, grid.cx + h, grid.cz + h) if shapely.get_num_coordinates(g) > 1500 and _beyond(g, grid, h) else g, v) for g, v in shapes]
    shapes = [(g, v) for g, v in shapes if not g.is_empty]
    out = np.full((grid.n, grid.n), fill, dtype)
    if shapes:
        t = Affine(grid.cell, 0, grid.cx - grid.half, 0, grid.cell, grid.cz - grid.half)
        burn(shapes, out=out, transform=t, all_touched=all_touched)
    return out


def _beyond(g, grid: Grid, h: float) -> bool:
    a, b, c, d = g.bounds
    return a < grid.cx - 2 * h or b < grid.cz - 2 * h or c > grid.cx + 2 * h or d > grid.cz + 2 * h


def beside(shapes: list, where: np.ndarray, grid: Grid, by: float) -> np.ndarray:
    """Which of these outlines have, within `by` metres of the box round them, a cell of `where`: the others need not be widened and burnt to ask about those cells."""
    if not len(shapes):
        return np.zeros(0, bool)
    q = np.array(shapes, object)
    whole = np.zeros((grid.n + 1, grid.n + 1), np.int64)
    whole[1:, 1:] = where.cumsum(0).cumsum(1)
    lo = np.nan_to_num(shapely.bounds(q), nan=1e9)
    edge = lambda v, c, more: np.clip(np.floor((v - c + grid.half) / grid.cell).astype(int) + more, 0, grid.n)
    a, b, c, d = edge(lo[:, 0] - by, grid.cx, 0), edge(lo[:, 1] - by, grid.cz, 0), edge(lo[:, 2] + by, grid.cx, 1), edge(lo[:, 3] + by, grid.cz, 1)
    return whole[d, c] - whole[b, c] - whole[d, a] + whole[b, a] > 0


def cut(shapes, x0: float, z0: float, x1: float, z1: float):
    """shapely.clip_by_rect, which is quick, but throws where an edge of the box leaves two corners of a ring (Nuremberg was not built for one): then the slow way."""
    try:
        return shapely.clip_by_rect(shapes, x0, z0, x1, z1)
    except shapely.errors.GEOSException:
        return shapely.intersection(shapely.make_valid(shapes), shapely.box(x0, z0, x1, z1))


def warmth(lat: float, month: float, elevation):
    """The month's usual temperature inland at this latitude, less 6.5 degrees a kilometre."""
    a = abs(lat)
    year = 27.5 - .0085 * a**2
    swing = min(a * .33, 17)
    peak = 7.5 if lat >= 0 else 1.5  # the warmest month
    t = year + swing * np.cos((month - peak) / 12 * 2 * np.pi)
    return t - .0065 * np.maximum(elevation, 0)


def freezing(lat: float, month: int, elevation: np.ndarray) -> np.ndarray:
    """Where snow could lie: near or under freezing, with room for a cold year."""
    return warmth(lat, month, elevation) < 7


WARM = 1.15  # times as red as blue, from which a rock's hue is another than snow's


def patchy(w) -> dict | None:
    """What the viewer needs to lay the snow of a mountain in patches where the satellite blends it with the rock between: from what height it lies,
    and the colour of that rock. A cell counts as all snow from the brightness at which it would have been called so (build.py)."""
    low, bare, hues = [], [], []
    for r in range(1, min(len(w.grids), 3)):  # (further out the land lies lower for the Earth's own curve)
        k, c = w.data["classes"][r], w.data["colours"][r]
        snow = k == SNOW
        if snow.sum() < 40:
            continue
        low.append(float(np.percentile(w.ground[r][snow], 4)))
        near = ndimage.binary_dilation(snow, iterations=max(2, int(400 / w.grids[r].cell))) & np.isin(k, (ROCK, SOIL, GRAVEL)) & (w.ground[r] > low[-1])
        if near.sum() > 200:
            lum = c[near] @ np.array([.3, .6, .1], np.float32)
            bare.append(np.median(c[near][lum <= np.percentile(lum, 12)], 0))  # what lies bare at that height, and not what is half white
        high = c[np.isin(k, (ROCK, GRAVEL)) & (w.ground[r] > low[-1] - 250)]
        lum = high @ np.array([.3, .6, .1], np.float32)
        if (lit := high[(lum > .06) & (lum < .2)]).shape[0] > 500:  # (shade is blue, and so is snow)
            hues.append((float(np.median(lit[:, 0] / np.maximum(lit[:, 2], 1e-3))), len(lit)))
    if not low:
        return None
    rock = np.mean(bare, 0) if bare else ALBEDO[ROCK]
    grey = float(rock @ np.array([.3, .6, .1]))
    rock = (rock / max(grey, 1e-3) * .5 + .5) * np.clip(grey, .07, .17)  # (never as dark as a shadow, nor as green as what grows about it)
    warm = float(np.average([a for a, _ in hues], weights=[b for _, b in hues])) if hues else 1.
    # where the rock is warm, a pale face is told from one with snow in it by its hue: limestone in the Alps of Provence was white with snow in August
    return dict(**({"warm": round(warm, 3)} if warm > WARM else {}), low=round(min(low) - 120, 1), bare=[round(float(v), 4) for v in rock], white=[round(float(v), 4) for v in ALBEDO[SNOW]], full=.25)


def width_of(seg) -> float:
    p = seg.props
    lane = p.get("country") and p.get("class") in ("residential", "unclassified", "living_street")
    if p.get("fits"):
        return min(p["fits"], 5.0) if lane else p["fits"]  # a drive across the fields is not a street, whatever the country builds in town
    if p.get("between"):  # from kerb to kerb, where those were seen (breadth.py)
        return p["between"]
    for r in p.get("width_rules") or []:
        # (a main street less than three metres wide from kerb to kerb is a slip of somebody's hand)
        if r.get("value") and (r["value"] >= 3 or p.get("class") not in ("motorway", "trunk", "primary", "secondary", "tertiary")):
            return float(min(r["value"], 40))
    w = p.get("open") or ROAD_WIDTH.get(p.get("class"), 4)
    return min(w, 5.5) if lane else w


def country(grid: Grid, wc: np.ndarray | None, over: dict) -> None:
    """Mark the roads that run through open country (`country` in their properties): narrower, and seldom kerbed. One that comes in
    from far off is judged by what of it is on the map. `apart` is said of those with no town round about either: an avenue through
    a city's park, or along its water, is built as the city builds."""
    if wc is None:
        return
    built, about = (ndimage.gaussian_filter((wc == 50).astype(np.float32), d / grid.cell, truncate=2.5) for d in (50, min(250, grid.half / 3)))
    for s in over.get("segment", []):
        x, z = _along(s.geom)
        on = grid.contains(x, z)
        x, z = (x[on], z[on]) if on.any() else (x, z)
        j, i = (np.clip(np.rint(a).astype(int), 0, grid.n - 1) for a in grid.rc(x, z))
        s.props["country"] = bool(np.median(built[j, i]) < .12)
        s.props["apart"] = s.props["country"] and bool(np.median(about[j, i]) < .25)


def _along(geom, step: float = 12) -> tuple[np.ndarray, np.ndarray]:
    if geom.geom_type != "LineString" or geom.length < 1e-6:
        q = geom.centroid
        return np.array([q.x]), np.array([q.y])
    at = np.arange(min(step, geom.length) / 2, geom.length, step)
    xy = shapely.get_coordinates(shapely.line_interpolate_point(geom, at))
    return xy[:, 0], xy[:, 1]


def walled(geom, grid: Grid, ground: np.ndarray) -> float:
    """How much of a road runs with a rock wall or a slope too steep to stand on close by on both hands, as in a gorge."""
    if geom.geom_type != "LineString" or geom.length < 20:
        return 0.0
    at = np.arange(5, geom.length - 5, 10)
    a, b = (shapely.get_coordinates(shapely.line_interpolate_point(geom, at + d)) for d in (-4, 4))
    c, t = (a + b) / 2, b - a
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    n, here = np.column_stack([-t[:, 1], t[:, 0]]), grid.contains(c[:, 0], c[:, 1], 45)
    if not here.any():
        return 0.0
    c, n = c[here], n[here]
    base, both = grid.sample(ground, c[:, 0], c[:, 1]), np.ones(len(c), bool)
    for side in (-1, 1):
        rise = np.array([(grid.sample(ground, *(c + n * side * d).T) - base) / d for d in (14, 20, 28, 40)])
        both &= rise.max(0) > .8
    return float(both.mean())


OPEN_ONE_WAY = {"trunk": 9.5, "primary": 8, "secondary": 7}  # half of a road with a strip between its two ways


# what lies between the tar and what grows, and how wide: in a land that mows its verges, next to nothing
BESIDE = {"none": (GRASS, 0), "grass": (SOIL, .35), "soil": (SOIL, 1.3), "paved": (GRAVEL, .9)}


def open_roads(w) -> None:
    """How wide the roads through open country are where the map does not say: as whoever looked told us, or as that country builds
    them, which is two lanes. A gorge's road is no street either, however much bare rock looks like roofs from space, and is
    narrower still."""
    from . import dossier, road_tables

    look = road_tables.look(w.place.get("cc"), w.place.get("rc"))
    usual = dict(look.width_open)
    usual["trunk"] = usual["primary"] + .5
    said = {}
    for c in usual:
        f = dossier.fact(w, f"road.{c}.width")
        if f and f.how == "told" and isinstance(f.value, (int, float)):
            said[c] = float(f.value)
    houses = [f.geom for f in w.data["near"].get("building", [])]
    tree, tight = shapely.STRtree(houses) if houses else None, 0
    for r, scope in ((0, "near"), (1, "mid")):
        for s in w.data[scope].get("segment", []):
            p, c = s.props, s.props.get("class")
            p.pop("open", None)
            p["beside"] = BESIDE.get(look.shoulder_open, (GRASS, 0)) if look.shoulder_open != "gravel" else (GRAVEL, look.shoulder_width + .5)
            if p.get("subtype") != "road" or c not in CARRIAGE or raised(s) and s.geom.length > 60:
                continue
            gorge = c not in ("motorway", "service") and walled(s.geom, w.grids[r], w.ground[r]) > .3
            if gorge and not p.get("country"):  # a street between tall houses, where the ground was taken from their roofs?
                x, z = _along(s.geom, 20)
                gorge = tree is None or len(np.unique(tree.query(shapely.points(x, z), predicate="dwithin", distance=25)[0])) < .3 * len(x)
            if gorge:
                p["country"] = p["apart"] = True
                tight += r == 0
            if p.get("apart") and c in usual:
                p["open"] = said.get(c) or (min(OPEN_ONE_WAY.get(c, 4.5), usual[c] + 2) if one_way(s) else min(usual[c], 6.4) if gorge else usual[c])
    if tight:
        w.note("road through a gorge", "inferred", "", f"{tight} pieces of road have rock on both hands: laid as two narrow lanes with no kerbs")


def _surfaces(seg) -> list[tuple]:
    """A road in pieces of one surface each: (line, material or None where nobody has said)."""
    return [(line, SURFACE.get(said)) for line, said in pieces(seg, SURFACE)]


def pieces(seg, known) -> list[tuple]:
    """The same with the mapper's own word, of those that are `known`."""
    from shapely.ops import substring
    said, line = [r for r in seg.props.get("road_surface") or [] if r.get("value") in known], seg.geom
    if not said or line.geom_type != "LineString" or any(not r.get("between") for r in said):
        return [(line, said[0]["value"] if said else None)]
    out, at = [], 0.0
    for r in sorted(said, key=lambda r: r["between"][0] or 0):
        a, b = r["between"][0] or 0, r["between"][1] or 1
        if a > at + 1e-3:
            out.append((substring(line, at, a, normalized=True), None))
        out.append((substring(line, a, b, normalized=True), r["value"]))
        at = max(at, b)
    if at < 1 - 1e-3:
        out.append((substring(line, at, 1, normalized=True), None))
    return out


def _built(seg, cc: str | None) -> float:
    """How wide a road is by the map's word, or else as this country lays them out."""
    p, c = seg.props, seg.props["class"]
    if p.get("between"):
        return p["between"]
    if cc not in WIDE_LANDS or c not in WIDE or p.get("open") or any(r.get("value") for r in p.get("width_rules") or []):
        return width_of(seg)
    return min(WIDE[c], 9.5) if one_way(seg) else WIDE[c]


def fit_decks(segments, cc: str | None) -> None:
    """A road goes over its bridge as wide as it comes to it, or its lanes and lines jump there."""
    for s in segments:
        if s.props.get("subtype") == "road" and s.props.get("class") in CARRIAGE and raised(s):
            s.props.pop("fits", None)
            s.props["fits"] = round(float(_built(s, cc)), 2)


def fit_roads(segments, buildings, cc: str | None) -> None:
    """Settle how wide each road is, once for everything that asks: as mapped, else as this country builds them, and never
    wider than the houses on either side leave room for."""
    roads = [s for s in segments if s.props.get("subtype") == "road" and s.props.get("class") in CARRIAGE and s.geom.length > 1]
    walls = [q for f in buildings if not f.props.get("is_underground") and f.geom.area > 25 for q in getattr(f.geom, "geoms", [f.geom])]
    tree = shapely.STRtree(walls) if walls else None
    rails = shapely.union_all([s.geom for s in segments if s.props.get("subtype") == "rail" and s.props.get("class") == "tram" and not raised(s)])
    for s in roads:
        p, c = s.props, s.props["class"]
        if not raised(s):  # (a deck was given its road before)
            p.pop("fits", None)
        p.pop("tracks", None)
        wide = width_of(s) if raised(s) else _built(s, cc)
        if tree is not None and not raised(s) and not p.get("between"):
            at = shapely.points([s.geom.interpolate(d).coords[0][:2] for d in np.arange(min(6, s.geom.length / 2), s.geom.length, 9)])
            i, d = tree.query_nearest(at, max_distance=20, return_distance=True, all_matches=False)
            # a corner or a gatehouse may stand in the way at one spot; a tenth of the street may not
            if len(d) > .35 * len(at):
                wide = min(wide, max(2.8, 2 * float(np.quantile(np.concatenate([d, np.full(len(at) - len(d), 20.0)]), .1)) - 2.2))
        if not rails.is_empty and not raised(s) and s.geom.length > 4:  # tram tracks lie in the road and not over its kerb
            along = rails.intersection(s.geom.buffer(wide / 2 + .8, cap_style="flat"))
            if along.length > .6 * s.geom.length:
                off = shapely.distance(s.geom, shapely.points([q.interpolate(d).coords[0][:2] for q in getattr(along, "geoms", [along]) if q.length > 1 for d in np.arange(.5, q.length, 3)]))
                p["tracks"], wide = True, max(wide, 2 * float(np.quantile(off, .9)) + 2.8) if len(off) else wide
        p["fits"] = round(float(wide), 2)
    ends = {}  # a road that parts round an island and meets again has half its lanes on either side: at its whole width each, both lay under the pavements (the way up to Tower Bridge)
    for s in roads:
        if one_way(s) and not raised(s) and s.geom.geom_type == "LineString" and s.geom.length < 120:
            ends.setdefault((s.props["class"], *sorted((round(x), round(z)) for x, z in (s.geom.coords[0][:2], s.geom.coords[-1][:2]))), []).append(s)
    for pair in ends.values():
        if len(pair) == 2:
            for s in pair:
                s.props["fits"] = min(s.props["fits"], max(5.5, round(.6 * s.props["fits"], 2)))


def part(over: dict, grid: Grid, ground: np.ndarray, high: float = 1.0) -> int:
    """Two streets side by side on two levels, with a wall between them, are each no broader than it leaves them. A map gives both the country's breadth, and where the wall
    stands their tar lay on top of one another: no wall was looked for in the middle of a street, and the two were levelled into one (Larkin Street in San Francisco). One that runs so for a part of its way is cut there."""
    segments = over.get("segment", [])
    roads = [s for s in segments if s.props.get("subtype") == "road" and s.props.get("class") in CARRIAGE and not raised(s) and s.geom.geom_type == "LineString" and s.geom.length > 8]
    if len(roads) < 2:
        return 0
    at, way, of, far = [], [], [], []
    for k, s in enumerate(roads):
        m = np.arange(1, s.geom.length, 2.0)
        c = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, m))[:, :2]
        if len(c) > 1:
            t = np.gradient(c, axis=0)
            at.append(c), way.append(t / np.maximum(np.hypot(*t.T), 1e-6)[:, None]), of.append(np.full(len(c), k)), far.append(m)
    if len(at) < 2:
        return 0
    at, way, of, far = (np.concatenate(q) for q in (at, way, of, far))
    half = np.array([width_of(s) / 2 for s in roads])
    pairs = cKDTree(at).query_pairs(2 * float(half.max()), output_type="ndarray")
    if not len(pairs):
        return 0
    i, j = np.concatenate([pairs, pairs[:, ::-1]]).T
    v = at[j] - at[i]
    d = np.hypot(*v.T)
    side = np.abs(v[:, 0] * way[i, 1] - v[:, 1] * way[i, 0])
    # (beside it, going the same way, and so near that their tar meets)
    ok = (of[i] != of[j]) & (d > 4.5) & (side > .95 * d) & (np.abs((way[i] * way[j]).sum(1)) > .9) & (d < half[of[i]] + half[of[j]] + .5)
    i, j, d = i[ok], j[ok], d[ok]
    first = np.lexsort((d, i))
    i, j, d = i[first], j[first], d[first]
    i, first = np.unique(i, return_index=True)
    j, d = j[first], d[first]
    if not len(i):
        return 0
    f = np.linspace(0, 1, 25)
    across = at[i][:, None] + (at[j] - at[i])[:, None] * f[None, :, None]
    y = ndimage.map_coordinates(ground, grid.rc(across[..., 0], across[..., 1]), order=1, mode="nearest")
    fall = np.abs(y[:, 6:] - y[:, :-6])  # over a quarter of the way
    k = fall.argmax(1)
    walled = (np.abs(y[:, 0] - y[:, -1]) > high) & (fall.max(1) > .6 * np.abs(y[:, 0] - y[:, -1]))
    to = d * f[k + 3]
    done, new = 0, {}
    for n, s in enumerate(roads):
        mine = walled & (of[i] == n)
        if mine.sum() < 4:
            continue
        L, m, w, off = s.geom.length, far[i[mine]], to[mine], (at[i] - at[j])[mine] / d[mine, None]
        runs = []  # where, and how broad it is there
        for q in np.split(np.arange(len(m)), np.flatnonzero(np.diff(m) > 30) + 1):
            fits = max(4.0 if one_way(s) else 5.0, .6 * width_of(s), 2 * (float(np.quantile(w[q], .3)) - .4))
            a, b = max(0.0, m[q[0]] - 3), min(L, m[q[-1]] + 3)
            a, b = 0.0 if a < 12 else a, L if L - b < 12 else b
            if len(q) > 3 and len(q) * 2 > .4 * (b - a) and fits < width_of(s):  # (along it, and not here and there)
                runs.append((a, b, {"fits": round(fits, 2)}, _aside(substring(s.geom, a, b), m[q] - a, np.clip(fits / 2 + .4 - w[q], 0, 2.5), off[q])))
        if not runs:
            continue
        ends, new[id(s)] = [0.0, *(q for a, b, *_ in runs for q in (a, b)), L], []
        for k, (a, b) in enumerate(zip(ends, ends[1:])):
            if b - a > .3:
                *_, more, line = runs[k // 2] if k % 2 else ({}, substring(s.geom, a, b))
                new[id(s)].append(replace(s, geom=line, props={**s.props, **more}))
        done += 1
    if done:
        over["segment"] = [q for s in segments for q in new.get(id(s), [s])]
    return done


def _aside(line, at: np.ndarray, by: np.ndarray, way: np.ndarray, ease: float = 7.0):
    """A line pushed over by so much, there and that way; its ends stay where other streets begin. (The map drew the lower of two lanes a step off the wall between them.)"""
    if by.max() < .3:
        return line
    s = np.linspace(0, line.length, max(3, round(line.length / 2) + 1))
    by, way = ndimage.gaussian_filter1d(np.interp(s, at, by), 2, mode="nearest"), np.stack([np.interp(s, at, q) for q in way.T], 1)
    by = by * np.clip(np.minimum(s, line.length - s) / min(ease, line.length / 3), 0, 1)
    c = shapely.get_coordinates(shapely.line_interpolate_point(line, s))[:, :2] + way / np.maximum(np.hypot(*way.T), 1e-6)[:, None] * by[:, None]
    return shapely.LineString(c)


def one_way(seg) -> int:
    """1 where everything drives along the line only, -1 against it only, 0 both ways or not known."""
    for r in seg.props.get("access_restrictions") or []:
        when = r.get("when") or {}
        if r.get("access_type") == "denied" and when.get("heading") and not r.get("between") and not any(when.get(k) for k in ("mode", "using", "during", "recognized", "vehicle")):
            return 1 if when["heading"] == "backward" else -1
    return 0


def limit(seg) -> int:
    """The speed limit by the map, km/h; 0 where nobody has told it or it holds only for some or on a part."""
    for r in seg.props.get("speed_limits") or []:
        most = r.get("max_speed") or {}
        if most.get("value") and not r.get("when") and not r.get("between"):
            return round(most["value"] * (1.609 if most.get("unit") == "mph" else 1))
    return 0


def raised(seg) -> bool:
    """On a bridge or in a tunnel for most of its length."""
    p = seg.props
    if any((r.get("value") or 0) != 0 and not r.get("between") for r in p.get("level_rules") or []):
        return True
    return any(set(r.get("values") or []) & {"is_bridge", "is_tunnel"} and not r.get("between") for r in p.get("road_flags") or [])


def yards(grid: Grid, k: np.ndarray, town: np.ndarray, slope: np.ndarray, over: dict, sat: np.ndarray | None) -> np.ndarray:
    """What lies between the houses. The land cover only says "built up", for a city square and for a village on a hillside
    alike: it is paved where houses stand close together on fairly flat ground, and garden, gravel or bare earth elsewhere."""
    if not town.any():
        return k
    houses = rasterize([(f.geom, 1) for f in over.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")], grid) > 0
    close = ndimage.uniform_filter(houses.astype(np.float32), int(90 / grid.cell) | 1)
    rng = np.random.default_rng(3)
    wob = ndimage.gaussian_filter(rng.standard_normal(k.shape).astype(np.float32), max(1.0, 5 / grid.cell))
    wob /= max(float(wob.std()), 1e-6)
    paved = (close + .03 * wob > .24) & (slope < .3 + .04 * wob)
    if sat is None:
        green = np.zeros(k.shape, np.float32) + .1
    else:  # roofs and lanes grey every pixel of a town, so only a little green is needed
        green = (sat[..., 1] - .5 * (sat[..., 0] + sat[..., 2])) / np.maximum(sat.mean(-1), .02)
    if sat is not None:  # a gap in the middle of a city, where a station is being built anew or a square has no outline on the map: nothing green is seen there, so it is floor
        midst = ndimage.uniform_filter(houses.astype(np.float32), min(int(260 / grid.cell) | 1, 2 * grid.n - 1)) > .2
        paved |= midst & (green < .08) & (slope < .3)
    yard = np.where(green + .03 * wob > .0, GRASS, SOIL)
    walk = ndimage.binary_dilation(houses, iterations=max(1, int(1.5 / grid.cell))) & (wob > -.6)
    yard = np.where(walk, GRAVEL, yard)
    return np.where(town & ~paved, yard, k).astype(np.uint8)


def _roads(grid: Grid, k: np.ndarray, wc: np.ndarray | None, over: dict) -> np.ndarray:
    """Roads and paths as they lie: an edge that crumbles, stones thrown to the side, and on a track grass between the wheels."""
    fine = grid.cell <= 1
    town = fine and wc is not None and (wc == 50).mean() > 0.2
    roads, sides, middles = [], [], []
    for s in over.get("segment", []):
        c, w, wild = s.props.get("class"), width_of(s), s.props.get("country", False)
        if s.props.get("subtype") != "road" or raised(s) or c is None:
            continue
        pieces = _surfaces(s)
        for line, surf in pieces:
            if c in CARRIAGE or c == "cycleway":
                # a drive to a farm that nobody has said is sealed is not, nor is the rest of a road that is said to be in part
                m = surf if surf is not None else GRAVEL if wild and (c in ("service", "unknown") or len(pieces) > 1) else ASPHALT
                rank = 2 + w / 100
            elif c in ("track", "path", "bridleway"):
                # (a footpath nobody laid is trodden earth)
                m, rank = surf if surf not in (None, ASPHALT) else SOIL if wild and c == "path" else GRAVEL, 1
            else:
                m, rank = surf if surf not in (None, ASPHALT) else PAVING, 1
                if fine and s.props.get("walk") and m == PAVING:  # laid stone by stone (paving.walks): here only what lies under it, clear of its edges
                    w = max(w - 1.5, .3)
            if town and c in ("primary", "secondary", "tertiary", "residential", "unclassified", "living_street"):
                roads.append((0, line.buffer(w / 2 + 2.4), PAVING + 1))
            if w >= grid.cell * 0.8 or fine:
                roads.append((rank, line.buffer(w / 2, cap_style="flat"), m + 1))
            if fine and wild and m == ASPHALT and c in CARRIAGE:
                what, far = s.props.get("beside", (GRAVEL, 1.5))
                if far:
                    sides.append((line.buffer(w / 2 + far, cap_style="flat"), what + 1))
            if fine and wild and m in (GRAVEL, SOIL) and c != "path" and w < 6:
                middles.append((line.buffer(.42, cap_style="flat"), 1))
    roads.sort(key=lambda t: t[0])
    r = rasterize([(g, m) for _, g, m in roads], grid)
    if fine and r.any():
        rng = np.random.default_rng(4)
        noise = lambda metres: (lambda a: a / max(float(a.std()), 1e-6))(ndimage.gaussian_filter(rng.standard_normal(k.shape).astype(np.float32), metres / grid.cell))
        # worn at the edge by as much as half a metre; stone laid by a mason stays put
        at = np.indices(k.shape, np.float32)
        amp = np.where(ndimage.maximum_filter(r, 5) == PAVING + 1, .06, .24) / grid.cell
        at[0] += noise(1.3) * amp
        at[1] += noise(1.3) * amp
        r = ndimage.map_coordinates(r, at, order=0, mode="nearest")
        near = noise(2.2)
        if sides:
            by = rasterize(sides, grid)
            k = np.where((by > 0) & (near > -.25) & ~np.isin(k, (PAVING, SAND, ROCK, SNOW)), by.astype(int) - 1, k)
        out = np.where(r > 0, r - 1, k)
        if middles:
            keep = np.isin(k, (GRASS, FIELD, SCRUB, FOREST, SOIL))
            out = np.where((rasterize(middles, grid) > 0) & (near > -.1) & keep & np.isin(r, (GRAVEL + 1, SOIL + 1)), np.where(k == SOIL, SOIL, GRASS), out)
        return out.astype(np.uint8)
    return np.where(r > 0, r - 1, k).astype(np.uint8)


FULL = .25  # the most light that the satellite's pictures have a number for


def beach(sat: np.ndarray, sand: np.ndarray) -> np.ndarray:
    """Sand by the sea in one colour, its own. A satellite takes red, green and blue a moment apart, and waves move in between:
    where surf came near, the beach is left with the fringes of a rainbow. And its scale ends below what bright sand sends back: red runs into the end
    first, and then a peach-coloured beach reads as a yellow one. So its hue is told by what is a little darker, and its brightness by its green."""
    lum = sat.mean(-1)
    dry = sand & (sat[..., 0] > 1.1 * sat[..., 1]) & (sat[..., 1] > 1.1 * sat[..., 2])
    if dry.sum() < 40:
        dry = sand & (sat[..., 0] > sat[..., 1]) & (sat[..., 1] > sat[..., 2])
    if dry.sum() < 40:
        return sat
    own = np.median(sat[dry & (lum >= np.percentile(lum[dry], 70))], 0)  # the darker of it is wet, or lay in a cliff's shade
    full = dry & (np.abs(sat[..., 0] - FULL) < .03 * FULL)  # (what is brighter was told by the band itself: imagery.unclipped)
    if full.sum() > .05 * dry.sum():
        true = dry & (sat[..., 0] < .9 * FULL) & (sat[..., 0] > .5 * FULL)
        if true.sum() > 40:
            red = sat[..., 0] / np.maximum(sat[..., 2], 1e-3)
            hue = np.median(sat[true & (red >= np.median(red[true]))], 0)  # (the less red of it has foam and water in its squares)
            own = np.maximum(own, hue * own[1] / hue[1])
            lum = np.where(full, sat[..., 1] * own.mean() / own[1], lum)
    k = np.clip(lum / own.mean(), 0.8, 1.2)[..., None] ** 0.6
    return np.where(sand[..., None], own * k, sat).astype(np.float32)


def to_the_foot(k: np.ndarray, sand: np.ndarray, face: np.ndarray, high: np.ndarray, slope: np.ndarray, cell: float) -> np.ndarray:
    """A beach under a cliff goes on to the foot of it. From above the wall's shade lies there, and reads as turf or dark soil. `high` is metres above the sea."""
    if not sand.any() or not face.any():
        return k
    between = (ndimage.distance_transform_edt(~sand) * cell < 24) & (ndimage.distance_transform_edt(~face) * cell < 26) & (high < 10) & (slope < .6) & np.isin(k, (SOIL, GRASS, SCRUB, FIELD))
    return np.where(between, SAND, k).astype(k.dtype)


def undyed(sat: np.ndarray, wet: np.ndarray, cell: float, reach: float = 60, taken: np.ndarray | None = None) -> np.ndarray:
    """The satellite's colours without the sea on dry land. Its squares are wide, its tide was another one, and shallow water over sand is turquoise: along a
    shore that lies on rocks which are dry here. No rock and no plant is bluer than it is red, so there the land's nearest own colour is laid. So it is where the map of land cover, made from the same pictures, has `taken` the ground for water: Kilkee's grass bank over the cliff was the dark of the sea."""
    if not wet.any():
        return sat
    near = ~wet & (ndimage.distance_transform_edt(~wet) * cell < reach)
    off = near & (sat[..., 2] > 1.02 * sat[..., 0]) & (sat[..., 1] > 1.05 * sat[..., 0]) & (np.ptp(sat, axis=-1) > .06 * sat.mean(-1))
    if taken is not None:
        off |= near & taken
    own = ~wet & ~off & (sat[..., 0] > 1.04 * sat[..., 2])
    if not off.any() or own.sum() < 40:
        return sat
    far, at = ndimage.distance_transform_edt(~own, return_indices=True)
    soft = np.stack([ndimage.gaussian_filter(np.where(own, sat[..., b], 0), 12 / cell) / np.maximum(ndimage.gaussian_filter(own.astype(np.float32), 12 / cell), 1e-3) for b in range(3)], -1)
    laid = np.where((ndimage.gaussian_filter(own.astype(np.float32), 12 / cell) > .05)[..., None], soft, sat[tuple(at)])
    laid = laid * np.where(False if taken is None else taken, 1, np.clip(sat.mean(-1) / np.maximum(laid.mean(-1), 1e-3), .7, 1.15))[..., None]
    much = np.clip(ndimage.gaussian_filter(off.astype(np.float32), 3 / cell) * 1.6, 0, 1) * ~wet
    return (sat + (laid - sat) * much[..., None]).astype(np.float32)


TOLD = (10, 20, 30, 40, 60, 90, 95, 100)  # land covers that may change places where they meet: woods, scrub, grass, fields, bare ground, marsh, mangrove, moss


def settled(cell: float, wc: np.ndarray, picture: np.ndarray | None = None) -> np.ndarray:
    """The land cover with its ten-metre squares undone. Within a square's width of where two covers meet, each spot goes to the one it looks like in
    the picture from the air, as each looks round there; without a picture the line wanders, as such lines do."""
    if cell > 5:
        return wc
    r = 10 / cell
    kinds = [v for v in TOLD if (wc == v).sum() > 30]
    free = np.isin(wc, kinds)
    if len(kinds) < 2:
        return wc
    lie = wc.astype(np.uint8)
    size = 2 * int(round(1.1 * r)) + 1
    meets = free & (ndimage.maximum_filter(np.where(free, lie, 0), size) != ndimage.minimum_filter(np.where(free, lie, 255), size))
    blur = lambda v, m: cv2.GaussianBlur(v.astype(np.float32), (0, 0), m / cell)
    rng = np.random.default_rng(5)
    best, out = np.full(wc.shape, -np.inf, np.float32), wc.copy()
    if picture is not None:
        p = cv2.GaussianBlur(np.log(np.clip(picture, 0.01, 1)).astype(np.float32), (0, 0), max(0.7 / cell, 0.4))
        look = np.dstack([p.mean(-1), 1.6 * (p[..., 0] - p[..., 1]), 1.6 * (p[..., 2] - p[..., 1])])
    for v in kinds:
        m = wc == v
        say = np.log(blur(m, 6) + 0.01)
        w = [cv2.resize(rng.standard_normal([max(2, int(np.ceil(n * cell / d)) + 1) for n in wc.shape]).astype(np.float32), wc.shape[::-1], interpolation=cv2.INTER_CUBIC) for d in (9, 3.5)]
        say += (0.25 if picture is not None else 0.8) * w[0] + (0.15 if picture is not None else 0.45) * w[1]
        if picture is not None:
            sure = m & ~meets
            sure = sure if sure.sum() > 300 else m
            near, all_ = blur(sure, 30), look[sure].mean(0)
            sure = sure.astype(np.float32)
            of = np.dstack([(blur(look[..., b] * sure, 30) + 0.02 * all_[b]) / (near + 0.02) for b in range(3)])
            say -= np.minimum((((look - of) / (0.28, 0.12, 0.12)) ** 2).sum(-1), 9) / 2 * 0.8
        say = blur(say, 0.8)
        take = meets & (say > best)
        best[take], out[take] = say[take], v
    return out


def true_to(picture: np.ndarray, sat: np.ndarray, cell: float) -> np.ndarray:
    """A picture from the air as reflectance: its display curve undone, and its colours those the satellite measured there, over every fifteen metres."""
    a = np.clip(picture, 0, 1).astype(np.float32) ** 2.2
    far = lambda v: cv2.GaussianBlur(v.astype(np.float32), (0, 0), 16 / cell)
    return np.clip(a * np.clip(far(sat) / np.maximum(far(a), 0.01), 0.3, 3), 0.005, 0.95)


def sunlit(picture: np.ndarray, cell: float) -> np.ndarray:
    """A picture from the air with the sun let into its shadows. It was taken on some bright noon: behind every tree, bush and bank the ground
    lies dark and blue, lit by the sky alone. This world casts shadows of its own, so there the ground takes the colour it has in the sun beside."""
    a = np.clip(picture, 0.004, 1).astype(np.float32) ** 2.2
    blur = lambda v, m: cv2.GaussianBlur(v.astype(np.float32), (0, 0), m / cell)
    grey = np.array([.3, .6, .1], np.float32)
    light, blue = blur(a, .35) @ grey, lambda q: q[..., 2] / np.maximum(q[..., 0], 1e-4)
    dark = np.zeros(light.shape, bool)
    for _ in range(3):  # what is in the sun, on the whole, is better known once the shadows are out of it
        lit = (~dark).astype(np.float32)
        lit *= light  # (and water, dark as it is, has little say in the colour of its bank)
        much = blur(lit, 9)
        sun = blur(a * lit[..., None], 9) / np.maximum(much, 1e-4)[..., None]
        dark = (light < .5 * (sun @ grey)) & (blue(blur(a, .35)) > 1.12 * blue(sun)) & (much > .003)
    dark = dark.astype(np.float32)
    shade = np.exp(blur(np.log(light) * dark, 2) / np.maximum(blur(dark, 2), 1e-3))
    raised = .85 * sun * np.clip(np.sqrt(light / np.maximum(shade, 1e-5)), .75, 1.2)[..., None]
    dark = cv2.dilate(dark, np.ones((3, 3), np.uint8))
    t = blur(dark, .5)[..., None]
    return np.clip(a * (1 - t) + raised * t, 0, 1) ** (1 / 2.2)


def _shades(picture: np.ndarray, cell: float, walls: np.ndarray | None = None) -> np.ndarray:
    """How much lighter or darker each point of a picture from the air is than what lies nine metres about it, colour by colour. A mountain's shadow
    has an edge that is no part of the ground: what lies in it is held against its like, and what lies in the sun against the sun's. So with `walls`:
    held against the dark red rock beside it, the ground at the head and foot of every wall came out as a pale hem."""
    a = (picture.astype(np.float32) / 255) ** 2.2 + 0.004
    s, soft = 9 / cell, lambda q, r: cv2.GaussianBlur(q, (0, 0), r)
    lum = np.log(soft(a @ np.array([.3, .6, .1], np.float32), max(3 / cell, 1)))
    q = np.clip((lum + 6) * 42.5, 0, 255).astype(np.uint8)
    at, _ = cv2.threshold(q, 0, 255, cv2.THRESH_OTSU)
    dark = q <= at
    shady = .01 < dark.mean() < .99 and np.exp(lum[~dark].mean() - lum[dark].mean()) >= 2.8
    if not shady:
        if walls is None or not walls.any():
            return np.clip(a / soft(a, s), 0.35, 2.4)
        out = np.ones_like(a)
        for m in (walls, ~walls):
            f = m.astype(np.float32)
            much = np.maximum(soft(f, s), 1e-3)
            for b in range(3):
                out[..., b][m] = (a[..., b] / np.maximum(soft(a[..., b] * f, s) / much, 1e-3))[m]
        return np.clip(1 + (out - 1) * _within(walls, cell)[..., None], 0.35, 2.4)
    out = np.ones_like(a)
    for m in (dark, ~dark) if walls is None else (dark & walls, dark & ~walls, ~dark & walls, ~dark & ~walls):
        f = m.astype(np.float32)
        near = np.stack([soft(a[..., b] * f, s) for b in range(3)], -1) / np.maximum(soft(f, s), 1e-3)[..., None]
        out[m] = (a / np.maximum(near, 1e-3))[m]
    # (blue light alone falls into a shadow, unevenly: there only light and dark are of the ground)
    grey = (out @ np.array([.3, .6, .1], np.float32))[..., None]
    out = grey * np.clip(out / np.maximum(grey, 1e-3), .5, 2) ** np.where(dark, .1, .6)[..., None]
    # (the edge itself is half in it)
    edge = np.clip(cv2.distanceTransform((~dark).astype(np.uint8), cv2.DIST_L2, 3) + cv2.distanceTransform(dark.astype(np.uint8), cv2.DIST_L2, 3) - 2, 0, 3) / 3
    if walls is not None and walls.any():
        edge = np.minimum(edge, _within(walls, cell))
    return np.clip(1 + (out - 1) * edge[..., None], 0.35, 1.8)


def _within(walls: np.ndarray, cell: float) -> np.ndarray:
    """How surely each point is of the wall or of the ground beside it, 0 to 1: a survey and a picture of the same brink lie some metres apart."""
    q = walls.astype(np.uint8)
    return np.clip((cv2.distanceTransform(1 - q, cv2.DIST_L2, 3) + cv2.distanceTransform(q, cv2.DIST_L2, 3)) * cell / 4 - .25, 0, 1)


def sharper(c: np.ndarray, picture: np.ndarray, cell: float, h: np.ndarray | None = None) -> np.ndarray:
    """A ring's colours with the fields, tracks and single bushes of a finer picture of it from the air: its own colours, the picture's shades. `h` is the
    ground there, which tells its walls."""
    n = picture.shape[0]
    walls = None
    if h is not None:
        gy, gx = np.gradient(h, cell * c.shape[0] / h.shape[0])
        steep = (np.hypot(gx, gy) > 1.2).astype(np.float32)
        walls = cv2.resize(steep, (n, n), interpolation=cv2.INTER_LINEAR) > .5 if steep.any() else None
    fine = _shades(picture, cell * c.shape[0] / n, walls)
    return np.clip(cv2.resize(c.astype(np.float32), (n, n), interpolation=cv2.INTER_LINEAR) * fine, 0.004, 0.95)


def opened(cell: float, wc: np.ndarray, seen: np.ndarray, top: np.ndarray | None = None) -> np.ndarray:
    """The land cover as fine as the picture from the air shows it: bare earth and gravel between the grass and the trees, green in the bare ground, and
    no wood where the laser found no crown."""
    if cell > 2:
        return wc
    v = cv2.GaussianBlur(seen, (0, 0), 0.9 / cell)
    green, light = 2 * v[..., 1] / np.maximum(v[..., 0] + v[..., 2], 1e-4), v @ np.array([0.3, 0.6, 0.1], np.float32)
    out, wild = wc.copy(), np.isin(wc, (10, 20, 30, 60, 100))
    # dry grass is as pale as earth, so earth has to stand out from what is round it
    about = cv2.GaussianBlur(light, (0, 0), 14 / cell)
    bare = wild & (green < 1.14) & (light > 0.063) & (light > 1.12 * about)
    lush = wild & (green > 1.22)
    if top is not None:
        crown = top > 2.5
        clear = (wc == 10) & (cv2.distanceTransform((~crown).astype(np.uint8), cv2.DIST_L2, 3) * cell > 3)
        out[clear] = 30
        bare &= ~crown
    else:
        bare &= wc != 10
    out[bare] = 60
    out[lush & (wc == 60)] = 30
    # nothing smaller than a table
    for m, was in ((out == 60) & (wc != 60), np.where(wc == 10, 30, wc)), ((out == 30) & (wc == 60), wc):
        small = m & ~(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0)
        out[small] = was[small]
    return out


def under_garden_trees(grid: Grid, k: np.ndarray, slope: np.ndarray, over: dict) -> np.ndarray:
    """A street whose trees have grown together looks like a wood from above, but what lies under them there is lawn, not leaves and saplings: where houses stand
    as close as in a suburb, the ground within a garden's reach of each is mown. Cabins in the woods keep their woods."""
    if not (k == FOREST).any():
        return k
    houses = rasterize([(f.geom, 1) for f in over.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")], grid) > 0
    if not houses.any():
        return k
    close = ndimage.uniform_filter(houses.astype(np.float32), int(110 / grid.cell) | 1)
    reach = ndimage.distance_transform_edt(~houses) * grid.cell
    return np.where((k == FOREST) & (close > .07) & (reach < 26) & (slope < .35), GRASS, k).astype(np.uint8)


def earthly(c: np.ndarray, classes: np.ndarray) -> np.ndarray:
    """Teal and turquoise lie on no dry land and on no river's bed. Where a picture from the air shows them it saw water, foam or a
    cliff's blue shade, and the ground there takes the hue of what lies round it."""
    n = c.shape[0]
    k = np.kron(classes, np.ones((n // classes.shape[0],) * 2, classes.dtype)) if classes.shape[0] < n else classes[:: classes.shape[0] // n, :: classes.shape[0] // n]
    r, g, b = np.moveaxis(c.astype(np.float32), -1, 0)
    odd = np.clip((b / np.maximum(r, 1e-3) - 1.25) / .5, 0, 1) * np.clip((g / np.maximum(r, 1e-3) - 1.15) / .35, 0, 1) * (k != SNOW)
    if not (odd > .02).any():
        return c
    # that hue, from near by where there is any and from the whole of it where there is not
    lum = c.astype(np.float32) @ np.float32([.2126, .7152, .0722])
    ok = (odd < .02).astype(np.float32)
    small = lambda a: cv2.resize(a, (n // 8, n // 8), interpolation=cv2.INTER_AREA)
    num, den, all_ = cv2.GaussianBlur(small(c * ok[..., None]), (0, 0), 6), cv2.GaussianBlur(small(ok), (0, 0), 6)[..., None], c[ok > 0].mean(0) if ok.any() else np.float32([.12, .10, .07])
    hue = cv2.resize(((num + .02 * all_) / (den + .02)).astype(np.float32), (n, n), interpolation=cv2.INTER_LINEAR)
    hue /= np.maximum(hue @ np.float32([.2126, .7152, .0722]), 1e-4)[..., None]
    return np.where(odd[..., None] > 0, c * (1 - odd[..., None]) + hue * lum[..., None] * odd[..., None], c).astype(c.dtype)


def beside_roads(cover: np.ndarray, over: dict, grid) -> np.ndarray:
    """Which of the bare ground on the satellite's map is only a road's own gray: its squares are ten metres wide, and one that has a lane through it is no meadow any more, but dust, or a town.
    What lies between a lane and the meadow next to it, no broader than two such squares, is meadow up to the lane (at Skogafoss it was gray dust). A gravel bar on the lane's other side has no meadow so near."""
    lines = [f.geom for f in over.get("segment", []) if f.props.get("subtype") == "road" and f.props.get("class") in CARRIAGE and not raised(f)]
    if not lines or not np.isin(cover, (50, 60)).any():
        return np.zeros(cover.shape, bool)
    n = cover.shape[0]
    green = np.isin(cover, (10, 20, 30, 40, 90))
    built = ndimage.uniform_filter((cover == 50).astype(np.float32), max(3, int(200 / grid.cell) | 1))
    near = rasterize([(f.geom.buffer(6), 1) for f in over.get("building", [])], grid) > 0 if over.get("building") else np.zeros((n, n), bool)
    bare = (cover == 60) | (cover == 50) & (built < .30) & ~near
    lane = rasterize([(q.buffer(max(.6, .75 * grid.cell)), 1) for q in lines], grid) > 0
    if not lane.any() or not green.any():
        return np.zeros(cover.shape, bool)
    return bare & ((ndimage.distance_transform_edt(~lane) + ndimage.distance_transform_edt(~green)) * grid.cell < 22)


def ashore(wc: np.ndarray, wet: np.ndarray) -> np.ndarray:
    """The land cover with its ten-metre squares of water taken off ground that stands dry: each is what the nearest land is."""
    if wet.shape != wc.shape:
        wet = np.kron(wet, np.ones((wc.shape[0] // wet.shape[0],) * 2, bool))
    land = wc != 80
    if not land.any() or wet.shape != wc.shape:
        return wc
    near = ndimage.distance_transform_edt(~land, return_distances=False, return_indices=True)
    return np.where(land | wet, wc, wc[tuple(near)])


def dried(wc: np.ndarray, wet: np.ndarray | None) -> np.ndarray:
    """`ashore`, where it is known what water there is: `wet` is all of it, the sea's as well as rivers' and ponds'. By a harbour without one pond in sight the squares were left, and a dry
    hillside eight metres over the tide was laid with the sea's floor (Reine)."""
    return wc if wet is None or not wet.any() else ashore(wc, wet)


def unseen(k: np.ndarray, taken: np.ndarray, cell: float, slope: np.ndarray | None = None, reach: float = 45) -> np.ndarray:
    """By the sea, ground that the map of land cover had `taken` for water is not bare earth because the nearest square was: it is as what was seen beside it, turf, bushes or rock.
    Nor is a bank a town's yard because the nearest square is a quay's, where `slope` says that nobody could stand a crate on it."""
    lost, known = taken & (k == SOIL), ~taken & np.isin(k, (GRASS, SCRUB, ROCK))
    if slope is not None:
        lost |= taken & (k == PAVING) & (slope > .2)
    if not lost.any() or not known.any():
        return k
    far, at = ndimage.distance_transform_edt(~known, return_indices=True)
    return np.where(lost & (far * cell < reach), k[tuple(at)], k).astype(k.dtype)


def classify(grid: Grid, wc: np.ndarray | None, slope: np.ndarray, over: dict, sat: np.ndarray | None = None, bank: np.ndarray | None = None, cc: str | None = None) -> np.ndarray:
    """The material of every cell: land cover, then land use, then roads and paths, then what is too steep to hold soil: rock,
    or bare earth where `bank` says there is no rock."""
    k = np.full((grid.n, grid.n), GRASS, np.uint8)
    if wc is not None:
        for v, m in WC.items():
            k[wc == v] = m
        if grid.cell <= 2 and (own := beside_roads(wc, over, grid)).any():
            wc = np.where(own, 30, wc).astype(wc.dtype)
            k[own] = GRASS
        if grid.cell <= 8:
            k = yards(grid, under_garden_trees(grid, k, slope, over), wc == 50, slope, over, sat)
    order, midtown = [], None
    for f in over.get("land_use", []) + over.get("land", []) + [f for f in over.get("infrastructure", []) if f.props.get("class") in LAID]:
        c = f.props.get("class") or f.props.get("subtype")
        if c in LAND_USE and f.geom.geom_type in ("Polygon", "MultiPolygon"):
            laid = LAID_WITH.get(f.props.get("surface") or "") if c in OPEN else None
            if laid is None:
                if c == "construction" and midtown is None:
                    midtown = shapely.STRtree([f.geom for f in over.get("building", [])])
                if c == "construction" and grid.cell <= 2:  # in the middle of a city people walk over it on a floor laid for the time being, or it was done long before the map heard of it
                    round_ = f.geom.centroid.buffer(130)
                    if sum(midtown.geometries[i].intersection(round_).area for i in midtown.query(round_)) > .2 * round_.area:
                        order.append((f.geom.area, f.geom, PAVING))
                        continue
                if c == "construction" and wc is not None and grid.cell <= 2 and (on := rasterize([(f.geom, 1)], grid) > 0).any() and np.isin(wc[on], (10, 20, 30, 40, 90)).mean() > .3:
                    continue  # and out in the country, what the satellite sees grown over was done with years ago
                laid = COBBLE if c in ("plaza", "pedestrian", "marketplace") and cc in SMALL_STONES else LAND_USE.get(c)
            order.append((f.geom.area, f.geom, laid))
    # squares drawn side by side leave slivers between them where nobody would let grass grow
    squares = [g for _, g, m in order if m in (COBBLE, PAVING, ASPHALT) and g.area > 200] if grid.cell <= 2 else []
    if len(squares) > 1:
        seams = shapely.unary_union(squares).buffer(3).buffer(-3.2).difference(shapely.unary_union(squares))
        size, _, most = max(order, key=lambda t: t[0] * (t[2] in (COBBLE, PAVING, ASPHALT)))
        order += [(size, q, most) for q in getattr(seams, "geoms", [seams]) if q.geom_type == "Polygon" and q.area > 1]
    order.sort(key=lambda t: -t[0])
    base = rasterize([(g, m + 1) for _, g, m in order], grid)
    k = np.where(base > 0, base - 1, k).astype(np.uint8)
    # what lies between a great square and the houses round it is floor too: a terrace, a flight of steps, a passage nobody drew
    great = [(g.buffer(40), m + 1) for _, g, m in order if m in (COBBLE, PAVING) and g.area > 2500] if grid.cell <= 2 and wc is not None else []
    if great:
        round_ = rasterize(great, grid)
        k = np.where((round_ > 0) & (base == 0) & (wc == 50) & (slope < .5), round_ - 1, k).astype(np.uint8)
    # steep ground sheds its soil; the threshold wanders so the edge is not a contour line
    rng = np.random.default_rng(1)
    wob = ndimage.gaussian_filter(rng.standard_normal(k.shape), max(1.0, 12 / grid.cell))
    wob /= max(wob.std(), 1e-6)
    natural = ~np.isin(k, (ASPHALT, PAVING, SAND, SNOW, BED))
    # woods hold on to ground that grass would slide off
    holds = np.where(wc == 10, 60, 43) if wc is not None else 43
    if sat is not None:  # nor has it slid off where it is seen to be green
        holds = np.maximum(holds, 43 + 11 * greenness(sat, grid.cell))
    steep = natural & (slope > np.tan(np.radians(holds + 4 * wob)))
    k[steep] = ROCK if bank is None else np.where(bank, SOIL, ROCK)[steep]
    if sat is not None and wc is not None and bank is None:  # what the map of the land calls grassland or brush, and is seen to be bare
        bare = stony(sat, grid.cell) & (base == 0) & (np.isin(k, (GRASS, SCRUB)) | (k == SOIL) & (slope > .16)) & np.isin(wc, (20, 30, 60, 100))
        near = ndimage.uniform_filter((k == ROCK).astype(np.float32), max(3, int(80 / grid.cell) | 1)) > .02
        k[bare & (near | (slope > .09))] = ROCK
    if grid.cell <= 8:
        k = _roads(grid, k, wc, over)
    return k


def colour(grid: Grid, k: np.ndarray, sat: np.ndarray | None, detail: np.ndarray | None, aerial: np.ndarray | None) -> np.ndarray:
    """Linear albedo of every cell.

    The satellite says what colour this place's grass, rock and streets are (each 10 m pixel is a blend, so a class
    takes its colour from pixels that are purely it). A finer picture, aerial or LiDAR brightness, gives the detail.
    """
    rgb = ALBEDO[k].copy()
    if sat is None:
        base = rgb
    else:
        base = rgb.copy()
        w = max(3, int(round(14 / grid.cell)) | 1)
        lum_s = sat @ np.array([.3, .6, .1], np.float32)
        for c in np.unique(k):
            m = k == c
            pure = m if grid.cell >= 8 else ndimage.uniform_filter(m.astype(np.float32), w) > 0.86
            built = c in (ASPHALT, PAVING, COBBLE, ROOFTOP, DECK)
            if c == SNOW:  # brighter than the satellite's scale goes: only its shades are news
                base[m] = ALBEDO[c] * np.clip(lum_s[m] / .24, .75, 1)[:, None]
                continue
            if pure.sum() < 30:
                continue
            seen = np.median(sat[pure], 0)
            trust = 0.35 if built else .97 if c == SAND or c == ROCK and seen[0] > 1.35 * seen[1] else 0.85  # (a beach has been cleaned of surf and shade, and sand is as many colours as rock; and nothing but red rock is red)
            if c == ASPHALT and grid.cell < 8:
                # a road is narrower than the pixel: what is seen of it is half pavement, roofs and glare
                base[m] = ALBEDO[c] * np.clip(seen.mean() / .085, .85, 1.35)
                continue
            if built:
                seen = seen.mean() * np.array([1.01, 1.0, 0.985])
            mean = ALBEDO[c] * (1 - trust) + seen * trust
            if built and grid.cell < 8:
                base[m] = mean
            else:  # nature varies: keep the satellite's own variation
                rel = lum_s[m] / np.maximum(lum_s[m].mean(), 1e-3)
                lift = np.where(rel < .62, .62 - (.62 - rel) * .3, rel) / np.maximum(rel, 1e-3)  # a cliff's shadow, the morning it was seen, is not the colour of the ground
                local = (sat[m] * lift[:, None]) / np.maximum(lum_s[m].mean(), 1e-3) * (mean @ np.array([.3, .6, .1]))
                # (well inside its own kind of ground a pixel is trusted nearly whole: a wet meadow is green beside a plain gone to straw)
                own = .75 if grid.cell >= 8 else (.6 + .34 * ndimage.uniform_filter(m.astype(np.float32), w)[m])[:, None]
                base[m] = mean * (1 - own) + local * own if not built else mean * .5 + sat[m] * .5
    if aerial is not None:
        # aerial photographs are display-referred: undo the curve, then fit their blur to the base's
        a = np.clip(aerial, 0, 1) ** 2.2
        s = 16 / grid.cell
        dry = (k != BED).astype(np.float32)  # (the river has no say in how bright its banks are)
        far = lambda v: np.stack([ndimage.gaussian_filter(v[..., b] * dry, s) for b in range(3)], -1)
        lo, blo = far(a) + 1e-6, far(base) + 1e-6
        g = ndimage.gaussian_filter
        gain = np.clip(blo / lo, 0.2, 3)
        base, laid = np.clip(a * gain, 0.012, 0.9), base
        if (m := k == SNOW).any():  # lifted to snow's brightness a lawn seen in June was a neon green; of a picture that has no snow only a little shade is news
            white = np.clip((.16 - np.ptp(a[m], axis=1) / np.maximum(a[m].max(1), 1e-3)) / .06, 0, 1) * np.clip((a[m].min(1) - .2) / .15, 0, 1)
            base[m] = laid[m] * (np.clip(a[m].mean(-1) / lo[m].mean(-1), .4, 1.6) ** (.08 + .5 * white))[:, None]
        if grid.cell < 4:  # the picture has parked cars and the shadows of houses lying on every street
            for c, keep in ((ASPHALT, .2), (PAVING, .3)):
                m = k == c
                if m.any():
                    f = base[m].mean(-1) / np.maximum(laid[m].mean(-1), 1e-3)
                    base[m] = laid[m] * (np.clip(f / max(float(np.median(f)), 1e-3), .4, 2) ** keep)[:, None]
            base = _off_the_road(base, k, grid.cell)
    elif detail is not None:
        for c in np.unique(k):
            m = k == c
            mu = np.median(detail[m])
            f = np.clip(detail[m] / max(mu, 0.05), 0.35, 2.2)
            # over a street the laser's brightness jumps from one flight to the next, and with every car and painted line
            base[m] *= (f ** (.12 if c == ASPHALT else .2 if c == PAVING else .75 if c in (COBBLE, GRAVEL) else .45))[:, None]
    # no rock and no soil is bluer than it is green or red: what a satellite saw so lay in shade, and boulders on Milford Sound's shore came out violet
    wild = np.isin(k, (SOIL, SAND, ROCK, GRAVEL, SCRUB, GRASS, FOREST, FIELD))
    base[..., 2] = np.where(wild, np.minimum(base[..., 2], np.minimum(.98 * base[..., 1], 1.03 * base[..., 0])), base[..., 2])
    # and no leaf sends back less than half as much red as green: seen so it lay in a cliff's shade, and the bank of Vernal Fall's pool came out emerald
    leaf = np.isin(k, (SCRUB, GRASS, FOREST, FIELD))
    base[..., 0] = np.where(leaf, np.maximum(base[..., 0], .52 * base[..., 1]), base[..., 0])
    # nor is bare stone ever green: seen so it lay under a lake that has since gone down, as at the foot of Torres del Paine
    stone = np.isin(k, (SAND, ROCK, GRAVEL))
    base[..., 0] = np.where(stone, np.maximum(base[..., 0], .82 * base[..., 1]), base[..., 0])
    return np.clip(base, 0.01, 0.92).astype(np.float32)


def bare_edges(c: np.ndarray, k: np.ndarray, cell: float) -> np.ndarray:
    """Where rock meets a wood or a meadow the satellite's squares hold some of both, and the rock there would come out mint or orange. It
    is given the hue that the same rock has farther in, and keeps its own light."""
    m = k == ROCK
    if m.mean() < .002 or cell > 10:
        return c
    d = ndimage.distance_transform_edt(m).astype(np.float32) * cell
    lum = c @ np.array([.3, .6, .1], np.float32)
    inside = (d > 14).astype(np.float32)
    if inside.sum() < 50:
        return c
    hue = c / np.maximum(lum, 1e-4)[..., None]
    inside *= np.where(hue[..., 1] > 1.04 * hue[..., 0], .1, 1)  # moss has a say only where there is little else
    usual = np.median(hue[inside > (.5 if (inside > .5).sum() > 50 else 0)], 0)
    step = max(1, round(6 / cell))
    s = 60 / (cell * step)
    few = lambda v: ndimage.gaussian_filter((v * inside)[::step, ::step], s)
    n = few(np.ones_like(lum)) + .02
    near = np.stack([cv2.resize((few(hue[..., b]) + .02 * usual[b]) / n, k.shape[::-1], interpolation=cv2.INTER_LINEAR) for b in range(3)], -1)
    t = (np.clip((20 - d) / 12, 0, 1) * m)[..., None]
    return (c + (near * lum[..., None] - c) * t * .85).astype(np.float32)


def _off_the_road(rgb: np.ndarray, k: np.ndarray, cell: float) -> np.ndarray:
    """The picture's road lies a step or two beside the map's, so that the verge would be grey: what grows there takes the colour
    of what grows a little farther off."""
    road, grows = k == ASPHALT, np.isin(k, (GRASS, FOREST, SCRUB, FIELD, SOIL))
    if not road.any() or not grows.any():
        return rgb
    d = ndimage.distance_transform_edt(~road).astype(np.float32) * cell
    away = (grows & (d > 3.5)).astype(np.float32)
    n = ndimage.gaussian_filter(away, 3.5 / cell)
    t = np.clip((4.6 - d) / 1.6, 0, 1) * grows * (n > .04)
    return np.stack([rgb[..., b] + (ndimage.gaussian_filter(rgb[..., b] * away, 3.5 / cell) / np.maximum(n, 1e-3) - rgb[..., b]) * t for b in range(3)], -1)


def relight(sat: np.ndarray, k: np.ndarray, ground: np.ndarray, cell: float) -> np.ndarray:
    """Take the satellite's own morning light off the hills, so that ours falls on them once and not twice.

    Within one kind of ground, whatever brightness goes with the way the slope faces is light and not colour. The
    sun's direction comes out of the fit by itself.
    """
    gy, gx = np.gradient(ndimage.gaussian_filter(ground, max(0.7, 10 / cell)), cell)
    up = 1 / np.sqrt(1 + gx**2 + gy**2)
    nx, nz = -gx * up, -gy * up
    lum = sat @ np.array([.3, .6, .1], np.float32)
    gain = np.ones_like(lum)
    for c in np.unique(k):
        m = k == c
        if c in (BED, ASPHALT, PAVING, COBBLE, ROOFTOP, DECK) or m.sum() < 3000:
            continue
        at = np.flatnonzero(m)[:: max(1, int(m.sum()) // 60000)]
        A = np.stack([np.ones(len(at)), nx.flat[at], nz.flat[at]], 1)
        y = lum.flat[at]
        for _ in range(3):  # snow patches and lakes the map missed do not get a say
            f, *_ = np.linalg.lstsq(A, y, rcond=None)
            r = y - A @ f
            keep = np.abs(r) < 2.5 * max(r.std(), 1e-4)
            A, y = A[keep], y[keep]
        if f[0] < 0.01 or np.hypot(f[1], f[2]) < 0.05 * f[0]:
            continue
        lit = f[0] + f[1] * nx[m] + f[2] * nz[m]
        gain[m] = np.clip(f[0] / np.maximum(lit, 0.36 * f[0]), 0.6, 2.8)
    gain = ndimage.gaussian_filter(gain, 1.0)
    return np.clip(sat * gain[..., None], 0, 1).astype(np.float32)


def combed(h: np.ndarray, cell: float, reach: float = 5.0, times: int = 3) -> np.ndarray:
    """The ground with its noise averaged away along the level lines of the hill and not across them, so that a step that runs round the hill is
    drawn as one line and not as so many pieces."""
    wide = ndimage.gaussian_filter(h, 6 / cell)
    gy, gx = np.gradient(wide, cell)
    s = np.maximum(np.hypot(gx, gy), 1e-6)
    ay, ax = (gx / s).astype(np.float32), (-gy / s).astype(np.float32)
    r, c = np.mgrid[:h.shape[0], :h.shape[1]].astype(np.float32)
    q, n = (h - wide).astype(np.float32), max(1, round(reach / cell / 2))
    for _ in range(times):  # short ways, one after another, to follow a bend
        q = sum(cv2.remap(q, c + ax * k, r + ay * k, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for k in range(-n, n + 1)) / (2 * n + 1)
    return wide + q


def tillage(lat: float) -> float:
    """Metres above the sea to which people have made fields: beyond four thousand in the Andes and Tibet, to two thousand over Zermatt and hardly up a hill in Norway. Higher up a slope in steps is
    rock in its beds (Seceda had two dry stone walls hung in its cliff)."""
    return float(np.interp(abs(lat), [30, 40, 47, 62], [4400, 2700, 2000, 700]))


def terraces(h: np.ndarray, cell: float, sat: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """The walls of a hillside cut into steps, and the whole of that hillside, where the survey is fine enough to show them: rows of short steep rises with level ground between,
    three or more one above another. A rough slope has steep places too, but not a flat one below each."""
    slope = lambda s: np.hypot(*np.gradient(ndimage.gaussian_filter(h, s / cell), cell))
    fine, broad = slope(.5), slope(6)
    rise = (fine > 1.2 * broad + .06) & (fine > .7)
    tread = fine < .65 * broad
    k = max(3, int(24 / cell) | 1)
    share = lambda m: ndimage.uniform_filter(m.astype(np.float32), k)
    lab, n = ndimage.label(rise, np.ones((3, 3)))
    rise &= np.array([0] + [np.hypot(*(b.stop - b.start for b in q)) for q in ndimage.find_objects(lab)])[lab] * cell > 9
    land = (broad > .25) & (broad < 1.3) & (share(rise) > .05) & (share(tread) > .10)
    if (rise & land).any():
        # one step between two flats is the bank a river cuts, or a road's: straight down the hill there must be another, and another
        gy, gx = np.gradient(ndimage.gaussian_filter(h, 6 / cell), cell)
        i, j = np.nonzero(rise & land)
        d = np.column_stack([gy[i, j], gx[i, j]]) / np.maximum(broad[i, j], 1e-6)[:, None]
        steps, was = np.ones(len(i), np.int8), np.ones(len(i), bool)
        for way in (1, -1):
            was[:], gap = True, np.zeros(len(i), np.int8)
            for t in np.arange(cell, 45, cell):
                on = rise[np.clip(np.rint(i + way * d[:, 0] * t / cell).astype(int), 0, h.shape[0] - 1), np.clip(np.rint(j + way * d[:, 1] * t / cell).astype(int), 0, h.shape[1] - 1)]
                gap = np.where(on, 0, gap + 1)
                steps += on & ~was
                was = np.where(on, True, was & (gap * cell < 1.5))
        many = np.zeros(h.shape, np.float32)
        many[i, j] = steps >= 3
        land &= share(many) > .5 * share(rise & land)
    if sat is not None:  # sea rocks come in steps as well, and nothing grows on them
        land &= greenness(sat, cell) > .1
    return rise & land, closed(land, max(1, int(4 / cell)))


def brow(h: np.ndarray, face: np.ndarray, cell: float, sat: np.ndarray | None = None) -> np.ndarray:
    """The rounded shoulder over a high cliff: earth on its way down, too steep for turf and still too flat for rock. 1 where it is bare,
    2 where scrub holds on."""
    out = np.zeros(h.shape, np.uint8)
    if not face.any() or cell > 2:
        return out
    k = int(40 / cell) | 1
    lo, hi = ndimage.minimum_filter(h, k), ndimage.maximum_filter(h, k)
    slope = np.hypot(*np.gradient(ndimage.gaussian_filter(h, 1.5 / cell), cell))
    wob = ndimage.gaussian_filter(np.random.default_rng(3).standard_normal(h.shape), 1.6 / cell)
    wob /= max(float(wob.std()), 1e-6)
    m = ~face & (hi - lo > 18) & (h - lo > .6 * (hi - lo)) & (ndimage.distance_transform_edt(~face) * cell < 24) & (slope > .36 + .06 * wob)
    if sat is not None:
        m &= greenness(sat, cell) < .5
    out[m] = np.where(wob[m] > .5, 2, 1)
    return out


def domes(ground: np.ndarray, cell: float, wc: np.ndarray) -> np.ndarray:
    """In a land where it hardly ever rains: what stands high over the plain with bare ground on it and walls round it is rock all over, its top too, and what the land cover takes for grass there
    is rock of another colour. A dune is as high and as bare, but sand never lies steeper than 34 degrees."""
    h = ndimage.gaussian_filter(ground, 12 / cell)
    high = h - ndimage.minimum_filter(h, 2 * round(400 / cell) + 1) > 25
    out = np.zeros(high.shape, bool)
    if high.mean() * high.size * cell**2 < 2e4:
        return out
    wide = max(3, round(300 / cell))
    share = lambda m: ndimage.uniform_filter(m.astype(np.float32), wide)
    all_ = np.maximum(share(high), 1e-3)
    top = high & (wc != 10) & (share(high & (wc == 60)) > .55 * all_)
    parts, n = ndimage.label(ndimage.binary_dilation(top, iterations=max(1, round(24 / cell))))
    if not n:
        return out
    gz, gx = np.gradient(h, cell)
    steep = ndimage.mean(high & (np.hypot(gx, gz) > .85), parts, np.arange(n + 1))
    steep[0] = 0
    top &= (steep > .04)[parts]
    return high & (wc != 10) & ndimage.binary_dilation(top, iterations=max(1, round(90 / cell)))


def greenness(sat: np.ndarray, cell: float) -> np.ndarray:
    """0 where the satellite saw bare ground, 1 where it saw it grown over."""
    s = max(6 / cell, .5)
    r, g = (ndimage.gaussian_filter(sat[..., i], s) for i in (0, 1))
    return np.clip((g / np.maximum(r, .004) - .98) / .12, 0, 1)


def stony(sat: np.ndarray, cell: float) -> np.ndarray:
    """Where the satellite saw bare stone. Whatever grows takes the blue out of the light, green or withered: a meadow gone to straw sends back half as much blue as red, granite, limestone and
    gneiss three quarters and more. A map of the land cover has no kind for bare rock with a pine here and there: the top of Half Dome was grassland to it, and was drawn green."""
    s = max(5 / cell, .5)
    r, g, b = (ndimage.gaussian_filter(sat[..., i], s) for i in range(3))
    return (b > .72 * r) & (g < 1.04 * np.maximum(r, b)) & (.3 * r + .6 * g + .1 * b > .085) & (r < .5)


def shadow(ground: np.ndarray, cell: float, high: float, way: float) -> np.ndarray:
    """Where the land itself stands before the sun, `high` degrees up toward `way` (radians from north)."""
    k = max(1, round(4 / cell))
    n = ground.shape[0] // k * k
    h = ground[:n, :n].reshape(n // k, k, n // k, k).mean((1, 3)) if k > 1 else ground
    c, t = cell * k, math.tan(math.radians(high))
    over = np.zeros_like(h)
    for s in np.unique(np.round(np.geomspace(1, max(4, min(1800 / c, h.shape[0] / 3)), 40)).astype(int)):
        j, i = int(round(math.sin(way) * s)), int(round(-math.cos(way) * s))
        d = math.hypot(i, j) * c
        a, b = slice(max(0, -i), min(h.shape[0], h.shape[0] - i)), slice(max(0, -j), min(h.shape[1], h.shape[1] - j))
        over[a, b] = np.maximum(over[a, b], h[a.start + i:a.stop + i, b.start + j:b.stop + j] - d * t - h[a, b])
    dark = over > .6
    if k > 1:
        dark = np.pad(np.kron(dark, np.ones((k, k), bool)), ((0, ground.shape[0] - n), (0, ground.shape[1] - n)), mode="edge")
    return dark


def passing(passes: list[str] | None, lat: float, lon: float) -> tuple[float, float] | None:
    """Where the sun stood when the satellite came by, going by its scenes' names: degrees up, and radians from north."""
    days = sorted({m for m in re.findall(r"_(20\d{6})_", " ".join(passes or []))})
    if not days:
        return None
    at = [geo.sun(lat, lon, datetime.strptime(d, "%Y%m%d").replace(tzinfo=timezone.utc) + timedelta(hours=10.6 - lon / 15)) for d in days]
    return float(np.mean([a[0] for a in at])), math.atan2(sum(math.sin(math.radians(a[1])) for a in at), sum(math.cos(math.radians(a[1])) for a in at))


def unshade(sat: np.ndarray, cover: np.ndarray | None, ground: np.ndarray, cell: float, high: float, way: float, crown=None):
    """Colour and cover with the shadows that hills and cliffs threw on the satellite's morning taken out. `high` degrees up stood the sun, toward `way` (radians
    from north). What lay in the shade gets the light its lit neighbours had, band by band, since shade is blue as well as dark; and what the
    map took for woods or water only because it was dark is what lies next to it in the light."""
    dark = shadow(ground, cell, high, way)
    if not dark.any():
        return sat, cover
    f = max(1, round(8 / cell))
    down = lambda q: q[: q.shape[0] // f * f, : q.shape[1] // f * f].reshape(q.shape[0] // f, f, q.shape[1] // f, f).mean((1, 3))
    up = lambda q: np.pad(ndimage.zoom(q, f, order=1, grid_mode=True, mode="nearest"), ((0, sat.shape[0] % f), (0, sat.shape[1] % f)), mode="edge") if f > 1 else q
    # its pixels are ten metres wide, and lie up to as much again beside where they should
    off = ndimage.distance_transform_edt(~dark) * cell
    lum = sat @ np.array([.3, .6, .1], np.float32)
    lit, wide = (off > 22).astype(np.float32), 60 / (cell * f)
    if cover is not None:  # water is dark by itself, and lends its colour to nobody
        lit[np.isin(cover, (80, 70))] = 0
    # the foot of a cliff is told by the ground at its foot, and not by the meadow on top
    low, tall = down(ground), float(np.ptp(ground[off < 60])) + 1e-3
    step, base = max(8.0, tall / 12), float(ground[off < 60].min())
    N, D = np.zeros((*low.shape, 3), np.float32), np.zeros_like(low, np.float32)
    m, colour_ = down(lit), np.stack([down(sat[..., b] * lit) for b in range(3)], -1)
    for j in range(int(tall / step) + 2):
        z = base + j * step
        near = np.exp(-(((low - z) / step) ** 2)) + 1e-3
        mine = np.clip(1 - np.abs(low - z) / step, 0, 1)
        if not mine.any():
            continue
        D += mine * ndimage.gaussian_filter(m * near, wide)
        for b in range(3):
            N[..., b] += mine * ndimage.gaussian_filter(colour_[..., b] * near, wide)
    light = np.stack([up(N[..., b] / np.maximum(D, 1e-6)) for b in range(3)], -1)
    sure = up(np.clip(D / .002, 0, 1))
    shade = (off < 16) & (lum < .6 * (light @ np.array([.3, .6, .1], np.float32)))
    if cover is not None:
        shade &= ~((cover == 80) & ~dark)
    w = shade.astype(np.float32)
    dim = up(ndimage.gaussian_filter(down(lum * w), wide) / np.maximum(ndimage.gaussian_filter(down(w), wide), 1e-5))
    # what there is of light and dark within the shade stays; a pixel half out of it was never darker than half
    own = np.clip(lum / np.maximum(dim, .003), .7, 1.06)[..., None]
    much = np.clip(ndimage.gaussian_filter(w, 3 / cell) * 1.5, 0, 1) * sure
    out = sat + np.maximum(light * own - sat, 0) * much[..., None]
    if cover is not None:
        wrong = shade & np.isin(cover, (10, 80)) & (True if crown is None else crown < 2.5)
        if wrong.any():
            at = ndimage.distance_transform_edt((off <= 16) | (cover == 80), return_distances=False, return_indices=True)
            cover = np.where(wrong, cover[tuple(at)], cover)
    return np.clip(out, 0, 1).astype(np.float32), cover


def sky_view(surface: np.ndarray, cell: float, reach: float = 60, dirs: int = 12) -> np.ndarray:
    """How much of the sky each point sees, 0 to 1, from the horizon in a dozen directions."""
    out = np.zeros_like(surface, np.float32)
    steps = np.unique(np.round(np.geomspace(1, max(2, reach / cell), 9)).astype(int))
    n, m = surface.shape
    pad = steps.max()
    big = np.pad(surface, pad, mode="edge")
    for d in range(dirs):
        a = 2 * np.pi * d / dirs
        best = np.zeros_like(surface)
        for s in steps:
            i, j = int(round(np.sin(a) * s)), int(round(np.cos(a) * s))
            r = np.hypot(i, j) * cell
            if r == 0:
                continue
            h = big[pad + i: pad + i + n, pad + j: pad + j + m] - surface
            np.maximum(best, h / r, out=best)
        out += 1 / (1 + best**2)
    return out / dirs
