"""The faces of a great wall. Rock that stands a hundred metres high in one piece is no curtain: it parts along upright joints, so its face is flat for a stretch, turns a corner, and is flat again;
and sheets of it have come off that left hollows under a round arch, each with a sharp upper rim that throws a shadow. A survey with a point every metre or two has the line of the wall, and
that is kept; it cannot have these, which are no deeper than what it misses. They are cut into the wall's own mesh."""

from __future__ import annotations

import numpy as np
from scipy.spatial import cKDTree

from .blocks import _cut, _from_rim, _looks, _shared, chaos

AXES = tuple(np.array((np.cos(a), np.sin(a))) for a in np.radians((8, 68, 128)))
TALL = (45.0, 95.0)  # metres: from where to where a wall counts as great
LONG = ((31.0, 2.0), (9.0, .65))  # metres between corners, and how far a corner stands out or in
ROUNDS = 30  # of evening out along a wall's height, some 5 m each: a corner runs straight for about 30 m
# metres of wall to one hollow bay, how far back the deepest goes, how many of those places have one, and from its middle to its side at least and at most: a broad alcove here and there,
# and narrow ones that come some together and then none for a while (as many everywhere, and all alike, they were the folds of a curtain)
BAYS = ((118.0, 8.0, .75, 8.0, 20.0), (43.0, 5.4, .62, 3.5, 17.0), (17.0, 2.0, .62, .8, 6.0))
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


