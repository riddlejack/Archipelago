"""How still the water lay when the photo was taken, off the photo itself.

A weather record knows the wind over ten kilometres, and a lake between mountains does as it likes. But with the camera found, the
place says which mountain, roof or tree a stretch of water mirrors, to the pixel. So the photo is turned over into the water, blurred
up and down as ripples would blur it, and laid beside the water in the photo: the blur that fits best is how steep the ripples were."""
from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
from . import nd as ndimage

from . import parts
from .camera import Camera
from .unfold import ground

GRID = 560
SLOPES = [.0006, .0012, .0022, .004, .007, .012, .02, .032]  # how far the ripples lean, as a standard deviation
SURE = .33  # how alike the two have to be before the photo is believed
BROKEN, BREEZE = .07, 4.0  # how much one row of water differs from the next, as a logarithm, where ripples stand on it; and the least wind, in m/s, that raises them


def _mirrored(world, c: Camera, near: np.ndarray, above: np.ndarray, level: float) -> np.ndarray:
    """For every pixel, where in the photo the thing stands that still water at this height would show there; NaN where nothing does."""
    h, w = near.shape
    r, k = np.nonzero(above | ((near > 1 / 24000) & (near < 1 / 25)))
    px = np.column_stack([k + .5, r + .5])
    R = c.rays(px)
    away = np.where(above[r, k], 60000.0, 1 / np.maximum(near[r, k], 1 / 60000)) / (R @ -c.rotation()[:, 2])
    P = c.position + R * away[:, None]
    up = P[:, 1] > level + .5
    P, px = P[up], px[up]
    P[:, 1] = 2 * level - P[:, 1]
    to, d = c.project(P)
    ok = (d > 1) & (to[:, 0] > -20) & (to[:, 0] < w + 20) & (to[:, 1] > -20) & (to[:, 1] < h + 20)
    out = np.full((h, w, 2), np.nan)
    if ok.sum() < 400:
        return out
    # the nearer things come last and lie on top; what is left between them is filled from beside
    order = np.argsort(-d[ok])
    a, b = to[ok][order], px[ok][order]
    hit = (a[:, 0] >= 0) & (a[:, 0] < w) & (a[:, 1] >= 0) & (a[:, 1] < h)
    a, b = a[hit], b[hit]
    r, k = a[:, 1].astype(int), a[:, 0].astype(int)
    out[r, k] = b + np.column_stack([k + .5 - a[:, 0], a[:, 1] - r - .5])
    gap, at = ndimage.distance_transform_edt(np.isnan(out[..., 0]), return_indices=True)
    out = out[at[0], at[1]] + np.stack([np.arange(w)[None] - at[1], at[0] - np.arange(h)[:, None]], -1)  # turned over, so up is down
    out[gap > 3] = np.nan
    return out


