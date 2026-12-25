"""The colours of a rock's beds where its cliffs are cut into needles. Round Bryce Canyon the same white, pink and orange beds go through every hoodoo at one height, but so much is slope and gully there that
height says little of where it is steep, and no pile can be read off it as in the Grand Canyon (column.py). It does say what colour the rock is: a picture from the air half a metre to a pixel shows each bed on
hundreds of needles at once. So the bare slopes are laid back to where they formed, and the mean colour of each step of height is what the walls there are painted with."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from . import column, surface

STEP = 1.0  # metres of height
LEAST = .22  # of what differs in hue, the share that height must tell
LUM = np.array([.3, .6, .1], np.float32)
MORE = 2.4  # as much stronger are they on the needles than in a picture from above, which has haze, dust and the slope's own rubble in every pixel


def learn(h: np.ndarray, x: np.ndarray, z: np.ndarray, cell: float, rgb: np.ndarray, bare: np.ndarray) -> dict | None:
    """`dip`: metres to add to a height for each metre east and south; `low`: the foot of the lowest step; `rel`: what a rock's usual colour is times at each step; `told`: how much of the hue height explains."""
    lum = rgb @ LUM
    gz, gx = np.gradient(ndimage.gaussian_filter(h, 1 / cell), cell)
    on = bare & (np.hypot(gx, gz) > .5) & (rgb[..., 1] < .97 * rgb[..., 0])  # (what is green grows there)
    if on.sum() * cell * cell < 8000:
        return None
    on &= (lum > np.quantile(lum[on], .35)) & (lum < np.quantile(lum[on], .98))  # nor what lay in shade, which is blue
    at = np.flatnonzero(on)
    at = at[:: max(1, len(at) // 120000)]
    hue = np.log(np.maximum(rgb.reshape(-1, 3)[at], 1e-3))
    v = hue[:, 0] - hue[:, 2]
    v = np.clip(v, *np.quantile(v, (.02, .98))) - v.mean()
    y, X, Z = h.flat[at], x.flat[at], z.flat[at]
    _, a, b = column._plane(y, v, X, Z)
    y = y + a * X + b * Z
    told = column._told(y, v, 3)
    low = float(np.quantile(y, .002)) - 2
    n = int((np.quantile(y, .998) + 2 - low) / STEP) + 1
    q = np.clip(((y - low) / STEP).astype(int), 0, n - 1)
    much = ndimage.gaussian_filter1d(np.bincount(q, minlength=n).astype(float), .8)
    usual = np.median(hue, 0)
    few = 25.0
    mean = np.stack([ndimage.gaussian_filter1d(np.bincount(q, hue[:, k] - usual[k], n), .8) for k in range(3)], 1) / (much + few)[:, None]
    rel = np.exp(np.clip(mean * MORE, -.8, .8))
    return dict(dip=(float(a), float(b)), low=low, rel=rel.astype(np.float32), told=told)


def find(w, log=None) -> None:
    """`w.data["bands"]`, where the near ground has needles of rock (fins.py), a picture from the air and no pile of beds."""
    w.data["bands"] = None
    air, g = w.data.get("aerial"), w.grids[0]
    if air is None or w.data.get("fins") is None or w.data.get("column"):
        return
    k = air.shape[0] // g.n
    rgb = (np.clip(air, 0, 1) ** 2.2).reshape(g.n, k, g.n, k, 3).mean((1, 3)).astype(np.float32)
    f = w.data["classes"][0].shape[0] // g.n
    bare = np.isin(w.data["classes"][0][::f, ::f], (surface.ROCK, surface.SOIL, surface.GRAVEL, surface.SAND))
    c = learn(w.ground[0], *g.centres(), g.cell, rgb, bare)
    if c is None or c["told"] < LEAST:
        return
    w.data["bands"] = c
    w.note("colour of the beds", "surveyed", "the aerial picture and the elevation survey", f"{len(c['rel']) * STEP:.0f} m of beds, each in the mean colour it has at its height all round; height tells {c['told']:.0%} of the hue of bare slopes")
    if log:
        log(f"bands of colour: {len(c['rel']) * STEP:.0f} m of beds, height tells {c['told']:.0%} of the hue")


def times(c: dict, x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    """What the rock's usual colour is to be multiplied with at each point."""
    s = (y + c["dip"][0] * x + c["dip"][1] * z - c["low"]) / STEP - .5
    at = np.arange(len(c["rel"]))
    return np.stack([np.interp(s, at, c["rel"][:, k]) for k in range(3)], 1)