def _bays(u: np.ndarray, up: np.ndarray, tall: np.ndarray, size: float, salt: int, many: float = .88, least: float = 0, most: float = 0) -> np.ndarray:
    """0 to 1, how far back a bay between two buttresses goes, one to `size` metres of wall: from near its foot (`up` metres over which a point lies) to a broad arch somewhere below its brink."""
    out, i = np.zeros(len(u)), np.floor(u / size).astype(np.int64)
    for k in (i - 1, i, i + 1):
        r = lambda n: chaos(k * 7 + n, salt)
        wide = least + (most - least) * r(1) ** 1.5 if most else size * (.2 + .24 * r(1))
        there = (r(4) < many) & ((size > 60) | (chaos(k // 6 * 7 + 5, salt + 1) > .3))
        a = np.abs(u - (k + .5 + .4 * (r(2) - .5)) * size) / wide
        top = tall * (.48 + .5 * r(3)) - wide * (.8 + .5 * r(6)) * (1 - np.sqrt(np.clip(1 - a ** 2, 0, 1)))
        # (one side breaks back along a joint, the other comes round)
        side = np.clip((1 - a) * wide / np.where((u > (k + .5) * size) == (r(7) > .5), 1.6, .13 * size), 0, 1)
        foot = np.clip(up / tall / (.05 + .2 * r(8)), 0, 1)
        out = np.maximum(out, np.where(there & (a < 1), side * np.clip((top - up) / 1.8, 0, 1) * foot * (.35 + .65 * r(5)), 0))
    return out


def _plumb(P: np.ndarray, N: np.ndarray, D: np.ndarray, much: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """How far each point goes in or out, along `D`, for the wall to run straight up past it, and where it looks then. Read out of heights a corner wanders to and fro on its way up by some
    metres, and a low sun makes a pale drip of each: joints are upright, and so are the corners they leave."""
    i, off, n = np.nonzero(much > 0)[0], np.zeros(len(P)), N.copy()
    p, d2, m = P[i], D[i], much[i]
    far, k = cKDTree(p * (1, .4, 1)).query(p * (1, .4, 1), k=min(28, len(i)), distance_upper_bound=4.)
    k = np.where(np.isfinite(far), k, np.arange(len(i))[:, None])
    way = p[k] - p[:, None]
    along = way[..., 0] * -d2[:, None, 2] + way[..., 2] * d2[:, None, 0]
    w = np.where(np.isfinite(far), np.exp(-(along / .7) ** 2 - (way[..., 1] / 7) ** 2), 0)
    from scipy.sparse import csr_matrix
    W = csr_matrix(((w / w.sum(1, keepdims=True)).ravel(), k.ravel(), np.arange(len(i) + 1) * k.shape[1]), (len(i), len(i)))
    # (from each to those just over and under it, and on from there: a wall leans, so what is far above does not lie at the same place on the map)
    now, flat = p.copy(), N[i][:, (0, 2)]
    long = np.linalg.norm(flat, axis=1, keepdims=True)
    for _ in range(ROUNDS):
        now += d2 * (((W @ now - now) * d2).sum(1) * m)[:, None]
        flat = flat + (W @ flat - flat) * m[:, None]
    off[i] = ((now - p) * d2).sum(1)
    n[np.ix_(i, (0, 2))] = flat * long / np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-6)
    return off, n


def _guts(u: np.ndarray, y: np.ndarray, size: float, salt: int) -> np.ndarray:
    """0 to 1, how deep an upright cleft goes in here: one to a stretch of wall of `size` metres, or none, a tenth of that wide, leaning a little and running on for some tens of metres."""
    best = np.zeros(len(u))
    lean = .16 * (chaos(np.int64(salt), 3) - .5)
    u = u + lean * y + .035 * size * np.sin(y / (.31 * size) + salt) + .012 * size * np.sin(y / (.083 * size) + 2 * salt)
    i = np.floor(u / size).astype(np.int64)
    for k in (i - 1, i, i + 1):
        r = lambda n: chaos(k * 5 + n, salt)
        # (it isn't one ruled slot: blocks have fallen and jammed in it, and at a bed it goes on a step to the side)
        part = y / (size * (.2 + .2 * r(8))) + 9 * r(9)
        n = np.floor(part).astype(np.int64)
        piece = lambda e: chaos(k * 5 + n, salt + 31 + e)
        ends = np.clip(np.minimum(part - n, 1 - (part - n)) * 5, 0, 1)
        jam = np.where(piece(0) < .36, .12, .5 + .5 * piece(1)) * (.35 + .65 * ends)
        d = u - (k + .15 + .7 * r(1) + .07 * (piece(2) - .5)) * size
        wide = size * (.055 + .06 * r(2)) * (.6 + .8 * piece(3))
        # (one side stands steeper than the other: it opened along a joint, and the weather has eaten into the other lip)
        d = np.where((d > 0) == (r(3) > .5), d * 1.9, d) / wide
        run = size * (2 + 5 * r(4))
        up = (y / run + r(5)) % 1.12
        best = np.maximum(best, np.where(r(6) < .85, np.clip(1 - np.abs(d), 0, 1) ** .8 * (.45 + .55 * r(7)) * jam * np.clip(np.minimum(up, 1.03 - up) * 6, 0, 1), 0))
    return best


GUTS = ((25.0, 4.8), (10.0, 1.8))  # metres between two of them along the wall, and how deep the deepest goes


def gutted(tiles: list, tall, room=None) -> list:
    """The same tiles with upright clefts in them, 1 to 5 metres deep, as a survey from the air bridges over. `tall`: at x and z, how high the wall there stands, metres; `room`: how much
    of its relief it has room for."""
    if not tiles:
        return tiles
    P, N = (np.vstack([q[k] for q in tiles]).astype(float) for k in (0, 1))
    first = np.cumsum([0] + [len(q[0]) for q in tiles])
    much = np.interp(tall(P[:, 0], P[:, 2]), (7, 22), (0, 1)) * np.interp(np.abs(N[:, 1]), [.7, .92], [1, 0]) * (1 if room is None else np.clip(room(P[:, 0], P[:, 2]), 0, 1))
    much = much * np.interp(_from_rim(tiles, P, first, 5.), [.5, 5], [0, 1])
    if not (much > 0).any():
        return tiles
    D = _looks(P, N, 9.)
    flat = D / np.maximum(np.hypot(D[:, 0], D[:, 2])[:, None], 1e-6)
    move, all_ = np.zeros(len(P)), np.zeros(len(P))
    for n, a in enumerate(AXES):  # (nearly all by the line that runs most along the wall: between two of them each cleft would be half as deep)
        w = np.clip(np.abs(-flat[:, 2] * a[0] + flat[:, 0] * a[1]) - .55, 0, 1) ** 9
        u, m = P[:, 0] * a[0] + P[:, 2] * a[1], w > 0
        move[m] -= w[m] * np.maximum.reduce([deep * _guts(u[m], P[m, 1], size, 70 + 13 * n + k) for k, (size, deep) in enumerate(GUTS)])
        all_ += w
    move = _shared(P, move / np.maximum(all_, 1e-12) * much, np.minimum)
    out = _moved(tiles, P, N, first, D, move, np.abs(move))
    dark = np.interp(-move, [.2, 2.6], [1, .5])  # it sees less of the sky in there (and the light that is left is the viewer's to work out)
    for q, i, j in zip(out, first, first[1:]):
        q[3][:, 0] = q[3][:, 0] * dark[i:j]
    return out


def cut(tiles: list, tall, up=None) -> list:
    """Tiles of a cliff's mesh (points, normals, colours, sky and bareness, quads) with the faces cut. `tall`: at x, y and z, how high the wall stands that a point is in, metres; `up`: and how high in it the point lies."""
    if not tiles:
        return tiles
    P, N = (np.vstack([q[k] for q in tiles]).astype(float) for k in (0, 1))
    first, high = np.cumsum([0] + [len(q[0]) for q in tiles]), tall(P[:, 0], P[:, 1], P[:, 2])
    much = np.interp(high, TALL, (0, 1)) * np.interp(np.abs(N[:, 1]), [.45, .7], [1, 0])
    if not (much > 0).any():
        return tiles
    much = much * np.interp(_from_rim(tiles, P, first, 9.), [.5, 9], [0, 1])
    lies = None if up is None else up(P[:, 0], P[:, 1], P[:, 2])
    D = _looks(P, N, 18.)
    D[:, 1] = 0
    D /= np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-6)
    off, N = _plumb(P, N, D, much)
    P = P + D * _shared(P, off, np.minimum)[:, None]
    move, all_, back, whole = np.zeros((4, len(P)))
    for n, a in enumerate(AXES):
        w = np.clip(np.abs(-D[:, 2] * a[0] + D[:, 0] * a[1]) - .55, 0, 1) ** 2
        u, m = P[:, 0] * a[0] + P[:, 2] * a[1], w > 0
        d = sum(deep * _folds(u[m], size, 11 * n + k) for k, (size, deep) in enumerate(LONG)) - SCAR[2] * _scars(u[m], P[m, 1], 40 + n)
        move[m] += w[m] * d
        all_ += w
        sharp = np.clip(w[m] / .2, 1e-6, None) ** 5  # (half of one bay and half of another are none)
        if up is not None:
            back[m] -= sharp * sum(deep * _bays(u[m], lies[m], np.maximum(high[m], 1), size, 70 + 9 * k + n, *rest) for k, (size, deep, *rest) in enumerate(BAYS))
        whole[m] += sharp
    move = _shared(P, (move / np.maximum(all_, 1e-6) + back / np.maximum(whole, 1e-9)) * much, np.minimum)
    return _moved(tiles, P, N, first, D, move, much)


def _moved(tiles: list, P: np.ndarray, N: np.ndarray, first: np.ndarray, D: np.ndarray, move: np.ndarray, much: np.ndarray) -> list:
    """The tiles with each point gone so far along `D`, and turned as the faces round it have turned."""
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
    return [(new[i:j].astype(q[0].dtype), n[i:j].astype(q[1].dtype), q[2], q[3].copy(), *q[4:]) for q, i, j in zip(tiles, first, first[1:])]
