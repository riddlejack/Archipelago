"""Letting go of points where neither the shape nor the light on it would show it.

A car is judged by what it mirrors, so a mesh of it has to be as true in its normals as in its places. The usual measure sees only
places and leaves big triangles any way round over a door, whose normals then wobble by some degrees between their corners: dents.
Here a point is a place and a normal together, six numbers, and an edge goes for as little change in either as there is (Garland and
Heckbert's quadrics in six dimensions). What stays is long triangles that lie along the car. Only points of the first mesh are kept, so each
is on the skin and has the skin's own normal.
"""
from __future__ import annotations

import heapq

import numpy as np


def _quadrics(x, t):
    p, q, r = x[t[:, 0]], x[t[:, 1]], x[t[:, 2]]
    e1 = q - p
    e1 /= np.maximum(np.linalg.norm(e1, axis=1, keepdims=True), 1e-12)
    e2 = r - p; e2 = e2 - (e2 * e1).sum(1, keepdims=True) * e1
    e2 /= np.maximum(np.linalg.norm(e2, axis=1, keepdims=True), 1e-12)
    a, b = (p * e1).sum(1), (p * e2).sum(1)
    k = x.shape[1]
    Q = np.zeros((len(t), k + 1, k + 1))
    Q[:, :k, :k] = np.eye(k) - e1[:, :, None] * e1[:, None] - e2[:, :, None] * e2[:, None]
    Q[:, :k, k] = Q[:, k, :k] = a[:, None] * e1 + b[:, None] * e2 - p
    Q[:, k, k] = (p * p).sum(1) - a * a - b * b
    w = np.linalg.norm(np.cross(q[:, :3] - p[:, :3], r[:, :3] - p[:, :3]), axis=1) / 2
    return Q * w[:, None, None]


def thin(v, n, t, tris, weigh=.08):
    """Down to `tris` triangles; a turn of one radian in the normal counts as much as `weigh` metres. `tris` may be several, biggest first."""
    many = np.iterable(tris); goals = list(tris) if many else [tris]
    x = np.concatenate([v, n * weigh], 1).astype(float); t = np.asarray(t, np.int64)
    T = _quadrics(x, t); V = np.zeros((len(v), 7, 7))
    for i in range(3):
        np.add.at(V, t[:, i], T)
    h = np.concatenate([x, np.ones((len(x), 1))], 1)
    faces = [tuple(f) for f in t.tolist()]
    at = [set() for _ in range(len(v))]  # the faces round each point
    for i, f in enumerate(faces):
        for a in f:
            at[a].add(i)
    live = [True] * len(v); age = [0] * len(v); left = len(faces); out = []
    P = v.astype(float).tolist()

    def price(a, others):
        """What it would cost to draw a into each of the others, or each into a: the lesser."""
        o = np.array(others)
        Q = V[a] + V[o]
        go = np.einsum("ij,ijk,ik->i", h[o], Q, h[o])          # a goes, the other stays
        come = np.einsum("j,ijk,k->i", h[a], Q, h[a])
        return np.maximum(go, 0), np.maximum(come, 0)
    e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1), axis=0)
    Q = V[e[:, 0]] + V[e[:, 1]]
    c = np.stack([np.einsum("ij,ijk,ik->i", h[e[:, 1 - s]], Q, h[e[:, 1 - s]]) for s in (0, 1)], 1)
    s = c.argmin(1)
    heap = list(zip(np.maximum(c.min(1), 0).tolist(), e[np.arange(len(e)), s].tolist(), e[np.arange(len(e)), 1 - s].tolist(), [0] * len(e), [0] * len(e)))
    heapq.heapify(heap)

    def turned(a, b, dead):
        """Whether a face would be folded over, or drawn out to a needle, with a moved onto b."""
        bx, by, bz = P[b]
        for i in at[a]:
            if i in dead:
                continue
            f = faces[i]; k = f.index(a)
            ax, ay, az = P[a]; px, py, pz = P[f[(k + 1) % 3]]; qx, qy, qz = P[f[(k + 2) % 3]]
            ux, uy, uz = qx - px, qy - py, qz - pz

            def cross(x, y, z):
                x -= px; y -= py; z -= pz
                return uy * z - uz * y, uz * x - ux * z, ux * y - uy * x
            m, w = cross(ax, ay, az), cross(bx, by, bz)
            l, k2 = (m[0] ** 2 + m[1] ** 2 + m[2] ** 2) ** .5, (w[0] ** 2 + w[1] ** 2 + w[2] ** 2) ** .5
            if m[0] * w[0] + m[1] * w[1] + m[2] * w[2] < .8 * l * k2 or k2 < 1e-3 * (ux * ux + uy * uy + uz * uz):
                return True
        return False
    for goal in goals:
        while left > goal and heap:
            _, a, b, u, w = heapq.heappop(heap)
            if not (live[a] and live[b]) or age[a] != u or age[b] != w:
                continue
            dead = at[a] & at[b]
            ra = {p for i in at[a] for p in faces[i]}; rb = {p for i in at[b] for p in faces[i]}
            if len(dead) != 2 or len(ra & rb) != 4 or turned(a, b, dead):
                continue
            for i in dead:
                for p in faces[i]:
                    at[p].discard(i)
                faces[i] = None
            for i in at[a]:
                faces[i] = tuple(b if p == a else p for p in faces[i])
                at[b].add(i)
            at[a] = set(); live[a] = False; age[b] += 1; left -= 2
            V[b] += V[a]
            near = [p for p in {p for i in at[b] for p in faces[i]} if p != b]
            go, come = price(b, near)
            for p, g, c_ in zip(near, go.tolist(), come.tolist()):
                heapq.heappush(heap, (g, b, p, age[b], age[p]) if g < c_ else (c_, p, b, age[p], age[b]))
        f = np.array([q for q in faces if q], np.int64)
        used, inv = np.unique(f, return_inverse=True)
        out.append((used, inv.reshape(-1, 3)))
    return out if many else out[0]
