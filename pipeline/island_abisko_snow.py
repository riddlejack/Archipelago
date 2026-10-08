"""The Abisko island's close snow detail: Poly Haven's CC0 scan snow_02 prepared for histogram-preserving
stochastic tiling (Heitz and Neyret 2018, "High-Performance By-Example Noise using a Histogram-Preserving
Blending Operator").

    pipeline/.venv/bin/python -m pipeline.island_abisko_snow

Reads   site/public/_islands/_textures/snow_02/nor.webp   (2048 x 2048, 2 m a tile, OpenGL normal; fetched by
        pipeline/island_textures.py)
Writes  site/public/_islands/abisko/snow-detail.png       1024 x 1024 RGB8: R, G the normal's x and y slopes, each
                                                          Gaussianised (mean 0.5, sd 1/6); B 0
        site/public/_islands/abisko/snow-detail-lut.png   256 x 1 RGB8: R, G the inverse transforms (a Gaussian
                                                          value's place in the source's own distribution)

What is kept of the scan is its fine grain. The scan has a few boot and animal tracks in it, broad dents tens of
pixels across: tiled at random they would scatter tracks over the island. So the slopes are high-passed (a
Gaussian of 10 px, 1 cm, taken off) and clipped at three of their standard deviations before the histogram is
taken; what is left is the crust's grain, a millimetre to a centimetre.

The shader (site/src/islands/abisko/ground.ts) blends three randomly offset taps of the Gaussianised texture on a
triangle grid with weights w, takes (sum w (G - 0.5)) / sqrt(sum w^2) + 0.5, so the blend has the source's own
spread, and reads the result back through the LUT.
"""

from pathlib import Path

import cv2
import numpy as np
from scipy.special import ndtri

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "site/public/_islands/_textures/snow_02/nor.webp"
OUT = ROOT / "site/public/_islands/abisko"
N = 1024
LUT_N = 256


def gaussianise(v: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Values (any distribution) to a Gaussian of mean 0.5 and sd 1/6 by rank; and the LUT that takes a Gaussian
    value back to the source's value (the source's quantile at that Gaussian's cumulative probability)."""
    flat = v.ravel()
    order = np.argsort(flat, kind="stable")
    ranks = np.empty_like(order)
    ranks[order] = np.arange(flat.size)
    u = (ranks + 0.5) / flat.size
    g = np.clip(0.5 + ndtri(u) / 6.0, 0.0, 1.0).reshape(v.shape)
    # the LUT: for each Gaussian value x in [0, 1], the source quantile at its cumulative probability
    x = (np.arange(LUT_N) + 0.5) / LUT_N
    from scipy.special import ndtr

    p = ndtr((x - 0.5) * 6.0)
    lut = np.quantile(flat, p)
    return g, lut


def main() -> None:
    img = cv2.imread(str(SRC), cv2.IMREAD_UNCHANGED)
    if img is None:
        raise SystemExit(f"cannot read {SRC}: run python -m pipeline.island_textures fetch snow_02")
    rgb = img[:, :, ::-1].astype(np.float32) / 255.0  # BGR(A) to RGB
    sx = rgb[:, :, 0] * 2 - 1
    sy = rgb[:, :, 1] * 2 - 1
    out = []
    luts = []
    spans = []
    for s in (sx, sy):
        # (wrap: the tile is seamless, so the blur wraps too)
        big = np.pad(s, 64, mode="wrap")
        low = cv2.GaussianBlur(big, (0, 0), 10.0)[64:-64, 64:-64]
        hp = s - low
        sd = float(hp.std())
        hp = np.clip(hp, -3 * sd, 3 * sd)
        hp = cv2.resize(hp, (N, N), interpolation=cv2.INTER_AREA)
        # the slope range kept, as a value 0..1 for the LUT (centred: 0.5 is flat)
        span = float(np.abs(hp).max())
        v = 0.5 + hp / (2 * span)
        g, lut = gaussianise(v)
        spans.append(span)
        out.append(g)
        luts.append(lut)
        print(f"slope sd {sd:.4f} (high-passed), kept span +-{span:.4f}")
    OUT.mkdir(parents=True, exist_ok=True)
    tex = np.zeros((N, N, 3), np.uint8)
    tex[:, :, 0] = np.round(out[0] * 255)
    tex[:, :, 1] = np.round(out[1] * 255)
    cv2.imwrite(str(OUT / "snow-detail.png"), tex[:, :, ::-1])
    lut = np.zeros((1, LUT_N, 3), np.uint8)
    lut[0, :, 0] = np.round(np.clip(luts[0], 0, 1) * 255)
    lut[0, :, 1] = np.round(np.clip(luts[1], 0, 1) * 255)
    cv2.imwrite(str(OUT / "snow-detail-lut.png"), lut[:, :, ::-1])
    doc = {
        "$comment": "Written by pipeline/island_abisko_snow.py; do not edit by hand.",
        "source": "Poly Haven snow_02 (Rob Tuytel), CC0, nor_gl 2k",
        "tile_m": 2.0,
        "n": N,
        "highpass_px": 10.0,
        "span": [round(spans[0], 5), round(spans[1], 5)],
        "decode": "slope = (LUT(blend) - 0.5) * 2 * span, x and y of the OpenGL normal over its z",
    }
    import json

    (ROOT / "site/src/islands/abisko/data/snow-detail.json").write_text(json.dumps(doc, indent=1) + "\n")
    print("wrote", OUT / "snow-detail.png", OUT / "snow-detail-lut.png", "and data/snow-detail.json")


if __name__ == "__main__":
    main()
