"""Sample the island's colours from the cover photograph (abisko-20250324-012, "Aurora over a lone tree").

    PIPELINE_MODULE=pipeline.island_abisko_palette pipeline/run.sh

Reads the 3200 px rendition in site/public/photos and writes site/src/islands/abisko/data/palette.json: linear-light RGB (0 to 1)
for the aurora's core and body, the dark sky, the horizon's glow, the snow in the aurora's light, the
lamp-lit trunk and the crown. Regions are fractions of the frame (x0, y0, x1, y1), chosen by eye.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[1]
PHOTO = REPO / "site" / "public" / "photos" / "abisko-20250324-012" / "3200.webp"
REGIONS = {
    "aurora_core": ((0.03, 0.12, 0.17, 0.60), "top"),
    "aurora_body": ((0.25, 0.22, 0.58, 0.56), "median"),
    "aurora_far": ((0.62, 0.30, 0.98, 0.52), "median"),
    "sky": ((0.80, 0.02, 0.99, 0.18), "low"),
    "horizon": ((0.63, 0.60, 0.95, 0.66), "median"),
    "snow": ((0.05, 0.84, 0.45, 0.98), "median"),
    "snow_bright": ((0.05, 0.84, 0.45, 0.98), "top"),
    "snow_shade": ((0.66, 0.80, 0.80, 0.86), "low"),
    "trunk_lit": ((0.585, 0.66, 0.625, 0.86), "top"),
    "crown": ((0.50, 0.42, 0.74, 0.57), "median"),
    "crown_lit": ((0.50, 0.42, 0.74, 0.57), "top"),
}


def linear(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def main():
    im = np.asarray(Image.open(PHOTO).convert("RGB"), dtype=np.float32)
    h, w, _ = im.shape
    out = {}
    for name, ((x0, y0, x1, y1), how) in REGIONS.items():
        px = im[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)].reshape(-1, 3)
        lum = px @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        if how == "top":
            px = px[lum >= np.percentile(lum, 95)]
        elif how == "low":
            px = px[lum <= np.percentile(lum, 25)]
        else:
            lo, hi = np.percentile(lum, [35, 65])
            px = px[(lum >= lo) & (lum <= hi)]
        srgb = px.mean(axis=0)
        out[name] = {"srgb": [int(round(v)) for v in srgb], "linear": [round(float(v), 4) for v in linear(srgb)]}
    doc = {"$comment": "Written by pipeline/island_abisko_palette.py; do not edit by hand.",
           "photo": "abisko-20250324-012", "rendition": "3200.webp", "colours": out}
    (REPO / "site" / "src" / "islands" / "abisko" / "data" / "palette.json").write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    for k, v in out.items():
        print(k, v["srgb"])


if __name__ == "__main__":
    main()
