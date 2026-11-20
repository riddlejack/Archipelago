"""Sand to sea island (the cape, layout cb): the karst look behind `?karst=1`, its three tiles made from Jack's own phone
footage of Cap de Formentor (April 6, 2025; lane docs/photography-run/islands/mallorca-ground-2026-11-19/, KARST.md).

    pipeline/.venv/bin/python -I pipeline/island_sand_to_sea_karst.py --scratch <dir> [--out <dir>] [--previews <dir>]

His files are private (they show his face) and are read by exact path from ~/Downloads, never listed; the frames are
decoded into --scratch and nothing of them is kept but the packed tiles. No pixel leaves this Mac.

Where each tile comes from (frame regions are x0, y0, x1, y1 in the clip's 2160 x 3840 portrait frame):
  - the pavement: IMG_1651 t0.00 (17:41, 4K HLG, the camera ~1.4 m over bare pitted limestone, ~0.5 mm a pixel),
    x 205-1955, y 1640-3390 (no foot, shoe or shadow in it): the karren's relief (pits, rims, runnels, the joints with
    their gravel) and the weathered skin's tone (the sun divided out);
  - the cliff face: IMG_1664 t0.00 (19:10, 2x lens, the sheer north face 30 to 60 m off, ~9 mm a pixel),
    x 200-1400, y 1400-2600: the face's tone (joints, scallops, the rust-salmon scar of a rock fall) and its relief;
    the shrubs on it are masked by colour and filled from the rock round them;
  - the lichen: IMG_1662 t0.00 (19:10, the brink above the goats' ledge, in diffuse light), the two crusted blocks at
    x 1120-2120, y 1940-2640 and x 260-920, y 2700-3000 (his trousers and shoe lie at x < 1000, y > 3050: kept out):
    the orange sheets' shapes (classified as REFERENCE-B.md does: hue 24-50 degrees, saturation over 0.56) and the
    grey-black crust, laid as patches of the blocks themselves over a tile.

How the relief is got (KARST.md says how far to trust it): two-view depth from the clip's moving camera was tried
(IMG_1651 t0 against t0.10, plane plus parallax: 1.6 to 4.4 px of parallax, a map too noisy to use, R^2 0.04 against
the shading), so the relief is from the shading: the log luminance under the 17:41 sun, integrated once (dark is low,
at every scale from 8 px to a third of the crop: pits and joints in shade, rims and ridges lit), with the finest
scales from linear shape-from-shading along the sun's tilt in the frame (-90 degrees: from the top of the frame).

The tone is the albedo: the frame's luminance divided by the shading the recovered relief takes under that sun
(Lambert, the sun's visibility marched over the height toward it, a sky term from the cavity), so no shadow of his
evening is baked into a tile the island's own sun lights.

Every tile is made to repeat: along each axis the crop's last 22% is laid over its first, the cut between them an
irregular line through the rock (a noise field thresholded, with a 10 px soft edge), so no straight seam and no
ghosted band show (a 2 x 2 repeat of each tile was looked at for seams).

Writes (into site/public/_islands/sand-to-sea/ unless --out), each the size and layout of the tile it replaces under
the switch, so the GPU holds no more than today:
  karst-detail.webp + .json  replaces _rock/marble_cliff_03 (rock-detail.ts's layout: R,G the height's slope along u
                             and v (v up) = 0.5 + s / (2 K); B the height 0..1; A cavity = 0.5 + c / (2 C)); the
                             pavement's relief
  karst-stone.webp           replaces stone.webp (R,G the cliff's normal x, y with y down the rows; B,A the worn
                             rock's): R,G the face's, B,A the pavement's
  karst-tone.webp            replaces stone-tone.webp: R the face's tone with its occlusion folded in, G the pavement's
                             skin tone (128 = x1), B the lichen and crust (128 none; above, the orange sheets' depth
                             from edge to core; below, the grey-black crust), A the pavement's occlusion (its mean held
                             at stone-tone's 0.9632, so every reader of A is unchanged)
  karst.json                 sources, regions, the method's figures
"""
import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'site/public/_islands/sand-to-sea'
DL = Path.home() / 'Downloads'
N = 1024
TONE_SPREAD = 0.13       # the skin's tone spread (stone-tone's 0.11; his crust speckle is a little stronger)
FACE_SPREAD = 0.14
WORN_AO_MEAN = 0.9632    # stone-tone.webp's A mean (rock.ts STONE.wornAo, scree.ts, cut-faces.ts read A against it)
SUN_TILT_1651 = -90.0    # degrees in the frame (x right, y down): the 17:41 sun from the top of the pavement frame
SUN_ELEV_1651 = 25.0
SUN_LOW_ELEV = 12.0      # the island's sun at 19:10 (REFERENCE-B: 12 degrees up at 269 degrees)
SHADE_IN_A = 0.0         # (round four: 0, from 0.35, as round one) the low sun's shade in the detail's A: with the
                         # warm low sun it drew fibres near at hand (KARST.md, Round four)
