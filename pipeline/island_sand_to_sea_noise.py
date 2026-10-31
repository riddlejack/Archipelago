"""Sand to sea island: the noise tile the ground's materials read.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_noise [--size 512] [--cells 64] [--out <dir>]

The sand, the stone and the ground between them are shaped by some thirty slow noises of the world position (the swells
on a dune's back, the streaks down the wind, the bends in the ripples' crests, the stone's beds, the scrub's mats, the
streamers and the gusts that carry them). Computed in the shader, each was eight hashes and eight gradients for every
pixel, and together they were two thirds of the frame. This is the same noise made once and read as a picture.

It is the noise the shaders computed, not a likeness of it: MaterialX's gradient noise as three.js carries it (Perlin's
lattice, sixteen gradient directions, the quintic fade, times 0.982), on a lattice that wraps, so the tile repeats
without a seam. One octave: its energy lies between about half a cycle and two cycles a lattice cell. Each of the four
channels has its own lattice and is a level slice a quarter of a cell above a layer, where a slice has the spread of
the whole volume (standard deviation 0.265; a slice through a layer itself is 0.25, one half way between is 0.28).
No photograph is read.

Writes noise.png (into site/public/_islands/sand-to-sea/): R, G, B and A are four independent noises, each stored as
0.5 + 0.5 x noise, with `cells` lattice cells across the tile (eight texels a cell at the defaults). The alpha channel
is data like the others: the page must decode the file as it is, never premultiplied.

And noise.json, which also says where on the tile the sand's seven still noises should start (`anchors`). A noise read
from a tile is a new pattern wherever it starts, and one view of this island is judged against a photograph: the sand
beside DSC_5106, from the dune vantage of the lab page. For that view the computed noise is worked out again here,
exactly (MaterialX's own hash), on the ground the frame shows (a ray to each patch of the frame, marched onto layout
a's heights, so every part of the picture has the same say), and the tile is searched, every channel and every
whole-texel start, for the stretch most like it. So the swells, the streaks and the stretches where the ripples stand
are where they were in that frame; everywhere else the pattern is new and its statistics are the same. The starts are
written into sand.ts by hand: bake the tile again and they must be copied again.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

from . import paths

OUT = paths.PIPELINE_DIR.parent / "site" / "public" / "_islands" / "sand-to-sea"
SEED = 20250403  # the afternoon of the dune photographs
LEVEL = 0.25  # how far above a lattice layer each channel is cut, in cells
SCALE = 0.982  # MaterialX's own factor on its 3D gradient noise


def fade(t):
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def gradient(h, x, y, z):
    """The dot product with one of Perlin's sixteen gradient directions (mx_gradient_float)."""
    h = h & 15
    u = np.where(h < 8, x, y)
    v = np.where(h < 4, y, np.where((h == 12) | (h == 14), x, z))
    return np.where(h & 1, -u, u) + np.where(h & 2, -v, v)


def slice_of_noise(n, cells, rng):
    """One channel: n x n samples (texel centres) of a level slice of the noise, on a lattice of cells x cells that wraps."""
    lattice = rng.integers(0, 16, (cells, cells, 2))  # a random gradient at each lattice point of the two layers the slice lies between
    c = (np.arange(n) + 0.5) * (cells / n)
    px, py = np.meshgrid(c, c)
    ix, iy = np.floor(px).astype(int), np.floor(py).astype(int)
    fx, fy, fz = px - ix, py - iy, LEVEL
    u, v, w = fade(fx), fade(fy), fade(fz)

    def corner(dx, dy, dz):
        return gradient(lattice[(iy + dy) % cells, (ix + dx) % cells, dz], fx - dx, fy - dy, fz - dz)

    def lerp(a, b, t):
        return a + (b - a) * t

    low = lerp(lerp(corner(0, 0, 0), corner(1, 0, 0), u), lerp(corner(0, 1, 0), corner(1, 1, 0), u), v)
    high = lerp(lerp(corner(0, 0, 1), corner(1, 0, 1), u), lerp(corner(0, 1, 1), corner(1, 1, 1), u), v)
    return (SCALE * lerp(low, high, w)).astype(np.float32)


