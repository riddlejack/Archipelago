"""Ground that ice has scraped. Along the coasts of Norway, Scotland or Labrador, and on high granite, a hand of turf lies on hard rock, and the rock comes through on every knoll and
along every step. A land cover map of ten metre squares has a lawn there, with square borders to the heath beside it. Where the rock shows is told by the shape of the land and by how
green each spot was seen; the outline of each patch is invented."""

from __future__ import annotations

import re

import numpy as np
import shapely
from . import nd as ndimage

from . import coast, surface

SHARE = .10  # of such ground
SOFT = (surface.GRASS, surface.SCRUB, surface.SOIL)


def noise(shape: tuple[int, int], cell: float, sizes, seed: int) -> np.ndarray:
    """A field of patches, about as wide as each of `sizes` ((weight, metres), ...), with a deviation of one."""
    rng, out = np.random.default_rng(seed), np.zeros(shape, np.float32)
    for a, m in sizes:
        f = max(m / cell, 1)
        q = ndimage.zoom(rng.standard_normal((int(shape[0] / f) + 4, int(shape[1] / f) + 4)).astype(np.float32), f, order=1)[:shape[0], :shape[1]]
        out += a * q / q.std()
    return out / out.std()


LOOSE = re.compile(r"alluvi|colluvi|loess|outwash|unconsolidated|floodplain|lacustrine|terrace|landslide|glacial|moraine|surficial|\bdrift\b|\btill\b", re.I)


def buried(w) -> bool:
    """Whether the map of the rocks has loose ground at this very spot. The rock it knows for the country about is then the rock of the mountains, and lies deep under what a river has
    laid here: the Snake River's bench below the Tetons came out as bare gneiss."""
    known = w.fact("rock")
    return known is not None and known.how == "mapped" and bool(LOOSE.search((known.detail or "").split(";")[0].split(":")[0]))


def scraped(w) -> bool:
    """Whether ice lay here, over rock too hard for soil to have come of it since."""
    lat = w.frame.lat
    return coast.hard(w) and not buried(w) and (lat > 55 or lat < -48 or w.origin_elevation > 1800 and abs(lat) > 30)


WILD = ("grass", "grassland", "heath", "scrub", "shrub", "wood", "forest", "bare_rock", "rock", "fell", "tundra", "protected", "national_park", "nature_reserve", "wilderness_area", "residential", "land", "island",
        "islet", "peninsula", "cape", "hill", "peak", "ridge", "mountain_range", "valley", "cliff", "wetland")  # (what is mapped as one of these is named, not laid out)


def kept(w, r: int, g, n: int) -> np.ndarray:
    """What somebody mows, digs or laid out within a line the map has: its border is where it is drawn."""
    over = w.data["near"] if r == 0 else w.data["mid"] if r == 1 else {}
    laid = [(f.geom, 1) for q in ("land_use", "land", "land_cover") for f in over.get(q, []) if f.geom.area > 0 and f.props.get("class") not in WILD and f.props.get("subtype") not in ("land", "physical")]
    laid += [(q, 1) for q in shapely.buffer(np.array([f.geom for f in over.get("building", []) if f.geom.area > 0], object), 4, quad_segs=2)]  # (round corners a hand's breadth finer than that took a town of a hundred thousand houses four seconds)
    if not laid:
        return np.zeros((n, n), bool)
    return surface.rasterize(laid, type(g)(g.half, n, g.cx, g.cz)) > 0


def ragged(k: np.ndarray, cell: float, seed: int) -> np.ndarray:
    """No square borders between grass, brush and bare earth: each spot takes what lies some metres off, this way here and that way there."""
    n = len(k)
    if cell > 10:
        return k
    a, b = (np.clip(noise(k.shape, cell, ((.8, 23), (.6, 9), (.35, 3.5)), seed + q) * 4.5, -10, 10) / cell for q in (0, 1))
    r, c = np.mgrid[:n, :n]
    was = k[np.clip(np.rint(r + a), 0, n - 1).astype(int), np.clip(np.rint(c + b), 0, n - 1).astype(int)]
    return np.where(np.isin(k, SOFT) & np.isin(was, SOFT), was, k).astype(k.dtype)


