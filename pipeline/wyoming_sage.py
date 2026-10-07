"""The sage flat under the Wyoming room (site/src/pages/photography/wyoming/_sage.ts): the plates the page's ground is
made of, cut from Jack's own photographs of the flat, so the ground's material is the place itself and not a drawing.

A CLI: `pipeline/.venv/bin/python pipeline/wyoming_sage.py [--out DIR]`. Needs NumPy, Pillow and OpenCV. Reads no
record and touches no content file (no pipeline lock). Writes, under site/public/photos/_lab/wyoming/ (served at
/photos/_lab/wyoming/, not in git, like every photograph; run this again on a fresh checkout):

- sage.webp   4096 x 1860. The brush, two bands of the flat at one scale: the lower half of DSC_8462 (the hillside of
              big sagebrush above the riders, 9 August) and the foot of DSC_8317 (the flat under the lone tree, the
              same afternoon). Each band is flat-fielded (the frame's own light and vignette divided out, so one part of
              the band is as bright as any other and a patch taken from anywhere sits beside a patch from anywhere
              else) and scaled so a bush is about 150 texels across. Alpha: the brush's height as the page reads it,
              a clump map (where the foliage stands, softened, so a bush thins from its edge and goes as a whole) mixed
              with the leaves' own light (so its tips go last).
- earth.webp  920 x 752. The bare ground between: the middle of the trail through the brush in DSC_8047 (his
              export), flat-fielded and lifted toward a pale dry earth, with its mirror. Alpha: the grit's height.

Sources, the camera's own rendering where Jack has no edit (DSC_8317 and DSC_8462: the camera's JPEG from the NEF,
unedited): these are material for the ground, not photographs shown as his.
"""

import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
HOME = Path.home()
EXPORTS = HOME / 'Pictures/Lightroom Exports/wyoming'
LR = HOME / 'Pictures/Lightroom Library.lrlibrary/<lightroom-library-id>/originals/2025'
OUT = ROOT / 'site/public/photos/_lab/wyoming'
CACHE = ROOT / 'pipeline/terrain_cache/wyoming-sage'


def camera_jpeg(nef: Path) -> np.ndarray:
    """The camera's own full-size JPEG inside a NEF (exiftool -JpgFromRaw), cached."""
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / (nef.stem + '_camera.jpg')
    if not out.exists():
        data = subprocess.run(['exiftool', '-b', '-JpgFromRaw', str(nef)], check=True, capture_output=True).stdout
        out.write_bytes(data)
    return read(out)


def read(p: Path) -> np.ndarray:
    im = cv2.imread(str(p), cv2.IMREAD_COLOR)
    if im is None:
        raise SystemExit(f'wyoming_sage: cannot read {p}')
    return im.astype(np.float32) / 255.0


def lin(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def enc(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def flat_field(im: np.ndarray, sigma: float, target: float | None = None) -> np.ndarray:
    """Divide out the light at scales above sigma (in linear light), keeping the colour; return sRGB."""
    L = lin(im)
    Y = L @ np.array([0.0722, 0.7152, 0.2126], np.float32)  # BGR
    big = cv2.GaussianBlur(Y, (0, 0), sigma) + 1e-4
    t = float(np.median(Y)) if target is None else target
    return enc(L * (t / big)[..., None]).astype(np.float32)


def band(im: np.ndarray, y0: int, y1: int, scale: float, x0: int = 0, x1: int | None = None) -> np.ndarray:
    crop = im[y0:y1, x0:x1]
    return cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)


def height_map(im: np.ndarray, clump_sigma: float) -> np.ndarray:
    """The brush's height from its look: sagebrush foliage is the light, cool, silvery part of the plate; the gaps
    between bushes are the shadow and the warm dry grass. Clumps (a soft map of where foliage stands) carry most
    of it, the leaves' own light the rest."""
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)
    Lc, a, b = lab[..., 0] / 100.0, lab[..., 1], lab[..., 2]
    local = cv2.GaussianBlur(Lc, (0, 0), 30)
    bright = np.clip((Lc - local) * 5 + 0.5, 0, 1)
    # silvery green-grey (sage) against the warm straw and the dark gaps
    cool = np.clip(1.0 - (b - 4.0) / 18.0, 0, 1) * np.clip((Lc - 0.28) / 0.25, 0, 1)
    fol = 0.55 * cool + 0.45 * bright
    clump = cv2.GaussianBlur(fol, (0, 0), clump_sigma)
    clump = (clump - clump.min()) / (np.ptp(clump) + 1e-6)
    # equalise, so a share of the ground is a share of the plate
    flat = clump.ravel()
    order = np.argsort(flat)
    eq = np.empty_like(flat)
    eq[order] = np.linspace(0, 1, flat.size)
    clump = eq.reshape(clump.shape)
    fine = cv2.GaussianBlur(fol, (0, 0), 1.5)
    return np.clip(0.6 * clump + 0.4 * fine, 0, 1)


