"""Sand to sea's sky: one clear day sky at every bearing, for the island engine's dome (site/src/islands/sky.ts).

    python3 pipeline/island_sand_to_sea_sky.py

Writes site/public/_islands/sand-to-sea/sky.png (512 x 256, sRGB, equirectangular: row 0 the zenith, the last row
the nadir; every column the same, so the sky is the same blue all round) and sky.json beside it (the air under the
horizon, and where each colour was read). Standard library only.

Jack, second review (October 8), preferred one plain blue sky to the two-tone look and suspected the missing haze. So: not colour by direction, one
sky, deeper at the zenith and paling into the dusty afternoon's haze toward the horizon, and under the horizon the
same air carried on down (a sky blue that darkens a little toward the nadir), so the slab floats in open air.

The colours, as shown (sRGB), each read off his own day frames in this room (site/public/photos/<id>/2200.webp,
box averages; rows and columns are of that rendition):
  ZENITH   86 143 210  mallorca-20250406-008 (Formentor by day), rows 0 to 110, columns 0 to 990: the deepest blue
                       of his day frames, the top of a frame that looks a little down at the sea.
  HIGH    186 209 241  morocco-20250403-018 (the erg, the same afternoon as DSC_5106), rows 0 to 147, columns 0 to
                       330 (186 203 232), with morocco-20250403-014, rows 0 to 98, columns 0 to 1100 (186 215 251):
                       the desert's own blue about 15 to 20 degrees up.
  HORIZON 226 227 231  morocco-20250403-018, rows 440 to 510, columns 440 to 1760: the erg's dusty haze at the
                       skyline (DSC_5106's own low sky is the same white, 233 236 230 at rows 411 to 442).
  BELOW   the sky about 30 degrees up, carried under the horizon and darkened toward the nadir by the engine's AIR.
The colours are mixed in linear light by elevation.
"""
from __future__ import annotations

import json
import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site" / "public" / "_islands" / "sand-to-sea"
W, H = 512, 256

ZENITH = (86, 143, 210)
HIGH = (186, 209, 241)
HORIZON = (226, 227, 231)
HIGH_AT = 17.0  # degrees up where HIGH was read (the frames' tops)
# under the horizon: the haze holds for the first degrees (no line at the horizon), then the air is the sky's own
# blue at this elevation, which the engine reads at BAND_AT degrees down and carries to the nadir
BELOW_LIKE = 30.0
BAND_AT = 20.0


def lin(c: int) -> float:
    s = c / 255
    return s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4


def enc(v: float) -> int:
    v = min(1.0, max(0.0, v))
    s = v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055
    return int(round(s * 255))


def smooth(a: float, b: float, x: float) -> float:
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def sky_at(el: float) -> tuple[float, float, float]:
    """The day sky at `el` degrees up, linear."""
    z, m, h = [list(map(lin, c)) for c in (ZENITH, HIGH, HORIZON)]
    if el <= HIGH_AT:
        # the haze thins quickly over the first degrees (a dusty horizon is a band, not a gradient to the zenith)
        t = math.sin(math.radians(el)) / math.sin(math.radians(HIGH_AT))
        t = t ** 0.6
        return tuple(h[i] + (m[i] - h[i]) * t for i in range(3))
    t = (el - HIGH_AT) / (90 - HIGH_AT)
    t = smooth(0, 1, t) ** 0.8
    return tuple(m[i] + (z[i] - m[i]) * t for i in range(3))


def row_colour(el: float) -> tuple[float, float, float]:
    if el >= 0:
        return sky_at(el)
    # under the horizon: the horizon's haze for the first two degrees, then the sky's blue at BELOW_LIKE up
    d = -el
    k = smooth(1.0, 8.0, d)
    a, b = sky_at(0.0), sky_at(BELOW_LIKE)
    return tuple(a[i] + (b[i] - a[i]) * k for i in range(3))


def png(path: Path, w: int, h: int, rows: list[bytes]) -> None:
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(t: bytes, d: bytes) -> bytes:
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    data += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(data)


def main() -> None:
    rows = []
    for j in range(H):
        el = 90 - (j + 0.5) / H * 180
        c = bytes(enc(v) for v in row_colour(el))
        rows.append(c * W)
    OUT.mkdir(parents=True, exist_ok=True)
    png(OUT / "sky.png", W, H, rows)
    meta = {
        "$comment": "Written by pipeline/island_sand_to_sea_sky.py; do not edit by hand.",
        "says": "one clear day sky at every bearing: deeper at the zenith, paling into the dusty haze at the horizon",
        "sources": {
            "zenith": {"photo": "mallorca-20250406-008", "srgb": ZENITH, "box": "rows 0-110, columns 0-990 of 2200x1467"},
            "high": {"photos": ["morocco-20250403-018", "morocco-20250403-014"], "srgb": HIGH, "elevation_deg": HIGH_AT},
            "horizon": {"photo": "morocco-20250403-018", "srgb": HORIZON, "box": "rows 440-510, columns 440-1760 of 2200x1467"},
        },
        # the air under the horizon: wholly the band's colour (the sky's blue at BELOW_LIKE up), not muted to grey
        "air_under": {"from_band": 1.0, "sat": 1.0, "band_at": BAND_AT, "haze_at": 2},
        "visibility_m": 25000,
    }
    (OUT / "sky.json").write_text(json.dumps(meta, indent=1) + "\n")
    print("sky.png and sky.json written:", [tuple(enc(v) for v in row_colour(e)) for e in (90, 45, 17, 5, 0, -5, -20, -60)])


if __name__ == "__main__":
    main()
