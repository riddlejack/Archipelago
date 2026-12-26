"""What grows near the eye: grass, brush, flowers and reeds, for where on Earth this is and what month it is.

`flora` says which species belong here; nobody has mapped single plants, so which one stands where is invented, and the
receipt says both. What is measured is used: the satellite's colour of the ground and, where a laser scan flew, the place
and height of every low bush.
"""

from __future__ import annotations

import re

import numpy as np
import shapely
from . import nd as ndimage
from shapely import box

from . import embank, falls, floor as underfoot, flora, garden, geysers, library, suburb, surface, trees, vines, water
from .sources import ecoregions, natives
from .sources.climate import months
from .raster import Grid
from .surface import ASPHALT, BED, COBBLE, DECK, FIELD, FOREST, GRASS, GRAVEL, PAVING, PITCH, ROCK, ROOFTOP, SAND, SCRUB, SNOW, SOIL, rasterize

KINDS = ("trees", "grasses", "shrubs", "flowers", "waterside")
MOWN = 16  # the table's seventeenth row: grass that somebody cuts
MOWN_USE = {"grass", "park", "garden", "lawn", "village_green", "cemetery", "grave_yard", "golf_course", "fairway", "recreation_ground", "playground",
            "university", "college", "school", "kindergarten", "hospital", "stadium", "track"}  # (and wherever somebody is paid to keep the grounds)

# height m, blades (1 is a full sward), blade width mm, tussocks 0..1, bend, share in seed, share of dead straw, metres between rows
#          hgt   full  mm   tuss  bend  seed  dry   rows
SWARD = {
    SOIL:   (.15, .06, 3.0, .75, .50, .10, .50, 0),
    GRASS:  (.34, .95, 5.4, .35, .50, .06, .18, 0),
    FOREST: (.17, .30, 4.4, .55, .75, .00, .25, 0),
    SAND:   (.30, .012, 3.4, .90, .45, .10, .40, 0),
    ROCK:   (.11, .05, 3.0, .85, .50, .06, .40, 0),
    GRAVEL: (.17, .012, 3.2, .85, .45, .10, .40, 0),
    FIELD:  (.45, 1.0, 7.0, .10, .35, .25, .20, .18),
    SCRUB:  (.27, .34, 3.2, .80, .42, .14, .50, 0),
    PITCH:  (.050, 1.0, 10.0, .00, .75, .00, .03, 0),
    MOWN:   (.065, 1.0, 11.0, .05, .80, .00, .06, 0),
}

def bush(form, leaf, h, per, wide=1.0, bloom=None, wet=None, slope=46, fed=None, salt=None, **name):
    """per: how many stand on a square metre of each class. wet: metres from fresh water it keeps between.
    fed: how settled and watered the ground must be (`feed`) for the first of them, and for all of them."""
    return dict(form=form, leaf=leaf, h=h, per={str(k): round(v, 5) for k, v in per.items()}, wide=wide, bloom=bloom, wet=wet, slope=slope, fed=fed, salt=salt, **name)


SETTLED = (.45, 1.0)  # on a bar the river has left, a stem here and there first, then thickets
# where the catalogue knows of nothing that takes hold there, young willow does
SPROUT = bush("wand", (.078, .104, .040), (.12, 1.0), {GRAVEL: .55, GRASS: .035, SOIL: .02}, fed=SETTLED)
# snow a foot deep leaves the tops of things showing
TWIGS = bush("twigs", (.070, .054, .044), (.20, .75), {SNOW: .16}, slope=34)
STEMS = bush("stems", (.200, .155, .095), (.16, .48), {SNOW: .26}, slope=34)


def _noise(shape, sizes, seed: int) -> np.ndarray:
    """Smooth noise about 0 with a spread of 1; sizes in cells, each half as strong as the one before."""
    rng, out = np.random.default_rng(seed), np.zeros(shape, np.float32)
    for i, s in enumerate(sizes):
        few = tuple(int(np.ceil(n / s)) + 3 for n in shape)
        big = ndimage.zoom(rng.standard_normal(few).astype(np.float32), s, order=3)[: shape[0], : shape[1]]
        out += big / max(big.std(), 1e-6) * .5 ** i
    return out / max(out.std(), 1e-6)


def _step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _tall(w) -> np.ndarray | None:
    """How high above the ground whatever covers it reaches, for the cells of the near ring."""
    s, leaf = (w.data.get("scans") or [None])[0], (w.data.get("canopy") or [None])[0]
    if s is None and leaf is None:
        return None
    n = w.grids[0].n
    tall = (np.zeros((n, n)) if leaf is None else leaf.top) if s is None else s.surface - s.ground
    if s is not None and not s.measured.all():
        tall = np.where(s.measured, tall, 9 if leaf is None else leaf.top)
    return tall


def closed(w) -> np.ndarray | None:
    """How far the crowns close over each cell of the near ring, 0 to 1: single pines on a slope shade no floor of needles between them."""
    tall, cell = _tall(w), w.grids[0].cell
    return None if tall is None else np.clip((ndimage.gaussian_filter((tall > 2.2).astype(np.float32), 7 / cell) - .2) / .4, 0, 1)


def openings(w, k: np.ndarray) -> np.ndarray:
    """Land cover comes in ten-metre squares: what it calls forest is meadow wherever no tree was measured, and bare earth where that is steep and dry."""
    tall, cell = _tall(w), w.grids[0].cell
    if tall is None:
        return k
    wood = ndimage.binary_dilation(tall > 2.2, iterations=max(1, round(1.5 / cell))) | ndimage.binary_dilation(tall > 2.2, iterations=max(1, round(5 / cell))) & (closed(w) > .3)
    sy, sx = np.gradient(ndimage.gaussian_filter(w.ground[0], 1.5 / cell), cell)
    k, bare = k.copy(), (k == FOREST) & ~wood.repeat(2, 0).repeat(2, 1)
    k[bare] = GRASS
    if climate(w.frame.lat, w.frame.lon, w.origin_elevation, {}) in ("steppe", "desert"):
        k[bare & (np.hypot(sx, sy) > .6).repeat(2, 0).repeat(2, 1)] = SOIL
    return k


