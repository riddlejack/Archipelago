"""What a camera at a spot should see: skyline, ridges, tree tops, roof lines, shores and kerbs, as points in the world."""

from __future__ import annotations

import math
from dataclasses import dataclass

import cv2
import numpy as np

from . import surface

FAR = 400.0  # metres: what a person would call the skyline starts beyond the houses across the street
KINDS = ("skyline", "ridge", "shore", "road", "corner", "eave")


@dataclass
class Fan:
    """Rays marched out from an eye over the tops of everything."""
    eye: np.ndarray
    az: np.ndarray  # degrees, increasing, not wrapped
    d: np.ndarray  # distances sampled
    elev: np.ndarray  # (az, d) degrees, tops
    best: np.ndarray  # running highest, before each sample

    @property
    def skyline(self) -> np.ndarray:
        return np.maximum(self.best[:, -1], self.elev[:, -1])

    def skyline_distance(self) -> np.ndarray:
        return self.d[self.elev.argmax(1)]

    def sees(self, P: np.ndarray, slack: float = 0.12) -> np.ndarray:
        """Is each world point clear of everything nearer to the eye?"""
        v = P - self.eye
        h = np.hypot(v[:, 0], v[:, 2])
        a = np.degrees(np.arctan2(v[:, 0], -v[:, 2]))
        a = self.az[0] + (a - self.az[0]) % 360
        i = np.rint((a - self.az[0]) / (self.az[1] - self.az[0])).astype(int)
        ok = i < len(self.az)
        i = np.minimum(i, len(self.az) - 1)
        j = np.searchsorted(self.d, h * 0.985 - 1.0) - 1
        e = np.degrees(np.arctan2(v[:, 1], h))
        return ok & ((j < 0) | (e + slack >= self.best[i, np.clip(j, 0, len(self.d) - 1)]))


def fan(w, eye, lo: float, hi: float, step: float = 0.05, far: float = 120000, what: str = "top", start: float = 1.5, grow: float = .0045) -> Fan:
    d = [start]
    while d[-1] < far:
        d.append(d[-1] + max(0.7, d[-1] * grow))
    d = np.array(d)
    az = np.arange(lo, hi + step / 2, step)
    a = np.radians(az)[:, None]
    x, z = eye[0] + np.sin(a) * d, eye[2] - np.cos(a) * d
    y = w.height(x.ravel(), z.ravel(), what).reshape(x.shape)
    e = np.degrees(np.arctan2(y - eye[1], d)).astype(np.float32)
    run = np.maximum.accumulate(e, 1)
    best = np.concatenate([np.full((len(az), 1), -90, np.float32), run[:, :-1]], 1)
    return Fan(np.asarray(eye, float), az, d, e, best)


@dataclass
class Lines:
    """Points along contours, with the neighbour along the contour, so a camera can turn each into a pixel and a direction."""
    P: np.ndarray
    Q: np.ndarray
    kind: np.ndarray  # index into KINDS
    weight: np.ndarray

    def __add__(self, o: "Lines") -> "Lines":
        return Lines(np.vstack([self.P, o.P]), np.vstack([self.Q, o.Q]), np.append(self.kind, o.kind), np.append(self.weight, o.weight))

    def take(self, m) -> "Lines":
        return Lines(self.P[m], self.Q[m], self.kind[m], self.weight[m])


def none() -> Lines:
    return Lines(np.zeros((0, 3)), np.zeros((0, 3)), np.zeros(0, int), np.zeros(0))


def silhouettes(f: Fan) -> Lines:
    """Where near things end against far ones: the skyline, and every ridge, tree top and roof below it."""
    vis = f.elev >= f.best
    n, m = f.elev.shape
    idx = np.where(vis, np.arange(m), m)
    nxt = np.minimum.accumulate(idx[:, ::-1], 1)[:, ::-1]  # next visible at or after
    after = np.concatenate([nxt[:, 1:], np.full((n, 1), m)], 1)
    gap = np.where(after < m, f.d[np.minimum(after, m - 1)] / f.d - 1, 9)
    edge = vis & (gap > 0.05) & (np.where(after < m, f.d[np.minimum(after, m - 1)] - f.d, 1e9) > 4)
    i, j = np.nonzero(edge)
    a, e, d = np.radians(f.az[i]), np.radians(f.elev[i, j]), f.d[j]
    P = np.column_stack([f.eye[0] + np.sin(a) * d, f.eye[1] + np.tan(e) * d, f.eye[2] - np.cos(a) * d])
    last = after[i, j] >= m
    # the neighbour is the same contour one ray over: the edge there at nearly the same distance
    Q, ok = P.copy(), np.zeros(len(P), bool)
    start = np.searchsorted(i, np.arange(n + 1))
    for k in range(n - 1):
        A, B = slice(start[k], start[k + 1]), slice(start[k + 1], start[k + 2] if k + 2 <= n else len(i))
        if A.stop == A.start or B.stop == B.start:
            continue
        da, db = np.log(d[A])[:, None], np.log(d[B])[None]
        q = np.abs(da - db)
        b = q.argmin(1)
        good = q[np.arange(len(b)), b] < 0.06
        both = last[A] & last[B][-1]
        b = np.where(both, B.stop - B.start - 1, b)
        ok[A] = good | both
        Q[A] = P[B][b]
    kind = np.where(last, 0, 1)
    return Lines(P[ok], Q[ok], kind[ok], np.where(last, 1.0, 0.35)[ok])