def build(n=512, cells=64):
    rng = np.random.default_rng(SEED)
    return np.stack([slice_of_noise(n, cells, rng) for _ in range(4)], -1)


def seam(t):
    """The largest step across the tile's edges over the largest step inside it: about 1 when the tile wraps cleanly."""
    inside = max(np.abs(np.diff(t, axis=0)).max(), np.abs(np.diff(t, axis=1)).max())
    across = max(np.abs(t[0] - t[-1]).max(), np.abs(t[:, 0] - t[:, -1]).max())
    return float(across / inside)


# --- where the sand's still noises start on the tile (see the head of this file) ---

M32 = 0xFFFFFFFF
# The dune vantage in the engine's world metres (layout a; the lab page at ?view=dunes&beside=dunes&x=220&z=300&off=-60
# &pitch=-6&utc=2025-04-03T16:43:00Z): where the camera stands on the map and its eye above the ground, the way it
# looks (a unit vector, y up), the half-height and half-width of the island's half of the window as tangents (20.6
# degrees tall; the half is 1000 x 1200), and the wind's heading on the map (meta.json: towards 38 degrees).
VANTAGE = {
    "at": (-780.0, 180.0), "eye": 1.7, "looks": (0.11409727, -0.10452846, -0.98795527),
    "tan_up": 0.18174, "tan_across": 0.15145, "wind": (0.99254615, -0.12186934),
}
# name: (the axes its cells lie on: the wind's or the map's; metres a cell on each; the computed noise's third
# coordinate; how far from the camera it matters, metres, or None for as far as the frame goes). The two that say
# where ripples stand matter only where a ripple is wider than a pixel; the fine swell a little further.
STILL = {
    "swellA": ("wind", 34, 85, 1.3, None), "swellAfine": ("wind", 9.5, 27, 4.6, 160), "swellB": ("wind", 70, 46, 8.2, None),
    "stand": ("map", 46, 46, 21.9, 110), "standNear": ("wind", 7, 13, 30.7, 110),
    "streak": ("wind", 120, 9, 3.3, None), "patch": ("map", 70, 70, 7.7, None),
}


def ground_in_frame(across=34, down=40):
    """Where the vantage's frame meets the ground: one ray to each patch of the island's half of the window, marched
    onto layout a's heights. Returns the map positions (x, z) of the rays that land (the rest see sky) and how far
    each is from the camera."""
    meta = json.loads((OUT / "a" / "heights.json").read_text(encoding="utf-8"))
    w, h = meta["width"], meta["height"]
    sx, sz = meta["size_m"]
    y = np.frombuffer((OUT / "a" / "heights.bin").read_bytes(), "<u2").reshape(h, w).astype(np.float64)
    y = meta["min_m"] + y / 65535.0 * (meta["max_m"] - meta["min_m"]) - meta.get("sea_level_m", 0.0)

    def height(x, z):  # row 0 is the far edge (-z), column 0 the left edge (-x)
        i, j = np.clip((x / sx + 0.5) * (w - 1), 0, w - 1.001), np.clip((z / sz + 0.5) * (h - 1), 0, h - 1.001)
        i0, j0 = np.floor(i).astype(int), np.floor(j).astype(int)
        fi, fj = i - i0, j - j0
        return (y[j0, i0] * (1 - fi) + y[j0, i0 + 1] * fi) * (1 - fj) + (y[j0 + 1, i0] * (1 - fi) + y[j0 + 1, i0 + 1] * fi) * fj

    cx, cz = VANTAGE["at"]
    eye = np.array([cx, float(height(np.array(cx), np.array(cz))) + VANTAGE["eye"], cz])
    f = np.array(VANTAGE["looks"])
    r = np.cross(f, [0.0, 1.0, 0.0])
    r /= np.linalg.norm(r)
    u = np.cross(r, f)
    a, b = np.meshgrid((np.arange(across) + 0.5) / across * 2 - 1, (np.arange(down) + 0.5) / down * 2 - 1)
    rays = f + a.reshape(-1, 1) * VANTAGE["tan_across"] * r + b.reshape(-1, 1) * VANTAGE["tan_up"] * u
    rays /= np.linalg.norm(rays, axis=1, keepdims=True)
    hit = np.full(len(rays), np.nan)
    t = np.full(len(rays), 1.0)
    for _ in range(4000):  # a step of a hundredth of the way so far: fine near, coarse far
        p = eye + rays * t[:, None]
        under = np.isnan(hit) & (p[:, 1] < height(p[:, 0], p[:, 2])) & (np.abs(p[:, 0]) < sx / 2) & (np.abs(p[:, 2]) < sz / 2)
        hit[under] = t[under]
        t = t + np.maximum(0.05, t * 0.01)
        if t.min() > 2500:
            break
    ok = ~np.isnan(hit)
    p = eye + rays[ok] * hit[ok][:, None]
    return p[:, 0], p[:, 2], hit[ok]


