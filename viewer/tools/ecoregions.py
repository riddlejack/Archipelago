#!/usr/bin/env python3
"""Bake photocopy/sources/ecoregions.xz: which of the world's 846 ecoregions each twentieth of a degree lies in.

  curl -O https://storage.googleapis.com/teow2016/Ecoregions2017.zip    # RESOLVE Ecoregions 2017 (Dinerstein et al.), CC BY 4.0
  python viewer/tools/ecoregions.py Ecoregions2017.zip

What comes out is one lzma stream: a line of JSON with the grid's size and, for each ecoregion, its name, biome and realm;
then a bit for every cell, rows from the north and columns from the west, set where its number is not that of the cell
before; then those new numbers in order, uint16. 0 is open water. An island smaller than a cell still gets the cell it touches.
"""
import json
import lzma
import struct
import sys
import zipfile
from pathlib import Path

import numpy as np
from affine import Affine
from rasterio.features import rasterize

CELL = .05
OUT = Path(__file__).resolve().parents[2] / "photocopy" / "sources" / "ecoregions.xz"


def table(raw: bytes) -> list[dict]:
    """The rows of a dBase file."""
    n, head, wide = struct.unpack("<IHH", raw[4:12])
    cols, at = [], 1
    for o in range(32, head - 1, 32):
        cols.append((raw[o:o + 11].split(b"\0")[0].decode(), at, raw[o + 16]))
        at += raw[o + 16]
    row = lambda i: raw[head + i * wide:head + (i + 1) * wide]
    return [{k: row(i)[a:a + w].decode("latin-1").strip() for k, a, w in cols} for i in range(n)]


def shapes(raw: bytes):
    """Each record of a polygon shapefile as GeoJSON-like rings; even-odd filling sorts out the holes."""
    o = 100
    while o < len(raw):
        words, = struct.unpack(">i", raw[o + 4:o + 8])
        body = raw[o + 8:o + 8 + words * 2]
        o += 8 + words * 2
        parts, points = struct.unpack("<ii", body[36:44])
        starts = [*np.frombuffer(body, "<i4", parts, 44), points]
        xy = np.frombuffer(body, "<f8", points * 2, 44 + 4 * parts).reshape(-1, 2)
        yield [xy[a:b] for a, b in zip(starts, starts[1:])]


def main():
    z = zipfile.ZipFile(sys.argv[1])
    rows, nx, ny = table(z.read("Ecoregions2017.dbf")), round(360 / CELL), round(180 / CELL)
    names = sorted({(r["ECO_NAME"], round(float(r["BIOME_NUM"])), r["REALM"]) for r in rows})
    number = {n: i + 1 for i, n in enumerate(names)}
    sure, touched = np.zeros((ny, nx), np.uint16), np.zeros((ny, nx), np.uint16)
    for r, rings in zip(rows, shapes(z.read("Ecoregions2017.shp"))):
        v = number[r["ECO_NAME"], round(float(r["BIOME_NUM"])), r["REALM"]]
        xy = np.vstack(rings)
        c0, c1 = (int(np.clip(np.floor((q + 180) / CELL), 0, nx - 1)) for q in (xy[:, 0].min(), xy[:, 0].max()))
        r0, r1 = (int(np.clip(np.floor((90 - q) / CELL), 0, ny - 1)) for q in (xy[:, 1].max(), xy[:, 1].min()))
        at = Affine(CELL, 0, -180 + c0 * CELL, 0, -CELL, 90 - r0 * CELL)
        # rings one way round are land and the other way holes (or holes' islands): the shapefile's own rule
        area = lambda q: float(np.sum(q[:-1, 0] * q[1:, 1] - q[1:, 0] * q[:-1, 1]))
        land = [(dict(type="Polygon", coordinates=[q]), 1) for q in rings if area(q) < 0]
        holes = [(dict(type="Polygon", coordinates=[q]), 0) for q in rings if area(q) >= 0]
        for grid, all_ in ((sure, False), (touched, True)):
            a = rasterize(land + ([] if all_ else holes), (r1 - r0 + 1, c1 - c0 + 1), transform=at, all_touched=all_, dtype=np.uint8)
            view = grid[r0:r1 + 1, c0:c1 + 1]
            view[(a > 0) & ((view == 0) | (not all_))] = v
    grid = np.where(sure > 0, sure, touched)
    flat = grid.ravel()
    new = np.diff(flat, prepend=np.uint16(0)) != 0
    head = json.dumps(dict(cell=CELL, shape=[ny, nx], names=names), ensure_ascii=False, separators=(",", ":")).encode() + b"\n"
    raw = head + np.packbits(new).tobytes() + flat[new].astype("<u2").tobytes()
    OUT.write_bytes(lzma.compress(raw, preset=9 | lzma.PRESET_EXTREME))
    print(f"{len(names)} ecoregions, {(grid > 0).mean():.1%} of the cells, {OUT.stat().st_size / 1e3:.0f} kB in {OUT}")


if __name__ == "__main__":
    main()
