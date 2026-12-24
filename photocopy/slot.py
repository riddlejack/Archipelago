"""The walls of a slot canyon, or of any cleft that water has cut and smoothed: the Siq at Petra, Antelope Canyon, the narrows of a wadi. A word of a place file (things.py).

A survey from the air has a height every few metres and sees next to nothing of such a cleft, and a cliff made of broken faces is the wrong rock for it. Water leaves
long hollows, one over the other, that meet in soft edges and wander along the wall; beds of colour swing through them. Where the way runs, how wide and how deep it is
are told. Which hollow lies where is made up, and the place file has to say so.
"""

from __future__ import annotations

import math

import numpy as np

from . import kit as K
from . import ornament as o
from .buildings import BLANK, TRIM


def words(number, several, among, colour, size) -> dict:
    """What it must say, and what else it may."""
    from .earth import No

    def widths(v):  # one, or one for every point of the way
        return several(*[size(60)] * len(v))(v) if isinstance(v, list) and 2 <= len(v) <= 64 else size(60)(v)

    def way(v):
        if not isinstance(v, list) or not 3 <= len(v) <= 64:
            raise No("is a way of 3 to 64 points [x, z]")
        return [several(number(-400, 400), number(-400, 400))(q) for q in v]

    return {"slot": ({"line": way, "wide": widths, "tall": size(200)},
                     {"foot": number(-30, 850), "lean": number(-.4, .4), "waves": number(0, 3), "side": among("both", "left", "right"), "which": number(0, 99, True)})}


def _noise(u: np.ndarray, v: np.ndarray, seed: int) -> np.ndarray:
    """Smooth and between -1 and 1, one swell to a unit; the same for the same place every time."""
    def at(i, j):
        n = (i * 374761393 + j * 668265263 + seed * 2147483647).astype(np.int64) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 32767.5 - 1
    i, j = np.floor(u).astype(np.int64), np.floor(v).astype(np.int64)
    f, g = u - i, v - j
    f, g = f * f * f * (f * (f * 6 - 15) + 10), g * g * g * (g * (g * 6 - 15) + 10)
    return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g


def along(line, wide, step: float) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """The way through it as a smooth curve: points every `step` metres, how far along each lies, to its left, and how wide the cleft is there."""
    from scipy.interpolate import CubicSpline, PchipInterpolator
    p = np.asarray(line, float)
    s = np.concatenate([[0], np.hypot(*np.diff(p, axis=0).T).cumsum()])
    t = np.linspace(0, s[-1], max(int(s[-1] / step), 4) + 1)
    c = CubicSpline(s, p, bc_type="natural")
    d = c(t, 1)
    d /= np.hypot(*d.T)[:, None]
    w = PchipInterpolator(s, wide)(t) if np.ndim(wide) else np.full(len(t), float(wide))
    return c(t), t, np.column_stack([d[:, 1], -d[:, 0]]), w


def walls(p: dict) -> list[tuple[np.ndarray, ...]]:
    """Its one or two walls, in the axes of the thing: rows of points from the floor up, which way each looks, how much light comes down to it, and how far along and up it lies."""
    H, y0, waves, lean, seed = float(p["tall"]), float(p.get("foot", 0)), float(p.get("waves", 1)), float(p.get("lean", .03)), int(p.get("which", 0))
    c, s, n, wide = along(p["line"], p["wide"], .7)
    far, y = s[-1], [0.0]
    while y[-1] < H:  # finer where people walk
        y.append(y[-1] + min(.45 + max(y[-1] - 6, 0) * .05, 1.9))
    y = np.array(y) * H / y[-1]
    S, Y = np.meshgrid(s, y)
    out = []
    for side, name in ((1, "left"), (-1, "right")):
        if p.get("side", "both") not in ("both", name):
            continue
        k = seed * 10 + side + 2
        # long swells first; the hollows wander up and down with them, each scooped out, and where two meet an edge is left standing
        slow = _noise(S / 17 + 3.1 * side, Y / 23, k)
        rise = Y + 2.6 * _noise(S / 11, Y / 14, k + 1) + .10 * S
        scoop = np.abs(_noise(S / 9.3 + .035 * Y, rise / 4.6, k + 2)) ** .72 * 1.15 + np.abs(_noise(S / 4.1 - .05 * Y, rise / 2.1, k + 3)) ** .8 * .42
        ribs = _noise(S / 3.3 + .06 * Y, Y / 19, k + 4) * .38
        thin = .07 * _noise(S / 6, rise / .62, k + 5)
        half = wide[None] / 2 + waves * (1.25 * slow + scoop - .75 + ribs + thin) - lean * np.maximum(Y - 3, 0) * wide[None] / 8
        half = np.maximum(half, wide[None] * (.42 - .10 * np.clip(Y / H, 0, 1)))
        half += .5 * waves * np.exp(-Y / 1.1)  # the last floods ran along its foot
        # it ends in the open: there the wall goes round the corner, and over its rim it lies back
        q = np.maximum(np.maximum(5 - S, S - (far - 5)), 0) / 5
        half += 5.5 * (1 - np.sqrt(np.maximum(1 - q ** 2, 0)))
        half += 4.0 * np.clip((Y - (H - 3)) / 3, 0, 1) ** 2
        P = np.stack([c[None, :, 0] + side * n[None, :, 0] * half, Y + y0, c[None, :, 1] + side * n[None, :, 1] * half], 2)
        N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
        N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        N *= np.sign(-(N[..., 0] * n[None, :, 0] + N[..., 2] * n[None, :, 1]).mean() * side)
        # down there only a strip of sky is seen, the narrower the deeper: what light a hollow gets is laid into its stone (the page knows only shade that comes from near by)
        deep = np.maximum(H - Y, .5)
        light = np.clip(.30 + .80 * np.arctan(np.maximum(half, .3) * 2.2 / deep) / (math.pi / 2) + .45 * q, 0, 1) * np.clip(.86 + .22 * (scoop - .7), .7, 1.05)
        out.append((P, N, light, np.stack([S, Y], 2)))
    return out


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    stuff, tone, size = M.wear[BLANK]
    for P, N, light, U in walls(p):
        flip = float((np.cross(P[1, :-1] - P[0, :-1], P[0, 1:] - P[0, :-1]) * N[0, :-1]).sum()) < 0
        turn = slice(None, None, -1) if flip else slice(None)
        since = len(M.C)
        M.wear = {BLANK: (stuff, tone, size), TRIM: (stuff, tone, size)}
        o.sheet(M, P[:, turn], N[:, turn], BLANK, U[:, turn])
        M.C[since:] = [_shade(tone, round(float(v) * 24) / 24) for v in light[:, turn].ravel()]
    m = along(p["line"], p["wide"], .7)[0]
    m = m[len(m) // 2]
    return float(m[0]), float(m[1])


def _shade(c: str, k: float) -> str:
    return "#" + "".join(f"{int(min(int(c[i:i + 2], 16) * k ** .4545, 255)):02x}" for i in (1, 3, 5))
