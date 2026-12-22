"""What grows near the eye: grass, brush, flowers and reeds, chosen by where on Earth this is and what month it is.

Nobody has mapped single plants, so the species here are invented and the receipt says so. What is measured is used:
the satellite's colour of the ground and, where a laser scan flew, the place and height of every low bush.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from . import water
from .surface import ASPHALT, BED, COBBLE, DECK, FIELD, FOREST, GRASS, GRAVEL, PAVING, PITCH, ROCK, ROOFTOP, SAND, SCRUB, SNOW, SOIL, rasterize

MOWN = 16  # the table's seventeenth row: grass that somebody cuts
MOWN_USE = {"grass", "park", "garden", "lawn", "village_green", "cemetery", "grave_yard", "golf_course", "fairway", "recreation_ground", "playground"}

# height m, blades (1 is a full sward), blade width mm, tussocks 0..1, bend, share in seed, share of dead straw, metres between rows
#          hgt   full  mm   tuss  bend  seed  dry   rows
SWARD = {
    SOIL:   (.15, .06, 3.0, .75, .50, .10, .50, 0),
    GRASS:  (.34, .95, 5.4, .35, .50, .06, .18, 0),
    FOREST: (.17, .30, 4.4, .55, .75, .00, .25, 0),
    SAND:   (.30, .012, 3.4, .90, .45, .10, .40, 0),
    ROCK:   (.11, .05, 3.0, .85, .50, .06, .40, 0),
    GRAVEL: (.17, .03, 3.2, .85, .45, .10, .40, 0),
    FIELD:  (.45, 1.0, 7.0, .10, .35, .25, .20, .18),
    SCRUB:  (.27, .34, 3.2, .80, .42, .14, .50, 0),
    PITCH:  (.050, 1.0, 10.0, .00, .75, .00, .03, 0),
    MOWN:   (.085, 1.0, 11.0, .05, .80, .00, .06, 0),
}

DARK, OLIVE, SILVER, GREEN = (.038, .058, .019), (.058, .068, .024), (.128, .142, .100), (.045, .080, .020)


def bush(form, leaf, h, per, wide=1.0, bloom=None, wet=None, slope=46, fed=None):
    """per: how many stand on a square metre of each class. wet: metres from fresh water it keeps between.
    fed: how settled and watered the ground must be (`feed`) for the first of them, and for all of them."""
    return dict(form=form, leaf=leaf, h=h, per={str(k): v for k, v in per.items()}, wide=wide, bloom=bloom, wet=wet, slope=slope, fed=fed)


def flower(form, colour, h, per, months, on=(GRASS, SCRUB), eye=(.30, .17, .02), size=.03):
    return dict(form=form, colour=colour, h=h, per={str(k): per for k in on}, months=months, eye=eye, size=size)


PURPLE, BLUE, RED, WHITE, YELLOW, ORANGE = (.34, .045, .36), (.13, .10, .50), (.50, .035, .022), (.74, .74, .70), (.74, .44, .012), (.68, .16, .012)
THISTLE = flower("thistle", PURPLE, (.65, 1.15), .050, (7, 9), size=.036)
YARROW = flower("umbel", WHITE, (.35, .65), .09, (6, 9), size=.07)
BLOOMS = {
    "steppe": [THISTLE, flower("disc", YELLOW, (.30, .50), .16, (4, 6), size=.075), flower("spike", BLUE, (.35, .65), .14, (6, 8), size=.018),
               flower("spike", (.36, .050, .030), (.25, .45), .05, (6, 8), size=.017), YARROW],
    "mediterranean": [flower("poppy", RED, (.30, .55), .22, (4, 6), (GRASS, SOIL, FIELD), size=.062), flower("disc", WHITE, (.18, .38), .5, (3, 6), size=.034),
                      flower("spike", (.26, .14, .50), (.35, .60), .10, (6, 8), (SCRUB, SOIL, ROCK), size=.013), THISTLE],
    "temperate": [flower("disc", WHITE, (.25, .55), .35, (5, 8), size=.040), flower("disc", YELLOW, (.20, .45), .35, (4, 8), eye=(.5, .28, .01), size=.022),
                  flower("umbel", WHITE, (.55, 1.0), .12, (5, 7), size=.09), flower("poppy", RED, (.30, .55), .10, (5, 7), (FIELD, SOIL), size=.062), THISTLE],
    "alpine": [flower("disc", YELLOW, (.12, .30), .35, (6, 8), size=.045), flower("disc", BLUE, (.06, .14), .35, (6, 8), eye=(.6, .6, .5), size=.026),
               flower("spike", (.30, .07, .18), (.15, .35), .10, (6, 8), size=.018), YARROW],
    "boreal": [flower("spike", (.30, .075, .20), (.5, 1.0), .05, (7, 8), size=.026), YARROW, flower("disc", YELLOW, (.15, .35), .25, (5, 8), size=.024)],
    "tropic": [flower("disc", ORANGE, (.25, .55), .10, (1, 12), size=.040), flower("disc", WHITE, (.15, .35), .10, (1, 12), size=.024)],
    "desert": [flower("disc", YELLOW, (.15, .35), .06, (2, 5), (SCRUB, SOIL), size=.036), flower("poppy", ORANGE, (.15, .30), .08, (2, 4), (SCRUB, SOIL, GRASS), size=.045)],
}
WILLOW = bush("shrub", (.046, .072, .024), (.7, 1.9), {GRASS: .05, SCRUB: .05, GRAVEL: .012}, wet=(.8, 16))
# what first takes hold on a bar the river has left: young willow, a stem here and there, then thickets
SPROUT = bush("wand", (.078, .104, .040), (.25, 1.0), {GRAVEL: .30, GRASS: .035, SOIL: .02}, fed=(.40, 1.05))
# snow a foot deep leaves the tops of things showing
TWIGS = bush("twigs", (.070, .054, .044), (.20, .75), {SNOW: .16}, slope=34)
STEMS = bush("stems", (.200, .155, .095), (.16, .48), {SNOW: .26}, slope=34)
FERN = bush("fern", GREEN, (.35, .75), {FOREST: .30}, 1.0)
BUSHES = {
    "steppe": [bush("sage", SILVER, (.35, 1.25), {SCRUB: .34, GRASS: .10, SOIL: .06, ROCK: .02}, 1.0), WILLOW,
               bush("cushion", (.095, .088, .046), (.22, .42), {SCRUB: .10, SOIL: .06, GRASS: .012})],
    "mediterranean": [bush("shrub", DARK, (.6, 1.9), {SCRUB: .18, ROCK: .15, FOREST: .05, SOIL: .04, GRASS: .02}, 1.25, slope=52),
                      bush("cushion", (.075, .086, .046), (.30, .80), {SCRUB: .34, ROCK: .32, SOIL: .12, GRASS: .05}, 1.2, slope=52)],
    # wind and salt keep an open southern shore to the knee: daisy bush, coast beard-heath, cushion bush, tussock
    "coast": [bush("cushion", (.052, .064, .030), (.25, .65), {SCRUB: .75, GRASS: .40, ROCK: .12, SOIL: .20, FOREST: .3}, 1.35), bush("cushion", (.150, .165, .120), (.25, .55), {SCRUB: .18, GRASS: .10, ROCK: .05, SOIL: .06}, 1.2),
              bush("shrub", (.044, .062, .022), (.7, 1.6), {SCRUB: .10, GRASS: .035, FOREST: .10}, 1.3)],
    "heath": [bush("cushion", (.056, .050, .028), (.20, .45), {SCRUB: 1.4, ROCK: .14, GRASS: .16}, 1.45), bush("cushion", (.052, .080, .026), (.14, .30), {SCRUB: .5, GRASS: .08, FOREST: .5}, 1.2), bush("shrub", (.052, .057, .030), (.6, 1.4), {SCRUB: .035, FOREST: .03}), FERN],
    "temperate": [bush("shrub", (.036, .066, .016), (.6, 1.5), {SCRUB: .20, FOREST: .05, GRASS: .001}), FERN, bush("cushion", (.040, .066, .020), (.10, .26), {FOREST: .55, SCRUB: .10}, 1.5)],
    "alpine": [bush("cushion", (.040, .056, .024), (.15, .40), {SCRUB: .5, GRASS: .05, ROCK: .035}, 1.5)],
    "boreal": [bush("cushion", (.050, .068, .027), (.14, .32), {FOREST: .8, SCRUB: 1.3, ROCK: .05, GRASS: .10}, 1.2), WILLOW, FERN],
    "tropic": [bush("shrub", (.034, .072, .014), (.6, 1.7), {SCRUB: .22, FOREST: .12, GRASS: .004}), bush("fern", GREEN, (.5, 1.1), {FOREST: .20, SCRUB: .03}),
               bush("broad", (.046, .092, .020), (.7, 2.1), {FOREST: .05, SCRUB: .05, GRASS: .003})],
    # creosote and bursage where it is hot, blackbrush and rabbitbrush on the high cold plateaus (`describe` greys them)
    "desert": [bush("sage", OLIVE, (.45, 1.25), {SCRUB: .10, SOIL: .035, GRAVEL: .010, ROCK: .012}, 1.0), bush("cushion", (.120, .114, .078), (.18, .50), {SCRUB: .22, SOIL: .12, GRAVEL: .03, ROCK: .04})],
}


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


def openings(w, k: np.ndarray) -> np.ndarray:
    """Land cover comes in ten-metre squares: what it calls forest is meadow wherever no tree was measured."""
    s, leaf = (w.data.get("scans") or [None])[0], (w.data.get("canopy") or [None])[0]
    if s is None and leaf is None:
        return k
    n = w.grids[0].n
    tall = (np.zeros((n, n)) if leaf is None else leaf.top) if s is None else s.surface - s.ground
    if s is not None and not s.measured.all():
        tall = np.where(s.measured, tall, 9 if leaf is None else leaf.top)
    wood = ndimage.binary_dilation(tall > 2.2, iterations=max(1, round(5 / w.grids[0].cell)))
    k = k.copy()
    k[(k == FOREST) & ~wood.repeat(2, 0).repeat(2, 1)] = GRASS
    return k


def floor(w, k: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Under trees the satellite saw the crowns. The floor there is what falls from them, brown, with moss where it is damp and lies in hollows."""
    m = k == FOREST
    if m.mean() < .001:
        return c
    g, lat = w.grids[0], abs(w.frame.lat)
    m = ndimage.gaussian_filter(m.astype(np.float32), 1.5)[..., None]
    lay = 1 / g.cell
    hollow = ndimage.gaussian_filter(w.ground[0], 9 * lay) - w.ground[0]
    n = _noise(w.ground[0].shape, [int(14 * lay), int(5 * lay), 2], 51) + np.clip(hollow * 1.5, -1, 1)
    n = ndimage.zoom(n.astype(np.float32), 2, order=1, grid_mode=True, mode="nearest")
    fine = _noise(k.shape, [5, 2, 1], 52)
    dry = 29 < lat < 45 and w.origin_elevation < 1300 or w.origin_elevation > 1500 and lat < 48
    moss = (_step(.55 if dry else .1, 1.5 if dry else 1.1, n + .35 * fine) * (.45 if dry else .8))[..., None]
    fallen = np.array([.130, .086, .048]) * np.clip(1 + .22 * fine, .5, 1.6)[..., None]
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
    grit = 1 + .10 * _noise(k.shape, [3, 1], 34)
    tone = np.clip(1 + .17 * lines, .6, 1.45) * np.clip(grit, .7, 1.4)
    silt = _step(.7, 1.3, lines)[..., None] * .55
    s = c * tone[..., None]
    s = s * (1 - silt) + np.array([.225, .190, .138]) * silt
    s = s * np.array([.97, 1., 1.06]) * (1 - .42 * np.exp(-up(over) / .16 - up(d) / 9))[..., None]
    green = (_step(.42, .98, F + .10 * up(_noise(shape, [int(5 * m), 2], 35))) * .85)[..., None]
    s = s * (1 - green) + np.array([.084, .104, .037]) * np.clip(grit, .8, 1.25)[..., None] * green
    c = c * (1 - bar[..., None]) + s * bar[..., None]
    # and the grass behind it, wherever the river waters it, is brighter than ten-metre pixels can say
    lum = c @ np.array([.3, .6, .1])
    m2 = (F * .7 * np.isin(k, (GRASS, SCRUB, FOREST)))[..., None]
    c = c * (1 - m2) + np.array([.080, .101, .035]) * np.clip(lum / max(np.median(lum[m2[..., 0] > .1]) if (m2 > .1).any() else 1, 1e-3), .75, 1.35)[..., None] * m2
    return np.clip(c, .01, .92).astype(np.float32)


