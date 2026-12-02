"""The seabed past the cape's slab (site/src/islands/sand-to-sea/cape-seabed.ts; film review #467, December 2, 2026).

  python -m pipeline.island_sand_to_sea_seabed [--fetch]

From: Roca, M.; Lee, C. B.; Pertiwi, A. P.; Blume, A.; Caballero, I.; Navarro, G.; et al. (2024), "Bathymetry Balearic
Islands - 10 m raster", figshare, https://doi.org/10.6084/m9.figshare.26898310.v1, CC BY 4.0: the archipelago's
available bathymetry on a 10 m grid from 0 to 40 m (inverse distance weighting; EPSG:4326, float32, tiles of 128, not
compressed). The file is 2.39 GB and not a cloud-optimised GeoTIFF, but its tiles stand whole in it: the index (its last
438 kB) and the eight tiles round the cape (524 kB) are read by range, into the gitignored pipeline/.cache.

What is done to it: the island's frame (Frame, island_sand_to_sea.py: x on bearing 45, the vantage at his fix), a 40 m
grid over the slab and 400 m past it, smoothed over 30 m (the interpolation's dimples are its points); past the 40 m
contour, where the raster ends, carried on from the nearest of it at 0.14 a metre (the north side's own slope from 20 m
to 40 m); half metres, a byte each. Inside the slab it is not used: the drawn bed there is the island's own (its
isobath profile and its cliff foot, island_sand_to_sea_cape.py). On the north side the two agree: 480, 520, 560 and
600 m up the slab's z axis at x 100, the profile says 15, 20, 24 and 33 m and the raster 17.9, 20.5, 25.3 and 29.7; on
the south side the raster falls faster (30 m inside 100 m of the cliff).
"""

import argparse
import base64
import json
import math
import struct
import subprocess

import numpy as np

from . import paths

URL = "https://ndownloader.figshare.com/files/48973726"
CACHE = paths.PIPELINE_DIR / ".cache" / "balears-10m"
IFD = 2388483910                    # the index's place in the file (BigTIFF), its end, and the tiles' offsets and sizes in it
END = 2388922122
OFFSETS, SIZES, TILES = 146104, 376, 36432
ACROSS = 276                        # tiles a row
PX, X0, Y0 = 8.996670880741638e-05, 1.1583917752756832, 40.09627205590796
ROWS, COLS = (11, 13), (176, 180)
VANTAGE = (39.9592222, 3.2093472)   # his fix, and where it stands in the island's world metres (cb/meta.json)
CELL, SMOOTH, SLOPE = 40.0, 30.0, 0.14
HALF = (810.0, 820.0)               # the padded grid's half sizes (water/past.ts PAST_PAD)