# (round four) his pavement laid so his sun in the tile stands where the island's sun stands over the ground: the
# island's sun at the site's hour (CAPE_UTC 17:09) at bearing 269 (REFERENCE-B), the cape's world -z at bearing 315
# (cb/heights.json up_bearing_deg). The tiles are read top-down with u along +x and v along +z (v up the decoded
# image, textures.ts flips it), so the sun's way in the image (x right, y down) is (sin a, cos a), a = 269 - 315: tilt
# 136 degrees, his frame turned 134 degrees counter-clockwise (his sun came from the frame's top, tilt -90)
ISLAND_SUN_BEARING = 269.0
CAPE_UP_BEARING = 315.0
PAVE_TURN_DEG = 134.0    # cv2.getRotationMatrix2D's angle (counter-clockwise as shown) taking tilt -90 to tilt 136
PAVE_SUN_TILT = 136.0    # his sun's tilt in the turned crop
SUN_SHARE_MAX = 6.0      # karst-detail B = his sun's share of the light / SUN_SHARE_MAX (linear, so a mip keeps its mean 1; p99 5.5)
LICHEN_ENLARGE = 1.7     # the block tops' mosaic laid larger than life, so its sheets come to his brink's 10 to 30 cm
SUN_OVER_SKY = 3.0       # the low sun's light on a face square to it against the open sky's on level ground (clear air, 25 deg)

M2020_709 = np.array([[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]])
LUMA = np.array([0.2126, 0.7152, 0.0722])


# ---- decoding his HLG clips

def frame(scratch: Path, clip: str, t: float) -> np.ndarray:
    """One frame as the HLG signal R'G'B' in 0..1 (BT.2020, full range), decoded once into scratch."""
    p = scratch / f'{clip}_t{t:g}.png'
    if not p.exists():
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:g}', '-i', str(DL / f'{clip}.mov'), '-frames:v', '1', '-vf',
                        'scale=in_color_matrix=bt2020:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,format=rgb48le',
                        str(p)], check=True)
    return cv2.imread(str(p), cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float64) / 65535


def hlg_inverse(e: np.ndarray) -> np.ndarray:
    a, b, c = 0.17883277, 0.28466892, 0.55991073
    return np.where(e <= 0.5, e * e / 3, (np.exp((e - c) / a) + b) / 12)


def scene_linear(e: np.ndarray) -> np.ndarray:
    """Scene light, BT.709 primaries (HLG's inverse OETF, then the primaries): what the shading maths divides."""
    return np.clip(hlg_inverse(e) @ M2020_709.T, 0, None)


def compat_srgb(e: np.ndarray) -> np.ndarray:
    """REFERENCE-B.md's rendering for reading colour: the HLG signal on a BT.2020 gamma-2.4 display, in sRGB."""
    lin = np.clip((np.clip(e, 0, 1) ** 2.4) @ M2020_709.T, 0, 1)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)


# ---- tiles

def blur(a: np.ndarray, s: float) -> np.ndarray:
    return cv2.GaussianBlur(a.astype(np.float32), (0, 0), s).astype(np.float64)


def wrapped_blur(a: np.ndarray, sigma: float) -> np.ndarray:
    f0, f1 = np.fft.fftfreq(a.shape[0]), np.fft.fftfreq(a.shape[1])
    r2 = f0[:, None] ** 2 + f1[None, :] ** 2
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * sigma) ** 2 * r2)))


