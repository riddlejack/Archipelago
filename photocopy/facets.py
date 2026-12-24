"""The faces of a great wall. Rock that stands a hundred metres high in one piece is no curtain: it parts along upright joints, so its face is flat for a stretch, turns a corner, and is flat again;
and sheets of it have come off that left hollows under a round arch, each with a sharp upper rim that throws a shadow. A survey with a point every metre or two has the line of the wall, and
that is kept; it cannot have these, which are no deeper than what it misses. They are cut into the wall's own mesh."""

from __future__ import annotations

import numpy as np

from .blocks import _cut, _from_rim, _looks, _shared, chaos

AXES = tuple(np.array((np.cos(a), np.sin(a))) for a in np.radians((8, 68, 128)))
TALL = (45.0, 95.0)  # metres: from where to where a wall counts as great
LONG = ((31.0, 1.5), (9.0, .55))  # metres between corners, and how far a corner stands out or in
SCAR = (34.0, 27.0, 1.7)  # one place for a scar in so many metres along and up, and how deep the deepest is


def _folds(u: np.ndarray, size: float, salt: int) -> np.ndarray:
    """-1 to 1 along a wall in straight lines from corner to corner, one out and the next in, none as far as another."""
    i, lo, hi, _ = _cut(u, size, salt)
    at = lambda k: (.35 + .65 * chaos(k, salt + 5)) * np.where(k & 1, 1, -1)
    return at(i) + (at(i + 1) - at(i)) * lo / np.maximum(lo + hi, 1e-6)


def _scars(u: np.ndarray, y: np.ndarray, salt: int) -> np.ndarray:
    """0 to 1, how deep a sheet has come off here: nothing to the edge of an arch, there all at once, and less and less toward its foot."""
    i, k = np.floor(u / SCAR[0]).astype(np.int64), None
    y = y + 13 * chaos(i, salt)  # (no two columns of them at one height)
    k = np.floor(y / SCAR[1]).astype(np.int64)
    r = lambda n: chaos(i * 7 + n, k * 3 + salt)
    wide, high = SCAR[0] * (.16 + .30 * r(1)), SCAR[1] * (.35 + .55 * r(2))
    a = (u / SCAR[0] - i - .5) * SCAR[0] - (r(3) - .5) * (SCAR[0] - 2 * wide)
    b = (y / SCAR[1] - k) * SCAR[1]
    lift = wide * (.6 + .5 * r(6))  # how high its arch is
    top = high - lift + lift * np.sqrt(np.clip(1 - (a / wide) ** 2, 0, 1))
    edge = np.minimum(top - b, wide - np.abs(a))
    return np.where(r(4) < .55, np.clip(edge / .8, 0, 1) * np.clip(b / (.55 * high), 0, 1) * (.35 + .65 * r(5)), 0)


def cut(tiles: list, tall) -> list:
    """Tiles of a cliff's mesh (points, normals, colours, sky and bareness, quads) with the faces cut. `tall`: at x, y and z, how high the wall stands that a point is in, metres."""
    if not tiles:
        return tiles
    P, N = (np.vstack([q[k] for q in tiles]).astype(float) for k in (0, 1))
    first = np.cumsum([0] + [len(q[0]) for q in tiles])
    much = np.interp(tall(P[:, 0], P[:, 1], P[:, 2]), TALL, (0, 1)) * np.interp(np.abs(N[:, 1]), [.45, .7], [1, 0])
    if not (much > 0).any():
        return tiles
    much = much * np.interp(_from_rim(tiles, P, first, 9.), [.5, 9], [0, 1])
    D = _looks(P, N, 18.)
    D[:, 1] = 0
    D /= np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-6)
    move, all_ = np.zeros(len(P)), np.zeros(len(P))
    for n, a in enumerate(AXES):
        w = np.clip(np.abs(-D[:, 2] * a[0] + D[:, 0] * a[1]) - .55, 0, 1) ** 2
        u, m = P[:, 0] * a[0] + P[:, 2] * a[1], w > 0
        d = sum(deep * _folds(u[m], size, 11 * n + k) for k, (size, deep) in enumerate(LONG)) - SCAR[2] * _scars(u[m], P[m, 1], 40 + n)
        move[m] += w[m] * d
        all_ += w
    move = _shared(P, move / np.maximum(all_, 1e-6) * much, np.minimum)
    new = P + D * move[:, None]
    Q = np.vstack([q[4] + o for q, o in zip(tiles, first)])
    now = np.cross(new[Q[:, 2]] - new[Q[:, 0]], new[Q[:, 3]] - new[Q[:, 1]])
    was = np.cross(P[Q[:, 2]] - P[Q[:, 0]], P[Q[:, 3]] - P[Q[:, 1]])
    total = lambda f: _shared(P, np.stack([np.bincount(Q.ravel(), np.repeat(f[:, e], 4), len(P)) for e in range(3)], 1), np.add)
    a, b = (q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9) for q in (total(was), total(now)))
    s = np.sign((a * N).sum(1).mean()) or 1
    # (what the mesh had of finer bumps in its normals it keeps: only the turn of the face is added)
    n = N + s * (b - a) * np.clip(np.abs(much) * 3, 0, 1)[:, None]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    return [(new[i:j].astype(q[0].dtype), n[i:j].astype(q[1].dtype), *q[2:]) for q, i, j in zip(tiles, first, first[1:])]
