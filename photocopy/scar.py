"""The raw edge of a bank that a river eats into.

A survey, however fine, knows one height for each spot, so the best a map of heights can do for such a bank is a steep ramp. What stands there
is a face: turf and brush lean out over it, the earth under them has fallen away, and what fell lies at its foot. Where the ground breaks off is
found here, as lines on the map; the page (scar.ts) hangs the face from them."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

from . import water

LEAST = 2.5  # metres of edge worth a face of its own
APART = .25  # metres between two points of a line
STEEP = .9  # how far the ground falls in a metre, at the least, where it breaks off


def lines(w) -> list[np.ndarray]:
    """Where the turf ends, one row a point: x, z, and how many metres of bare earth hang below it. The water is always on the same hand:
    going along, out over the drop is (-dz, dx)."""
    import contourpy
    s, f = w.data.get("bank_shape"), w.data.get("close")
    if s is None:
        return []
    g = w.grids[0]
    level = _level(w)
    out = []
    for at, inner in (((f or {}).get("grid"), None), (g, (f or {}).get("grid"))):
        if at is None:
            continue
        x, z = at.centres()
        T, step, k = (s[n].astype(np.float32) if at is g else g.sample(s[n].astype(np.float32), x, z) for n in ("T", "step", "k"))
        on = k > .35
        if inner is not None:
            on &= ~inner.contains(x, z, 2 * at.cell)
        if on.sum() * at.cell ** 2 < 4:
            continue
        h = np.asarray(w.height(x.ravel(), z.ravel(), "ground")).reshape(x.shape)
        over = h - (level if at is g else g.sample(level, x, z)) - (T - step / 2)
        gz, gx = np.gradient(ndimage.gaussian_filter(h, .15 / at.cell), at.cell)
        lean = np.hypot(gx, gz)
        field = np.ma.masked_array(ndimage.gaussian_filter(over, .12 / at.cell), ~ndimage.binary_dilation(on))
        for q in contourpy.contour_generator(x[0], z[:, 0], field).lines(0.0):
            q = _even(q)
            if len(q) * APART < LEAST:
                continue
            read = lambda v: at.sample(v.astype(np.float32), q[:, 0], q[:, 1])
            t = np.gradient(q, axis=0)
            if np.median(read(-gx) * -t[:, 1] + read(-gz) * t[:, 0]) < 0:
                q = q[::-1]
            holds = (at.sample(on.astype(np.float32), q[:, 0], q[:, 1]) > .5) & (at.sample(ndimage.maximum_filter(lean, 3).astype(np.float32), q[:, 0], q[:, 1]) > (STEEP if at is not g else .5 * STEEP))
            lab, n = ndimage.label(ndimage.binary_closing(np.pad(holds, 6), np.ones(7))[6:-6])
            tall = at.sample(step.astype(np.float32), q[:, 0], q[:, 1])
            out += [np.column_stack([q, tall])[lab == i] for i in range(1, n + 1) if (lab == i).sum() * APART >= LEAST]
    return sorted(out, key=len, reverse=True)


def doc(w) -> list[list[float]] | None:
    """The same for the page: centimetres, one flat list a line."""
    return [np.rint(q * 100).astype(int).ravel().tolist() for q in lines(w)] or None


def _level(w) -> np.ndarray:
    """How high the river stands beside each cell of the near ring."""
    both, lev = water._open_water(w, 0), w.data["water_level"][0]
    fx, fz = w.data["water_flow"][0]
    i, j = ndimage.distance_transform_edt(~(both & (np.hypot(fx, fz) > 0)), return_distances=False, return_indices=True)
    return lev[i, j].astype(np.float32)


def _even(q: np.ndarray) -> np.ndarray:
    """A line with its points equally far apart, and without the corners of the cells it was found in."""
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    if d[-1] < APART:
        return q[:1]
    at = np.arange(0, d[-1], APART)
    return np.column_stack([ndimage.gaussian_filter1d(np.interp(at, d, q[:, i]), 2.2, mode="nearest") for i in (0, 1)])