def read(world, cam: Camera, image: np.ndarray, above: np.ndarray, near: np.ndarray | None = None, people: np.ndarray | None = None, named=None) -> dict | None:
    """dict(level, slope, sure) of the largest still water in the frame; dict(level, slope=None, broken) if it is rippled and mirrors nothing; None if nothing can be told."""
    import cv2
    levels = [v for v in (world.data.get("water_level") or [])[:2]]
    if not levels or levels[0] is None:
        return None
    H, W = image.shape[:2]
    w, h = GRID, round(GRID * H / W)
    c = replace(cam.scaled(w), k1=0.0)
    c.cy, c.height = c.cy * h / c.height, h
    Y, X = np.mgrid[0:h, 0:w]
    floor = ground(world, c, np.column_stack([X.ravel() + .5, Y.ravel() + .5])).reshape(h, w).astype(np.float32)
    small = lambda m: cv2.resize(np.asarray(m, np.float32), (w, h), interpolation=cv2.INTER_AREA)
    sky = small(above) > .5
    # the water's height, where most of it is seen
    r, k = np.nonzero((floor > 1 / 20000) & ~sky)
    R = c.rays(np.column_stack([k + .5, r + .5]))
    P = c.position + R * (1 / floor[r, k] / (R @ -c.rotation()[:, 2]))[:, None]
    y = np.full(len(r), np.nan)
    for g, lie, m in zip(world.grids[:2], levels, world.data["water_wet"]):
        if lie is not None and m is not None:
            inside = np.isnan(y) & (np.abs(P[:, 0] - g.cx) < g.half) & (np.abs(P[:, 2] - g.cz) < g.half)
            on = g.sample(np.asarray(m, np.float32), P[inside, 0], P[inside, 2]) > .5
            y[inside] = np.where(on, g.sample(np.asarray(lie, np.float32), P[inside, 0], P[inside, 2]), np.nan)
    if np.isfinite(y).sum() < 400:
        return None
    level = float(np.nanmedian(y))
    if (np.abs(y[np.isfinite(y)] - level) < .5).mean() < .6:  # a river running downhill mirrors in pieces
        return None
    # what is seen of its face: a low look meets the bed a long way further on, or not at all
    r, k = np.nonzero(~sky)
    R = c.rays(np.column_stack([k + .5, r + .5]))
    down = R[:, 1] < -1e-3
    r, k, R = r[down], k[down], R[down]
    t = (level - c.position[1]) / R[:, 1]
    P = c.position + R * t[:, None]
    on, done = np.zeros(len(r), bool), np.zeros(len(r), bool)
    for g, m in zip(world.grids, world.data.get("water_wet") or []):
        if m is not None:
            inside = ~done & (np.abs(P[:, 0] - g.cx) < g.half) & (np.abs(P[:, 2] - g.cz) < g.half)
            on[inside] = g.sample(np.asarray(m, np.float32), P[inside, 0], P[inside, 2]) > .5
            done |= inside
    on &= (t > 0) & (1 / np.maximum(t * (R @ -c.rotation()[:, 2]), 1e-3) > .97 * floor[r, k])  # nothing of the land before it
    wet = np.zeros((h, w), bool)
    wet[r, k] = on
    if named is not None:
        wet &= cv2.resize((np.asarray(named[0]) == parts.WATER).astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) > .9
    if people is not None:
        wet &= small(ndimage.maximum_filter(people, 9)) < .1
    if near is not None:  # what stands before it
        wet &= small(near) < 1.4 * np.maximum(floor, 1e-6)
    wet = ndimage.binary_erosion(wet, iterations=1)
    to = _mirrored(world, c, floor, sky, level)
    light = np.log(small(image[..., :3].mean(2)) + 6)
    twin = ndimage.map_coordinates(light, [np.nan_to_num(to[..., 1], nan=0) - .5, np.nan_to_num(to[..., 0], nan=0) - .5], order=1, mode="nearest")
    ok = wet & np.isfinite(to[..., 0]) & (to[..., 1] > 1) & (to[..., 0] > 1) & (to[..., 0] < w - 1)
    if ok.sum() < 1200:
        return None
    best = None
    broad = h * .05
    for s in SLOPES:
        # a face leaning by s throws what it mirrors off by twice that, up and down
        tall = 2 * s * c.f
        soft = lambda v, m: ndimage.gaussian_filter(np.where(m, v, 0), (max(tall, .6), .6 + tall * .06)) / np.maximum(ndimage.gaussian_filter(m.astype(float), (max(tall, .6), .6 + tall * .06)), 1e-3)
        fine = lambda v, m: v - ndimage.gaussian_filter(np.where(m, v, 0), broad) / np.maximum(ndimage.gaussian_filter(m.astype(float), broad), 1e-3)
        a, b = fine(soft(twin, ok), ok)[ok], fine(ndimage.gaussian_filter(light, .6), ok)[ok]
        if a.std() < .004:
            continue
        like = float(np.corrcoef(a, b)[0, 1])
        if best is None or like > best[1]:
            best = s, like
    if best is None or best[1] < SURE:  # no mirror: glare or haze lies smooth, but where row differs from row a breeze is on it, whatever the record says
        steep = np.diff(light, axis=0)[(wet[1:] & wet[:-1])]
        return dict(level=level, slope=None, broken=round(float(steep.std()), 3)) if len(steep) > 1200 and steep.std() > BROKEN else None
    return dict(level=level, slope=best[0], sure=round(best[1], 2))


def air(slope: float, wind: float) -> float:
    """The length of water, in kilometres, over which this wind raises ripples as steep as these: what the viewer goes by (water.ts)."""
    return float(np.clip((slope / (1.17 * math.sqrt(.0021 * wind + .0004))) ** 2 / 3, 1e-4, 12))


def lay(w, doc: dict) -> None:
    """Give the waters of a finished world the stillness its photos showed."""
    water = doc.get("water") or {}
    for got in (w.data.get("calm") or {}).values():
        for b in water.get("bodies") or []:
            if b["kind"] == "lake" and b.get("level") is not None and abs(b["level"] - got["level"]) < 1.5:
                far = max(math.sqrt(b["area"]) / 1000, .05)
                if got["slope"] is None:
                    water["wind"] = max(water.get("wind") or 0, BREEZE)
                b["fetch"] = round(far if got["slope"] is None else min(air(got["slope"], water.get("wind") or 3.5), far), 4)
                b["seen"] = True
