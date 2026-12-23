"""What stands in a world as a camera sees it, as distances: every triangle of its houses and rock faces, not their outlines on the map."""

from __future__ import annotations

import numpy as np

from .camera import Camera

CLOSE = 0.3  # metres before the lens where the picture begins


def _before(V: np.ndarray, close: float) -> np.ndarray:
    """Triangles (n, 3, 3) in the camera's own axes, with what reaches behind the lens cut away."""
    far = -V[..., 2] - close
    n = (far > 0).sum(1)
    out = [V[n == 3]]
    for k in (1, 2):
        T, f = V[n == k], far[n == k]
        if not len(T):
            continue
        odd = (f > 0 if k == 1 else f <= 0).argmax(1)  # the corner that is alone on its side
        a, b, c = (T[np.arange(len(T)), (odd + i) % 3] for i in range(3))
        fa, fb, fc = (f[np.arange(len(T)), (odd + i) % 3][:, None] for i in range(3))
        p, q = a + (b - a) * fa / (fa - fb), a + (c - a) * fa / (fa - fc)
        out += [np.stack([a, p, q], 1)] if k == 1 else [np.stack([p, b, c], 1), np.stack([p, c, q], 1)]
    return np.concatenate(out)


def draw(P: np.ndarray, index: np.ndarray, cam: Camera, close: float = CLOSE, chunk: int = 4_000_000) -> np.ndarray:
    """One over the distance along the view of the nearest triangle under each pixel of the camera's picture; 0 where there is none.
    That number runs evenly across a flat surface in a picture, so it is filled in from the corners alone."""
    T = _before(((P - cam.position) @ cam.rotation())[index], close)
    q = 1 / -T[..., 2]
    return _fill(cam.cx + cam.f * T[..., 0] * q - 0.5, cam.cy - cam.f * T[..., 1] * q - 0.5, q, round(cam.width), round(cam.height), 0.0, chunk)


def roofs(P: np.ndarray, index: np.ndarray, g) -> np.ndarray:
    """How high the triangles reach over every cell of a grid, seen from straight above; -inf where there are none."""
    T = P[index]
    y, x = g.rc(T[..., 0], T[..., 2])
    return _fill(x, y, T[..., 1], g.n, g.n, -np.inf)


def _fill(x: np.ndarray, y: np.ndarray, q: np.ndarray, w: int, h: int, nothing: float, chunk: int = 4_000_000) -> np.ndarray:
    """The greatest of the triangles' values under each cell; `q` is that value at their corners."""
    out = np.full(w * h, nothing, np.float32)
    area = (x[:, 1] - x[:, 0]) * (y[:, 2] - y[:, 0]) - (x[:, 2] - x[:, 0]) * (y[:, 1] - y[:, 0])
    x0, x1 = np.ceil(x.min(1)).clip(0, w), np.floor(x.max(1)).clip(-1, w - 1)
    y0, y1 = np.ceil(y.min(1)).clip(0, h), np.floor(y.max(1)).clip(-1, h - 1)
    on = np.flatnonzero((x1 >= x0) & (y1 >= y0) & (np.abs(area) > 1e-9))
    x, y, q, area = x[on], y[on], q[on], area[on]
    x0, y0, wide, tall = (v[on].astype(np.int64) for v in (x0, y0, x1 - x0 + 1, y1 - y0 + 1))
    n = wide * tall
    ends = np.cumsum(n)
    first = 0
    while first < len(n):
        last = max(first + 1, int(np.searchsorted(ends, (ends[first - 1] if first else 0) + chunk, "right")))
        s = slice(first, last)
        t = np.repeat(np.arange(first, last), n[s])
        k = np.arange(len(t)) - np.repeat(np.cumsum(n[s]) - n[s], n[s])
        c, r = x0[t] + k % wide[t], y0[t] + k // wide[t]
        a = ((x[t, 1] - c) * (y[t, 2] - r) - (x[t, 2] - c) * (y[t, 1] - r)) / area[t]
        b = ((x[t, 2] - c) * (y[t, 0] - r) - (x[t, 0] - c) * (y[t, 2] - r)) / area[t]
        e = 1 - a - b
        m = (a >= -1e-6) & (b >= -1e-6) & (e >= -1e-6)
        np.maximum.at(out, (r * w + c)[m], (a * q[t, 0] + b * q[t, 1] + e * q[t, 2])[m].astype(np.float32))
        first = last
    return out.reshape(h, w)


def houses(w, cam: Camera, reach: float = 300.0) -> np.ndarray | None:
    """`draw` for all the buildings within reach that come into the frame. A camera at a window looks past the walls of its own house."""
    from .corners import clear
    b = w.data.get("buildings")
    if not b or not b["spans"]:
        return None
    S = np.array([s[1:] for s in b["spans"]], float)
    lo, hi = S[:, [2, 3, 4]], S[:, [5, 6, 7]]
    away = np.hypot(*(np.maximum(np.maximum(lo - cam.position, cam.position - hi), 0)[:, [0, 2]].T))
    corners = np.stack([np.where(np.array([i >> k & 1 for k in range(3)], bool), hi, lo) for i in range(8)], 1)
    v = (corners - cam.position) @ cam.rotation()
    d, a, u = -v[..., 2], cam.width / cam.f, cam.height / cam.f
    outside = (d < CLOSE).all(1) | (v[..., 0] > a * np.maximum(d, 0)).all(1) | (v[..., 0] < -a * np.maximum(d, 0)).all(1) | (v[..., 1] > u * np.maximum(d, 0)).all(1) | (v[..., 1] < -u * np.maximum(d, 0)).all(1)
    some = np.flatnonzero((away < reach) & ~outside)
    if not len(some):
        return None
    index = np.asarray(b["index"]).ravel()
    I = np.concatenate([index[int(S[i, 0]):int(S[i, 0] + S[i, 1])] for i in some]).reshape(-1, 3)
    own, I = np.unique(I, return_inverse=True)
    return draw(np.asarray(b["position"])[own].astype(float), I.reshape(-1, 3), cam, max(CLOSE, clear(w, cam) or 0))


def cliffs(w, cam: Camera, reach: float = 400.0) -> np.ndarray | None:
    """`draw` for the rock faces that have a skin of their own (cliffs.py)."""
    P, Q, n = [], [], 0
    for at, _, _, _, q in w.data.get("cliffs") or []:
        lo, hi = at.min(0), at.max(0)
        if len(q) and np.hypot(*np.maximum(np.maximum(lo - cam.position, cam.position - hi), 0)[[0, 2]]) < reach:
            P.append(at)
            Q.append(q + n)
            n += len(at)
    if not n:
        return None
    q = np.concatenate(Q)
    out = draw(np.concatenate(P).astype(float), np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), cam)
    return out if out.any() else None


def bridges(w, cam: Camera, reach: float = 2500.0) -> np.ndarray | None:
    """`draw` for what carries the bridges, but for ropes and rails."""
    from . import kit
    if not w.data.get("spans"):
        return None
    P, T, _ = kit.solid(w.data["spans"], .3)
    near = np.hypot(*(P[:, [0, 2]] - cam.position[[0, 2]]).T) < reach
    T = T[near[T].any(1)]
    if not len(T):
        return None
    out = draw(P, T, cam)
    return out if out.any() else None


def standing(w, cam: Camera) -> np.ndarray | None:
    """Houses, bridges and rock faces, whichever is nearer."""
    some = [v for v in (houses(w, cam), bridges(w, cam), cliffs(w, cam)) if v is not None]
    return np.maximum.reduce(some) if some else None
