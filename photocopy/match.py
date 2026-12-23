"""Which way a photo looks, by what it shows: the place's own water, woods, houses, streets and hills are laid out all round a spot,
and every direction and tilt is compared with what the network in parts.py names in the photo.

It needs no sharp skyline and no known landmark, and it is as good down a street as over a bay. It is right to a degree or so; the
outlines do the rest.
"""

from __future__ import annotations

import math

import cv2
import numpy as np

from . import parts, sight, surface
from .camera import Camera

STEP = 0.5  # degrees between the columns and rows of what is seen round a spot
LOW, HIGH = -62.0, 62.0
SKY, WATER, HOUSE, TREE, GREEN, SAND, EARTH, ROCK, HILL, ROAD = range(10)  # kinds the map can tell apart
FAR = 2500.0  # past it, land is hills whatever grows there

# how often each of these comes out as what in a photo: sky water houses trees bushes grass sand earth rock hills road
_AS = [parts.SKY, parts.WATER, parts.HOUSE, parts.TREE, parts.BUSH, parts.GRASS, parts.SAND, parts.EARTH, parts.ROCK, parts.HILL, parts.ROAD]
_LIKE = np.array([
    [.93, .005, .01, .02, .002, .002, .002, .002, .002, .02, .002],  # sky
    [.01, .88, .005, .005, .005, .01, .03, .02, .015, .01, .01],  # water
    [.02, .005, .83, .04, .01, .005, .005, .01, .01, .02, .04],  # house
    [.02, .005, .04, .72, .05, .05, .005, .03, .01, .06, .01],  # tree
    [.005, .01, .015, .09, .12, .42, .03, .15, .04, .07, .05],  # grass and scrub
    [.005, .08, .005, .005, .005, .02, .68, .14, .03, .01, .02],  # sand
    [.005, .02, .01, .02, .03, .13, .2, .4, .06, .03, .09],  # earth and gravel
    [.01, .02, .02, .03, .02, .05, .03, .08, .33, .38, .03],  # rock
    [.03, .01, .01, .08, .005, .03, .005, .02, .04, .76, .005],  # hills
    [.005, .01, .05, .02, .01, .05, .03, .14, .01, .01, .66],  # road
], np.float32)
_FROM = {surface.SOIL: EARTH, surface.GRASS: GREEN, surface.FOREST: GREEN, surface.ASPHALT: ROAD, surface.PAVING: ROAD, surface.SAND: SAND, surface.ROCK: ROCK, surface.GRAVEL: EARTH,
         surface.FIELD: GREEN, surface.SNOW: HILL, surface.SCRUB: GREEN, surface.BED: WATER, surface.COBBLE: ROAD, surface.PITCH: GREEN, surface.ROOFTOP: HOUSE, surface.DECK: ROAD}


