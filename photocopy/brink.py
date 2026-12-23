"""The lip of a river's cut bank where a photo has it.

A river eats into its bank by a hand or a metre a year, a clod at a time, and a survey is some years older or younger than the photo. From
where the photographer stood, the corner of turf at the side of the frame is then missing, or it is there and hides the water. The photo
itself says how far out the lip stood: whatever reaches up from the lower edge of the frame, on a bearing where the survey has only air."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

BRUSH = .7  # metres that stand on a lip on average: its sagebrush and grass
FAR, MOST = 14.0, 2.5  # metres from the lens, and how far out a lip is ever put


def mass(u: dict) -> tuple[np.ndarray, np.ndarray]:
    """For each column of the photo the row its near ground reaches up to (its height where there is none), and how much of the column that is."""
    q, wet = u["near"], u.get("wet")
    on = (q > 0) & (True if wet is None else ~(np.asarray(wet) > .5)) & (True if u.get("leafy") is None else (u["leafy"] > .5) | (u["land"] > 1 / FAR))
    h = on.shape[0]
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
    away = np.hypot(dx, dz)
    turn = np.degrees(np.arctan2(dx, -dz))
    apart = lambda a, b: np.abs((a - b + 180) % 360 - 180)
    mine = np.degrees(np.arctan2(way[short, 0], -way[short, 1]))
    middle = np.degrees(np.arctan2(way[short, 0].mean(), -way[short, 1].mean()))
    half = float(apart(mine, middle).max()) + 6
    where = np.clip((half + 14 - apart(turn, middle)) / 14, 0, 1) * np.clip((away - 1.6) / 1.5, 0, 1) * np.clip((FAR + 2 - away) / 4, 0, 1)
    where = ndimage.gaussian_filter(where * np.clip(lean / .4, 0, 1), .8 / g.cell)
    where = np.clip(where * 1.4, 0, 1).astype(np.float32)
    best, first = None, float(np.abs(np.clip(want - rises(h), -.5, .5)).mean())
    for out in np.arange(0, MOST + .1, .25):
        k = h if out == 0 else np.maximum(h, _moved(h, g, x - ox * out * where, z - oz * out * where))
        miss = float(np.abs(np.clip(want - rises(k), -.5, .5)).mean()) + .004 * out
        if best is None or miss < best[0] - 1e-6:
            best = miss, float(out), k
    miss, out, k = best
    if out == 0 or miss > .75 * first:
        return None
    return (k - h).astype(np.float32), out


def _moved(h: np.ndarray, g, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    r, c = (np.asarray(v) for v in g.rc(x, z))
    return ndimage.map_coordinates(h, [r, c], order=1, mode="nearest").astype(np.float32)
