"""What people have planted: the hedges the map draws as lines, and the beds of its gardens and flower beds.

Where they run is mapped. Which kinds stand in them nobody has written down, so they are the ones that gardeners of such a
climate plant most, in flower when those flower; the receipt says which part is which. How tall a hedge is comes from the
map if somebody told it, else from the laser, else from what is usual in a town or between fields.
"""

from __future__ import annotations

import math

import numpy as np
from . import nd as ndimage
from scipy.spatial import cKDTree
from shapely import LineString, STRtree, contains_xy, distance, points, union_all

from . import flora, library, vines
from .surface import ASPHALT, BED, COBBLE, DECK, FIELD, PAVING, PITCH, ROCK, ROOFTOP, SNOW, rasterize

MOST = 26_000  # pieces of hedge and plants together; the nearest are kept
SPOT = 1500.   # square metres; a garden larger than this is a park, and only its flower beds are beds
HARD = (ASPHALT, PAVING, COBBLE, BED, DECK, PITCH, ROCK, ROOFTOP, SNOW)
MULCH = np.array([.088, .066, .048], np.float32)

# kind | latin | form | leaf | height | how far apart | how much of it | flowers=colours@months | what it is in winter: green, twigs, gone
BEDS = {
    "cool": """
        hydrangea | Hydrangea macrophylla | hydrangea | #586f2c | .6-1.15 | .85 | 4.5 | #d9c2dc #c22c56 #dd86ac #a184c6 #e6e2cf #d8bcd0 #c4b0dc @6-9 | twigs
        rose | Rosa × hybrida | rosebush | #52652f | .55-1.0 | .6 | 1.6 | #b3182a #e58aa4 #ece2c4 #e07a3c @5-10 | twigs
        lavender | Lavandula angustifolia | lavender | #7c8a6c | .35-.55 | .48 | 1 | #7a68b8 @6-8 | green
        shasta daisy | Leucanthemum × superbum | aster | #586a2f | .4-.7 | .42 | .7 | #ece9de @6-8 | gone
        Michaelmas daisy | Symphyotrichum novi-belgii | aster | #586a2f | .5-.9 | .45 | .7 | #8f78c4 #c878a8 @8-10 | gone
        garden tulip | Tulipa gesneriana | tulip | #5c8048 | .3-.5 | .22 | 1.6 | #c41e2c #e8b81e #d8628c #ece8dc @4-5 | gone
        euonymus | Euonymus fortunei | sclero | #64792c | .4-.8 | .8 | .5 | | green
        Japanese pittosporum | Pittosporum tobira | sclero | #4a6626 | .6-1.0 | 1.1 | .3 | | green
    """,
    "cold": """
        rugosa rose | Rosa rugosa | briar | #41682f | .6-1.1 | .8 | 2 | #c83c86 #ece6e2 @6-9 | twigs
        shrubby cinquefoil | Dasiphora fruticosa | shrub | #5c7a44 | .5-.9 | .8 | 1.5 | #e8c42c @6-9 | twigs
        smooth hydrangea | Hydrangea arborescens | hydrangea | #4c7434 | .7-1.1 | .9 | 1.2 | #e6e8d4 @7-9 | twigs
        shasta daisy | Leucanthemum × superbum | aster | #46682f | .4-.7 | .42 | 1 | #ece9de @6-8 | gone
        Michaelmas daisy | Symphyotrichum novi-belgii | aster | #46682f | .5-.9 | .45 | 1 | #8f78c4 #c878a8 @8-10 | gone
        garden tulip | Tulipa gesneriana | tulip | #5c8048 | .3-.5 | .22 | 1.5 | #c41e2c #e8b81e @5-6 | gone
        dwarf mountain pine | Pinus mugo | krummholz | #35502a | .5-1.0 | 1.1 | .8 | | green
    """,
    # the cities between the Great Lakes and the Atlantic: hot summers over ground that froze to the knee, where the big garden
    # hydrangea seldom flowers. Clipped evergreens, and low annuals set out in May and pulled up at the first frost
    "snowy": """
        Green Velvet box | Buxus 'Green Velvet' | sclero | #44662c | .5-.85 | .85 | 2.2 | | green
        wax begonia | Begonia × semperflorens-cultorum | geranium | #5a7a34 | .20-.30 | .27 | 3 | #c41e2c #d8486c #c41e2c #ece2e0 @5-10 | gone
        zonal geranium | Pelargonium × hortorum | geranium | #5a8038 | .3-.45 | .4 | .9 | #cc2430 @5-10 | gone
        shrub rose | Rosa 'Knock Out' | briar | #3f6530 | .7-1.1 | .9 | .9 | #c21e4a @6-10 | twigs
        smooth hydrangea | Hydrangea arborescens | hydrangea | #4c7434 | .8-1.2 | 1.1 | .7 | #e6e8d4 @6-8 | twigs
        orange coneflower | Rudbeckia fulgida | aster | #4a6c30 | .45-.7 | .42 | .8 | #e6a41c @7-10 | gone
        purple coneflower | Echinacea purpurea | aster | #4a6a34 | .6-.9 | .42 | .6 | #b8689c @6-8 | gone
        catmint | Nepeta × faassenii | lavender | #788a68 | .35-.55 | .6 | .8 | #8478bc @5-9 | gone
        garden tulip | Tulipa gesneriana | tulip | #5c8048 | .3-.5 | .22 | 3 | #c41e2c #e8b81e #d8628c #ece8dc @4-5 | gone
    """,
    "warm": """
        lavender | Lavandula angustifolia | lavender | #83907a | .4-.65 | .6 | 2 | #7a68b8 @5-8 | green
        rosemary | Salvia rosmarinus | lavender | #5c7050 | .5-.9 | .8 | 1.4 | #8c9ccc @1-5 | green
        oleander | Nerium oleander | broom | #51703c | 1.0-2.0 | 1.5 | 1 | #dc6c94 #ece4e0 #c43848 @5-10 | green
        zonal geranium | Pelargonium × hortorum | geranium | #5a8038 | .3-.5 | .45 | 1.4 | #cc2430 #e07ca0 @4-11 | green
        rose | Rosa × hybrida | rosebush | #3f6530 | .55-1.0 | .7 | .9 | #b3182a #e58aa4 #ece2c4 @4-11 | twigs
        Japanese pittosporum | Pittosporum tobira | sclero | #44662f | .7-1.3 | 1.1 | 1 | | green
        lavender cotton | Santolina chamaecyparissus | cushion | #98a08c | .3-.45 | .6 | .8 | #e0bc28 @6-7 | green
    """,
    "tropic": """
        jungle geranium | Ixora coccinea | hydrangea | #3c6a28 | .6-1.1 | .8 | 2 | #d83c20 #e88c30 @1-12 | green
        Chinese hibiscus | Hibiscus × rosa-sinensis | hibiscus | #3d6b27 | .8-1.6 | 1.1 | 1.6 | #cc1c2c #e88ca0 #e8b42c @1-12 | green
        garden croton | Codiaeum variegatum | broadshrub | #8c7a22 | .6-1.2 | .8 | 1.3 | | green
        parrot's flower | Heliconia psittacorum | broad | #4c7c2c | .8-1.5 | .7 | 1 | | green
        largeleaf lantana | Lantana × strigocamara | geranium | #4f7432 | .4-.7 | .7 | 1 | #e8a024 #d85c8c @1-12 | green
        jade bush | Duranta erecta | sclero | #7c9a30 | .4-.7 | .6 | 1 | | green
    """,
    "dry": """
        oleander | Nerium oleander | broom | #51703c | 1.0-2.0 | 1.5 | 1.4 | #dc6c94 #ece4e0 @4-10 | green
        largeleaf lantana | Lantana × strigocamara | geranium | #4f7432 | .4-.7 | .8 | 1.4 | #e8a024 #d85c8c @4-11 | green
        Texas sage | Leucophyllum frutescens | shrub | #8a9484 | .7-1.3 | 1.2 | 1 | #b070c0 @6-10 | green
        century plant | Agave americana | rosette | #7c9284 | .6-1.1 | 1.6 | .6 | | green
        rosemary | Salvia rosmarinus | lavender | #5c7050 | .5-.8 | .9 | .8 | #8c9ccc @1-5 | green
    """,
}
# forms whose flowers the viewer builds petal by petal (viewer/src/plant-blossom.ts)
BRED = ("rosebush", "briar", "geranium", "hibiscus")
# what a clipped hedge is of, low and high; and one between fields
HEDGES = {
    "cool": (("box", "Buxus sempervirens", "#4f6a2c"), ("privet", "Ligustrum ovalifolium", "#526f30"), ("hawthorn", "Crataegus monogyna", "#4c6c30")),
    "cold": (("box", "Buxus sempervirens", "#4f6a2c"), ("yew", "Taxus baccata", "#30502a"), ("hawthorn", "Crataegus monogyna", "#4c6c30")),
    "snowy": (("box", "Buxus sempervirens", "#4f6a2c"), ("yew", "Taxus baccata", "#30502a"), ("hawthorn", "Crataegus monogyna", "#4c6c30")),
    "north": (("alpine currant", "Ribes alpinum", "#4d7030"), ("alpine currant", "Ribes alpinum", "#4d7030"), ("downy birch", "Betula pubescens", "#56732f")),
    "warm": (("box", "Buxus sempervirens", "#4f6a2c"), ("cherry laurel", "Prunus laurocerasus", "#42682a"), ("Italian cypress", "Cupressus sempervirens", "#3a5630")),
    "tropic": (("jungle geranium", "Ixora coccinea", "#3c6a28"), ("weeping fig", "Ficus benjamina", "#3c6828"), ("Chinese hibiscus", "Hibiscus × rosa-sinensis", "#3d6b27")),
    "dry": (("oleander", "Nerium oleander", "#51703c"), ("oleander", "Nerium oleander", "#51703c"), ("oleander", "Nerium oleander", "#51703c")),
}
# what else has seeded itself into one between fields that nobody clips square, and how much of it
SEEDED = {"Crataegus monogyna": (("blackthorn", "Prunus spinosa", "#44592d", .25), ("dog rose", "Rosa canina", "#4c6632", .12)), "Betula pubescens": (("alpine currant", "Ribes alpinum", "#4d7030", .12),)}
# how long a leaf of each is, metres, and how its twigs are set: small round leaves in rows, small and pointed, broad, or needles
TWIGS = ("small", "round", "broad", "needle")  # (in this order in the viewer: `hedge` in plant-bush.ts)
LEAVES = {"Buxus sempervirens": (.019, "round"), "Ligustrum ovalifolium": (.034, "broad"), "Crataegus monogyna": (.032, "small"), "Taxus baccata": (.022, "needle"),
          "Prunus laurocerasus": (.09, "broad"), "Cupressus sempervirens": (.012, "needle"), "Ixora coccinea": (.07, "broad"), "Ficus benjamina": (.06, "broad"),
          "Hibiscus × rosa-sinensis": (.075, "broad"), "Nerium oleander": (.10, "small"), "Ribes alpinum": (.035, "broad"), "Betula pubescens": (.035, "broad")}
