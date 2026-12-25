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
from . import nd as ndimage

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


def settle(line: np.ndarray, low: float, high: float, P: np.ndarray, err: np.ndarray, reach: float = 12.0, round: float = 3.0,
           turns: int = 3, cell: float = .15) -> np.ndarray:
    """A ring moved to the middle of what was measured, and rounded (`round` metres). A survey draws a stack's foot with sharp
    corners; at a sharp corner a whole wedge of rock would share one column of the face, and stand out as a stripe."""
    import cv2
    for _ in range(turns):
        f = lay(hang(line, cell, low, high, ring=True), P, err, reach)
        s = np.where(f.error < .6, f.stand, np.nan)[int(f.rows * .3):int(f.rows * .8)]
        known = np.isfinite(s).sum(0) > 3
        if known.mean() < .1:
            return line
        s = np.where(known, np.nanmedian(np.where(known, s, 0), 0), np.nan)
        at = np.arange(len(s))
        s = np.interp(at, at[known], s[known], period=len(s)).astype(np.float32)
        s = cv2.medianBlur(np.tile(s, 3)[None], 5)[0][len(s):2 * len(s)]
        p = f.path + f.out * ndimage.gaussian_filter1d(s, round / 2 / cell, mode="wrap")[:, None]
        line = ndimage.gaussian_filter1d(p, round / cell, axis=0, mode="wrap")[::4]
    return line


def drape(f: Face, h: np.ndarray, x: np.ndarray, z: np.ndarray, reach: float = 60.0) -> Face:
    """Fill a face's shape from a survey seen from above: at each height, the outermost ground that high. For walls that no
    two photos can measure, or not as well as the survey does. Where the survey never reaches a height, nothing is known."""
    cell = float(x[1] - x[0])
    o = np.arange(reach, -reach - 1e-9, -cell / 2)  # from the outside in
    q = f.path[None] + f.out[None] * o[:, None, None]
    prof = ndimage.map_coordinates(h, [(q[..., 1] - z[0]) / cell, (q[..., 0] - x[0]) / cell], order=1, mode="nearest")
    top = np.maximum.accumulate(prof, 0)
    y = f.y0 + (np.arange(f.rows) + .5) * f.cell
    f.stand = np.full(f.shape, np.nan, np.float32)
    for j in range(len(f.path)):
        i = np.searchsorted(top[:, j], y)  # the first step in that is as high as y
        ok = (i > 0) & (i < len(o))
        a, b = top[i[ok] - 1, j], top[i[ok], j]
        f.stand[ok, j] = o[i[ok] - 1] - cell / 2 * (y[ok] - a) / np.maximum(b - a, 1e-6)
    f.error = np.where(np.isfinite(f.stand), cell, np.nan).astype(np.float32)
    return f


def bridge(f: Face, rough: np.ndarray, reach: float = 8.0, size: float = 3.0) -> Face:
    """Close what is still open, up to `reach` metres from rock that was measured, with a rougher shape (see `drape`) moved
    to meet the measured rock at its edge. The error says how much of it is a guess."""
    seen = np.isfinite(f.stand)
    if not seen.any():
        return f
    both = seen & np.isfinite(rough)
    b, _ = f.blur(np.where(both, f.stand - np.nan_to_num(rough), np.nan), size)
    pad = f.stand.shape[1] // 2 if f.ring else 0
    wide = np.concatenate([seen[:, -pad:], seen, seen[:, :pad]], 1) if pad else seen
    far = ndimage.distance_transform_edt(~wide) * f.cell
    far = far[:, pad:pad + seen.shape[1]]
    _, w = f.blur(np.where(both, 0, np.nan), size)
    hole = ~seen & np.isfinite(rough) & (far < reach) & (w > 1e-3)
    f.stand = np.where(hole, rough + b, f.stand).astype(np.float32)
    f.error = np.where(hole, .3 + far * .15, f.error).astype(np.float32)
    f.data["direct"] = f.data.get("direct", seen) & ~hole
    return f