def climate(lat: float, lon: float, elev: float, shares: dict) -> str:
    """One of a dozen words for what could grow here, from latitude, height, region and what the satellite says covers the land."""
    a = abs(lat)
    treeline = np.interp(a, [0, 20, 30, 40, 47, 55, 62, 70], [4000, 4000, 3900, 3250, 2150, 1250, 850, 150])
    if elev > treeline - 100:
        return "alpine"
    dry_belt = (35 < lat < 51 and -122 < lon < -102 and elev > 500) or (35 < lat < 52 and 44 < lon < 122) or (-52 < lat < -34 and -72 < lon < -64)
    if shares.get("bare", 0) > .35 and a < 46 and not dry_belt:
        return "desert"
    if dry_belt:
        return "steppe" if shares.get("bare", 0) < .6 else "desert"
    if elev < 1300 and ((29 < lat < 45.5 and -10 < lon < 38) or (32 < lat < 41 and -125 < lon < -116.5) or (-38 < lat < -29 and (-74 < lon < -69 or 17 < lon < 27 or 114 < lon < 141))):
        return "mediterranean"
    if elev < 250 and shares.get("sea", 0) > .15 and ((-45 < lat < -37 and 110 < lon < 180) or (-56 < lat < -46)):
        return "coast"
    if a < 25:
        return "tropic"
    wet_edge = (49 < lat < 63 and -11 < lon < 8) or (62.5 < lat < 67 and -25 < lon < -13)  # the ocean's side of Europe grazed or blown bare of trees
    if wet_edge and shares.get("scrub", 0) + shares.get("grass", 0) > .5 and (elev > 150 or shares.get("scrub", 0) > .3):
        return "heath"
    if a > 60 or treeline - elev < 900 and a > 42:
        return "boreal"
    return "temperate"