# mild and moist all summer though the hills behind are parched: here hydrangeas are what one remembers. South, north, west, east.
FOG = [(36.4, 42, -124.6, -122.2), (42.3, 44, -9.6, -1.5), (36.8, 42.3, -9.6, -8.2), (36.7, 39.9, -31.5, -24.9), (32.3, 33.2, -17.4, -16.2)]

SNOWY = ("eastern", "tallgrass")  # (keys of flora.floras)


def climate(w) -> str:
    """Which of the lists above the gardeners of this place choose from."""
    lat, lon = w.frame.lat, w.frame.lon
    if any(s < lat < n and a < lon < b for s, n, a, b in FOG):
        return "cool"
    if lat > 36.5 and next(iter(flora.zones(flora.at(lat, lon), w.origin_elevation)), "") in SNOWY:
        return "snowy"
    kind = flora.climate(lat, lon, w.origin_elevation, {})
    if kind == "tropic":
        return "tropic" if abs(lat) < 29 else "warm"  # (the gardens of the Gulf and of southern China see frost)
    return {"mediterranean": "warm", "desert": "dry", "steppe": "cold", "boreal": "cold", "alpine": "cold"}.get(kind, "cool" if abs(lat) > 33 else "warm")


def _kinds(which: str, month: int) -> list[dict]:
    """The rows of a list, dressed for the month: a row for each colour a kind flowers in."""
    out = []
    for line in BEDS[which].strip().splitlines():
        name, latin, form, leaf, h, apart, share, bloom, winter = (v.strip() for v in line.split("|"))
        colours, months = (bloom.split("@")[0].split(), tuple(map(int, bloom.split("@")[1].split("-")))) if bloom else ([], (1, 0))
        on = bool(bloom) and flora.within(month, months)
        cold = month in (12, 1, 2, 3)
        if winter == "gone" and not on:  # cut down, or not up yet
            continue
        h = tuple(map(float, h.split("-")))
        bare = cold and winter == "twigs"
        for c in colours if on else [None]:
            out.append(dict(name=name, latin=latin, form="twigs" if bare else form, leaf=flora.TWIG if bare else flora._rgb(leaf), h=h, apart=float(apart),
                            share=float(share) / (len(colours) if on else 1), bloom=flora._rgb(c) if c else None, months=months, winter=winter))
    return out