def make_tile(a: np.ndarray, seed: int, ov: float = 0.22) -> np.ndarray:
    """A square crop made to repeat: it is cut to n - o pixels and the o pixels past each far edge are laid back over
    the near edge (Efros and Freeman's overlap, with a ragged cut): across the overlap a noise field, thresholded with a
    10 px soft edge, says which copy shows, so the join wanders through the rock instead of running straight. At the
    near edge the tile is the far copy (so it meets the far edge), by the overlap's end its own."""
    n = a.shape[0]
    o = int(n * ov)
    t = n - o
    rng = np.random.default_rng(seed)
    out = a
    for axis in (1, 0):
        L = out.shape[axis]
        head = np.take(out, np.arange(o), axis=axis)               # crop 0 .. o-1: the tile's own start
        tail = np.take(out, np.arange(L - o, L), axis=axis)        # crop T .. L-1: what follows the tile's far edge
        rest = np.take(out, np.arange(o, L - o), axis=axis)
        shape = list(head.shape[:2])
        u = (np.arange(o) + 0.5) / o
        u = u[None, :] if axis == 1 else u[:, None]
        noise = blur(rng.standard_normal(shape), o / 6)
        noise = noise / (noise.std() + 1e-9) * 0.16
        w = np.clip((u + noise - 0.5) * o / 10 + 0.5, 0, 1)
        w = np.minimum(np.maximum(w, np.clip((u - 0.9) * 10, 0, 1)), np.clip(u * 10, 0, 1))
        if head.ndim == 3:
            w = w[..., None]
        out = np.concatenate([tail * (1 - w) + head * w, rest], axis=axis)
    return out


def resize(a: np.ndarray, n: int) -> np.ndarray:
    """A repeating tile resampled to n x n, wrapped so its edges still meet."""
    h = a.shape[0]
    pad = h // 8
    big = np.pad(a, [(pad, pad), (pad, pad)] + ([(0, 0)] if a.ndim == 3 else []), mode='wrap')
    s = n / h
    out = cv2.resize(big.astype(np.float32), (round(big.shape[1] * s), round(big.shape[0] * s)), interpolation=cv2.INTER_AREA)
    p = round(pad * s)
    return out[p:p + n, p:p + n].astype(np.float64)


def relief(logl: np.ndarray, tilt_deg: float | None, sfs: float = 0.3, level: float = 3.0) -> np.ndarray:
    """Height from a repeating log-luminance tile: integrated once (dark is low) from 8 px to a `level`th of the tile,
    plus, with a sun tilt, linear shape-from-shading along it at the finest scales. In pixels of height (arbitrary)."""
    n = logl.shape[0]
    F = np.fft.fft2(logl - logl.mean())
    wy = 2 * np.pi * np.fft.fftfreq(n)[:, None]
    wx = 2 * np.pi * np.fft.fftfreq(n)[None, :]
    r = np.hypot(wx, wy)
    r[0, 0] = 1
    H = F * (2 * np.pi / 8) / np.maximum(r, 2 * np.pi / 500) * np.exp(-(r / (2 * np.pi / 5)) ** 2 / 2)
    if tilt_deg is not None and sfs > 0:
        d = np.array([np.cos(np.radians(tilt_deg)), np.sin(np.radians(tilt_deg))])
        c = wx * d[0] + wy * d[1]
        w1 = (c / r) ** 2 / ((c / r) ** 2 + 0.12)
        # (lit where the ground faces the sun: there the height falls toward it, grad h . d < 0)
        Hs = np.where(np.abs(c) > 1e-6, -F / (1j * np.where(np.abs(c) > 1e-6, c, 1)), 0)
        band = (r > 2 * np.pi / 60) & (r < 2 * np.pi / 20)
        k = np.sqrt((np.abs(Hs * w1) ** 2)[band].sum() / max((np.abs(H) ** 2)[band].sum(), 1e-12))
        H = H + w1 * Hs * (1 - np.exp(-(r / (2 * np.pi / 40)) ** 2 / 2)) * sfs / k
    H *= r > 2 * np.pi / (n / level)
    H[0, 0] = 0
    return np.real(np.fft.ifft2(H))


