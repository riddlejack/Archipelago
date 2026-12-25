"""A lake where a coarse survey has land. A survey from orbit is out by a hundred metres and more in places under great walls, where the radar saw the wall before its foot: Lago Torres lay, by the map and
by every picture, where the survey had a hillside, and cut into it it stood under a wall 200 metres high that is not there. Where the survey does not know a lake that is known, the land beside it is as wrong
as the lake: it is let down to the water, and climbs back to what the survey has over some hundreds of metres."""

from __future__ import annotations

import numpy as np

from . import nd as ndimage
from . import surface

COARSE = 12.0  # metres between the survey's points, from which on it may be that wrong
OUT = 25.0  # metres of land above the water, well out from the shore
WITHIN = 30.0  # metres from the shore: as near as this it may only be the steep bank between two points
LEAST = 2e4  # square metres of a lake
FAR = 240.0  # metres over which the land climbs back, or three times as many as it is out


def _lakes(w) -> list:
    return [f.geom for f in (w.data.get("mid") or {}).get("water", []) if f.geom.geom_type.endswith("Polygon") and f.geom.area > LEAST
            and f.props.get("subtype") not in ("ocean", "river", "stream", "canal", "physical") and f.props.get("class") not in ("ocean", "sea", "bay", "strait", "fjord", "river", "stream", "canal")]


def out_by(h: np.ndarray, native: np.ndarray, cell: float, lakes: list[np.ndarray]) -> np.ndarray | None:
    """How many metres too high the ground is, by the lakes that lie in it, each a mask; None where none tells."""
    total = np.zeros(h.shape, np.float32)
    for m in lakes:
        deep = ndimage.distance_transform_edt(m) * cell
        core = deep > WITHIN
        if core.sum() * cell**2 < LEAST / 4 or np.median(native[m]) < COARSE:
            continue
        level = float(np.percentile(h[core], 30))
        over = np.where(m, np.maximum(h - level, 0), 0).astype(np.float32)
        if (core & (over > OUT)).sum() * cell**2 < 1500 or (core & (over > OUT)).sum() > .6 * core.sum():  # (or it is the lake that nobody knows: a reservoir run dry, two of them drawn as one)
            continue
        off, (r, c) = ndimage.distance_transform_edt(~m, return_indices=True)
        edge = (m & (deep < 1.5 * cell)).astype(np.float32)
        shore = ndimage.gaussian_filter(over * edge, 24 / cell) / np.maximum(ndimage.gaussian_filter(edge, 24 / cell), 1e-3)
        high = shore[r, c]
        t = np.clip(off * cell / np.maximum(FAR, 3 * high), 0, 1)
        here = np.where(m, over, high * (1 - t * t * (3 - 2 * t)))
        total = np.maximum(total, here)
    return total if total.max() > OUT else None


def settle(w) -> None:
    """Every map of heights that has the shore is let down by the same measure."""
    if not (lakes := _lakes(w)) or np.median(w.data["native"][1]) < COARSE:
        return
    g = w.grids[1]
    masks = [m for p in lakes if (m := surface.rasterize([(p, 1)], g) > 0).any()]
    if (much := out_by(w.ground[1], np.broadcast_to(w.data["native"][1], w.ground[1].shape), g.cell, masks)) is None:
        return
    for ring, ground in [(q, w.ground[r]) for r, q in enumerate(w.grids[:2])] + ([(s["grid"], s["ground"])] if (s := w.data.get("sheet")) else []):
        ground -= (much if ring is g else g.sample(much, *np.broadcast_arrays(*ring.centres()))).astype(ground.dtype)
    if (lay := w.data.get("lay")) and 1 in lay:
        lay[1] = w.ground[1].copy()
    w.note("shores the survey does not know", "inferred", "OpenStreetMap", f"the coarse survey has land up to {much.max():.0f} m high where a lake is known to lie; the ground beside it was let down to the water")