def _maps(w) -> list[tuple]:
    """For each ring its grid and the kind of every cell of ground, with whether what stands there is a house."""
    if "_match" in w.__dict__:
        return w.__dict__["_match"]
    table = np.array([_FROM.get(i, GREEN) for i in range(256)], np.uint8)
    out = []
    for r, g in enumerate(w.grids):
        k = w.data["classes"][r]
        kind = table[k[:: k.shape[0] // g.n, :: k.shape[0] // g.n]].copy()
        wet = (w.data.get("wet") or {}).get(r)
        if wet is not None:
            kind[wet] = WATER
        feet = [(f.geom, 1) for f in w.data[("near", "mid")[r]].get("building", [])] if r < 2 else []
        out.append((g, kind, surface.rasterize(feet, g, all_touched=True) > 0 if feet else np.zeros(kind.shape, bool)))
    w.__dict__["_match"] = out
    return out


def round_about(w, eye: np.ndarray, far: float = 60000.0) -> np.ndarray:
    """The kind of thing seen in every direction from an eye: rows from HIGH down to LOW, columns round the compass from north."""
    f = sight.fan(w, eye, 0, 360 - STEP, STEP, far=far)
    rows = np.arange(HIGH, LOW - STEP / 2, -STEP)
    run = np.maximum(f.best, f.elev)
    x, z = eye[0] + np.sin(np.radians(f.az))[:, None] * f.d, eye[2] - np.cos(np.radians(f.az))[:, None] * f.d
    out = np.full((len(rows), len(f.az)), SKY, np.uint8)
    at = np.stack([np.searchsorted(run[i], rows) for i in range(len(f.az))], 1)  # the first thing as high as the ray
    r, a = np.nonzero(at < len(f.d))
    j = at[r, a]
    X, Z, D = x[a, j], z[a, j], f.d[j]
    key = a * len(f.d) + j  # many rows meet the same thing
    one, back = np.unique(key, return_inverse=True)
    X, Z, D = x.ravel()[one], z.ravel()[one], f.d[one % len(f.d)]
    kind, done = np.full(len(one), GREEN, np.uint8), np.zeros(len(one), bool)
    tall = w.height(X, Z, "top") - w.height(X, Z) > 1.5
    for g, k, built in _maps(w):
        u, v = np.floor((X - g.cx + g.half) / g.cell).astype(int), np.floor((Z - g.cz + g.half) / g.cell).astype(int)
        on = ~done & (u >= 0) & (v >= 0) & (u < g.n) & (v < g.n)
        kind[on] = np.where(tall[on], np.where(built[v[on], u[on]], HOUSE, TREE), k[v[on], u[on]])
        done |= on
    kind[(D > FAR) & (kind != WATER)] = HILL
    out[r, a] = kind[back]
    return out


def table(image: np.ndarray, across: int, likely: np.ndarray | None = None, ignore: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """What each pixel of the photo, made `across` wide, says for each kind on the map: (kinds, rows, columns), and how much it counts."""
    v = parts.likely(image, close=False) if likely is None else likely
    h, w = v.shape[:2]
    size = (across, max(4, round(across * h / w)))
    v = np.stack([cv2.resize(v[..., i], size, interpolation=cv2.INTER_AREA) for i in range(v.shape[-1])], -1)
    much = 1 - v[..., [parts.OTHER, parts.PERSON, parts.CAR]].sum(-1)
    if ignore is not None:
        much *= 1 - cv2.resize(ignore.astype(np.float32), size, interpolation=cv2.INTER_AREA)
    q = v[..., _AS] / np.maximum(v[..., _AS].sum(-1, keepdims=True), 1e-6)
    usual = _LIKE.mean(0)
    say = np.log((q @ _LIKE.T + 1e-3) / (q @ usual + 1e-3)[..., None])
    return say.transpose(2, 0, 1).astype(np.float32), much.astype(np.float32)


def _rays(size: tuple[int, int], f: float, cx: float, cy: float, pitch: float, roll: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """Compass offset and height, in degrees, of every pixel of a frame turned to the north. Lengths are in frame widths."""
    w, h = size
    c = Camera(w, h, pitch=pitch, roll=roll, f=f * w, cx=cx * w, cy=cy * w)
    y, x = np.mgrid[0:h, 0:w]
    d = c.rays(np.column_stack([x.ravel() + .5, y.ravel() + .5]))
    return np.degrees(np.arctan2(d[:, 0], -d[:, 2])), np.degrees(np.arcsin(np.clip(d[:, 1] / np.linalg.norm(d, axis=1), -1, 1)))


def score(pano: np.ndarray, say: np.ndarray, much: np.ndarray, f: float, cx: float, cy: float, pitches, roll: float = 0.0) -> np.ndarray:
    """How well each tilt (rows) and each heading (columns, STEP apart) agrees, per pixel that counts."""
    n, (h, w) = pano.shape[1], much.shape
    keep = np.flatnonzero(much.ravel() > .15)
    m = much.ravel()[keep]
    S = say.reshape(len(say), -1)[:, keep] * m
    out = np.zeros((len(pitches), n), np.float32)
    turn = np.arange(n)
    for i, p in enumerate(pitches):
        a, e = _rays((w, h), f, cx, cy, p, roll)
        r = np.clip(np.rint((HIGH - e[keep]) / STEP).astype(int), 0, len(pano) - 1)
        c = np.rint(a[keep] / STEP).astype(int)
        # each kind's share of a row of the panorama, by way of a sum over the pixels that fall in that row and column
        for k in range(len(S)):
            here = pano == k
            if not here.any():
                continue
            H = np.zeros_like(pano, np.float32)
            np.add.at(H, (r, c % n), S[k])
            rows = np.unique(r)
            A, B = np.fft.rfft(here[rows].astype(np.float32), axis=1), np.fft.rfft(H[rows], axis=1)
            out[i] += np.fft.irfft((A * np.conj(B)).sum(0), n)
    return out / m.sum()


def search(w, image: np.ndarray, fs, at: tuple[float, float], eyes, spots=((0.0, 0.0),), cx: float = .5, cy: float | None = None, likely=None, ignore=None, count: int = 8, across: int = 64) -> list[dict]:
    """The likeliest ways to have stood. `fs` are focal lengths in frame widths."""
    say, much = table(image, across, likely, ignore)
    cy = cy if cy is not None else image.shape[0] / image.shape[1] / 2
    pitches = np.arange(-34, 34.1, 2.0)
    all_ = []
    for dx, dz in spots:
        x, z = at[0] + dx, at[1] + dz
        for eye in eyes:
            pano = round_about(w, np.array([x, w.footing(x, z) + eye, z]))
            for f in fs:
                s = score(pano, say, much, f, cx, cy, pitches)
                for _ in range(count):
                    i, j = np.unravel_index(s.argmax(), s.shape)
                    all_.append(dict(score=float(s[i, j]), yaw=j * STEP, pitch=float(pitches[i]), roll=0.0, f=f, x=x, z=z, eye=eye))
                    far = np.abs((np.arange(s.shape[1]) - j + s.shape[1] // 2) % s.shape[1] - s.shape[1] // 2) * STEP < 8
                    s[:, far] = -9
    all_.sort(key=lambda b: -b["score"])
    out = []
    for b in all_:
        if all(abs((b["yaw"] - q["yaw"] + 180) % 360 - 180) > 6 for q in out):
            out.append(b)
        if len(out) == count:
            break
    return out


def agree(w, c: Camera, said: tuple[np.ndarray, np.ndarray]) -> float:
    """How well one camera agrees, per pixel that counts."""
    say, much = said
    h, wide = much.shape
    pano = round_about(w, c.position)
    a, e = _rays((wide, h), c.f / c.width, c.cx / c.width, c.cy / c.width, c.pitch, c.roll)
    r = np.clip(np.rint((HIGH - e) / STEP).astype(int), 0, len(pano) - 1)
    k = pano[r, np.rint((a + c.yaw) / STEP).astype(int) % pano.shape[1]]
    return float((say.reshape(len(say), -1)[k, np.arange(len(k))] * much.ravel()).sum() / max(much.sum(), 1e-6))
