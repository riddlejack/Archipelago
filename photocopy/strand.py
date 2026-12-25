"""The sea's edge as the photo has it. A beach is another one after every storm, and the survey was flown in some other year: where the
photo shows water there is water, where it shows sand there is sand, and past its edges the shore is moved along by as much. Rocks in the
surf, which a survey from the air has as smooth heaps, stand with the outline the photo gives them."""

from __future__ import annotations

import math

import numpy as np
from . import nd as ndimage

from . import parts
from .raster import Grid

SWASH = .4  # metres over the sea at which the water's edge is seen
SURE = .5
STEEPEST = math.radians(2.5)  # seen flatter than this, a pixel is tens of metres of beach
LEAST = 400.0  # square metres of shore that are worth building the place again for
DEEP = .75  # how deep a rock is for its breadth, which one photo can't tell
STEP = .5


def read(w, cam, kinds: tuple[np.ndarray, np.ndarray], people: np.ndarray | None = None) -> dict | None:
    """What one lined-up photo shows of the shore: `wet` and `dry` on the near grid, and `rocks`; or None if that is nothing new."""
    dry0 = w.data.get("dry", {}).get(0)
    sea0 = w.data.get("sea", {}).get(0)
    if sea0 is None or not sea0.any():
        return None
    k, p = kinds
    c = cam.scaled(k.shape[1])
    k = ndimage.median_filter(k, 5)
    k = np.where((p > SURE) & (True if people is None else _fit(people, k.shape) < .3), k, parts.OTHER)
    g, level = w.grids[0], -w.origin_elevation
    x, z = np.broadcast_arrays(*g.centres())
    h = w.ground[0] - level
    from .geo import drop
    y = level + SWASH - drop(x * x + z * z)
    d = np.hypot(x - cam.x, z - cam.z)
    ask = (sea0 | dry0) & (np.arctan2(cam.y - y, d) > STEEPEST)
    i, j = np.nonzero(ask)
    px, deep = c.project(np.column_stack([x[i, j], y[i, j], z[i, j]]))
    on = (deep > 1) & (px[:, 0] >= 2) & (px[:, 1] >= 2) & (px[:, 0] < k.shape[1] - 2) & (px[:, 1] < k.shape[0] - 2)
    i, j, px = i[on], j[on], px[on].astype(int)
    what = k[px[:, 1], px[:, 0]]
    wet, dry = np.zeros(g.n * g.n, bool).reshape(g.n, g.n), np.zeros((g.n, g.n), bool)
    wet[i, j], dry[i, j] = what == parts.WATER, np.isin(what, (parts.SAND, parts.EARTH))
    dry &= h < 6
    own, mine = _rocks(w, c, k, sea0 | dry0)
    wet[i, j] |= mine[px[:, 1], px[:, 0]]  # the heap a survey has there is the rock's, not the beach's
    # a word for water in the middle of the sand, or the other way round, is a slip or a pool
    for a in (wet, dry):
        lab, n = ndimage.label(a)
        if n:
            a &= (np.bincount(lab.ravel()) * g.cell**2 > 250)[lab]
    sand = w.data.get("sand", {}).get(0)
    news = (wet & dry0 & (sand if sand is not None else True)).sum() + (dry & sea0).sum()
    if news * g.cell**2 < LEAST and not own:
        return None
    return dict(grid=g, wet=wet, dry=dry, rocks=own, eye=(cam.x, cam.z))


def _fit(a: np.ndarray, shape) -> np.ndarray:
    import cv2
    return a if a.shape == shape else cv2.resize(a.astype(np.float32), shape[::-1])