def floor(w, k: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Under trees the satellite saw the crowns. The floor there is what falls from them, brown, with moss where it is damp and lies in hollows."""
    m = k == FOREST
    if m.mean() < .001:
        return c
    g, lat = w.grids[0], abs(w.frame.lat)
    if (shut := closed(w)) is not None:
        m = m * (.10 + .90 * _step(.35, 1, shut).repeat(2, 0).repeat(2, 1))  # (between open trees the ground itself was seen)
    m = ndimage.gaussian_filter(m.astype(np.float32), 1.5)[..., None]
    lay = 1 / g.cell
    hollow = ndimage.gaussian_filter(w.ground[0], 9 * lay) - w.ground[0]
    n = _noise(w.ground[0].shape, [int(14 * lay), int(5 * lay), 2], 51) + np.clip(hollow * 1.5, -1, 1)
    n = ndimage.zoom(n.astype(np.float32), 2, order=1, grid_mode=True, mode="nearest")
    fine = _noise(k.shape, [5, 2, 1], 52)
    dry = 29 < lat < 45 and w.origin_elevation < 1300 or w.origin_elevation > 1500 and lat < 48
    wet = underfoot.drenched(flora.at(w.frame.lat, w.frame.lon).region.name)  # a rainforest: moss everywhere but where the needles lie thickest
    moss = (_step(.55 if dry else -1.1 if wet else .1, 1.5 if dry else .3 if wet else 1.1, n + .35 * fine) * (.45 if dry else .92 if wet else .8))[..., None]
    fallen = np.array([.122, .090, .057]) * np.clip(1 + .22 * fine, .5, 1.6)[..., None]
    s = fallen * (1 - moss) + np.array([.062, .078, .026]) * np.clip(1 + .15 * fine, .6, 1.4)[..., None] * moss
    return (c * (1 - .85 * m) + s * .85 * m).astype(np.float32)


def shores(w, k: np.ndarray, c: np.ndarray) -> np.ndarray:
    """How well a river feeds what grows on each metre, 0 to 1, kept as `feed`; and the colours that go with it.

    On a bar it runs from the stones at the water to the turf behind them, sooner where the bar stands high: seedlings start
    half way and close over at the top. The bar itself is striped by the levels the river has stood at.
    """
    g = w.grids[0]
    w.data["feed"] = None
    both = water._open_water(w, 0)
    if both is None or not (np.hypot(*w.data["water_flow"][0]) > 0).any():
        return c
    quick = water._spread(np.hypot(*w.data["water_flow"][0]) > 0, both) & ~both
    over = np.clip(ndimage.gaussian_filter(w.ground[0] - water._spread(w.data["water_level"][0], both), 1.5 / g.cell), 0, None)
    d = ndimage.distance_transform_edt(~both) * g.cell
    kk = k[::2, ::2]
    stones = kk == GRAVEL
    r = max(1, round(2.5 / g.cell))
    disk = np.hypot(*np.mgrid[-r:r + 1, -r:r + 1]) <= r
    stones &= ndimage.binary_opening(stones | both, disk) & quick & (d < 160) & (over < 3)  # not a path
    if (crust := geysers.bare(w, kk.shape[0])) is not None:
        stones &= ~crust
    turf = ~(both | (kk == GRAVEL))
    shape, m = kk.shape, 1 / g.cell
    in_ = d + 8 * over
    t = in_ / (in_ + ndimage.distance_transform_edt(~turf) * g.cell + .5) if turf.any() else np.zeros(shape)
    wild = _noise(shape, [int(24 * m), int(9 * m), int(3 * m)], 31)
    t = np.clip(t + .13 * wild, 0, 1) * _step(.3, 3, d)
    f = np.clip(1.5 - over / 2.2, 0, 1) * np.clip(1.4 - d / 130, 0, 1)
    f = ndimage.gaussian_filter(np.where(quick, f, 0), 1.5) * np.isin(kk, (GRASS, SCRUB, FOREST, SOIL))
    if w.origin_elevation > 3200:
        t, f = t * 0, f * 0
    feed = np.where(stones, t, np.where(kk == GRAVEL, 0, f)).astype(np.float32)
    w.data["feed"] = feed

    up = lambda a: ndimage.zoom(a.astype(np.float32), 2, order=1, grid_mode=True, mode="nearest")
    # where high water has stood: lines of grit, dark weed and pale silt, each at its own height, broken up along the shore
    rng = np.random.default_rng(8)
    level = up(over / .16 + .8 * _noise(shape, [int(40 * m), int(11 * m)], 32) + d / 7)
    lines = np.interp(level, np.arange(400), np.clip(rng.standard_normal(400), -1.6, 1.6)) * np.clip(.55 + .6 * up(_noise(shape, [int(18 * m), int(6 * m)], 33)), 0, 1.3)
    bar = np.clip(up(ndimage.gaussian_filter(stones.astype(np.float32), .7)) * 1.6 - .3, 0, 1) * (k != BED)
    F = up(feed)
    grit = 1 + .06 * _noise(k.shape, [3, 1], 34)
    tone = np.clip(1 + .17 * lines, .6, 1.45) * np.clip(grit, .7, 1.4)
    silt = _step(.7, 1.3, lines)[..., None] * .55
    s = c * tone[..., None]
    s = s * (1 - silt) + np.array([.225, .204, .170]) * silt
    s = s * np.array([.97, 1., 1.06]) * (1 - .42 * np.exp(-up(over) / .06 - up(d) / 1.8))[..., None]
    # stones first, then scattered seedlings with the grit between them, and turf only at the very back
    green = (_step(.58, 1.02, F + .16 * up(_noise(shape, [int(5 * m), 2], 35))) * .7)[..., None]
    s = s * (1 - green) + np.array([.100, .112, .052]) * np.clip(grit, .8, 1.25)[..., None] * green
    # before it closes, each of this year's tufts stands by itself among the stones, more of them with every step up the bar
    likely = _step(.38, 1.0, F + .12 * up(_noise(shape, [int(7 * m), int(2 * m)], 36))) ** 1.6 * .5
    tuft = np.clip(1.5 * ndimage.gaussian_filter((np.random.default_rng(37).random(k.shape) < likely).astype(np.float32), .5), 0, .85)[..., None]
    s = s * (1 - tuft) + np.array([.086, .118, .036]) * np.clip(grit, .7, 1.4)[..., None] * tuft
    c = c * (1 - bar[..., None]) + s * bar[..., None]
    # and they run on over the bare strip that is left between the stones and the turf
    hem = np.clip(up(ndimage.uniform_filter(ndimage.binary_dilation(stones, disk, iterations=2).astype(np.float32), 2 * r + 1)) - bar, 0, 1) * np.isin(k, (SOIL, GRASS, SCRUB, GRAVEL))
    hem = (hem * np.clip(1.5 * ndimage.gaussian_filter((np.random.default_rng(38).random(k.shape) < .42).astype(np.float32), .6), 0, .85))[..., None]
    c = c * (1 - hem) + np.array([.086, .118, .036]) * np.clip(grit, .7, 1.4)[..., None] * hem
    # and the grass behind it, wherever the river waters it, is brighter than ten-metre pixels can say
    lum = c @ np.array([.3, .6, .1])
    # (as far as it was seen green, and with the blue it was seen to have: late in a dry summer such grass is more olive than lawn)
    m2 = (F * .5 * np.isin(k, (GRASS, SCRUB, FOREST)) * _step(.95, 1.2, c[..., 1] / np.maximum(c[..., 0], 1e-3)))[..., None]
    c = c * (1 - m2) + np.array([.084, .100, .045]) * np.clip(lum / max(np.median(lum[m2[..., 0] > .1]) if (m2 > .1).any() else 1, 1e-3), .75, 1.35)[..., None] * m2
    return np.clip(c, .01, .92).astype(np.float32)


climate = flora.climate


def water_runs(w) -> bool:
    f = w.data.get("feed")
    return f is not None and bool((f > .3).any())


def blown(w) -> np.ndarray | None:
    """How hard the wind off the sea cuts what grows here, 0 to 1, a value for each four metres: most along the brink of a cliff, where a shrub that stands
    to the chest farther in is a mat over the ankles, less in a hollow, nothing on a beach's own level or three hundred metres back."""
    g, sea = w.grids[0], (w.data.get("water_sea") or [None])[0]
    if sea is None or not sea.any():
        return None
    s = max(1, round(4 / g.cell))
    n = g.n // s * s
    fold = lambda a: a[:n, :n].reshape(n // s, s, n // s, s).mean((1, 3))
    up, wet = fold(w.ground[0].astype(np.float32)), fold(sea.astype(np.float32)) > .5
    if not wet.any():
        return None
    level, cell = float(np.median(up[wet])), g.cell * s
    d = ndimage.distance_transform_edt(~wet) * cell
    high = np.clip((up - level - 3) / 9, 0, 1)
    round_ = ndimage.gaussian_filter(up, 36 / cell, mode="nearest")
    open_ = np.clip(.85 + (up - round_) / 9, .15, 1)  # a knoll or a brink, against a hollow
    out = np.where(wet, 0, np.exp(-(d / 130) ** 1.3) * high * open_).astype(np.float32)
    return out if (out > .1).any() else None


def salted(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """Which of these points on wild ground lie in the reach of the waves, where salt keeps every woody thing off the rock: less than some three metres
    and a half over an open sea and ten metres from it, two in a sheltered bay. Mangroves excepted; and what stands in a town's paving or lawn, somebody looks after."""
    g, sea = w.grids[0], (w.data.get("water_sea") or [None])[0]
    out = np.zeros(len(x), bool)
    m = g.contains(x, z)
    if sea is None or not sea.any() or not m.any():
        return out
    d = ndimage.distance_transform_edt(~sea) * g.cell
    open_ = np.clip(ndimage.uniform_filter(sea.astype(np.float32), max(3, int(160 / g.cell))) / .45, 0, 1)
    k = w.data["classes"][0]
    wild = np.isin(k[::k.shape[0] // g.n, ::k.shape[0] // g.n], (ROCK, SCRUB, SAND, GRASS, SOIL, GRAVEL)) & (w.data["plants"]["low"] != 254 if "plants" in w.data and "low" in w.data["plants"] else True)
    if (cover := (w.data.get("covers") or [None])[0]) is not None:
        at = np.arange(g.n) * cover.shape[0] // g.n
        wild &= cover[np.ix_(at, at)] != 95
    reach = wild & (d < 10) & (w.ground[0] + w.origin_elevation < 2 + 1.6 * open_)
    r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(x[m], z[m]))
    out[m] = reach[r, c]
    return out


def _calm(c: tuple) -> tuple:
    """A leaf held in the hand is brighter than a bush of them, where each shades the next: strong greens are taken down, and lose some of their purity."""
    r, g, b = c
    pure = float(np.clip(((g - b) / max(g, 1e-3) - .40) / .25, 0, 1)) * (g >= r)
    lum = .3 * r + .6 * g + .1 * b
    k = 1 + pure * (min(1.0, (.070 / max(lum, 1e-3)) ** .72) - 1)
    return round(r * k, 4), round(g * k, 4), round(max(b, pure * .28 * g) * k, 4)


def _quayed(w, pools: list) -> float:
    """How much of the shore near by is a quay's wall, 0 to 1: along Venice's canals nothing roots."""
    near = shapely.box(*(np.array([-1, -1, 1, 1]) * w.grids[0].half + np.array([w.grids[0].cx, w.grids[0].cz] * 2)))
    walls = [shapely.LineString(q[:, :2]) for q in embank.standing(w)]
    if not walls:
        return 0.0
    shore = sum(q["poly"].boundary.intersection(near).difference(near.boundary.buffer(2)).length for q in pools)
    return min(sum(q.intersection(near).length for q in walls) / max(shore, 1), 1.0)


def _reeds(season: int, cold: float) -> tuple[float, float, float]:
    """The colour of reeds and sedge in a month as the north counts it: where winters bite, last year's stand as dry straw until May."""
    dry = cold * float(np.interp(season, [1, 3, 5, 6, 9, 10, 11, 12], [1, 1, .55, 0, .1, .5, .85, 1]))
    return tuple(round(a + (b - a) * dry, 3) for a, b in zip((.060, .088, .026), (.300, .225, .115)))


def _bushes(got: list, z: dict, season: int, cold: float, turned: float | None = None, day: float = .5) -> list[dict]:
    """The chosen brush as the viewer reads it, dressed for the month and how much of it is over."""
    out = []
    many = flora.densities(got, z)
    for q in got:
        leaf, bloom = flora.dressed(q, season, cold, turned, day)
        bare = leaf == flora.TWIG and q.form in ("shrub", "broadshrub")
        own = None if bare else library.twigs(q.latin, q.form)
        form = "twigs" if bare else library.brush()[own]["body"] if own else q.form
        out.append(bush(form, _calm(leaf), q.h, many[q], q.wide, bloom, q.known.get("wet"), q.known.get("slope", 54), SETTLED if q.known.get("fed") else None, q.known.get("salt"),
                        name=q.name, latin=q.latin, **(dict(brush=own) if own else {})))
    return out


def _flowers(got: list, lift: float, season: float) -> list[dict]:
    """The chosen flowers. One stands up out of the grass it grows in, as high as `lift`; `season` is the month, with its days behind the point."""
    out = []
    for q in got:
        low, per = q.form == "mossy", q.per
        if low and lift > .12:  # a cushion does not rise with the grass: a lush meadow has overgrown it
            per = {k: v * .08 if k == GRASS else v for k, v in per.items()}
        h = q.h if low or q.h[1] > lift * 1.2 else (round(lift * .85, 2), round(lift * 1.35, 2))
        a, b = q.known["m"]
        out.append(dict(form=q.form, colour=q.colour, h=h, per={str(k): v for k, v in per.items()}, months=q.known["m"], late=round(min(1, (season - a) % 12 / ((b - a) % 12 + 1)), 2), eye=q.known.get("eye", (.30, .17, .02)), size=q.known.get("size", .03),
                        leaf=q.leaf, name=q.name, latin=q.latin))
    return out


def _over(flowers: list[dict], brush: list, season: int) -> list[dict]:
    """Once the brush that flowers last is out, what flowers in early summer is over: it stands in seed, on its dry stalks."""
    autumn = [q.known["bloom"][1][0] for q in brush if "bloom" in q.known and flora.within(season, q.known["bloom"][1]) and 7 <= q.known["bloom"][1][0] <= season]
    return [f | dict(late=1., leaf=[.215, .170, .090]) if autumn and 4 <= f["months"][0] < f["months"][1] <= max(autumn) else f for f in flowers]


def withering(lat: float, lon: float, height: float) -> dict[str, list[float]]:
    """How brown grass stands in each month of the year there, 0 to 1: `wild` grass, that frost and drought both cure, and a `lawn`, that somebody
    waters. It browns within the month and comes back over two."""
    m = months(lat, lon, height)
    warm, wet = m["warm"], m["wet"]
    cold = .85 * _step(0, 8, 5 - warm)
    dry = .95 * np.clip((.95 - wet / (.05 + .0105 * np.clip(warm, 2, None))) / .65, 0, 1)

    def run(x: np.ndarray) -> list[float]:
        out, p = [0.] * 12, float(x[-1])
        for i in range(24):
            q = float(x[i % 12])
            p = q if q > p else .4 * p + .6 * q
            out[i % 12] = round(p, 3)
        return out
    return dict(wild=run(np.maximum(cold, dry)), lawn=run(np.maximum(cold, .3 * dry)))


def year(w, p: dict) -> dict:
    """The same place in each of its twelve months, January first, for a viewer that is asked for another day: how brown the grass is (`wild`, `lawn`),
    how much of what the trees dropped still lies (`fallen`), the share of trees that drop their leaves (`leafy`), the sward, and which bushes and flowers stand how. Only what differs from `p` is told."""
    lat, now = w.frame.lat, w.when.month - 1
    brown = withering(lat, w.frame.lon, w.origin_elevation)
    T = w.data.get("trees")
    leafy = 0. if T is None or not len(T) else round(float(np.isin(T[:, 5].astype(int), [trees.NAMES.index(q) for q in LEAFY if q in trees.NAMES]).mean()), 2)
    out = dict(brown, now=now, leafy=leafy, fallen=[lying(lat, (m + (6 if lat < 0 else 0)) % 12 + 1) for m in range(12)], months=[])
    for m in range(12):
        q = p if m == now else describe(w, m + 1, float(np.clip(p["straw"] + .7 * (brown["wild"][m] - brown["wild"][now]), 0, 1)))
        new = dict(sward=q["sward"] if q["sward"] != p["sward"] else None, flowers=q["flowers"] if q["flowers"] != p["flowers"] else None, straw=q["straw"], edge=q["edge"] and q["edge"]["leaf"])
        dressed = {b.get("latin"): [b["form"], b["leaf"], b["bloom"], b.get("brush")] for b in q["bushes"]}
        new["bushes"] = [dressed.get(b.get("latin")) for b in p["bushes"]]  # (one that is not told stays as it is)
        out["months"].append({k: v for k, v in new.items() if v is not None})
    return out


def describe(w, month: int | None = None, straw: float | None = None) -> dict:
    """The small object the viewer reads: swards by material, and the bushes, flowers and water's edge of this place; and
    under `flora` the names of all of it, for whoever asks what they are looking at. `month`: as it stands in another than the photo's, with that much `straw`."""
    lat, lon, elev = w.frame.lat, w.frame.lon, w.origin_elevation
    k, cov = w.data["classes"][0], w.data["covers"][1] if len(w.data.get("covers") or []) > 1 else None
    share = lambda v: 0.0 if cov is None else float((cov == v).mean())
    shares = dict(bare=share(60), scrub=share(20) + share(100), grass=share(30), town=share(50), sea=share(80) if w.data.get("ocean") else 0.0)
    kind = climate(lat, lon, elev, shares)
    day = w.when.day if month in (None, w.when.month) else 15
    season = ((month or w.when.month) - 1 + (6 if lat < 0 and abs(lat) > 12 else 0)) % 12 + 1  # as the north would call it
    here, near = flora.at(lat, lon), w.data["covers"][0] if w.data.get("covers") else None
    if near is not None:
        here = flora.dry_side(here, float((near == 60).sum() / max((~np.isin(near, (0, 50, 80))).sum(), 1)))
    z = flora.zones(here, elev)
    if kind == "alpine" and share(10) > .06 and abs(lat) > 55:  # where a wood stands the treeline is higher than the rule has it
        kind = "boreal"

    # how green the open ground looked from above in this month: straw where red beats green
    c = w.data["colours"][0]
    open_ = np.isin(k, (GRASS, SCRUB, FIELD))
    if straw is None:
        clear = open_ & (built(k, 2 * w.grids[0].half) < .06)  # (a square of grass among streets is seen mixed with them, and all of Havana's were straw)
        q = clear if clear.sum() > 4000 else open_
        r, g = np.median(c[q][:, :2], 0) if q.sum() > 400 else (.07, .11)
        straw = float(np.clip(.5 + 3.2 * (r - g) / (r + g), 0, 1))
        if q is open_ and share(50) > .3:  # then the months' heat and rain know better
            straw = min(straw, withering(lat, lon, elev)["wild"][w.when.month - 1] * .8 + .1)

    T = {q: list(v) for q, v in SWARD.items()}
    turf = flora.grass(z, season, here)
    T[GRASS], T[SCRUB] = turf["grass"] + [0], turf["scrub"] + [0]
    if kind == "desert":
        T[SOIL] = [.18, .035, 2.8, .92, .40, .15, .65, 0]
    elif kind == "tropic":
        T[FOREST] = [.22, .14, 8.0, .60, .80, .00, .15, 0]
    if kind in ("temperate", "boreal", "heath", "coast", "mediterranean"):
        # rough ground is only half bare where it is half brown: seen green from above, its grasses close over
        lush = float(np.clip((.52 - straw) / .30, 0, 1))
        for q, most in ((SCRUB, .92), (GRASS, .97)):
            T[q][1] += (most - T[q][1]) * lush * (T[q][1] < most)
            T[q][3] *= 1 - .4 * lush
    if kind in ("temperate", "heath", "coast") and any(f.props.get("class") == "heath" for f in w.data.get("near", {}).get("land", [])):
        # open heath stays open because something eats it: ponies, cattle, sheep or rabbits keep its lawns as short as a carpet
        T[GRASS][:4], T[SCRUB][0] = [.075, max(T[GRASS][1], .95), 2.6, .22], min(T[SCRUB][0], .16)
    if shares["town"] > .25:  # between houses grass is cut unless the map says meadow
        T[GRASS] = [.11, 1.0, 8.0, .12, .70, .02, .10, 0]
    for q in (GRASS, SCRUB, SOIL, FOREST, ROCK, GRAVEL):
        T[q][6] = float(np.clip(T[q][6] * (.35 + (2.1 if q == GRAVEL else 1.5) * straw), 0, .95))  # (stones hold no water: what stands in them dries first)
    if kind in ("steppe", "desert") and straw > .6:  # under pinyon and juniper the ground is bare and what grass there is as dry as in the open; it stood there green, a lawn beside the road
        T[FOREST][1] *= .5
        T[FOREST][6] = max(T[FOREST][6], .9 * T[GRASS][6])
    # crops: green and short in spring, tall and ripe in high summer, stubble after
    if abs(lat) > 20:
        T[FIELD][0] = float(np.interp(season, [1, 3, 5, 7, 8, 9, 12], [.06, .10, .40, .75, .55, .14, .06]))
        T[FIELD][5] = .5 if season in (6, 7, 8) else 0.
    if season in (12, 1, 2, 3) and abs(lat) > 38:
        for q in (GRASS, SCRUB, FOREST):
            T[q][0] *= .6
            T[q][5] *= .4
    # felted leaves and old growth: how much of a dry country's green is grey
    T = {q: v + [turf["grey"] if q in (GRASS, SCRUB, SOIL, ROCK, GRAVEL) or q == FOREST and kind in ("steppe", "desert") and straw > .6 else 0] for q, v in T.items()}
    if turf["fresh"]:  # and in the wet tropics new leaves come all year
        for q in (GRASS, SCRUB):
            T[q].append(turf["fresh"])
    table = [[round(float(v), 4) for v in T.get(q, (0, 0, 4, 0, 0, 0, 0, 0, 0))] for q in range(17)]

    pools = [q for q in w.data.get("water", [])]
    still = [q for q in pools if q.get("level") is not None and q.get("kind") not in ("ocean", "sea")]
    ground_ = np.bincount(k.ravel(), minlength=17) / k.size
    land = max(1 - float(ground_[BED]), .05)
    there = {q: float(v) / land for q, v in enumerate(ground_) if v and q != BED}
    snow = there.get(SNOW, 0) > .02 and share(70) < .2 and kind != "desert"
    if snow and there[SNOW] > .5:  # what stands under it is what the land cover saw in summer
        there |= {GRASS: share(30), SCRUB: shares["scrub"], FOREST: share(10), SOIL: share(60)}
    g_ = w.grids[0]
    by = box(g_.cx - g_.half, g_.cz - g_.half, g_.cx + g_.half, g_.cz + g_.half)
    fresh = sum(q["poly"].intersection(by).area for q in still if q["poly"].intersects(by)) > 1500  # more than a garden's pool
    m, sea = w.grids[1], (w.data.get("water_sea") or [None, None])[1]
    salt = sea is not None and bool((sea & (np.hypot(*m.centres()) < 900)).any())  # spray carries about so far
    wet = dict(fresh=fresh, runs=water_runs(w), sea=salt, tide=share(95) > .02)
    records = (w.data.get("records") or {}).get("plants")
    got, blooms = flora.choose(here, elev, season, there, wet, records)
    dry = float(np.clip((straw - .55) / .35, 0, 1))  # where the grass has withered few flowers are left in it
    if snow and there[SNOW] > .5:
        blooms = []  # nothing flowers under it
    # climbing 125 m is like going a degree toward the pole
    cold = float(np.clip((abs(lat) + max(elev, 0) / 125 - 45) / 25, 0, 1))
    if kind in ("temperate", "boreal", "alpine", "steppe") and abs(lat) > 37:  # where the winters bite the leaf turns in October, as far south as Washington
        cold = max(cold, .26)
    bushes = _bushes(got, z, season, cold, next((m["turned"][0] for m in w.data.get("gone", {}).values() if m.get("turned")), None), (day - 1) / 31)
    if kind not in ("tropic", "desert", "steppe"):  # a closed green sward lets few bushes in, and no heath at all: that grows where grass is thin and poor
        close = float(np.clip((.52 - straw) / .30, 0, 1))
        bushes = [b | dict(per=b["per"] | {str(GRASS): round(b["per"][str(GRASS)] * (1 - (1 if kind != "alpine" and b["form"] in ("dwarf", "heather", "krummholz") else .95) * close), 5)}) if str(GRASS) in b["per"] else b for b in bushes]
    flowers = _flowers(blooms, T[GRASS][0], season + (day - 1) / 31)
    flowers = _over(flowers, got, season)
    if kind != "desert":
        flowers = [q | dict(per={a: v * (1 - .85 * dry) for a, v in q["per"].items()}) for q in flowers]
    if kind in ("temperate", "boreal", "heath") and straw < .45:  # nor do tall herbs stand about in a meadow that is grazed or cut: they keep to its edges, the scrub and the woods
        flowers = [q | dict(per=q["per"] | {str(GRASS): round(q["per"][str(GRASS)] * .08, 5)}) if q["h"][1] > .9 and str(GRASS) in q["per"] and not q.get("wet") else q for q in flowers]
    if wet["runs"] and not any(b["fed"] for b in bushes) and kind not in ("desert", "tropic"):
        # (not out on a green meadow, which is mown or grazed)
        bushes.append(SPROUT if kind in ("tropic", "desert", "steppe") or straw > .4 else SPROUT | dict(per={str(GRAVEL): .55, str(SOIL): .02}))
    if snow:
        tall = next((b for b in bushes if b["form"] == "twigs" and b["h"][1] > .8), {})
        bushes += [TWIGS | {q: tall[q] for q in ("name", "latin") if tall}, STEMS]
    if share(50) > .25:  # under the trees of a park or a campus it is mown and raked, and what comes up by itself is a fern here and there
        bushes = [b | dict(per=b["per"] | {str(FOREST): round(b["per"][str(FOREST)] * .2, 5)}) if b["form"] in ("fern", "bracken") and str(FOREST) in b["per"] else b for b in bushes]
    edge = None
    if pools and kind != "desert" and abs(lat) < 68:
        area = sum(q["poly"].area for q in still) / max(sum(q["poly"].area for q in pools), 1)
        # a river held level through a town stands against walls, and nothing roots at their feet; nor do cattails stand in a tide
        walled = w.data.get("held") or (w.data.get("tidal") and not fresh) or _quayed(w, pools) > .6
        edge = dict(reed=round(1.1 * area, 2) if elev < 2300 and not walled else 0.0, sedge=.0 if walled else .55, h=(1.1, 2.1), top=flora.reed_top(here.region.realm), leaf=_reeds(season, float(np.clip((abs(lat) + max(elev, 0) / 125 - 36) / 8, 0, 1))))
    called = lambda T: [dict(name=q.name, latin=q.latin) for q in T]
    names = dict(ecoregion=here.region.name, biome=ecoregions.BIOMES[here.region.biome], realm=here.region.realm, how="inferred", source=ecoregions.CREDIT[0],
                 trees=flora.timber(here, elev, wet["runs"] or fresh, 8), grasses=turf["names"], shrubs=called(got), flowers=called(blooms),
                 waterside=[q for q in (here.named(**r) for r in flora.reeds(here.region.realm)) if q] if edge and fresh else [])
    names["checked"] = dict(source=natives.CREDIT[0], where=[natives.name(c) for c in here.lands],
                            brought=sorted({q["name"] for part in KINDS for q in names[part] if here.status(q["latin"]) == "introduced"}),
                            unconfirmed=sorted({q["name"] for part in KINDS for q in names[part] if q["latin"] in natives.species() and here.status(q["latin"]) == "absent"}))
    if records:
        names["records"] = len(records)
    return dict(kind=kind, season=season, straw=round(straw, 2), sward=table, bushes=bushes, flowers=flowers, edge=edge, flora=names)


def ground(w) -> tuple[np.ndarray, int]:
    """One byte for each metre of the near ring: 0 nothing known, 1 to 250 a bush that many centimetres tall that the laser met,
    251 (put in by `pack`) ground a photo shows to be free of bushes, or a bank the river is cutting, 253 a bed that is dug (garden.clear), 254 grass that is cut, 255 a building. Also how many bushes that makes."""
    g = w.grids[0]
    out = np.zeros((g.n, g.n), np.uint8)
    n = 0
    s = (w.data.get("scans") or [None])[0]
    if s is not None:
        gy, gx = np.gradient(ndimage.gaussian_filter(s.ground, 1.0), g.cell)
        # on a slope one cell's highest return stands above its middle without anything growing there
        h = s.surface - s.ground - np.hypot(gx, gy) * .6 * g.cell - .08
        # and along the lip of a bank the highest return is the ground above: a bush there has to stand over that
        brow = ndimage.maximum_filter(s.ground, 3)
        h = np.where(brow - s.ground > .9 * g.cell, s.surface - brow - .08, h)
        tall = ndimage.binary_dilation(s.surface - s.ground > 2.5, iterations=1)
        k = w.data["classes"][0]
        k = k[::k.shape[0] // h.shape[0], ::k.shape[0] // h.shape[0]]
        street = ndimage.binary_dilation(np.isin(k, (ASPHALT, PAVING, COBBLE)), iterations=1)  # there it met parked cars, bins and people
        low = np.where((h > .28) & (h < 2.5) & ~tall & (s.roof < .1) & ~street, h, 0)
        if (p := w.data.get("plants")) and p["kind"] in ("temperate", "boreal", "heath") and p["straw"] < .45:
            # and in a green meadow what it met by itself, low, is a stone, a tuft or a sheep: scrub comes into grass in thickets, and spreads from them
            much = ndimage.uniform_filter((low > 0).astype(np.float32), max(3, round(9 / g.cell)))
            low[(k == GRASS) & (much < np.interp(low, [.5, 1.6], [.30, .10]))] = 0
        out = np.clip(low * 110, 0, 250).astype(np.uint8)
        n = int(((low > 0) & (low >= ndimage.maximum_filter(low, 3))).sum())
    elif (leaf := (w.data.get("canopy") or [None])[0]) is not None:
        # no laser: a map of heights made from pictures taken from space, in whole metres, tells open plain from thicket and where the larger bushes are
        top, k = leaf.top, w.data["classes"][0]
        k = k[::k.shape[0] // top.shape[0], ::k.shape[0] // top.shape[0]]
        wood = ndimage.binary_dilation(top >= 4, iterations=2) | np.isin(k, (FOREST, ASPHALT, PAVING, COBBLE, BED))
        h = np.where((top >= 1) & (top < 3) & ~wood, top, 0) * (.75 + .35 * np.random.default_rng(29).random(top.shape))
        out = np.clip(h * 100, 0, 250).astype(np.uint8)
        if (tufts := w.data.get("tufted")) is not None and tufts.shape == out.shape:  # nor do they tell a bush from the crag it hangs on: where a slope is known to be grown over, some stand
            rng, cov = np.random.default_rng(31), (w.data.get("covers") or [None])[0]
            if cov is not None and cov.shape == out.shape:
                gy, gx = np.gradient(w.ground[0], g.cell)
                tufts = tufts | (np.hypot(gx, gy) > .5) & np.isin(cov, (10, 20))
            # they run together into thickets that leave gaps between them, as broad as a room or two, and few stand alone
            thick = ndimage.gaussian_filter(rng.standard_normal(out.shape), 3 / g.cell)
            likely = np.interp(thick / max(float(thick.std()), 1e-6), [-.35, .15], [.05, .34])
            out = np.where(tufts & (out == 0) & (k == SCRUB) & (rng.random(out.shape) < likely), (55 + 150 * rng.random(out.shape) ** 2).astype(np.uint8), out)
        if (p := w.data.get("plants")) and p["kind"] in ("temperate", "boreal", "heath") and p["straw"] < .45:
            # that map is off by a metre here and there, and a green meadow was strewn with dark balls: sheep and scythes leave no lone bush in one, only thickets
            out[(k == GRASS) & (ndimage.uniform_filter((out > 0).astype(np.float32), max(3, round(9 / g.cell))) < .25)] = 0
        n = int(((out > 0) & (out >= ndimage.maximum_filter(out, 3))).sum())
    if (hung := w.data.get("hung")) is not None and hung.shape == out.shape:  # and in a wall of rock no picture from above shows them
        out = np.where(hung & (out == 0), (45 + 130 * np.random.default_rng(37).random(out.shape) ** 2).astype(np.uint8), out)
        n += int(hung.sum())
    if high := above_the_shrubs(w, out):
        n = max(0, n - high)
    cut = [(f.geom, 1) for f in w.data.get("near", {}).get("land_use", []) + w.data.get("near", {}).get("land", [])
           if (f.props.get("class") or f.props.get("subtype")) in MOWN_USE and f.geom.geom_type in ("Polygon", "MultiPolygon")]
    cut += [(q["geom"], 1) for q in w.data.get("grounds") or [] if q["laid"] == "grass"]  # and a lawn that somebody told of
    if cut:
        out[(rasterize(cut, g) > 0) & (out < 60)] = 254
    from . import chandi
    if kept := [(q, 1) for q in chandi.garden(w)]:  # where a garden is kept round a temple nobody leaves a bush of the wood standing either
        out[(rasterize(kept, g) > 0) & (out != 253)] = 254
    foot = [(p.buffer(.7), 1) for p, _, near in w.data.get("footprints", []) if near]
    from . import greatwall, necropolis, standing, things
    foot += [(q.buffer(.7), 1) for q in necropolis.feet(w)] + [(q.buffer(.2), 1) for q in standing.feet(w)] + [(q, 1) for q in greatwall.strip(w, greatwall.FOOT)]
    foot += [(q.buffer(.7), 1) for q in things.solid(w, .2)]  # (the rim of a fountain looks to a laser like a hedge)
    if foot:
        built = rasterize(foot, g, all_touched=True) > 0
        # among the houses of a town no grass grows as it likes
        town = ndimage.uniform_filter(built.astype(np.float32), max(3, round(90 / g.cell))) > .14
        out[town & (ndimage.distance_transform_edt(~built) * g.cell < 22) & (out < 60)] = 254
        out[built] = 255
    if trodden := [(q["geom"], 1) for q in w.data.get("grounds") or [] if q["laid"] in ("sand", "dirt", "gravel", "rock")]:
        out[(rasterize(trodden, g) > 0) & ((out < 60) | (out == 254))] = 255  # somebody has seen it bare
    if dug := necropolis.dug(w):  # a cemetery that has been dug over for two hundred years, and walked over by millions
        out[(rasterize([(shapely.union_all([q.buffer(60) for q in dug]), 1)], g) > 0) & (out != 253)] = 255
    if (crust := geysers.bare(w, out.shape[0])) is not None:
        out[crust & ((out < 60) | (out == 254))] = 255  # what a hot spring has laid down feeds nothing
    if w.data.get("springs"):
        out[geysers.steamed(w, g)] = 255
    if over := [(falls.gap(f).buffer(.5), 1) for f in w.data.get("falls") or [] if f["high"] > 3]:  # nothing roots where a river goes over its brink
        out[rasterize(over, g) > 0] = 255
    if walks := w.data.get("walks"):  # laid brick by brick, finer than the ground's classes know
        out[rasterize([(q.buffer(.15), 1) for q in walks], g) > 0] = 255
    return out, n


def above_the_shrubs(w, low: np.ndarray, over: float = 200.0) -> int:
    """No bush worth measuring stands this far over the last trees (metres) in the mountains of wooded country: what a laser or a map of heights has there is a boulder,
    a post, a hiker or a mistake, and Seceda's grazed ridge had a hedge of alpenrose from it. Low heath grows there as it likes. In dry and treeless country
    (the tola of the puna) bushes stand at any height, and only turf is kept free. Says how many went."""
    where = getattr(w, "frame", None)
    if not hasattr(where, "lat"):
        return 0
    here = flora.at(where.lat, where.lon)
    if (line := flora.last_trees(here)) <= 0:
        return 0
    k = w.data["classes"][0]
    k = k[::k.shape[0] // low.shape[0], ::k.shape[0] // low.shape[0]]
    on = (low > 0) & (low <= 250) & (w.ground[0] > line + over) & ((k == GRASS) | (here.region.biome <= 6))
    n = int((on & (low >= ndimage.maximum_filter(low, 3))).sum())
    low[on] = 0
    return n


def _seen_lawn(w, n: int) -> np.ndarray | None:
    """Where somebody has stood and seen grass, on `n` by `n` cells of the nearest ring."""
    told = [(q["geom"], 1) for q in w.data.get("grounds") or [] if q["laid"] == "grass"]
    g = w.grids[0] if told else None
    return rasterize(told, Grid(g.half, n, g.cx, g.cz)) > 0 if told else None


def unlawn(w, low: np.ndarray) -> int:
    """A park on the map is a lawn from edge to edge, and in it lie plazas that nobody drew. From an aeroplane they show: pale, and as blue as they are
    red, which no grass is, green or withered. Square metres of them, which from here on are paved."""
    if not {"naip", "air"} & set(w.credits):
        return 0  # from space a pixel is ten metres, and a path makes all of it pale
    c, k = w.data["colours"][0], w.data["classes"][0]
    cell = 2 * w.grids[0].half / c.shape[0]
    f = lambda a, n: a[np.ix_(np.arange(n) * a.shape[0] // n, np.arange(n) * a.shape[1] // n)]
    even = np.dstack([ndimage.uniform_filter(c[..., i], max(3, round(2.5 / cell))) for i in range(3)])
    lawn = (f(low, c.shape[0]) == 254) & np.isin(f(k, c.shape[0]), (GRASS, SCRUB, MOWN))
    if (told := _seen_lawn(w, c.shape[0])) is not None:
        lawn &= ~told
    bare = lawn & (even @ np.array([.3, .6, .1], np.float32) > .12) & (even[..., 2] > .74 * even[..., 0]) & (even[..., 1] < 1.04 * even[..., 0])
    parts, n = ndimage.label(ndimage.binary_opening(bare, iterations=max(1, round(.8 / cell))))
    if not n:
        return 0
    size = np.bincount(parts.ravel()) * cell ** 2
    size[0] = 0
    bare = ndimage.binary_dilation((size > 30)[parts], iterations=max(1, round(.8 / cell))) & lawn
    k[f(bare, k.shape[0]) & np.isin(k, (GRASS, SCRUB, MOWN))] = PAVING
    low[f(bare, low.shape[0])] = 0
    return round(float(bare.sum()) * cell ** 2)


def tended(w, cut: np.ndarray) -> None:
    """The colour of grass. Air is blue, and grass seen through ten kilometres of it is bluer than it is: a green meadow sends back a third as much blue as
    green. And lawns: ten metres wide, the satellite's squares take in paths, shade and trees. Where grass that is cut looks green at all it is given
    the green of a lawn, as bright as it was seen."""
    for c, k in zip(w.data["colours"], w.data["classes"]):
        n = c.shape[0]
        at = np.arange(n) * k.shape[0] // n
        k = k[np.ix_(at, at)]
        green = np.clip((.95 - c[..., 0] / np.maximum(c[..., 1], 1e-3)) / .2, 0, 1) * np.isin(k, (GRASS, PITCH, FIELD, SCRUB))
        c[..., 2] += .75 * green * np.minimum(.36 * c[..., 1] - c[..., 2], 0)
    if not cut.any():
        return
    c, k = w.data["colours"][0], w.data["classes"][0]
    n = c.shape[0]
    f = lambda a: a[np.ix_(np.arange(n) * a.shape[0] // n, np.arange(n) * a.shape[1] // n)]
    lawn = (f(k) == GRASS) & f(cut) | (f(k) == PITCH)
    much = .75 * np.clip((1.02 - c[..., 0] / np.maximum(c[..., 1], 1e-3)) / .12, 0, 1) * ndimage.gaussian_filter(lawn.astype(np.float32), 1.5) * lawn
    if (told := _seen_lawn(w, n)) is not None:  # from above it was half a path or a quay: what somebody has seen there is as green as any lawn
        much = np.maximum(much, ndimage.gaussian_filter((told & lawn).astype(np.float32), 1.5) * lawn)
    lum = np.minimum(c @ np.array([.3, .6, .1], np.float32), .08)
    c += much[..., None] * (lum[..., None] * np.array([.66, 1.06, .33], np.float32) - c)


LEAFY = ("plane", "lime", "locust", "cherry", "ginkgo", "elm", "oak", "cottonwood", "aspen")


def lying(lat: float, season: float) -> float:
    """How much of what trees drop lies there in a month, as the north counts them."""
    return round(float(np.interp(season, [1, 3, 5, 9, 9.8, 10.5, 11, 12], [.30, .10, 0, .06, .50, .90, 1, .65])), 3) if abs(lat) > 28 else 0.


def fallen(w, season: float | None) -> np.ndarray | None:
    """Where leaves lie in autumn, on squares of two metres: their colour, from the trees that dropped them, and how much of the ground they hide."""
    T, g, n = w.data.get("trees"), w.grids[0], w.grids[0].n // 2
    much = 1. if season is None else lying(w.frame.lat, season)  # (None: all that ever lies)
    if T is None or not len(T) or much < .05 or w.data["plants"]["kind"] in ("desert", "tropic"):
        return None
    drop = np.isin(T[:, 5].astype(int), [trees.NAMES.index(q) for q in LEAFY if q in trees.NAMES]) & g.contains(T[:, 0], T[:, 2])
    T = T[drop]
    if not len(T):
        return None
    r, c = (np.clip((np.rint(v) / 2).astype(int), 0, n - 1) for v in g.rc(T[:, 0], T[:, 2]))
    # a finished tree out of the library says how its kind turns; the rest go brown and gold
    turns = [library.assets()[q].get("autumn") or [] for q in w.data.get("library", [])]
    which = T[:, 11].astype(int) if T.shape[1] > 11 else np.full(len(T), -1)
    rng, usual = np.random.default_rng(37), [(.33, .20, .035), (.27, .12, .030), (.40, .27, .040)]
    hue = np.array([(lambda q: q[rng.integers(len(q))])(turns[i] if 0 <= i < len(turns) and turns[i] else usual) for i in which]) * .72
    lay, col = np.zeros((n, n), np.float32), np.zeros((n, n, 3), np.float32)
    area = np.pi * T[:, 4] ** 2 / (2 * g.cell) ** 2
    np.add.at(lay, (r, c), area)
    np.add.at(col, (r, c), hue * area[:, None])
    wide = float(np.median(T[:, 4])) / (2 * g.cell)
    # most lie under the crown they fell from, and some the wind has strewn a good way over the open ground
    far = 45 / (2 * g.cell)
    lay, col = (ndimage.gaussian_filter(v, (wide, wide, 0)[:v.ndim]) + .30 * ndimage.gaussian_filter(v, (far / 3, far / 3, 0)[:v.ndim]) + .22 * ndimage.gaussian_filter(v, (far, far, 0)[:v.ndim]) + .05 * v.mean((0, 1)) for v in (lay, col))
    col /= np.maximum(lay, 1e-6)[..., None]
    k = w.data["classes"][0]
    k = k[::k.shape[0] // n, ::k.shape[0] // n]
    lay = np.clip(lay * 1.6, 0, 1) * much * ~np.isin(k, (BED, SNOW, ROOFTOP, DECK)) * np.where(k == ASPHALT, .3, 1)
    low = w.data["plants"]["low"][::2, ::2]
    lay = np.where(low == 254, .6 * lay**1.5, lay)  # (whoever mows a lawn rakes it, or the mower cuts them up: they lie thick only round the trees)
    swept = np.where(np.isin(k, (PAVING, COBBLE)), np.minimum(.075 * lay, .03), 0)  # paving is swept, and by noon there are a few on it again: one to five to a square metre under trees that turn
    return np.dstack([col, np.where(low == 255, swept, lay)]).astype(np.float32) if lay.max() > .02 else None


POINTED = re.compile(r"^(Acer (?!negundo)|Platanus|Liquidambar|Liriodendron|Populus alba|Vitis)")  # leaves with points, like a hand
BAYED = re.compile(r"^Quercus (?!ilex|suber|agrifolia|wislizeni|virginiana|coccifera|chrysolepis|serrata|acutissima|phellos|glauca|myrsinifolia)|^(Crataegus|Artocarpus altilis)")  # and with bays, like an oak's


def lobed(w) -> list[float]:
    """How much of what the trees here drop has points, and how much has bays. The rest is plain ovals: under a neem or a beech nobody finds a maple's leaf (they lay at the Taj Mahal)."""
    T = w.data["trees"]
    T = T[np.isin(T[:, 5].astype(int), [trees.NAMES.index(q) for q in LEAFY if q in trees.NAMES])]
    latin = [str(library.assets()[q].get("latin")) for q in w.data.get("library", [])]
    which = T[:, 11].astype(int) if T.shape[1] > 11 else np.full(len(T), -1)
    plane, oak = trees.NAMES.index("plane"), trees.NAMES.index("oak")
    is_ = lambda p, kind: np.array([bool(p.match(latin[i])) if 0 <= i < len(latin) else int(t) == kind for i, t in zip(which, T[:, 5])], float)
    area = T[:, 4] ** 2
    return [round(float((is_(p, kind) * area).sum() / max(area.sum(), 1e-6)), 2) for p, kind in ((POINTED, plane), (BAYED, oak))]


def golden(w) -> None:
    """From above a savanna's red earth shows between its tussocks. Whoever stands there sees across them, and they hide it: tall withered grass has the hue of straw, as light as it was seen to be."""
    p = w.data["plants"]
    row = p["sward"][GRASS]
    much = .6 * float(np.clip((row[0] - .34) / .16, 0, 1) * np.clip((p["straw"] - .55) / .25, 0, 1) * np.clip(row[1] / .8, 0, 1))
    if not much:
        return
    weigh = np.array([.3, .6, .1], np.float32)
    straw = np.array([.36, .27, .14], np.float32)
    straw /= straw @ weigh
    for c, k in zip(w.data["colours"], w.data["classes"]):
        n, m = c.shape[0], k.shape[0]
        at = np.arange(n) * m // n
        dry = (k[np.ix_(at, at)] == GRASS) & (c[..., 0] > c[..., 1])
        c[..., :3] += (much * dry)[..., None] * ((c[..., :3] @ weigh)[..., None] * straw - c[..., :3])


def bared(w) -> None:
    """The picture from the air has dry country's bushes and their shadows in it, and here they are drawn: the ground between them gets back the light they
    took. Where two fifths of a square are bush, which with its shadow sends back three fifths of what the square does and a little less red than soil, the
    rest is a quarter brighter than the whole. Not farther out than the bushes are drawn."""
    c, k, g = w.data["colours"][0], w.data["classes"][0], w.grids[0]
    if w.data["plants"]["kind"] not in ("steppe", "desert"):
        return
    n = c.shape[0]
    at = np.arange(n) * k.shape[0] // n
    on = ndimage.gaussian_filter((k[np.ix_(at, at)] == SCRUB).astype(np.float32), 1.2 * n / (2 * g.half))
    near = np.arange(n) * g.n // n
    # Beside trees such a picture is half crown and shade, and the ground there came out as green as they are: a lawn along a road in the desert. What grows there is as dry
    # as what stands in the open near by, and gets that ground's colour, as dark as it was seen
    if (leaf := (w.data.get("canopy") or [None])[0]) is not None:
        weigh, meter = np.array([.3, .6, .1], np.float32), n / (2 * g.half)
        crown = ndimage.binary_dilation(leaf.top > 2.5, iterations=max(1, round(5 / g.cell)))
        by = ndimage.gaussian_filter(crown[np.ix_(near, near)].astype(np.float32), meter) * np.isin(k[np.ix_(at, at)], (GRASS, SOIL, FOREST, SCRUB)) * (w.data["plants"]["low"][np.ix_(near, near)] != 254)
        dry = (c[..., 0] > 1.06 * c[..., 1]).astype(np.float32) * np.isin(k[np.ix_(at, at)], (GRASS, SOIL, FOREST, SCRUB))
        share = ndimage.gaussian_filter(dry, 12 * meter, truncate=2.5)
        much = .9 * by * np.clip((1.06 - c[..., 0] / np.maximum(c[..., 1], 1e-3)) / .10, 0, 1) * np.clip((share - .10) / .20, 0, 1)
        own = np.dstack([ndimage.gaussian_filter(c[..., i] * dry, 12 * meter, truncate=2.5) / np.maximum(share, 1e-3) for i in range(3)])
        light = np.clip((c[..., :3] @ weigh) / np.maximum(own @ weigh, 1e-3), .45, 1.2) ** .6
        c[..., :3] += much[..., None] * (own * light[..., None] - c[..., :3])
    cover = .4
    fade = on * np.clip((300 - np.hypot(*g.centres())[np.ix_(near, near)]) / 160, 0, 1)
    red = c[..., 0] / np.maximum(c[..., 1], 1e-3)
    # Where the picture is fine enough to part a bush from the soil beside it, the bush is taken out whole: ours stand elsewhere, and would leave a green
    # stain on bare earth. What soil shows within a few paces is laid in its place; where hardly any does it is a green place, and stays one.
    soil, wide = np.clip((red - 1.0) / .12, 0, 1).astype(np.float32), 3 * n / (2 * g.half)
    share = ndimage.gaussian_filter(soil, wide)
    parted = fade * np.clip((share - .15) / .2, 0, 1)
    gone = (1 - soil) * parted
    for i in range(3):
        c[..., i] += gone * (ndimage.gaussian_filter(c[..., i] * soil, wide) / np.maximum(share, 1e-3) - c[..., i])
    red = c[..., 0] / np.maximum(c[..., 1], 1e-3)
    dry = np.clip((red - .92) / .15, 0, 1) * (1 - .7 * parted * np.clip((1 - share) / .25, 0, 1))  # green ground is turf, and no soil shows
    for i, bush in enumerate((.52, .60, .68)):
        c[..., i] *= 1 + fade * dry * ((1 - cover * bush) / (1 - cover) - 1)
    # Sand that is red even from the air, with gray brush and straw mixed into every square, is redder still between them (Munsell 2.5YR 4/6 to 5/8 round Uluru).
    rust = fade * dry * np.clip((red - 1.9) / .5, 0, 1)
    for i, part in enumerate((.13, -.10, -.18)):
        c[..., i] *= 1 + rust * part


def built(k: np.ndarray, wide: float) -> np.ndarray:
    """How much of the 240 metres round each square of a map of classes, so many metres wide, is street, paving or a pool."""
    return ndimage.uniform_filter(np.isin(k, (surface.ASPHALT, surface.PAVING, surface.BED, surface.PITCH)).astype(np.float32), max(3, int(240 * k.shape[0] / wide)))


def lawned(w) -> None:
    """Lawns are as green as the lawns round them. In a town's picture from the air a square of grass is mixed with the walls, shadows and asphalt at its side,
    or the picture is of a spring before the leaves: what is mown then came out gray, brown or purple, with a few green tufts standing on it like weeds. In a green
    country and season grass whose picture is not green gets the colour of what is, and keeps some of its own light and dark."""
    p = w.data["plants"]
    if p["kind"] in ("steppe", "desert", "alpine", "polar") or p["straw"] > .45 and withering(w.frame.lat, w.frame.lon, w.origin_elevation)["lawn"][w.when.month - 1] > .30 or "low" not in p or (p["low"] == 254).mean() < .004:
        return
    for r_, (c, k) in enumerate(list(zip(w.data["colours"], w.data["classes"]))[:2]):
        at = np.arange(c.shape[0]) * k.shape[0] // c.shape[0]
        k = k[np.ix_(at, at)]
        town = built(k, 2 * w.grids[r_].half)
        on = (k == GRASS) & (town > .06)
        if p["straw"] > .45:
            if r_ or not np.ndim(p["low"]):
                break
            by = np.arange(c.shape[0]) * p["low"].shape[0] // c.shape[0]
            on &= p["low"][np.ix_(by, by)] == 254  # (hills behind the town are as dry as they are; and where the country is brown only what is watered is green)
        if on.sum() < 50:
            continue
        r, g, b = c[on].T
        green = (r < .92 * g) & (b < .80 * g) & (g > .03)
        own = np.median(c[on][green], 0) if green.sum() > 400 else np.array([.075, .100, .045])
        own = own * min(1, .125 / (own @ (.3, .6, .1)))  # (in a town of pale stone even the greenest of a coarse picture is half street: no lawn is as light as that)
        own[2] = min(own[2], .5 * own[1])
        gone = np.clip(np.max([(r / np.maximum(g, 1e-3) - .86) / .10, (b / np.maximum(g, 1e-3) - .56) / .14, (r * .3 + g * .6 + b * .1 - .13) / .04], 0), 0, 1)[:, None] * np.clip((town[on] - .06) / .06, 0, 1)[:, None]
        light = np.clip((r * .3 + g * .6 + b * .1) / (own @ (.3, .6, .1)), .5, 1.6)[:, None] ** .4
        c[on] = (c[on] * (1 - gone) + own * light * gone).astype(c.dtype)


def grow(w) -> None:
    """Work out what stands here and say on the receipt how much of it is known."""
    w.data["plants"] = p = describe(w)
    if w.data.get("domes"):  # nothing roots on a bare dome
        p["sward"][surface.ROCK] = [0.0] * len(p["sward"][surface.ROCK])
    from . import cliffs  # (it knows of plants itself)
    slick = cliffs.slick(w) and w.data.get("fins") is not None
    if slick:  # on sandstone worn smooth a bush roots only where a crack has caught some sand
        few = str(surface.ROCK)
        p["bushes"] = [b | dict(per=b["per"] | {few: round(.12 * b["per"][few], 5)}) if few in b["per"] else b for b in p["bushes"]]
    p["year"] = year(w, p)
    p["low"], n = ground(w)
    if slick:  # (and what the laser met on it, low and alone, is a knob of the rock for the most part)
        k = w.data["classes"][0]
        q = np.arange(len(p["low"])) * len(k) // len(p["low"])
        rng = np.random.default_rng(4)
        spare = ndimage.zoom(rng.random((len(q) // 4 + 1,) * 2), 4, order=0)[:len(q), :len(q)] < .12
        p["low"] = np.where((k[np.ix_(q, q)] == ROCK) & (p["low"] != 254) & ~spare, 0, p["low"]).astype(p["low"].dtype)
    p["garden"] = garden.plant(w)
    if far := vines.far(w):
        p["vines"] = far
    garden.clear(w, p["low"])
    if m := unlawn(w, p["low"]):
        w.note("plazas", "surveyed", "NAIP aerial imagery", f"{m:,} m² that the map has as lawn or park are pale stone or concrete in the picture from the air, and are paved")
    tended(w, p["low"] == 254)
    golden(w)
    bared(w)
    lawned(w)
    w.data["fallen"] = fallen(w, None)
    if (leaves := fallen(w, p["season"])) is not None:
        c, k = w.data["colours"][0], w.data["classes"][0]
        at = np.arange(c.shape[0]) * leaves.shape[0] // c.shape[0]
        on, k = leaves[np.ix_(at, at)], k[np.ix_(*[np.arange(c.shape[0]) * k.shape[0] // c.shape[0]] * 2)]
        # (little of it where grass stands: its blades take their colour from the ground, and a lawn with leaves on it was a lawn of straw)
        c += (np.where(np.isin(k, (GRASS, MOWN)), .2, .55) * on[..., 3] * (k != FOREST))[..., None] * (on[..., :3] * .8 - c)
        w.note("fallen leaves", "inferred", "the trees that stand here, the month", "leaves lie under the broad-leaved trees that drop them, thickest in November, in the colours those trees have; where each lies is invented")
    laser = (w.data.get("scans") or [None])[0] is not None
    p["scanned"] = laser or (w.data.get("canopy") or [None])[0] is not None
    if not laser and p["scanned"]:
        p["sparse"] = .3  # what a satellite's map of heights calls bare has few bushes even below the knee
        if n:
            w.note("bushes", "surveyed", "canopy height map", f"{n:,} bushes stand where a map of heights made from satellite pictures has something one or two metres tall; which species each is, is invented")
    elif n:
        w.note("bushes", "surveyed", "USGS LiDAR", f"{n:,} low bushes stand where the laser met them, as tall as it measured; which species each is, is invented")
    f = p["flora"]
    w.credits["ecoregions"] = ecoregions.CREDIT
    say = [f"{part}: " + ", ".join(f"{q['name']} ({q['latin']})" for q in f[part]) for part in KINDS if f[part]]
    c = f["checked"]
    w.credits["natives"] = natives.CREDIT
    w.note("kinds of plants", "inferred", ecoregions.CREDIT[0],
           f"{f['ecoregion']} ({f['biome'].lower()}): what grows there at this height, in this month, on this ground" + (f", weighed by {f['records']} species people recorded nearby" if "records" in f else "") + ". " + "; ".join(say))
    w.note("plants native here", "mapped", natives.CREDIT[0],
           f"each kind was looked up in Kew's list for {' and '.join(c['where'])}" + (f"; brought there by people: {', '.join(c['brought'])}" if c["brought"] else "")
           + (f"; not confirmed by it: {', '.join(c['unconfirmed'])}" if c["unconfirmed"] else "") + ". The list goes by whole states and countries, so that they grow on this very ground is inferred")
    w.note("grass, flowers and stones", "invented", "", "where each blade, bloom, bush, pebble, fallen twig and drift log stands, in the ground's measured colour")


def by_hand(put: list[tuple], season: int) -> dict:
    """Flowers and bushes that were each set in their place: their kinds, and for every one which of those it is, x, z and height."""
    kinds = list(dict.fromkeys(q for q, *_ in put))
    out = []
    for q in kinds:
        h = [v[3] for v in put if v[0] == q]
        leaf, bloom = flora.dressed(q, season, 0)
        own = None if q.flowers or leaf == flora.TWIG else library.twigs(q.latin, q.form)
        look = _flowers([q], 0, season)[0] if q.flowers else bush(library.brush()[own]["body"] if own else q.form, _calm(leaf), q.h, {}, q.wide, bloom, slope=60, name=q.name, latin=q.latin, **(dict(brush=own) if own else {}))
        out.append(look | dict(h=(min(h), max(h) * 1.001), per={}))
    return dict(kinds=out, at=[[kinds.index(q), round(x, 2), round(z, 2), round(h, 2)] for q, x, z, h in put])


def _before_the_lens(w, low: np.ndarray, long: float = 8.0) -> None:
    """A step aside from a bush, which anybody takes before the picture: in the first few metres of a view that was found (none that somebody told) grows grass and no shrub.
    Portree's harbor and the Cuillin stood behind one beech."""
    g = w.grids[0]
    for v in w.data.get("views") or ():
        if v.get("told"):
            continue
        k, (i, j) = int(np.ceil(long / g.cell)), (int(np.round(q)) for q in g.rc(v["x"], v["z"]))
        box = np.s_[max(i - k, 0):max(i + k + 1, 0), max(j - k, 0):max(j + k + 1, 0)]
        X, Z = (q[box] for q in g.centres())
        a, dx, dz = np.radians(v["yaw"]), X - v["x"], Z - v["z"]
        ahead, aside = dx * np.sin(a) - dz * np.cos(a), np.abs(dx * np.cos(a) + dz * np.sin(a))
        low[box] = np.where((low[box] > 0) & (low[box] <= 250) & (ahead > -1.5) & (ahead < long) & (aside < 1.5 + .9 * np.maximum(ahead, 0)), 251, low[box])


def under_decks(w, low: np.ndarray, head: float = 4.0) -> None:
    """Nothing is let grow up through a bridge: where its deck is less than `head` metres over the ground no bush has room, and little light falls. A shrub of the river's bank stood in
    the lane of a low bridge in Nuremberg."""
    from . import bridges
    g = w.grids[0]
    decks = [(b.outline.buffer(.6), 1) for b in w.data.get("bridges") or [] if b.outline is not None and not b.more.get("aloft")]
    if not decks:
        return
    on = surface.rasterize(decks, g) > 0
    x, z = (q[on] for q in g.centres())
    up = bridges.deck_height(w, x, z) - w.ground[0][on]
    at = np.nonzero(on)
    close = np.isfinite(up) & (up < head)
    shut = np.zeros_like(on)
    shut[at[0][close], at[1][close]] = True
    low[shut] = 255
    low[ndimage.binary_dilation(shut, iterations=max(1, round(1.2 / g.cell))) & (low <= 250)] = 251  # nor does one lean in over its railing


def clear_of_wood(low: np.ndarray, grid, put: list[tuple]) -> None:
    """Where somebody put a heap of driftwood, that is what the laser met there, and no bush."""
    n = low.shape[0]
    for q, x, z, h, *_ in put:
        if q.form not in ("jam", "driftwood"):
            continue
        r, c = (float(np.ravel(v)[0]) for v in grid.rc(np.array([x]), np.array([z])))
        far = (2.3 * h if q.form == "jam" else .6 * h) * grid.n / (2 * grid.half) + 1
        R, C = (slice(max(0, int(v - far)), min(n, int(v + far) + 2)) for v in (r, c))
        i, j = np.mgrid[R, C]
        low[R, C][(np.hypot(i - r, j - c) < far) & (low[R, C] <= 250)] = 251


def pack(w, out) -> dict:
    """The bundle's `plants` field; `out` is the bundle's writer."""
    if "plants" not in w.data:
        grow(w)
    p = dict(w.data["plants"])
    low = p["low"].copy()
    for m in w.data.get("gone", {}).values():
        low[(low <= 250) & m["low"]] = 251
    if (torn := w.data.get("raw")) is not None:  # nothing has had the time to root in a bank the river is cutting
        low[(low <= 250) & (torn if w.data.get("lip") is None else torn & ~w.data["lip"])] = 251
    fine, n = w.data["classes"][0].shape[0], low.shape[0]
    for r, c, *_ in w.data.get("trodden", {}).values():  # nothing stands on a track the photo shows
        on = ~np.isin(w.data["classes"][0][r, c], (surface.GRASS, surface.SCRUB, surface.FIELD, surface.FOREST))
        low[r[on] * n // fine, c[on] * n // fine] = 255
    if w.data.get("paved"):  # nor on a road or between kerbs, whatever the ground's coarser map says lies there: no stone, no tuft in the gutter
        low[surface.rasterize([(q, 1) for q in w.data["paved"]], w.grids[0]) > 0] = 255
    if strips := suburb.strips(w):  # a town mows between kerb and sidewalk
        low[(low <= 253) & (surface.rasterize([(q, 1) for q in strips], w.grids[0]) > 0)] = 254
    if rows := vines.grown(w)[1]:  # what a laser met between knee and shoulder in a vineyard is its vines, and those stand there already (Saint-Emilion's rows were gorse)
        X, Z = w.grids[0].centres()
        low[(low <= 250) & (np.hypot(X, Z) < vines.SEEN) & (surface.rasterize([(q, 1) for q in rows], w.grids[0]) > 0)] = 251
    shown = [m["bushes"] for m in w.data.get("gone", {}).values() if m.get("bushes") is not None and len(m["bushes"])]
    if shown:  # bushes a photo shows stand where it shows them
        S, g = np.concatenate([np.column_stack([q, np.zeros((len(q), 5 - q.shape[1]))]) for q in shown]), w.grids[0]
        r, c = g.rc(S[:, 0], S[:, 1])
        r, c = np.round(r).astype(int), np.round(c).astype(int)
        S, r, c = (v[(r > 0) & (c > 0) & (r < n - 1) & (c < n - 1)] for v in (S, r, c))
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                low[r + i, c + j] = np.where(low[r + i, c + j] <= 250, 251, low[r + i, c + j])
        p["shown"] = [[round(float(v), 2) for v in q] for q in S]
    if beds := [m["reeds"] for m in w.data.get("gone", {}).values() if m.get("reeds") is not None and len(m["reeds"])]:  # and reeds, where it has a bed of them
        p["reeds"] = [[round(float(v), 2) for v in q] for q in np.concatenate(beds)]
        p["edge"] = p["edge"] or dict(reed=0.0, sedge=0.0, h=(1.1, 2.1), top=flora.reed_top(flora.at(w.frame.lat, w.frame.lon).region.realm), leaf=_reeds(p["season"], 1.0))
        i, j = np.round(w.grids[0].rc(*np.concatenate(beds)[:, :2].T)).astype(int)
        for a, b in ((0, 0), (0, 1), (0, -1), (1, 0), (-1, 0)):
            at = np.clip(i + a, 0, n - 1), np.clip(j + b, 0, n - 1)
            low[at] = np.where(low[at] <= 250, 251, low[at])
    under_decks(w, low)
    middles = w.grids[0].centres()
    for x, z, r in w.data.get("cleared") or ():  # nor any low growth where somebody saw that nothing grows, or only a tree
        i, j = (int(np.round(v)) for v in w.grids[0].rc(x, z))
        k = int(np.ceil(r / w.grids[0].cell))
        box = np.s_[max(i - k, 0):max(i + k + 1, 0), max(j - k, 0):max(j + k + 1, 0)]
        low[box] = np.where((low[box] <= 250) & (np.hypot(*(q[box] - v for q, v in zip(middles, (x, z)))) <= r), 0, low[box])
    _before_the_lens(w, low)
    if low_ones := [*(w.data.get("set") or []), *(q for m in w.data.get("gone", {}).values() for q in m.get("set") or [])]:  # and what somebody put by hand (touches.py)
        p["set"] = by_hand(low_ones, p["season"])
        clear_of_wood(low, w.grids[0], low_ones)
    if tops := [m["ceiling"] for m in w.data.get("gone", {}).values() if m.get("ceiling")]:  # and no other bush hides what a photo shows
        p["ceiling"] = tops
    p["low"] = dict(file=out.bin("low", low), n=int(w.grids[0].n))
    if (sown := p.pop("garden", None)) is not None:
        worn = {i: f for i, k in enumerate(sown["kinds"]) if k["form"] == "hedge" and (f := library.face(k["latin"]))}
        faces, size = library.lend_faces(list(worn.values()), out.out)
        out.bytes += size
        clad = {i: f for i, k in enumerate(sown["kinds"]) if i not in worn and (f := garden.twigs(k))}  # and its shrubs their own twigs
        twigs, size = library.lend_twigs(list(clad.values()), out.out)
        out.bytes += size
        p["garden"] = dict(file=out.bin("garden", sown["stand"]), row=sown["stand"].shape[1], kinds=[
            k | dict(face=faces[worn[i]]) if i in worn else k | dict(brush=garden.wear(k, twigs[clad[i]])) if i in clad else k for i, k in enumerate(sown["kinds"])])
    if (leaves := w.data.get("fallen")) is not None:
        lin = np.clip(leaves[..., :3], 0, 1)
        srgb = np.where(lin <= .0031308, lin * 12.92, 1.055 * np.power(np.maximum(lin, 1e-9), 1 / 2.4) - .055)
        p["fallen"] = dict(file=out.bin("fallen", (np.dstack([srgb, leaves[..., 3]]) * 255 + .5).astype(np.uint8)), n=leaves.shape[0], much=p["year"]["fallen"][p["year"]["now"]], lobed=lobed(w))
    if water_runs(w):
        p["feed"] = dict(file=out.bin("feed", (np.clip(w.data["feed"], 0, 1) * 255).astype(np.uint8)), n=int(w.grids[0].n))
    if (cut := blown(w)) is not None:
        p["blown"] = dict(file=out.bin("blown", (np.clip(cut, 0, 1) * 255 + .5).astype(np.uint8)), n=len(cut), cell=w.grids[0].cell * max(1, round(4 / w.grids[0].cell)), scrub=p["kind"] == "coast")
    worn = [*dict.fromkeys([b["brush"] for b in p["bushes"] if b.get("brush")] + [b[3] for m in p["year"]["months"] for b in m["bushes"] if b and b[3]] + [b["brush"] for b in p.get("set", {}).get("kinds", ()) if b.get("brush")])]
    rows, size = library.lend_twigs(worn[:max(12, len(p["bushes"]))], out.out)  # the viewer's sheet of drawings has room for no more
    out.bytes += size
    wear = lambda b: b if not b.get("brush") else b | dict(brush=rows[b["brush"]]) if b["brush"] in rows else {k: v for k, v in b.items() if k != "brush"}
    p["bushes"] = [wear(b) for b in p["bushes"]]
    if p.get("set"):
        p["set"] = p["set"] | dict(kinds=[wear(b) for b in p["set"]["kinds"]])
    p["year"] = p["year"] | dict(brushes=rows)
    return p