def _lines(geom) -> list[np.ndarray]:
    parts = getattr(geom, "geoms", [geom])
    return [np.asarray((p.exterior if p.geom_type == "Polygon" else p).coords)[:, :2] for p in parts if p.geom_type in ("LineString", "Polygon")]


def _eased(line: np.ndarray, most: float = .6) -> np.ndarray:
    """A clipped hedge goes round a bend, where the map draws it with a corner. A square corner stays one: that was meant."""
    for _ in range(2):
        if len(line) < 3:
            return line
        out = [line[0]]
        for a, b, c in zip(line, line[1:], line[2:]):
            u, v = a - b, c - b
            m, n = np.hypot(*u), np.hypot(*v)
            if min(m, n) < 1e-3 or -(u @ v) / (m * n) < math.cos(math.radians(65)):
                out.append(b)
                continue
            out += [b + u / m * min(most, m * .3), b + v / n * min(most, n * .3)]
        line, most = np.array([*out, line[-1]]), most * .4
    return line


def _mapped(w):
    """Hedges and planted ground near the eye, as the map has them, once."""
    if getattr(w, "_garden", None) is not None:
        return w._garden
    near, g = w.data.get("near") or {}, w.grids[0]
    from shapely.geometry import box
    here = box(g.cx - g.half + 2, g.cz - g.half + 2, g.cx + g.half - 2, g.cz + g.half - 2)
    hedges = [(q.geom, q.props.get("height")) for q in near.get("infrastructure", []) if q.props.get("class") == "hedge" and q.geom.length > 1 and q.geom.intersects(here)]
    whole = union_all([a.buffer(1.0) for a, _ in hedges]) if hedges else None
    beds, round_ = [], []
    for q in near.get("land_use", []) + near.get("land", []):
        kind, a = q.props.get("class"), q.geom
        if kind not in ("flowerbed", "garden", "shrub") or a.geom_type not in ("Polygon", "MultiPolygon") or not a.is_valid or not a.intersects(here) or a.area < .5:
            continue
        for p in getattr(a, "geoms", [a]):
            edged = whole is not None and p.exterior.intersection(whole).length > .4 * p.exterior.length
            if kind == "flowerbed" or kind == "shrub" and p.area < 4 * SPOT or edged and p.area < SPOT:
                beds.append((p.buffer(-.45 if edged else -.12), kind, True))
                if edged and kind == "garden":
                    round_.append(p)
            elif kind == "garden" and p.area < 2 * SPOT:  # a lawn, most often, with something planted along its edge
                beds.append((p.difference(p.buffer(-1.3)).buffer(-.1), kind, False))
    w._garden = hedges, [b for b in beds if not b[0].is_empty]
    w._hedged = round_
    return w._garden