def mend(f: Face, gap: float = .3, least: float = 0.0) -> Face:
    """Take away lone spikes, and patches under `least` square metres; close holes up to about `gap` metres."""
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
    if least:
        wide = np.concatenate([f.stand, f.stand], 1) if f.ring else f.stand  # a patch may cross the seam
        name, n = ndimage.label(np.isfinite(wide))
        big = np.r_[False, np.bincount(name.ravel())[1:] * f.cell ** 2 >= least][name]
        big = big[:, :f.stand.shape[1]] | big[:, -f.stand.shape[1]:]
        f.stand[~big], f.error[~big] = np.nan, np.nan
    f.data["direct"] = seen
    return f


def look(f: Face, s: Shot, im: np.ndarray, others: np.ndarray | None = None, slack: float = 2.5) -> tuple[np.ndarray, np.ndarray]:
    """A photo (linear, any number of channels) laid on the face, and how well each cell was seen: 0 not at all, 1 squarely
    and at least as fine as the cells. Cells behind other rock do not count; `others` are more points that can stand in the way."""
    known = np.isfinite(f.stand)
    P = f.points()[known]
    H, W = im.shape[:2]

    def full(a, rest=0.0):
        b = np.full(f.shape, rest, np.float32)
        b[known] = a
        return b
    u, v, z = s.see(P)
    ok = np.zeros(f.shape, bool)
    ok[known] = (z > 0) & (u > 1) & (u < W - 2) & (v > 1) & (v < H - 2)
    to = s.eye - P
    far = np.linalg.norm(to, axis=-1)
    u, v, z = (full(np.clip(a, -1e6, 1e6), -1) for a in (u, v, z))
    n = f.data.get("normals")
    if n is None:
        n = f.data["normals"] = f.normals()
    face = full(np.clip((n[known] * to).sum(-1) / far, 0, 1))
    far = full(far, 1.0)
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


