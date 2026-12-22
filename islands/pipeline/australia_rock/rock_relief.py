"""The stacks' close relief: one scanned height map, as a greyscale tile the rock's material reads triplanar.

Source: Poly Haven, "Coral Fort Wall 01" (Dimitrios Savva, photography; Rico Cilliers, processing), CC0 1.0: a
photogrammetric scan of 1.36 x 1.36 m of porous coral limestone, pitted and honeycombed (its displacement map only;
its colour, stones set in plaster, is not used). Written to site/public/_islands/australia/stacks/relief.webp
(1024 px, lossless greyscale): the height, levelled (its lowest frequencies divided out so a tile has no slope or
bulge), stretched to the full 0..255, tileable as the scan is.

    pipeline/.venv/bin/python pipeline/australia_rock/rock_relief.py
"""
import hashlib
import io
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'site/public/_islands/australia/stacks/relief.webp'
URL = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/coral_fort_wall_01/coral_fort_wall_01_disp_2k.jpg'
N = 1024


def main() -> None:
    raw = urllib.request.urlopen(URL, timeout=60).read()
    print('fetched', URL, len(raw), 'bytes, sha256', hashlib.sha256(raw).hexdigest())
    img = Image.open(io.BytesIO(raw)).convert('F')
    img = img.resize((N, N), Image.LANCZOS)
    h = np.asarray(img, dtype=np.float64)
    # level it: the tile's own broad slope and bulges (over a quarter of the tile) out, wrapped so it stays tileable
    f = np.fft.fftfreq(N)
    r2 = f[:, None] ** 2 + f[None, :] ** 2
    sigma = N / 12  # px: a Gaussian blur, wrapped (the FFT is periodic, as the tile is)
    low = np.real(np.fft.ifft2(np.fft.fft2(h) * np.exp(-2 * (np.pi * sigma) ** 2 * r2)))
    h = h - low
    lo, hi = np.percentile(h, [0.2, 99.8])
    h = np.clip((h - lo) / (hi - lo), 0, 1)
    print('mean', round(float(h.mean()), 4), 'sd', round(float(h.std()), 4))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((h * 255 + 0.5).astype(np.uint8), 'L').save(OUT, 'WEBP', lossless=True, quality=100, method=6)
    print('wrote', OUT.relative_to(ROOT), OUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    sys.exit(main())
