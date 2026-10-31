"""Height sheets packed for the wire: the same 16-bit values as a sheet's PNG, smaller once gzipped.

islands-load-r8 (r8-bytes), October 13, 2026. Wyoming's height sheets (range-h.png, slab-h.png, near-h.png:
8-bit RGB, R the high byte and G the low byte of a 16-bit step count, B zero) are the biggest part of what its first
frame waits for over a real link. PNG's filters predict byte by byte, which fits a 16-bit value split over two
channels badly. Here each value is predicted from its left, upper and upper-left neighbours (the median edge
predictor of LOCO-I / JPEG-LS), the residual zigzagged to 16 bits and written as two planes, low bytes then high
bytes, which gzip (the deploy's compression for /_islands/*.bin) packs far better. Lossless: the site's reader
(site/src/islands/wyoming/sheets.ts, decodeHz) gives back exactly the values the PNG holds, and `pack` checks that
by undoing its own packing before it writes.

At gzip -6 (tools/page-checks/tserve.mjs, as the deploy): range-h 6.27 MB as PNG to 4.25, slab-h 2.52 to 1.80,
near-h 1.69 to 1.13.

The file: gzip (level 9, no name or time, so the same sheet gives the same bytes) of b"HZ01", width and height as
little-endian uint32, then width*height low bytes, then width*height high bytes, row by row from the top. Gzipped in
the file, as Australia's stacks bake is, so it is as small on a server that does not compress it (the deploy's
compression on top of it costs a few hundred bytes). Written beside each PNG as <name>.hz.bin.

    pipeline/.venv/bin/python -m pipeline.height_sheet_pack site/public/_islands/wyoming range-h slab-h near-h

`pipeline.wyoming_island build` runs it after writing the sheets, so the two never disagree.
"""
from __future__ import annotations

import gzip
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

MAGIC = b"HZ01"


def _predict(v: np.ndarray) -> np.ndarray:
    """The median edge predictor of every value from its decoded neighbours (the first row from its left, the first
    column from above, the first value from 0), as the reader computes it."""
    a = np.zeros_like(v)
    a[:, 1:] = v[:, :-1]
    b = np.zeros_like(v)
    b[1:, :] = v[:-1, :]
    c = np.zeros_like(v)
    c[1:, 1:] = v[:-1, :-1]
    lo, hi = np.minimum(a, b), np.maximum(a, b)
    p = np.where(c >= hi, lo, np.where(c <= lo, hi, a + b - c))
    p[0, :] = a[0, :]
    p[1:, 0] = b[1:, 0]
    return p


def _unpack(buf: bytes) -> np.ndarray:
    w, h = struct.unpack_from("<II", buf, 4)
    n = w * h
    z = np.frombuffer(buf, np.uint8, n, 12).astype(np.int64) | (np.frombuffer(buf, np.uint8, n, 12 + n).astype(np.int64) << 8)
    r = ((z >> 1) ^ -(z & 1)).reshape(h, w)
    v = np.zeros((h, w), np.int64)
    # row by row, as the reader does (a column at a time would need the row above only, but the median needs the left)
    for y in range(h):
        for x in range(w):
            if y == 0:
                p = v[0, x - 1] if x else 0
            elif x == 0:
                p = v[y - 1, 0]
            else:
                a, b, c = v[y, x - 1], v[y - 1, x], v[y - 1, x - 1]
                p = min(a, b) if c >= max(a, b) else max(a, b) if c <= min(a, b) else a + b - c
            v[y, x] = p + r[y, x]
    return v


def values(png: Path) -> np.ndarray:
    im = np.array(Image.open(png))
    if im.ndim != 3 or im.shape[2] < 3 or im.dtype != np.uint8:
        raise ValueError(f"{png}: not an 8-bit RGB height sheet")
    if im.shape[2] == 3 and not (im[..., 2] == 0).all():
        raise ValueError(f"{png}: B is not zero; the reader reads R and G only, but this packing would drop B")
    return im[..., 0].astype(np.int64) * 256 + im[..., 1]


def pack(png: Path, check: str = "fast") -> bytes:
    v = values(png)
    h, w = v.shape
    r = v - _predict(v)
    z = ((r << 1) ^ (r >> 63)).astype(np.uint64)
    if int(z.max()) > 0xFFFF:
        raise ValueError(f"{png}: a residual does not fit 16 bits")
    z = z.astype(np.uint16)
    buf = MAGIC + struct.pack("<II", w, h) + (z & 0xFF).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes()
    # the check: undo the packing (the vectorised predictor from the values the slow reader would rebuild), and in
    # full ('slow') walk it sample by sample as the site's reader does
    zz = np.frombuffer(buf, np.uint8, w * h, 12).astype(np.int64) | (np.frombuffer(buf, np.uint8, w * h, 12 + w * h).astype(np.int64) << 8)
    rr = ((zz >> 1) ^ -(zz & 1)).reshape(h, w)
    if not np.array_equal(rr + _predict(v), v):
        raise ValueError(f"{png}: the packing does not give the values back")
    if check == "slow" and not np.array_equal(_unpack(buf), v):
        raise ValueError(f"{png}: the sample-by-sample reader does not give the values back")
    return buf


def pack_dir(folder: Path, names: list[str]) -> None:
    for name in names:
        png = folder / f"{name}.png"
        out = folder / f"{name}.hz.bin"
        buf = gzip.compress(pack(png), 9, mtime=0)
        out.write_bytes(buf)
        print(f"height_sheet_pack: {out.name} {len(buf) / 1e6:.2f} MB (from {png.stat().st_size / 1e6:.2f} MB PNG)")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    pack_dir(Path(sys.argv[1]), sys.argv[2:])