def _outline(w, mask: np.ndarray, grid, kind: int, weight: float, lift: float = 0.0, water: np.ndarray | None = None, every: int = 2) -> Lines:
    P, Q = [], []
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    for c in cs:
        c = c[:, 0].astype(float)
        if len(c) < 24:
            continue
        s = cv2.blur(np.vstack([c[-4:], c, c[:4]]), (1, 7))[4:-4]  # the raster's stairs smoothed away
        on = (c[:, 0] > 2) & (c[:, 1] > 2) & (c[:, 0] < grid.n - 3) & (c[:, 1] < grid.n - 3)
        q = np.roll(s, -3, 0)
        keep = on & np.roll(on, -3)
        P.append(s[keep][::every])
        Q.append(q[keep][::every])
    if not P:
        return none()
    P, Q = np.vstack(P), np.vstack(Q)
    out = []
    for p in (P, Q):
        x, z = (p[:, 0] + 0.5) * grid.cell - grid.half + grid.cx, (p[:, 1] + 0.5) * grid.cell - grid.half + grid.cz
        out.append(np.column_stack([x, w.height(x, z) + lift, z]))
    return Lines(out[0], out[1], np.full(len(P), kind), np.full(len(P), weight))


def marks(w) -> Lines:
    """Shorelines and the edges of roads and paths."""
    out = none()
    if not w.data.get("classes"):
        return out
    g, k = w.data["fine"], w.data["classes"][0]
    wet = w.data.get("wet", {})
    if wet.get(0) is not None:
        L = _outline(w, np.kron(wet[0], np.ones((2, 2), np.uint8)), g, 2, 0.8)
        out = out + _level(w, L)
    if wet.get(1) is not None:
        m = wet[1]
        L = _outline(w, m, w.grids[1], 2, 0.6, every=1)
        out = out + _level(w, L).take(~w.grids[0].contains(L.P[:, 0], L.P[:, 2]))
    road = np.isin(k, (surface.ASPHALT, surface.PAVING))
    return out + _outline(w, cv2.morphologyEx(road.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)), g, 3, 0.4)


def _level(w, L: Lines) -> Lines:
    """Shores lie at the water's level, not on its bed."""
    import shapely
    bodies = [q for q in w.data.get("water") or [] if q.get("level") is not None]
    if bodies and len(L.P):
        t = shapely.STRtree([q["poly"] for q in bodies])
        i, j = t.query(shapely.points(L.P[:, 0], L.P[:, 2]), predicate="dwithin", distance=12)
        lev = np.array([q["level"] for q in bodies])
        for A in (L.P, L.Q):
            A[i, 1] = lev[j]
    return L


def edges(w, reach: float = 900) -> Lines:
    """Upright corners and top edges of the buildings, from the mesh the viewer draws."""
    out = none()
    J = w.data.get("footprints") or []
    if not J:
        return out
    mesh = w.data["buildings"]
    top = {s[0]: (s[7], s[7]) for s in mesh["spans"]}
    P, Q, K, W = [], [], [], []
    for (poly, _, near), key in zip(J, w.data["footprint_keys"]):
        if key not in top:
            continue
        c = poly.centroid
        if math.hypot(c.x, c.y) > reach:
            continue
        eave, _ = top[key]
        xy = np.asarray(poly.exterior.coords)
        base = w.height(xy[:, 0], xy[:, 1])
        d = np.roll(xy[:-1], -1, 0) - xy[:-1]
        turn = np.abs(np.sin(np.arctan2(d[:, 1], d[:, 0]) - np.arctan2(np.roll(d, 1, 0)[:, 1], np.roll(d, 1, 0)[:, 0])))
        for i in range(len(xy) - 1):
            if turn[i] > 0.35:
                t = np.linspace(0.05, 0.97, max(4, int((eave - base[i]) / 1.2)))[:, None]
                a, b = np.array([xy[i, 0], base[i], xy[i, 1]]), np.array([xy[i, 0], eave, xy[i, 1]])
                p = a + (b - a) * t
                P.append(p); Q.append(p + (b - a) * 0.02); K.append(np.full(len(p), 4)); W.append(np.full(len(p), 0.7))
            L = math.hypot(*d[i])
            if L > 2:
                t = np.linspace(0.04, 0.96, max(4, int(L / 1.2)))[:, None]
                a, b = np.array([xy[i, 0], eave, xy[i, 1]]), np.array([xy[i + 1, 0], eave, xy[i + 1, 1]])
                p = a + (b - a) * t
                P.append(p); Q.append(p + (b - a) * 0.02); K.append(np.full(len(p), 5)); W.append(np.full(len(p), 0.6))
    if not P:
        return out
    return Lines(np.vstack(P), np.vstack(Q), np.concatenate(K), np.concatenate(W))
