"""The ground between towers, where the only survey is one from orbit.

Thirty metres at a time it saw roofs, walls and streets together. Over a quarter of houses the ground is what it saw less the houses' own bulk (build._houses_off), but among towers that is a
small number between two great ones, and it came out as hills of five to ten metres: Singapore's streets climbed over the shop windows of its banks. There two things are sure all the same. The ground
lies no higher than the lowest that was seen near by, and no lower than what is left once every house is taken away. Between the two it is laid as smooth as it can be, and held by the places
where they lie close together: a park, a square, the water's edge. Measured against San Francisco's laser survey, where forty metres of house stand on every square metre the ground is
within three metres of the truth two times out of three, where it was within thirty-four, and its streets climb as they do.
"""

from __future__ import annotations

import numpy as np

from . import nd as ndimage

WIDE = 150.0  # metres round about that have a say
CELL = 16.0
SURE = 3.0  # metres between the two bounds at which a place still counts half
THICK = (5.0, 10.0)  # metres of house on each square metre: from the first on the plain sum is doubted, from the second it is not believed


def plane(a: np.ndarray, say: np.ndarray, s: float) -> np.ndarray:
    """At each cell the height of the plane that fits `a` best round about, each place with its `say`: a mean would flatten a hillside that is only seen from one side."""
    blur = lambda q: ndimage.gaussian_filter(q.astype(np.float32), s)
    z, x = (((np.arange(n) - n / 2) / s).astype(np.float32) for n in a.shape)
    x, z = np.meshgrid(x, z)
    say = say + 1e-6
    m = blur(say)
    mx, mz, my = blur(say * x) / m, blur(say * z) / m, blur(say * a) / m
    xx, zz, xz = blur(say * x * x) / m - mx * mx + .15, blur(say * z * z) / m - mz * mz + .15, blur(say * x * z) / m - mx * mz  # (with little to go by it is level)
    xy, zy = blur(say * x * a) / m - mx * my, blur(say * z * a) / m - mz * my
    d = xx * zz - xz * xz
    return my + (zz * xy - xz * zy) / d * (x - mx) + (xx * zy - xz * xy) / d * (z - mz)


def under(seen: np.ndarray, low: np.ndarray, land: np.ndarray, cell: float) -> np.ndarray:
    """The ground: `seen` is what the survey has, `low` what is left of it without the houses, `land` 1 where it is no water."""
    f = max(1, round(CELL / cell))
    n = len(seen) // f * f
    small = lambda a: a[:n, :n].reshape(n // f, f, n // f, f).mean((1, 3))
    c = cell * f
    dry = small(land) > .5
    if not dry.any():
        return low
    s, lo = small(seen), small(low)
    k = int(round(75 / c)) * 2 + 1
    i, j = ndimage.distance_transform_edt(~dry, return_distances=False, return_indices=True)
    up = ndimage.gaussian_filter(ndimage.percentile_filter(s[i, j], 20, size=k), 30 / c)
    up = np.maximum(up, lo)
    say = dry / (1 + ((up - lo) / SURE)**2)
    y = np.clip(plane((lo + up) / 2, say, WIDE / c), lo, up)
    for _ in range(12):
        y = plane(np.clip(y, lo, up), np.maximum(say, .02 * dry), WIDE / c)
    y = ndimage.zoom(np.clip(y, lo - 1, up + 1), f, order=1, grid_mode=True, mode="nearest")
    return np.pad(y, ((0, len(seen) - n),) * 2, mode="edge").astype(np.float32)


SWELL = (.6, 1.2)  # metres off the ground round about: up to the first it is unevenness, from the second it is a bank, a cutting or a terrace that somebody built
REACH = 3  # squares


def calm(w) -> None:
    """Past the near square the ground of a town is squares of eight metres, each with what is left there of a cellar, a parked truck or the edge of a house, and paving rolled over them like cloth
    (Brooklyn's waterfront, where slabs rose and fell by two feet from square to square). People level the ground they pave: between water, banks and walls it runs smooth from street to street."""
    if len(w.grids) < 2:
        return
    G, cover, wet = w.ground[1], w.data["covers"][1], (w.data.get("wet") or {}).get(1)
    paved = cover == 50
    if wet is not None:
        paved &= ~ndimage.binary_dilation(wet, iterations=2)
    if paved.mean() < .002:
        return
    a, dry = np.pad(G, REACH, mode="edge"), np.pad(paved, REACH)
    at = lambda q, dz, dx: q[REACH + dz:len(q) - REACH + dz, REACH + dx:q.shape[1] - REACH + dx]
    for _ in range(2):
        by, all_ = np.zeros(G.shape, np.float32), 1.0
        for dz, dx in ((i, j) for i in range(REACH + 1) for j in range(-REACH, REACH + 1) if i > 0 or j > 0):
            share = 2 * float(np.exp(-(dz * dz + dx * dx) / 4))
            # two squares facing each other across this one: a slope cancels out between them, and where a wall stands on one side they have no say
            off = (at(a, dz, dx) + at(a, -dz, -dx)) / 2 - at(a, 0, 0)
            by += share * off * np.clip((SWELL[1] - np.abs(off)) / (SWELL[1] - SWELL[0]), 0, 1) * (at(dry, dz, dx) & at(dry, -dz, -dx))
            all_ += share
        at(a, 0, 0)[:] += by / all_ * paved
    G[:] = at(a, 0, 0)
