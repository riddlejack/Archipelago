"""A quick picture without a browser: what stands where, how large, in which colour and with how many windows, in seconds and by numpy alone.

The page draws a world as it will be seen, and takes minutes to open where there is no graphics card. Whoever is telling a tower in parts, or has
just said that a row of houses is ochre, wants to know whether the arcade sits on its columns, not how the light falls through it. Here every
triangle goes through one buffer of distances (solid.py): walls get their windows from the same tables that the page's shader reads, things their
colours, the ground its map, trees are plain crowns, and the sun throws one hard shadow. No stone, no glass, no sky worth looking at.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np

from .camera import Camera

NEAR = .25
SKY, HAZE = np.array([.50, .66, .86]), np.array([.72, .79, .86])


class Soup:
    """Triangles from several sources, each with its colour; those of house walls know their row in the table of walls."""

    def __init__(self):
        self.T, self.C, self.R, self.U = [], [], [], []

    def add(self, T, C, row=None, uv=None) -> None:
        """Corners (n, 3, 3), a linear colour each, and of a wall its row and the corners' metres along it."""
        if len(T):
            self.T.append(np.asarray(T, np.float32))
            self.C.append(np.broadcast_to(np.asarray(C, np.float32), (len(T), 3)))
            self.R.append(np.zeros(len(T), np.int64) if row is None else np.asarray(row, np.int64))
            self.U.append(np.zeros((len(T), 3), np.float32) if uv is None else np.asarray(uv, np.float32))

    def all(self):
        return tuple(np.concatenate(v) for v in (self.T, self.C, self.R, self.U))


def _which(x, y, q, w, h, chunk=6_000_000):
    """The greatest of the triangles' values under each pixel, and whose it is (-1: nobody's)."""
    out, who = np.zeros(w * h, np.float32), np.full(w * h, -1, np.int64)
    area = (x[:, 1] - x[:, 0]) * (y[:, 2] - y[:, 0]) - (x[:, 2] - x[:, 0]) * (y[:, 1] - y[:, 0])
    x0, x1 = np.ceil(x.min(1)).clip(0, w), np.floor(x.max(1)).clip(-1, w - 1)
    y0, y1 = np.ceil(y.min(1)).clip(0, h), np.floor(y.max(1)).clip(-1, h - 1)
    on = np.flatnonzero((x1 >= x0) & (y1 >= y0) & (np.abs(area) > 1e-9))
    x, y, q, area = x[on], y[on], q[on], area[on]
    x0, y0, wide, tall = (v[on].astype(np.int64) for v in (x0, y0, x1 - x0 + 1, y1 - y0 + 1))
    n = wide * tall
    ends, first = np.cumsum(n), 0
    while first < len(n):
        last = max(first + 1, int(np.searchsorted(ends, (ends[first - 1] if first else 0) + chunk, "right")))
        s = slice(first, last)
        t = np.repeat(np.arange(first, last), n[s])
        k = np.arange(len(t)) - np.repeat(np.cumsum(n[s]) - n[s], n[s])
        c, r = x0[t] + k % wide[t], y0[t] + k // wide[t]
        a = ((x[t, 1] - c) * (y[t, 2] - r) - (x[t, 2] - c) * (y[t, 1] - r)) / area[t]
        b = ((x[t, 2] - c) * (y[t, 0] - r) - (x[t, 0] - c) * (y[t, 2] - r)) / area[t]
        m = (a >= -1e-6) & (b >= -1e-6) & (a + b <= 1 + 1e-6)
        at, t, v = (r * w + c)[m], t[m], (a * q[t, 0] + b * q[t, 1] + (1 - a - b) * q[t, 2])[m].astype(np.float32)
        np.maximum.at(out, at, v)
        top = v >= out[at]
        who[at[top]] = on[t[top]]
        first = last
    return out, who


