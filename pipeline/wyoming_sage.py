"""The sage flat under the Wyoming room (site/src/pages/photography/wyoming/_sage.ts): the plates the page's ground is
made of, cut from Jack's own photographs of the flat, so the ground's material is the place itself and not a drawing.

A CLI: `pipeline/.venv/bin/python pipeline/wyoming_sage.py [--out DIR]`. Needs NumPy, Pillow and OpenCV. Reads no
record and touches no content file (no pipeline lock). Writes, under site/public/photos/_lab/wyoming/ (served at
/photos/_lab/wyoming/, not in git, like every photograph; run this again on a fresh checkout):

- flat.webp   5568 x 912. The flat: DSC_8317 (the flat under the lone tree, 9 August) from just under the treeline
              to the foot of the frame, its light evened across. A view in its own perspective: the page lays it
              under the horizon as it is. Alpha: the brush's height as the page reads it (a clump map, so a bush
              goes as a whole, mixed with the leaves' own light, so its tips go last).
- brush.webp  1200 x 3600. The brush under the ride's rows: the sagebrush standing on bare ground either side of
              the path in DSC_8047, quilted (Efros and Freeman) into one sharp plate with no repeat inside it. Alpha:
              the brush's height.
- earth.webp  920 x 752. The bare ground between: the middle of the trail through the brush in DSC_8047 (his
              export), flat-fielded and lifted toward a pale dry earth, with its mirror. Alpha: the grit's height.

Sources, the camera's own rendering where Jack has no edit (DSC_8317: the camera's JPEG from the NEF, unedited): these are material for the ground, not photographs shown as his.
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


def mincut(d: np.ndarray) -> np.ndarray:
    """The cheapest path down an overlap's error (rows x columns): per row, the column where the new patch begins."""
    R, C = d.shape
    E = d.copy()
    B = np.zeros((R, C), int)
    for r in range(1, R):
        for c in range(C):
            lo, hi = max(0, c - 1), min(C, c + 2)
            k = lo + int(np.argmin(E[r - 1, lo:hi]))
            E[r, c] += E[r - 1, k]
            B[r, c] = k
    path = np.zeros(R, int)
    path[-1] = int(np.argmin(E[-1]))
    for r in range(R - 1, 0, -1):
        path[r - 1] = B[r, path[r]]
    return path