def show(w, r: int, k: np.ndarray) -> np.ndarray:
    """The classes of a ring with rock where the turf is worn through. Marks it in w.data["knolls"], for `paint`."""
    g, h = w.grids[r], w.ground[r]
    if g.cell > 10:
        return k
    seed = int(abs(w.frame.lat * 1e4)) + 7 * r
    s = k.shape[0] // g.n
    if not np.isin(k, SOFT).any():
        return k
    held = kept(w, r, g, len(k))
    leaves = (w.data.get("canopy") or [None] * 3)[r] if r < 3 else None
    if leaves is not None and r and (w.data.get("scans") or [None] * 2)[min(r, 1)] is None:  # a wood with no tree in it that anybody measured is a smooth dark square
        s_ = k.shape[0] // g.n
        k = np.where((k == surface.FOREST) & np.kron(ndimage.gaussian_filter(leaves.cover.astype(np.float32), 5 / g.cell) < .06, np.ones((s_, s_), bool)), surface.SCRUB, k).astype(k.dtype)
    k = np.where(held, k, ragged(k, g.cell / s, seed)).astype(k.dtype)
    if not scraped(w):
        return k
    up = lambda q: ndimage.zoom(q, s, order=1, grid_mode=True, mode="nearest") if s > 1 else q
    blur = lambda q, m: ndimage.gaussian_filter(q, m / g.cell)
    soft = np.isin(k, SOFT) & ~held
    if soft.mean() < .01:
        return k
    # brush there is patches in the grass, not a hedge ten metres square
    gap = soft & (k == surface.SCRUB) & (noise(k.shape, g.cell / s, ((.8, 31), (.6, 11)), seed + 3) > .1)
    k = np.where(gap, surface.GRASS, k).astype(k.dtype)
    size = max(4, 1.2 * g.cell)
    knoll = blur(h, size) - blur(h, 4 * size)
    lean = np.hypot(*np.gradient(blur(h, size), g.cell))
    on = soft.reshape(g.n, s, g.n, s).mean((1, 3)) > .5
    unit = lambda q: (q - np.median(q[on])) / max(float(np.std(q[on])), 1e-3)
    want = .9 * np.clip(unit(knoll), -2, 2.5) + .8 * np.clip(unit(lean), -2, 2.5)
    if (sat := w.data["sats"][r]) is not None:
        want = want - .8 * np.clip(unit(surface.greenness(sat, g.cell).astype(np.float32)), -2, 2)
    want = up(want) + 1.1 * noise(k.shape, g.cell / s, ((.8, 26), (.6, 8), (.4, 2.5)), seed + 5)
    out = soft & (want > np.quantile(want[soft], 1 - SHARE)) & (up(lean) > .06)
    if g.cell / s < 2:
        out = ndimage.binary_opening(out, iterations=1)
    w.data.setdefault("knolls", {})[r] = out
    w.note("rock in the turf", "inferred", "", "ground that ice scraped: where it shows follows from knolls, steps and how green each spot was seen; its outlines are invented")
    return np.where(out, surface.ROCK, k).astype(k.dtype)


def _stone(w, c: np.ndarray, own: np.ndarray) -> np.ndarray:
    """The rock of the walls about, `own` of colours `c`, a little darker, for lichen has it."""
    lum = np.array([.3, .6, .1], np.float32)
    stone = (w.data.get("stone") or {}).get("mean")
    if stone is None and own.sum() > 200:
        lit = c[own]
        l = lit @ lum
        stone = np.median(lit[(l >= np.quantile(l, .4)) & (l <= np.quantile(l, .9))], 0)
    rock = np.asarray([.20, .195, .18] if stone is None else stone, np.float32)
    return .5 * rock + .5 * (rock @ lum) * np.array([1.03, 1.0, .93], np.float32)  # (what the walls were seen in holds some green too)


def paint(w, r: int, c: np.ndarray, k: np.ndarray) -> np.ndarray:
    """What grows between the knolls, and the knolls: from above they were seen together with the grass around them."""
    if not scraped(w):
        return c
    m = w.data.get("knolls", {}).get(r)
    m = np.zeros(k.shape, bool) if m is None else m & (k == surface.ROCK)
    rock, lum = _stone(w, c, (k == surface.ROCK) & ~m), np.array([.3, .6, .1], np.float32)
    g = w.grids[r]
    if g.cell < 10:
        if r == 1:
            w.data["unsorted"] = c.astype(np.float32)  # (the finer sheet over this ring is sorted by itself)
        s = k.shape[0] // g.n
        h = ndimage.zoom(w.ground[r], s, order=1, grid_mode=True, mode="nearest") if s > 1 else w.ground[r]
        c = heath(c, np.isin(k, SOFT) & ~kept(w, r, g, len(k)) & _wild(w, r, g, len(k)), h, g.cell / s, _seed(w) + 40 + r).astype(c.dtype)
    if not m.any():
        return c
    seen = c[m] @ lum
    c[m] = 1.15 * rock * np.clip((seen / max(float(np.median(seen)), 1e-3)) ** .4, .75, 1.35)[:, None] + .1 * c[m]
    return c


# What such a hillside wears beside its grass: how bright next to it, and its red and blue for one part of green. Heather and crowberry keep to the dry backs, sedge and moss to the
# hollows where water stands, and bent grass bleaches where nothing feeds it.
HEATH, BENT, SEDGE, TURF = (.50, 1.06, .52), (1.18, 1.03, .50), (.80, 1.10, .42), (1.0, .82, .44)


