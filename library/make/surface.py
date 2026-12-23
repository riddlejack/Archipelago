"""What the building materials are made with: a tile of wall that joins on to itself, units laid in courses, noise, cracks, stones,
and a low sun to look at the result by. The recipes are in bricks.py, walls.py, roofs.py and paving.py; build.py makes them."""

from __future__ import annotations

import os
import zlib

import numpy as np
from scipy import fft, ndimage
from scipy.spatial import cKDTree

N = int(os.environ.get("DRAWN", 2048))  # drawn at twice the size it is kept at; DRAWN=1024 for a quick look
KEEP = 1024


def lin(code: str) -> np.ndarray:
    c = np.array([int(code[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(np.float32)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    if (a.ndim == 3 or b.ndim == 3 or a.shape == (3,) or b.shape == (3,)) and np.ndim(t) == 2:
        t = t[..., None]
    return a + (b - a) * t


class Tile:
    """A square of wall `w` metres wide that joins on to itself."""

    def __init__(s, w: float, name: str):
        s.w, s.name, s.k, s.seed = w, name, 0, zlib.crc32(name.encode())
        a = ((np.arange(N) + .5) / N * w).astype(np.float32)
        s.x, s.y = np.meshgrid(a, a)  # y runs down the wall
        s.px = w / N

    def rng(s):
        s.k += 1
        return np.random.default_rng([s.seed, s.k])

    def noise(s, size, fine=None, fall=1.0, long=1.0, turn=0.0):
        """Unevenness from `size` metres down to `fine`, unit spread. fall: how fast the small dies away (0 white, 1 cloudy, 2 smooth).
        long: how many times longer it is than wide, along x (or along `turn` degrees from it)."""
        f = np.fft.fftfreq(N, s.px).astype(np.float32)[:, None], np.fft.rfftfreq(N, s.px).astype(np.float32)[None]
        fy, fx = f
        if turn:
            c, d = np.cos(np.radians(turn)), np.sin(np.radians(turn))
            fx, fy = fx * c + fy * d, fy * c - fx * d
        k = np.hypot(fx * long, fy) * size
        a = np.where(k > 0, np.maximum(k, 1e-6) ** -(fall + 1), 0) * np.exp(-np.maximum(1 / np.maximum(k, 1e-6), 1) ** 2 + 1)
        a = a * np.exp(-(np.hypot(f[0], f[1]) * (fine or s.px * 2.5) * .5) ** 2)
        out = fft.irfft2(fft.rfft2(s.rng().standard_normal((N, N), np.float32), workers=2) * a, s=(N, N), workers=2)
        return ((out - out.mean()) / out.std()).astype(np.float32)

    def blur(s, h, size):
        return ndimage.gaussian_filter(h, size / s.px, mode="wrap", truncate=3)

    def bent(s, h, by):
        """h, read a little to one side: by is (dx, dy) in metres."""
        j, i = np.arange(N)[None] + by[0] / s.px, np.arange(N)[:, None] + by[1] / s.px
        return ndimage.map_coordinates(h, [np.broadcast_to(i, h.shape), np.broadcast_to(j, h.shape)], order=1, mode="grid-wrap")

    def scatter(s, each, lo, hi, power=2.0):
        """Round things strewn about, `each` metres apart on average, radius lo to hi (metres): (how far inside, 0 outside to 1 in the middle; which)."""
        if hi <= each * .8 and each < s.w / 24:
            return s._strewn(each, lo, hi, power)
        r, n = s.rng(), max(1, int((s.w / each) ** 2))
        p, rad = r.random((n, 2)) * s.w, lo + (hi - lo) * r.random(n) ** power
        who = r.random(n).astype(np.float32)
        out, own = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
        q = int(hi / s.px) + 2
        wob = r.uniform(.6, 1, n), r.uniform(0, np.pi, n)
        for (x, y), a, v, sq, t in zip(p / s.px, rad / s.px, who, *wob):
            m = min(q, int(a * 1.3) + 2)
            ix, iy = np.arange(int(x) - m, int(x) + m + 1), np.arange(int(y) - m, int(y) + m + 1)
            dx, dy = np.meshgrid(ix + .5 - x, iy + .5 - y)
            c, d = np.cos(t), np.sin(t)
            z = 1 - np.hypot((dx * c + dy * d) / a, (dy * c - dx * d) / (a * sq))
            at = np.ix_(iy % N, ix % N)
            on = z > out[at]
            out[at] = np.where(on, z, out[at])
            own[at] = np.where(on, v, own[at])
        return out, own

    def _strewn(s, each, lo, hi, power):
        """The same for many small ones: one to a square of a grid, moved about in it, looked for in the squares around."""
        r, n = s.rng(), round(s.w / each)
        g = np.float32(s.w / n)
        jx, jy, v, sq = (r.random((n, n), np.float32) for _ in range(4))
        rad, sq, a = (lo + (hi - lo) * r.random((n, n)) ** power).astype(np.float32), .6 + .4 * sq, r.random((n, n), np.float32) * np.pi
        c, d = np.cos(a), np.sin(a)
        i, j = (np.floor(q[:, 0] / g).astype(int) if k else np.floor(q[0] / g).astype(int) for k, q in ((1, s.y), (0, s.x)))
        out, own = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
        for oy in (-1, 0, 1):
            for ox in (-1, 0, 1):
                at = np.ix_((i + oy) % n, (j + ox) % n)
                dx, dy = s.x - ((j + ox)[None] + jx[at]) * g, s.y - ((i + oy)[:, None] + jy[at]) * g
                z = 1 - np.hypot(dx * c[at] + dy * d[at], (dy * c[at] - dx * d[at]) / sq[at]) / rad[at]
                on = z > out
                out[on] = z[on]
                own[on] = v[at][on]
        return out, own

    def cells(s, each, jitter=.9, squash=1.0, wobble=0.0):
        """Irregular pieces `each` metres across that fill the tile: (metres to the nearest edge, which piece, how many)."""
        r = s.rng()
        nx, ny = max(2, round(s.w / each)), max(2, round(s.w / each * squash))
        gy, gx = np.mgrid[0:ny, 0:nx]
        p = np.column_stack([(gx.ravel() + gy.ravel() % 2 * .5 + .5 + jitter * (r.random(nx * ny) - .5)) / nx, (gy.ravel() + .5 + jitter * (r.random(nx * ny) - .5)) / ny]) * s.w
        P = np.vstack([p + [i * s.w, j * s.w] for i in (-1, 0, 1) for j in (-1, 0, 1)])
        x, y = s.x, s.y
        if wobble:
            x, y = x + wobble * s.noise(each * .6, each * .05, 1.2), y + wobble * s.noise(each * .6, each * .05, 1.2)
        sc = np.array([1, ny / nx])
        d, i = cKDTree(P * sc).query(np.column_stack([x.ravel(), y.ravel()]) * sc, k=2, workers=2)
        a, b = P[i[:, 0]] * sc, P[i[:, 1]] * sc
        e = (d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.maximum(np.hypot(*(a - b).T), 1e-9))
        return e.reshape(N, N).astype(np.float32), (i[:, 0] % (nx * ny)).reshape(N, N), nx * ny

    def cracks(s, each, width, wander=.35, keep=.5):
        """Hairline cracks between pieces about `each` across, only some of them open: 0 none to 1 deepest."""
        e, who, n = s.cells(each, 1.0, wobble=each * wander * .35)
        some = step(-.1, .5, s.noise(each * 1.3, None, 1.5) - np.quantile(s.noise(each, None, 1.5), 1 - keep) * .5)
        return np.clip(1 - e / width, 0, 1) * some


class Laid:
    """Units in courses. rows: [(height, [(length, kind), ...], shift)], all in metres; joints lie half in each unit."""

    def __init__(s, t: Tile, rows, joint, slop=0.0, wander=0.0, corner=.004):
        r = t.rng()
        s.t, s.joint = t, joint
        x, y = t.x, t.y
        if wander:  # nobody lays a course dead straight
            y = y + wander * t.noise(t.w * .7, t.w * .12, 1.6)
            x = x + wander * t.noise(t.w * .5, t.w * .1, 1.6)
        top = np.r_[0, np.cumsum([q[0] for q in rows])]
        scale = t.w / top[-1]
        top = top * scale
        y = y % t.w
        row = np.clip(np.searchsorted(top, y, side="right") - 1, 0, len(rows) - 1)
        s.who = np.zeros((N, N), np.int32)
        u, v, lw, lh = (np.zeros((N, N), np.float32) for _ in range(4))
        s.kind, s.size, n = [], [], 0
        for i, (h, units, shift) in enumerate(rows):
            L = np.array([q[0] for q in units])
            many = max(1, round(t.w / L.sum()))
            L = np.tile(L, many)
            L = L * (1 + slop * r.uniform(-1, 1, len(L)))
            L *= t.w / L.sum()
            at = np.r_[0, np.cumsum(L)]
            m = row == i
            q = (x[m] - shift) % t.w
            c = np.clip(np.searchsorted(at, q, side="right") - 1, 0, len(L) - 1)
            s.who[m] = n + c
            u[m], lw[m] = q - at[c], L[c]
            v[m], lh[m] = y[m] - top[i], h * scale
            s.kind += [q[1] for q in units] * many
            s.size += list(L)
            n += len(L)
        s.n, s.kind, s.size = n, np.array(s.kind), np.array(s.size)
        s.row = row
        # each unit is set a little off and askew
        turn, off = r.normal(0, slop * .05, n), r.normal(0, slop * joint * .4, (n, 2))
        s.u = u - lw / 2 + turn[s.who] * (v - lh / 2) + off[s.who, 0]
        s.v = v - lh / 2 + off[s.who, 1] - turn[s.who] * (u - lw / 2)
        s.lw, s.lh = lw - joint, lh - joint
        qx, qy = np.abs(s.u) - s.lw / 2 + corner, np.abs(s.v) - s.lh / 2 + corner
        s.e = corner - (np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0))  # metres inside the unit, below 0 in the joint
        s.e = s.e.astype(np.float32)

    def each(s, fn):
        """A number (or a colour) for every unit, spread over it."""
        return np.asarray(fn(s.t.rng(), s.n), np.float32)[s.who]


def shaded(t: Tile, h, size, much=1.0):
    """How much lower a point lies than what is round it, 0 to 1: where dirt gathers and light does not."""
    return np.clip((t.blur(h, size) - h) / size * much, 0, 1)


# ------------------------------------------------------------------------------------------------ the recipes
# each gives (height in metres, colour, linear), and says how it is to be used
MADE: dict[str, dict] = {}


def material(ident, name, metres, colour, rough, fits, **more):
    def keep(fn):
        MADE[ident] = dict(name=name, metres=metres, colour=colour, rough=rough, fits=fits, fn=fn, **more)
        return fn
    return keep


def finish(ident):
    """(colour share, slope along and up, height from 0 to 1) as they are kept, and what is known of them. What is as broad as the tile itself is
    mostly taken out, or it would show how the tile repeats."""
    m = MADE[ident]
    t = Tile(m["metres"], ident)
    h, c = m["fn"](t)
    half = lambda a: a.reshape(KEEP, N // KEEP, KEEP, N // KEEP, *a.shape[2:]).mean((1, 3))
    c, h = half(np.maximum(np.asarray(c, np.float32), 1e-4)), half(h.astype(np.float32))
    wide = lambda a: ndimage.gaussian_filter(a, KEEP / 7, mode="wrap", truncate=2.5)
    h = h - .6 * wide(h)
    h = h - np.median(h)
    lo, hi = np.quantile(h, [.0005, .9995])
    h = np.clip(h, lo, hi)
    usual = c.mean((0, 1))
    lg = np.log(c / usual)
    share = np.exp(lg - .7 * np.stack([wide(lg[..., k]) for k in range(3)], -1))
    share /= share.mean((0, 1))
    px = m["metres"] / KEEP
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px), (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * px)
    d = max(hi - lo, 1e-9)
    return share, (gx, gy, (h - lo) / d), dict(depth=round(float(d), 5), level=round(float(-lo / d), 4), usual=[round(float(v), 4) for v in usual])


def lit(ident, metres=None, px=700, sun=(-.62, -.52, .58), at=(.13, .21)):
    """A square of it as the eye has it, under a low sun, with the shadows its own height throws."""
    share, (gx, gy, z), facts = finish(ident)
    k = 1 / np.sqrt(1 + gx * gx + gy * gy)
    share, rel = np.sqrt(np.clip(share, 0, 4)) / 2, np.stack([-gx * k * .5 + .5, gy * k * .5 + .5, z], -1)  # as light sees it, y down
    w = MADE[ident]["metres"]
    metres = metres or w
    q = (np.arange(px) + .5) / px * metres / w * KEEP
    iy, ix = np.meshgrid(q + at[1] * KEEP, q + at[0] * KEEP, indexing="ij")
    read = lambda a: np.stack([ndimage.map_coordinates(a[..., k], [iy, ix], order=1 if metres < w * .7 else 1, mode="grid-wrap") for k in range(3)], -1)
    if metres / w * KEEP > px * 1.3:  # seen from further off than it is kept
        f = metres / w * KEEP / px / 2.4
        share, rel = (np.stack([ndimage.gaussian_filter(a[..., k], f, mode="wrap") for k in range(3)], -1) for a in (share, rel))
    a, r = read(share) ** 2 * 4 * np.array(facts["usual"]), read(rel)
    nx, ny = r[..., 0] * 2 - 1, r[..., 1] * 2 - 1
    nz = np.sqrt(np.clip(1 - nx * nx - ny * ny, .02, 1))
    L = np.array(sun) / np.linalg.norm(sun)
    dif = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, None)
    H, sh = r[..., 2] * facts["depth"], np.ones((px, px))
    d = metres / px
    for k in range(1, 40):  # what stands between here and the sun
        s = k * 1.0
        up = ndimage.shift(H, (-L[1] * s, -L[0] * s), order=1, mode="nearest") - H - s * d * L[2] / np.hypot(L[0], L[1])
        sh = np.minimum(sh, 1 - np.clip(up / .0004, 0, 1))
        if s * d * L[2] > facts["depth"]:
            break
    amb = 1 - np.clip((ndimage.gaussian_filter(H, .004 / d) - H) / .004, 0, .8)
    out = a * (dif * sh)[..., None] * np.array([1.62, 1.55, 1.45]) + a * (.42 * amb * (.75 + .25 * -ny))[..., None] * np.array([.92, .98, 1.08])
    out = np.where(out > .6, .6 + .4 * np.tanh((out - .6) / .4), out)
    return (np.clip(out, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)