def _clip(V, close=NEAR):
    """Triangles in the camera's axes with what lies behind the lens cut away, and which each was."""
    far = -V[..., 2] - close
    n = (far > 0).sum(1)
    out, own = [V[n == 3]], [np.flatnonzero(n == 3)]
    for k in (1, 2):
        i = np.flatnonzero(n == k)
        T, f = V[i], far[i]
        if not len(i):
            continue
        odd = (f > 0 if k == 1 else f <= 0).argmax(1)
        a, b, c = (T[np.arange(len(T)), (odd + j) % 3] for j in range(3))
        fa, fb, fc = (f[np.arange(len(T)), (odd + j) % 3][:, None] for j in range(3))
        p, q = a + (b - a) * fa / (fa - fb), a + (c - a) * fa / (fa - fc)
        out += [np.stack([a, p, q], 1)] if k == 1 else [np.stack([p, b, c], 1), np.stack([p, c, q], 1)]
        own += [i] * k
    return np.concatenate(out), np.concatenate(own)


def _windows(col, P, u, row, tables, cell):
    """House walls with their windows, as the page's shader has them in outline: bays along the wall, floors up it."""
    rows, facts = tables
    r = rows[row]
    f = facts[r[:, 0].astype(int)]
    L, ground, first, storey, floors, bays = r[:, 1].clip(.3), r[:, 2], r[:, 3], r[:, 4].clip(1), r[:, 5], r[:, 6]
    y, bw = P[:, 1], L / bays.clip(1)
    under = y < first
    ww, wh, sill = f[:, 20], f[:, 21], f[:, 22]
    ww = np.minimum(ww, bw * .92)
    fu = np.abs(u % bw - bw / 2)
    fv = np.where(under, y - ground, (y - first) % storey)
    room = np.where(under, first - ground, storey)
    sill = np.where(under, np.maximum(sill, .5), sill)
    top = np.minimum(sill + wh, room - .15)
    seen = (bays > .5) & (y > ground) & (y < first + floors * storey)
    hole = seen & (fu < ww / 2) & (fv > sill) & (fv < top)
    rim = seen & ~hole & (fu < ww / 2 + .13) & (fv > sill - .13) & (fv < top + .16)
    shop = seen & under & (f[:, 11] > .5) & (fv > .4) & (fv < room - .7) & (fu < bw / 2 - .15)
    line = (np.abs(fu) < np.maximum(.03, .5 * cell)) | (np.abs(fv - (sill + top) / 2) < np.maximum(.03, .5 * cell))
    fine = cell < .35  # further off a window is less than a pixel and only greys its wall
    glass = np.array([.045, .058, .07])
    share = np.where(seen, ww * (top - sill).clip(0) / (bw * room.clip(1)), 0)[:, None]
    out = np.where(fine[:, None], col, col * (1 - share) + glass * share)
    out[rim & fine] = f[rim & fine, 8:11]
    out[hole & fine] = glass
    out[hole & fine & line & (cell < .12)] = f[hole & fine & line & (cell < .12), 12:15]
    out[shop & fine] = glass * 1.6
    door = r[:, 8]
    d = seen & under & (door >= 0) & (np.floor(u / bw) == door) & (fu < .55) & (fv < 2.3)
    out[d & fine] = f[d & fine, 16:19]
    return out


