"""The footer's print: one of Jack's photographs drawn as a pen-and-ink engraving in two colours (whimsy, November 7, 2026).

His night handoff (docs/ideation/2026-11-06-night-handoff.verbatim.md, shot 02) pointed at a footer printed in one blue
ink on cream, with an engraved desert and a lone rider across its foot: "this is so cool". This is that idea made from
his own record: the strokes are placed by the photograph itself, so the drawing is the picture he took, not a stock
illustration.

What it makes: an image whose white is the page's paper and whose transparent parts let the footer's ink (the CSS colour
under it) show through, at 2 device pixels a CSS pixel. The ink is the band's colour; the paper is drawn on top of it.
So the sky is left as ink, the sea is ink with a few paper ripples, and the land is paper hatched with ink strokes.

How the strokes are placed (the method engravers use, done by a script):
  1. Tone. The photograph's lightness, with its local contrast lifted (CLAHE) so rock and scrub keep their texture.
  2. Direction. Strokes run along the forms, not across them: the structure tensor of the blurred lightness gives each
     point the direction of its iso-lines (where the form is clear) and a default hatch angle where it is flat.
  3. Density. Seeds on a jittered grid; a seed draws a stroke with a probability that grows with the tone, and the
     darkest tones get a second, crossing layer (cross-hatching).
  4. The stroke. Traced a few steps along the direction field, so it bends with the rock; tapered at both ends like a
     pen's mark; wider where the tone is darker.
  5. Drawn four times too large and averaged down, so every edge is smooth at 2x.

Scenes are listed in SCENES below (the photograph, its crop, where it sits in the art, and how to tell sky, sea and
land apart in it). The script also writes <out>.json with the art's size and where the scene's lamp is, in CSS px
from the art's bottom-centre, for the footer to place its lamp.

  pipeline/.venv/bin/python tools/print/engrave.py formentor site/public/print/formentor [--photos <main's site/public/photos>]

writes formentor.webp (2x), formentor-1x.webp and formentor.json beside each other.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent

# ------------------------------------------------------------------ scenes
# crop: the part of the photograph drawn, as fractions (x0, y0, x1, y1). art: the art's size in CSS px (it is centred
# at the footer's foot and cropped by narrower windows). photo_h: how tall the crop is drawn, CSS px; its foot sits on
# the art's foot. Every other length here is in CSS px.
SCENES = {
    'formentor': dict(
        photo='mallorca-20250406-013',  # the lighthouse at Cap de Formentor, the homepage's photograph
        crop=(0.0, 0.355, 1.0, 0.80),
        art=(2600, 430),
        photo_h=430,
        horizon=0.4974,  # the sea's horizon, as a fraction of the photograph's height (measured: row 1059 of 2129)
        lamp=(0.4869, 0.3894),  # the lamp, as fractions of the photograph
        seed=7,
        fill=False,  # as drawn on the morning of November 7 (the footer's ?sea=0)
        sea=True,
    ),
}
# the live sea's art (November 7, lane footer): the same drawing with the land filled under its skyline (M4) and no sea
# (the footer draws the sea live under it: M2, M3)
SCENES['formentor-live'] = dict(SCENES['formentor'], fill=True, sea=False)


def load_photo(photos: Path, pid: str) -> np.ndarray:
    for name in ('4096.webp', '3200.webp', '2200.webp'):
        p = photos / pid / name
        if p.exists():
            return np.asarray(Image.open(p).convert('RGB')).astype(np.float32) / 255.0
    sys.exit(f'no rendition of {pid} under {photos}')


def lightness(rgb: np.ndarray) -> np.ndarray:
    lab = cv2.cvtColor((rgb * 255).astype(np.uint8), cv2.COLOR_RGB2LAB)
    return lab[..., 0].astype(np.float32) / 255.0


def clahe(lum: np.ndarray, clip=2.2, tiles=10) -> np.ndarray:
    c = cv2.createCLAHE(clipLimit=clip, tileGridSize=(tiles, tiles))
    return c.apply((lum * 255).astype(np.uint8)).astype(np.float32) / 255.0


def flow_field(lum: np.ndarray, default_deg: float, blur=1.6, window=5.0):
    """Stroke direction (radians) and coherence from the structure tensor: strokes run along the iso-lines."""
    g = cv2.GaussianBlur(lum, (0, 0), blur)
    ix = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)
    iy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    jxx = cv2.GaussianBlur(ix * ix, (0, 0), window)
    jxy = cv2.GaussianBlur(ix * iy, (0, 0), window)
    jyy = cv2.GaussianBlur(iy * iy, (0, 0), window)
    tr = jxx + jyy + 1e-8
    det = np.sqrt((jxx - jyy) ** 2 + 4 * jxy ** 2)
    coh = (det / tr) ** 2  # 0 flat, 1 a clean edge
    phi = 0.5 * np.arctan2(2 * jxy, jxx - jyy)  # the gradient's direction
    theta = phi + math.pi / 2  # along the edge
    # blend with the default hatch angle where the form says little (in doubled-angle space, so 0 and 180 agree)
    d = math.radians(default_deg)
    w = np.clip(coh * 3.0, 0, 1)
    vx = w * np.cos(2 * theta) + (1 - w) * math.cos(2 * d)
    vy = w * np.sin(2 * theta) + (1 - w) * math.sin(2 * d)
    vx = cv2.GaussianBlur(vx.astype(np.float32), (0, 0), 2.0)
    vy = cv2.GaussianBlur(vy.astype(np.float32), (0, 0), 2.0)
    return 0.5 * np.arctan2(vy, vx), coh


def sample(a: np.ndarray, x: float, y: float) -> float:
    h, w = a.shape
    xi = min(max(int(x), 0), w - 1)
    yi = min(max(int(y), 0), h - 1)
    return float(a[yi, xi])


def trace(theta: np.ndarray, x: float, y: float, length: float, offset_deg=0.0, steps=5):
    """A stroke's centreline: from the seed both ways along the field, `length` CSS px long in all."""
    off = math.radians(offset_deg)
    pts = [(x, y)]
    for sign in (1, -1):
        px, py = x, y
        prev = None
        seg = []
        for _ in range(steps):
            a = sample(theta, px, py) + off
            dx, dy = math.cos(a), math.sin(a)
            if prev is not None and dx * prev[0] + dy * prev[1] < 0:  # keep heading the same way
                dx, dy = -dx, -dy
            if prev is None and sign < 0:
                dx, dy = -dx, -dy
            prev = (dx, dy)
            px += dx * length / (2 * steps)
            py += dy * length / (2 * steps)
            seg.append((px, py))
        if sign > 0:
            pts = pts + seg
        else:
            pts = list(reversed(seg)) + pts
    return pts