def outlines(w) -> list:
    """The same gardens out to the hedge that goes round them, as the map draws it."""
    _mapped(w)
    return w._hedged


def _on_the_wall(hedges: list, walled: list, reach: float = 1.9, inside: float = .55) -> list:
    """The map's hedge beside a walled bed is the one that stands in it, close behind its wall: there, and not in the gutter, it runs, and in one piece."""
    if not hedges or not walled:
        return hedges
    out, taken = [], []
    rings = [LineString(p.exterior.coords) for q in walled for p in getattr(q.buffer(-inside), "geoms", [q.buffer(-inside)]) if p.geom_type == "Polygon" and p.length > 4]
    for ring in rings:
        close = [(a, h) for a, h in hedges if a.distance(ring) < reach]
        if not close:
            continue
        n = max(8, int(ring.length / .4))
        spot = points([ring.interpolate(i / n, normalized=True).coords[0] for i in range(n)])
        on = distance(spot, union_all([a for a, _ in close])) < reach
        if on.sum() < 6:
            continue
        on = ndimage.binary_closing(np.r_[on, on, on], iterations=5)[n:2 * n]  # it does not stop for a gap of four metres
        tall = [t for _, h in close if (t := _metres(h))]
        line = np.array([q.coords[0] for q in spot])
        if on.all():
            runs = [np.vstack([line, line[:1]])]
        else:
            k = int(np.argmin(on))
            on, line = np.roll(on, -k), np.roll(line, -k, axis=0)
            edge = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]))
            runs = [line[a:b] for a, b in zip(edge[::2], edge[1::2]) if b - a > 3]
        out += [(LineString(q), max([.8, *tall])) for q in runs]  # (a map that says 25 cm of it has measured something else: it comes to the hip, or nobody sees it behind the wall)
        taken.append(ring.buffer(reach))
    if not taken:
        return hedges
    gone = union_all(taken)
    left = [(b, h) for a, h in hedges for b in getattr(a.difference(gone), "geoms", [a.difference(gone)]) if b.length > (1.5 if a.disjoint(gone) else 3)]  # (no stumps beyond its ends)
    return left + out


def hedged(w) -> list:
    """Small gardens with a hedge round them: beds, though the map has no word for that. No slab may lie there (`paving`)."""
    return [b for b, kind, full in _mapped(w)[1] if full and kind == "garden"]


def _beds(w) -> list:
    """The map's beds, and those that `paving` walled in between the bends of a street, where the map has none."""
    beds, walled = _mapped(w)[1], w.data.get("walled") or []
    banked = [(b, "walled", True) for b in w.data.get("banked") or []]  # and the banks beside a town's public steps (stairs.banks)
    if banked and (own := [b for b, *_ in beds] + walled):
        own = union_all([b.buffer(.3) for b in own])
        banked = [(p, *rest) for b, *rest in banked for p in getattr(b.difference(own), "geoms", [b.difference(own)]) if p.geom_type == "Polygon" and p.area > 1.5]
    if not walled:
        return beds + banked
    ground = union_all(walled)
    known = union_all([b for b, kind, full in beds if full and kind == "garden"])
    beds = [b for b in beds if b[1] != "garden" or not b[2] or b[0].intersection(ground).area < .6 * b[0].area]  # (the others are part of what is walled)
    told = union_all([b.buffer(.3) for b, _, full in beds if full])
    left = [q.buffer(-.15).difference(told).buffer(-.25).buffer(.25) for q in walled]
    return beds + banked + [(p, "hedged" if p.intersection(known).area > .4 * p.area else "walled", p.area < SPOT) for q in left for p in getattr(q, "geoms", [q]) if p.geom_type == "Polygon" and p.area > 1.5]