def _rotl(x, k):
    return ((x << k) | (x >> (32 - k))) & M32


def mx_hash(x, y, z):
    """mx_hash_int of three lattice coordinates (Bob Jenkins' final mix), on arrays of integers."""
    a = b = c = (0xDEADBEEF + (3 << 2) + 13) & M32
    a = (a + (x & M32)) & M32
    b = (b + (y & M32)) & M32
    c = (c + (z & M32)) & M32
    c ^= b; c = (c - _rotl(b, 14)) & M32
    a ^= c; a = (a - _rotl(c, 11)) & M32
    b ^= a; b = (b - _rotl(a, 25)) & M32
    c ^= b; c = (c - _rotl(b, 16)) & M32
    a ^= c; a = (a - _rotl(c, 4)) & M32
    b ^= a; b = (b - _rotl(a, 14)) & M32
    c ^= b; c = (c - _rotl(b, 24)) & M32
    return c


def mx_noise(px, py, pz):
    """mx_noise_float of a point, as the shaders computed it."""
    px, py, pz = np.broadcast_arrays(np.asarray(px, float), np.asarray(py, float), np.asarray(pz, float))
    ix, iy, iz = (np.floor(q).astype(np.int64) for q in (px, py, pz))
    fx, fy, fz = px - ix, py - iy, pz - iz
    u, v, w = fade(fx), fade(fy), fade(fz)

    def corner(dx, dy, dz):
        return gradient(mx_hash(ix + dx, iy + dy, iz + dz), fx - dx, fy - dy, fz - dz)

    def lerp(a, b, t):
        return a + (b - a) * t

    low = lerp(lerp(corner(0, 0, 0), corner(1, 0, 0), u), lerp(corner(0, 1, 0), corner(1, 1, 0), u), v)
    high = lerp(lerp(corner(0, 0, 1), corner(1, 0, 1), u), lerp(corner(0, 1, 1), corner(1, 1, 1), u), v)
    return SCALE * lerp(low, high, w)