def slopes(h: np.ndarray):
    """Wrapped central differences: d/dcol, d/drow."""
    return (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2


def set_rms(h: np.ndarray, rms: float) -> np.ndarray:
    gx, gy = slopes(h)
    return h * rms / np.sqrt(np.mean(gx ** 2 + gy ** 2))


def sun_visibility(h: np.ndarray, tilt_deg: float, elev_deg: float, steps: int = 90) -> np.ndarray:
    """1 where the sun reaches the height (wrapped), 0 in a cast shadow, softened over 2 degrees."""
    d = np.array([np.cos(np.radians(tilt_deg)), np.sin(np.radians(tilt_deg))])
    tan_e = np.tan(np.radians(elev_deg))
    worst = np.full(h.shape, -1e9)
    for s in range(1, steps + 1):
        sh = cv2.warpAffine(h.astype(np.float32), np.float32([[1, 0, -d[0] * s], [0, 1, -d[1] * s]]), (h.shape[1], h.shape[0]),
                            flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
        worst = np.maximum(worst, (sh - h) / s)
    return np.clip((tan_e - worst) / (np.tan(np.radians(elev_deg + 2)) - tan_e) + 0.5, 0, 1)


def shading(h: np.ndarray, tilt_deg: float, elev_deg: float) -> tuple[np.ndarray, np.ndarray]:
    gx, gy = slopes(h)
    n = np.stack([-gx, -gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    e, t = np.radians(elev_deg), np.radians(tilt_deg)
    l = np.array([np.cos(t) * np.cos(e), np.sin(t) * np.cos(e), np.sin(e)])
    ndl = np.clip(n @ l, 0, None) * sun_visibility(h, tilt_deg, elev_deg)
    cav = h - wrapped_blur(h, h.shape[0] / 24)
    sky = np.clip(0.5 + cav / (4 * cav.std()), 0.15, 1) * (0.5 + 0.5 * n[..., 2])
    return ndl, sky


def albedo_from(lum: np.ndarray, ndl: np.ndarray, sky: np.ndarray, sun_over_sky: float):
    """rho = lum / (sun ndl + sky), the sun's share fixed (a fit of it against the frame is reported, not used: the
    recovered relief's slopes are too uncertain for the fit to carry it), normalised to its median."""
    A = np.stack([ndl.ravel(), sky.ravel()], 1)
    (a, b), *_ = np.linalg.lstsq(A, lum.ravel(), rcond=None)
    s = sun_over_sky * ndl + sky
    rho = lum / np.maximum(s, 0.08 * s.mean())
    # (what of the shading the division leaves, the part of log rho that still follows log s, is taken out)
    ls, lr = np.log(np.maximum(s, 0.08 * s.mean())), np.log(np.maximum(rho, 1e-6))
    beta = float(np.cov(ls.ravel(), lr.ravel())[0, 1] / np.var(ls))
    rho = rho / np.exp(beta * (ls - ls.mean()))
    return np.clip(rho / np.median(rho), 0.25, 2.5), float(a / max(b, 1e-9)), beta


def tone_about(rel: np.ndarray, spread: float) -> np.ndarray:
    r = np.log(rel)
    r = (r - r.mean()) / r.std() * spread
    return np.clip(0.5 * np.exp(r), 0, 1)


def inpaint(img: np.ndarray, hole: np.ndarray) -> np.ndarray:
    """Fill a mask from the rock round it (OpenCV's Telea, on 16-bit copies of each channel)."""
    m = (cv2.dilate(hole.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0).astype(np.uint8)
    chans = img if img.ndim == 3 else img[..., None]
    out = []
    for c in range(chans.shape[2]):
        ch = chans[..., c]
        lo, hi = ch.min(), ch.max()
        u = ((ch - lo) / max(hi - lo, 1e-9) * 65535).astype(np.uint16)
        f = cv2.inpaint((u >> 8).astype(np.uint8), m, 12, cv2.INPAINT_TELEA).astype(np.float64) / 255
        out.append(np.where(m > 0, f * (hi - lo) + lo, ch))
    o = np.stack(out, -1)
    return o if img.ndim == 3 else o[..., 0]


def hsv(srgb: np.ndarray):
    h = cv2.cvtColor(srgb.astype(np.float32), cv2.COLOR_RGB2HSV)
    return h[..., 0], h[..., 1], h[..., 2]


# ---- the three sources

def turned(e: np.ndarray, deg: float) -> np.ndarray:
    """The square crop turned about its centre (counter-clockwise as shown), cut to the largest square inside it."""
    n = e.shape[0]
    M = cv2.getRotationMatrix2D(((n - 1) / 2, (n - 1) / 2), deg, 1)
    r = cv2.warpAffine(e.astype(np.float32), M, (n, n), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).astype(np.float64)
    m = int(n / (abs(np.cos(np.radians(deg))) + abs(np.sin(np.radians(deg))))) - 4
    o = (n - m) // 2
    return r[o:o + m, o:o + m]


def pavement(scratch: Path, prev: Path | None):
    e = frame(scratch, 'IMG_1651', 0)[1640:3390, 205:1955]
    # (round four) turned so his sun lies where the island's does over the ground (PAVE_TURN_DEG)
    e = turned(e, PAVE_TURN_DEG)
    lum = scene_linear(e) @ LUMA
    lum = make_tile(lum, 11)
    logl = np.log(np.maximum(lum, np.percentile(lum, 1)))
    h = relief(logl, PAVE_SUN_TILT, sfs=0.3)
    # the karren's slopes are steep: RMS slope 0.9 at the pavement's own scale (the rims knife-edged, the cups'
    # walls at 40 to 60 degrees); the sun's tests run on that height
    h = set_rms(h, 0.9)
    ndl, sky = shading(h, PAVE_SUN_TILT, SUN_ELEV_1651)
    rho, fitted, beta = albedo_from(lum, ndl, sky, SUN_OVER_SKY)
    if prev:
        save_preview(prev / 'pavement.jpg', [compat_srgb(make_tile(e, 11)), grey(logl), grey(h), grey(np.log(rho)), grey(ndl * 0.8 + sky * 0.2)])
    return h, rho, lum, {'sunOverSkyUsed': SUN_OVER_SKY, 'sunOverSkyFitted': round(fitted, 3), 'shadingLeftBeta': round(beta, 3),
                         'turnDeg': PAVE_TURN_DEG, 'sunTiltInTile': PAVE_SUN_TILT, 'cropPx': int(e.shape[0])}


def face(scratch: Path, prev: Path | None):
    e = frame(scratch, 'IMG_1664', 0)[1400:2600, 200:1400]
    srgb = compat_srgb(e)
    hu, sa, va = hsv(srgb)
    plant = (hu > 55) & (hu < 170) & (sa > 0.18)
    plant = cv2.morphologyEx(plant.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    lum = scene_linear(e) @ LUMA
    lum = inpaint(lum, plant)
    srgb = inpaint(srgb, plant)
    lum, srgb = make_tile(lum, 23), make_tile(srgb, 23)
    logl = np.log(np.maximum(lum, np.percentile(lum, 1)))
    # (the face is lit nearly square by the 19:10 sun, so its luminance is mostly its own: the joints and the
    # scallops' shade are dark, and the relief is from the dark-is-low integration alone)
    h = set_rms(relief(logl, None, level=2.5), 0.85)
    rel = lum / wrapped_blur(lum, lum.shape[0] / 6)
    if prev:
        save_preview(prev / 'face.jpg', [srgb, grey(np.log(rel)), grey(h)])
    return h, rel, srgb, {'plantShare': round(float(plant.mean()), 4)}


def lichen(scratch: Path, prev: Path | None, n: int, seed: int = 5):
    """Round two: his block tops as they are, a mosaic of pale stone and grey to near-black crust with the orange lichen
    in it, cut from IMG_1662's pixels in large patches (8 to 14 cm across the tile's 1.2 m) so that the rosettes keep
    their lobes and their places among the crust. B: under 0.5 the stone's value against its pale skin (0.5 clean,
    0 near-black crust); over 0.5 the lichen: its cores from 0.775 (lemon at the edge, deeper inward) and, round them,
    a field that joins neighbouring rosettes (his pixels blurred over ~2.5 cm), which the island lets in where the
    lichen is heavy so that they merge into sheets."""
    e = frame(scratch, 'IMG_1662', 0)
    srgb = compat_srgb(e)
    # the two block tops (his trousers and shoe lie at x < 1000, y > 3050: kept out; the grass blades over the blocks
    # are masked and no patch takes them)
    regions = [(1240, 1800, 2140, 2720), (1400, 2760, 1940, 3050)]
    fields, oks, ors = [], [], []
    for (x0, y0, x1, y1) in regions:
        s = srgb[y0:y1, x0:x1]
        hu, sa, va = hsv(s)
        orange = (hu >= 22) & (hu <= 56) & (sa > 0.5) & (va > 0.35)
        orange = cv2.morphologyEx(orange.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
        # (specks under ~5 mm across left out: closed, each would grow into a round dot)
        nl, lab, st, _ = cv2.connectedComponentsWithStats(orange.astype(np.uint8), 8)
        orange = np.isin(lab, np.flatnonzero(st[:, cv2.CC_STAT_AREA] >= 160)) & orange
        leaf = ((hu > 58) & (hu < 180) & (sa > 0.15)) | ((sa < 0.25) & (va > 0.8) & (hu > 50) & (hu < 160))
        leaf = cv2.dilate(leaf.astype(np.uint8), np.ones((21, 21), np.uint8)) > 0
        lum = blur(s @ LUMA, 1.5)
        stone = ~orange & ~leaf
        pale = np.percentile(lum[stone], 92)
        crust_b = 0.5 * np.clip(lum / pale, 0, 1)
        dist = cv2.distanceTransform(orange.astype(np.uint8), cv2.DIST_L2, 5)
        core = np.where(orange, 0.55 + 0.45 * np.clip(dist / 18, 0, 1), 0)
        # (the join: his rosettes closed over the gaps between them (a 4 cm closing), and a falloff out from that
        # outline over ~6 mm, so a sheet grown from them keeps their lobed edge, not a blurred round one)
        closed = cv2.morphologyEx(orange.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (101, 101))) > 0
        out_d = cv2.distanceTransform((~closed).astype(np.uint8), cv2.DIST_L2, 5)
        # (inside the closed outline, higher the nearer a rosette: a lower threshold grows the sheet out from them)
        d_or = cv2.distanceTransform((~orange).astype(np.uint8), cv2.DIST_L2, 5)
        join = np.where(closed, 0.5 - 0.3 * np.clip(d_or / 60, 0, 1), 0.2 * np.clip(1 - out_d / 14, 0, 1))
        lf = np.maximum(core, join)
        fields.append(np.where(lf > 0.04, 0.5 + 0.5 * lf, crust_b))
        oks.append(~leaf & (va > 0.08))
        ors.append(orange)
    rng = np.random.default_rng(seed)
    # (laid at LICHEN_ENLARGE times his block's own size: this block's rosettes are 3 to 8 cm and closed into sheets of
    # 5 to 15; his brink's (REFERENCE-B, 1663) are sheets of 10 to 30 cm. The frame is ~0.4 mm a pixel at the block)
    scale = 0.4 / 1.2 * n / 1024 * LICHEN_ENLARGE
    out = np.full((n, n), 0.5)
    yy0, xx0 = np.mgrid[0:n, 0:n]
    covered = np.zeros((n, n), bool)
    placed = tries = 0
    # (patches until the tile is covered: later ones over earlier, as stones lie on stones)
    while (covered.mean() < 0.995 or placed < 120) and tries < 40000:
        tries += 1
        k = int(rng.integers(len(fields)))
        f, ok, orr = fields[k], oks[k], ors[k]
        R = int(rng.integers(200, 340))
        if f.shape[0] <= 2 * R or f.shape[1] <= 2 * R:
            R = min(f.shape) // 2 - 2
        cy, cx = rng.integers(R, f.shape[0] - R + 1), rng.integers(R, f.shape[1] - R + 1)
        win, okw = f[cy - R:cy + R, cx - R:cx + R], ok[cy - R:cy + R, cx - R:cx + R]
        if okw.mean() < 0.8:
            continue
        # (the lichen-rich windows more often: his brink's tops are heavier with it than this one block)
        if orr[cy - R:cy + R, cx - R:cx + R].mean() < 0.08 and rng.random() < 0.85:
            continue
        ang = rng.uniform(0, 360)
        Mr = cv2.getRotationMatrix2D((R, R), ang, scale)
        size = int(2 * R * scale) | 1
        Mr[:, 2] += size / 2 - R
        pw = cv2.warpAffine(win.astype(np.float32), Mr, (size, size), flags=cv2.INTER_AREA, borderValue=0.5)
        okp = cv2.warpAffine(okw.astype(np.float32), Mr, (size, size), flags=cv2.INTER_AREA)
        # a ragged edge: the disc's falloff broken by a noise, so the patches meet along crooked lines
        yy, xx = np.mgrid[0:size, 0:size] - size / 2
        rough = blur(rng.standard_normal((size, size)), size / 10)
        rough /= rough.std() + 1e-9
        wmask = np.clip((size / 2 * (0.82 + 0.12 * rough) - np.hypot(xx, yy)) / 4, 0, 1) * (okp > 0.6)
        oy, ox = rng.integers(n), rng.integers(n)
        sub = np.ix_((np.arange(size) + oy) % n, (np.arange(size) + ox) % n)
        out[sub] = out[sub] * (1 - wmask) + pw * wmask
        covered[sub] |= wmask > 0.5
        placed += 1
    if prev:
        save_preview(prev / 'lichen.jpg', [srgb[1800:2720, 1240:2140], grey(out)])
    return out, {'patches': placed, 'method': 'round two: large patches of his block tops (mosaic)',
                 'orangeCoreShare': round(float((out > 0.775).mean()), 4), 'joinShare': round(float((out > 0.52).mean()), 4),
                 'crustShare': round(float((out < 0.35).mean()), 4), 'darkCrustShare': round(float((out < 0.2).mean()), 4)}


# ---- previews (scratch only)

def grey(a: np.ndarray) -> np.ndarray:
    lo, hi = np.percentile(a, [1, 99])
    return np.repeat(np.clip((a - lo) / (hi - lo + 1e-12), 0, 1)[..., None], 3, 2)


def save_preview(p: Path, ims: list) -> None:
    ims = [cv2.resize(i.astype(np.float32), (600, 600), interpolation=cv2.INTER_AREA) for i in ims]
    a = np.concatenate(ims, 1)
    cv2.imwrite(str(p), (np.clip(a, 0, 1) * 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 88])


def pack_detail(h: np.ndarray, out: Path, share: np.ndarray) -> dict:
    """rock-detail.ts's layout (pipeline/rock_detail_tile.py): slopes along u and v (v up), height, cavity."""
    h = h - wrapped_blur(h, N / 12)
    du = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    dv = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    rms = float(np.sqrt(np.mean(du ** 2 + dv ** 2)))
    K = float(np.percentile(np.abs(np.concatenate([du.ravel(), dv.ravel()])), 99.7))
    lo, hi = np.percentile(h, [0.2, 99.8])
    cav = h - wrapped_blur(h, N / 16)
    C = float(np.percentile(np.abs(cav), 99.5))
    # (round two) the island's low sun (12 degrees up at 19:10) in the pits: the tile is laid at random turns
    # (rock-detail.ts's hexagons), so no one sun direction holds for it; what holds at every turn is how much of the
    # sun's round, at that height, a place is shaded from: the cups' floors and the joints' sides most, the rims never.
    # At the relief the island lays it with (an RMS slope of 0.7 at its finest size, KARST_DETAIL), sixteen azimuths.
    hr = h * (0.7 / rms)
    shade = np.mean([1 - sun_visibility(hr, az, SUN_LOW_ELEV, steps=48) for az in np.arange(0, 360, 22.5)], 0)
    a_ch = np.clip(0.5 + cav / (2 * C) - SHADE_IN_A * (shade - shade.mean()), 0, 1)  # (about its mean: the tile's own tone kept)
    # (round four) B: his sun's share of the pavement's light as shot (SUN_SHARE_MAX = 1), which rock-detail.ts never
    # reads (it reads R, G and A); the cape reads it unturned at the skin's place under ?kshare=1 (cape-ground.ts KARST_SHARE, a lab
    # switch: KARST.md, Round four)
    rgba = np.stack([0.5 + du / (2 * K), 0.5 + dv / (2 * K), share / SUN_SHARE_MAX, a_ch], -1)
    clip = float(np.mean(np.abs(np.concatenate([du.ravel(), dv.ravel()])) > K))
    to8(rgba).save(out / 'karst-detail.webp', lossless=True, quality=100, method=6, exact=True)
    meta = {
        '$comment': 'Written by pipeline/island_sand_to_sea_karst.py; do not edit by hand. Same layout as _rock/*.json (rock-detail.ts).',
        'file': 'karst-detail.webp', 'size': N, 'set': 'karst-1651',
        'source': "Jack's IMG_1651 t0.00, x 205-1955, y 1640-3390 (relief from shading)",
        'channels': f'R,G slope along u, v (v up) = 0.5 + s / (2 K); B his sun\'s share of the light as shot / {SUN_SHARE_MAX} (mean 1; laid unturned, his sun at bearing {ISLAND_SUN_BEARING:g}); A cavity = 0.5 + c / (2 C) - {SHADE_IN_A} x the share of a {SUN_LOW_ELEV} degree sun\'s round shaded',
        'lowSunShadeMean': round(float(shade.mean()), 4), 'lowSunShadeP90': round(float(np.percentile(shade, 90)), 4),
        'K': round(K, 4), 'C': round(C, 5), 'rmsSlope': round(rms, 4), 'heightPerTile': round(float((hi - lo) / N), 5), 'clipShare': round(clip, 5),
    }
    (out / 'karst-detail.json').write_text(json.dumps(meta, indent=1) + '\n')
    return meta


def normal_xy(h: np.ndarray, rms: float):
    """A tangent normal from a height, as stone.webp packs one: x along the columns, y down the rows."""
    gx, gy = slopes(h)
    k = rms / np.sqrt(np.mean(gx ** 2 + gy ** 2))
    gx, gy = gx * k, gy * k
    n = np.stack([-gx, -gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5


def to8(a: np.ndarray) -> Image.Image:
    return Image.fromarray((np.clip(np.nan_to_num(a, nan=0.5), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--scratch', type=Path, required=True)
    ap.add_argument('--out', type=Path, default=OUT)
    ap.add_argument('--previews', type=Path, default=None)
    a = ap.parse_args()
    a.scratch.mkdir(parents=True, exist_ok=True)
    a.out.mkdir(parents=True, exist_ok=True)
    if a.previews:
        a.previews.mkdir(parents=True, exist_ok=True)

    ph, prho, plum, pfacts = pavement(a.scratch, a.previews)
    fh, frel, fsrgb, ffacts = face(a.scratch, a.previews)
    lf, lfacts = lichen(a.scratch, a.previews, N)

    ph, prho, plum = resize(ph, N) * (N / ph.shape[0]), resize(prho, N), resize(plum, N)
    fh, frel = resize(fh, N) * (N / fh.shape[0]), resize(frel, N)

    # (round four) his sun's share: the pavement's light as shot over the skin tone the tile carries (G, 128 = x1), so
    # the tone times the share is his frame; its mean held at 1
    skin_tone = tone_about(prho, TONE_SPREAD)
    share = (plum / plum.mean()) / np.maximum(2 * skin_tone, 0.05)
    share = share / share.mean()
    pfacts['sunShare'] = {'p1': round(float(np.percentile(share, 1)), 3), 'p50': round(float(np.median(share)), 3),
                          'p99': round(float(np.percentile(share, 99)), 3), 'clippedShare': round(float(np.mean(share > SUN_SHARE_MAX)), 5)}
    detail = pack_detail(ph, a.out, share)
    # the worn rock's normal (the pavement) at the RMS slope stone.webp's worn set had (0.208): the readers' strengths
    # were set against it; the cliff's (the face) at the cliff set's 0.85
    wx, wy = normal_xy(ph, 0.208 * 1.6)
    cx, cy = normal_xy(fh, 0.8515)
    to8(np.stack([cx, cy, wx, wy], -1)).save(a.out / 'karst-stone.webp', lossless=True, quality=100, method=6, exact=True)

    # occlusion of the pavement from its cavity, its mean held at stone-tone's A (0.9632)
    cav = ph - wrapped_blur(ph, N / 24)
    ao = np.clip(1 + cav / (3 * cav.std()) * 0.25, 0.4, 1)
    ao = np.clip(ao * WORN_AO_MEAN / ao.mean(), 0, 1)
    # the face's occlusion folded into its tone (B now carries the lichen)
    fcav = fh - wrapped_blur(fh, N / 24)
    fao = np.clip(1 + fcav / (3 * fcav.std()) * 0.3, 0.45, 1)
    face_tone = tone_about(frel * fao, FACE_SPREAD)
    to8(np.stack([face_tone, skin_tone, lf, ao], -1)).save(a.out / 'karst-tone.webp', lossless=True, quality=100, method=6, exact=True)

    facts = {
        '$comment': 'Written by pipeline/island_sand_to_sea_karst.py; do not edit by hand.',
        'size': N,
        'karst-detail.webp': detail,
        'karst-stone.webp': 'R,G the cliff face normal x, y (y down the rows; IMG_1664 t0); B,A the pavement normal (IMG_1651 t0)',
        'karst-tone.webp': 'R face tone x occlusion (128 = x1); G pavement skin tone; B lichen (above 128: orange sheet depth, edge to core) and crust (below 128); A pavement occlusion (mean 0.9632)',
        'pavement': pfacts, 'face': ffacts, 'lichen': lfacts,
        'sun1651': {'tiltInFrameDeg': SUN_TILT_1651, 'elevationDeg': SUN_ELEV_1651, 'tiltInTileDeg': PAVE_SUN_TILT, 'turnDeg': PAVE_TURN_DEG,
                    'islandSunBearing': ISLAND_SUN_BEARING, 'capeUpBearing': CAPE_UP_BEARING},
    }
    (a.out / 'karst.json').write_text(json.dumps(facts, indent=1) + '\n')
    print(json.dumps(facts, indent=1))
    print({f: (a.out / f).stat().st_size for f in ('karst-detail.webp', 'karst-stone.webp', 'karst-tone.webp')})


if __name__ == '__main__':
    main()
