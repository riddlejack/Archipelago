"""What hangs before the lens. The map of heights that the views are chosen by knows a house by its outline; its balconies, bay windows, awnings and eaves come later, with its walls. A first view over
Valparaíso had a third of its breadth shut off by the underside of a balcony that nobody had known of when the spot was chosen."""
from __future__ import annotations

import math

import numpy as np

NEAR, MUCH = 8.0, .05  # metres within which a thing is in the way, and the share of the picture from which on it is
RAYS = 48, 27


def _triangles(w, x: float, z: float) -> np.ndarray:
    """The buildings' triangles with a corner within reach of a spot."""
    m = (w.data.get("buildings") or {}) if isinstance(w.data.get("buildings"), dict) else {}
    if not len(m.get("index", ())):
        return np.zeros((0, 3, 3))
    P, reach = m["position"], NEAR + 5
    near = (np.abs(P[:, 0] - x) < reach) & (np.abs(P[:, 2] - z) < reach)
    return P[m["index"][near[m["index"]].any(1)]].astype(np.float64) if near.any() else np.zeros((0, 3, 3))


def _rays(view: dict) -> np.ndarray:
    half = math.tan(math.radians((view.get("lens") or 48) / 2))
    u, v = np.meshgrid((np.arange(RAYS[0]) + .5) / RAYS[0] * 2 - 1, 1 - (np.arange(RAYS[1]) + .5) / RAYS[1] * 2)
    a, p = math.radians(view["yaw"]), math.radians(view["pitch"])
    ahead, right = np.array([math.sin(a) * math.cos(p), math.sin(p), -math.cos(a) * math.cos(p)]), np.array([math.cos(a), 0, math.sin(a)])
    d = ahead + (u * half * 16 / 9)[..., None] * right + (v * half)[..., None] * np.cross(right, ahead)
    return (d / np.linalg.norm(d, axis=-1, keepdims=True)).reshape(-1, 3)


def shut(view: dict, T: np.ndarray) -> float:
    """The share of a view's picture that these triangles cover from close by, at the height of the eyes or over it."""
    if not len(T):
        return 0.0
    d, eye = _rays(view), np.array([view["x"], view["y"], view["z"]])
    a, e1, e2 = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    s, hit = eye - a, np.zeros(len(d), bool)
    q = np.cross(s, e1)
    far = np.einsum("ij,ij->i", e2, q)
    for i in range(0, len(d), 256):
        h = np.cross(d[i:i + 256, None], e2[None])
        k = np.einsum("rtj,tj->rt", h, e1)
        with np.errstate(divide="ignore", invalid="ignore"):
            u, v, t = np.einsum("rtj,tj->rt", h, s) / k, d[i:i + 256] @ q.T / k, far / k
            # (the terrace one stands on and its parapet are no trouble)
            hit[i:i + 256] = ((u >= 0) & (v >= 0) & (u + v <= 1) & (t > .05) & (t < NEAR) & (t * d[i:i + 256, 1:2] > -.3)).any(1)
    return float(hit.mean())


def out_from(w, view: dict, open_) -> dict:
    """The same look from a few steps aside, where a house's own parts hang in it: from the nearest spot that is as good as free of them."""
    T = _triangles(w, view["x"], view["z"])
    was = shut(view, T)
    if was <= MUCH:
        return view
    a = np.arange(0, 2 * np.pi, np.pi / 4)
    r = np.repeat([1.5, 3.0, 4.5], len(a))
    a = np.tile(a, 3)
    x, z = view["x"] + r * np.sin(a), view["z"] - r * np.cos(a)
    best, least = view, was
    here = float(w.height(view["x"], view["z"])[0])
    for i in np.flatnonzero(open_(x, z)):
        y = float(w.height(x[i], z[i])[0])
        if abs(y - here) > 1.5:
            continue
        one = dict(view, x=round(float(x[i]), 2), z=round(float(z[i]), 2), y=round(view["y"] + y - here, 2))
        if (now := shut(one, T)) < least - .01:
            best, least = one, now
            if now <= MUCH / 2:
                break
    return best