def picture(soup: Soup, cam: Camera, tables=None, sun=(-.55, .62, .56), ground=None, shade: bool = True) -> np.ndarray:
    """The soup as seen, (h, w, 3) uint8. `ground`: a colour for a spot, as f(x, z) -> (n, 3), for triangles whose row is -1."""
    T, C, R, U = soup.all()
    big = Camera(cam.width * 2, cam.height * 2, cam.x, cam.y, cam.z, cam.yaw, cam.pitch, cam.roll, cam.f * 2)
    w, h = round(big.width), round(big.height)
    V, own = _clip((T - cam.position) @ big.rotation())
    q = 1 / -V[..., 2]
    depth, who = _which(big.cx + big.f * V[..., 0] * q - .5, big.cy - big.f * V[..., 1] * q - .5, q, w, h)
    up = np.linspace(1, 0, h)[:, None, None]
    out = np.broadcast_to(HAZE * (1 - up) + SKY * up, (h, w, 3)).copy()
    out[max(0, math.ceil(big.cy + big.f * math.tan(math.radians(big.pitch)) + 1)):] = HAZE * .93  # where the ground ends before the horizon does
    out = out.reshape(-1, 3)
    on = np.flatnonzero(who >= 0)
    if len(on):
        t = own[who[on]]
        d = 1 / depth[on]
        ray = np.column_stack([(on % w + .5 - big.cx) / big.f, -(on // w + .5 - big.cy) / big.f, np.full(len(on), -1.0)])
        P = cam.position + (ray * d[:, None]) @ big.rotation().T
        a, b, c = (T[t, i].astype(float) for i in range(3))
        n = np.cross(b - a, c - a)
        size = np.linalg.norm(n, axis=1).clip(1e-9)
        n = n / size[:, None]
        n *= np.where((n * (cam.position - P)).sum(1) < 0, -1, 1)[:, None]
        col = C[t].astype(float)
        if ground is not None and (m := R[t] < 0).any():
            col[m] = ground(P[m, 0], P[m, 2])
        if tables is not None and (m := R[t] > 0).any():
            k = t[m]
            na = np.cross(b[m] - a[m], c[m] - a[m])
            s2 = (na * na).sum(1).clip(1e-12)
            v = (np.cross(P[m] - a[m], c[m] - a[m]) * na).sum(1) / s2
            z = (np.cross(b[m] - a[m], P[m] - a[m]) * na).sum(1) / s2
            along = U[k, 0] * (1 - v - z) + U[k, 1] * v + U[k, 2] * z
            col[m] = _windows(col[m], P[m], along, R[k], tables, d[m] / big.f * 2)
        s = np.asarray(sun, float) / np.linalg.norm(sun)
        light = (n @ s).clip(0)
        if shade:
            light = light * _lit(T, P, n, s, cam)
        col = col * (.42 + .16 * n[:, 1:2] + 1.0 * light[:, None])
        fog = (1 - np.exp(-d / 2600))[:, None]
        out[on] = _srgb(col) * (1 - fog) + HAZE * fog
        # a thin line where one thing stands before another
        z = np.zeros(w * h)
        z[on] = d
        z = z.reshape(h, w)
        near = np.where(z > 0, z, 1e4)
        edge = np.zeros((h, w), bool)
        for ax in (0, 1):
            j = np.abs(np.diff(near, axis=ax, append=np.take(near, [-1], ax)))
            edge |= j > .02 * near + .25
        out = out.reshape(h, w, 3)
        out[edge & (z > 0) & (z < 140)] *= .62
    out = out.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))
    return (out.clip(0, 1) * 255).astype(np.uint8)


def _srgb(c):
    c = np.asarray(c, float).clip(0, None)
    return np.where(c < .0031308, c * 12.92, 1.055 * c.clip(1e-6) ** (1 / 2.4) - .055)


def _lit(T, P, n, s, cam, size=1200):
    """1 where the sun reaches a spot, 0 where something stands before it."""
    r = np.cross([0, 1, 0], s)
    r /= np.linalg.norm(r)
    u = np.cross(s, r)
    lo, hi = np.percentile(P @ np.stack([r, u], 1), (1, 99), axis=0)
    span = max(float((hi - lo).max()), 5) * 1.05
    k = size / span
    V = T.astype(float) @ np.stack([r, u, s], 1)
    x, y = (V[..., 0] - lo[0]) * k, (V[..., 1] - lo[1]) * k
    near = np.abs(V[..., 2]).max() + 10
    top, _ = _which(x, y, V[..., 2] + near, size, size)
    q = (P + n * max(.06, 1.2 / k)) @ np.stack([r, u, s], 1)
    i, j = np.rint((q[:, 0] - lo[0]) * k).astype(int), np.rint((q[:, 1] - lo[1]) * k).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < size) & (j < size)
    out = np.ones(len(P))
    out[ok] = q[ok, 2] + near > top[j[ok] * size + i[ok]] - max(.08, 1.5 / k)
    return out


# ------------------------------------------------------------------------------------------------ what there is to draw

def _kit(M, by=(0.0, 0.0, 0.0)):
    from . import kit as K
    P, T, C = K.solid(K.pack(M), .02)
    return (P + np.asarray(by))[T], C[T[:, 0]] if len(T) else C


