"""Made ground is even. A yard by a harbour, a ramp for boats, the floor of a quay: people poured or laid them, flat or on one slope, and where a survey has humps in one
it met boats, nets and heaps of stones. Paving stones drawn over those are the first thing that looks wrong."""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

from . import embank, surface

MADE = (surface.PAVING, surface.ASPHALT, surface.COBBLE)
WIDE = 4.0  # metres over which such ground is one plane
MOST = 1.6  # a hump higher than this is no boat


def lies(h: np.ndarray, on: np.ndarray, wide: float, reach: float = MOST) -> tuple[np.ndarray, np.ndarray]:
    """How the ground `on` lies on the whole: the plane that fits it best round every cell, `wide` cells about, and how far it strays from that. A slope runs on
    to the rim of it. Only what is within `reach` metres of a cell's own height has a say: at a quay the yard above and the paved floor below are a few
    steps apart, and the one would sag towards the other."""
    flat, rough = h.astype(np.float64), np.zeros(h.shape)
    if not on.any():
        return flat, rough
    pad, apart = round(6 * wide), min(reach, 1.0)
    for level in np.arange(math.floor(h[on].min() / apart), math.ceil(h[on].max() / apart) + 1) * apart:
        share = np.clip(1 - np.abs(h - level) / apart, 0, 1) * on  # each cell belongs to the two levels it is between
        r, c = np.nonzero(share.any(1))[0], np.nonzero(share.any(0))[0]
        if not len(r):
            continue
        box = np.s_[max(0, r[0] - pad):r[-1] + pad + 1, max(0, c[0] - pad):c[-1] + pad + 1]
        t, y = share[box], h[box].astype(np.float64) - level
        mine = (on[box] & (np.abs(y) < apart + reach)).astype(np.float64)
        blur = lambda q, s=wide: ndimage.gaussian_filter(mine * q, s, mode="constant")
        v, u = np.mgrid[:mine.shape[0], :mine.shape[1]] / wide
        k = np.maximum(blur(1.0), 1e-4)
        mu, mv, my = blur(u) / k, blur(v) / k, blur(y) / k
        uu, vv, uv = blur(u * u) / k - mu * mu + .05, blur(v * v) / k - mv * mv + .05, blur(u * v) / k - mu * mv
        uy, vy, det = blur(u * y) / k - mu * my, blur(v * y) / k - mv * my, np.maximum(uu * vv - uv * uv, 1e-4)
        off = my + ((vv * uy - uv * vy) * (u - mu) + (uu * vy - uv * uy) * (v - mv)) / det - y
        flat[box] += off * t
        rough[box] += np.sqrt(np.maximum(blur(off * off, 1.5 * wide) / np.maximum(blur(1.0, 1.5 * wide), 1e-4), 0)) * t
    return flat, rough


def even(w) -> None:
    """Take the humps out of the paved ground of the nearest ring. What is even already, stairs, and what stands higher or lower beyond a wall stay as they are."""
    g, h, k = w.grids[0], w.ground[0], w.data["classes"][0]
    n = k.shape[0] // g.n
    made = np.isin(k, MADE).reshape(g.n, n, g.n, n).mean((1, 3)) > .6
    if not made.any() or g.cell > 2:
        return
    off = [(shapely.LineString(ln).buffer(.8), 1) for ln in embank.standing(w)]
    off += [(f.geom.buffer(1.5), 1) for f in w.data["near"].get("segment", []) if f.props.get("class") == "steps" and f.geom.geom_type == "LineString"]
    off += [(f.geom.buffer(.5), 1) for f in w.data["near"].get("building", []) if f.geom.area > 0]
    # a terrace wall's own floor and the paving at its foot are laid already (drywall.squared), and evened they were one slope again with the wall's top hanging over it
    off += [(shapely.Polygon(np.vstack([v[:, :2] - 4.2 * v[:, 2:4], (v[:, :2] + 1.8 * v[:, 2:4])[::-1]])).buffer(0), 1) for v in w.data.get("drywalls") or [] if len(v) > 1]
    off += [(shapely.Polygon(q).buffer(0), 1) for q in w.data.get("squared") or []]
    off += [(q.buffer(.5), 1) for q in w.data.get("shelves") or []]  # (nor is a walk along a bank a hump in it)
    if (tar := w.data.get("tar")) is not None and not tar.is_empty:  # nor a street, which is laid true already: on a bank it was tilted towards the yard below, under its own wall's coping
        off.append((tar.buffer(2.2), 1))
    if off:
        made &= surface.rasterize(off, g) == 0
    if (told := w.data.get("floored")) is not None:  # what lies under a floor of a place's own is out of sight, and evened it would come up through that floor
        made &= ~told
    made &= np.hypot(*np.gradient(ndimage.gaussian_filter(h, 2 / g.cell), g.cell)) < .55
    made = ndimage.binary_opening(made, iterations=max(1, round(1 / g.cell)))
    lab, many = ndimage.label(made)
    if not many:
        return
    size = np.bincount(lab.ravel()) * g.cell**2
    made &= (size > 60)[lab]
    flat, rough = lies(h, made, WIDE / g.cell)
    much = np.clip((rough - .07) / .08, 0, 1) * made
    if (much > .05).sum() * g.cell**2 < 60:
        return
    move = np.clip(flat - h, -MOST, MOST) * much
    w.ground[0] = (h + move).astype(h.dtype)
    w.note("made ground", "inferred", "", f"{(much > .3).sum() * g.cell**2:,.0f} m² of yards, ramps and quays laid even: the survey has boats, nets and stones on them")
