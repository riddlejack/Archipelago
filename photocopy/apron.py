"""Made ground is even. A yard by a harbour, a ramp for boats, the floor of a quay: people poured or laid them, flat or on one slope, and where a survey has humps in one
it met boats, nets and heaps of stones. Paving stones drawn over those are the first thing that looks wrong."""

from __future__ import annotations

import numpy as np
import shapely
from scipy import ndimage

from . import surface

MADE = (surface.PAVING, surface.ASPHALT, surface.COBBLE)
WIDE = 4.0  # metres over which such ground is one plane
MOST = 1.6  # a hump higher than this is no boat


def even(w) -> None:
    """Take the humps out of the paved ground of the nearest ring. What is even already, stairs, and what stands higher or lower beyond a wall stay as they are."""
    g, h, k = w.grids[0], w.ground[0], w.data["classes"][0]
    n = k.shape[0] // g.n
    made = np.isin(k, MADE).reshape(g.n, n, g.n, n).mean((1, 3)) > .6
    if not made.any() or g.cell > 2:
        return
    off = [(shapely.LineString(ln[0]).buffer(.8), 1) for ln in w.data.get("embanked") or [] if len(ln[0]) > 1]
    off += [(f.geom.buffer(1.5), 1) for f in w.data["near"].get("segment", []) if f.props.get("class") == "steps" and f.geom.geom_type == "LineString"]
    off += [(f.geom.buffer(.5), 1) for f in w.data["near"].get("building", []) if f.geom.area > 0]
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
    m = made.astype(np.float32)

    def broad(a, s):  # over made ground alone
        q = ndimage.gaussian_filter(m, s)
        return np.where(made, ndimage.gaussian_filter(np.where(made, a, 0).astype(np.float32), s) / np.maximum(q, 1e-3), a)
    # The plane of a patch leans: what a blur does at its rim is known from the same blur of a level that leans as it does
    flat = broad(h, WIDE / g.cell)
    flat = flat + broad(h - flat, WIDE / g.cell)
    rough = np.sqrt(np.maximum(broad((h - flat) ** 2, 1.5 * WIDE / g.cell), 0))
    much = np.clip((rough - .07) / .08, 0, 1) * made
    if (much > .05).sum() * g.cell**2 < 60:
        return
    move = np.clip(flat - h, -MOST, MOST) * much
    w.ground[0] = (h + move).astype(h.dtype)
    w.note("made ground", "inferred", "", f"{(much > .3).sum() * g.cell**2:,.0f} m² of yards, ramps and quays laid even: the survey has boats, nets and stones on them")