def water_runs(w) -> bool:
    f = w.data.get("feed")
    return f is not None and bool((f > .3).any())


def describe(w) -> dict:
    """The small object the viewer reads: swards by material, and the bushes, flowers and water's edge of this place."""
    lat, lon, elev = w.frame.lat, w.frame.lon, w.origin_elevation
    k, cov = w.data["classes"][0], w.data["covers"][1] if len(w.data.get("covers") or []) > 1 else None
    share = lambda v: 0.0 if cov is None else float((cov == v).mean())
    shares = dict(bare=share(60), scrub=share(20) + share(100), grass=share(30), town=share(50), sea=share(80) if w.data.get("ocean") else 0.0)
    kind = climate(lat, lon, elev, shares)
    season = (w.when.month - 1 + (6 if lat < 0 and abs(lat) > 12 else 0)) % 12 + 1  # as the north would call it

    if kind == "alpine" and share(10) > .06 and abs(lat) > 55:  # where a wood stands the treeline is higher than the rule has it
        kind = "boreal"

    # how green the open ground looked from above in this month: straw where red beats green
    c = w.data["colours"][0]
    open_ = np.isin(k, (GRASS, SCRUB, FIELD))
    r, g = (np.median(c[open_][:, :2], 0) if open_.sum() > 400 else (.07, .11))
    straw = float(np.clip(.5 + 3.2 * (r - g) / (r + g), 0, 1))

    T = {q: list(v) for q, v in SWARD.items()}
    if kind == "steppe":
        T[GRASS] = [.32, .86, 3.6, .55, .45, .14, .25, 0]
        T[SCRUB] = [.27, .40, 2.8, .80, .40, .20, .50, 0]
    elif kind == "alpine":
        T[GRASS] = [.10, .85, 2.8, .30, .55, .05, .15, 0]
        T[SCRUB] = [.12, .45, 2.8, .55, .50, .05, .25, 0]
    elif kind == "desert":
        T[GRASS] = [.24, .14, 2.8, .92, .40, .18, .70, 0]
        T[SCRUB] = [.20, .05, 2.8, .92, .40, .15, .75, 0]
        T[SOIL] = [.18, .035, 2.8, .92, .40, .15, .65, 0]
    elif kind == "mediterranean":
        T[GRASS] = [.32, .70, 3.4, .50, .45, .16, .30, 0]
        T[SCRUB] = [.26, .30, 3.0, .75, .45, .16, .50, 0]
    elif kind == "tropic":
        T[GRASS] = [.55, .85, 7.5, .45, .60, .08, .15, 0]
        T[FOREST] = [.22, .14, 8.0, .60, .80, .00, .15, 0]
        T[SCRUB] = [.55, .78, 7.0, .50, .60, .08, .15, 0]
    elif kind == "boreal":
        T[SCRUB] = [.20, .55, 3.0, .60, .50, .05, .30, 0]
    elif kind == "coast":
        T[GRASS] = [.30, .55, 3.0, .80, .50, .10, .35, 0]
        T[SCRUB] = [.28, .35, 2.8, .85, .50, .10, .40, 0]
    elif kind == "heath":
        T[SCRUB] = [.32, .42, 3.4, .70, .48, .08, .45, 0]
        T[GRASS] = [.32, .92, 3.4, .55, .50, .08, .30, 0]
    if kind in ("temperate", "boreal", "heath", "coast", "mediterranean"):
        # rough ground is only half bare where it is half brown: seen green from above, its grasses close over
        lush = float(np.clip((.52 - straw) / .30, 0, 1))
        for q, most in ((SCRUB, .92), (GRASS, .97)):
            T[q][1] += (most - T[q][1]) * lush * (T[q][1] < most)
            T[q][3] *= 1 - .4 * lush
    if shares["town"] > .25:  # between houses grass is cut unless the map says meadow
        T[GRASS] = [.11, 1.0, 8.0, .12, .70, .02, .10, 0]
    for q in (GRASS, SCRUB, SOIL, FOREST, ROCK, GRAVEL):
        T[q][6] = float(np.clip(T[q][6] * (.35 + 1.5 * straw), 0, .95))
    # crops: green and short in spring, tall and ripe in high summer, stubble after
    if abs(lat) > 20:
        T[FIELD][0] = float(np.interp(season, [1, 3, 5, 7, 8, 9, 12], [.06, .10, .40, .75, .55, .14, .06]))
        T[FIELD][5] = .5 if season in (6, 7, 8) else 0.
    if season in (12, 1, 2, 3) and abs(lat) > 38:
        for q in (GRASS, SCRUB, FOREST):
            T[q][0] *= .6
            T[q][5] *= .4
    # felted leaves and old growth: how much of a dry country's green is grey
    grey = {"steppe": .75, "desert": .6, "mediterranean": .4, "coast": .35, "alpine": .2, "heath": .2}.get(kind, 0)
    T = {q: v + [grey if q in (GRASS, SCRUB, SOIL, ROCK) else 0] for q, v in T.items()}
    if kind == "tropic":  # and in the wet tropics new leaves come all year
        for q in (GRASS, SCRUB):
            T[q].append(.55)
    table = [[round(float(v), 4) for v in T.get(q, (0, 0, 4, 0, 0, 0, 0, 0, 0))] for q in range(17)]

    bushes = [dict(b) for b in BUSHES[kind]]
    if water_runs(w):
        bushes.append(SPROUT)
    if (k == SNOW).mean() > .02 and share(70) < .2 and kind != "desert":
        bushes += [TWIGS, STEMS]
    if kind == "desert" and elev > 1100 and abs(lat) > 33:
        bushes[0] = bush("sage", (.108, .112, .066), (.30, .85), {SCRUB: .16, SOIL: .06, GRAVEL: .012, ROCK: .012}, 1.0)
    if kind == "heath" and season in (7, 8, 9, 10):
        bushes[0]["bloom"] = (.210, .098, .172)
    if kind == "mediterranean" and season in (3, 4, 5, 6):
        bushes[1]["bloom"] = (.70, .62, .60)
    flowers = [f for f in BLOOMS.get(kind) or BLOOMS["temperate"] if f["months"][0] <= season <= f["months"][1]][:4]
    if kind == "heath":
        flowers = [f for f in BLOOMS["temperate"] if f["months"][0] <= season <= f["months"][1]][:3]
    # a flower stands up out of the grass it grows in
    lift = T[GRASS][0]
    flowers = [f if f["h"][1] > lift * 1.2 else dict(f, h=(round(lift * .85, 2), round(lift * 1.35, 2))) for f in flowers]
    pools = [q for q in w.data.get("water", [])]
    still = [q for q in pools if q.get("level") is not None and q.get("kind") not in ("ocean", "sea")]
    edge = None
    if pools and kind != "desert" and abs(lat) < 68:
        area = sum(q["poly"].area for q in still) / max(sum(q["poly"].area for q in pools), 1)
        edge = dict(reed=round(1.1 * area, 2) if elev < 2300 else 0.0, sedge=.55, h=(1.1, 2.1), leaf=(.060, .088, .026))
    return dict(kind=kind, season=season, straw=round(straw, 2), sward=table, bushes=bushes, flowers=flowers, edge=edge)


