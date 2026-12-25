"""Water cuts dry land finer than a map of heights has it. A bench of shale or a slope of clay that a survey of ten metres shows as a dune is run through by gullies that branch,
one every fifty to a hundred and fifty metres, with sharp brinks. Where they run follows from the ground that is known: rain is let run down it, and digs a little where much of it
comes together, and runs again. The brush of such a land stands along them, for that is where the water is."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

from . import knolls, surface

STEP, LONG = 1.4, 420.0  # cells to a step, metres that rain runs at most


def run(h: np.ndarray, cell: float, on: np.ndarray, every: int = 2) -> np.ndarray:
    """How much water runs through each cell when it rains on `on`, in cells of catchment."""
    gz, gx = np.gradient(h, cell)
    lean = np.maximum(np.hypot(gx, gz), 1e-4)
    gx, gz = (gx / lean).astype(np.float32), (gz / lean).astype(np.float32)
    n = h.shape[0]
    j, i = np.nonzero(on[::every, ::every])
    x, z = i.astype(np.float32) * every, j.astype(np.float32) * every
    u, v = -gx[j * every, i * every], -gz[j * every, i * every]
    out, flat, ok = np.zeros(h.size, np.float32), on.ravel(), None
    for _ in range(int(LONG / cell / STEP)):
        a, b = np.rint(x).astype(np.int32), np.rint(z).astype(np.int32)
        ok = (a > 0) & (b > 0) & (a < n - 1) & (b < n - 1)
        at = b * n + a
        ok[ok] = flat[at[ok]]
        if ok.sum() < .97 * len(ok):
            x, z, u, v, at = x[ok], z[ok], u[ok], v[ok], at[ok]
        else:
            at = np.where(ok, at, 0)
        if not len(at):
            break
        out += np.bincount(at, minlength=h.size).astype(np.float32)
        u, v = .45 * u - .55 * gx.ravel()[at], .45 * v - .55 * gz.ravel()[at]
        k = STEP / np.maximum(np.hypot(u, v), .2)
        x, z = x + u * k, z + v * k
    out[0] = 0
    return out.reshape(h.shape) * every * every / STEP


def carve(h: np.ndarray, cell: float, on: np.ndarray, seed: int = 0) -> tuple[np.ndarray, np.ndarray]:
    """How deep the gullies are, metres, and how much of a gully each cell is, 0 to 1."""
    soft = ndimage.gaussian_filter(h, 1.2) + 6 / 2.2 * .35 * knolls.noise(h.shape, cell, ((1, 60), (.55, 25), (.3, 5 * cell)), seed)
    dug = np.zeros_like(soft)
    for k in range(3):
        q = run(soft - dug, cell, on, 2 if k == 2 else 3)
        q = ndimage.gaussian_filter(q, (1.6, .9, .6)[k])
        much = np.clip(np.log(np.maximum(q, 1) / 6) / np.log(60), 0, 1)
        dug = ndimage.gaussian_filter(much, .7) * (3.0, 5.0, 6.0)[k]
    return dug, much


def cut(w) -> None:
    """Gullies in the open, gentle slopes of the finer sheets, where the survey under them is too coarse to have them."""
    if not w.data.get("column"):
        return
    ha = 0.0
    for r, key in ((1, "sheet"), (2, "ahead")):
        a = w.data.get(key)
        if a is None:
            continue
        g, h, ring = a["grid"], a["ground"], w.grids[r]
        x, z = g.centres()
        k = w.data["classes"][r]
        f = k.shape[0] / ring.n
        j, i = (np.clip(np.rint((q + .5) * f - .5).astype(int), 0, k.shape[0] - 1) for q in ring.rc(x, z))
        wild = np.isin(k[j, i], (surface.SOIL, surface.GRASS, surface.SCRUB, surface.GRAVEL, surface.ROCK))
        lean = np.hypot(*np.gradient(ndimage.gaussian_filter(h, 6 / g.cell), g.cell))
        fine = ndimage.gaussian_filter(np.abs(h - ndimage.gaussian_filter(h, 10 / g.cell)), 40 / g.cell)  # what the survey itself has in the way of gullies
        much = np.clip((lean - .07) / .08, 0, 1) * np.clip((1.05 - lean) / .3, 0, 1) * np.clip((.55 - fine) / .3, .25, 1)
        sheer = np.hypot(*np.gradient(h, g.cell)) > 1.3  # (a wall has a mesh of its own, that ends on the ground as it was)
        if sheer.any():
            much *= np.clip(ndimage.distance_transform_edt(~sheer) * g.cell / 9 - .6, 0, 1)
        much = ndimage.gaussian_filter((much * wild).astype(np.float32), 8 / g.cell)
        on = much > .1
        if on.sum() * g.cell**2 < 2e4:
            continue
        deep, gully = carve(h, g.cell, on, int(abs(w.frame.lat * 1e4)) + r)
        a["ground"] = (h - deep * (.7 + .15 * g.cell) * much * np.clip(lean / .25, .5, 1.3)).astype(np.float32)
        a["rills"] = (gully * much).astype(np.float32)
        ha += float((a["rills"] > .3).sum()) * g.cell**2 / 1e4
    if ha:
        w.note("gullies", "inferred", "", f"{ha:,.0f} ha of open slopes cut by them; they run where rain would on the ground the survey has, which is too coarse to show them")


def paint(a: dict, c: np.ndarray, much: float = 1) -> np.ndarray:
    """Brush along the gullies, pale dry earth between them."""
    q = a.get("rills")
    if q is None:
        return c
    cell = a["grid"].cell * q.shape[0] / c.shape[0]
    if q.shape[0] != c.shape[0]:  # (a picture from the air is finer than the sheet it lies on)
        q = ndimage.zoom(q, c.shape[0] / q.shape[0], order=1, grid_mode=True, mode="nearest")
    n = knolls.noise(q.shape, cell, ((.7, 4 * cell), (.7, 1.5 * cell)), 5)
    brush = np.clip((q - .28) / .2, 0, 1) * np.clip(.75 + .45 * n, 0, 1)
    light = (c @ np.array([.3, .6, .1], np.float32))[..., None]
    green = light * np.array([.74, .80, .56], np.float32) * .62
    c = c * (1 + .10 * much * np.clip(q * 6, 0, 1) * (q < .28))[..., None]
    return (c + (green - c) * (.7 * much * brush)[..., None]).astype(np.float32)
