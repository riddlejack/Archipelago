"""The rest of a great city: every house that is not raised with a front of its own.

buildings.py raises the houses near by and, of those past the near ring, the nine thousand one sees most of. A town has no more than that. Manhattan with
Queens across the river has fifty thousand within four kilometres, and from the air the forty thousand left out were bare ground with trees and towers on it.
Here each of those goes into the world as two dozen bytes: a turned rectangle, how high it is, its ridge, and the colours of a neighbour of its size. The viewer
(far-houses.ts) stands them up as plain houses with rows of windows, lit after dark. Nobody is meant to come close to one.
"""
from __future__ import annotations

import math

import numpy as np
import shapely
from scipy import spatial

from . import facades as fa

MOST = 60000  # houses
SMALL = 18  # square metres: less is a shed in a garden
STEP, FINE = .25, .1  # metres: what a place and a size are rounded to
CELL = 1024  # metres: what is drawn or left out together
COLUMNS = 12
KIN = 6  # neighbours of about its size that a house may take its looks from


def height(p: dict) -> float:
    return float(p.get("height") or (p.get("num_floors") or 0) * 3.2 or p.get("seen_height") or 0)


def boxes(polys: np.ndarray) -> np.ndarray:
    """For each outline its rectangle: middle x and z, how long, how deep, and which way its long side runs. No larger than the outline, however that is bent."""
    c = shapely.get_coordinates(shapely.get_exterior_ring(shapely.oriented_envelope(polys))).reshape(-1, 5, 2)
    a, b = c[:, 1] - c[:, 0], c[:, 2] - c[:, 1]
    la, lb = np.hypot(*a.T), np.hypot(*b.T)
    along = np.where((la >= lb)[:, None], a, b)
    long, deep = np.maximum(la, lb), np.maximum(np.minimum(la, lb), .5)
    less = np.sqrt(np.clip(shapely.area(polys) / np.maximum(long * deep, 1), .3, 1))
    return np.column_stack([c[:, :4].mean(1), long * less, deep * less, np.arctan2(along[:, 1], along[:, 0]) % math.pi])


def _looks(mesh: dict, at: np.ndarray, size: np.ndarray, high: np.ndarray, rng) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Wall, roof and whether that slopes, from one of the houses near by that have a front: one about as large and as high, or a town would mix its towers with its cottages."""
    S, F = mesh["spans"], np.asarray(mesh["facts"])
    lo, hi = (np.array([s[a:a + 3] for s in S], float) for a in (3, 6))
    own = np.column_stack([(lo + hi)[:, [0, 2]] / 2, 260 * np.log(np.maximum((hi - lo)[:, 0] * (hi - lo)[:, 2], 20)), 420 * np.log(np.maximum(hi[:, 1] - lo[:, 1], 2.5))])
    k = min(KIN, len(own))
    _, of = spatial.cKDTree(own).query(np.column_stack([at, 260 * np.log(np.maximum(size, 20)), 420 * np.log(np.maximum(high, 2.5))]), k)
    one = of.reshape(len(at), k)[np.arange(len(at)), rng.integers(0, k, len(at))]
    return F[one, :3], F[one, 4:7], F[one, 7].astype(int) != fa.FELT


def _paint(c: np.ndarray) -> np.ndarray:
    q = np.sqrt(np.clip(c, 0, 1))
    return (np.rint(q[:, 0] * 31).astype(np.uint16) << 11) | (np.rint(q[:, 1] * 63).astype(np.uint16) << 5) | np.rint(q[:, 2] * 31).astype(np.uint16)


def told(w, W) -> dict | None:
    """For the viewer: `file`, sixteen bits each, COLUMNS to a house: x, z, foot, height; length, depth, turn, ridge over the eaves; wall, roof, a number of its own, floors.
    `cells`, each with the largest houses first: where its corner lies, its first house, how many, and between which heights they stand."""
    mesh = w.data.get("buildings") or {}
    rest = [(p, g) for p, g in w.data.get("unraised") or [] if g.area > SMALL and p.get("class") not in ("roof", "carport", "bridge_structure")]
    if len(rest) < 50 or not mesh.get("spans"):
        return None
    rng = np.random.default_rng(len(rest))
    P, polys = [p for p, _ in rest], np.array([g for _, g in rest], object)
    B, high = boxes(polys), np.array([height(p) for p in P])
    size = B[:, 2] * B[:, 3]
    typical = float(np.median(high[high > 2.5])) if (high > 2.5).sum() > 50 else 7.0
    high = np.where(high > 2.5, high, np.clip(typical * rng.uniform(.8, 1.15, len(high)), 3, 12) * np.where(size < 60, .6, 1))
    see = high * np.sqrt(size) / np.maximum(np.hypot(B[:, 0], B[:, 1]), 60)**1.45
    keep = np.argsort(-see)[:MOST]
    B, high, size, polys = B[keep], high[keep], size[keep], polys[keep]
    wall, roof, slopes = _looks(mesh, B[:, :2], size, high, rng)
    ridge = np.where(slopes & (high < 22) & (size < 900), np.minimum(B[:, 3] * .5 * .62, high * .45), 0)
    c, s = np.cos(B[:, 4]) * B[:, 2] / 2, np.sin(B[:, 4]) * B[:, 2] / 2
    foot = np.min([w.height(B[:, 0] + k * c, B[:, 1] + k * s) for k in (-1, 0, 1)], 0)
    good = np.isfinite(foot)
    y0 = math.floor(float(foot[good].min()))
    cx, cz = (np.floor(B[:, k] / CELL).astype(int) for k in (0, 1))
    order = np.lexsort([-size * high, cz, cx])
    order = order[good[order]]
    lim = lambda v, step, by=0.: np.clip(np.rint((v + by) / step), 0, 65535).astype(np.uint16)
    Q = np.column_stack([lim(B[:, 0], STEP, 32768 * STEP), lim(B[:, 1], STEP, 32768 * STEP), lim(np.nan_to_num(foot) - y0, FINE), lim(high, FINE),
                         lim(B[:, 2], FINE), lim(B[:, 3], FINE), lim(B[:, 4] / math.pi, 1 / 65535), lim(ridge, FINE),
                         _paint(wall), _paint(roof), rng.integers(0, 65536, len(B)).astype(np.uint16), np.clip(np.rint(high / 3.3), 1, 255).astype(np.uint16)])[order]
    key = np.column_stack([cx, cz])[order]
    first = np.flatnonzero(np.r_[True, (key[1:] != key[:-1]).any(1)])
    cells = [[int(key[a, 0]), int(key[a, 1]), int(a), int(b - a), round(float((Q[a:b, 2] * FINE).min() + y0), 1), round(float(((Q[a:b, 2].astype(float) + Q[a:b, 3]) * FINE).max() + y0), 1)] for a, b in zip(first, np.r_[first[1:], len(Q)])]
    w.note("houses far off", "mapped", "Overture Maps", f"{len(Q):,} past those with fronts: outline as a rectangle, height by the map or a satellite where it has one; colours are their neighbours'")
    return dict(file=W.bin("far_houses", Q), n=len(Q), base=y0, step=STEP, fine=FINE, cell=CELL, cells=cells)
