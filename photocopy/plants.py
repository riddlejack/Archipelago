"""What grows near the eye: grass, brush, flowers and reeds, chosen by where on Earth this is and what month it is.

Nobody has mapped single plants, so the species here are invented and the receipt says so. What is measured is used:
the satellite's colour of the ground and, where a laser scan flew, the place and height of every low bush.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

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


def bush(form, leaf, h, per, wide=1.0, bloom=None, wet=None, slope=46):
    """per: how many stand on a square metre of each class. wet: metres from fresh water it keeps between."""
    return dict(form=form, leaf=leaf, h=h, per={str(k): v for k, v in per.items()}, wide=wide, bloom=bloom, wet=wet, slope=slope)


def flower(form, colour, h, per, months, on=(GRASS, SCRUB), eye=(.30, .17, .02), size=.03):
    return dict(form=form, colour=colour, h=h, per={str(k): per for k in on}, months=months, eye=eye, size=size)


PURPLE, BLUE, RED, WHITE, YELLOW, ORANGE = (.34, .045, .36), (.13, .10, .50), (.50, .035, .022), (.74, .74, .70), (.74, .44, .012), (.68, .16, .012)
THISTLE = flower("thistle", PURPLE, (.65, 1.15), .050, (7, 9), size=.036)
YARROW = flower("umbel", WHITE, (.35, .65), .09, (6, 9), size=.07)
BLOOMS = {
    "steppe": [THISTLE, flower("disc", YELLOW, (.30, .50), .16, (4, 6), size=.075), flower("spike", BLUE, (.35, .65), .14, (6, 8), size=.018),
               flower("spike", RED, (.25, .45), .05, (6, 8), size=.017), YARROW],
    "mediterranean": [flower("poppy", RED, (.30, .55), .22, (4, 6), (GRASS, SOIL, FIELD), size=.062), flower("disc", WHITE, (.18, .38), .5, (3, 6), size=.034),
                      flower("spike", (.26, .14, .50), (.35, .60), .10, (6, 8), (SCRUB, SOIL, ROCK), size=.013), THISTLE],
    "temperate": [flower("disc", WHITE, (.25, .55), .35, (5, 8), size=.040), flower("disc", YELLOW, (.20, .45), .35, (4, 8), eye=(.5, .28, .01), size=.022),
                  flower("umbel", WHITE, (.55, 1.0), .12, (5, 7), size=.09), flower("poppy", RED, (.30, .55), .10, (5, 7), (FIELD, SOIL), size=.062), THISTLE],
    "alpine": [flower("disc", YELLOW, (.12, .30), .35, (6, 8), size=.045), flower("disc", BLUE, (.06, .14), .35, (6, 8), eye=(.6, .6, .5), size=.026),
               flower("spike", (.30, .07, .18), (.15, .35), .10, (6, 8), size=.018), YARROW],
    "boreal": [flower("spike", (.36, .07, .24), (.6, 1.2), .20, (7, 8), size=.026), YARROW, flower("disc", YELLOW, (.15, .35), .25, (5, 8), size=.024)],
    "tropic": [flower("disc", ORANGE, (.25, .55), .10, (1, 12), size=.040), flower("disc", WHITE, (.15, .35), .10, (1, 12), size=.024)],
    "desert": [flower("disc", YELLOW, (.15, .35), .06, (2, 5), (SCRUB, SOIL), size=.036), flower("poppy", ORANGE, (.15, .30), .08, (2, 4), (SCRUB, SOIL, GRASS), size=.045)],
}
WILLOW = bush("shrub", (.046, .072, .024), (.7, 1.9), {GRASS: .05, SCRUB: .05, GRAVEL: .012}, wet=(.8, 16))
FERN = bush("fern", GREEN, (.35, .75), {FOREST: .30}, 1.0)
BUSHES = {
    "steppe": [bush("sage", SILVER, (.35, 1.25), {SCRUB: .34, GRASS: .10, SOIL: .06, ROCK: .02}, 1.0), WILLOW,
               bush("cushion", (.095, .088, .046), (.22, .42), {SCRUB: .10, SOIL: .06, GRASS: .012})],
    "mediterranean": [bush("shrub", DARK, (.6, 1.9), {SCRUB: .16, ROCK: .10, FOREST: .05, SOIL: .04, GRASS: .02}, 1.25, slope=52),
                      bush("cushion", (.075, .086, .046), (.30, .80), {SCRUB: .30, ROCK: .20, SOIL: .10, GRASS: .04}, 1.2, slope=52)],
    # wind and salt keep an open southern shore to the knee: daisy bush, coast beard-heath, cushion bush, tussock
    "coast": [bush("cushion", (.052, .064, .030), (.25, .65), {SCRUB: .75, GRASS: .40, ROCK: .12, SOIL: .20, FOREST: .3}, 1.35), bush("cushion", (.150, .165, .120), (.25, .55), {SCRUB: .18, GRASS: .10, ROCK: .05, SOIL: .06}, 1.2),
              bush("shrub", (.044, .062, .022), (.7, 1.6), {SCRUB: .10, GRASS: .035, FOREST: .10}, 1.3)],
    "heath": [bush("cushion", (.048, .050, .022), (.20, .45), {SCRUB: 1.0, ROCK: .10, GRASS: .015}, 1.3), bush("shrub", (.030, .056, .014), (.7, 1.5), {SCRUB: .05, FOREST: .03}), FERN],
    "temperate": [bush("shrub", (.036, .066, .016), (.6, 1.5), {SCRUB: .20, FOREST: .05, GRASS: .001}), FERN],
    "alpine": [bush("cushion", (.040, .056, .024), (.15, .40), {SCRUB: .5, GRASS: .05, ROCK: .035}, 1.5)],
    "boreal": [bush("cushion", (.040, .070, .020), (.14, .32), {FOREST: .8, SCRUB: .9, ROCK: .04}, 1.2), WILLOW, FERN],
    "tropic": [bush("shrub", (.034, .072, .014), (.6, 1.7), {SCRUB: .22, FOREST: .12, GRASS: .004}), bush("fern", GREEN, (.5, 1.1), {FOREST: .20, SCRUB: .03})],
    "desert": [bush("sage", OLIVE, (.6, 1.5), {SCRUB: .06, SOIL: .015, GRAVEL: .006}, .95), bush("cushion", (.10, .096, .06), (.18, .42), {SCRUB: .10, SOIL: .04, GRAVEL: .015, ROCK: .02})],
}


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
    if a > 60 or treeline - elev < 900 and a > 42:
        return "boreal"
    if 49 < lat < 61 and -11 < lon < 10 and shares.get("scrub", 0) + shares.get("grass", 0) > .5 and elev > 150:
        return "heath"
    return "temperate"


def describe(w) -> dict:
    """The small object the viewer reads: swards by material, and the bushes, flowers and water's edge of this place."""
    lat, lon, elev = w.frame.lat, w.frame.lon, w.origin_elevation
    k, cov = w.data["classes"][0], w.data["covers"][1] if len(w.data.get("covers") or []) > 1 else None
    share = lambda v: 0.0 if cov is None else float((cov == v).mean())
    shares = dict(bare=share(60), scrub=share(20) + share(100), grass=share(30), town=share(50), sea=share(80) if w.data.get("ocean") else 0.0)
    kind = climate(lat, lon, elev, shares)
    season = (w.when.month - 1 + (6 if lat < 0 and abs(lat) > 12 else 0)) % 12 + 1  # as the north would call it

    # how green the open ground looked from above in this month: straw where red beats green
    c = w.data["colours"][0]
    open_ = np.isin(k, (GRASS, SCRUB, FIELD))
    r, g = (np.median(c[open_][:, :2], 0) if open_.sum() > 400 else (.07, .11))
    straw = float(np.clip(.5 + 3.2 * (r - g) / (r + g), 0, 1))

    T = {q: list(v) for q, v in SWARD.items()}
    if kind == "steppe":
        T[GRASS] = [.32, .66, 3.6, .62, .45, .14, .25, 0]
        T[SCRUB] = [.27, .30, 2.8, .88, .40, .20, .55, 0]
    elif kind == "alpine":
        T[GRASS] = [.10, .85, 2.8, .30, .55, .05, .15, 0]
        T[SCRUB] = [.12, .45, 2.8, .55, .50, .05, .25, 0]
    elif kind == "desert":
        T[GRASS] = [.24, .14, 2.8, .92, .40, .18, .70, 0]
        T[SCRUB] = [.20, .05, 2.8, .92, .40, .15, .75, 0]
        T[SOIL][1] = .012
    elif kind == "mediterranean":
        T[GRASS] = [.32, .70, 3.4, .50, .45, .16, .30, 0]
        T[SCRUB] = [.26, .30, 3.0, .75, .45, .16, .50, 0]
    elif kind == "tropic":
        T[GRASS] = [.55, .85, 7.5, .45, .60, .08, .15, 0]
        T[FOREST] = [.22, .14, 8.0, .60, .80, .00, .15, 0]
    elif kind == "coast":
        T[GRASS] = [.30, .55, 3.0, .80, .50, .10, .35, 0]
        T[SCRUB] = [.28, .35, 2.8, .85, .50, .10, .40, 0]
    elif kind == "heath":
        T[SCRUB] = [.30, .30, 2.8, .80, .45, .10, .55, 0]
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
    table = [[round(float(v), 4) for v in T.get(q, (0, 0, 4, 0, 0, 0, 0, 0))] for q in range(17)]

    bushes = [dict(b) for b in BUSHES[kind]]
    if kind == "heath" and season in (7, 8, 9, 10):
        bushes[0]["bloom"] = (.235, .085, .180)
    if kind == "mediterranean" and season in (3, 4, 5, 6):
        bushes[1]["bloom"] = (.70, .62, .60)
    flowers = [f for f in BLOOMS.get(kind) or BLOOMS["temperate"] if f["months"][0] <= season <= f["months"][1]][:4]
    if kind == "heath":
        flowers = [f for f in BLOOMS["temperate"] if f["months"][0] <= season <= f["months"][1]][:3]
    # a flower stands up out of the grass it grows in
    lift = T[GRASS][0]
    flowers = [f if f["h"][1] > lift * 1.2 else dict(f, h=(round(lift * .85, 2), round(lift * 1.35, 2))) for f in flowers]
    water = [q for q in w.data.get("water", [])]
    still = [q for q in water if q.get("level") is not None and q.get("kind") not in ("ocean", "sea")]
    edge = None
    if water and kind != "desert" and abs(lat) < 68:
        area = sum(q["poly"].area for q in still) / max(sum(q["poly"].area for q in water), 1)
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
        k = w.data["classes"][0]
        k = k[::k.shape[0] // h.shape[0], ::k.shape[0] // h.shape[0]]
        street = ndimage.binary_dilation(np.isin(k, (ASPHALT, PAVING, COBBLE)), iterations=1)  # there it met parked cars, bins and people
        low = np.where((h > .28) & (h < 2.5) & ~tall & (s.roof < .1) & ~street, h, 0)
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
    return p
