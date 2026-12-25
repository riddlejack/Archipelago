"""Woods on walls. In a cool land where it rains on most days trees root in the moss on slopes of sixty degrees, and hold one another there: the sides of New Zealand's fiords, of Norway's and of Alaska's
are closed forest from the water up. A map of the canopy's height, read from pictures taken straight down, sees such a wall edge on and in its own shade, and has nothing standing on it, though the map
of land cover knows it for a wood and the satellite sees it green. There the trees are put back, lower the steeper it is."""
from __future__ import annotations

import numpy as np
from . import exposed, nd as ndimage

WET = (.36, .46)  # share of wet days from which on, and at which wholly
CLING = 3.2  # as steep as trees stand where they were met, by a laser or in a picture (Milford Sound: on half of what lies at 50 degrees, on nine tenths of what lies at 68)
STEEP, SHEER = .62, 1.75  # rise over run: where the map of heights begins to miss them, and where nothing roots any more


def much(w) -> float:
    """How far such woods are at home here, 0 to 1."""
    wet, warm = w.fact("climate.wet"), w.fact("climate.warm")
    if not wet or not warm:
        return 0.
    return float(np.interp(wet.value, WET, [0, 1]) * np.interp(warm.value, [6, 9], [0, 1]))


def met(w, r: int) -> np.ndarray | None:
    """Where on steep ground a laser met trees that stand close, as in a wood; None where such woods are not at home or no laser flew."""
    scan, sat = (w.data.get("scans") or [None] * 2)[r] if r < 2 else None, (w.data.get("sats") or [None] * 2)[r]
    if scan is None or sat is None or not much(w):
        return None
    g = w.grids[r]
    slope = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[r], .7), g.cell))
    flown = ndimage.gaussian_filter(scan.measured.astype(np.float32), 6) > .15
    tall = flown & (scan.veg > 0) & (scan.surface - scan.ground > 2.4 + .5 * np.minimum(slope, 3) * min(g.cell, 2))  # (on a slope the first echo and the last lie apart without any tree)
    red, green = (ndimage.gaussian_filter(sat[..., i], max(8 / g.cell, .5)) for i in (0, 1))
    return (ndimage.gaussian_filter(tall.astype(np.float32), max(5 / g.cell, .7)) > .42) & (green > 1.12 * np.maximum(red, .004)) & (slope > STEEP) & (slope < CLING)


def fill(w) -> None:
    """Puts them into w.data["canopy"], and leaves where they stand in w.data["steepwood"], a mask for each ring."""
    share, out = much(w), {}
    leaves = w.data.get("canopy") or []
    if not share:
        return
    area = 0.
    for r, c in enumerate(leaves[:3]):
        cov, sat, g = w.data["covers"][r], w.data["sats"][r], w.grids[r]
        if c is None or cov is None or sat is None:
            continue
        # where a laser flew nothing has to be guessed: it met the trees. (Over Milford Sound they stand on 97% of what the map calls wood between 45 and 58 degrees.)
        scan = w.data["scans"][r] if r < 2 else None
        flown = np.zeros(cov.shape, bool) if scan is None else ndimage.gaussian_filter(scan.measured.astype(np.float32), 6) > .15
        close_ = met(w, r)
        slope = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[r], .7), g.cell))
        tall = c.top / np.clip(c.cover, .35, 1) if r == 2 else c.top
        wood = cov == 10
        known = tall[wood & (tall > 4) & (slope < STEEP)]
        if len(known) < 200:
            continue
        usual = float(np.median(known))
        red, green = (ndimage.gaussian_filter(sat[..., i], max(8 / g.cell, .5)) for i in (0, 1))
        grown = green > 1.12 * np.maximum(red, .004)
        rng = np.random.default_rng(int(abs(w.frame.lat * 1e4)) + r)
        rough = ndimage.gaussian_filter(rng.standard_normal(slope.shape), max(22 / g.cell, .7))
        edge = SHEER - .22 + .16 * rough / max(float(rough.std()), 1e-6)  # (slips and slabs break it, the more the steeper)
        new = ~flown & wood & grown & (tall < 2.5) & (slope > STEEP) & (slope < edge)
        if new.any():  # over an open sea the wind keeps them off, but where a wood stands on the level behind (Moher's cliffs grew oaks; the Olympic coast has its spruces)
            r_, c_ = np.nonzero(new)
            open_ = exposed.coast(w, g.cx - g.half + (c_ + .5) * g.cell, g.cz - g.half + (r_ + .5) * g.cell) > .5
            behind = ndimage.gaussian_filter((wood & (tall > 4) & (slope < STEEP)).astype(np.float32), max(150 / g.cell, 1))[r_, c_] > .06
            new[r_, c_] = ~open_ | behind
        new = ndimage.binary_opening(new, iterations=1) if g.cell < 6 else new
        out[r] = new | (wood & grown & (tall > 2.5) & (slope > STEEP) & (slope < CLING))
        if close_ is not None:
            out[r] |= close_
        if not new.any():
            continue
        h = usual * np.interp(slope, [STEEP, 1.2, SHEER], [.85, .6, .35]) * (.8 + .4 * rng.random(slope.shape))
        close = .85 * share
        c.top = np.where(new, h * (np.clip(close, .35, 1) if r == 2 else 1), c.top).astype(c.top.dtype)
        c.cover = np.where(new, close, c.cover).astype(c.cover.dtype)
        area += float(new.sum()) * g.cell**2 * (r < 2)
    w.data["steepwood"] = out
    if area > 1e4:
        w.note("woods on steep walls", "inferred", "ESA WorldCover and Sentinel-2", f"{area / 1e4:,.0f} ha that both see as green forest, where the map of tree heights, looking straight down, has none")