def quilt(srcs: list, out_w: int, out_h: int, P: int = 200, O: int = 40, cands: int = 360, tol: float = 0.12, seed: int = 7) -> np.ndarray:
    """Image quilting (Efros and Freeman, 2001): patches of the sources laid in rows, each chosen among the ones that
    match its neighbours in the overlap, joined along the cheapest path through the overlap (cut, not blended: a
    one-pixel feather only). The material keeps the photographs' own sharpness; nothing is averaged. Matching on the
    colour channels; any further channels (the brush's height) travel with the patch."""
    rng = np.random.default_rng(seed)
    step = P - O
    nx = int(np.ceil((out_w - O) / step))
    ny = int(np.ceil((out_h - O) / step))
    ch = srcs[0].shape[2]
    out = np.zeros((ny * step + O, nx * step + O, ch), np.float32)
    pool = []
    for s in srcs:
        H, W = s.shape[:2]
        for _ in range(cands * 3 // len(srcs)):
            y = int(rng.integers(0, H - P))
            x = int(rng.integers(0, W - P))
            pool.append(s[y:y + P, x:x + P])
    pool = np.stack(pool)
    for j in range(ny):
        for i in range(nx):
            y, x = j * step, i * step
            if i == 0 and j == 0:
                out[y:y + P, x:x + P] = pool[int(rng.integers(len(pool)))]
                continue
            idx = rng.choice(len(pool), cands, replace=False)
            C = pool[idx]
            e = np.zeros(cands, np.float32)
            if i > 0:
                e += ((C[:, :, :O, :3] - out[y:y + P, x:x + O, :3]) ** 2).sum((1, 2, 3))
            if j > 0:
                e += ((C[:, :O, :, :3] - out[y:y + O, x:x + P, :3]) ** 2).sum((1, 2, 3))
            ok = np.where(e <= e.min() * (1 + tol))[0]
            p = C[int(rng.choice(ok))].copy()
            mask = np.ones((P, P), np.float32)
            if i > 0:
                cut = mincut(((p[:, :O, :3] - out[y:y + P, x:x + O, :3]) ** 2).sum(2))
                for r in range(P):
                    mask[r, :cut[r]] = 0
            if j > 0:
                cut = mincut(((p[:O, :, :3] - out[y:y + O, x:x + P, :3]) ** 2).sum(2).T)
                for c in range(P):
                    mask[:cut[c], c] = 0
            m = cv2.GaussianBlur(mask, (0, 0), 0.7)[..., None]
            out[y:y + P, x:x + P] = out[y:y + P, x:x + P] * (1 - m) + p * m
    return out[:out_h, :out_w]


def fit(im: np.ndarray, w: int, h: int) -> np.ndarray:
    """Crop the band's centre to w x h (it must be at least that large)."""
    H, W = im.shape[:2]
    if W < w or H < h:
        raise SystemExit(f'wyoming_sage: band {W}x{H} smaller than {w}x{h}')
    x = (W - w) // 2
    y = (H - h) // 2
    return im[y:y + h, x:x + w]


def save(rgb: np.ndarray, alpha: np.ndarray, path: Path, quality: int, alpha_q: int = 90) -> None:
    from PIL import Image
    rgba = np.dstack([rgb[..., ::-1], alpha])
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(path, 'WEBP', quality=quality, alpha_quality=alpha_q, method=6)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=str(OUT))
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    # ---- the flat: DSC_8317's sagebrush flat itself, from just under the treeline (the lone tree's trunk left out)
    # to the frame's foot, at full resolution: a view across the flat from the saddle, already in its own perspective,
    # laid under the page's horizon as it is. Its light is evened across (the frame's vignette and the cloud's
    # patches), never down (the air in the distance is the photograph's own).
    d8317 = camera_jpeg(LR / '2025-08-09/DSC_8317.NEF')
    F = d8317[2800:3712].copy()
    Lf = lin(F)
    Y = Lf @ np.array([0.0722, 0.7152, 0.2126], np.float32)
    rowm = Y.mean(1, keepdims=True)
    big = cv2.GaussianBlur(Y, (0, 0), 260) + 1e-4
    rowbig = cv2.GaussianBlur(Y, (0, 0), 260).mean(1, keepdims=True)
    F = enc(Lf * (rowbig / big)[..., None]).astype(np.float32)
    fh = height_map(F, 10)
    save(F, fh, out / 'flat.webp', 72, alpha_q=60)

    # ---- the brush under the rows: the sagebrush standing on bare ground either side of the path in DSC_8047 (his
    # export, 8 August: the family on the path through the sage), quilted into one plate at 0.45 of the photograph
    # (a bush about 300 plate px across: shown at one plate px per device px on his 2x screen, so a bush is about 150
    # CSS px, the brush at a few feet), sharp, with no repeat inside it. The family stands in the middle of the frame:
    # only its two sides are used. Alpha: the brush's height (the page leans the tops in the wind, never the ground).
    d8047 = read(EXPORTS / 'DSC_8047.jpg')
    kq = 0.45
    sides = []
    for x0, x1 in ((0, 1700), (3470, 5568)):
        part = d8047[2400:3712, x0:x1]
        part = cv2.resize(part, None, fx=kq, fy=kq, interpolation=cv2.INTER_AREA)
        sides.append(np.dstack([part, height_map(part, 6)]))
    Q = quilt(sides, 1200, 3600)
    save(Q[..., :3], Q[..., 3], out / 'brush.webp', 74, alpha_q=50)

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
        'brush': {'w': 1200, 'h': 3600, 'px_per_css': 2, 'from': 'DSC_8047, both sides of the path, quilted'},
        'flat': {'w': int(F.shape[1]), 'h': int(F.shape[0]), 'from': 'DSC_8317 (camera JPEG), rows 2800 to 3712'},
        'earth': {'w': 920, 'h': 752, 'rects': [[0, 0, 460, 752], [460, 0, 920, 752]], 'from': ['DSC_8047']},
    }
    (out / 'sage.json').write_text(json.dumps(meta, indent=1))
    for f in ('brush.webp', 'flat.webp', 'earth.webp'):
        print(f, (out / f).stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
