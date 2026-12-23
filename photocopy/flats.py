"""The open flats of a river as an old photo has them.

A river turns its bed over every few dozen years. Where a wood stands today, or last year's flood has left bare earth, there may have been
stones then with a bush here and there. The bushes and the trees are put where the photo has them (stipple.py, unfold.py); this is what they
stand on: pale stones where the photo is pale, low growth where it is dark."""

from __future__ import annotations

import cv2
import numpy as np
from scipy import ndimage

from . import channel, surface

NEAREST, FARTHEST = 60.0, 1200.0  # metres from the lens: closer by the photo's own ground is told finer (tread.py)
HIGH, WIDE = 3.0, 260.0  # metres over the water and away from it, as far as floods still turn the stones over
OPEN = .45  # how much of a wood may show at most (unfold.woods)
KEEP = (surface.BED, surface.ROOFTOP, surface.DECK, surface.PITCH, surface.COBBLE, surface.PAVING, surface.ASPHALT, surface.SNOW, surface.FIELD, surface.ROCK)


def _name(ident: str) -> str:
    return "flats:" + ident


def undo(w, ident: str) -> None:
    was = w.data.setdefault("trodden", {}).pop(_name(ident), None)
    if was is not None:
        r, c, k, v = was
        w.data["classes"][0][r, c], w.data["colours"][0][r, c] = k, v


def lay(w, ident: str, u: dict | None, image: np.ndarray, log=print) -> bool:
    """Burn them into the ground of the near ring; whether that changed anything."""
    from .unfold import _afloat, woods
    undo(w, ident)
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
    a, b = px.astype(int).T
    shows = (np.abs(u["land"][b, a] * d - 1) < .15) & (u["free"][b, a] * d < 1.35) & ~_afloat(u)(px) & (woods(image, (h, wide))[b, a] < OPEN)
    i, j, px = i[shows], j[shows], px[shows]
    if len(i) * g.cell ** 2 < 300:
        return False
    H, W = image.shape[:2]
    v = np.log((image if image.ndim == 2 else image.mean(-1)).astype(np.float32) + 4)
    tone = cv2.remap(cv2.GaussianBlur(v, (0, 0), 1.0), (px[:, 0] * W / wide).astype(np.float32), (px[:, 1] * H / h).astype(np.float32), cv2.INTER_LINEAR).ravel()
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
    was = K[r, c].copy(), C[r, c].copy()
    # stones of the colour that this river's others have
    own = (K == surface.GRAVEL) & (big(low, 0) > .5)
    stone = surface.ALBEDO[surface.GRAVEL]
    if own.sum() * (g.cell / by) ** 2 > 150:  # (what is green among them is what has grown there since)
        mine = C[own]
        stone = (stone + np.median(mine[mine.mean(1) >= np.percentile(mine.mean(1), 75)], 0)) / 2
    v = np.stack([stone, surface.ALBEDO[surface.SCRUB]])[(new == surface.SCRUB).astype(int)]
    v = v * np.exp(np.clip(.6 * light, -.4, .3))[:, None] * np.random.default_rng(3).normal(1, .04, len(r))[:, None]
    K[r, c], C[r, c] = new, v.astype(C.dtype)
    w.data["trodden"][_name(ident)] = (r, c, *was)
    log(f"  {whole.sum() * (g.cell / by) ** 2:,.0f} square metres beside the river lay open then: stones and low growth")
    return True
