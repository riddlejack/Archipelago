"""Sand to sea island: the dune sand's exemplars, from Jack's own two dune frames (DSC_5107 and DSC_5106).

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_exemplar [--width 2048] [--height 512] [--res 0.005]
        [--out <dir>] [--debug <dir>]

What it makes: exemplar-sand.webp (lossless; 2048 x 1024, RGBA), two patches of real ground stacked (DSC_5107's
foreground on top, DSC_5106's on the ground beyond it below), each 10.24 x 2.56 m at 5 mm a texel, seen straight
down and not mirrored (columns run to the right of his lens, rows toward it); and exemplar-sand.json with the numbers
the material needs (sand.ts copies them into EXEMPLAR):

    R, G   the ripple relief's slope along columns and along rows, 0.5 + slope / (2 * slopeRange)
    B      the relief's height, 0.5 + metres / (2 * heightRange)
    A      the sand's own albedo with the shading taken out, its log: 0.5 + log / (2 * albedoRange)
    frames[i].downwind   the patch's downwind direction in (column, row)

How:
 1. The ground plane. The ripple spacing is measured in windows of DSC_5107 (a Fourier peak in each), and the plane's
    tilt is the one under which that spacing comes out the same everywhere on the ground (ripples on one back are one
    size). The room's hand-fitted plane (0.05, 0.93, -0.36) leaves the spacing changing threefold across the
    foreground; the fitted one (about 7 degrees, rising toward the far dunes) leaves 17 percent, the ripples' own
    wander. The fit puts his lens 4 to 5 m over the plane of the ground he photographed: he stood on a rise.
 2. True scale: the median spacing is set to 17 cm (DSC_5106's ripples measured 15 to 20 cm crest to crest).
 3. Rectified: the nearest rectangle of ground that fits in the rows used, sampled from the photograph in linear light
    (cubic). DSC_5106 was taken 0.13 s before DSC_5107 from the same place, turned -1.15 degrees and moved: it is
    sampled through that registration (REG_5106, fitted on the two skylines) on DSC_5107's plane, over the rows of
    DSC_5107 above its own patch, so the two patches are different ground.
 4. Shading out, relief in. Log luminance is split three ways: slow (over 0.5 m: the dune's form and the veil's haze,
    which the island's sun and spice draw instead), the ripple band (the light across the ripples, with their
    harmonics), and the rest. The minute's sun stood 25 degrees up on the ripples' upwind side, so the light across
    them is their slope along the wind (stoss faces lit, the short lee dark); integrating it along the wind gives their
    height (Fourier, with a Wiener floor: linear shape from shading). Which half of the ripples' axis is downwind is
    the record's (from 219.4 degrees) as his lens faced. The height is scaled to a ripple index of 15 (spacing over
    crest-to-trough height; the textbook 10 to 20).
 5. Albedo is what is left: the sand's speckle under 3 cm whole, and a third of what lies between that and the slow
    part (most of that is the photograph's own blown sand, streaks along the wind: air, not ground).
The patches need not tile: the material lays them by example (sand.ts, byExample: a triangle grid, a random patch,
place and small turn at each vertex, the variance kept across each blend; Heitz and Neyret 2018 without the
histogram lookup), with each vertex's reach kept inside its patch, and never mirrored.

Sources are read only; nothing of the originals is written anywhere but this derived sheet.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

from . import paths

OUT = paths.PIPELINE_DIR.parent / "site" / "public" / "_islands" / "sand-to-sea"
DAY = paths.DEFAULT_ARCHIVE / "By Location" / "2025 Abroad" / "Morocco" / "2025-04-03"
LAMBDA_M = 0.17       # the ripples' median spacing, metres (DSC_5106: 15 to 20 cm)
RIPPLE_INDEX = 15.0   # spacing over crest-to-trough height
SLOW_M = 0.5          # longer than this is the dune's form and the veil, not the sand's own
# The minute's record (the island's DUNES_UTC): the sun 24.9 degrees up at azimuth 261.6, the wind from 219.4. His
# lens faced about 56 degrees left of the sun (the island's dune vantage reads 46 from his frame's light, the room's
# relighting 66; the two agree on what is used here: which half of the ripples' axis is downwind).
SUN_AZ, WIND_TO, LENS_LEFT_OF_SUN = 261.6, 39.4, 56.0
# DSC_5106 into DSC_5107's pixels (fitted on the two frames' skylines to 0.8 px): turned -1.15 degrees about
# (2784, 1300), scaled 1.005, moved (-150, +49.6). The two were taken 0.13 s apart from one place.
REG_5106 = {"roll": -1.15, "about": [2784.0, 1300.0], "scale": 1.005, "shift": [-150.0, 49.6]}
FRAMES = [
    # file; focal length in full-size px (30 mm on a 23.5 mm-wide sensor, 5568 px); the rows of DSC_5107 whose ground
    # is used (the plane is fitted there); the frame sampled. DSC_5107's patch is the ground below the rows DSC_5106
    # shows; DSC_5106's is the ground beyond it, so the two patches are different ground.
    {"id": "5107", "file": "DSC_5107__A94EC861-2C11-4E08-B632-43659C62751C.jpg", "f": 7108.0, "rows": [0.846, 1.0], "via": None},
    {"id": "5106", "file": "DSC_5106__35F2C1B1-3A3F-402B-A2F7-D73F6B2485DE.jpg", "f": 7108.0, "rows": [0.6, 0.846], "via": REG_5106},
]


def srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def load(path):
    im = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0
    return srgb_to_linear(im)


def gauss(img, sigma):
    """Gaussian blur through the FFT (periodic edges; callers keep away from them)."""
    h, w = img.shape[:2]
    ky = np.fft.fftfreq(h)[:, None]
    kx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (kx * kx + ky * ky))
    if img.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(img) * g))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(img[..., c]) * g)) for c in range(img.shape[2])], -1)


# ---- 1. the ripples' wavevectors in the photograph, and the plane that makes them one size

def image_wavevectors(Y, rows, N=192, step=64):
    """(x, y, kx, ky, quality) in windows of the luminance, cycles per px, ky >= 0."""
    H, W = Y.shape
    win = np.outer(np.hanning(N), np.hanning(N))
    c = N // 2
    yy, xx = np.mgrid[-c:c, -c:c]
    r = np.hypot(xx, yy)
    out = []
    for y in range(int(rows[0] * H), H - N + 1, step):
        for x in range(0, W - N + 1, step):
            p = Y[y:y + N, x:x + N]
            if p.std() < 1e-3:
                continue
            p = (p - gauss(p, 12)) * win
            F = np.abs(np.fft.fftshift(np.fft.fft2(p))) ** 2
            F[(r < 2.5) | (r > 40)] = 0
            F[:c, :] = 0
            F[c, :c] = 0
            ky0, kx0 = np.unravel_index(np.argmax(F), F.shape)
            sl = F[ky0 - 2:ky0 + 3, kx0 - 2:kx0 + 3]
            if sl.shape != (5, 5) or sl.sum() <= 0:
                continue
            oy, ox = np.mgrid[-2:3, -2:3]
            ky = ky0 - c + (sl * oy).sum() / sl.sum()
            kx = kx0 - c + (sl * ox).sum() / sl.sum()
            out.append((x + N / 2, y + N / 2, kx / N, ky / N, sl.sum() / F.sum()))
    return np.array(out)


class Camera:
    def __init__(self, W, H, f, n):
        self.W, self.H, self.f = W, H, f
        self.cx, self.cy = W / 2, H / 2
        n = np.asarray(n, float)
        self.n = n / np.linalg.norm(n)
        e1 = np.array([1.0, 0, 0]) - self.n[0] * self.n
        self.e1 = e1 / np.linalg.norm(e1)
        e2 = np.cross(self.n, self.e1)
        self.e2 = e2 if e2[2] > 0 else -e2

    def ground(self, u, v):
        """Plane coordinates (a, b) of pixels, in units of the lens' height over the plane."""
        r = np.stack([(u - self.cx) / self.f, (self.cy - v) / self.f, np.ones_like(u)], -1)
        t = -1.0 / (r @ self.n)
        X = t[..., None] * r + self.n
        return np.stack([X @ self.e1, X @ self.e2], -1), t

    def pixel(self, a, b):
        X = -self.n + a[..., None] * self.e1 + b[..., None] * self.e2
        return self.cx + self.f * X[..., 0] / X[..., 2], self.cy - self.f * X[..., 1] / X[..., 2], X[..., 2]

    def ground_wavevectors(self, k):
        u, v = k[:, 0], k[:, 1]
        g0, t = self.ground(u, v)
        gx = self.ground(u + 1, v)[0] - g0
        gy = self.ground(u, v + 1)[0] - g0
        JT = np.transpose(np.stack([gx, gy], -1), (0, 2, 1))
        return np.linalg.solve(JT, k[:, 2:4, None])[..., 0], t


