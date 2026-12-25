"""What has fallen from a cliff lies at its foot: a slope of the wall's own blocks, with trees in it but no lawn. Land cover comes in squares of ten
metres and calls it grassland or wood. Where it lies follows from the shape of the land, since what breaks off rolls down the way water would run
until the ground is too flat to carry it."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

from . import flora, steepwood, surface

SHEER, REST = 1.15, .55  # slopes: rock falls from what is steeper than the first, and rolls on over what is steeper than the second
FAR = 420.0  # metres it rolls at most


def _roll(slope, gx, gz, cell: float, i, j, gives, seen, share: np.ndarray | None = None) -> None:
    """Let a stone go from each of these squares, straight down the slope until that is too gentle, and tell `seen` of every step (column, row, slope, speed, how much). `share`
    is how much more than its neighbours comes down the wall where a stone leaves it; from there on they part a little."""
    x, z, go, keep = i.astype(np.float32), j.astype(np.float32), np.zeros(len(j), np.float32), .86 ** (cell / 4)
    much, turn = gives.copy(), np.random.default_rng(11).normal(0, .24, len(j)).astype(np.float32)
    loose = np.zeros(len(j), bool)
    for _ in range(int(FAR / cell)):
        a, b = np.rint(x).astype(int), np.rint(z).astype(int)
        on = (a > 0) & (b > 0) & (a < slope.shape[1] - 1) & (b < slope.shape[0] - 1) & (go > (.04 if _ else -1))
        x, z, go, much, turn, loose, a, b = (q[on] for q in (x, z, go, much, turn, loose, a, b))
        if not len(a):
            break
        t = slope[b, a]
        go = np.minimum(1, go * keep + np.maximum(0, t - REST) * .15 * cell)
        if share is not None:
            out = (t < SHEER) & ~loose
            much[out] *= share[b[out], a[out]]
            loose |= out
        seen(a, b, t, go, much)
        L, k = np.maximum(t, 1e-3), np.where(loose, turn, 0)
        u, v = gx[b, a] / L, gz[b, a] / L
        x, z = x - u + v * k, z - v - u * k


def heap(h: np.ndarray, cell: float, bare: np.ndarray, least: float = .12) -> np.ndarray:
    """How thickly the fallen rock lies in each square, 0 to 1. `bare` is the share of it that is rock and not soil, `least` how much lies between two fans of it for one in the middle."""
    gz, gx = np.gradient(ndimage.gaussian_filter(h, max(.6, 3 / cell)), cell)
    slope = np.hypot(gx, gz)
    j, i = np.nonzero((slope > SHEER) & (bare > .2))
    out = np.zeros(h.shape, np.float32)
    if not len(j):
        return out
    # a wall gives as much as it is tall, however few squares of a map it has
    gives = (np.minimum(slope[j, i], 6) * cell / 4 * np.clip((slope[j, i] - SHEER) / .5, 0, 1) * bare[j, i]).astype(np.float32)
    # most of it comes down the gullies, and what comes out at the foot of one spreads into a fan: between two of them grass comes up to the wall
    gone = np.zeros_like(out)
    _roll(slope, gx, gz, cell, i, j, gives, lambda a, b, t, go, g: np.add.at(gone, (b[t >= SHEER], a[t >= SHEER]), g[t >= SHEER]))
    gone = ndimage.gaussian_filter(gone, 4 / cell)
    share = np.clip((gone / np.maximum(ndimage.gaussian_filter(gone, 45 / cell), 1e-3)) ** 1.5, least, 3)

    def rest(a, b, t, go, g):
        q = t < SHEER
        np.add.at(out, (b[q], a[q]), (g * go * (1 - .5 * t / SHEER))[q])
    _roll(slope, gx, gz, cell, i, j, gives, rest, share)
    return 1 - np.exp(-.12 * ndimage.gaussian_filter(out, 6 / cell))


def lay(w, r: int, k: np.ndarray, green: np.ndarray | None) -> np.ndarray:
    """The classes of a ring with its slopes of fallen rock. `green` is how green each square of the ground was seen."""
    g, h = w.grids[r], w.ground[r]
    if g.cell > 10:
        return k
    s = max(1, round(4 / g.cell))
    n = g.n // s * s
    low = h[:n, :n].reshape(n // s, s, n // s, s).mean((1, 3))
    c = k[::k.shape[0] // g.n, ::k.shape[0] // g.n]
    rock = np.isin(c, (surface.ROCK, surface.SOIL, surface.GRAVEL)) | (np.hypot(*np.gradient(h, g.cell)) > 1.7)
    thick = heap(low, g.cell * s, rock[:n, :n].reshape(n // s, s, n // s, s).mean((1, 3)),
                 .6 if flora.climate(w.frame.lat, w.frame.lon, w.origin_elevation, {}) in ("steppe", "desert") else .12)  # (in a dry land nothing grows over it, and it lies along the whole foot)
    if thick.max() < .2:
        return k
    f = k.shape[0] / len(thick)
    rng = np.random.default_rng(5)
    drift = sum(a * ndimage.zoom(rng.standard_normal((int(2 * g.half / q) + 4,) * 2), q / (g.cell * s), order=1)[:len(thick), :len(thick)] for a, q in ((.12, 60.0), (.09, 22.0)))
    want = thick - drift - .3
    if green is not None:  # bushes and grass have a hold on what has long lain still
        leaf = np.clip(green[:n, :n].reshape(n // s, s, n // s, s).mean((1, 3)), 0, 1)
        want -= (.4 + .8 * steepwood.much(w)) * leaf + .45 * np.clip((leaf - .8) / .2, 0, 1)  # (and what is as green as a meadow from above is overgrown but for the thickest of it)
    if (held := (w.data.get("steepwood") or {}).get(r)) is not None:  # and trees that stand on it hide it
        want = np.where(ndimage.uniform_filter(held.astype(np.float32), 2 * s + 1)[:n, :n].reshape(n // s, s, n // s, s).mean((1, 3)) > .3, -1, want)
    want = ndimage.zoom(want, f, order=1, grid_mode=True, mode="nearest")
    if r == 0:  # it thins out into the grass over a few steps, stones and tufts by turns: a clean edge was a strip of rubble cut out with scissors (Skogafoss)
        cell = 2 * g.half / k.shape[0]
        ragged = sum(a * ndimage.zoom(rng.standard_normal((int(2 * g.half / q) + 4,) * 2), q / cell, order=1)[:len(want), :len(want)] for a, q in ((.16, 5.0), (.16, 1.6)))
        want = want - np.abs(ragged) * np.clip(1.4 - 2.5 * want, .15, 1)
    full = np.zeros(k.shape, bool)
    m = min(len(want), len(k))
    full[:m, :m] = want[:m, :m] > 0
    out = np.where(full & np.isin(k, (surface.SOIL, surface.GRASS, surface.SCRUB, surface.FOREST)), surface.GRAVEL, k).astype(k.dtype)
    if r == 1 and (flat := _at_walls(w, g, out)) is not None:
        out = np.where(flat, surface.GRAVEL, out).astype(k.dtype)
    w.data.setdefault("talus", {})[r] = out != k
    w.note("fallen rock", "inferred", "", "where it lies follows from the slopes under each cliff; the blocks themselves are invented")
    return out


def _at_walls(w, g, k: np.ndarray) -> np.ndarray | None:
    """In layered land the squares along a wall's brink and foot are steep on the whole, and so are taken for rock; but the finer sheet knows that most of such a square is the slope over the wall
    or under it, with the same rubble on it as the rest. Left as rock it is a pale empty hem round every wall."""
    a = w.data.get("sheet")
    if not w.data.get("column") or a is None or k.shape != (g.n, g.n):
        return None
    q = a["grid"]
    f, at = round(g.cell / q.cell), [((c - q.half) - (o - g.half)) / g.cell for c, o in ((q.cz, g.cz), (q.cx, g.cx))]
    if f < 2 or q.n % f or any(abs(v - round(v)) > .05 for v in at):
        return None
    lean = np.hypot(*np.gradient(ndimage.gaussian_filter(a["ground"], .7), q.cell))
    steep = (lean > .95).reshape(q.n // f, f, q.n // f, f).mean((1, 3))
    i, j = (round(v) for v in at)
    out = np.zeros(k.shape, bool)
    i0, j0, i1, j1 = max(i, 0), max(j, 0), min(i + len(steep), g.n), min(j + len(steep), g.n)
    by = (steep < .4) & (ndimage.maximum_filter(steep, 7) > .3)  # (level bare rock out on a plateau is what it was)
    out[i0:i1, j0:j1] = by[i0 - i:i1 - i, j0 - j:j1 - j]
    return out & (k == surface.ROCK)


def paint(w, r: int, c: np.ndarray, k: np.ndarray) -> np.ndarray:
    """It is the cliff's own rock, in the hue of the bare rock about and not of the bushes in it. Under a wall the picture from the air shows the
    wall's shade, so rubble is never much darker than its rock: only by the gaps between its blocks."""
    m, bare = w.data.get("talus", {}).get(r), k == surface.ROCK
    if m is None or not m.any() or bare.sum() < 200:
        return c
    m, lum = m & (k == surface.GRAVEL), np.array([.3, .6, .1], np.float32)
    stone = (w.data.get("stone") or {}).get("mean")  # known from photos of the wall; or else what was seen of it out of the shade
    lit = c[bare]
    rock = np.asarray(stone, np.float32) * 1.15 if stone is not None else np.median(lit[(l := lit @ lum) >= np.median(l)], 0)
    L = rock @ lum
    seen = np.maximum(c[m] @ lum, .02)
    light = np.clip(seen ** .3 * (.9 * L) ** .7, .7 * L, None)[:, None]
    c[m] = c[m] * (light / seen[:, None]) * .15 + light * (rock / L) * .85
    return c
