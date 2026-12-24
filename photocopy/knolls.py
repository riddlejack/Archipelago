"""Ground that ice has scraped. Along the coasts of Norway, Scotland or Labrador, and on high granite, a hand of turf lies on hard rock, and the rock comes through on every knoll and
along every step. A land cover map of ten metre squares has a lawn there, with square borders to the heath beside it. Where the rock shows is told by the shape of the land and by how
green each spot was seen; the outline of each patch is invented."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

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


def scraped(w) -> bool:
    """Whether ice lay here, over rock too hard for soil to have come of it since."""
    lat = w.frame.lat
    return coast.hard(w) and (lat > 55 or lat < -48 or w.origin_elevation > 1800 and abs(lat) > 30)


WILD = ("grass", "grassland", "heath", "scrub", "shrub", "wood", "forest", "bare_rock", "rock", "fell", "tundra", "protected", "national_park", "nature_reserve", "wilderness_area", "residential", "land", "island",
        "islet", "peninsula", "cape", "hill", "peak", "ridge", "mountain_range", "valley", "cliff", "wetland")  # (what is mapped as one of these is named, not laid out)


def kept(w, r: int, g, n: int) -> np.ndarray:
    """What somebody mows, digs or laid out within a line the map has: its border is where it is drawn."""
    over = w.data["near"] if r == 0 else w.data["mid"] if r == 1 else {}
    laid = [(f.geom, 1) for q in ("land_use", "land", "land_cover") for f in over.get(q, []) if f.geom.area > 0 and f.props.get("class") not in WILD and f.props.get("subtype") not in ("land", "physical")]
    laid += [(f.geom.buffer(4), 1) for f in over.get("building", []) if f.geom.area > 0]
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


def paint(w, r: int, c: np.ndarray, k: np.ndarray) -> np.ndarray:
    """The rock of the walls about, a little darker, for lichen has it. From above it was seen together with the grass around it."""
    m = w.data.get("knolls", {}).get(r)
    if m is None or not m.any():
        return c
    m = m & (k == surface.ROCK)
    lum, own = np.array([.3, .6, .1], np.float32), (k == surface.ROCK) & ~m
    stone = (w.data.get("stone") or {}).get("mean")
    if stone is None and own.sum() > 200:
        lit = c[own]
        l = lit @ lum
        stone = np.median(lit[(l >= np.quantile(l, .4)) & (l <= np.quantile(l, .9))], 0)
    rock = np.asarray([.20, .195, .18] if stone is None else stone, np.float32)
    rock = .5 * rock + .5 * (rock @ lum) * np.array([1.03, 1.0, .93], np.float32)  # (what the walls were seen in holds some green too)
    seen = c[m] @ lum
    c[m] = 1.15 * rock * np.clip((seen / max(float(np.median(seen)), 1e-3)) ** .4, .75, 1.35)[:, None] + .1 * c[m]
    return c
