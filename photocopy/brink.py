"""The lip of a river's cut bank where a photo has it.

A river eats into its bank by a hand or a metre a year, a clod at a time, and a survey is some years older or younger than the photo. From
where the photographer stood, the corner of turf at the side of the frame is then missing, or it is there and hides the water. The photo
itself says how far out the lip stood: whatever reaches up from the lower edge of the frame, on a bearing where the survey has only air."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

BRUSH = .7  # metres that stand on a lip on average: its sagebrush and grass
FAR, MOST = 14.0, 3.0  # metres from the lens, and how far out a lip is ever put


def mass(u: dict) -> tuple[np.ndarray, np.ndarray]:
    """For each column of the photo the row its near ground reaches up to (its height where there is none), and how much of the column that is."""
    q, wet = u["near"], u.get("wet")
    on = (q > 0) & (True if wet is None else ~(np.asarray(wet) > .5)) & (True if u.get("leafy") is None else (u["leafy"] > .5) | (u["land"] > 1 / FAR))
    h = on.shape[0]
    if u.get("leafy") is not None and wet is not None:  # a patch the network says nothing of, between twigs and the lower edge, is the shade under them
        gap = int(.16 * h)
        whole = ndimage.binary_closing(np.pad(on, ((gap, gap), (0, 0)), constant_values=((False, True), (False, False))), np.ones((gap, 1), bool))[gap:-gap]
        on |= whole & (u["leafy"] > .5) & ~(np.asarray(wet) > .5)
    top = np.where(on[::-1].all(0), 0, h - np.argmin(on[::-1], 0))
    top = ndimage.median_filter(top, 2 * (on.shape[1] // 90) + 1, mode="nearest")
    return top, (h - top) / h


def jut(w, u: dict) -> tuple[np.ndarray, float] | None:
    """What to add to the ground round the photographer (close.py) so that the lip stands as far out as the photo has it, and how far that is in metres."""
    f = w.data.get("close")
    if f is None or f.get("bank") is None or u is None or u["near"] is None or u.get("land") is None:
        return None
    g, c = f["grid"], u["camera"]
    f["jut"] = None
    top, much = mass(u)
    cols = np.arange(2, len(top) - 2, 4)
    cols = cols[(much[cols] > .12) & (top[cols] > 0)]  # (a tuft at the lower edge says nothing)
    if len(cols) < 6:
        return None
    ray = c.rays(np.column_stack([cols + .5, top[cols] + .5]))
    flat = np.hypot(ray[:, 0], ray[:, 2])
    want, way = ray[:, 1] / flat, np.column_stack([ray[:, 0], ray[:, 2]]) / flat[:, None]
    x, z = g.centres()
    h = np.asarray(w.height(x.ravel(), z.ravel(), "ground")).reshape(x.shape).astype(np.float32)
    # out is down the bank, seen from a couple of metres
    gz, gx = np.gradient(ndimage.gaussian_filter(h, 1.4 / g.cell), g.cell)
    lean = np.hypot(gx, gz)
    ox, oz = (ndimage.gaussian_filter(-v, .6 / g.cell) for v in (gx, gz))
    n = np.maximum(np.hypot(ox, oz), 1e-3)
    ox, oz = ox / n, oz / n
    # only round the bearings where the photo has ground and the survey air
    far = np.arange(2.2, FAR, .25)
    X, Z = c.x + way[:, :1] * far, c.z + way[:, 1:] * far
    rises = lambda k: ((g.sample(k, X, Z) + BRUSH - c.y) / far).max(1)
    short = want - rises(h) > .06
    if short.mean() * len(cols) < 5:
        return None
    dx, dz = x - c.x, z - c.z
    away, turn = np.hypot(dx, dz), np.degrees(np.arctan2(dx, -dz))
    # one bearing at a time, from one side of the frame to the other: where the photo has no ground, none may come into the frame
    every = np.arange(2, len(top) - 2, 4)
    ray = c.rays(np.column_stack([every + .5, np.minimum(top[every], u["near"].shape[0] - 1) + .5]))
    flat = np.hypot(ray[:, 0], ray[:, 2])
    want, way = ray[:, 1] / flat, np.column_stack([ray[:, 0], ray[:, 2]]) / flat[:, None]
    X, Z = c.x + way[:, :1] * far, c.z + way[:, 1:] * far
    has = (much[every] > .12) & (top[every] > 0)
    face = np.degrees(np.arctan2(way[:, 0], -way[:, 1]))
    off = lambda t: (t - face[len(face) // 2] + 180) % 360 - 180  # degrees from the middle of the frame
    fade = np.clip((away - 1.6) / 1.5, 0, 1) * np.clip((FAR + 2 - away) / 4, 0, 1) * np.clip(lean / .4, 0, 1)
    fade = np.clip(ndimage.gaussian_filter(fade, .8 / g.cell) * 1.4, 0, 1).astype(np.float32)
    shifted = lambda o: np.maximum(h, _moved(h, g, x - ox * o * fade, z - oz * o * fade))

    def amiss(k) -> np.ndarray:
        """How far from the photo's the edge of the ground stands on each bearing; bare ground in the frame where the photo has none is as bad."""
        up = (g.sample(k, X, Z) - c.y) / far
        return np.where(has, np.abs(np.clip(want - (up + BRUSH / far).max(1), -.5, .5)), np.clip(up.max(1) - want, 0, .5))

    outs = np.arange(0, MOST + .1, .25)
    miss = np.empty((len(outs), len(every)))
    for i, o in enumerate(outs):
        miss[i] = amiss(shifted(o) if o else h) + .004 * o
    step = float(np.abs(np.diff(off(face))).mean())
    of = outs[ndimage.gaussian_filter1d(miss, 1.5 / step, axis=1, mode="nearest").argmin(0)]
    of = ndimage.gaussian_filter1d(ndimage.median_filter(of, 2 * round(1.5 / step) + 1, mode="nearest"), 1.0 / step, mode="nearest")
    order = np.argsort(off(face))
    t = off(turn)
    past = np.maximum(np.abs(t) - np.abs(off(face)).max(), 0)  # beside the frame nobody knows, and it goes back over a dozen degrees
    out = np.interp(t, off(face)[order], of[order]) * np.clip(1 - past / 14, 0, 1)
    k = shifted(out)
    first, last = (float(amiss(m)[has].mean()) for m in (h, k))
    if of.max() < .2 or last > .8 * first:
        return None
    return (k - h).astype(np.float32), float(of.max())


def _moved(h: np.ndarray, g, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    r, c = (np.asarray(v) for v in g.rc(x, z))
    return ndimage.map_coordinates(h, [r, c], order=1, mode="nearest").astype(np.float32)