def stroke_poly(pts, width):
    """A tapered polygon around a centreline: full width in the middle, a point at each end."""
    n = len(pts)
    left, right = [], []
    for i, (x, y) in enumerate(pts):
        x0, y0 = pts[max(i - 1, 0)]
        x1, y1 = pts[min(i + 1, n - 1)]
        tx, ty = x1 - x0, y1 - y0
        m = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / m, tx / m
        s = i / (n - 1)
        hw = 0.5 * width * (math.sin(math.pi * s) ** 0.6 if 0 < s < 1 else 0.15)
        left.append((x + nx * hw, y + ny * hw))
        right.append((x - nx * hw, y - ny * hw))
    return left + list(reversed(right))


class Canvas:
    """Paper coverage at K canvas px a CSS px: 1 paper, 0 ink."""

    def __init__(self, w_css, h_css, k=4):
        self.k = k
        self.a = np.zeros((h_css * k, w_css * k), np.uint8)

    def fill_mask(self, mask_css: np.ndarray, x0_css: float, y0_css: float, value=255):
        h, w = mask_css.shape
        big = cv2.resize(mask_css.astype(np.float32), (int(w * self.k), int(h * self.k)), interpolation=cv2.INTER_LINEAR)
        big = (big > 0.5).astype(np.uint8) * value
        X, Y = int(x0_css * self.k), int(y0_css * self.k)
        H, W = self.a.shape
        xa, ya = max(X, 0), max(Y, 0)
        xb, yb = min(X + big.shape[1], W), min(Y + big.shape[0], H)
        sub = big[ya - Y : yb - Y, xa - X : xb - X]
        region = self.a[ya:yb, xa:xb]
        np.copyto(region, sub, where=sub > 0) if value else np.copyto(region, 0, where=sub > 0)

    def poly(self, pts_css, value):
        p = np.array([[(x * self.k * 16, y * self.k * 16) for x, y in pts_css]], np.int32)
        cv2.fillPoly(self.a, p, int(value), lineType=cv2.LINE_AA, shift=4)

    def line(self, x0, y0, x1, y1, width, value):
        k = self.k
        cv2.line(self.a, (int(x0 * k * 16), int(y0 * k * 16)), (int(x1 * k * 16), int(y1 * k * 16)), int(value),
                 thickness=max(1, int(round(width * k))), lineType=cv2.LINE_AA, shift=4)

    def out(self, scale=2) -> np.ndarray:
        h, w = self.a.shape
        f = scale / self.k
        return cv2.resize(self.a, (int(w * f), int(h * f)), interpolation=cv2.INTER_AREA)