def fetch():
    CACHE.mkdir(parents=True, exist_ok=True)

    def part(a, b):
        return subprocess.run(["curl", "-sL", "--fail", "-r", f"{a}-{b}", URL], capture_output=True, check=True).stdout

    tail = part(IFD, END)
    offs = struct.unpack(f"<{TILES}Q", tail[OFFSETS:OFFSETS + 8 * TILES])
    for r in range(*ROWS):
        for c in range(*COLS):
            k = r * ACROSS + c
            (CACHE / f"{r}-{c}.f32").write_bytes(part(offs[k], offs[k] + 4 * 128 * 128 - 1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true")
    if ap.parse_args().fetch:
        fetch()
    a = np.block([[np.frombuffer((CACHE / f"{r}-{c}.f32").read_bytes(), np.float32).reshape(128, 128) for c in range(*COLS)] for r in range(*ROWS)])
    site = paths.PIPELINE_DIR.parent / "site"
    meta = json.loads((site / "public/_islands/sand-to-sea/cb/meta.json").read_text())
    vx, _, vz = meta["world"]["vantage"] if "world" in meta else (-205.0, 0, -200.0)
    lat0, lon0 = VANTAGE
    ra, f = 6378137.0, 1 / 298.257223563
    e2, s2 = f * (2 - f), math.sin(math.radians(lat0)) ** 2
    mlat = math.radians(1) * ra * (1 - e2) / (1 - e2 * s2) ** 1.5
    mlon = math.radians(1) * ra * math.cos(math.radians(lat0)) / math.sqrt(1 - e2 * s2)
    h = math.sqrt(0.5)

    def depth(x, z):
        xr, zr = x - vx, -(z - vz)
        lon, lat = lon0 + (xr - zr) * h / mlon, lat0 + (xr + zr) * h / mlat
        c = (lon - (X0 + COLS[0] * 128 * PX)) / PX - 0.5
        r = ((Y0 - ROWS[0] * 128 * PX) - lat) / PX - 0.5
        c0, r0 = np.clip(np.floor(c).astype(int), 0, a.shape[1] - 2), np.clip(np.floor(r).astype(int), 0, a.shape[0] - 2)
        fc, fr = c - c0, r - r0
        return -((a[r0, c0] * (1 - fc) + a[r0, c0 + 1] * fc) * (1 - fr) + (a[r0 + 1, c0] * (1 - fc) + a[r0 + 1, c0 + 1] * fc) * fr)

    # 10 m over the region; the raster's 0 is both land and the sea past 40 m: land is what joins the slab's middle
    xs, zs = np.arange(-HALF[0], HALF[0] + 1, 10.0), np.arange(-HALF[1], HALF[1] + 1, 10.0)
    x, z = np.meshgrid(xs, zs)
    d = depth(x, z)
    none = d < 0.2
    land = np.zeros_like(none)
    land[np.argmin(abs(zs)), np.argmin(abs(xs + 200))] = True
    while True:
        g = land.copy()
        g[1:] |= land[:-1]; g[:-1] |= land[1:]; g[:, 1:] |= land[:, :-1]; g[:, :-1] |= land[:, 1:]
        g &= none
        if (g == land).all():
            break
        land = g
    deep = none & ~land
    kx, kz = x[~none], z[~none]
    kd = d[~none]
    for j, i in zip(*np.nonzero(deep)):
        q = (kx - x[j, i]) ** 2 + (kz - z[j, i]) ** 2
        n = np.argsort(q)[:24]
        d[j, i] = kd[n].mean() + SLOPE * math.sqrt(q[n[0]])
    d[land] = 0
    k = np.exp(-0.5 * (np.arange(-8, 9) * 10.0 / SMOOTH) ** 2)
    k /= k.sum()
    pad = np.pad(d, 8, mode="edge")
    pad = np.apply_along_axis(lambda v: np.convolve(v, k, "same"), 0, pad)
    d = np.apply_along_axis(lambda v: np.convolve(v, k, "same"), 1, pad)[8:-8, 8:-8]
    gx, gz = np.arange(-HALF[0], HALF[0] + 1, CELL), np.arange(-HALF[1], HALF[1] + 1, CELL)
    out = np.array([[d[min(len(zs) - 1, round((q + HALF[1]) / 10)), min(len(xs) - 1, round((p + HALF[0]) / 10))] for p in gx] for q in gz])
    byte = np.clip(np.round(out * 2), 0, 255).astype(np.uint8)
    text = (
        "// Written by pipeline/island_sand_to_sea_seabed.py; do not edit by hand. The seabed round the cape, half metres, a byte\n"
        "// each: row j is z = z0 + j cell, column i is x = x0 + i cell (world metres). Roca, Lee, Pertiwi, Blume, Caballero, Navarro\n"
        "// and others (2024), \"Bathymetry Balearic Islands - 10 m raster\", figshare, doi.org/10.6084/m9.figshare.26898310.v1,\n"
        "// CC BY 4.0; what is done to it is at that script's head.\n"
        f"export const CAPE_SEABED = {{\n  x0: {gx[0]:g},\n  z0: {gz[0]:g},\n  cell: {CELL:g},\n  nx: {len(gx)},\n  nz: {len(gz)},\n  step: 0.5,\n"
        f"  data:\n    '{base64.b64encode(byte.tobytes()).decode()}',\n}};\n"
    )
    (site / "src/islands/sand-to-sea/cape-seabed.ts").write_text(text)
    print(byte.shape, byte.max() / 2, len(text))


if __name__ == "__main__":
    main()
