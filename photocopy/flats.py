"""The open flats of a river as an old photo has them.

A river turns its bed over every few dozen years. Where a wood stands today, or last year's flood has left bare earth, there may have been
stones then with a bush here and there. The bushes and the trees are put where the photo has them (stipple.py, unfold.py); this is what they
stand on: pale stones where the photo is pale, low growth where it is dark."""

from __future__ import annotations

import cv2
import numpy as np
from . import nd as ndimage

from . import channel, surface

NEAREST, FARTHEST = 60.0, 1200.0  # metres from the lens: closer by the photo's own ground is told finer (tread.py)
AFAR = 2400.0  # and how far off a bare bluff is still told, on the coarser ground out there
HIGH, WIDE = 3.0, 260.0  # metres over the water and away from it, as far as floods still turn the stones over
LEANS, BLUFF = .38, ":bluff"  # how steep a slope is a bluff
PALE = .31  # what dry silt and gravel on such a slope give back of the light
OPEN = .45  # how much of a wood may show at most (unfold.woods)
KEEP = (surface.BED, surface.ROOFTOP, surface.DECK, surface.PITCH, surface.COBBLE, surface.PAVING, surface.ASPHALT, surface.SNOW, surface.FIELD, surface.ROCK)


def _name(ident: str) -> str:
    return "flats:" + ident


def undo(w, ident: str) -> None:
    for ring, of in enumerate(("trodden", "trodden_afar")):
        was = w.data.setdefault(of, {}).pop(_name(ident), None)
        if was is not None:
            r, c, k, v = was
            w.data["classes"][ring][r, c], w.data["colours"][ring][r, c] = k, v


def lay(w, ident: str, u: dict | None, image: np.ndarray, log=print) -> bool:
    """Burn them, and the bare earth of its bluffs, into the ground; whether that changed anything."""
    undo(w, ident)
    undo(w, ident + BLUFF)
    return any([_low(w, ident, u, image, log), _steep(w, ident + BLUFF, u, image, log), _steep(w, ident + BLUFF, u, image, log, 1)])


def _burn(w, ident: str, r, c, kinds, colours, ring: int = 0) -> None:
    K, C = w.data["classes"][ring], w.data["colours"][ring]
    was = K[r, c].copy(), C[r, c].copy()
    K[r, c], C[r, c] = kinds, colours.astype(C.dtype)
    w.data.setdefault("trodden_afar" if ring else "trodden", {})[_name(ident)] = (r, c, *was)


def bared(w, ident: str, trees: np.ndarray) -> np.ndarray:
    """Which of today's trees (x, y, z, …) stand where that photo has nothing but bare slope."""
    out = np.zeros(len(trees), bool)
    for ring, of in enumerate(("trodden", "trodden_afar")):
        was = w.data.get(of, {}).get(_name(ident + BLUFF))
        if was is None or not len(trees):
            continue
        g, n = w.grids[ring], w.data["classes"][ring].shape[0]
        on = np.zeros((n, n), bool)
        on[was[0], was[1]] = True
        c, r = ((np.floor((trees[:, i] - m + g.half) * n / (2 * g.half))).astype(int) for i, m in ((0, g.cx), (2, g.cz)))
        ok = (r >= 0) & (c >= 0) & (r < n) & (c < n)
        out[ok] |= on[r[ok], c[ok]]
    return out