def fit(im: np.ndarray, w: int, h: int) -> np.ndarray:
    """Crop the band's centre to w x h (it must be at least that large)."""
    H, W = im.shape[:2]
    if W < w or H < h:
        raise SystemExit(f'wyoming_sage: band {W}x{H} smaller than {w}x{h}')
    x = (W - w) // 2
    y = (H - h) // 2
    return im[y:y + h, x:x + w]


def save(rgb: np.ndarray, alpha: np.ndarray, path: Path, quality: int) -> None:
    from PIL import Image
    rgba = np.dstack([rgb[..., ::-1], alpha])
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(path, 'WEBP', quality=quality, alpha_quality=90, method=6)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=str(OUT))
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    # ---- the brush
    d8462 = camera_jpeg(LR / '2025-08-09/DSC_8462.NEF')
    d8317 = camera_jpeg(LR / '2025-08-09/DSC_8317.NEF')
    # DSC_8462: the hillside's lower half, nearly one distance from the camera; a bush about 200 px across at 5568
    a = band(flat_field(d8462, 180), 2150, 3712, 0.74)
    # DSC_8317: the flat's foot under the treeline, at its own scale (a bush about the same size there)
    b = band(flat_field(d8317, 180), 2950, 3712, 1.0)
    A = fit(a, 4096, 1100)
    B = fit(b, 4096, 760)
    # the two bands to one tone: the same median light and colour
    def match(src, ref):
        s_m, s_s = src.reshape(-1, 3).mean(0), src.reshape(-1, 3).std(0)
        r_m, r_s = ref.reshape(-1, 3).mean(0), ref.reshape(-1, 3).std(0)
        return np.clip((src - s_m) / (s_s + 1e-6) * (0.6 * r_s + 0.4 * s_s) + r_m, 0, 1)
    B = match(B, A)
    sage = np.vstack([A, B])
    hA = height_map(A, 14)
    hB = height_map(B, 12)
    sage_h = np.vstack([hA, hB])
    save(sage, sage_h, out / 'sage.webp', 74)

    # ---- the earth: the bare middle of the trail between the sagebrush in DSC_8047 (the path the family stood on,
    # 8 August), where nothing grows, at full resolution; with its mirror beside it (soil has no handedness)
    d8047 = read(EXPORTS / 'DSC_8047.jpg')
    T = flat_field(d8047, 120)[2960:3712, 860:1320]
    E = np.hstack([T, T[:, ::-1]])
    lab = cv2.cvtColor(E, cv2.COLOR_BGR2LAB)
    L = lab[..., 0]
    lab[..., 0] = np.clip(80 + (L - L.mean()) * 0.85, 0, 100)
    lab[..., 1] = lab[..., 1] * 0.75 + 2.0 * 0.25
    lab[..., 2] = lab[..., 2] * 0.75 + 11 * 0.25
    earth = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
    eh = height_map(E, 4)
    save(earth, eh * 0.6, out / 'earth.webp', 80)

    meta = {
        'sage': {'w': 4096, 'h': 1860, 'rects': [[0, 0, 4096, 1100], [0, 1100, 4096, 1860]], 'from': ['DSC_8462 (camera JPEG)', 'DSC_8317 (camera JPEG)']},
        'earth': {'w': 920, 'h': 752, 'rects': [[0, 0, 460, 752], [460, 0, 920, 752]], 'from': ['DSC_8047']},
    }
    (out / 'sage.json').write_text(json.dumps(meta, indent=1))
    for f in ('sage.webp', 'earth.webp'):
        print(f, (out / f).stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