def _crowns(T: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Trees as six-sided lanterns on a stick."""
    k = np.arange(7) * math.pi / 3
    ring = np.stack([np.cos(k), np.zeros(7), np.sin(k)], 1)
    x, y, z, h, r = (T[:, i] for i in range(5))
    at = np.stack([x, y, z], 1)
    lay = lambda up, wide: at[:, None] + ring[None] * (r * wide)[:, None, None] + np.array([0, 1, 0]) * (h * up)[:, None, None]
    tip, mid, low = np.broadcast_to((at + np.array([0, 1, 0]) * h[:, None])[:, None], (len(T), 7, 3)), (lay(.78, .72), lay(.5, 1.0)), lay(.24, .45)
    A, S = [], []
    for a, b, s in ((tip, mid[0], 1.15), (mid[0], mid[1], 1.0), (mid[1], low, .75)):
        A += [np.stack([a[:, i], b[:, i], b[:, i + 1]], 1) for i in range(6)] + [np.stack([a[:, i], b[:, i + 1], a[:, i + 1]], 1) for i in range(6)]
        S += [s] * 12
    stem = lay(0, .06), lay(.3, .05)
    C = [T[:, 6:9] * s for s in S]
    for i in range(0, 6, 2):
        A.append(np.stack([stem[0][:, i], stem[0][:, i + 2], stem[1][:, i]], 1))
        A.append(np.stack([stem[1][:, i], stem[0][:, i + 2], stem[1][:, i + 2]], 1))
        C += [np.full((len(T), 3), (.10, .075, .05))] * 2
    return np.concatenate(A), np.concatenate(C)


def scene(w, x: float, z: float, reach: float = 420.0) -> tuple[Soup, tuple | None, object]:
    """What stands within reach of a spot in a built world, its tables of walls, and the colours of its ground."""
    s = Soup()
    tables = None
    if b := w.data.get("buildings"):
        S = np.array([q[1:] for q in b["spans"]], float)
        away = np.hypot(np.maximum(np.maximum(S[:, 2] - x, x - S[:, 5]), 0), np.maximum(np.maximum(S[:, 4] - z, z - S[:, 7]), 0))
        index = np.asarray(b["index"]).reshape(-1, 3)
        some = [index[int(q[0]) // 3:int(q[0] + q[1]) // 3] for q in S[away < reach]]
        if some:
            I = np.concatenate(some)
            f, kind = b["facts"][b["building"][I[:, 0]]], np.asarray(b["kind"])[I[:, 0]]
            roof, trim = np.isin(kind, (1, 2)), np.isin(kind, (4, 7))
            col = np.where(roof[:, None], f[:, 4:7], np.where(trim[:, None], f[:, 8:11], f[:, 0:3]))
            col = np.where(np.isin(kind, (5, 13))[:, None], .05, np.where((kind == 6)[:, None], f[:, 16:19], np.where((kind == 11)[:, None], (.05, .06, .07), col)))
            row = np.where(kind == 0, np.asarray(b["row"])[I[:, 0]], 0)
            s.add(np.asarray(b["position"])[I], col, row, np.asarray(b["uv"])[I][..., 0])
            tables = np.asarray(b["rows"]), np.asarray(b["facts"])
    if w.data.get("spans"):
        from . import kit as K
        P, T, C = K.solid(w.data["spans"], .02)
        T = T[np.hypot(P[T[:, 0], 0] - x, P[T[:, 0], 2] - z) < reach]
        s.add(P[T], C[T[:, 0]] if len(T) else C)
    if len(trees := w.data.get("trees", ())):
        near = trees[np.hypot(trees[:, 0] - x, trees[:, 2] - z) < min(reach, 260)]
        if len(near):
            s.add(*_crowns(near.astype(float)))
    for g, G, step, rim in ((w.grids[0], w.ground[0], 2, None), (w.grids[1], w.ground[1], 4, w.grids[0])):
        i = np.arange(0, g.n, step)
        X, Z = (a[np.ix_(i, i)] for a in g.centres())
        Q = np.stack([X, G[np.ix_(i, i)], Z], -1)
        m = np.hypot(X - x, Z - z) < (reach if rim is None else 4 * reach)
        if rim is not None:
            m &= (np.abs(X - rim.cx) > rim.half - 6) | (np.abs(Z - rim.cz) > rim.half - 6)
        a, b, c, d = Q[:-1, :-1][m[:-1, :-1]], Q[:-1, 1:][m[:-1, :-1]], Q[1:, 1:][m[:-1, :-1]], Q[1:, :-1][m[:-1, :-1]]
        for t in (np.stack([a, c, b], 1), np.stack([a, d, c], 1)):
            s.add(t, (.2, .2, .15), np.full(len(t), -1))

    def ground(px, pz):
        from . import surface
        out = np.full((len(px), 3), .2)
        for r in (1, 0):
            g = w.data["fine"] if r == 0 else w.grids[r]
            K, C = w.data["classes"][r], w.data["colours"][r]
            i, j = (np.rint(v).astype(int) for v in g.rc(px, pz))
            ok = (i >= 0) & (j >= 0) & (i < g.n) & (j < g.n)
            c = np.asarray(C)[i[ok], j[ok]].astype(float)
            k = K[i[ok], j[ok]]
            c[k == surface.ASPHALT] = c[k == surface.ASPHALT] * .5 + .06
            out[ok] = c
        return out
    return s, tables, ground


def views(w, cams: list[Camera]) -> list[np.ndarray]:
    from .geo import direction, sun
    alt, az = sun(w.frame.lat, w.frame.lon, w.when)
    if alt < 14:
        alt, az = 45, 200
    s = direction(alt, az)

    def one(c):
        soup, tables, ground = scene(w, c.x + 60 * math.sin(math.radians(c.yaw)), c.z - 60 * math.cos(math.radians(c.yaw)))
        return picture(soup, c, tables, s, ground)
    return _each(one, cams)


_now = None


def _each(f, some: list) -> list:
    """f of each, side by side where the machine can: a forked process has the world without being sent it."""
    global _now
    import multiprocessing as mp
    import os
    many = min(len(some), os.cpu_count() or 1, 4)
    if many < 2 or "fork" not in mp.get_all_start_methods() or sys.platform == "darwin":
        return [f(q) for q in some]
    _now = f
    try:
        with mp.get_context("fork").Pool(many) as p:
            return p.map(_do, some, 1)
    finally:
        _now = None


def _do(q):
    return _now(q)


class Shots:
    """Sketches of a world that stays as it is, each made once. What it needs of the world is taken before that is changed."""

    def __init__(self, w, folder: Path, mark: str):
        import copy
        self.w, self.folder, self.mark = copy.copy(w), folder, mark
        self.w.data, self.w.top, self.w.ground = dict(w.data), list(w.top), list(w.ground)
        folder.mkdir(parents=True, exist_ok=True)

    def take(self, cams: list[Camera]) -> list:
        import hashlib
        files = [self.folder / (hashlib.sha256(f"{self.mark} {c}".encode()).hexdigest()[:16] + ".png") for c in cams]
        if new := [(c, f) for c, f in zip(cams, files) if not f.is_file()]:
            from PIL import Image
            for im, (_, f) in zip(views(self.w, [c for c, _ in new]), new):
                Image.fromarray(im).save(f)
        return files


def lens(at, size=(640, 400), vfov: float = 55.0) -> Camera:
    """x, y, z, yaw, pitch and, if it is there, vfov: as `photocopy still` has a view."""
    x, y, z, yaw, pitch, *more = at
    v = more[0] if more else vfov
    return Camera(size[0], size[1], x, y, z, yaw, pitch, 0.0, size[1] / 2 / math.tan(math.radians(v) / 2))


# ------------------------------------------------------------------------------------------------ one thing alone

def alone(t: dict, size=(560, 420), turns=(-35, 0, 90, 145)) -> list[np.ndarray]:
    """A thing by itself on a floor of one metre squares (five metres where it is large), beside somebody 1.75 m tall: half from its left, straight on,
    from its right, and its back from above. Angles go round it, 0 looks at its front."""
    from . import things
    M = things.make(t["parts"])
    b = things.reach(M)
    s = Soup()
    s.add(*_kit(M))
    c, r = np.array([(b[0] + b[3]) / 2, (max(b[1], 0) + b[4]) / 2, (b[2] + b[5]) / 2]), max(b[3] - b[0], b[5] - b[2], b[4] - max(b[1], 0), 1.5) / 2
    R, y = max(25 * r, 60), 0.0
    s.add([[[c[0] - R, y, c[2] - R], [c[0] + R, y, c[2] + R], [c[0] + R, y, c[2] - R]], [[c[0] - R, y, c[2] - R], [c[0] - R, y, c[2] + R], [c[0] + R, y, c[2] + R]]], (.3, .3, .3), [-1, -1])
    px, pz = b[0] - .8, b[5] + .5
    for lo, hi, wide in ((0, .85, .16), (.85, 1.45, .24), (1.5, 1.75, .11)):
        q = [np.array([px + wide * math.cos(a), 0, pz + wide * math.sin(a)]) for a in np.arange(5) * math.pi / 2]
        e = np.array([0, 1.0, 0])
        s.add([v for i in range(4) for v in ([q[i] + lo * e, q[i + 1] + hi * e, q[i + 1] + lo * e], [q[i] + lo * e, q[i] + hi * e, q[i + 1] + hi * e])], (.7, .12, .05))
    each = 1 if r < 12 else 5 if r < 60 else 20

    def floor(x, z):
        k = (np.floor(x / each) + np.floor(z / each)) % 2
        return np.where(k[:, None] > 0, .33, .27) * np.ones(3)

    box = np.array([[x, y, z] for x in (b[0], b[3]) for y in (max(b[1], 0), b[4]) for z in (b[2], b[5])])

    def one(a):
        pitch = -34 if abs(a) > 120 else -9 if a else -2
        k, e = math.radians(a), math.radians(-pitch)
        out = np.array([math.sin(k) * math.cos(e), math.sin(e), math.cos(k) * math.cos(e)])
        see = lambda far: lens((*(c + far * out), -a, pitch, 34.0), size)
        lo, hi = .5 * r, 9 * r + 9
        for _ in range(18):  # as near as shows all of it
            far = (lo + hi) / 2
            cam = see(far)
            V = (box - cam.position) @ cam.rotation()
            x, y = V[:, 0] / -V[:, 2].clip(None, -.1) * cam.f, V[:, 1] / -V[:, 2].clip(None, -.1) * cam.f
            fits = (V[:, 2] < -.3).all() and np.abs(x).max() < .46 * size[0] and np.abs(y).max() < .44 * size[1]
            lo, hi = (lo, far) if fits else (far, hi)
        cam = see(hi)
        k = math.radians(a - 40)
        return picture(s, cam, None, (math.sin(k), 1.0, math.cos(k)), floor)
    return _each(one, list(turns))


def sheet(rows: list[list], into: Path, tall: int = 380, wide: int = 1900) -> Path:
    """Pictures (arrays or files) in rows, one image to look at instead of eight. The widest row is `wide`."""
    from PIL import Image
    lines = []
    for row in rows:
        ims = [Image.fromarray(q) if isinstance(q, np.ndarray) else Image.open(q).convert("RGB") for q in row]
        ims = [im.resize((max(1, round(im.width * tall / im.height)), tall), Image.LANCZOS) for im in ims]
        if ims:
            one = Image.new("RGB", (sum(im.width + 6 for im in ims) - 6, tall), "white")
            x = 0
            for im in ims:
                one.paste(im, (x, 0))
                x += im.width + 6
            lines.append(one)
    k = min(1, wide / max(q.width for q in lines))
    lines = [q.resize((round(q.width * k), round(q.height * k)), Image.LANCZOS) if k < 1 else q for q in lines]
    whole = Image.new("RGB", (max(q.width for q in lines), sum(q.height + 6 for q in lines) - 6), "white")
    y = 0
    for q in lines:
        whole.paste(q, (0, y))
        y += q.height + 6
    into.parent.mkdir(parents=True, exist_ok=True)
    whole.save(into, quality=86)
    return into
