"""The lie of the land finer than its mesh. Ground a mile off is drawn with a point every eight metres and a mountain behind it
with one every thirty, but many surveys know both far better. What they know goes along as pictures of which way the
ground faces and how much sky it sees, so that light falls on gullies and ledges the mesh has no points for.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from . import dress, geo, surface
from .raster import Grid


def ahead(mid: float, look: float | None) -> Grid:
    """Where the mountains in the picture are: sixteen kilometres square, most of it past the middle ring."""
    half, step = mid * 2, 32.0
    lean = 0 if look is None else half * .6
    a = np.radians(look or 0)
    return Grid(half, 2048, float(round(np.sin(a) * lean / step) * step), float(-round(np.cos(a) * lean / step) * step))


def stage(h: np.ndarray | None, near: Grid, mid: float, look: float | None) -> tuple[float, float]:
    """Where the finer sheet that cliffs are cut from should lie, half as wide as the middle ring and always with the near ring on it: ahead of the lens,
    and shifted to take in the great walls there. `h` is a quick look at the ground of the middle ring."""
    step = mid / 512
    lean = 0 if look is None else mid * .34
    a = np.radians(look or 0)
    x0, z0 = np.sin(a) * lean, -np.cos(a) * lean
    snap = lambda x, z: (float(round(x / step) * step), float(round(z / step) * step))
    if h is None:
        return snap(x0, z0)
    n = h.shape[0]
    cell = 2 * mid / n
    x, z = Grid(mid, n).centres()
    gy, gx = np.gradient(h, cell)
    s = np.hypot(gx, gy)
    wall = np.clip((s - .9) / .5, 0, 1) * s  # so much face to a cell
    d = np.hypot(x, z)
    if look is not None:
        off = np.abs((np.degrees(np.arctan2(x, -z)) - look + 180) % 360 - 180)
        wall *= .1 + .9 * np.clip((60 - off) / 25, 0, 1)
    wall /= 1 + (d / mid) ** 2
    sums = np.pad(wall.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    k, most, best = n // 2, mid / 2 - near.half, None  # the sheet is half the ring, in cells of h
    for j in range(0, n - k + 1, 2):
        for i in range(0, n - k + 1, 2):
            cx, cz = (i + k / 2) * cell - mid, (j + k / 2) * cell - mid
            if abs(cx - near.cx) > most or abs(cz - near.cz) > most:
                continue
            got = sums[j + k, i + k] - sums[j, i + k] - sums[j + k, i] + sums[j, i]
            score = got - (.12 * wall.sum() + 20) * np.hypot(cx - x0, cz - z0) / mid  # not for a trifle
            if best is None or score > best[0]:
                best = score, cx, cz
    return snap(best[1], best[2])


def seat(g: Grid, dem, sat, e0: float) -> dict:
    x, z = g.centres()
    return dict(grid=g, ground=(dem.height - e0 - geo.drop(x * x + z * z)).astype(np.float32), native=dem.native, sat=sat)


def heights(v: np.ndarray, h: np.ndarray, on: np.ndarray, cell: float, side: float = 2048, bin_: float = 6) -> np.ndarray:
    """What `v` (rows, columns, values) usually is at each point's height, going by the slopes `on` within a kilometre or so.
    Beds lie flat for miles, so what a satellite smears over ten metres of map is sharp again once it is read by height."""
    n, k = h.shape[0], max(8, int(side / cell / 2))
    out, w = np.zeros(v.shape, np.float32), np.full(h.shape, 1e-4, np.float32)
    ramp = np.sin((np.arange(2 * k) + .5) / (2 * k) * np.pi) ** 2
    for j in range(-k, n, k):
        for i in range(-k, n, k):
            a, b = slice(max(j, 0), min(j + 2 * k, n)), slice(max(i, 0), min(i + 2 * k, n))
            m = on[a, b]
            if m.mean() < .15:
                continue
            y = h[a, b]
            lo = float(y.min())
            q = ((y - lo) / bin_).astype(int)
            c = ndimage.gaussian_filter1d(np.bincount(q[m], minlength=q.max() + 1).astype(np.float32), 1) + 1e-3
            f = np.outer(ramp[a.start - j:a.stop - j], ramp[b.start - i:b.stop - i]).astype(np.float32)
            at = (y - lo) / bin_ - .5
            for d in range(v.shape[2]):
                p = ndimage.gaussian_filter1d(np.bincount(q[m], v[a, b, d][m], q.max() + 1), 1) / c
                out[a, b, d] += f * np.interp(at, np.arange(len(p)), p)
            w[a, b] += f * (c[q] > 20)
    out /= np.maximum(w, 1e-4)[..., None]
    return np.where((w > .02)[..., None], out, v)


def slopes(h: np.ndarray, cell: float) -> tuple[np.ndarray, np.ndarray]:
    """How steep the ground is next to its surroundings, and where it is a mountainside at all."""
    gy, gx = np.gradient(ndimage.gaussian_filter(h, 1), cell)
    s = np.arctan(np.hypot(gx, gy))
    broad = ndimage.gaussian_filter(s, 150 / cell)
    return s - broad, (broad > .35) & (broad < 1.3)


def layered(h: np.ndarray, cell: float) -> float | None:
    """Whether the land is built of flat beds, 0 to 1: hard ones make cliffs and soft ones make benches, at one height for miles.
    So how much of the slope can be told from the height alone? Granite and folded rock give about a fifth, the Grand Canyon half."""
    d, on = slopes(h, cell)
    k, got = int(1024 / cell), []
    for j in range(0, h.shape[0], k):
        for i in range(0, h.shape[1], k):
            m = on[j:j + k, i:i + k]
            if m.mean() < .3:
                continue
            y, v = h[j:j + k, i:i + k][m], d[j:j + k, i:i + k][m]
            q = ((y - y.min()) / 8).astype(int)
            n = np.bincount(q)
            mean = np.bincount(q, v) / np.maximum(n, 1)
            got.append(float((n * (mean - v.mean()) ** 2)[n > 30].sum() / max(((v - v.mean()) ** 2).sum(), 1e-6)))
    return float(np.clip((np.median(got) - .24) / .16, 0, 1)) if len(got) > 1 else None


def bands(w, c: np.ndarray, h: np.ndarray, cell: float) -> np.ndarray:
    """The colours of beds, sharp along the lines where the ground cuts them."""
    b = w.data.get("layered") or 0
    if b < .2:
        return c
    _, on = slopes(h, cell)
    own = heights(np.log(np.maximum(c, .01)), h, on, cell)
    sharp = own - np.stack([ndimage.gaussian_filter(own[..., k], 22 / cell) for k in range(3)], -1)
    return np.clip(c * np.exp(1.6 * b * sharp * ndimage.gaussian_filter(on.astype(np.float32), 40 / cell)[..., None]), .01, .92)


def _picture(h: np.ndarray, cell: float) -> np.ndarray:
    """Three grey squares one under another: how far the ground leans to x, to z, and how much of the sky it sees."""
    gy, gx = np.gradient(h, cell)
    up = 1 / np.sqrt(1 + gx * gx + gy * gy)
    q = np.concatenate([.5 - .5 * gx * up, .5 - .5 * gy * up, surface.sky_view(h, cell, 30 * cell, 8)])
    return np.clip(q * 255 + .5, 0, 255).astype(np.uint8)


def _colour(w, a: dict) -> np.ndarray | None:
    """The satellite's own ten metres for the far ring's colours, which are stored at thirty."""
    g, o = a["grid"], w.grids[2]
    if a["sat"] is None or w.data["sats"][2] is None:
        return None
    x, z = g.centres()
    told = dress.dress(w.data["colours"][2], w.data["classes"][2], dress.tints(w.data.get("seen", {}), w.data.get("witness")))
    j, i = (np.clip(np.rint(q).astype(int), 0, o.n - 1) for q in o.rc(x, z))
    s = surface.relight(a["sat"], w.data["classes"][2][j, i], a["ground"], g.cell)
    c = np.stack([o.sample(told[..., b], x, z) for b in range(3)], -1)
    soft = lambda q: ndimage.gaussian_filter(q, (12, 12, 0))
    return bands(w, np.clip(s * np.clip(soft(c) / np.maximum(soft(s), .004), .3, 3), .01, .92), a["ground"], g.cell)


def paint(w, out) -> str | None:
    from .bundle import srgb8
    c = _colour(w, w.data["ahead"]) if w.data.get("ahead") else None
    return None if c is None else out.image("colour_far", srgb8(c), 84)


def pack(w, out) -> list[dict]:
    """The bundle's `reliefs`, finest first: only where the survey has more to say than the ring under it."""
    got = []
    for name, a, ring in (("near", w.data.get("sheet"), 1), ("far", w.data.get("ahead"), 2)):
        if a is None:
            continue
        g, native = a["grid"], float(np.median(a["native"]))
        fine = native < .75 * w.grids[ring].cell
        c = paint(w, out) if ring == 2 else None
        if fine or c:
            got.append(dict(ring=ring, half=g.half, cx=g.cx, cz=g.cz, cell=g.cell, native=round(native, 1), lie=out.image(f"lie_{name}", _picture(a["ground"], g.cell), 72) if fine else None,
                            colour=c))
    return got