def ground(w) -> tuple[np.ndarray, int]:
    """One byte for each metre of the near ring: 0 nothing known, 1 to 250 a bush that many centimetres tall that the laser met,
    251 (put in by `pack`) ground a photo shows to be free of bushes, 254 grass that is cut, 255 a building. Also how many bushes that makes."""
    g = w.grids[0]
    out = np.zeros((g.n, g.n), np.uint8)
    n = 0
    s = (w.data.get("scans") or [None])[0]
    if s is not None:
        gy, gx = np.gradient(ndimage.gaussian_filter(s.ground, 1.0), g.cell)
        # on a slope one cell's highest return stands above its middle without anything growing there
        h = s.surface - s.ground - np.hypot(gx, gy) * .6 * g.cell - .08
        tall = ndimage.binary_dilation(s.surface - s.ground > 2.5, iterations=1)
        low = np.where((h > .28) & (h < 2.5) & ~tall & (s.roof < .1), h, 0)
        out = np.clip(low * 110, 0, 250).astype(np.uint8)
        n = int(((low > 0) & (low >= ndimage.maximum_filter(low, 3))).sum())
    cut = [(f.geom, 1) for f in w.data.get("near", {}).get("land_use", []) + w.data.get("near", {}).get("land", [])
           if (f.props.get("class") or f.props.get("subtype")) in MOWN_USE and f.geom.geom_type in ("Polygon", "MultiPolygon")]
    if cut:
        out[(rasterize(cut, g) > 0) & (out < 60)] = 254
    foot = [(p.buffer(.7), 1) for p, _, near in w.data.get("footprints", []) if near]
    if foot:
        out[rasterize(foot, g, all_touched=True) > 0] = 255
    return out, n


def grow(w) -> None:
    """Work out what stands here and say on the receipt how much of it is known."""
    w.data["plants"] = p = describe(w)
    p["low"], n = ground(w)
    p["scanned"] = bool((w.data.get("scans") or [None])[0] is not None)
    if n:
        w.note("bushes", "surveyed", "USGS LiDAR", f"{n:,} low bushes stand where the laser met them, as tall as it measured; their species is invented")
    w.note("grass, flowers and stones", "invented", "", f"every blade, bloom, pebble, fallen twig and drift log: a {p['kind']} mix for this latitude, height, land cover and month, in the ground's measured colour")


def pack(w, out) -> dict:
    """The bundle's `plants` field; `out` is the bundle's writer."""
    if "plants" not in w.data:
        grow(w)
    p = dict(w.data["plants"])
    low = p["low"].copy()
    for m in w.data.get("gone", {}).values():
        low[(low <= 250) & m["low"]] = 251
    p["low"] = dict(file=out.bin("low", low), n=int(w.grids[0].n))
    if water_runs(w):
        p["feed"] = dict(file=out.bin("feed", (np.clip(w.data["feed"], 0, 1) * 255).astype(np.uint8)), n=int(w.grids[0].n))
    return p