def _steep(w, ident: str, u: dict | None, image: np.ndarray, log, ring: int = 0) -> bool:
    """Where a slope lies bare in the photo: of the two tones on it, the pale one. Woods have taken many such scars since."""
    from . import needles
    from .unfold import _afloat, woods
    if u is None or u.get("land") is None or len(w.data.get("classes") or []) <= ring:
        return False
    g, h, cam = w.grids[ring], w.ground[ring], u["camera"]
    if g.cell > (10 if ring else 2):
        return False
    x, z = np.broadcast_arrays(*g.centres())
    dz, dx = np.gradient(ndimage.gaussian_filter(h, 2 / g.cell), g.cell)
    away = np.hypot(x - cam.x, z - cam.z)
    i, j = np.nonzero((np.hypot(dx, dz) > LEANS) & (away > 2 * NEAREST) & (away < (AFAR if ring else FARTHEST)) & (True if not ring else ~w.grids[0].contains(x, z)))
    if not len(i):
        return False
    H, W = u["free"].shape
    px, d = cam.project(np.column_stack([x[i, j], h[i, j], z[i, j]]))
    on = (d > 1) & (px[:, 0] >= 0) & (px[:, 0] < W) & (px[:, 1] >= 0) & (px[:, 1] < H)
    i, j, px, d = i[on], j[on], px[on], d[on]
    a, b = px.astype(int).T
    shows = (np.abs(u["land"][b, a] * d - 1) < .12) & ~_afloat(u)(px) & (True if u.get("wet") is None else ~u["wet"][b, a].astype(bool))
    i, j, px = i[shows], j[shows], px[shows]
    if len(i) * g.cell ** 2 < 2000:
        return False
    k = image.shape[1] / W
    v = np.log((image if image.ndim == 2 else image.mean(-1)).astype(np.float32) + 4)
    tone = ndimage.map_coordinates(cv2.GaussianBlur(v, (0, 0), .6 * k), [px[:, 1] * k, px[:, 0] * k], order=1, mode="nearest")
    cut = needles._parted(tone, np.ones(len(tone)))
    if cut is None:
        return False
    a, b = px.astype(int).T
    bare = np.zeros((g.n, g.n), bool)
    pale = (tone > cut + .1) & ((woods(image, (H, W))[b, a] < .75) | (tone > cut + .4))  # (paler than leaves in the sun)
    bare[i[pale], j[pale]] = True
    if not ring:
        bare = ndimage.binary_closing(bare)
    lab, n = ndimage.label(bare)
    size = np.bincount(lab.ravel(), minlength=n + 1) * g.cell ** 2
    bare = (size > 40)[lab] & (lab > 0)
    K = w.data["classes"][ring]
    by = K.shape[0] // g.n
    light = np.zeros((g.n, g.n), np.float32)
    light[i, j] = tone
    if by > 1:
        bare, light = (ndimage.zoom(m.astype(np.float32), by, order=1, grid_mode=True, mode="nearest") for m in (bare, light))
        bare = bare > .5
    bare &= ~np.isin(K, KEEP)
    if bare.sum() * (g.cell / by) ** 2 < 300:
        return False
    r, c = np.nonzero(bare)
    # gravel and pale loam, as such bluffs are where a river cuts its own old stones
    earth = (2 * surface.ALBEDO[surface.GRAVEL] + surface.ALBEDO[surface.SOIL]) / 3
    earth = earth * PALE / float(earth @ np.array([.3, .6, .1]))
    v = earth * np.exp(np.clip(.4 * (light[r, c] - np.median(light[r, c])), -.35, .25))[:, None] * np.random.default_rng(7).normal(1, .04, len(r))[:, None]
    _burn(w, ident, r, c, surface.SOIL, v, ring)
    log(f"  {bare.sum() * (g.cell / by) ** 2:,.0f} square metres of its {'far ' if ring else ''}slopes lay bare then")
    return True


