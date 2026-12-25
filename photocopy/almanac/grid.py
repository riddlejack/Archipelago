"""Every quarter degree of the world at once: which land it is in, and the almanac's reasoning over whole maps, for baking and checking."""

from __future__ import annotations

import numpy as np
from .. import nd as ndimage

from . import CELL, HOLD, NX, NY, damp, lean


def lands() -> tuple[np.ndarray, list[str]]:
    """The number of the botanical country (a state, a small country) each cell lies in, the sea counted to the nearest; and their codes."""
    from ..sources import natives
    cell, fine, names, _ = natives._all()
    pick = lambda n, k: np.clip((np.arange(n) * CELL + CELL / 2) / cell, 0, k - 1).astype(int)
    at = fine[pick(NY, fine.shape[0])][:, pick(NX, fine.shape[1])].astype(int)
    return at[tuple(ndimage.distance_transform_edt(at == 0, return_distances=False, return_indices=True))] - 1, [c for c, _ in names]


def guess(N: np.ndarray, land: np.ndarray, r: np.ndarray, c: np.ndarray, own: bool = False, hold: dict = HOLD) -> tuple[np.ndarray, np.ndarray]:
    """What `almanac.likely` would say of cells (r, c) of one kind of thing, N by (row, column, choice), if nothing were known of the cells
    themselves; and the weight of evidence round each."""
    D = damp(N)
    L = np.stack([np.bincount(land.ravel(), weights=D[..., k].ravel(), minlength=land.max() + 1) for k in range(N.shape[-1])], -1)
    ring = lambda d: ndimage.uniform_filter(D, (2 * d + 1, 2 * d + 1, 1), mode=("nearest", "wrap", "nearest")) * (2 * d + 1) ** 2
    mine = 0 if own else D[r, c]
    p = np.repeat((L.sum(0) / max(L.sum(), 1e-9))[None], len(r), 0)
    p = lean(p, np.maximum(L[land[r, c]] - mine, 0), hold["land"])
    p = lean(p, np.maximum(ring(4)[r, c] - mine, 0), hold["wide"])
    close = np.maximum(ring(1)[r, c] - mine, 0)
    p = lean(p, close, hold["round"])
    if own:
        p = lean(p, D[r, c], hold["cell"])
    return p, close.sum(-1)
