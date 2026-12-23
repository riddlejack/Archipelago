"""A cliff laid flat: its shape and its own colour, cell by cell, from everything that saw it.

A `Face` is a curtain hung along the cliff: a line on the map, and for every step along it and every height, how far the rock
stands out from that line. A sea stack is the same with the line closed into a ring. On it the photos can be compared, since
each cell is one spot of rock however it was looked at.

The colour of rock is not the colour of a photo of it. Photos are edited, and the light changes by the hour. What many
photos by many people agree on, once each is allowed its own exposure, tint and contrast, is the rock.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from scipy import ndimage

from .together import Shot


def linear(v: np.ndarray) -> np.ndarray:
    v = np.asarray(v, np.float32) / (255 if np.asarray(v).dtype == np.uint8 else 1)
    return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4).astype(np.float32)


@dataclass
class Face:
    """`path` (n, 2) are x and z every `cell` metres, `out` (n, 2) the level direction the rock faces there."""
    path: np.ndarray
    out: np.ndarray
    cell: float
    y0: float
    rows: int
    ring: bool = False
    stand: np.ndarray | None = None  # (rows, n): metres out from the path, NaN where nothing is known
    error: np.ndarray | None = None  # metres
    data: dict = field(default_factory=dict)

    @property
    def shape(self):
        return self.rows, len(self.path)

    def points(self, stand: np.ndarray | None = None) -> np.ndarray:
        o = np.nan_to_num(self.stand if stand is None else stand)
        y = self.y0 + (np.arange(self.rows) + .5) * self.cell
        p = self.path[None] + self.out[None] * o[..., None]
        return np.stack([p[..., 0], np.broadcast_to(y[:, None], self.shape), p[..., 1]], -1)

    def blur(self, a: np.ndarray, along: float, up: float | None = None, have: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
        """Smoothed over what is known, sizes in metres. Also how much was known."""
        have = np.isfinite(a) if have is None else have
        s = ((along if up is None else up) / self.cell, along / self.cell)
        mode = ("nearest", "wrap" if self.ring else "nearest")
        w = ndimage.gaussian_filter(have.astype(np.float32), s, mode=mode)
        return ndimage.gaussian_filter(np.where(have, a, 0).astype(np.float32), s, mode=mode) / np.maximum(w, 1e-6), w

    def normals(self, size: float = .4) -> np.ndarray:
        o, _ = self.blur(self.stand, size)
        up = np.gradient(o, self.cell, axis=0)
        t = np.gradient(self.path, axis=0) if not self.ring else (np.roll(self.path, -1, 0) - np.roll(self.path, 1, 0)) / 2
        t = t / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
        P = self.points(o)
        al = np.gradient(P, axis=1) if not self.ring else (np.roll(P, -1, 1) - np.roll(P, 1, 1)) / 2
        ver = np.stack([self.out[None, :, 0] * up, np.ones_like(up), self.out[None, :, 1] * up], -1)
        n = np.cross(al, ver)
        n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
        side = np.sign((n[..., 0] * self.out[None, :, 0] + n[..., 2] * self.out[None, :, 1]))
        return n * np.where(side == 0, 1, side)[..., None]


def hang(line: np.ndarray, cell: float, low: float, high: float, seaward: np.ndarray | None = None, ring: bool = False, smooth: float = 4.0) -> Face:
    """A curtain along a line of x and z. `seaward` is any point the rock looks toward; a ring looks away from its middle."""
    line = np.asarray(line, float)
    if ring and np.linalg.norm(line[0] - line[-1]) > 1e-6:
        line = np.concatenate([line, line[:1]])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    n = max(int(round(d[-1] / cell)), 4)
    s = (np.arange(n) + .5) * d[-1] / n
    p = np.stack([np.interp(s, d, line[:, k]) for k in (0, 1)], 1)
    p = ndimage.gaussian_filter1d(p, smooth / cell, axis=0, mode="wrap" if ring else "nearest")
    t = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) if ring else np.gradient(p, axis=0)
    t = ndimage.gaussian_filter1d(t, smooth / cell, axis=0, mode="wrap" if ring else "nearest")
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    o = np.stack([-t[:, 1], t[:, 0]], 1)
    toward = p - p.mean(0) if ring else (np.asarray(seaward, float) - p if seaward is not None else o)
    if np.median((o * toward).sum(1)) < 0:
        o = -o
    return Face(p, o, cell, low, int(np.ceil((high - low) / cell)), ring)


def lay(f: Face, P: np.ndarray, err: np.ndarray, reach: float = 12.0) -> Face:
    """Fill a face's shape from points on the rock. In each cell the middle one counts, the surer ones more; the error is how
    far they lie apart, but never less than what the best of them can know."""
    from scipy.spatial import cKDTree
    d, i = cKDTree(f.path).query(P[:, [0, 2]], distance_upper_bound=reach * 1.5)
    ok = np.isfinite(d)
    P, err, i = P[ok], np.asarray(err)[ok], i[ok]
    v = P[:, [0, 2]] - f.path[i]
    o = (v * f.out[i]).sum(1)
    t = np.stack([f.out[:, 1], -f.out[:, 0]], 1)
    slide = np.abs((v * t[i]).sum(1))
    j = np.floor((P[:, 1] - f.y0) / f.cell).astype(int)
    ok = (np.abs(o) < reach) & (slide < 2 * f.cell) & (j >= 0) & (j < f.rows)
    o, i, j, w = o[ok], i[ok], j[ok], 1 / np.maximum(err[ok], .01) ** 2
    cell = j * len(f.path) + i
    order = np.lexsort((o, cell))
    cell, o, w = cell[order], o[order], w[order]
    ids, start = np.unique(cell, return_index=True)
    run = np.cumsum(w)
    base = np.r_[0, run][start]
    end = np.r_[start[1:], len(cell)]
    total = run[end - 1] - base
    mid = np.minimum(np.searchsorted(run, base + total / 2), len(o) - 1)
    m = o[mid]
    far = np.abs(o - np.repeat(m, end - start))
    spread = np.add.reduceat(far * w, start) / total
    f.stand = np.full(f.shape, np.nan, np.float32)
    f.error = np.full(f.shape, np.nan, np.float32)
    f.stand.flat[ids] = m
    f.error.flat[ids] = np.hypot(spread, np.sqrt(1 / np.maximum.reduceat(w, start)))
    return f


def mend(f: Face, gap: float = .3) -> Face:
    """Take away lone spikes and close holes up to about `gap` metres."""
    b, _ = f.blur(f.stand, 1.0)
    off = np.abs(f.stand - b)
    lim = 4 * np.nanmedian(off) + .3
    f.stand[off > lim] = np.nan
    seen = np.isfinite(f.stand)
    size = f.cell * .8
    while size <= gap:
        for a in (f.stand, f.error):
            b, w = f.blur(a, size * 1.6, size)
            hole = ~np.isfinite(a) & (w > .15)
            a[hole] = b[hole]
        size *= 1.7
    f.data["direct"] = seen
    return f


def look(f: Face, s: Shot, im: np.ndarray, others: np.ndarray | None = None, slack: float = 1.0) -> tuple[np.ndarray, np.ndarray]:
    """A photo (linear, any number of channels) laid on the face, and how well each cell was seen: 0 not at all, 1 squarely
    and at least as fine as the cells. Cells behind other rock do not count; `others` are more points that can stand in the way."""
    P = f.points()
    known = np.isfinite(f.stand)
    u, v, z = s.see(P)
    H, W = im.shape[:2]
    ok = known & (z > 0) & (u > 1) & (u < W - 2) & (v > 1) & (v < H - 2)
    to = s.eye - P
    far = np.linalg.norm(to, axis=-1)
    n = f.data.get("normals")
    if n is None:
        n = f.data["normals"] = f.normals()
    face = np.clip((n * to).sum(-1) / far, 0, 1)
    ok &= face > .08
    # what is in front: a coarse picture of distances
    q = max(4, int(np.ceil(1.5 * f.cell * s.f / max(np.median(far[known]) if known.any() else 1, 1))))
    z0 = np.full((H // q + 2, W // q + 2), np.inf)
    for U, V, Z in ((u[known], v[known], z[known]), *(() if others is None else (s.see(others),))):
        k = (Z > 0) & (U > 0) & (U < W) & (V > 0) & (V < H)
        np.minimum.at(z0, ((V[k] / q).astype(int), (U[k] / q).astype(int)), Z[k])
    r, c = np.nonzero(ok)
    ok[r, c] = z[r, c] < z0[(v[r, c] / q).astype(int), (u[r, c] / q).astype(int)] + slack + 3 * f.cell / np.maximum(face[r, c], .1)
    grain = far / s.f / np.maximum(face, .1)  # metres of rock to a pixel
    k = max(0, int(np.log2(max(f.cell / max(np.median(far[known]) / s.f, 1e-6), 1)) + .5)) if known.any() else 0
    import cv2
    a = im if k == 0 else cv2.resize(im, None, fx=2.0 ** -k, fy=2.0 ** -k, interpolation=cv2.INTER_AREA)
    a = a[..., None] if a.ndim == 2 else a
    out = np.zeros((*f.shape, a.shape[2]), np.float32)
    at = [(v[ok] + .5) / 2 ** k - .5, (u[ok] + .5) / 2 ** k - .5]
    for b in range(a.shape[2]):
        out[..., b][ok] = ndimage.map_coordinates(a[..., b], at, order=1, mode="nearest")
    return out, np.where(ok, np.clip((face - .08) / .4, 0, 1) * np.clip(f.cell / grain, 0, 1), 0).astype(np.float32)


def agree(seen: list[tuple[np.ndarray, np.ndarray]], turns: int = 12, most: int = 60000, seed: int = 0):
    """The colour many photos have in common. Each photo is allowed its own brightness, tint and contrast in each channel; the
    contrasts multiply to one over all photos, so what comes out is as strong as the photos are on the whole.

    `seen` holds (linear colour, how well seen) of each photo on one face. Returns the colour, how many photos each cell rests
    on, how far they differ (in natural logarithms) and each photo's own (gain, contrast)."""
    n = len(seen)
    H, W = seen[0][1].shape
    count = np.sum([w > .05 for _, w in seen], 0)
    pick = np.flatnonzero(count >= min(2, n))
    if len(pick) == 0:
        pick = np.flatnonzero(count)
    rng = np.random.default_rng(seed)
    pick = rng.choice(pick, min(most, len(pick)), replace=False)
    L = np.stack([np.log(np.clip(c.reshape(-1, 3)[pick], 2e-3, 1)) for c, _ in seen])  # photo, cell, channel
    w = np.stack([w.reshape(-1)[pick] for _, w in seen])
    bright = np.stack([c.reshape(-1, 3)[pick].max(-1) for c, _ in seen])
    w = np.where(bright > .97, 0, w)[..., None]  # burnt out says nothing
    g, k = np.zeros((n, 1, 3)), np.ones((n, 1, 3))
    for _ in range(turns):
        A = (L - g) / k
        m = _middle(A, np.broadcast_to(w, A.shape))
        r = 1 / (1 + ((A - m) / .25) ** 2)
        W_ = w * r * np.isfinite(m)
        m0 = np.nan_to_num(m)
        s = np.maximum(W_.sum(1, keepdims=True), 1e-9)
        cm, cl = (W_ * m0).sum(1, keepdims=True) / s, (W_ * L).sum(1, keepdims=True) / s
        var = (W_ * (m0 - cm) ** 2).sum(1, keepdims=True) / s
        cov = (W_ * (m0 - cm) * (L - cl)).sum(1, keepdims=True) / s
        k = np.clip((cov + .02) / (var + .02), .4, 2.5)
        k /= np.exp(np.log(k).mean(0, keepdims=True))
        g = cl - k * cm
        g -= g.mean(0, keepdims=True)
    A = np.stack([(np.log(np.clip(c, 2e-3, 1)) - g[i]) / k[i] for i, (c, _) in enumerate(seen)]).astype(np.float32)
    w = np.stack([np.where(c.max(-1) > .97, 0, w) for c, w in seen])
    m = _middle(A.reshape(n, -1, 3), np.broadcast_to(w.reshape(n, -1, 1), (n, H * W, 3))).reshape(H, W, 3)
    apart = np.abs(A - m[None]).mean(-1)
    apart = np.where(w > .05, apart, 0).sum(0) / np.maximum((w > .05).sum(0), 1)
    # fine detail from the photos that saw it best and agree, not from the average, which blurs
    fit = w * w * np.exp(-(np.abs(A - m[None]).mean(-1) / .3) ** 2)
    top = np.exp(np.where(fit.sum(0)[..., None] > 1e-6, (A * fit[..., None]).sum(0) / np.maximum(fit.sum(0), 1e-6)[..., None], m))
    return np.nan_to_num(top), (w > .05).sum(0), apart, list(zip(g[:, 0], k[:, 0]))


