#!/usr/bin/env python3
"""Bake detail/crag.webp: a tileable mountainside, cut by water running down the picture.

Open elevation data for most of the world has a point every 30 metres, and rock faces come out as smooth as sheets. The
viewer lays this over steep ground, turned so its gullies run downhill. Drawn here from nothing; no survey went into it.

  r,g = slope across and slope down, 0.5 is none    b = height, 0.5 is that of the ground round about
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

N, FALL = 768, 1.4  # texels a side; how steep the whole sheet is
rng = np.random.default_rng(11)


def noise(period, octaves, gain=0.5, long=1):
    out, a = np.zeros((N, N)), 1.0
    for _ in range(octaves):
        if N // period < 2:
            break
        down = max(2, period // long)
        g = np.pad(rng.standard_normal((down, period)), 3, mode="wrap")
        z = ndimage.zoom(g, (N / down, N / period), order=3, grid_mode=True, mode="nearest")
        a0, b0 = round(3 * N / down), round(3 * N / period)
        out += a * z[a0:a0 + N, b0:b0 + N]
        a, period = a * gain, period * 2
    return out / out.std()


# buttresses: ridges of noise, longer down the slope than across
h = -16.0 * np.abs(noise(6, 5, 0.5, long=3)) + 4.5 * noise(12, 6, 0.6, long=2)
h -= 4.5 * np.abs(noise(32, 4, 0.55, long=2))


def look(h, x, y):
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - i, y - j
    i, j, i1, j1 = i % N, j % N, (i + 1) % N, (j + 1) % N
    a, b, c, d = h[j, i], h[j, i1], h[j1, i], h[j1, i1]
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v, (b - a) * (1 - v) + (d - c) * v, (c - a) * (1 - u) + (d - b) * u - FALL, (i, j, i1, j1, u, v)


def drop(h, at, amount):
    i, j, i1, j1, u, v = at
    k = np.concatenate([j * N + i, j * N + i1, j1 * N + i, j1 * N + i1])
    w = np.concatenate([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]) * np.tile(amount, 4)
    return h + np.bincount(k, w, N * N).reshape(N, N)


for _ in range(26):
    n = 26000
    x, y = rng.uniform(0, N, n), rng.uniform(0, N, n)
    dx, dy, speed, water, load = np.zeros(n), np.zeros(n), np.ones(n), np.ones(n), np.zeros(n)
    for _ in range(70):
        z, gx, gy, at = look(h, x, y)
        dx, dy = dx * 0.25 - gx * 0.75, dy * 0.25 - gy * 0.75
        s = np.hypot(dx, dy) + 1e-9
        dx, dy = dx / s, dy / s
        x, y = x + dx, y + dy
        fall = look(h, x, y)[0] - FALL * dy - z
        room = np.maximum(-fall, 0.01) * speed * water * 1.6
        give = np.where(fall > 0, np.minimum(fall, load), np.where(load > room, (load - room) * 0.3, -np.minimum((room - load) * 0.3, np.maximum(-fall, 0))))
        h = drop(h, at, np.clip(give, -0.35, 0.35))
        load = load - give
        speed = np.sqrt(np.maximum(speed**2 - fall, 0.05)).clip(0, 4)
        water *= 0.975

h = ndimage.gaussian_filter(h, 0.6, mode="wrap")
gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
h -= ndimage.gaussian_filter(h, N / 24, mode="wrap")
print("slope", gx.std().round(3), gy.std().round(3), "height", h.std().round(2))
rgb = np.stack([0.5 + gx / gx.std() * 0.14, 0.5 + gy / gx.std() * 0.14, 0.5 + h / h.std() * 0.16], -1)
Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).save(Path(__file__).resolve().parents[1] / "public/detail/crag.webp", quality=88, method=6)