# The lighthouse and its keeper's house, drawn as an engraver would draw a building: measured from the photograph
# (a 2x crop of the 4096 rendition from (1761, 981); see LIGHTHOUSE_CROP), filled with paper, its shade hatched in
# straight lines. A threshold of the photograph can't do this: the lamp's glow is as bright as the tower.
LIGHTHOUSE_CROP = dict(x=1761, y=981, scale=2, W=4096, H=2725)


def draw_lighthouse(cv, P, rng):
    def rect(x0, y0, x1, y1, v=255):
        cv.poly([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], v)

    def hline(x0, x1, y, wd, v=0):
        (a, b), (c, d) = P(x0, y), P(x1, y)
        cv.line(a, b, c, d, wd, v)

    def vline(x, y0, y1, wd, v=0):
        (a, b), (c, d) = P(x, y0), P(x, y1)
        cv.line(a, b, c, d, wd, v)

    # paper: the left outbuilding, the house and its balustrade, the tower, the cornice, the gallery, the lantern, the dome
    rect(0, 645, 90, 885)
    rect(150, 683, 812, 860)
    rect(140, 710, 820, 726)
    rect(80, 852, 895, 890)
    cv.poly([P(380, 330), P(576, 330), P(574, 684), P(378, 684)], 255)
    rect(376, 305, 579, 331)
    rect(410, 238, 560, 306)
    rect(394, 198, 562, 240)
    rect(420, 100, 540, 200)
    dome = [P(478 + 62 * math.cos(a), 104 - 50 * math.sin(a)) for a in np.linspace(0, math.pi, 24)]
    cv.poly(dome, 255)
    vline(480, 18, 58, 0.5, 255)  # the finial

    # ink: the tower's shade on its right, in vertical lines closer together toward the edge (a cylinder's shading)
    for i, f in enumerate([0.62, 0.72, 0.8, 0.86, 0.91, 0.95, 0.98]):
        x = 378 + f * (576 - 378)
        vline(x, 334 + (i % 2) * 6, 680, 0.35 + 0.08 * i)
    for i, f in enumerate([0.7, 0.82, 0.92]):
        x = 410 + f * (560 - 410)
        vline(x, 244, 302, 0.4)
    # the cornice and the gallery: a line under each, the gallery's railing as ticks
    hline(376, 579, 331, 0.55)
    hline(376, 579, 306, 0.4)
    hline(394, 562, 240, 0.55)
    for x in np.arange(400, 560, 9):
        vline(x, 200, 214, 0.3)
    hline(394, 562, 199, 0.4)
    # the lantern's frame (the glass itself is left as paper: the lamp is lit), the dome's seam
    for x in (432, 478, 526):
        vline(x, 108, 196, 0.35)
    hline(436, 522, 104, 0.4)
    # the tower's small window
    rect(466, 648, 492, 684, 0)

    # the house: its cornice, the shade under the cornice, four windows and the door, stone courses, the balustrade
    hline(140, 820, 726, 0.6)
    hline(150, 812, 690, 0.35)
    for y in np.arange(732, 760, 6):
        hline(150, 812, y, 0.3)
    for x0 in (232, 345, 583, 695):
        rect(x0, 782, x0 + 36, 848, 0)
    cv.poly([P(460, 783), P(505, 783), P(505, 850), P(460, 850)], 0)
    rect(466, 790, 499, 850, 255)
    for y in np.arange(770, 852, 14):
        for x0, x1 in ((158, 228), (272, 340), (386, 455), (510, 578), (622, 690), (735, 806)):
            if rng.random() < 0.55:
                hline(x0 + rng.uniform(0, 20), x1 - rng.uniform(0, 20), y + rng.uniform(-2, 2), 0.28)
    hline(80, 895, 856, 0.55)
    for x in np.arange(92, 890, 11):
        if not (440 < x < 545):
            vline(x, 860, 884, 0.45)
    hline(80, 895, 886, 0.5)
    # the solar panels on the roof
    for x0 in (536, 655):
        cv.poly([P(x0 + 18, 634), P(x0 + 70, 634), P(x0 + 80, 680), P(x0, 680)], 0)
    # the outbuilding's windows
    for x in (22, 42, 62):
        rect(x - 3, 676, x + 3, 684, 0)
    vline(90, 650, 885, 0.4)