def _middle(a: np.ndarray, w: np.ndarray) -> np.ndarray:
    """The weighted middle over the first axis; NaN where nothing has weight."""
    o = np.argsort(a, 0)
    a, w = np.take_along_axis(a, o, 0), np.take_along_axis(w, o, 0)
    c = np.cumsum(w, 0)
    i = np.argmax(c >= c[-1:] / 2, 0)
    m = np.take_along_axis(a, i[None], 0)[0]
    return np.where(c[-1] > 0, m, np.nan)


def by_height(f: Face, colour: np.ndarray, sure: np.ndarray, step: float = .5) -> np.ndarray:
    """The rock's colour bed by bed: the middle of each `step` metres of height, NaN where too little is known."""
    r = max(1, int(round(step / f.cell)))
    out = np.full((int(np.ceil(f.rows / r)), 3), np.nan, np.float32)
    for i in range(len(out)):
        k = sure[i * r:i * r + r] > .4
        if k.sum() > 40:
            out[i] = np.median(colour[i * r:i * r + r][k], 0)
    return out


def green(colour: np.ndarray, sure: np.ndarray) -> np.ndarray:
    """Where plants grow on the rock."""
    m = (sure > .05) & (colour[..., 1] > colour[..., 0] * .97) & (colour[..., 2] < colour[..., 1] * .88)
    return ndimage.binary_dilation(ndimage.binary_opening(m, iterations=1), iterations=2) & (sure > 0)


def save(f: Face, file, colour: np.ndarray, sure: np.ndarray, credit: list[dict], origin: tuple[float, float, float], **more) -> None:
    """One wall in one file, in metres east and south of `origin` (latitude, longitude, height of 0). Row 0 is the lowest."""
    import json
    plant = green(colour, sure)
    known = np.isfinite(f.stand)
    np.savez_compressed(file, reflectance=colour.astype(np.float16), sure=(np.clip(sure, 0, 1) * 255).astype(np.uint8), plant=plant,
                        offset=np.where(known, f.stand, np.nan).astype(np.float16), error_m=f.error.astype(np.float16), cell=f.cell, s0=0.0, y0=f.y0, ring=f.ring,
                        path_east_m=f.path[:, 0], path_south_m=f.path[:, 1], normal_east=f.out[:, 0], normal_south=f.out[:, 1], origin=np.array(origin, float),
                        color_by_height=by_height(f, colour, np.where(plant, 0, sure)), color_height0=f.y0, color_step=.5, credit=json.dumps(credit), **more)
