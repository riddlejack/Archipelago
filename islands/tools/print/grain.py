"""The print's grain and the page's paper: seamless tiles that make the main site read as printed sheets, not fills
(whimsy, November 7, 2026; the riso texture of his shot 02).

  ink    laid over the print's blue (the footer, the band): fine specks where the paper's tooth took no ink or a
         fleck of ink landed (no mottle: on a small tile it repeats as a grid of soft spots). Each pixel is white or
         black with a small alpha, so one tile lightens and darkens whatever colour is under it.
  paper  laid under the main site's light ground: the paper's tooth and a few fibres, far fainter (a few percent of
         the ramp's own warm grey), with no cloud (a blot repeats as a pattern on a small tile), so the white reads as
         a sheet and nothing reads as a pattern.

Blurs wrap around the edges, so a tile repeats with no seam. Drawn at 2 device px a CSS px (shown at 160 CSS px).

  pipeline/.venv/bin/python tools/print/grain.py ink site/public/print/grain.png
  pipeline/.venv/bin/python tools/print/grain.py paper site/public/print/paper.png
  pipeline/.venv/bin/python tools/print/grain.py paper-faint site/public/print/paper-faint.png   (?paper=faint)
"""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

N = 320


def ink():
    fine = gaussian_filter(np.random.default_rng(12).standard_normal((N, N)), 0.7, mode='wrap')
    fine /= fine.std()
    # specks only: a mottle on a 160 px tile repeats as a grid of soft spots (seen at 1x, November 7)
    v = np.where(fine > 2.6, 0.16, 0.0) - np.where(fine < -2.7, 0.10, 0.0) + np.where(fine > 2.0, 0.04, 0.0)
    rgba = np.zeros((N, N, 4), np.uint8)
    rgba[v > 0, :3] = 255
    rgba[..., 3] = (np.round(np.clip(np.abs(v) * 255, 0, 255) / 3) * 3).astype(np.uint8)
    return rgba


def paper(k=3.0):
    # the ground's ramp leans warm (tokens.css: OKLCH h 66); the tooth is the ramp's --g11 at a few percent
    fine = gaussian_filter(np.random.default_rng(13).standard_normal((N, N)), 0.6, mode='wrap')
    fine /= fine.std()
    fibre = gaussian_filter(np.random.default_rng(14).standard_normal((N, N)), (0.6, 3.0), mode='wrap')
    fibre /= fibre.std()
    # no cloud: at a 160 px tile any blot repeats as a pattern; only the tooth and a few fibres
    a = np.where(fine > 2.2, 0.05, 0.0) + np.where(fine > 3.0, 0.04, 0.0)
    a += np.where(fibre > 2.6, 0.03, 0.0)
    a *= k  # 3: seen on a 1x screen (the proxy walk, November 7: at 1 it varied the white by 0.4 of 255 levels)
    rgba = np.zeros((N, N, 4), np.uint8)
    rgba[..., :3] = (0x6b, 0x65, 0x60)
    rgba[..., 3] = (np.round(np.clip(a * 255, 0, 255) / 2) * 2).astype(np.uint8)
    return rgba


mode, out = sys.argv[1], sys.argv[2]
Image.fromarray({'ink': ink, 'paper': paper, 'paper-faint': lambda: paper(1.0)}[mode](), 'RGBA').save(out, optimize=True)
print(out)
