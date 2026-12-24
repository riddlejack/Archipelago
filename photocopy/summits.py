"""Summits as high as they are, where only a survey from orbit knows the ground.

A radar in orbit sees a point every thirty metres, and a steep needle hides its own top from it: what comes back is a round shoulder. Huayna Picchu, the
horn behind every picture of Machu Picchu, is 140 metres too low in it. How high a summit is, though, somebody measured, and the map says so. Where
the map's height stands well above all that the survey has near by, the horn is put back: steep, with ribs, no higher than the map says anywhere, and
no farther out than it takes. A ground surveyed from the air is never touched."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

COARSE = 20.0  # metres between a survey's points, from which on it can miss a summit
LEAST, MOST = 15.0, 170.0  # metres that are missing: less is the survey's usual error, and more a slip of somebody's pen
ABOUT = 200.0  # metres in which the survey's own top of that mountain is looked for


@dataclass
class Horn:
    x: float
    z: float
    top: float  # metres over the sea
    lift: float
    reach: float
    seed: int
    name: str | None = None


def missing(feats, rings: list[tuple]) -> list[Horn]:
    """The summits that a survey cut off. feats: the map's peaks; rings: (grid, height over the sea, metres between the survey's points), finest first."""
    out: list[Horn] = []
    for f in feats:
        top = f.props.get("elevation")
        if not top or f.geom.geom_type != "Point":
            continue
        x, z = f.geom.x, f.geom.y
        ring = next((r for r in rings if bool(r[0].contains(x, z, 600))), None)
        if ring is None:
            continue
        g, h, native = ring
        at = lambda a, px, pz: g.sample(a, np.asarray(px, float), np.asarray(pz, float))
        if float(at(native, [x], [z])[0]) < COARSE:
            continue
        t = np.linspace(-ABOUT, ABOUT, 33)
        px, pz = (v.ravel() for v in np.meshgrid(x + t, z + t))
        r = np.hypot(px - x, pz - z)
        px, pz, r = (v[r <= ABOUT] for v in (px, pz, r))
        near = at(h, px, pz)
        if not LEAST < top - near.max() < MOST:
            continue
        a = np.arange(0, 2 * np.pi, .26)
        round_ = at(h, x + 450 * np.cos(a), z + 450 * np.sin(a))
        if near.max() < max(np.quantile(round_, .7), np.median(round_) + .3 * (top - near.max())):
            continue  # nothing rises there, or something higher beside it does: a point set down wrong
        i = int((near - .6 * r).argmax())  # between where the map has it and where the survey has its top
        lift = float(top - near[i])
        out.append(Horn(float(px[i]), float(pz[i]), float(top), lift, float(np.clip(1.25 * lift, 60, 380)), abs(hash((round(x), round(z)))) % 2**31, f.name))
    return out


def put_back(h: np.ndarray, native: np.ndarray, grid, horns: list[Horn]) -> np.ndarray:
    """The heights of a ring (metres over the sea) with the horns on it."""
    if not horns or not (native >= COARSE).any():
        return h
    h, (X, Z) = h.copy(), grid.centres()
    for q in horns:
        n = int(1.3 * q.reach / grid.cell) + 2
        r0, c0 = (int(v) for v in grid.rc(q.x, q.z))
        sl = tuple(slice(max(k - n, 0), min(k + n + 1, grid.n)) for k in (r0, c0))
        if sl[0].start >= sl[0].stop or sl[1].start >= sl[1].stop:
            continue
        dx, dz = X[sl] - q.x, Z[sl] - q.z
        r, a = np.hypot(dx, dz), np.arctan2(dz, dx)
        p = np.random.default_rng(q.seed).random(6) * 2 * np.pi
        ribs = .11 * np.sin(3 * a + p[0]) + .07 * np.sin(5 * a + p[1] + r / 70) + .05 * np.sin(8 * a + p[2] - r / 45)
        s = np.clip(1 - r / (q.reach * (1 + ribs)), 0, 1)
        up = q.lift * s**1.35
        old = h[sl]
        new = np.minimum(old + up, np.maximum(old, q.top - .4 * r))
        h[sl] = np.where(native[sl] >= COARSE, new, old)
    return h