def normal_of(th, ph):
    return np.array([np.sin(ph), np.cos(th) * np.cos(ph), -np.sin(th) * np.cos(ph)])


def fit_plane(k, W, H, f):
    """The plane's tilt (toward the lens, th; sideways, ph) under which the ripples are one size and one way."""
    from scipy.optimize import minimize

    k = k[k[:, 4] > 0.55]

    def cost(p):
        cam = Camera(W, H, f, normal_of(*p))
        kg, t = cam.ground_wavevectors(k)
        if (t <= 0).any():
            return 1e3
        lk = np.log(np.hypot(kg[:, 0], kg[:, 1]))
        ang = 2 * np.arctan2(kg[:, 1], kg[:, 0])
        R = np.hypot(np.cos(ang).mean(), np.sin(ang).mean())
        return np.median(np.abs(lk - np.median(lk))) + 0.3 * (1 - R)

    best = min(((cost([th, ph]), th, ph) for th in np.radians(np.arange(-25, 70, 2.5)) for ph in np.radians(np.arange(-30, 31, 2.5))))
    r = minimize(cost, [best[1], best[2]], method="Nelder-Mead", options={"xatol": 1e-5, "fatol": 1e-6})
    n = normal_of(*r.x)
    cam = Camera(W, H, f, n)
    kg, _ = cam.ground_wavevectors(k)
    lam = 1 / np.hypot(kg[:, 0], kg[:, 1])
    ang = np.arctan2(kg[:, 1], kg[:, 0])
    # the mean axis (angles mod 180)
    axis = 0.5 * np.arctan2(np.sin(2 * ang).mean(), np.cos(2 * ang).mean())
    spread = (np.percentile(lam, 75) - np.percentile(lam, 25)) / np.median(lam)
    return cam, float(np.median(lam)), float(axis), float(spread), len(k)


