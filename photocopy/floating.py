"""What hangs in the air. A church raised from what a map tells of its parts can end up with a turret that stands on nothing: two of them hung beside the gable of
Ghent's St. Nicholas, for the map says from what height they begin and not what carries them. No rule for churches can foresee every such part, so this looks at the
finished mesh and asks of each piece of it whether one can get from it to the ground. A piece that hangs a little above a roof is let down on it, a tall one is drawn
out to what is below it, and one with nothing to stand on is taken away: no stone at all is better than a stone in the sky."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

CELL = .7  # metres: pieces nearer to each other than that touch


def _cells(P: np.ndarray, T: np.ndarray, cell: float) -> tuple[np.ndarray, np.ndarray]:
    """The cells each triangle passes through, and which triangle it is."""
    A = (P[T] / cell).astype(np.float32)
    long = np.sqrt(((A - A[:, [1, 2, 0]]) ** 2).sum(2)).max(1)
    n = np.maximum(np.ceil(long / .95), 1)
    n = np.where(n > 6, np.ceil(1.2 ** np.ceil(np.log(n) / np.log(1.2))), n).astype(int)  # (few sizes, each done at once)
    out, who = [], []
    for k in np.unique(n):
        on = np.flatnonzero(n == k)
        i, j = np.meshgrid(np.arange(k + 1), np.arange(k + 1), indexing="ij")
        m = i + j <= k
        w = (np.column_stack([i[m], j[m], k - i[m] - j[m]]) / k).astype(np.float32)
        for some in np.array_split(on, len(on) * len(w) // 2_000_000 + 1):
            out.append(np.floor(np.einsum("wc,tcx->twx", w, A[some])).astype(np.int32).reshape(-1, 3))
            who.append(np.repeat(some, len(w)))
    return np.concatenate(out), np.concatenate(who)


def pieces(P: np.ndarray, T: np.ndarray, ground: float, cell: float = CELL) -> tuple[list[np.ndarray], np.ndarray]:
    """The pieces nothing joins to the ground, each as its triangles, and the cells of what does stand: x, height, z, in cells from the world's middle."""
    none = [], np.zeros((0, 3), int)
    if not len(T):
        return none
    q, who = _cells(P, T, cell)
    lo = q.min(0) - 1
    size = q.max(0) - lo + 2
    if np.prod(size.astype(float)) > 4e8:
        return none
    q -= lo
    flat = np.ravel_multi_index(q.T, size)
    grid = np.zeros(size, bool)
    grid.ravel()[flat] = True
    of, many = ndimage.label(grid, np.ones((3, 3, 3)))
    if many < 2:
        return none
    foot = max(int(np.floor((ground + 1.0) / cell)) - lo[1] + 1, 1)
    stands = np.zeros(many + 1, bool)
    stands[np.unique(of[:, :foot])] = True
    if not stands[1:].any():
        return none  # (a thing that hangs as a whole is meant to: a bridge between two houses)
    label = np.zeros(len(T), of.dtype)
    label[who] = of.ravel()[flat]
    return [np.flatnonzero(label == i) for i in np.flatnonzero(~stands) if i], np.argwhere(grid & stands[of]) + lo


def mend(M, ground: float) -> list[tuple[str, int]]:
    """Sees to all that hangs in the air in a building's mesh, and tells what was done with each piece."""
    P, T = np.asarray(M.P, float).reshape(-1, 3), np.asarray(M.T, int).reshape(-1, 3)
    loose, firm = pieces(P, T, ground)
    if not loose:
        return []
    said, gone = [], np.zeros(len(T), bool)
    for piece in loose:
        own = np.unique(T[piece])
        p = P[own]
        low, high = p[:, 1].min(), p[:, 1].max()
        wide = float(np.ptp(p[:, [0, 2]], axis=0).min())
        foot = p[p[:, 1] < low + .6]
        a, b = np.floor(foot[:, [0, 2]].min(0) / CELL), np.floor(foot[:, [0, 2]].max(0) / CELL)
        under = firm[(firm[:, 0] >= a[0]) & (firm[:, 0] <= b[0]) & (firm[:, 2] >= a[1]) & (firm[:, 2] <= b[1]) & (firm[:, 1] * CELL < low), 1]
        top = float(under.max() + .5) * CELL if len(under) else ground if low < ground + 7 and wide > 3 else None
        gap = low - top if top is not None else 1e9
        if gap < 3.0 and high - low < 4 * max(wide, 1.5):  # let down on what is below it
            down = np.zeros(3)
            down[1] = gap
            P[own] -= down
            said.append(("let down", len(piece)))
        elif gap < 9 and wide > 3 and high - low > gap:  # its walls go down to it
            P[own[p[:, 1] < low + .6], 1] = top - .2
            said.append(("drawn out", len(piece)))
        else:
            gone[piece] = True
            said.append(("taken away", len(piece)))
    M.P[:] = [tuple(p) for p in P.tolist()]
    if gone.any():
        M.T[:] = [t for t, g in zip(M.T, gone) if not g]
    return said