def _rocks(w, c, k: np.ndarray, sea: np.ndarray) -> tuple[list[dict], np.ndarray]:
    """Rock with the sea all round its foot, each as levels of `left` and `right` of an axis, seen from the camera; and the
    pixels that are theirs."""
    mine, out, g, level = np.zeros(k.shape, bool), [], w.grids[0], -w.origin_elevation
    rock = ndimage.binary_opening(np.isin(k, (parts.ROCK, parts.HILL)), iterations=1)
    lab, n = ndimage.label(rock)
    soft = np.isin(k, (parts.WATER, parts.SAND))
    far = None if w.data["sea"].get("wide") is None else w.data["sea"]["wide"] | w.data["dry"]["wide"]
    for q, box in enumerate(ndimage.find_objects(lab)):
        m = lab[box] == q + 1
        if m.sum() < 150 or box[0].stop > k.shape[0] - 3 or box[1].start < 3 or box[1].stop > k.shape[1] - 3:
            continue
        wide = tuple(slice(max(s.start - 6, 0), s.stop + 6) for s in box)
        m = lab[wide] == q + 1
        rim = ndimage.binary_dilation(m, iterations=5) & ~ndimage.binary_dilation(m, iterations=2)
        low = np.arange(m.shape[0])[:, None] > np.nonzero(m)[0].mean()
        rim &= low
        said = rim & (k[wide] != parts.OTHER)
        if (soft[wide] & rim).sum() < .85 * said.sum() or said.sum() < .6 * rim.sum():  # its foot is on land, or behind something
            continue
        cols = np.flatnonzero(m.any(0))
        foot = m.shape[0] - 1 - m[::-1, cols].argmax(0)
        v = wide[0].start + float(np.percentile(foot, 85))
        u = wide[1].start + float(cols.mean())
        ray = c.rays([[u, v]])[0]
        if ray[1] > -math.sin(STEEPEST) / 2:
            continue
        near = (c.y - level) / -ray[1]
        ahead = np.array([ray[0], ray[2]]) / math.hypot(ray[0], ray[2])
        front = near * math.hypot(ray[0], ray[2])
        # how broad it is at each height, on an upright plane through its middle
        size = np.ptp(cols) * near / c.f
        if not 1.5 < size < 150:
            continue
        mid = front + .5 * DEEP * size * .6
        ii, jj = np.nonzero(m)
        side = np.array([-ahead[1], ahead[0]])  # to the right of who looks that way
        ry = c.rays(np.column_stack([jj + wide[1].start + .5, ii + wide[0].start + .5]))
        t = mid / np.maximum(ry[:, 0] * ahead[0] + ry[:, 2] * ahead[1], 1e-6)
        over, along = c.y + ry[:, 1] * t - level, (ry[:, 0] * side[0] + ry[:, 2] * side[1]) * t
        x, z = np.array([c.x, c.z]) + ahead * mid
        # the sea is round it: the map may have an island there, or nothing
        q_, t_ = w.data["sheet"]["grid"], np.arange(8) * math.pi / 4
        rx, rz = x + np.cos(t_) * (size * .6 + 8), z + np.sin(t_) * (size * .6 + 8)
        if g.contains(rx, rz, 4).all():
            round_ = g.sample(sea.astype(np.float32), rx, rz)
        elif far is not None and q_.contains(rx, rz, 4).all():
            round_ = q_.sample(far.astype(np.float32), rx, rz)
        else:
            continue
        if (round_ > .5).mean() < .6:
            continue
        top = float(over.max())
        if top < .8:
            continue
        Y = np.arange(0, top + STEP, STEP)
        L, Rr = np.full(len(Y), np.nan), np.full(len(Y), np.nan)
        for e, yy in enumerate(Y):
            a = along[np.abs(over - yy) < STEP * .6]
            if len(a) > 2:
                L[e], Rr[e] = a.min(), a.max()
        have = np.flatnonzero(np.isfinite(L))
        if len(have) < 2:
            continue
        L, Rr = (np.interp(np.arange(len(Y)), have, a[have]) for a in (L, Rr))
        axis = float(np.median((L + Rr)[len(Y) // 3:] / 2))
        mine[wide] |= m
        out.append(dict(x=float(x + side[0] * axis), z=float(z + side[1] * axis), y=Y + level, top=top + level, side=side, left=np.maximum(axis - L, .3), right=np.maximum(Rr - axis, .3)))
    return out, mine


def round_of(q: dict, T: np.ndarray, seed: int = 0) -> np.ndarray:
    """How far the rock reaches from its axis, by height and by bearing `T`: its outline across the line of sight, and a guess along it."""
    s = np.sin(T) * q["side"][0] - np.cos(T) * q["side"][1]
    c = np.sqrt(np.maximum(1 - s * s, 0))
    mean = (q["left"] + q["right"]) / 2
    deep = DEEP * np.minimum(mean, 1.5 * np.median(mean))
    flat = np.where(s[None] > 0, q["right"][:, None], q["left"][:, None])
    rng = np.random.default_rng(seed + int(abs(q["x"]) * 7 + abs(q["z"])))
    rough = ndimage.gaussian_filter(rng.standard_normal((len(mean), len(T))), (1.2, 4), mode=("nearest", "wrap"))
    rough = 1 + .22 * rough / max(float(rough.std()), 1e-6) * c[None] ** 2
    # squarer than an ellipse: broken blocks have corners
    r = ((np.abs(s)[None] / flat) ** 2.6 + (c[None] / np.maximum(deep[:, None] * rough, .3)) ** 2.6) ** (-1 / 2.6)
    return r


def same(told: dict | None, x: float, z: float, reach: float) -> dict | None:
    """The rock of the photo that is the one known to stand at (x, z), set at that distance: a wave before its foot has it look nearer."""
    if not told or "eye" not in told:
        return None
    ex, ez = told["eye"]
    far = math.hypot(x - ex, z - ez)
    for q in told["rocks"]:
        d = math.hypot(q["x"] - ex, q["z"] - ez)
        k = far / max(d, 1e-6)
        aside = (x - ex - (q["x"] - ex) * k) * q["side"][0] + (z - ez - (q["z"] - ez) * k) * q["side"][1]
        if abs(k - 1) < .15 and abs(aside) < reach:
            level = float(q["y"][0])
            n = int(math.ceil((q["top"] - level) * k / STEP)) + 1
            Y = np.arange(n) * STEP
            at = lambda a: np.interp(Y / k, q["y"] - level, a) * k
            return dict(q, x=x, z=z, y=level + Y, top=level + (q["top"] - level) * k, left=np.maximum(at(q["left"]) + aside, .3), right=np.maximum(at(q["right"]) - aside, .3))
    return None


def shore(w, g: Grid, sea: np.ndarray, dry: np.ndarray, fixed: np.ndarray) -> tuple[np.ndarray, np.ndarray] | None:
    """Which of the grid is dry as the photo has it, and how many metres each cell is up the beach from there (off it below nought), given what
    was thought dry. `fixed` is rock and high ground, which stays."""
    q = w.data.get("strand")
    if not q or not (q["wet"].any() or q["dry"].any()):
        return None
    x, z = np.broadcast_arrays(*g.centres())
    on = q["grid"].contains(x, z, 1)
    get = lambda a: on & (q["grid"].sample(a.astype(np.float32), x, z) > .5)
    wet, sand = get(q["wet"]) & ~fixed, get(q["dry"]) & ~fixed
    known = wet | sand
    far = lambda a: ndimage.distance_transform_edt(~a) * g.cell if a.any() else np.full(a.shape, 1e6)
    was = far(~dry) - far(dry)
    if not (wet.any() and sand.any()):
        new = np.where(wet, -np.minimum(far(~wet), 1e3), np.where(sand, np.minimum(far(~sand), 1e3), was))
        return (new > 0) | fixed, new
    near = far(wet) - far(sand)  # above nought up the beach
    edge = known & (np.abs(near) < 2.5 * g.cell + 1.5)
    if not edge.any():
        return None
    off, (i, j) = ndimage.distance_transform_edt(~edge, return_indices=True)
    out = far(known)
    new = np.where(known, near, was - was[i, j] * np.exp(-out / 70) * np.exp(-np.maximum(off * g.cell - 40, 0) / 150))
    return ((new > 0) & (dry | sea)) | fixed, new