# ---- 3. the patch, rectified at true scale

def to_source(via, x, y):
    """DSC_5107's pixels to the sampled frame's (the inverse of the registration; none for DSC_5107 itself)."""
    if via is None:
        return x, y
    th = np.radians(via["roll"])
    c, s = np.cos(th), np.sin(th)
    px, py = x - via["shift"][0] - via["about"][0], y - via["shift"][1] - via["about"][1]
    px, py = px / via["scale"], py / via["scale"]
    return c * px + s * py + via["about"][0], -s * px + c * py + via["about"][1]


def rectify(img, cam, metres_per_unit, wpx, hpx, res, rows, via=None):
    """The nearest rectangle of ground (wpx x hpx texels at `res` metres) inside the used rows, sampled straight down:
    columns run along the plane's a (to the right in the frame), rows along -b (row 0 the farthest), so the patch is
    the ground seen from above, not mirrored."""
    from scipy.ndimage import map_coordinates

    Hs, Ws = img.shape[:2]
    H, W = cam.H, cam.W  # DSC_5107's frame, where the plane and the rows are
    us, vs = np.meshgrid(np.linspace(0, W - 1, 200), np.linspace(rows[0] * H, rows[1] * H - 1, 80))
    g = cam.ground(us, vs)[0] * metres_per_unit
    PW, PH = wpx * res, hpx * res

    def inside(a0, b0):
        aa, bb = np.meshgrid(np.linspace(a0, a0 + PW, 17), np.linspace(b0, b0 + PH, 9))
        x, y, z = cam.pixel(aa / metres_per_unit, bb / metres_per_unit)
        xs, ys = to_source(via, x, y)
        return ((z > 0).all() and (x >= 2).all() and (x <= W - 3).all() and (y >= rows[0] * H + 2).all() and (y <= rows[1] * H - 3).all()
                and (xs >= 2).all() and (xs <= Ws - 3).all() and (ys >= 2).all() and (ys <= Hs - 3).all())

    best = None
    for b0 in np.linspace(g[..., 1].min(), g[..., 1].max() - PH, 80):
        for a0 in np.linspace(g[..., 0].min(), g[..., 0].max() - PW, 80):
            if inside(a0, b0):
                d = np.hypot(a0 + PW / 2, b0 + PH / 2)
                if best is None or d < best[0]:
                    best = (d, a0, b0)
        if best is not None:
            break  # the nearest band that holds one
    if best is None:
        raise SystemExit(f"no {PW:.2f} x {PH:.2f} m rectangle fits in the rows {rows}")
    _, a0, b0 = best
    aa, bb = np.meshgrid(a0 + (np.arange(wpx) + 0.5) * res, b0 + PH - (np.arange(hpx) + 0.5) * res)
    x, y, _ = cam.pixel(aa / metres_per_unit, bb / metres_per_unit)
    x, y = to_source(via, x, y)
    patch = np.stack([map_coordinates(img[..., ch], [y, x], order=3, mode="nearest") for ch in range(3)], -1)
    dx = np.hypot(np.gradient(x, axis=1), np.gradient(y, axis=1)) / res
    dy = np.hypot(np.gradient(x, axis=0), np.gradient(y, axis=0)) / res
    ppm = np.minimum(dx, dy)
    return np.clip(patch, 1e-4, None), {
        "a0": float(a0), "b0": float(b0), "pxPerMetreMin": float(ppm.min()), "pxPerMetreMedian": float(np.median(ppm)),
        "distanceM": float(np.hypot(np.hypot(a0 + PW / 2, b0 + PH / 2), metres_per_unit)),
    }