def planted(w) -> list:
    """Where nobody can stand for what grows there: the beds that are full, and the hedges with an arm's length to either side."""
    return [b for b, _, full in _beds(w) if full] + [a.buffer(.6) for a, _ in _on_the_wall(_mapped(w)[0], w.data.get("walled") or [])]


def dig(w, k: np.ndarray, grid, c: np.ndarray | None = None):
    """Turn the ground of the beds: dug soil under bark, as on a field, not lawn. Call it for the kinds of ground first, and with their colours after."""
    beds = [(b, 1) for b, _, full in _beds(w) if full]
    if not beds:
        return k if c is None else c
    if c is None:
        w.data["dug"] = on = (rasterize(beds, grid) > 0) & ~np.isin(k, HARD)
        k[on] = FIELD
        return k
    on = w.data.get("dug")
    if on is not None and on.any():
        n = c.shape[0]
        at = np.arange(n) * on.shape[0] // n
        m = ndimage.gaussian_filter(on[np.ix_(at, at)].astype(np.float32), .7)[..., None]
        grain = 1 + .16 * np.random.default_rng(61).normal(size=(n, n, 1)).astype(np.float32)
        c += .85 * m * (MULCH * np.clip(grain, .6, 1.5) - c)
    return c


BEND = 4  # where a hedge turns, each length of it is laid in so many


def _run(line: np.ndarray, step: float, parts: int = 1) -> tuple[np.ndarray, np.ndarray]:
    """Places every `step` along a line, and the way it runs there; `parts`: or each of those steps in so many."""
    d = np.hypot(*np.diff(line, axis=0).T)
    line, d = line[np.r_[True, d > 1e-3]], d[d > 1e-3]
    if not len(d):
        return np.zeros((0, 2)), np.zeros(0)
    s, L = np.r_[0, np.cumsum(d)], d.sum()
    n, step = max(1, round(L / step)) * parts, step / parts
    t = (np.arange(n) + .5) * L / n
    p = np.column_stack([np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])])
    e = np.minimum(t + step / 2, L), np.maximum(t - step / 2, 0)  # over its own length: a hedge goes round a bend
    v = [np.column_stack([np.interp(q, s, line[:, 0]), np.interp(q, s, line[:, 1])]) for q in e]
    return p, np.arctan2(*(v[0] - v[1]).T[::-1])