def _low(w, ident: str, u: dict | None, image: np.ndarray, log) -> bool:
    from .unfold import _afloat, woods
    if u is None or u.get("river") is None or not w.data.get("water_wet"):
        return False
    q = channel._cells(w, 0)
    if q is None:
        return False
    g, wet, level = w.grids[0], q[0], q[2][..., 1]
    K, C = w.data["classes"][0], w.data["colours"][0]
    by = K.shape[0] // g.n
    low = ~wet & (w.ground[0] - level < HIGH) & (ndimage.distance_transform_edt(~wet) * g.cell < WIDE)
    x, z = np.broadcast_arrays(*g.centres())
    away = np.hypot(x - u["camera"].x, z - u["camera"].z)
    i, j = np.nonzero(low & (away > NEAREST) & (away < FARTHEST))
    if not len(i):
        return False
    P = np.column_stack([x[i, j], w.ground[0][i, j], z[i, j]])
    h, wide = u["free"].shape
    px, d = u["camera"].project(P)
    on = (d > 1) & (px[:, 0] >= 0) & (px[:, 0] < wide) & (px[:, 1] >= 0) & (px[:, 1] < h)
    i, j, px, d = i[on], j[on], px[on], d[on]
    framed = np.zeros((g.n, g.n), bool)
    framed[i, j] = True
    a, b = px.astype(int).T
    shows = (np.abs(u["land"][b, a] * d - 1) < .15) & (u["free"][b, a] * d < 1.35) & ~_afloat(u)(px) & (woods(image, (h, wide))[b, a] < OPEN)
    i, j, px = i[shows], j[shows], px[shows]
    if len(i) * g.cell ** 2 < 300:
        return False
    H, W = image.shape[:2]
    v = np.log((image if image.ndim == 2 else image.mean(-1)).astype(np.float32) + 4)
    tone = ndimage.map_coordinates(cv2.GaussianBlur(v, (0, 0), 1.0), [px[:, 1] * H / h, px[:, 0] * W / wide], order=1, mode="nearest")
    blur = lambda m: ndimage.gaussian_filter(m.astype(np.float32), 25 / g.cell)
    has, light = np.zeros((g.n, g.n), bool), np.zeros((g.n, g.n), np.float32)
    # a bank in deep shade says nothing of what lies on it; a dark spot among pale stones is low growth
    has[i, j] = pale = tone > np.percentile(tone, 70) - .9
    asked = np.zeros_like(has)
    asked[i, j] = True
    pale |= (blur(has) > .4 * blur(asked))[i, j]
    i, j, tone = i[pale], j[pale], tone[pale]
    has[i, j], light[i, j] = True, tone
    # against what lies about it, for the sun does not fall on all of it alike
    light = np.where(has, light - blur(np.where(has, light, 0)) / np.maximum(blur(has), 1e-3), 0)
    whole = ndimage.binary_opening(ndimage.binary_closing(has, iterations=2), iterations=2) & low  # (a bush hides a little of it)
    lab, n = ndimage.label(whole)
    joins = np.zeros(n + 1, bool)
    joins[np.unique(lab[ndimage.binary_dilation(wet, iterations=max(1, round(10 / g.cell)))])] = True
    whole = joins[lab] & (lab > 0)
    big = lambda m, order: m if by == 1 else ndimage.zoom(m.astype(np.float32), by, order=order, grid_mode=True, mode="nearest")
    whole, light = big(whole, 0) > .5, ndimage.gaussian_filter(big(light, 1), .6 * by)
    whole &= ~np.isin(K, KEEP)
    if whole.sum() * (g.cell / by) ** 2 < 300:
        return False
    r, c = np.nonzero(whole)
    light = light[r, c]
    new = np.where(light < -.3, surface.SCRUB, surface.GRAVEL).astype(K.dtype)
    # stones of the colour that this river's others have
    own = (K == surface.GRAVEL) & (big(low, 0) > .5)
    stone = surface.ALBEDO[surface.GRAVEL]
    if own.sum() * (g.cell / by) ** 2 > 150:  # (what is green among them is what has grown there since)
        mine = C[own]
        stone = (stone + np.median(mine[mine.mean(1) >= np.percentile(mine.mean(1), 75)], 0)) / 2
    v = np.stack([stone, surface.ALBEDO[surface.SCRUB]])[(new == surface.SCRUB).astype(int)]
    v = v * np.exp(np.clip(.6 * light, -.4, .3))[:, None] * np.random.default_rng(3).normal(1, .04, len(r))[:, None]
    # and under its young woods, where years of leaves have made a brown floor since, there was still the bar itself, silt between stones
    under = (K == surface.FOREST) & (big(framed, 0) > .5) & ~whole
    ru, cu = np.nonzero(under)
    if len(ru):
        rough = ndimage.zoom(np.random.default_rng(11).normal(size=(K.shape[0] // (6 * by) + 2,) * 2), 6 * by, order=1)[ru, cu]
        silt = np.clip(.45 + .25 * rough, 0, 1)[:, None]
        r, c = np.concatenate([r, ru]), np.concatenate([c, cu])
        new = np.concatenate([new, np.where(silt[:, 0] > .75, surface.GRAVEL, surface.SCRUB).astype(K.dtype)])
        v = np.concatenate([v, stone * silt + surface.ALBEDO[surface.SCRUB] * .8 * (1 - silt)])
    _burn(w, ident, r, c, new, v)
    log(f"  {whole.sum() * (g.cell / by) ** 2:,.0f} square metres beside the river lay open then: stones and low growth")
    return True