# ---- 4, 5. relief and albedo

def skew(x):
    x = x - x.mean()
    return float((x ** 3).mean() / (x.std() ** 3 + 1e-12))


def decompose(patch, res, axis):
    """Height, slopes and albedo of a patch whose ripples' wavevector lies at `axis` radians on the plane (from +a
    toward +b). Which way along that axis the wind blew is the record's (the half nearer the recorded wind as his
    lens faced); the sun of the minute stood on the ripples' upwind side, so the light across them is their slope
    along the wind: lit where the stoss rises downwind, dark on the short steep lee."""
    hpx, wpx = patch.shape[:2]
    Y = patch @ np.array([0.2126, 0.7152, 0.0722])
    L = np.log(Y)
    pad = 128
    big = np.pad(L, pad, mode="reflect")
    slow = gauss(big, SLOW_M / res / 2.5)[pad:-pad, pad:-pad]
    hp = np.pad(L - slow, pad, mode="reflect")
    ky = np.fft.fftfreq(hp.shape[0], d=res)[:, None]  # cycles per metre along rows
    kx = np.fft.fftfreq(hp.shape[1], d=res)[None, :]
    kr = np.maximum(np.hypot(kx, ky), 1e-6)
    w = np.array([np.cos(axis), -np.sin(axis)])  # the wavevector in (column, row): rows run along -b
    rel = np.radians(WIND_TO - (SUN_AZ - LENS_LEFT_OF_SUN))  # the recorded wind's way, clockwise from the lens' axis
    if w @ np.array([np.sin(rel), -np.cos(rel)]) < 0:
        w = -w  # w is downwind now
    kw = kx * w[0] + ky * w[1]
    k0 = 1.0 / LAMBDA_M
    # the ripple band: a third of the ripples' frequency to three times it, wavevectors near the ripples' own
    # (wide enough to hold the profile's harmonics, so the lee's sharp dark line goes into the relief and not into
    # the albedo; soft-edged so it does not ring)
    lk = np.log(kr / k0)
    band = (1 / (1 + np.exp(-(lk - np.log(0.35)) / 0.18))) * (1 / (1 + np.exp((lk - np.log(5.0)) / 0.25))) * (np.abs(kw) / kr) ** 2
    F = np.fft.fft2(hp)
    S = np.real(np.fft.ifft2(F * band))
    # height: S integrated along the wavevector, with a Wiener floor at a tenth of the ripples' frequency
    eps = 0.1 * k0
    integ = (-1j * 2 * np.pi * kw) / ((2 * np.pi * kw) ** 2 + (2 * np.pi * eps) ** 2)
    h = np.real(np.fft.ifft2(np.fft.fft2(S) * integ))
    crop = (slice(pad, pad + hpx), slice(pad, pad + wpx))
    S, h, rest = S[crop], h[crop], (hp - np.real(np.fft.ifft2(F * band)))[crop]
    down, flipped = w, False
    su_d = np.gradient(h, res, axis=1) * down[0] + np.gradient(h, res, axis=0) * down[1]
    lo, hi = np.percentile(h, [2, 98])
    h = h * (LAMBDA_M / RIPPLE_INDEX) / (hi - lo)
    h -= h.mean()
    # the albedo: the sand's speckle (under 3 cm) whole, and a third of what lies between that and the slow part.
    # Most of that middle is the photograph's own blown sand (streaks along the wind, saltation curtains): air, not
    # ground, and the island draws its own, moving.
    rest = rest - rest.mean()
    medium = gauss(np.pad(rest, 32, mode="reflect"), 0.03 / res / 2.5)[32:-32, 32:-32]
    alb = (rest - medium) + 0.33 * medium
    return {
        "h": h, "su": np.gradient(h, res, axis=1), "sv": np.gradient(h, res, axis=0), "alb": alb,
        "S": S, "down": down, "flipped": bool(flipped), "skewS": skew(S), "skewH": skew(h), "skewSlopeDown": skew(su_d),
    }


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--width", type=int, default=2048)
    ap.add_argument("--height", type=int, default=512)
    ap.add_argument("--res", type=float, default=0.005, help="metres a texel")
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--debug", type=Path, default=None)
    a = ap.parse_args(argv)
    sheets, info = [], []
    base = load(DAY / FRAMES[0]["file"])
    H, W = base.shape[:2]
    Yb = base @ np.array([0.2126, 0.7152, 0.0722])
    for fr in FRAMES:
        img = base if fr["via"] is None else load(DAY / fr["file"])
        k = image_wavevectors(Yb, fr["rows"])
        k = k[k[:, 1] <= fr["rows"][1] * H]
        cam, lam_units, axis, spread, used = fit_plane(k, W, H, fr["f"])
        mpu = LAMBDA_M / lam_units
        patch, where = rectify(img, cam, mpu, a.width, a.height, a.res, fr["rows"], fr["via"])
        d = decompose(patch, a.res, axis)
        sheets.append(d)
        info.append({
            "frame": fr["id"], "file": fr["file"], "rowsOf5107": fr["rows"], "registration": fr["via"], "windows": used,
            "planeNormalCamera": [round(x, 4) for x in cam.n.tolist()],
            "lensOverPlaneM": round(mpu, 2), "spacingSpreadIQR": round(spread, 3),
            "rippleAxisOnPlaneDeg": round(float(np.degrees(axis)), 1),
            "downwind": [round(float(x), 4) for x in d["down"]], "heightFlipped": d["flipped"],
            "skew": {"shading": round(d["skewS"], 3), "height": round(d["skewH"], 3), "slopeDownwind": round(d["skewSlopeDown"], 3)},
            **{kk: round(v, 3) for kk, v in where.items()},
        })
        print(f"{fr['id']}: plane {np.round(cam.n, 3).tolist()}, lens {mpu:.2f} m over it, spacing spread {spread:.2f}, "
              f"patch {a.width * a.res:.2f} x {a.height * a.res:.2f} m at {where['distanceM']:.1f} m ({where['pxPerMetreMin']:.0f} to {where['pxPerMetreMedian']:.0f} px/m), "
              f"downwind {np.round(d['down'], 3).tolist()}, skew S {d['skewS']:.2f} h {d['skewH']:.2f} slope {d['skewSlopeDown']:.2f}")
        if a.debug:
            a.debug.mkdir(parents=True, exist_ok=True)
            show = lambda x, s: Image.fromarray((np.clip(0.5 + x / s, 0, 1) * 255).astype(np.uint8))
            Image.fromarray((np.clip(patch ** (1 / 2.2), 0, 1) * 255).astype(np.uint8)).save(a.debug / f"{fr['id']}-patch.jpg", quality=92)
            show(d["h"], 2 * np.abs(d["h"]).max()).save(a.debug / f"{fr['id']}-height.jpg", quality=92)
            show(d["alb"], 0.4).save(a.debug / f"{fr['id']}-albedo.jpg", quality=92)
            show(d["S"], 0.6).save(a.debug / f"{fr['id']}-shading.jpg", quality=92)

    # one encoding for both patches
    slope_range = float(max(np.percentile(np.abs(np.concatenate([d["su"].ravel(), d["sv"].ravel()])), 99.9) for d in sheets))
    height_range = float(max(np.abs(d["h"]).max() for d in sheets))
    albedo_range = float(max(np.percentile(np.abs(d["alb"]), 99.9) for d in sheets))
    enc = lambda x, r: np.clip(0.5 + x / (2 * r), 0, 1)
    tiles = [np.stack([enc(d["su"], slope_range), enc(d["sv"], slope_range), enc(d["h"], height_range), enc(d["alb"], albedo_range)], -1) for d in sheets]
    rgba = np.concatenate(tiles, axis=0)  # stacked: patch i is rows i * height .. (i + 1) * height
    a.out.mkdir(parents=True, exist_ok=True)
    # WebP, lossless and exact (the alpha is data and the colour under it must not be touched): 3.4 MB where the PNG
    # is 5.3
    Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), "RGBA").save(a.out / "exemplar-sand.webp", lossless=True, exact=True, quality=100, method=6)
    meta = {
        "what": "Dune sand exemplars from Jack's DSC_5107 (top) and DSC_5106 (bottom), stacked: R, G slope along columns and rows; B height; A albedo (log); each patch's downwind direction in (column, row) is frames[i].downwind",
        "method": "plane fitted so the ripple spacing is uniform; rectified at true scale; shading split from albedo; height by linear shape from shading along the wind; see pipeline/island_sand_to_sea_exemplar.py",
        "patches": len(tiles), "width": a.width, "height": a.height, "metresPerTexel": a.res, "patchMetres": [round(a.width * a.res, 4), round(a.height * a.res, 4)],
        "rippleSpacingM": LAMBDA_M, "rippleIndex": RIPPLE_INDEX,
        "slopeRange": round(slope_range, 4), "heightRange": round(height_range, 5), "albedoRange": round(albedo_range, 4),
        "albedoStd": [round(float(d["alb"].std()), 4) for d in sheets],
        "frames": info,
        "note": "alpha is data: decode without premultiplying",
    }
    (a.out / "exemplar-sand.json").write_text(json.dumps(meta, indent=1) + "\n", encoding="utf-8")
    print(f"exemplar-sand.webp: {rgba.shape[1]} x {rgba.shape[0]}, slope range {slope_range:.3f}, height range {height_range * 1000:.1f} mm, albedo range {albedo_range:.3f}")


if __name__ == "__main__":
    main()
