"""Rock detail tiles for the islands' shared rock module (site/src/islands/rock-detail.ts; night of November 6-7,
2026, E13: "some level of randomness generated or some like dynamic texture that could apply to the side of the
mountain so that the rock everywhere was more intricate instead of just smooth").

Each tile is made from a photographed set already on disk (site/public/_islands/_textures/<set>/nor.webp, Poly Haven,
CC0 1.0, authors in _textures/manifest.json): no download. The set's normal map (OpenGL, green up) is turned into the
height's slopes, the height itself is recovered from them (Frankot and Chellappa's least-squares integration, exact
for a tile because the FFT wraps as the tile does), its lowest frequencies are taken out (a tile has no tilt or bulge
of its own), and a cavity term is the height against its own blur. Packed in one RGBA tile, 1024 px, lossless WebP:

    R, G   the height's slope along u and v (texture axes, v up as the GL normal has it): 0.5 + slope / (2 K)
    B      the height, 0..1 (levelled; its 0.2 and 99.8 percentiles stretched to the ends)
    A      cavity: 0.5 + (height - its blur over a sixteenth of the tile) / (2 C), clipped (dark is a hollow)

with K and C in <name>.json beside it, and the RMS slope as packed, so the shader can set a strength against it.

    pipeline/.venv/bin/python pipeline/rock_detail_tile.py            # every set below
    pipeline/.venv/bin/python pipeline/rock_detail_tile.py marble_cliff_03
    PUBLIC=<main checkout>/site/public pipeline/.venv/bin/python pipeline/rock_detail_tile.py   # from a worktree
"""
import hashlib
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
# (the islands' data is untracked: from a worktree, point PUBLIC at the main checkout's site/public)
PUBLIC = Path(os.environ.get('PUBLIC', ROOT / 'site/public'))
SRC = PUBLIC / '_islands/_textures'
OUT = PUBLIC / '_islands/_rock'
N = 1024
SETS = ['marble_cliff_03', 'cliff_side', 'worn_rock_natural_01']


def wrapped_blur(a: np.ndarray, sigma_px: float) -> np.ndarray:
    n0, n1 = a.shape
    f0, f1 = np.fft.fftfreq(n0), np.fft.fftfreq(n1)
    r2 = f0[:, None] ** 2 + f1[None, :] ** 2
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * sigma_px) ** 2 * r2)))


def bake(name: str, src_root: Path = SRC, out_root: Path = OUT) -> dict:
    src = src_root / name / 'nor.webp'
    raw = src.read_bytes()
    img = Image.open(src).convert('RGB')
    if img.size != (N, N):
        img = img.resize((N, N), Image.LANCZOS)
    n = np.asarray(img, dtype=np.float64) / 255.0 * 2 - 1
    nz = np.clip(n[..., 2], 0.2, 1.0)
    # the slopes in texture axes (u right, v up: the GL normal's own frame); image rows run down, so d/drow = -d/dv
    su = -n[..., 0] / nz
    sv = -n[..., 1] / nz
    # Frankot-Chellappa on the wrapped grid: h = F^-1[(-i wx Gx - i wy Gy) / (wx^2 + wy^2)], gradients per pixel
    gx = su                     # dh/dcol
    gy = -sv                    # dh/drow
    wy = 2 * np.pi * np.fft.fftfreq(N)[:, None]
    wx = 2 * np.pi * np.fft.fftfreq(N)[None, :]
    d = wx ** 2 + wy ** 2
    d[0, 0] = 1
    H = (-1j * wx * np.fft.fft2(gx) - 1j * wy * np.fft.fft2(gy)) / d
    H[0, 0] = 0
    h = np.real(np.fft.ifft2(H))  # in pixels of height per pixel of run, i.e. the tile's own units x N
    # level: nothing broader than a quarter of the tile
    h = h - wrapped_blur(h, N / 12)
    # the slopes again from the levelled height (central differences, wrapped), so R, G and B agree
    du = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    dv = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    rms = float(np.sqrt(np.mean(du ** 2 + dv ** 2)))
    K = float(np.percentile(np.abs(np.concatenate([du.ravel(), dv.ravel()])), 99.7))
    lo, hi = np.percentile(h, [0.2, 99.8])
    hn = np.clip((h - lo) / (hi - lo), 0, 1)
    # metres of height per metre of tile, for a tile 1 m across (scales with the size it is laid at)
    height_per_tile = float((hi - lo) / N)
    cav = h - wrapped_blur(h, N / 16)
    C = float(np.percentile(np.abs(cav), 99.5))
    rgba = np.stack([
        np.clip(0.5 + du / (2 * K), 0, 1),
        np.clip(0.5 + dv / (2 * K), 0, 1),
        hn,
        np.clip(0.5 + cav / (2 * C), 0, 1),
    ], -1)
    out_root.mkdir(parents=True, exist_ok=True)
    out = out_root / f'{name}.webp'
    # (rows written top first; the site's loader flips them, so v runs up as the slopes were written)
    Image.fromarray(np.round(rgba * 255).astype(np.uint8), 'RGBA').save(out, lossless=True, quality=100, method=6, exact=True)
    meta = {
        '$comment': 'Written by pipeline/rock_detail_tile.py; do not edit by hand.',
        'file': out.name, 'size': N, 'set': name,
        'source': f'_textures/{name}/nor.webp', 'sourceSha256': hashlib.sha256(raw).hexdigest(),
        'licence': 'CC0 1.0 (Poly Haven; authors in _textures/manifest.json)',
        'channels': 'R,G slope along u, v (v up) = 0.5 + s / (2 K); B height 0..1; A cavity = 0.5 + c / (2 C)',
        'K': round(K, 5), 'C': round(C / max(hi - lo, 1e-9), 5), 'rmsSlope': round(rms, 4),
        'heightPerTile': round(height_per_tile, 5),
        'clipShare': round(float(np.mean((np.abs(du) > K) | (np.abs(dv) > K))), 5),
    }
    (out_root / f'{name}.json').write_text(json.dumps(meta, indent=1) + '\n')
    print(name, out, f'{out.stat().st_size / 1e6:.2f} MB', 'K', meta['K'], 'rms', meta['rmsSlope'], 'height/tile', meta['heightPerTile'])
    return meta


def main() -> None:
    names = sys.argv[1:] or SETS
    for name in names:
        bake(name)


if __name__ == '__main__':
    main()
