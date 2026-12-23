#!/usr/bin/env python3
"""Bake photocopy/almanac/rock.xz: what rock lies at the surface, a sixtieth of a degree a cell (under two kilometres).

  # World Ecological Land Units 2015, USGS and Esri, public domain, 1.6 GB: https://www.sciencebase.gov/catalog/item/63c9d475d34e06fef14f3b22
  python viewer/tools/almanac/rock.py World_Ecological_2015.tif

One of the four maps that went into it is GLiM, the Global Lithological Map (Hartmann and Moosdorf 2012), which drew 92 national and
regional geological maps together. What comes out is written like sources/ecoregions.xz.
"""
import json
import lzma
import struct
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from photocopy.almanac import rock

K = 8  # cells of the map to one of ours


def main():
    tif = sys.argv[1]
    with open(tif + ".vat.dbf", "rb") as f:
        n, head, wide = struct.unpack("<IHH", f.read(32)[4:12])
        f.seek(head)
        a = np.frombuffer(f.read(n * wide), "S1").reshape(n, wide)
    number = lambda i, j: np.array([int(float(b"".join(r) or b"0")) for r in a[:, i:j]])
    value, kind = number(1, 11), number(50, 60)
    lut = np.zeros(value.max() + 1, np.uint8)
    lut[value] = kind
    with rasterio.open(tif) as r:
        W, H, north = r.width // K, r.height // K, r.bounds.top

    def strip(j):
        with rasterio.open(tif) as r:
            z = lut[np.clip(r.read(1, window=Window(0, j * K * 16, W * K, min(K * 16, (H - j * 16) * K))), 0, None)]
        z = z.reshape(-1, K, W, K).transpose(0, 2, 1, 3).reshape(-1, W, K * K)
        c = np.stack([(z == v).sum(-1, dtype=np.int16) for v in range(17)], -1)
        c[..., 0] = 0
        return np.where(c.max(-1) > 0, c.argmax(-1), 0).astype(np.uint8)
    with ThreadPoolExecutor(4) as ex:
        g = np.concatenate(list(ex.map(strip, range(-(-H // 16)))))
    pack(g, north)


def pack(g, north):
    new = np.r_[True, np.diff(g.ravel().astype(np.int16)) != 0]
    raw = lzma.compress(json.dumps(dict(shape=g.shape, north=north, cell=1 / 60)).encode() + b"\n" + np.packbits(new).tobytes() + g.ravel()[new].tobytes(), preset=9)
    rock.SHIPPED.write_bytes(raw)
    print(f"{g.shape}, {len(raw) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