def behind(f: Face, eye: np.ndarray, h: np.ndarray, x: np.ndarray, z: np.ndarray, near: float = 6.0, slack: float = .5, every: float = 1.0) -> np.ndarray:
    """Cells the ground itself hides from someone at `eye`: the brow of a lookout covers the foot of the cliff across."""
    n = max(1, int(round(every / f.cell)))
    P = f.points()[::n, ::n]
    cell = float(x[1] - x[0])
    far = np.linalg.norm(P - eye, axis=-1).max()
    t = np.linspace(0, 1, int(min(far / max(cell, 1), 400)) + 2)[1:-1]
    worst = np.full(P.shape[:2], -np.inf)
    for a in t:
        q = eye + (P - eye) * a
        gone = np.linalg.norm(P - eye, axis=-1)
        ok = (gone * a > near) & (gone * (1 - a) > 8)  # not the railing he leans on, nor the cliff itself
        g = ndimage.map_coordinates(h, [(q[..., 2] - z[0]) / cell, (q[..., 0] - x[0]) / cell], order=1, mode="nearest")
        worst = np.maximum(worst, np.where(ok, g - q[..., 1], -np.inf))
    hid = worst > -slack
    i, j = np.minimum(np.arange(f.rows) // n, hid.shape[0] - 1), np.minimum(np.arange(len(f.path)) // n, hid.shape[1] - 1)
    return ndimage.binary_dilation(hid, iterations=1)[np.ix_(i, j)]


def agree(seen: list[tuple[np.ndarray, np.ndarray]], turns: int = 10, most: int = 30000, seed: int = 0):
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
        m0 = np.nan_to_num(m)
        W_ = w * np.isfinite(m) / (1 + ((A - m0) / .25) ** 2)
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
    m = np.full((H, W, 3), np.nan, np.float32)
    some = (w > 0).any(0)
    m[some] = _middle(A[:, some], np.broadcast_to(w[:, some][..., None], (n, int(some.sum()), 3)))
    apart = np.abs(A - m[None]).mean(-1)
    apart = np.where(w > .05, apart, 0).sum(0) / np.maximum((w > .05).sum(0), 1)
    # fine detail from the photos that saw it best and agree, not from the average, which blurs
    fit = (w / np.maximum(w.max(0), 1e-6)) ** 6 * w * np.exp(-(np.abs(A - m[None]).mean(-1) / .3) ** 2)
    # and each photo fades out toward the edge of what it saw, or its outline would stand on the rock like a stamp
    fit = fit * np.stack([_inward(q > .05, 10) for q in w])
    top = np.exp(np.where(fit.sum(0)[..., None] > 1e-6, (A * fit[..., None]).sum(0) / np.maximum(fit.sum(0), 1e-6)[..., None], m))
    return np.nan_to_num(top), (w > .05).sum(0), apart, list(zip(g[:, 0], k[:, 0]))


def nudge(f: Face, seen: list[tuple[np.ndarray, np.ndarray]], like: np.ndarray, looks: list, most: float = .8) -> tuple[list, list[float]]:
    """Slide each photo along the rock until its cracks lie on everyone else's. No camera is known to the last pixel, and a
    crack drawn twice is a blur. Returns the photos and how far each had to go, in metres; `most` is as far as it may."""
    import cv2

    def marks(a, have):
        a = np.where(have, a, 0).astype(np.float32)
        g = [cv2.GaussianBlur(have.astype(np.float32), (0, 0), 12), cv2.GaussianBlur(a, (0, 0), 12)]
        low = g[1] / np.maximum(g[0], 1e-3)
        return np.clip(128 + 220 * np.where(have, a - low, 0), 0, 255).astype(np.uint8)
    pad = min(64, len(f.path) // 4) if f.ring else 0

    def wide(a):
        return np.concatenate([a[:, -pad:], a, a[:, :pad]], 1) if pad else a
    lum = np.log(np.maximum(like.mean(-1), 2e-3))
    flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow.setFinestScale(1)
    out, moved = [], []
    for (c, w), (g, k) in zip(seen, looks):
        have = w > .05
        if have.sum() < 400:
            out.append((c, w)), moved.append(0.0)
            continue
        own = (np.log(np.clip(c, 2e-3, 1)) - g) / k
        both = wide(have & (like.max(-1) > 0))
        a, b = marks(wide(lum), both), marks(wide(own.mean(-1)), both)
        d = flow.calc(a, b, None)
        m = both.astype(np.float32)
        wt = np.maximum(cv2.GaussianBlur(m, (0, 0), 8), 1e-3)
        d = np.dstack([cv2.GaussianBlur(d[..., i] * m, (0, 0), 8) / wt for i in (0, 1)])
        far = np.linalg.norm(d, axis=-1) * f.cell
        H, W = both.shape
        x, y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
        mx, my = x + d[..., 0].astype(np.float32), y + d[..., 1].astype(np.float32)
        cc = cv2.remap(wide(c), mx, my, cv2.INTER_LINEAR)
        ww = cv2.remap(np.where(wide(have), wide(w), 0).astype(np.float32), mx, my, cv2.INTER_LINEAR)
        hh = cv2.remap(wide(have).astype(np.float32), mx, my, cv2.INTER_LINEAR)
        ww = np.where((hh > .99) & (far < most), ww, 0)
        cut = slice(pad, W - pad) if pad else slice(None)
        out.append((cc[:, cut], ww[:, cut]))
        moved.append(float(np.median(far[both])) if both.any() else 0.0)
    return out, moved


def steady(f: Face, seen: list[tuple[np.ndarray, np.ndarray]], looks: list, broad: float = 30.0, off: float = .4) -> tuple[list, np.ndarray]:
    """Take out what belongs to one photo and not to the rock: a patch of evening sun or a passing cloud, and branches,
    railings and people that stand in front. Each photo's broad light is bent to what most photos say; where a photo
    still differs by more than `off` (natural logarithms) from at least two others that agree, it is not believed.
    `broad` is in metres. Returns the photos and, for each, the share of its cells that was dropped."""
    import cv2
    n = len(seen)
    if n < 3:
        return seen, np.zeros(n)
    H, W = seen[0][1].shape
    q = max(1, min(4, min(H, W) // 64))  # judged on a coarser grid
    size = (W // q, H // q)

    def small(a):
        return cv2.resize(a.astype(np.float32), size, interpolation=cv2.INTER_AREA)

    def soft(a, m, by):
        b = cv2.GaussianBlur(m, (0, 0), by)
        return cv2.GaussianBlur(a * (m[..., None] if a.ndim == 3 else m), (0, 0), by) / np.maximum(b if a.ndim == 2 else b[..., None], 1e-3)
    have = np.stack([small(w > .05) > .6 for _, w in seen]).astype(np.float32)
    own = np.stack([small((np.log(np.clip(c, 2e-3, 1)) - g) / k) for (c, _), (g, k) in zip(seen, looks)])
    wide = max(broad / f.cell / q, 1.0)
    drop = np.zeros(have.shape, bool)
    bend = np.zeros_like(own)
    for _ in range(3):
        m = have * ~drop
        mid = np.nan_to_num(_middle(own - bend, np.broadcast_to(m[..., None], own.shape).copy()))
        for i in range(n):
            bend[i] = soft(own[i] - mid, m[i], wide)
        gap = np.stack([soft((own[i] - bend[i] - mid).mean(-1), have[i], 1.0) for i in range(n)])
        fair = ((np.abs(gap) < off * .6) * have).sum(0)
        drop = (np.abs(gap) > off) & (fair >= 2) & (have > 0)
    out = []
    for i, ((c, w), (g, k)) in enumerate(zip(seen, looks)):
        b = cv2.resize(bend[i], (W, H), interpolation=cv2.INTER_LINEAR)
        d = cv2.dilate(drop[i].astype(np.uint8), np.ones((3, 3), np.uint8))
        d = cv2.resize(d, (W, H), interpolation=cv2.INTER_NEAREST) > 0
        out.append(((c * np.exp(-b * k)).astype(np.float32), np.where(d, 0, w)))
    return out, drop.sum((1, 2)) / np.maximum(have.sum((1, 2)), 1)


def hone(f: Face, shots: list[Shot], pics: list[np.ndarray], keep: list[np.ndarray] | None = None, fine: float = 4.0, start: float = 20.0, turns: int = 7,
         most: float = 30.0, pairs: int = 10, log=None) -> Face:
    """Sharpen a rough shape until the photos agree on it. Where the rock stands further out than the face says, two photos taken
    from different spots each show it slid along the face, one more than the other; that slide, read between them everywhere at
    once, is the missing depth. Against a laser scan of El Capitan three holiday photos from a kilometre away found the bays and
    pillars that a survey from the air knows nothing of.

    `keep` says, for each photo, which cells show rock (see `leafy`). Detail runs from `start` down to `fine` photo pixels. A
    camera that points a little wrong slides everything alike; that much is taken off first, so the broad shape stays the survey's."""
    import cv2
    from concurrent.futures import ThreadPoolExecutor
    first, known = f.stand.copy(), np.isfinite(f.stand)
    H, W = f.shape
    t = np.stack([-f.out[:, 1], f.out[:, 0]], 1)
    if np.median((np.gradient(f.path, axis=0) * t).sum(1)) < 0:
        t = -t
    v, u = np.mgrid[:H, :W].astype(np.float32)
    a, b = (u / W - .5).ravel(), (v / H - .5).ravel()
    plane = np.stack([np.ones(H * W, np.float32), a, b, a * a, b * b, a * b], 1)
    grain = [float(np.median(np.linalg.norm(f.path - s.eye[[0, 2]], axis=1)) / s.f) for s in shots]
    unit = max(float(np.median(grain)), f.cell)

    def G(q, s):
        return cv2.GaussianBlur(q.astype(np.float32), (0, 0), max(s / f.cell, .3))

    def view(i):
        c, w = look(f, shots[i], pics[i], slack=2.5 + unit * start)
        m = (w > .02) & (True if keep is None else keep[i])
        v_ = shots[i].eye - f.points()
        o = v_[..., 0] * f.out[None, :, 0] + v_[..., 2] * f.out[None, :, 1]
        o = np.maximum(o, .15 * np.linalg.norm(v_, axis=-1))
        lum, mf = np.log(np.clip(c.mean(-1), 2e-3, 1)), m.astype(np.float32)
        d = np.where(m, lum - G(np.where(m, lum, 0), 6 * unit) / np.maximum(G(mf, 6 * unit), 1e-3), 0)
        d = d / (np.sqrt(G(d * d, 12 * unit) / np.maximum(G(mf, 12 * unit), 1e-3)) + .03)
        return np.clip(128 + 45 * d, 0, 255).astype(np.uint8), m, (v_[..., 0] * t[None, :, 0] + v_[..., 2] * t[None, :, 1]) / o, v_[..., 1] / o

    def slide(two):
        (A, ma, ua, va), (B, mb, ub, vb) = two
        both = cv2.erode((ma & mb).astype(np.uint8), np.ones((3, 3), np.uint8), iterations=max(1, int(5 * unit / f.cell)))
        if both.sum() < 2000:
            return None
        flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        flow.setFinestScale(1)
        A, B = np.where(both > 0, A, 128).astype(np.uint8), np.where(both > 0, B, 128).astype(np.uint8)
        d, e = flow.calc(A, B, None), flow.calc(B, A, None)
        back = cv2.remap(e, u + d[..., 0], v + d[..., 1], cv2.INTER_LINEAR)
        ok = (both > 0) & (np.linalg.norm(d + back, axis=-1) * f.cell < .8 * unit)
        i = np.flatnonzero(ok.ravel())[::37]
        if len(i) < 50:
            return None
        r = []
        for k in (0, 1):  # what is alike over the whole face is the camera's
            q, w = d[..., k].ravel() * f.cell, np.ones(len(i))
            for _ in range(6):
                fit = np.linalg.lstsq(plane[i] * w[:, None], q[i] * w, rcond=None)[0]
                w = 1 / (1 + ((q[i] - plane[i] @ fit) / (.6 * unit)) ** 2)
            r.append((q - plane @ fit).reshape(H, W))
        left = np.hypot(*r)
        du, dv = np.clip(ub - ua, -1.5, 1.5), np.clip(vb - va, -1.5, 1.5)
        slant = np.maximum(np.abs(ua), np.abs(ub))
        w = (ok & (left < 10 * unit)) * np.clip(cv2.distanceTransform(both, cv2.DIST_L2, 3) * f.cell / (10 * unit), 0, 1) * np.clip(1.6 - slant, .05, 1)
        return -(r[0] * du + r[1] * dv) * w, (du * du + dv * dv) * w, float(np.median(left[ok]))
    use = None
    with ThreadPoolExecutor(4) as ex:
        for turn, s in enumerate(np.geomspace(start, fine, turns) * unit):
            f.data["normals"] = f.normals(2.5 * unit)
            seen = list(ex.map(view, range(len(shots))))
            if use is None:  # the pairs that share the most rock and look at it from the most different sides
                say = {}
                for i in range(len(shots)):
                    for j in range(i):
                        m = (seen[i][1] & seen[j][1])[::6, ::6]
                        d = [np.minimum(np.abs(seen[i][k][::6, ::6] - seen[j][k][::6, ::6]), .6) for k in (2, 3)]
                        say[j, i] = float((np.hypot(*d) * m).sum()) / max(grain[i], grain[j])
                use = [k for k in sorted(say, key=say.get, reverse=True)[:pairs] if say[k] > 0]
            got = [g for g in ex.map(slide, [(seen[i], seen[j]) for i, j in use]) if g]
            if not got:
                break
            n, w = G(sum(g[0] for g in got), s), G(sum(g[1] for g in got), s)
            step = np.where(known, n / (w + .006 * max(1, len(got) / 3)), 0) * (.8 if turn else 1)
            f.stand = np.where(known, first + np.clip(f.stand + step - first, -most, most), np.nan).astype(np.float32)
            f.data["honed"] = w
            if log:
                log(f"photos {np.median([g[2] for g in got]):.2f} m apart on the rock, moved it {np.median(np.abs(step[w > .02])) if (w > .02).any() else 0:.2f} m")
    return f


def leafy(f: Face, colour: np.ndarray, sure: np.ndarray, tall: float = .45, least: float = 1500.0) -> np.ndarray:
    """Trees that stand before a wall in one photo: green or nearly black, big, and rooted in its lower part (`tall`, a share of
    its height). What is under them is hidden as well."""
    import cv2
    m = sure > .02
    q = cv2.GaussianBlur(colour, (0, 0), 1.2)
    lum = q.mean(-1)
    up = m & (np.arange(f.rows)[:, None] > tall * f.rows)
    if not up.any():
        return np.zeros(m.shape, bool)
    usual = np.median(lum[up])
    k = m & (((q[..., 1] > np.maximum(q[..., 0], q[..., 2])) & (q[..., 2] < .9 * q[..., 1]) & (lum < usual)) | (lum < .13 * usual))
    k = cv2.morphologyEx(k.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, name, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(k, np.ones((9, 9), np.uint8)))
    big = np.zeros(n, bool)
    big[1:] = (st[1:, 4] * f.cell ** 2 > least) & (st[1:, 1] < tall * f.rows)
    k = big[name]
    top = np.where(k.any(0), f.rows - 1 - np.argmax(k[::-1], 0), -1)
    return k | (np.arange(f.rows)[:, None] <= top[None])


def calm(f: Face, along: float = 1.6, up: float = .06, step: float = .25, guide: float | None = None) -> Face:
    """Take the lumps off a shape matched from photos. A stereo match is noisy in patches as wide as its window, while ledges
    run level for metres: so depths are averaged far along the wall and hardly at all up it, and only with depths on the same
    side of a corner (`step` metres is where a corner begins). Which side a cell lies on is told from the rock `guide` metres
    around it; left out, that and the rest follow from how far the points in a cell lie apart: photos from far away need more."""
    import cv2
    ok = np.isfinite(f.stand)
    if not ok.any():
        return f
    if guide is None:
        rough = np.nanmedian(f.error[ok]) if getattr(f, "error", None) is not None and np.isfinite(f.error[ok]).any() else 0
        guide = float(np.clip(1.4 * (rough - .1), 0, .35))
        guide = guide if guide > .04 else 0
        up, step = max(up, guide / 2), max(step, guide * 1.5)
    pad = min(len(f.path) // 2, int(3 * along / f.cell)) if f.ring else 0

    def wide(a):
        return np.concatenate([a[:, -pad:], a, a[:, :pad]], 1) if pad else a
    o, k = wide(np.where(ok, f.stand, 0).astype(np.float32)), wide(ok)
    e = wide(np.nan_to_num(f.error, nan=1.0)) if getattr(f, "error", None) is not None else np.full(o.shape, .1)
    w = np.where(k, 1 / np.clip(e, .06, 1) ** 2 / 100, 0).astype(np.float32)

    def soft(a, x, y):
        return cv2.GaussianBlur(a, (0, 0), sigmaX=max(x / f.cell, .3), sigmaY=max(y / f.cell, .3))
    est = soft(o * w, 3, 3) / np.maximum(soft(w, 3, 3), 1e-6)
    for x, y, by, near in ((along * 1.5, up * 4, step * 4, guide * 1.5), (along, up, step, guide)):
        d = np.where(k, o - est, 0).astype(np.float32)  # what is left over, finer at every turn
        side = soft(d * w, near, near * .7) / np.maximum(soft(w, near, near * .7), 1e-6) if near else cv2.medianBlur(d, 5)
        lo, hi = np.percentile(d[k], [1, 99])
        levels = np.arange(lo - by, max(hi, lo + by) + 2 * by, by, np.float32)
        p = np.clip((np.where(k, side, 0) - levels[0]) / by, 0, len(levels) - 1.001)
        i = p.astype(int)
        top, low = np.zeros_like(o), np.zeros_like(o)
        for n, c in enumerate(levels):  # one depth at a time, so that a step in the rock is not averaged over
            share = np.where(i == n, 1 - (p - i), np.where(i == n - 1, p - i, 0)).astype(np.float32)
            if share.any():
                q = w * np.exp(-.5 * (((side if near else d) - c) / by) ** 2)
                top += share * soft(q * d, x, y)
                low += share * soft(q, x, y)
        est = np.where(k & (low > 1e-9), est + top / np.maximum(low, 1e-9), est).astype(np.float32)
    o = est
    o = o[:, pad:o.shape[1] - pad] if pad else o
    f.stand = np.where(ok, o, np.nan).astype(np.float32)
    return f


def from_light(colour: np.ndarray, sure: np.ndarray, cell: float, fine: float = 1.0, slope: float = -.75, hollow: float = .9,
               doubt: float = .3, limit: float = .3) -> tuple[np.ndarray, np.ndarray]:
    """The small relief that a photo shows by its light, in metres, and the shade that it explains (natural logarithms).

    Light on rock comes mostly from above, so the underside of a ledge is darker (`slope`: how much for a slope of one), and a
    pit sees less of the sky (`hollow`). Turned round, that gives the shape finer than `fine` metres, where matching photos
    gives none. What changes in hue as well is a stain and is left out. This is an estimate, never a measurement."""
    import cv2
    m = (sure > 0).astype(np.float32)
    ok = m > 0
    if ok.sum() < 100:
        return np.zeros(m.shape, np.float32), np.zeros(m.shape, np.float32)

    def broad(a, s):
        return cv2.GaussianBlur(np.where(ok, a, 0).astype(np.float32), (0, 0), s) / np.maximum(cv2.GaussianBlur(m, (0, 0), s), 1e-3)
    lg = np.log(np.clip(colour, 2e-3, 1))
    s = fine / 2.355 / cell
    d, r = (np.where(ok, a - broad(a, s), 0) for a in (lg.mean(-1), lg[..., 0] - lg[..., 2]))
    d = np.clip(d - (d[ok] * r[ok]).sum() / max((r[ok] ** 2).sum(), 1e-6) * r, -.8, .5)
    near = cv2.GaussianBlur(m, (0, 0), 2)  # an unseen spot is given its neighbours' tone, not a step
    d = np.where(ok, d, cv2.GaussianBlur(d.astype(np.float32), (0, 0), 2) / np.maximum(near, .05))
    D = np.pad(d, 32, mode="reflect")
    F = np.fft.rfft2(D)
    wy, wx = 2 * np.pi * np.fft.fftfreq(D.shape[0], cell)[:, None], 2 * np.pi * np.fft.rfftfreq(D.shape[1], cell)[None]
    w = np.hypot(wx, wy)
    G = 1j * slope * wy + hollow * w
    back = np.conj(G) / (np.abs(G) ** 2 + (doubt * np.maximum(w, 1)) ** 2)
    h, shade = (np.fft.irfft2(F * q, D.shape)[32:-32, 32:-32].astype(np.float32) for q in (back, back * G))
    h = np.where(ok, h - broad(h, s), 0) * _inward(ok, max(3, .25 / cell))
    return (limit * np.tanh(h / limit)).astype(np.float32), np.where(ok, shade, 0).astype(np.float32)


def _inward(m: np.ndarray, cells: float) -> np.ndarray:
    """From nearly nothing at the edge of a mask up to one, `cells` further in. Pinholes do not count as an edge."""
    import cv2
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    d = np.clip(cv2.distanceTransform(m, cv2.DIST_L2, 3) / cells, 0, 1)
    return np.maximum(d * d * (3 - 2 * d), 1e-3).astype(np.float32)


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


def firm(sure: np.ndarray, cell: float, least: float = .22, size: float = .15) -> np.ndarray:
    """`sure` without its ragged rims. Round every spot that a branch or a railing hid from most photos, one or two stragglers
    still show it, each in its own tint; that rim is as good as unseen, and is better closed from the rock beside it."""
    import cv2
    k = max(size / cell, .5)
    good = cv2.GaussianBlur((sure > least).astype(np.float32), (0, 0), k) > .6
    good = cv2.morphologyEx(good.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(k) + 1,) * 2)) > 0
    return np.where(good, np.maximum(sure, least), 0).astype(np.float32)


def bluer(colour: np.ndarray, sure: np.ndarray, by: float = .7) -> np.ndarray:
    """Where sea or sky got onto the edge of a rock: far bluer than the rock itself, and as much blue as red. Grey clay is neither."""
    q = np.log(np.maximum(colour[..., 2], 2e-3) / np.maximum(colour[..., 0], 2e-3))
    known = sure > .3
    if known.sum() < 50:
        return np.zeros(sure.shape, bool)
    size = 7
    q = ndimage.median_filter(np.where(sure > 0, q, np.median(q[known])), 5)
    return ndimage.binary_dilation(q > max(np.median(q[known]) + by, -.1), iterations=size) & (sure > 0)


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