def heath(c: np.ndarray, soft: np.ndarray, h: np.ndarray, cell: float, seed: int, stone=None, hard=None) -> np.ndarray:
    """Colours `c` of a hillside, seen in ten metre squares that mix all its plants to one green, told apart again. `h` is its ground, `soft` where turf or low brush grows on it. Which
    plant holds a spot follows from how the ground lies there: the shape is measured, the outline of each patch invented."""
    if soft.mean() < .005:
        return c
    blur = lambda q, m: ndimage.gaussian_filter(q, m / cell)
    back = blur(h, max(5, 1.2 * cell)) - blur(h, max(26, 5 * cell))
    lean = np.hypot(*np.gradient(blur(h, max(4, 1.2 * cell)), cell))
    unit = lambda q: np.clip((q - np.median(q[soft])) / max(float(q[soft].std()), 1e-4), -2.2, 2.2)
    back, steep = unit(back), unit(lean)
    patches = lambda q, sizes: ndimage.gaussian_filter(noise(h.shape, cell, sizes, seed + q), .7)
    grain, other = patches(0, ((1, 70), (.8, 22), (.45, 7), (.2, 2.5))), patches(1, ((1, 50), (.7, 15), (.4, 5)))
    del lean
    ramp = lambda q, share, w: np.clip((q - np.quantile(q[soft][::7], 1 - share)) / w + .5, 0, 1)
    dry, bent, wet = ramp(.6 * back + grain, .36, .35), ramp(other - .25 * back + .35 * steep, .26, .6), ramp(-back - .7 * steep + .6 * other, .14, .5)
    lum = np.array([.3, .6, .1], np.float32)
    light = (c @ lum)[..., None]
    paint = lambda k: light * k[0] * np.array([k[1], 1, k[2]], np.float32) / float(lum @ [k[1], 1, k[2]])
    out = paint(TURF)
    for m, k in ((bent, BENT), (wet, SEDGE), (dry, HEATH)):
        out += (paint(k) - out) * m[..., None]
    out += .2 * (c - out)
    if stone is not None:  # and the rock looks through on steps and backs
        bare = ramp(.6 * back + .9 * steep + .9 * patches(2, ((.9, 24), (.7, 8), (.4, 3))), .09, .3)
        out += (np.asarray(stone, np.float32) * (1 + .12 * other.clip(-2, 2))[..., None] - out) * bare[..., None]
    out *= (light[soft].mean() / max(float((out @ lum)[soft].mean()), 1e-4)) ** .6
    # (a hillside goes over into a garden or the grass under trees within some steps, and not at a line)
    ease = np.clip((ndimage.distance_transform_edt(soft) * cell + 3 * grain.clip(-1.2, 1.2)) / 12, 0, 1)
    ease = np.maximum(ease * ease * (3 - 2 * ease), 0 if hard is None else hard)
    # (these are the plants of wet hills. Where it was seen to be brown with thorn or straw, as at a summer's end in the Sierra Nevada, the colour it was seen in stays)
    ease = ease * np.clip((blur(c[..., 1], 20) / np.maximum(blur(c[..., 0], 20), .004) - .94) / .1, 0, 1)
    return np.where(soft[..., None], c + (out - c) * ease[..., None], c).astype(np.float32)


def _seed(w) -> int:
    return int(abs(w.frame.lat * 1e4))


def _wild(w, r: int, g, n: int) -> np.ndarray:
    """Further than a garden from any house."""
    houses = [(f.geom.buffer(18, quad_segs=2), 1) for f in (w.data["near"] if r == 0 else w.data["mid"]).get("building", []) if f.geom.area > 0]
    return surface.rasterize(houses, type(g)(g.half, n, g.cx, g.cz)) == 0 if houses else np.ones((n, n), bool)


def sheet(w, a: dict, c: np.ndarray, k: np.ndarray) -> np.ndarray:
    """The same for a finer sheet `a` that lies over a ring: colours `c` and classes `k` are the ring's, a point of which is as wide as a house here."""
    g, r = a["grid"], 1
    was = k == surface.ROCK
    if (m := w.data.get("knolls", {}).get(r)) is not None:  # its knolls are squares here; others are found on the finer ground
        o = w.grids[r]
        x, z = g.centres()
        f = m.shape[0] / o.n
        j, i = (np.clip(np.rint((q + .5) * f - .5).astype(int), 0, m.shape[0] - 1) for q in o.rc(x, z))
        k = np.where(m[j, i] & was, surface.GRASS, k).astype(k.dtype)
    k = ragged(k, g.cell, _seed(w) + 50)
    soft = np.isin(k, SOFT) & ~kept(w, r, g, g.n) & _wild(w, r, g, g.n)
    rock = _stone(w, c, (k == surface.ROCK) & was)
    by_rock = np.clip(ndimage.gaussian_filter((k == surface.ROCK).astype(np.float32), 5 / g.cell) * 4, 0, 1)
    c = heath(c, soft, a["ground"], g.cell, _seed(w) + 60, rock, by_rock)
    sea = (w.data.get("sea") or {}).get("wide")
    if sea is not None and sea.shape == soft.shape and sea.any() and not sea.all():  # spray and ice keep the last metres over the water bare
        off = ndimage.distance_transform_edt(~sea) * g.cell + 1.6 * noise(sea.shape, g.cell, ((1, 14), (.7, 5)), _seed(w) + 70)
        m = np.clip((10 - off) / 2.5, 0, 1) * soft
        c = c + (rock - c) * m[..., None]
    return c.astype(np.float32)