def plant(w) -> dict | None:
    """Everything that was planted, each where it stands: `kinds`, and for each plant its kind, x, z, height, the way it is turned,
    how wide against how it was grown, how light, and the height of the soil it stands in where that was told (else -1e9). None where the map knows of nothing."""
    from . import things  # (which draws on much that draws on this)
    hedges, beds, told_beds = _on_the_wall(_mapped(w)[0], w.data.get("walled") or []), _beds(w), things.potted(w)
    vine, trained = vines.trained(w)
    if not hedges and not beds and not told_beds and not len(vine) and not len(trained):
        return None
    if w.data.get("walled") and hedges:  # nothing else grows in a hedge
        full = union_all([a.buffer(.36) for a, _ in hedges])
        beds = [(p, sort, all_) for b, sort, all_ in beds for q in [b.difference(full) if sort in ("walled", "hedged") else b] for p in getattr(q, "geoms", [q]) if p.geom_type == "Polygon" and p.area > .4]
    g, which, rng = w.grids[0], climate(w), np.random.default_rng(71)
    k = w.data["classes"][0]
    fine = k.shape[0] / (2 * g.half)
    at = lambda p: k[np.clip(((p[:, 1] - g.cz + g.half) * fine).astype(int), 0, k.shape[0] - 1), np.clip(((p[:, 0] - g.cx + g.half) * fine).astype(int), 0, k.shape[0] - 1)]
    inside = lambda p: (np.abs(p[:, 0] - g.cx) < g.half - 1) & (np.abs(p[:, 1] - g.cz) < g.half - 1)
    town = _town(w)
    bedded = union_all([b.buffer(1.2) for b, _, all_ in beds if all_]) if beds else None
    scan = (w.data.get("scans") or [None])[0]
    over = None if scan is None else ndimage.maximum_filter(np.where(scan.roof > .1, 0, scan.surface - scan.ground), 3)
    kinds, rows, clipped, told, metres = [], [], [], 0, 0.
    by: dict[tuple, int] = {}
    for geom, high in hedges:
        for line in _lines(geom):
            mid = line.mean(0)
            urban = town(mid) or any(b.distance(geom) < 2 for b, _, _ in beds)  # (or along somebody's flower bed)
            h = _metres(high)
            told += h is not None
            if h is None and over is not None:
                p, _ = _run(line, 1.)
                p = p[inside(p)]
                if len(p):
                    r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(p[:, 0], p[:, 1]))
                    m = float(np.median(over[r, c]))
                    h = m if .35 < m < 5 else None
                    h = h and max(h, .6) if urban else h  # (what is narrower than its dots a laser sees too low)
            if h and h < .5 and bedded is not None and urban and bedded.intersection(geom).length > .5 * geom.length:
                h = .5  # round shrubs that come to the hip
            if _metres(high) is None and any(b.distance(geom) < 1 and b.area < 400 for b, _, _ in beds):
                h = min(h or .6, .6)  # who lays an edge round flowers wants them seen over it: what a laser finds higher there is the flowers
            h = float(np.clip(h or (1.0 if urban else 1.7), .2, 5))
            h = min((.25, .4, .6, .8, 1.0, 1.3, 1.6, 2.0, 2.6, 3.4, 4.5), key=lambda v: abs(math.log(v / h)))
            north = abs(w.frame.lat) > 61
            row = HEDGES["north" if north else which]  # neither box nor hawthorn is much planted in Iceland or Lapland
            kind = row[0 if h < 1.15 else 1] if urban else row[2 if h > .9 else 0]
            if north or not urban:  # a row of bushes grown into each other: nobody trims it to a box
                shrubs = [(*(row[2] if north else kind), 1.), *SEEDED.get(row[2][1] if north else kind[1], ())]
                first_ = by.setdefault((shrubs[0][1], h, False), len(kinds))
                if first_ == len(kinds):
                    kinds += [dict(form="shrub", name=f"{q[0]} hedge", latin=q[1], leaf=flora._rgb(q[2]), bloom=None, h=(round(h * .8, 2), round(h * 1.2, 2)), months=(1, 0), winter="twigs") for q in shrubs]
                p, a = _run(line, .5 * h)
                p = p + np.column_stack([-np.sin(a), np.cos(a)]) * rng.normal(0, .09 * h, len(p))[:, None]
                p = p[inside(p) & ~np.isin(at(p), (ASPHALT, BED, ROOFTOP, DECK))]
                n = len(p)
                metres += .5 * h * n
                which_ = rng.choice(len(shrubs), n, p=[1 - sum(q[3] for q in shrubs[1:]), *(q[3] for q in shrubs[1:])])
                rows.append(np.column_stack([first_ + which_, p, h * np.clip(rng.normal(1, .11, n), .75, 1.3), rng.uniform(0, 2 * np.pi, n), rng.uniform(.9, 1.1, n), rng.uniform(.88, 1.12, n)]))
                continue
            broad, long = round(.26 + .30 * h, 2) if urban else round(.5 + .42 * h, 2), round(min(1.5, .36 + .62 * h), 2)
            for short in (False, True):
                if (kind[1], h, urban, short) not in by:
                    by[kind[1], h, urban, short] = len(kinds)
                    leaf, set_ = LEAVES[kind[1]]
                    kinds.append(dict(form="hedge", name=f"{kind[0]} hedge", latin=kind[1], leaf=flora._rgb(kind[2]), bloom=None, h=(h, h),
                                      box=[round(long * .92 / BEND + .08, 3) if short else long, broad, .012 if urban else .11, leaf, TWIGS.index(set_)]))
            line = _eased(line)
            p, a = _run(line, long * .92)
            turn = np.abs((np.diff(a) + np.pi) % (2 * np.pi) - np.pi) * broad / 2 > .03  # two straight pieces would gape by that much at the outside of a bend
            bent = np.r_[False, turn] | np.r_[turn, False] if len(a) else np.zeros(0, bool)
            parts, way = _run(line, long * .92, BEND)
            on = np.repeat(bent, BEND)
            p, a, which_ = np.concatenate([p[~bent], parts[on]]), np.concatenate([a[~bent], way[on]]), np.r_[np.full((~bent).sum(), by[kind[1], h, urban, False]), np.full(on.sum(), by[kind[1], h, urban, True])]
            ok = inside(p) & ~np.isin(at(p), (ASPHALT, BED, ROOFTOP, DECK))
            p, a, which_ = p[ok], a[ok] + np.pi * rng.integers(0, 2, ok.sum()), which_[ok]  # (seen from either side, no two alike in a row)
            metres += long * .92 * len(p) - long * .92 * (1 - 1 / BEND) * (which_ == by[kind[1], h, urban, True]).sum()
            clipped.append(np.column_stack([p, a, np.full(len(p), long / 2), np.full(len(p), broad / 2)]))
            rows.append(np.column_stack([which_, p, h * rng.normal(1, .012 if urban else .07, len(p)), a, np.ones(len(p)), rng.uniform(.92, 1.08, len(p))]))
    month = (w.when.month - 1 + (6 if w.frame.lat < 0 and abs(w.frame.lat) > 12 else 0)) % 12 + 1
    choice, first, area, n_beds, n_walled = _kinds(which, month), len(kinds), 0., 0, 0
    if beds and choice:
        for n, q in enumerate(choice):
            kinds.append({v: q[v] for v in ("form", "name", "latin", "leaf", "bloom", "h", "months", "winter")})
        share, apart = np.array([q["share"] for q in choice]), np.array([q["apart"] for q in choice])
        if which == "cool" and abs(w.frame.lat) > 45:  # hydrangeas fill whole beds along mild foggy coasts; farther north a bed is roses first, and more mixed
            share = share * [dict(hydrangea=.25, rosebush=2., sclero=2.5).get(q["form"], 1.) for q in choice]
        beds = sorted(beds, key=lambda b: b[0].centroid.x ** 2 + b[0].centroid.y ** 2)
        for i, (b, sort, full) in enumerate(beds):
            if area > 9000:
                break
            got = _fill(b, share, apart, np.random.default_rng(1000 + i), full)
            if not len(got):
                continue
            p, q = got[:, :2], got[:, 2].astype(int)
            ok = inside(p) & ~np.isin(at(p), HARD) & ~_within(np.concatenate(clipped) if clipped else np.zeros((0, 5)), p, .22 * apart[q])
            p, q = p[ok], q[ok]
            area, n_beds, n_walled = area + b.area, n_beds + (sort != "walled"), n_walled + (sort == "walled")
            h = np.array([choice[v]["h"] for v in q]).reshape(-1, 2)
            rows.append(np.column_stack([q + first, p, h[:, 0] + (h[:, 1] - h[:, 0]) * rng.beta(2, 2, len(p)), rng.uniform(0, 2 * np.pi, len(p)), rng.uniform(.9, 1.15, len(p)), rng.uniform(.88, 1.12, len(p))]))
    for A, sort in ((vine, vines.kind(w)), (trained, vines.field(w))):
        if len(A):
            rows.append(np.column_stack([A[:, 0] + len(kinds), A[:, 1:]]))
            kinds.append(sort)
    rows = [np.column_stack([r, np.full(len(r), -1e9)]) for r in rows]
    for q in told_beds:
        how, h, p = things.POTTED[q["kind"]], q["tall"], np.array(q["stand"])
        rows.append(np.column_stack([np.full(len(p), len(kinds)), p[:, 0], p[:, 1], p[:, 3], rng.uniform(0, 2 * np.pi, len(p)), p[:, 4] / p[:, 3] / (2 * how["round"]), rng.uniform(.9, 1.1, len(p)), p[:, 2]]))
        same = next((i for i, k in enumerate(kinds) if k["name"] == how["name"] and (k.get("told"), k["h"]) == ((q["leaf"], q["bloom"]), (h, h))), None)
        if same is None:
            kinds.append({a: v for a, v in how.items() if a != "round"} | dict(leaf=flora._rgb(q["leaf"]), bloom=flora._rgb(q["bloom"]), h=(h, h), told=(q["leaf"], q["bloom"])))
        else:
            rows[-1][:, 0] = same
    A = np.concatenate(rows).astype(np.float32) if rows else np.zeros((0, 8), np.float32)
    if not len(A):
        return None
    A = A[np.argsort(np.hypot(A[:, 1], A[:, 2]), kind="stable")[:MOST]]
    used = np.unique(A[:, 0].astype(int))
    A[:, 0] = np.searchsorted(used, A[:, 0])
    from .plants import _calm  # (it draws on this file)
    kinds = [{a: v for a, v in kinds[i].items() if a != "told"} | dict(leaf=kinds[i]["leaf"] if kinds[i]["form"] in ("trellis", "vine") else _calm(kinds[i]["leaf"])) for i in used]  # (a vine's own green is measured, and matt)
    if metres:
        w.note("hedges", "mapped", "Overture infrastructure", f"{metres:,.0f} m of hedge stand where the map draws them; " + (f"{told} of them with the height it tells, the rest " if told else "") + ("as tall as the laser met them" if over is not None else "as tall as is usual") + "; which shrub each is of is inferred from the climate")
    if n_beds or n_walled:
        names = ", ".join(dict.fromkeys(q["name"] for q in kinds if not q["name"].endswith("hedge")))
        w.note("garden beds", "inferred", "Overture land use, the climate and the month", " and ".join([f"{n_beds} beds lie where the map has them"] * (n_beds > 0) + [f"{n_walled} between the bends of a street, where nothing says so"] * (n_walled > 0)) + f"; what is planted in them is what gardeners of such a climate plant most ({names}), and each plant's place is invented")
    if told_beds:
        w.note("beds told by hand", "inferred", "whoever looked", f"{sum(len(q['stand']) for q in told_beds):,} plants in beds that a place file tells of: " + ", ".join(dict.fromkeys(things.POTTED[q["kind"]]["name"] for q in told_beds)) + "; where in its bed each stands is invented")
    return dict(kinds=kinds, stand=A)