def engrave_formentor(sc, photos: Path, rng: np.random.Generator):
    rgb = load_photo(photos, sc['photo'])
    H, W, _ = rgb.shape
    x0, y0, x1, y1 = sc['crop']
    cw, ch = W * (x1 - x0), H * (y1 - y0)
    art_w, art_h = sc['art']
    ph = sc['photo_h']
    s = ph / ch  # CSS px per photograph px
    pw = cw * s
    ox = (art_w - pw) / 2  # the crop's left in the art
    oy = art_h - ph  # its top

    def F(fx, fy):  # a point of the photograph, as fractions, in the art's CSS px
        return ox + (fx - x0) / (x1 - x0) * pw, oy + (fy - y0) / (y1 - y0) * ph

    lc = LIGHTHOUSE_CROP

    def P(x, y):  # a point of the lighthouse crop in the art's CSS px
        return F((lc['x'] + x / lc['scale']) / lc['W'], (lc['y'] + y / lc['scale']) / lc['H'])

    # the crop at 1 CSS px a pixel: everything below is measured there
    crop = rgb[int(y0 * H) : int(y1 * H), int(x0 * W) : int(x1 * W)]
    crop = cv2.resize(crop, (int(round(pw)), int(round(ph))), interpolation=cv2.INTER_AREA)
    h, w = crop.shape[:2]
    L = lightness(crop)
    Lc = clahe(L, clip=1.8, tiles=8)
    hsv = cv2.cvtColor((crop * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    hue, sat, val = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
    yy, xx = np.mgrid[0:h, 0:w]
    hz = (sc['horizon'] - y0) / (y1 - y0) * h  # the horizon's row in the crop
    hy = oy + hz

    # land: below the horizon and not the sea's saturated blue; the larger pieces, closed and smoothed
    sea_blue = (hue > 195) & (hue < 250) & (sat > 0.55) & (val < 0.62)
    land = (~sea_blue) & (yy > hz + 1)
    land = cv2.morphologyEx(land.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    land = cv2.morphologyEx(land, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(land, 8)
    keep = np.zeros_like(land)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] > 400:
            keep[lab == i] = 1
    land = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.8) > 0.5

    # the buildings' footprint in the crop (drawn by draw_lighthouse, so the hatching leaves it alone)
    bx0, by0 = P(0, 640)
    bx1, by1 = P(900, 892)
    house = (xx > bx0 - ox - 1) & (xx < bx1 - ox + 1) & (yy > by0 - oy - 1) & (yy < by1 - oy)

    # M4 (Jack, November 7: "there are gaps ... where the water looks like it's visible through the rock"): the hue
    # test above takes the cape's slopes in deep blue shadow for the sea, so the land had holes, and the sea's ripples
    # were drawn in them. In this photograph nothing under the land is sea (the cape has no overhangs and no bays seen
    # from above), so the land is everything under its skyline: per column, from the first land pixel to the foot.
    filled = np.zeros_like(land)
    if sc.get('fill', True):
        has = land.any(axis=0)
        first = np.where(has, land.argmax(axis=0), h)
        # a cleft narrower than a near-sea stroke (40 art px) between two shoulders of land reads as a hole, not as sea
        # (the proxy's walk, November 7: the V between the far-left peak and the cape, in his red box): close the
        # skyline over it, columns with land only, so a real channel down to the foot stays open
        top = np.where(has, first, h).astype(np.float32)
        height = (h - top)[None, :]
        k = np.ones((1, 41), np.uint8)
        closed = cv2.erode(cv2.dilate(height, k), k)[0]
        # the fill's top a saddle, not a ruled shelf: the closing smoothed and let down 3 px, roughened, and never
        # above or below what was there where nothing was filled
        sm = cv2.GaussianBlur(closed[None, :], (0, 0), 7.0)[0] - 3.0
        rough = np.convolve(np.random.default_rng(sc['seed'] + 9).normal(0, 1, w + 8), np.ones(5) / 5, 'same')[4 : 4 + w]
        closed = np.where(closed > height[0] + 0.5, np.maximum(height[0], sm + 1.2 * rough), height[0])
        closed = np.where(has, closed, 0)
        first = np.where(has, h - closed, h).astype(int)
        full = (yy >= first[None, :]) | (house & (yy > hz))
        # the column fill leaves ruler-straight walls where a column's first land pixel is a step below its
        # neighbour's: round them as the mask above was rounded
        # and a cliff's face is never ruled: each row's edge shifts a little, by a smooth noise down the face
        jit = np.random.default_rng(sc['seed'] + 5).normal(0, 1, h + 16)
        jit = np.convolve(jit, np.hanning(9) / np.hanning(9).sum(), 'same')[8 : 8 + h]
        jit = np.round(jit / (jit.std() + 1e-6) * 1.6).astype(int)
        full = np.stack([np.roll(full[y], jit[y]) for y in range(h)])
        full = cv2.GaussianBlur(full.astype(np.float32), (0, 0), 1.4) > 0.5
        filled = full & ~land  # the shaded slopes the hue test lost: hatched a little lighter below, as rock in shade
        land = full
    # the skyline, for the footer's live sea (Footer.astro, kit/sea.ts): per 2 art px, the land's top in art px from
    # the art's foot; 0 where the column has no land
    land_art = np.zeros(art_w, np.float32)
    col_top = np.where(land.any(axis=0), land.argmax(axis=0), h)
    for cx in range(w):
        ax = int(round(cx + ox))
        if 0 <= ax < art_w and col_top[cx] < h:
            land_art[ax] = max(land_art[ax], art_h - (oy + col_top[cx]))
    skyline = [round(float(land_art[i : i + 2].max()), 1) for i in range(0, art_w, 2)]

    cv = Canvas(art_w, art_h)
    # the horizon is not drawn here: the footer draws it in CSS across its whole width, under this art, so it runs on
    # past the art's ends on any window (meta: horizon_from_bottom_css)
    cv.fill_mask(land.astype(np.uint8), ox, oy)

    # tone over the land: dark scrub and shadow take ink, the pale limestone a little, the light trails none. Toward
    # the crop's lower corners the land darkens into the sea (the engraver's vignette), so the picture has no cut edge.
    tone = 1.0 - Lc
    tone = np.clip((tone - 0.34) / 0.60, 0, 1) ** 1.45
    ex = np.minimum(xx / (0.11 * w), (w - 1 - xx) / (0.11 * w))
    vign = np.clip(1.0 - ex, 0, 1) ** 1.6
    tone = np.clip(tone + vign * 0.95, 0, 1)
    tone[(L > 0.78) & land] = 0.0  # the light trails
    # the slopes in deep shade that were holes (M4): their tone eased, so a fleck of paper shows between strokes and the
    # rock never reads as the sea's ink
    tone = np.where(filled, np.minimum(tone, 0.78) * 0.9, tone)

    theta, _ = flow_field(L, default_deg=-24, blur=2.0, window=7.0)
    hmask = land & ~house

    def hatch(spacing, t0, cross_deg, length, wmax, wmin, mask):
        for cy in np.arange(spacing / 2, h, spacing):
            for cx in np.arange(spacing / 2, w, spacing):
                x = cx + rng.uniform(-0.5, 0.5) * spacing
                y = cy + rng.uniform(-0.5, 0.5) * spacing
                if not (0 <= x < w and 0 <= y < h) or not mask[int(y), int(x)]:
                    continue
                t = tone[int(y), int(x)]
                if t <= t0 or rng.random() > 0.82 * ((t - t0) / (1 - t0)) ** 0.85:  # never solid: a fleck of paper survives
                    continue
                ln = length * rng.uniform(0.75, 1.3) * (0.8 + 0.4 * t)
                pts = trace(theta, x, y, ln, offset_deg=cross_deg + rng.normal(0, 4))
                cv.poly(stroke_poly([(px + ox, py + oy) for px, py in pts], wmin + (wmax - wmin) * t), 0)

    hatch(spacing=2.3, t0=0.05, cross_deg=0, length=8.5, wmax=0.82, wmin=0.32, mask=hmask)
    hatch(spacing=3.2, t0=0.68, cross_deg=58, length=6.5, wmax=0.75, wmin=0.32, mask=hmask)

    draw_lighthouse(cv, P, np.random.default_rng(sc['seed'] + 2))

    # the sky stays ink: the footer's words stand in it

    # the sea: short paper ripples, few at the horizon and longer toward the foot, never on the land. Not drawn for the
    # live sea (sc['sea'] False): the footer draws it under the art (kit/sea.ts)
    sea_rng = np.random.default_rng(sc['seed'] + 1)
    for y in (np.arange(hy + 4, art_h, 1.0) if sc.get('sea', True) else []):
        d = (y - hy) / (art_h - hy)  # 0 at the horizon, 1 at the foot
        for _ in range(int(art_w / 1000 * (0.35 + 2.2 * d ** 1.6) + sea_rng.random())):
            x = sea_rng.uniform(0, art_w)
            edge = min(x, art_w - x) / (0.16 * art_w)  # the ripples thin out toward the art's ends, where the
            if edge < 1 and sea_rng.random() > edge ** 1.5:  # footer's plain ink carries on
                continue
            cx, cy = int(x - ox), int(y - oy)
            if 0 <= cx < w and 0 <= cy < h and land[max(cy - 3, 0) : cy + 4, max(cx - 10, 0) : cx + 11].any():
                continue
            ln = (6 + 34 * d) * sea_rng.uniform(0.5, 1.5)
            wd = 0.35 + 0.5 * d
            v = int(150 + 85 * sea_rng.random())
            cv.poly(stroke_poly([(x - ln / 2, y), (x - ln / 6, y + sea_rng.normal(0, 0.12)), (x + ln / 6, y), (x + ln / 2, y)], wd), v)

    img = cv.out(scale=2)
    lx, ly = P(478, 152)
    meta = dict(
        scene=sc['name'],
        photo=sc['photo'],
        art_css=[art_w, art_h],
        lamp_from_bottom_centre_css=[round(lx - art_w / 2, 1), round(art_h - ly, 1)],
        horizon_from_bottom_css=round(art_h - hy, 1),
    )
    if not sc.get('sea', True):
        meta['skyline_step_css'] = 2
        meta['skyline_css'] = skyline
    return img, meta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('scene', choices=sorted(SCENES))
    ap.add_argument('out')
    ap.add_argument('--photos', default=str(REPO / 'site/public/photos'))
    ap.add_argument('--paper', default='#fdfcfa', help='the paper colour drawn over the ink (the light ground, --g1)')
    a = ap.parse_args()
    sc = dict(SCENES[a.scene], name=a.scene)
    rng = np.random.default_rng(sc['seed'])
    img, meta = engrave_formentor(sc, Path(a.photos), rng)
    c = a.paper.lstrip('#')
    r, g, b = int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16)
    rgba = np.zeros((*img.shape, 4), np.uint8)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b
    rgba[..., 3] = img
    # the art at 2 device px a CSS px and at 1, as WebP with its alpha lightly compressed (a stroke's edge survives
    # alpha quality 70 at 2x; the file is a third of the lossless one)
    stem = Path(a.out)
    stem.parent.mkdir(parents=True, exist_ok=True)
    im = Image.fromarray(rgba, 'RGBA')
    im.save(stem.parent / f'{stem.name}.webp', quality=82, alpha_quality=70, method=6)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(stem.parent / f'{stem.name}-1x.webp', quality=82, alpha_quality=75, method=6)
    (stem.parent / f'{stem.name}.json').write_text(json.dumps(meta, indent=2) + '\n')
    for f in sorted(stem.parent.glob(f'{stem.name}*')):
        print(f, f.stat().st_size)


if __name__ == '__main__':
    main()