def anchors(t, cells):
    """For each still noise: the channel and the start (in tiles) whose stretch of the tile is most like the computed
    noise on the ground the vantage's frame shows, and how alike the two are there (1 is the same)."""
    n = t.shape[0]
    x, z, far = ground_in_frame()
    wind = np.array(VANTAGE["wind"])
    out = {}
    for name, (axes, su, sv, third, reach) in STILL.items():
        say = np.ones(len(x)) if reach is None else np.clip(2.0 - far / reach, 0.0, 1.0)  # full to `reach`, none by twice it
        if axes == "wind":
            u, v = (x * wind[0] + z * wind[1]) / su, (z * wind[0] - x * wind[1]) / sv
        else:
            u, v = x / su, z / sv
        was = mx_noise(u, v, third)
        tu, tv = u / cells * n - 0.5, v / cells * n - 0.5  # texel coordinates before the start is added
        iu, iv = np.floor(tu).astype(int), np.floor(tv).astype(int)
        fu, fv = tu - iu, tv - iv
        best = None
        for ch in range(4):
            # for every whole-texel start at once: the sum over the points of was x tile, and of tile squared
            tile = t[..., ch].astype(np.float64)
            cross, power = np.zeros((n, n)), np.zeros((n, n))
            for k in np.nonzero(say > 0)[0]:
                a = np.roll(tile, (-iv[k], -iu[k]), (0, 1))
                b = np.roll(a, -1, 0)
                val = (a * (1 - fu[k]) + np.roll(a, -1, 1) * fu[k]) * (1 - fv[k]) + (b * (1 - fu[k]) + np.roll(b, -1, 1) * fu[k]) * fv[k]
                cross += say[k] * was[k] * val
                power += say[k] * val * val
            err = (say * was * was).sum() - 2 * cross + power
            j, i = np.unravel_index(np.argmin(err), err.shape)
            if best is None or err[j, i] < best[0]:
                alike = cross[j, i] / np.sqrt((say * was * was).sum() * power[j, i])
                best = (err[j, i], {"channel": "xyzw"[ch], "ou": round(i / n, 4), "ov": round(j / n, 4), "alike": round(float(alike), 3)})
        out[name] = best[1]
    out["groundPoints"] = int(len(x))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", type=int, default=512)
    ap.add_argument("--cells", type=int, default=64)
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--no-anchors", action="store_true", help="skip the search for the starts (a minute or two)")
    a = ap.parse_args(argv)
    t = build(a.size, a.cells)
    flat = t.reshape(-1, 4)
    spread = [round(float(s), 4) for s in flat.std(0)]
    between = np.corrcoef(flat.T)
    alike = round(float(np.abs(between[np.triu_indices(4, 1)]).max()), 4)
    a.out.mkdir(parents=True, exist_ok=True)
    bytes8 = (np.clip(t * 0.5 + 0.5, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(bytes8, "RGBA").save(a.out / "noise.png", optimize=True)
    starts = None if a.no_anchors else anchors(bytes8 / 255.0 * 2.0 - 1.0, a.cells)  # fitted to the tile as the page reads it
    (a.out / "noise.json").write_text(json.dumps({
        "what": "Tileable noise for the ground's materials: four independent channels (R, G, B, A), each 0.5 + 0.5 x noise",
        "method": "MaterialX gradient noise (Perlin's lattice, 16 gradients, quintic fade, x 0.982) on a lattice that wraps; "
                  "each channel a level slice 0.25 of a cell above a layer; no photograph read",
        "size": a.size, "cells": a.cells, "texelsPerCell": a.size / a.cells, "seed": SEED, "level": LEVEL,
        "std": spread, "range": [round(float(t.min()), 3), round(float(t.max()), 3)],
        "largestCorrelationBetweenChannels": alike, "seamOverLargestStepInside": round(seam(t), 3),
        "note": "alpha is data: decode without premultiplying",
        "anchors": starts,
        "anchorsFor": "the sand's still noises at the dune vantage (lab page ?view=dunes&x=220&z=300&off=-60): channel and start, "
                      "in tiles, of the stretch of the tile most like the computed noise there; `alike` 1 is the same. Copied into sand.ts.",
    }, indent=1) + "\n", encoding="utf-8")
    if starts:
        for name, s in starts.items():
            if isinstance(s, dict):
                print(f"  {name}: .{s['channel']} from ({s['ou']}, {s['ov']}), alike {s['alike']}")
    print(f"noise: {a.size} px, {a.cells} cells, std {spread}, channels alike at most {alike}, seam {seam(t):.2f} -> {a.out / 'noise.png'}")


if __name__ == "__main__":
    main()