def twigs(k: dict) -> str | None:
    """Whose twigs a garden plant wears, out of the library."""
    return None if k["form"] in ("hedge", "broad") else library.twigs(k["latin"], "shrub" if k["form"] in BRED else k["form"])


def wear(k: dict, brush: dict) -> dict:
    """And how: what gardeners have bred keeps its own full flowers and its own upright bush, whatever its wild kin's are like."""
    return brush if k["form"] not in BRED else dict(file=brush["file"], look={q: brush["look"][q] for q in ("len", "gap", "aspect") if q in brush["look"]})


def clear(w, low: np.ndarray) -> None:
    """No wild bush comes up among what is planted: in the map of bushes that ground is marked as free of them."""
    hedges, beds = _on_the_wall(_mapped(w)[0], w.data.get("walled") or []), _beds(w)
    shapes = [(a.buffer(.9), 1) for a, _ in hedges] + [(b.buffer(.3), 1) for b, _, full in beds if full]
    if shapes:
        low[(rasterize(shapes, w.grids[0]) > 0) & (low != 255)] = 251
    on = w.data.get("dug")
    if on is not None and on.any():  # and where somebody digs, no grass and no stone either
        at = np.arange(len(low)) * len(on) // len(low)
        low[ndimage.binary_dilation(on[np.ix_(at, at)], iterations=max(1, round(1.5 / w.grids[0].cell))) & (low != 255) & (low != 254)] = 253


