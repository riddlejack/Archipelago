"""What the ground at the foot of a wall throws back at it.

Half of what an upright wall sees is the ground before it. In the sun a beach sends it twice as much light as the whole blue sky does, and heather or deep water next to none, so
walls over sand are bright even where they are turned from the sun (the Twelve Apostles came out half as bright as in every photograph while all of them had the light of the
land's average). A map of how light the ground is, a pixel each eight metres, blurred to about what a wall sees; the viewer reads it a little way out from the rock
(rock-light.ts)."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

FULL = .5  # what a pixel at its brightest says: sand and snow have more, but no wall sees nothing else
SEA, FOAM = .05, .22  # deep water in the sun, for one who does not stand in its glitter; and the surf off an open coast, a third of it white


def light(w) -> np.ndarray:
    """How much of the sun's light the ground of the second ring throws back, 0 to 1."""
    g = w.grids[1]
    c = np.asarray(w.data["colours"][1], np.float32)
    n = max(c.shape[0] // g.n, 1)
    c = c[:g.n * n, :g.n * n].reshape(g.n, n, g.n, n, -1).mean((1, 3))
    lum = c[..., :3] @ np.array([.2126, .7152, .0722], np.float32)
    wet = (w.data.get("wet") or {}).get(1)
    if wet is not None and wet.shape == lum.shape and wet.any():
        lum = np.where(wet, SEA, lum)
        sea = (w.data.get("water_sea") or [None, None])[1] if w.data.get("ocean") else None
        if sea is not None and sea.shape == lum.shape and sea.any():
            open_ = np.clip(ndimage.uniform_filter(sea.astype(np.float32), max(3, int(480 / g.cell))) / .45, 0, 1)
            shore = ndimage.distance_transform_edt(sea) * g.cell
            lum = np.where(sea, SEA + (FOAM - SEA) * open_ ** 2 * np.exp(-shore / 60), lum)
    return ndimage.gaussian_filter(lum, 14 / g.cell, mode="nearest").astype(np.float32)


def pack(w, W) -> dict | None:
    if not w.data.get("cliffs"):
        return None
    g = w.grids[1]
    return dict(map=W.image("thrown", (np.clip(light(w) / FULL, 0, 1) * 255).round().astype(np.uint8), 88), half=g.half, cx=round(g.cx, 2), cz=round(g.cz, 2), full=FULL)
