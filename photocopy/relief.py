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


def seat(g: Grid, dem, sat, e0: float) -> dict:
    x, z = g.centres()
    return dict(grid=g, ground=(dem.height - e0 - geo.drop(x * x + z * z)).astype(np.float32), native=dem.native, sat=sat)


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
    told = dress.dress(w.data["colours"][2], w.data["classes"][2], dress.tints(w.data.get("seen", {})))
    j, i = (np.clip(np.rint(q).astype(int), 0, o.n - 1) for q in o.rc(x, z))
    s = surface.relight(a["sat"], w.data["classes"][2][j, i], a["ground"], g.cell)
    c = np.stack([o.sample(told[..., b], x, z) for b in range(3)], -1)
    soft = lambda q: ndimage.gaussian_filter(q, (12, 12, 0))
    return np.clip(s * np.clip(soft(c) / np.maximum(soft(s), .004), .3, 3), .01, .92)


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