def _metres(v) -> float | None:
    try:
        v = float(str(v).split()[0])
    except (ValueError, IndexError):
        return None
    return v if .1 < v < 8 else None


def _town(w):
    """Is there a house within 40 m of a place, so that its hedge is clipped?"""
    homes = [q.geom for q in (w.data.get("near") or {}).get("building", [])]
    if not homes:
        return lambda p: False
    tree = STRtree(homes)
    return lambda p: len(tree.query(points(*p), predicate="dwithin", distance=40)) > 0


def _within(boxes: np.ndarray, p: np.ndarray, room: np.ndarray) -> np.ndarray:
    """Which plants would stand in a clipped hedge, or come up through its side? `boxes`: middle, bearing, half its length and half its breadth."""
    out = np.zeros(len(p), bool)
    if not len(boxes) or not len(p):
        return out
    near = cKDTree(boxes[:, :2]).query_ball_point(p, float(np.hypot(boxes[:, 3], boxes[:, 4]).max() + room.max()))
    for i, at in enumerate(near):
        if at:
            q = boxes[at]
            d, c, s = p[i] - q[:, :2], np.cos(q[:, 2]), np.sin(q[:, 2])
            out[i] = bool(((np.abs(d[:, 0] * c + d[:, 1] * s) < q[:, 3] + .05) & (np.abs(d[:, 1] * c - d[:, 0] * s) < q[:, 4] + room[i])).any())
    return out


def _fill(b, share: np.ndarray, apart: np.ndarray, rng, full: bool) -> np.ndarray:
    """Plants over a bed, x, z and which: several of a kind together, each as far from the next as it grows wide."""
    x0, z0, x1, z1 = b.bounds
    if (x1 - x0) * (z1 - z0) > 4e4:
        return np.zeros((0, 3))
    n = int(min(30_000, (x1 - x0) * (z1 - z0) * 16))
    p = np.column_stack([rng.uniform(x0, x1, n), rng.uniform(z0, z1, n)])
    p = p[contains_xy(b, p[:, 0], p[:, 1])]
    if not len(p):
        return np.zeros((0, 3))
    # each kind has its drifts, a stride or three across: the one whose own slow wave stands highest holds the ground
    wave = np.stack([sum(np.sin((p[:, 0] * math.cos(t) + p[:, 1] * math.sin(t)) * f + s) for t, f, s in zip(rng.uniform(0, 6.3, 4), (1.1, 1.7, 2.3, 3.1), rng.uniform(0, 6.3, 4))) for _ in share], 1)
    which = (wave * .55 + np.log(share)[None] * 1.2 + rng.gumbel(size=wave.shape) * .25).argmax(1)
    wide = apart[which] * (1 if full else 1.5)
    cell, held, out = float(apart.max()) * 1.5, {}, []
    room = distance(points(p), b.boundary) if full else np.full(len(p), 9.)  # what grows wide stands back from the edge, or it hangs over the path
    for i in np.argsort(-wide + rng.uniform(0, .25, len(p)), kind="stable"):
        if room[i] < .42 * wide[i]:
            continue
        x, z, r = p[i, 0], p[i, 1], wide[i]
        a, c = int(x // cell), int(z // cell)
        if all(math.hypot(x - q[0], z - q[1]) >= .5 * (r + q[2]) * .92 for u in (-1, 0, 1) for v in (-1, 0, 1) for q in held.get((a + u, c + v), ())):
            held.setdefault((a, c), []).append((x, z, r))
            out.append((x, z, which[i]))
    return np.array(out).reshape(-1, 3)
