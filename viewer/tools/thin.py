"""Fewer triangles for a mesh, its points left where they are."""
import heapq

import numpy as np


def thin(T, X, weight, count, lock, line):
    """Triangles fewer and fewer, each edge drawn in to one of its own ends where that changes these shapes least (Garland and Heckbert). `X` is
    shapes x points x 3; `line` marks points that may only move along their own kind: the middle of the face, seams, the rim."""
    n = X.shape[1]
    alive = {i: tuple(t) for i, t in enumerate(T)}
    round_ = [set() for _ in range(n)]
    for i, t in alive.items():
        for v in t:
            round_[v].add(i)
    Q = np.zeros((n, len(X), 4, 4))
    for i, t in alive.items():
        a, b, c = X[:, t[0]], X[:, t[1]], X[:, t[2]]
        m = np.cross(b - a, c - a)
        area = np.linalg.norm(m, axis=1, keepdims=True)
        p = np.concatenate([m / np.maximum(area, 1e-12), -np.sum(m * a, 1, keepdims=True) / np.maximum(area, 1e-12)], 1)
        K = p[:, :, None] * p[:, None, :] * area[..., None] / 6
        for v in t:
            Q[v] += K
    # an edge with nothing beyond it stays where it is
    side = {}
    for i, t in alive.items():
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            side.setdefault((min(a, b), max(a, b)), []).append(i)
    for (a, b), l in side.items():
        if len(l) == 1 and not (line[a] == 1 and line[b] == 1):
            t = alive[l[0]]
            m = np.cross(X[:, t[1]] - X[:, t[0]], X[:, t[2]] - X[:, t[0]])
            e = X[:, b] - X[:, a]
            q = np.cross(m, e)
            q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-12)
            p = np.concatenate([q, -np.sum(q * X[:, a], 1, keepdims=True)], 1)
            K = p[:, :, None] * p[:, None, :] * (np.sum(e * e, 1) * 0.5)[:, None, None]
            Q[a] += K
            Q[b] += K
    H = np.concatenate([X, np.ones(X.shape[:2] + (1,))], 2)
    # the wedge partners of a seam move together or not at all
    def cost(u, v):
        """u goes to v"""
        if lock[u]:
            return np.inf
        if line[u] and line[u] != line[v]:
            return np.inf
        h = H[:, v]
        q = Q[u] + Q[v]
        e = np.einsum("si,sij,sj->", h, q, h) * weight[u]
        d = np.sum((X[0, u] - X[0, v]) ** 2)
        return e + 1e-9 * d
    heap, stamp = [], [0] * n
    def push(u):
        near = {w for i in round_[u] for w in alive[i]} - {u}
        best = min(((cost(u, w), w) for w in near), default=(np.inf, -1))
        if best[0] < np.inf:
            heapq.heappush(heap, (best[0], u, best[1], stamp[u]))
    for u in range(n):
        if round_[u]:
            push(u)
    left = len(alive)
    while left > count and heap:
        e, u, v, s = heapq.heappop(heap)
        if s != stamp[u] or not round_[u] or not round_[v]:
            continue
        both = [i for i in round_[u] if v in alive[i]]
        rest = [i for i in round_[u] if v not in alive[i]]
        nu, nv = {w for i in round_[u] for w in alive[i]}, {w for i in round_[v] for w in alive[i]}
        ok = len((nu & nv) - {u, v}) == len(both)
        for i in rest:  # nothing may turn over
            t = alive[i]
            a, b, c = (X[:, w] for w in t)
            a2, b2, c2 = (X[:, v if w == u else w] for w in t)
            m, m2 = np.cross(b - a, c - a), np.cross(b2 - a2, c2 - a2)
            d = np.sum(m * m2, 1) / np.maximum(np.linalg.norm(m, axis=1) * np.linalg.norm(m2, axis=1), 1e-20)
            if d.min() < 0.25:
                ok = False
                break
        if not ok:
            stamp[u] += 1
            continue
        for i in both:
            for w in alive[i]:
                round_[w].discard(i)
            del alive[i]
        left -= len(both)
        for i in rest:
            alive[i] = tuple(v if w == u else w for w in alive[i])
            round_[v].add(i)
        round_[u] = set()
        Q[v] += Q[u]
        for w in {w for i in round_[v] for w in alive[i]}:
            stamp[w] += 1
            push(w)
    return np.array([alive[i] for i in sorted(alive)])


def rimmed(T, n):
    e = {}
    for t in T:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            k = tuple(sorted((t[a], t[b])))
            e[k] = e.get(k, 0) + 1
    r = np.zeros(n, int)
    r[[v for k, c in e.items() if c == 1 for v in k]] = 3
    return r
