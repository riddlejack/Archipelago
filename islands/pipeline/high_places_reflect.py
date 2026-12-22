"""The water under the Hallstatt photograph (High places room, October 7, 2026): reflect.avif and reflect.json.

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.high_places_reflect pipeline/run.sh [--print-ts] [--evidence DIR]`.
Needs OpenCV and NumPy in the pipeline's venv, as high_places_still.py does. It reads only what that script wrote
(site/public/_lab/high-places-still/: final.avif, manifest.json, water/NN.avif), writes reflect.avif and
reflect.json beside them and touches no content file, so it needs no pipeline lock. The folder's .gitignore (`*`)
keeps both out of git, as it keeps the photographs.

Jack asked on October 7, 2026 for the reflection to carry on below the picture, shapes and all, until whole, then make way for the lake's light, not smeared colour; for the mirror to be measured from the picture, not assumed; and for no seam between picture and lake. A photograph is "never scaled, stretched or mirrored as a plate laid in the page (a
reflection computed in the water is not a plate; an enlarged photograph is)".

What reflect.avif is (3600 px wide, row 0 = the photograph's row `band_top`):

- rows up to the photograph's foot: the finished photograph's own pixels, exactly as final.avif decodes (the
  page shows final.avif, so that decode is the source; the check below compares the two arrays before encoding);
- then the rest of the reflection, down to the row where the mirrored picture runs out: computed from the picture
  above the water, through the mirror, the streak and the colours measured here;
- then TAIL_ROWS that only carry the last colours on (the picture's top row, streaked), for a shader to fade from.

What is measured, all of it from the photograph (stored in reflect.json; `--print-ts` prints the page's block):

1. The mirror. The lake is a mirror seen by a camera a little above it, so the picture below the water is the
   picture above it seen from as far under the surface: two views of one scene. Three things follow, and all
   three are in the data.
   - Each thing folds about its own waterline, and a far thing's waterline is higher in the frame than a near
     one's (the far shore meets the water at row 1330, the ferry's quay at 1345). The mountain folds about a
     line some 20 rows above the village's. One axis and a scale under 1 is what a single fit makes of that.
   - The fold runs along lines through one far point (the zenith's vanishing point: the camera looks a little
     up, and the crop is not centred), so the reflection is very slightly larger than the picture, more so with
     depth: a harmonic homology. Sideways this is measured to half a pixel, because the streak does not blur
     it; the same point then gives the vertical stretch (about 0.6% at the foot).
   - The far axis slopes a few rows across the frame (the horizon is not quite level in the crop).
   Measured by matching blocks of the real reflection against the flipped, streaked picture (normalised
   correlation, three channels), then: the far point from the sideways shifts; the far axis as a line in x from
   the blocks whose picture is all mountain; the village's axis as a smooth field from the blocks whose picture
   is village; the tower's own axis by drawing the model with the axis moved and keeping the best. Which pixel
   is village and which mountain: GrabCut, from a skyline traced by hand on the photograph (NEAR_PRIOR,
   TOWER_PRIOR; a re-cropped photograph needs them traced again: the run stops if the tower is not found).
2. The streak. His reflection is a mean of 68 quarter-second frames of a rippled mirror: the picture smeared
   along the fold. Measured cell by cell as the vertical Gaussian that best turns the mirrored picture into the
   real reflection, then a plane through the cells: longer at the left of the frame than at the right, and not
   growing with depth below row 1550 (the slope down the rows is stored; it is inside the cells' scatter). The
   sideways smear is the one that leaves the model as sharp from column to column as the real reflection.
   That Gaussian is the reflection on average. What is drawn is made the way his was: 68 copies of the mirrored
   picture, each moved by its own smooth random ripples of the measured size, and their mean (ripple_mean): 68
   are too few to smooth out, which is where his reflection's flame-like edges come from. The ripples drawn are
   not his ripples, so the drawn model is like his reflection in kind and no nearer to it pixel for pixel.
3. The colours. In his edit the reflection is deeper and more saturated than what it gives back, and deeper
   still toward the foot. Three 3-D colour tables (COLOUR_N cubed nodes, trilinear, smoothed), one at each of
   rows 1500, 1880 and the foot, blended down the rows between, regressed from the mirrored, streaked picture to
   the real reflection. Below the foot the foot's table is held: the deepening is not carried further.
4. The shoreline, per column: the first row of water. Water is where the 68 frames differ from one another and
   the finished photograph has no fine detail; the shoreline is the path across the columns along the strongest
   step in the ratio of the two, and the polyline keeps the lowest such row in each SHORE_STEP columns.

The join. The model does not reproduce his reflection pixel for pixel (the residual is stored). So the
continuation starts from the photograph: the difference between the photograph's last row and the model's is
carried down, with the slope it has over the last rows, and let go smoothly (its fine, column-wide part over
about one streak's length; its broad part over a few). Nothing in the photograph's rows is changed. The check:
across the foot, the mean absolute step from row to row is compared with the photograph's own in the 40 rows
above it, column block by column block.
"""

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from .high_places_still import AVIF_SPEED, OUT_DIR, Q_FINAL, URL

VERSION = "1"
TAIL_ROWS = 64
SHORE_STEP = 8
Q_REFLECT = Q_FINAL  # the finished photograph's own tier

# --- hand-traced priors (image px of the 3600 x 2264 photograph, October 7, 2026) ------------------------------
# The village's skyline against the mountain, left to right, then the church on the hill at the right and the
# frame's right edge. GrabCut moves it onto the roofs; this only says roughly where they are.
NEAR_PRIOR = [
    (489, 1345), (489, 1294), (560, 1240), (667, 1206), (778, 1144), (767, 1128), (867, 1150), (878, 1078),
    (967, 1072), (978, 1056), (1005, 1022), (1111, 961), (1233, 872), (1317, 861), (1444, 878), (1478, 844),
    (1717, 800), (1787, 880), (1787, 1000), (1957, 1000), (1978, 1011), (2055, 978), (2117, 950), (2239, 978),
    (2244, 1017), (2405, 856), (2578, 861), (2628, 814), (2955, 809), (3000, 726), (3033, 700), (3255, 705),
    (3240, 540), (3236, 533), (3295, 500), (3295, 215), (3276, 207), (3367, 0), (3600, 0), (3600, 1345),
]
# The tower of the Protestant church: the spire's tip, its two edges, the gables' shoulders, the shaft.
TOWER_PRIOR = [(1870, 100), (1853, 300), (1824, 528), (1787, 668), (1787, 1000), (1957, 1000), (1960, 662), (1899, 528)]
TOWER_FINIAL = (1862, 28, 1878, 112)  # the ball and the cross above the tip
TOWER_BOX = (1700, 0, 2060, 1000)

A_NOMINAL = 1345  # the quay's waterline: where the block matching folds the picture to begin with
LUT_N = 13  # the single table used while the sideways smear is tried


# --- colour ------------------------------------------------------------------------------------------------


def to_lin(u8) -> np.ndarray:
    x = np.asarray(u8, np.float32) / 255.0
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)


def to_srgb(lin) -> np.ndarray:
    """Linear light to sRGB-encoded 0..255, float."""
    x = np.clip(lin, 0.0, 1.0)
    return (np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055) * 255.0).astype(np.float32)


# --- which pixel is near (village, tower) and which is far (mountain) -----------------------------------------


def _poly(pts, shape, scale=1.0, off=(0, 0)) -> np.ndarray:
    m = np.zeros(shape, np.uint8)
    p = (np.array(pts, np.float64) - np.array(off, np.float64)) * scale
    cv2.fillPoly(m, [np.round(p).astype(np.int32)], 1)
    return m


def _grabcut(rgb, prior, grow, shrink, far, iters=4) -> np.ndarray:
    def k(n):
        return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * n + 1, 2 * n + 1))

    m = np.full(prior.shape, cv2.GC_PR_BGD, np.uint8)
    m[cv2.dilate(prior, k(grow)) > 0] = cv2.GC_PR_FGD
    m[cv2.erode(prior, k(shrink)) > 0] = cv2.GC_FGD
    m[cv2.dilate(prior, k(far)) == 0] = cv2.GC_BGD
    cv2.setRNGSeed(1)
    cv2.grabCut(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), m, None, np.zeros((1, 65)), np.zeros((1, 65)), iters,
                cv2.GC_INIT_WITH_MASK)
    return ((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)).astype(np.uint8)


def near_masks(pic: np.ndarray):
    """(tower, near) as 0/1 arrays over the picture's rows above the water. `near` holds the village, the church on
    the hill and the tower; `tower` the tower alone (it folds about its own axis)."""
    h = A_NOMINAL + 16
    x0, y0, x1, y1 = TOWER_BOX
    prior = _poly(TOWER_PRIOR, (y1 - y0, x1 - x0), off=(x0, y0))
    fx0, fy0, fx1, fy1 = TOWER_FINIAL
    cv2.rectangle(prior, (fx0 - x0, fy0 - y0), (fx1 - x0, fy1 - y0), 1, -1)
    tower = np.zeros((h, pic.shape[1]), np.uint8)
    tower[y0:y1, x0:x1] = _grabcut(pic[y0:y1, x0:x1], prior, 8, 10, 26)
    # the shaft below the box, down to the water: straight on from the box's last row
    foot = np.flatnonzero(tower[y1 - 1])
    tower[y1:, foot.min():foot.max() + 1] = 1
    small = cv2.resize(pic[:h], None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    near = _grabcut(small, _poly(NEAR_PRIOR, small.shape[:2], 0.5), 8, 14, 22)
    near = cv2.resize(near, (pic.shape[1], h), interpolation=cv2.INTER_NEAREST)
    near = np.maximum(near, tower)
    return tower, near


def fill_far(lin: np.ndarray, near: np.ndarray) -> np.ndarray:
    """The picture with the near things taken out: each of their pixels takes the mountain's colour from the
    nearest far pixel above it in its column (to its left where there is none above). Only a rim of this is ever
    seen: what the mirror uncovers behind a near thing's top."""
    h, w = near.shape
    rows = np.where(near == 0, np.arange(h)[:, None], -1)
    rows = np.maximum.accumulate(rows, axis=0)
    out = lin[:h].copy()
    cols = np.broadcast_to(np.arange(w), (h, w))
    ok = rows >= 0
    out[ok] = lin[rows[ok], cols[ok]]
    hole = ~ok
    if hole.any():
        cc = np.where(hole, -1, cols)
        cc = np.maximum.accumulate(cc, axis=1)
        rr = np.broadcast_to(np.arange(h)[:, None], (h, w))
        fix = hole & (cc >= 0)
        out[fix] = out[rr[fix], cc[fix]]
    return out


# --- the mirror -------------------------------------------------------------------------------------------------


def src_row(a, r, yv):
    """The picture row that reflection row r gives back, for a thing whose waterline (axis) is row a: its harmonic
    conjugate about a and the far point's row yv."""
    t = r - a
    return a - t / (1.0 + 2.0 * t / (a - yv))


def refl_row(a, y, yv):
    d = a - y
    return a + d / (1.0 - 2.0 * d / (a - yv))


def src_col(x, r, y, xv, yv):
    return xv + (x - xv) * (y - yv) / (r - yv)


def implied_axis(r, y, yv):
    """The axis that sends picture row y to reflection row r."""
    a = (r + y) / 2.0
    for _ in range(6):
        t = r - a
        a = 0.5 * (a + y + t / (1.0 + 2.0 * t / (a - yv)))
    return a


def vblur(img: np.ndarray, sigma: float) -> np.ndarray:
    if sigma <= 0.05:
        return img
    k = cv2.getGaussianKernel(int(6 * sigma + 1) | 1, sigma).astype(np.float32)
    return cv2.sepFilter2D(img, -1, np.ones((1, 1), np.float32), k, borderType=cv2.BORDER_REPLICATE)


BLOCK_W, BLOCK_H, BLOCK_DX, BLOCK_DY = 160, 128, 80, 64
SEARCH_Y, SEARCH_X = 72, 14
BLOCK_SIGMAS = (15, 22, 30, 40, 55, 75)


def block_match(pic: np.ndarray, foot: int) -> np.ndarray:
    """Blocks of the real reflection against the picture flipped about A_NOMINAL and streaked: for each block the
    best normalised correlation over a vertical and a sideways shift and a streak. Rows of
    [r, x, zncc, dy, dx, sigma]: reflection (x, r) shows the flipped picture's (x + dx, r + dy), which is picture
    row 2 A_NOMINAL - r - dy."""
    a = pic.astype(np.float32)
    w = a.shape[1]
    off = A_NOMINAL - 200
    flip = a[2 * A_NOMINAL - np.arange(off, 2 * A_NOMINAL + 1)]
    stack = [vblur(flip, s) for s in BLOCK_SIGMAS]
    out = []
    for r0 in range(A_NOMINAL + 55, foot - BLOCK_H + 1, BLOCK_DY):
        for x0 in range(SEARCH_X, w - BLOCK_W - SEARCH_X + 1, BLOCK_DX):
            t = a[r0:r0 + BLOCK_H, x0:x0 + BLOCK_W]
            if t.std(axis=(0, 1)).mean() < 4:
                continue
            best = None
            for s, f in zip(BLOCK_SIGMAS, stack):
                win = f[r0 - SEARCH_Y - off:r0 + BLOCK_H + SEARCH_Y - off, x0 - SEARCH_X:x0 + BLOCK_W + SEARCH_X]
                sc = sum(cv2.matchTemplate(win[..., c], t[..., c], cv2.TM_CCOEFF_NORMED) for c in range(3)) / 3
                j, i = np.unravel_index(sc.argmax(), sc.shape)
                if best is None or sc[j, i] > best[0]:
                    dy = dx = 0.0
                    if 0 < j < 2 * SEARCH_Y:
                        den = sc[j - 1, i] - 2 * sc[j, i] + sc[j + 1, i]
                        dy = 0.5 * (sc[j - 1, i] - sc[j + 1, i]) / den if den < 0 else 0.0
                    if 0 < i < 2 * SEARCH_X:
                        den = sc[j, i - 1] - 2 * sc[j, i] + sc[j, i + 1]
                        dx = 0.5 * (sc[j, i - 1] - sc[j, i + 1]) / den if den < 0 else 0.0
                    edge = j in (0, 2 * SEARCH_Y) or i in (0, 2 * SEARCH_X)
                    best = (float(sc[j, i]) if not edge else 0.0, j - SEARCH_Y + dy, i - SEARCH_X + dx, s)
            out.append((r0 + BLOCK_H / 2, x0 + BLOCK_W / 2, *best))
    return np.array(out, np.float64)


def fit_far_point(blocks: np.ndarray):
    """The far point (xv, yv) the fold's lines run through, from the blocks' sideways shifts:
    dx = -(x - xv) (r - y) / (r - yv). Returns xv, yv, the RMS left (px) and the count used."""
    g = blocks[blocks[:, 2] > 0.85]
    r, x, dy, dx = g[:, 0], g[:, 1], g[:, 3], g[:, 4]
    q = r - (2 * A_NOMINAL - r - dy)
    k0, xv = 1 / 3e5, 1800.0
    keep = np.ones(len(g), bool)
    for _ in range(8):
        gg = q / (1 + (r - A_NOMINAL) * k0)
        X = np.c_[-x * gg, gg]
        p = np.linalg.lstsq(X[keep], dx[keep], rcond=None)[0]
        k0, xv = p[0], p[1] / p[0]
        res = dx - X @ p
        mad = np.median(np.abs(res[keep] - np.median(res[keep])))
        keep = np.abs(res) < 3.5 * 1.4826 * mad
    return float(xv), float(A_NOMINAL - 1 / k0), float(np.sqrt(np.mean(res[keep] ** 2))), int(keep.sum())


def classify_blocks(blocks: np.ndarray, near: np.ndarray, yv: float):
    """Each block's implied axis and the share of its picture that is near."""
    r, x, dy = blocks[:, 0], blocks[:, 1], blocks[:, 3]
    y = 2 * A_NOMINAL - r - dy
    axis = implied_axis(r, y, yv)
    share = np.zeros(len(blocks))
    ii = cv2.integral(near)
    for k in range(len(blocks)):
        ya, yb = int(max(0, y[k] - BLOCK_H / 2)), int(min(near.shape[0], y[k] + BLOCK_H / 2))
        xa, xb = int(x[k] - BLOCK_W / 2), int(x[k] + BLOCK_W / 2)
        if yb > ya:
            share[k] = (ii[yb, xb] - ii[ya, xb] - ii[yb, xa] + ii[ya, xa]) / ((yb - ya) * (xb - xa))
    return axis, share


def fit_far_axis(blocks, axis, share, width):
    """The far things' axis as a line in x: a0 at the frame's middle column, slope in rows per px."""
    m = (blocks[:, 2] > 0.8) & (share < 0.03) & (np.abs(blocks[:, 3]) < SEARCH_Y - 2)
    x, a = blocks[m, 1] - width / 2, axis[m]
    keep = np.ones(len(x), bool)
    for _ in range(6):
        p = np.polyfit(x[keep], a[keep], 1)
        res = a - np.polyval(p, x)
        keep = np.abs(res) < 2.5 * 1.4826 * np.median(np.abs(res[keep]))
    return float(p[1]), float(p[0]), float(np.sqrt(np.mean(res[keep] ** 2))), int(keep.sum())


NEAR_GRID_X, NEAR_GRID_R = 100, 64


def fit_near_field(blocks, axis, share, width, foot):
    """The near things' axis as a smooth field over the reflection (they stand at different distances): a weighted
    mean of the near blocks' implied axes, Gaussian in x and r. Returns the grid and the blocks' scatter about it."""
    m = (blocks[:, 2] > 0.8) & (share > 0.7) & (np.abs(blocks[:, 3]) < SEARCH_Y - 2)
    bx, br, ba = blocks[m, 1], blocks[m, 0], axis[m]
    bw = (blocks[m, 2] - 0.75) * share[m]
    med = float(np.median(ba))
    ok = np.abs(ba - med) < 30
    bx, br, ba, bw = bx[ok], br[ok], ba[ok], bw[ok]
    gx = np.arange(0, width + NEAR_GRID_X, NEAR_GRID_X, dtype=np.float64)
    gr = np.arange(A_NOMINAL, foot + NEAR_GRID_R, NEAR_GRID_R, dtype=np.float64)

    def at(x, r):
        g = np.exp(-0.5 * ((x[..., None] - bx) / 220.0) ** 2 - 0.5 * ((r[..., None] - br) / 130.0) ** 2) * bw
        s = g.sum(-1)
        return np.where(s > 1e-4, (g * ba).sum(-1) / np.maximum(s, 1e-12), med)

    X, Rr = np.meshgrid(gx, gr)
    grid = at(X, Rr)
    res = ba - at(bx, br)
    return {"x0": 0, "dx": NEAR_GRID_X, "r0": A_NOMINAL, "dr": NEAR_GRID_R, "rows": np.round(grid, 2).tolist(),
            "median": round(med, 2), "blocks": int(len(ba)), "scatter_rows": round(float(np.sqrt(np.mean(res ** 2))), 2)}


def near_axis_at(field, x, r):
    """The near field at reflection (x, r); below the grid's last row it is held."""
    g = np.asarray(field["rows"], np.float32)
    fx = np.clip((np.asarray(x, np.float32) - field["x0"]) / field["dx"], 0, g.shape[1] - 1)
    fr = np.clip((np.asarray(r, np.float32) - field["r0"]) / field["dr"], 0, g.shape[0] - 1)
    fx, fr = np.broadcast_arrays(fx, fr)
    return cv2.remap(g, np.ascontiguousarray(fx, np.float32), np.ascontiguousarray(fr, np.float32), cv2.INTER_LINEAR,
                     borderMode=cv2.BORDER_REPLICATE)


class Scene:
    """The picture in layers, in linear light: the far picture with the near things filled in, the near things
    and the tower with their masks (premultiplied)."""

    def __init__(self, pic, tower, near):
        h = near.shape[0]
        lin = to_lin(pic[:h])
        self.h, self.w = h, pic.shape[1]
        self.far = fill_far(lin, near)
        soft = lambda m: cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)
        self.a_tower = soft(tower)
        self.a_near = soft(((near > 0) & (tower == 0)).astype(np.uint8))
        self.tower = lin * self.a_tower[..., None]
        self.near = lin * self.a_near[..., None]


def render(scene: Scene, geo: dict, r0: int, r1: int, x0: int = 0, x1: int = None, d_far=0.0, d_near=0.0,
           a_tower=None) -> np.ndarray:
    """The mirrored picture (no streak, picture's colours, linear light) over reflection rows r0..r1-1, columns
    x0..x1-1: the far picture through the far axis, the near things over it through theirs, the tower over both."""
    x1 = scene.w if x1 is None else x1
    xv, yv = geo["far_point"]
    r = np.arange(r0, r1, dtype=np.float32)[:, None]
    x = np.arange(x0, x1, dtype=np.float32)[None, :]
    a0, slope = geo["far_axis"]

    def maps(a):
        a = np.broadcast_to(np.asarray(a, np.float32), (r.shape[0], x.shape[1]))
        y = np.minimum(src_row(a, np.maximum(r, a), yv), a)
        return np.ascontiguousarray(src_col(x, r, y, xv, yv), np.float32), np.ascontiguousarray(y, np.float32)

    def sample(img, mx, my):
        return cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    out = sample(scene.far, *maps(a0 + slope * (x - scene.w / 2) + d_far))
    mx, my = maps(near_axis_at(geo["near_field"], x, r) + d_near)
    al = sample(scene.a_near, mx, my)[..., None]
    out = out * (1 - al) + sample(scene.near, mx, my)
    mx, my = maps(geo["tower_axis"] if a_tower is None else a_tower)
    al = sample(scene.a_tower, mx, my)[..., None]
    return out * (1 - al) + sample(scene.tower, mx, my)


def zncc(a: np.ndarray, b: np.ndarray) -> float:
    a = a - a.mean(axis=(0, 1))
    b = b - b.mean(axis=(0, 1))
    den = np.sqrt((a * a).sum(axis=(0, 1)) * (b * b).sum(axis=(0, 1)))
    return float(((a * b).sum(axis=(0, 1)) / np.maximum(den, 1e-9)).mean())


def axis_scan(scene, geo, truth, window, layer, sigma, span=16, step=2):
    """Draw the model over a window of the reflection with one layer's axis moved, streak it, and keep the move
    that correlates best with the real reflection. window = (x0, x1, r0, r1); layer = 'far' | 'near' | 'tower'.
    Returns (the move in axis rows, the correlation there)."""
    x0, x1, r0, r1 = window
    pad = int(3 * sigma) + 2
    t = truth[r0:r1, x0:x1].astype(np.float32)
    moves = np.arange(-span, span + step, step, dtype=np.float64)
    sc = []
    for d in moves:
        kw = {"d_far": d} if layer == "far" else {"d_near": d} if layer == "near" else {"a_tower": geo["tower_axis"] + d}
        m = to_srgb(vblur(render(scene, geo, r0 - pad, r1 + pad, x0, x1, **kw), sigma))[pad:-pad]
        sc.append(zncc(m, t))
    sc = np.array(sc)
    j = int(sc.argmax())
    d = moves[j]
    if 0 < j < len(sc) - 1:
        den = sc[j - 1] - 2 * sc[j] + sc[j + 1]
        if den < 0:
            d += step * 0.5 * (sc[j - 1] - sc[j + 1]) / den
    return float(d), float(sc[j])


# --- the streak -------------------------------------------------------------------------------------------------

STREAK_SIGMAS = (8, 12, 17, 23, 30, 38, 47, 58, 71, 87)
STREAK_BAND, STREAK_BLOCK = 64, 240
STREAK_FROM = 1550  # nearer the shore the streak is another thing (skewed, with the ripples' own lines) and is not read
STREAK_CLAMP = (14.0, 64.0)
STREAK_H_TRIES = (2.0, 2.75, 3.5, 4.25, 5.0, 6.0)


def fit_streak(model: np.ndarray, truth: np.ndarray, r_lo: int, foot: int) -> dict:
    """Cell by cell over the reflection (bands of STREAK_BAND rows, blocks of STREAK_BLOCK columns), the vertical
    Gaussian (sigma, rows) that best turns the mirrored picture (`model`, linear light, rows r_lo..) into the real
    one (`truth`, the photograph): the peak of the normalised correlation on a parabola in log sigma. Then a plane
    through the cells (in x and in r), robustly, weighted by how much there is to see in each cell."""
    w = model.shape[1]
    bands = list(range(STREAK_FROM, foot - STREAK_BAND + 1, STREAK_BAND))
    xs = list(range(0, w - STREAK_BLOCK + 1, STREAK_BLOCK))
    table = np.zeros((len(STREAK_SIGMAS), len(bands), len(xs)))
    wt = np.zeros((len(bands), len(xs)))
    for si, s in enumerate(STREAK_SIGMAS):
        b = to_srgb(vblur(model, s))
        for bi, r in enumerate(bands):
            for xi, x in enumerate(xs):
                t = truth[r:r + STREAK_BAND, x:x + STREAK_BLOCK].astype(np.float32)
                table[si, bi, xi] = zncc(b[r - r_lo:r - r_lo + STREAK_BAND, x:x + STREAK_BLOCK], t)
                wt[bi, xi] = t.std(axis=(0, 1)).mean()
    ls = np.log(np.array(STREAK_SIGMAS, np.float64))
    cells = []
    for bi, r in enumerate(bands):
        for xi, x in enumerate(xs):
            sc = table[:, bi, xi]
            j = int(sc.argmax())
            if not 0 < j < len(sc) - 1 or sc[j] < 0.8:
                continue
            p = np.polyfit(ls[j - 1:j + 2], sc[j - 1:j + 2], 2)
            if p[0] >= 0:
                continue
            l = float(np.clip(-p[1] / (2 * p[0]), ls[j - 1], ls[j + 1]))
            cells.append((x + STREAK_BLOCK / 2, r + STREAK_BAND / 2, np.exp(l), wt[bi, xi]))
    c = np.array(cells)
    r_mid = (STREAK_FROM + foot) / 2
    X = np.c_[np.ones(len(c)), c[:, 0] - w / 2, c[:, 1] - r_mid]
    keep = np.ones(len(c), bool)
    for _ in range(6):
        sw = np.sqrt(c[keep, 3])[:, None]
        p = np.linalg.lstsq(X[keep] * sw, c[keep, 2:3] * sw, rcond=None)[0][:, 0]
        res = c[:, 2] - X @ p
        keep = np.abs(res) < 2.5 * 1.4826 * np.median(np.abs(res[keep]))
    by_band = []
    for r in sorted(set(c[:, 1])):
        m = c[:, 1] == r
        by_band.append([int(r), round(float(np.average(c[m, 2], weights=c[m, 3])), 1)])
    return {"kernel": "gaussian down the columns, sigma in rows; a plane in x and r fitted to the cells",
            "sigma_mid": round(float(p[0]), 2), "per_px": round(float(p[1]), 5), "per_row": round(float(p[2]), 5),
            "r_mid": r_mid, "rms_rows": round(float(np.sqrt(np.mean(res[keep] ** 2))), 2), "cells": int(keep.sum()),
            "cells_read": int(len(c)), "by_band": by_band}


def streak_sigma(fit: dict, width: int) -> np.ndarray:
    """The streak's sigma per column, as drawn: the plane at its middle row. (Its slope down the rows is stored,
    not drawn: it is within the cells' scatter.)"""
    x = np.arange(width, dtype=np.float64) - width / 2
    return np.clip(fit["sigma_mid"] + fit["per_px"] * x, *STREAK_CLAMP)


def hblur(img: np.ndarray, sigma: float) -> np.ndarray:
    if sigma <= 0.05:
        return img
    k = cv2.getGaussianKernel(int(6 * sigma + 1) | 1, sigma).astype(np.float32)
    return cv2.sepFilter2D(img, -1, k.T, np.ones((1, 1), np.float32), borderType=cv2.BORDER_REPLICATE)


def streak(model: np.ndarray, sigma_cols: np.ndarray, sigma_h: float, levels: int = 9) -> np.ndarray:
    """`model` (linear light) smeared down its columns by a Gaussian whose sigma is given per column (a blend,
    column by column, of the two nearest of `levels` whole blurs spaced evenly in log sigma), then across by
    sigma_h: the ripples move a reflection a little sideways too."""
    lo, hi = float(sigma_cols.min()), float(sigma_cols.max())
    if hi - lo < 1e-3:
        return hblur(vblur(model, lo), sigma_h)
    ls = np.linspace(np.log(lo), np.log(hi), levels)
    pos = (np.log(sigma_cols) - ls[0]) / (ls[1] - ls[0])
    out = np.zeros_like(model)
    for i in range(levels):
        wgt = np.clip(1 - np.abs(pos - i), 0, 1).astype(np.float32)
        cols = np.flatnonzero(wgt > 0)
        if not len(cols):
            continue
        a, b = cols.min(), cols.max() + 1
        out[:, a:b] += vblur(np.ascontiguousarray(model[:, a:b]), float(np.exp(ls[i]))) * wgt[None, a:b, None]
    return hblur(out, sigma_h)


def luma_steps(img: np.ndarray):
    """Mean absolute step of the luma from column to column and from row to row (sRGB levels)."""
    g = cv2.cvtColor(np.clip(img, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    return float(np.abs(np.diff(g, axis=1)).mean()), float(np.abs(np.diff(g, axis=0)).mean())


def fit_streak_h(model: np.ndarray, sigma_cols: np.ndarray, truth: np.ndarray, r_lo: int, foot: int):
    """The sideways sigma: the one that leaves the model, in his colours, as sharp from column to column as the
    real reflection is over the 300 rows above the foot. Returns (sigma, the tries as [sigma, model step], the
    real step)."""
    a, b = foot - 300, foot
    t = truth[a:b].astype(np.float32)
    real = luma_steps(t)[0]
    v = streak(model[a - 260 - r_lo:b + 260 - r_lo], sigma_cols, 0.0)[260:-260]
    tries = []
    for s in STREAK_H_TRIES:
        m = to_srgb(hblur(v, s))
        lut = fit_lut(m[::2, ::2].reshape(-1, 3) / 255.0, t[::2, ::2].reshape(-1, 3) / 255.0)
        tries.append([s, round(luma_steps(apply_lut(lut, m))[0], 4)])
    st = np.array(tries)
    order = np.argsort(st[:, 1])
    sigma = float(np.clip(np.interp(real, st[order, 1], st[order, 0]), STREAK_H_TRIES[0], STREAK_H_TRIES[-1]))
    return round(sigma, 2), tries, round(real, 4)



# The streak above is what the reflection is on average. His photograph is not that average: it is the mean of 68
# frames, each a mirror bent by that instant's ripples, and 68 are too few to smooth out (the flame-like edges, the
# crisp tips). So the picture that is drawn is made the way his was: 68 copies of the mirrored picture, each moved
# by its own smooth random field (down the columns by the measured streak's sigma, across by the sideways sigma),
# and their mean. The fields' reach down the rows (RIPPLE_ROWS tried) is the one that leaves the mean as sharp from
# row to row as the real reflection is above the foot. Two things are assumed, not measured: a ripple is
# RIPPLE_ASPECT times as wide as it is deep in the frame (water seen at a low angle), and each quarter-second
# frame is itself smeared by FRAME_SMEAR rows.
RIPPLE_ROWS = (20, 28, 36, 48, 64)
RIPPLE_ASPECT = 3
FRAME_SMEAR = 8.0
RIPPLE_SEED = 68


def _field(rng, h: int, w: int, lx: int, lr: int) -> np.ndarray:
    """A smooth random field, unit variance: white noise on a grid lx by lr px, enlarged (bicubic)."""
    gh, gw = h // lr + 4, w // lx + 4
    f = cv2.resize(rng.standard_normal((gh, gw)).astype(np.float32), (gw * lx, gh * lr), interpolation=cv2.INTER_CUBIC)
    oy, ox = int(rng.integers(0, lr)), int(rng.integers(0, lx))
    f = f[oy:oy + h, ox:ox + w]
    return f / f.std()


def ripple_mean(model: np.ndarray, sigma_cols: np.ndarray, sigma_h: float, ripple_rows: int, frames: int,
                seed: int = RIPPLE_SEED) -> np.ndarray:
    """The mean of `frames` copies of `model` (linear light), each seen through its own ripples."""
    rng = np.random.default_rng(seed)
    h, w = model.shape[:2]
    base = vblur(model, FRAME_SMEAR)
    sv = np.sqrt(np.maximum(sigma_cols.astype(np.float32) ** 2 - FRAME_SMEAR ** 2, 1.0))[None, :]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    acc = np.zeros_like(model)
    lx = ripple_rows * RIPPLE_ASPECT
    for _ in range(frames):
        v = _field(rng, h, w, lx, ripple_rows) * sv
        u = _field(rng, h, w, lx, ripple_rows) * sigma_h
        acc += cv2.remap(base, xx + u, yy + v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return acc / frames


def fit_ripple(model: np.ndarray, sigma_cols, sigma_h, tables, knots, truth, r_lo: int, foot: int, frames: int):
    """The ripples' reach down the rows: the try whose mean, in his colours, steps from row to row as the real
    reflection does over the 300 rows above the foot. Returns (rows, the tries as [rows, row step], the real step)."""
    a, b, pad = foot - 300, foot, 230
    real = luma_steps(truth[a:b].astype(np.float32))[1]
    slab = model[a - pad - r_lo:b + pad - r_lo]
    rows = np.arange(a - pad, b + pad)
    tries = []
    for lr in RIPPLE_ROWS:
        m = apply_colours(tables, knots, to_srgb(ripple_mean(slab, sigma_cols, sigma_h, lr, frames)), rows)
        tries.append([lr, round(luma_steps(m[pad:-pad])[1], 4)])
    st = np.array(tries, np.float64)
    order = np.argsort(st[:, 1])
    lr = float(np.clip(np.interp(real, st[order, 1], st[order, 0]), RIPPLE_ROWS[0], RIPPLE_ROWS[-1]))
    return int(round(lr / 2) * 2), tries, round(real, 4)


# --- the colours ------------------------------------------------------------------------------------------------


def _lut_corners(src: np.ndarray, n: int):
    """Trilinear corners of each colour (rows of src in 0..1) in an n-cubed table: (8 flat indices, 8 weights)."""
    p = np.clip(src, 0.0, 1.0) * (n - 1)
    i0 = np.minimum(p.astype(np.int32), n - 2)
    f = (p - i0).astype(np.float32)
    idx, wts = [], []
    for c in range(8):
        o = np.array([(c >> 2) & 1, (c >> 1) & 1, c & 1], np.int32)
        idx.append(((i0[:, 0] + o[0]) * n + (i0[:, 1] + o[1])) * n + (i0[:, 2] + o[2]))
        wts.append(np.prod(np.where(o == 1, f, 1 - f), axis=1))
    return np.stack(idx, 1), np.stack(wts, 1)


def fit_lut(src: np.ndarray, dst: np.ndarray, n: int = LUT_N, smooth: float = 0.02) -> np.ndarray:
    """An n x n x n x 3 colour table (sRGB values 0..1 in, 0..1 out, trilinear) taking src to dst in the least
    squares sense, with the second differences along each axis held down: where the data are thin the table
    runs on straight from where they are not, and it cannot go blocky."""
    m = n ** 3
    idx, wts = _lut_corners(src, n)
    ata = np.zeros((m, m), np.float64)
    atb = np.zeros((m, 3), np.float64)
    for a in range(8):
        for c in range(3):
            atb[:, c] += np.bincount(idx[:, a], wts[:, a] * dst[:, c], minlength=m)
        for b in range(8):
            ata += np.bincount(idx[:, a].astype(np.int64) * m + idx[:, b], wts[:, a] * wts[:, b],
                               minlength=m * m).reshape(m, m)
    ata /= len(src)
    atb /= len(src)
    g = np.arange(m).reshape(n, n, n)
    reg = np.zeros((m, m), np.float64)
    for axis in range(3):
        a = np.moveaxis(g, axis, 0)
        lo, mid, hi = a[:-2].ravel(), a[1:-1].ravel(), a[2:].ravel()
        for i, j, v in ((lo, lo, 1), (mid, mid, 4), (hi, hi, 1), (lo, mid, -2), (mid, lo, -2), (mid, hi, -2),
                        (hi, mid, -2), (lo, hi, 1), (hi, lo, 1)):
            np.add.at(reg, (i, j), v)
    sol = np.linalg.solve(ata + smooth * reg / m + 1e-9 * np.eye(m), atb)
    return sol.reshape(n, n, n, 3).astype(np.float32)


def apply_lut(lut: np.ndarray, img: np.ndarray) -> np.ndarray:
    """img: sRGB values 0..255 (float); returns the same, through the table."""
    n = lut.shape[0]
    shape = img.shape
    out = np.empty((img.size // 3, 3), np.float32)
    flat = lut.reshape(-1, 3)
    src = img.reshape(-1, 3) / 255.0
    for a in range(0, len(src), 1 << 20):
        idx, wts = _lut_corners(src[a:a + (1 << 20)], n)
        out[a:a + (1 << 20)] = (flat[idx] * wts[..., None]).sum(1)
    return (out * 255.0).reshape(shape)


COLOUR_KNOTS = (1500, 1880)  # and the foot: one table at each row, blended down the rows between
COLOUR_N = 11


def _lut_reg(n: int) -> np.ndarray:
    m = n ** 3
    g = np.arange(m).reshape(n, n, n)
    reg = np.zeros((m, m), np.float64)
    for axis in range(3):
        a = np.moveaxis(g, axis, 0)
        lo, mid, hi = a[:-2].ravel(), a[1:-1].ravel(), a[2:].ravel()
        for i, j, v in ((lo, lo, 1), (mid, mid, 4), (hi, hi, 1), (lo, mid, -2), (mid, lo, -2), (mid, hi, -2),
                        (hi, mid, -2), (lo, hi, 1), (hi, lo, 1)):
            np.add.at(reg, (i, j), v)
    return reg


def fit_colours(model: np.ndarray, truth: np.ndarray, r_lo: int, foot: int, n: int = COLOUR_N, smooth: float = 0.02):
    """The colour tables: one at each of COLOUR_KNOTS and one at the foot, each n x n x n x 3 (sRGB 0..1 in and
    out, trilinear), blended linearly down the rows between: his reflection deepens toward the foot, so one table
    for all rows is 14 levels RMS off where three are 10. Regressed from the streaked mirror (`model`, sRGB
    levels, rows r_lo..) to the photograph, second differences held down, neighbouring tables tied lightly so a
    colour seen at one depth only is carried to the others. Returns (tables, knots)."""
    knots = np.array([*COLOUR_KNOTS, foot], np.float64)
    k_n, m = len(knots), n ** 3
    rows = np.arange(COLOUR_KNOTS[0], foot, 3)
    src = model[rows - r_lo][:, ::3].reshape(-1, 3) / 255.0
    dst = truth[rows][:, ::3].reshape(-1, 3).astype(np.float32) / 255.0
    rr = np.repeat(rows, model[:, ::3].shape[1]).astype(np.float64)
    seg = np.clip(np.searchsorted(knots, rr, "right") - 1, 0, k_n - 2)
    f = ((rr - knots[seg]) / (knots[seg + 1] - knots[seg])).astype(np.float32)
    idx, wts = _lut_corners(src, n)
    big = k_n * m
    ata = np.zeros((big, big), np.float64)
    atb = np.zeros((big, 3), np.float64)
    for s in range(k_n - 1):
        pick = seg == s
        i2 = np.concatenate([idx[pick], idx[pick] + m], 1).astype(np.int64)
        w2 = np.concatenate([wts[pick] * (1 - f[pick])[:, None], wts[pick] * f[pick][:, None]], 1)
        loc = np.zeros((2 * m, 2 * m), np.float64)
        for a in range(16):
            for c in range(3):
                atb[s * m:(s + 2) * m, c] += np.bincount(i2[:, a], w2[:, a] * dst[pick, c], minlength=2 * m)
            for b in range(a, 16):
                v = np.bincount(i2[:, a] * (2 * m) + i2[:, b], w2[:, a] * w2[:, b], minlength=4 * m * m).reshape(2 * m, 2 * m)
                loc += v if a == b else v + v.T
        ata[s * m:(s + 2) * m, s * m:(s + 2) * m] += loc
    ata /= len(src)
    atb /= len(src)
    reg = _lut_reg(n)
    eye = np.arange(m)
    for s in range(k_n):
        ata[s * m:(s + 1) * m, s * m:(s + 1) * m] += smooth * reg / m
    for s in range(k_n - 1):
        a, b = s * m + eye, (s + 1) * m + eye
        ata[a, a] += 1e-4 / m
        ata[b, b] += 1e-4 / m
        ata[a, b] -= 1e-4 / m
        ata[b, a] -= 1e-4 / m
    sol = np.linalg.solve(ata + 1e-10 * np.eye(big), atb)
    return sol.reshape(k_n, n, n, n, 3).astype(np.float32), knots


def apply_colours(tables: np.ndarray, knots: np.ndarray, img: np.ndarray, rows: np.ndarray) -> np.ndarray:
    """img (sRGB levels, one row per entry of `rows`) through the tables: blended between the knots, the first
    table above them, the foot's table below (the colours are held below the foot, not carried further)."""
    pos = np.interp(rows, knots, np.arange(len(knots)))
    out = np.zeros_like(img, dtype=np.float32)
    for k in range(len(knots)):
        wgt = np.clip(1 - np.abs(pos - k), 0, 1).astype(np.float32)
        pick = np.flatnonzero(wgt > 0)
        if len(pick):
            a, b = pick.min(), pick.max() + 1
            out[a:b] += apply_lut(tables[k], img[a:b]) * wgt[a:b, None, None]
    return out


# --- the join at the photograph's foot --------------------------------------------------------------------------

JOIN_FIT_ROWS = 4  # the photograph's last rows the difference's slope is read from
JOIN_SLOPE_ACROSS = 6.0  # px: that slope is smoothed across by this (four rows are few)
JOIN_SPLIT = 40.0  # px: the difference's broad part (a Gaussian this wide across) and its fine part
JOIN_FINE = 45.0  # rows: the fine part is let go over about one streak's length
JOIN_BROAD = 140.0  # rows: the broad part over a few
JOIN_SLOPE = 15.0  # rows: the difference's slope down the rows is carried this far


def join(truth_tail: np.ndarray, model_tail: np.ndarray, model_below: np.ndarray):
    """The continuation: the model's rows from the foot down, plus the difference between the photograph and the
    model at the photograph's last row, carried on with the slope that difference has down the last JOIN_FIT_ROWS
    rows (a line fitted down each column), and let go smoothly downward. All in sRGB levels, float. The first
    computed row is therefore the photograph's last row plus one row's change."""
    k = truth_tail.shape[0]
    d = truth_tail.astype(np.float32) - model_tail
    t = np.arange(k, dtype=np.float32)
    tm = t.mean()
    e1 = ((t - tm)[:, None, None] * d).sum(0) / ((t - tm) ** 2).sum()
    e1 = np.clip(hblur(e1[None], JOIN_SLOPE_ACROSS)[0], -0.8, 0.8)
    e0 = d[-1]
    broad = hblur(e0[None], JOIN_SPLIT)[0]
    fine = e0 - broad
    dd = np.arange(1, model_below.shape[0] + 1, dtype=np.float32)  # rows below the photograph's last
    wf = np.exp(-0.5 * (dd / JOIN_FINE) ** 2)[:, None, None]
    wb = np.exp(-0.5 * (dd / JOIN_BROAD) ** 2)[:, None, None]
    ws = (dd * np.exp(-dd / JOIN_SLOPE))[:, None, None] * wf
    out = model_below + fine[None] * wf + broad[None] * wb + e1[None] * ws
    rms = lambda a: round(float(np.sqrt(np.mean(a ** 2))), 2)
    return out, {"slope_rows": k, "difference_rms": rms(e0), "broad_rms": rms(broad), "fine_rms": rms(fine),
                 "slope_rms_per_row": round(float(np.sqrt(np.mean(e1 ** 2))), 3),
                 "split_px": JOIN_SPLIT, "fine_let_go_rows": JOIN_FINE, "broad_let_go_rows": JOIN_BROAD,
                 "slope_carried_rows": JOIN_SLOPE}


# --- the shoreline ----------------------------------------------------------------------------------------------

SHORE_ROWS = (1316, 1392)  # the rows the shoreline is looked for in


def shoreline(out_dir: Path, pic: np.ndarray, band_top: int, frames: int) -> np.ndarray:
    """The first row of water in each column. Two things say water: the 68 frames differ there (their standard
    deviation, frame to frame), and the finished photograph has no fine detail there. The log of their ratio steps
    up at the shore; the shoreline is the path across the columns that follows the strongest step (a least-cost
    path: it may move up to three rows between neighbouring columns, each row moved is paid for). Where the far
    water is too calm for the frames to differ (the far left) it settles on the next step down, in the water."""
    w = pic.shape[1]
    lo, hi = SHORE_ROWS
    s1 = s2 = None
    for i in range(1, frames + 1):
        with Image.open(out_dir / "water" / f"{i:02d}.avif") as im:
            g = cv2.cvtColor(np.asarray(im.convert("RGB")), cv2.COLOR_RGB2GRAY).astype(np.float32)[:hi + 40 - band_top]
        s1 = g if s1 is None else s1 + g
        s2 = g * g if s2 is None else s2 + g * g
    std = np.sqrt(np.maximum(s2 / frames - (s1 / frames) ** 2, 0))
    lum = cv2.cvtColor(pic[band_top - 10:hi + 40], cv2.COLOR_RGB2GRAY).astype(np.float32)
    det = cv2.blur(np.abs(lum - cv2.GaussianBlur(lum, (0, 0), 2.0)), (5, 3))[10:]
    f = np.log(0.25 + cv2.blur(std, (5, 3)) / (det + 1.0))
    k = 5
    c = np.cumsum(np.vstack([np.zeros((1, w), np.float32), f]), 0)
    ys = np.arange(lo - band_top, hi - band_top)
    cost = -np.stack([(c[y + k] - c[y]) / k - (c[y] - c[y - k]) / k for y in ys])
    n, jump, pay = len(ys), 3, 0.25
    acc = cost[:, 0].copy()
    back = np.zeros((n, w), np.int8)
    for x in range(1, w):
        best, arg = acc.copy(), np.zeros(n, np.int8)
        for j in range(1, jump + 1):
            up = np.full(n, np.inf)
            up[j:] = acc[:-j] + pay * j
            dn = np.full(n, np.inf)
            dn[:-j] = acc[j:] + pay * j
            m = up < best
            best[m], arg[m] = up[m], -j
            m = dn < best
            best[m], arg[m] = dn[m], j
        back[:, x] = arg
        acc = best + cost[:, x]
    path = np.zeros(w, np.int32)
    i = int(acc.argmin())
    for x in range(w - 1, -1, -1):
        path[x] = i
        i += back[i, x]
    return ys[path] + band_top


def shore_polyline(shore: np.ndarray, step: int = SHORE_STEP) -> list:
    """One row every `step` columns from column 0 to the width: the lowest shoreline within half a step either
    side, so no land lies below the line drawn through them."""
    w = len(shore)
    return [int(shore[max(0, x - step // 2):min(w, x + step // 2 + 1)].max()) for x in range(0, w + 1, step)]


# --- checks -----------------------------------------------------------------------------------------------------

FOOT_BLOCK = 150
FOOT_PASS = 1.5


def foot_check(img: np.ndarray, foot_i: int) -> dict:
    """Across the foot (image row foot_i is the first computed row): the mean absolute step from row to row, column
    block by column block, against the photograph's own over the 40 rows above (`ratio`). Beside it, the same
    ratio for the photograph's own last pair of rows (where its water has a slope at the foot, its own rows step
    more than its 40-row typical too), and the steepest of the eight pairs below, so a step hiding a row or two
    down is seen."""
    f = img.astype(np.float32)
    w = f.shape[1]
    own = np.abs(np.diff(f[foot_i - 41:foot_i], axis=0)).mean(axis=(0, 2))
    across = np.abs(f[foot_i] - f[foot_i - 1]).mean(axis=1)
    last = np.abs(f[foot_i - 1] - f[foot_i - 2]).mean(axis=1)
    below = np.abs(np.diff(f[foot_i:foot_i + 9], axis=0)).mean(axis=2).max(axis=0)
    blocks = [(x, min(w, x + FOOT_BLOCK)) for x in range(0, w, FOOT_BLOCK)]
    per_block = lambda v: np.array([v[a:b].mean() for a, b in blocks])
    o = per_block(own)
    ratio, ratio_last, ratio_below = per_block(across) / o, per_block(last) / o, per_block(below) / o
    # the encoder works in blocks 8 rows deep and the foot is on one of their edges: the same ratio at the
    # photograph's own block edges above the foot says what the encoding alone does
    edges = np.stack([per_block(np.abs(f[foot_i - 8 * k] - f[foot_i - 8 * k - 1]).mean(axis=1)) / o for k in range(1, 5)])
    over = [{"x": blocks[i][0], "ratio": round(float(ratio[i]), 2), "photograph_last_pair_ratio": round(float(ratio_last[i]), 2),
             "own_step": round(float(o[i]), 3), "across_step": round(float(ratio[i] * o[i]), 3)}
            for i in np.flatnonzero(ratio > FOOT_PASS)]
    return {"block_px": FOOT_BLOCK, "blocks": len(blocks), "own_step_mean": round(float(own.mean()), 3),
            "across_step_mean": round(float(across.mean()), 3), "ratio_median": round(float(np.median(ratio)), 3),
            "ratio_max": round(float(ratio.max()), 3), "photograph_last_pair_ratio_max": round(float(ratio_last.max()), 3),
            "photograph_rows_8_16_24_32_above": {"ratio_median": round(float(np.median(edges)), 3),
                                                 "ratio_max": round(float(edges.max()), 3),
                                                 "blocks_over": int((edges > FOOT_PASS).sum()), "of": int(edges.size)},
            "below_ratio_max": round(float(ratio_below.max()), 3), "pass_mark": FOOT_PASS,
            "blocks_over": over, "pass": bool(ratio.max() <= FOOT_PASS)}


# --- the whole measurement and the image ------------------------------------------------------------------------

SCAN_SIGMA = 32.0  # the streak used while the axes are scanned (before the streak itself is fitted)
TOWER_WINDOW = (1740, 2010, 1930)  # x0, x1, r0 of the tower's scan (down to the foot): the spire and the gables
HILL_CHURCH_WINDOW = (3150, 3600, 1950)  # the church on the hill and the house at the frame's edge
# Things the mirror is checked on, in picture px: (name, layer, x0, x1, y0, y1). Each is found again in the real
# reflection by moving its layer's axis in the drawn model; what is left is stored in reflection rows.
FEATURES = [
    ("tower: spire's base and the gables' eaves", "tower", 1760, 1990, 400, 700),
    ("tower: clock, belfry and shaft", "tower", 1760, 1990, 600, 900),
    ("church on the hill: wall and eave", "near", 3240, 3600, 150, 560),
    ("roof line: the nave", "near", 1440, 1790, 770, 930),
    ("roof line: the hotel", "near", 1050, 1460, 850, 1010),
    ("roof line: the white house", "near", 2230, 2620, 840, 1020),
    ("roof line: the houses at the right", "near", 2900, 3420, 690, 900),
    ("bright house fronts", "near", 2240, 2800, 1000, 1230),
    ("the ferry", "near", 1520, 2010, 1170, 1335),
    ("mountain: left", "far", 150, 900, 400, 700),
    ("mountain: centre", "far", 950, 1700, 400, 700),
    ("mountain: right of the tower", "far", 2050, 2800, 400, 700),
    ("mountain: low, left", "far", 100, 900, 750, 1050),
]


def bump_near_field(field: dict, x0, x1, r0, r1, d: float) -> None:
    """Move the near field by d rows inside a window of the reflection, easing to nothing 200 px and 130 rows out."""
    g = np.asarray(field["rows"], np.float64)
    gx = field["x0"] + field["dx"] * np.arange(g.shape[1])
    gr = field["r0"] + field["dr"] * np.arange(g.shape[0])
    ramp = lambda v, a, b, e: np.clip(np.minimum(v - a, b - v) / e + 1, 0, 1)
    wx, wr = ramp(gx, x0, x1, 200.0), ramp(gr, r0, r1, 130.0)
    field["rows"] = np.round(g + d * wr[:, None] * wx[None, :], 2).tolist()


def single_axis_fit(blocks: np.ndarray):
    """What one axis and one scale make of all the blocks together: r = axis + scale (axis - y). For the record."""
    g = blocks[(blocks[:, 2] > 0.85) & (np.abs(blocks[:, 3]) < SEARCH_Y - 2)]
    r = g[:, 0]
    y = 2 * A_NOMINAL - r - g[:, 3]
    p = np.polyfit(y, r, 1)
    scale = -p[0]
    return round(float(p[1] / (1 + scale)), 2), round(float(scale), 4), int(len(g))


def measure_mirror(pic: np.ndarray, foot: int, say=print):
    w = pic.shape[1]
    tower, near = near_masks(pic)
    blocks = block_match(pic, foot)
    xv, yv, dx_rms, dx_n = fit_far_point(blocks)
    axis, share = classify_blocks(blocks, near, yv)
    a0, slope, far_rms, far_n = fit_far_axis(blocks, axis, share, w)
    field = fit_near_field(blocks, axis, share, w, foot)
    say(f"mirror: far point ({xv:.0f}, {yv:.0f}), sideways RMS {dx_rms:.2f} px over {dx_n} blocks; "
        f"far axis {a0:.2f} at mid, {slope * 1000:.2f} rows per 1000 px, RMS {far_rms:.2f} rows over {far_n} blocks; "
        f"near axis median {field['median']} over {field['blocks']} blocks")
    scene = Scene(pic, tower, near)
    geo = {"far_point": (xv, yv), "far_axis": (a0, slope), "near_field": field, "tower_axis": float(field["median"])}
    x0, x1, r0 = TOWER_WINDOW
    for step in (2, 1):
        d, c = axis_scan(scene, geo, pic, (x0, x1, r0, foot), "tower", SCAN_SIGMA, span=8 * step, step=step)
        geo["tower_axis"] += d
    say(f"mirror: tower axis {geo['tower_axis']:.2f} (correlation {c:.3f})")
    if c < 0.8 or far_n < 60 or field["blocks"] < 60:
        raise SystemExit("the mirror was not found (tower correlation %.2f, %d far blocks, %d near): is this the photograph "
                         "NEAR_PRIOR and TOWER_PRIOR were traced on?" % (c, far_n, field["blocks"]))
    x0, x1, r0 = HILL_CHURCH_WINDOW
    d, c = axis_scan(scene, geo, pic, (x0, x1, r0, foot), "near", SCAN_SIGMA)
    bump_near_field(field, x0, x1, r0, foot + 400, d)
    say(f"mirror: church on the hill moved {d:+.2f} rows (correlation {c:.3f})")
    feats = []
    for name, layer, fx0, fx1, fy0, fy1 in FEATURES:
        xm, ym = (fx0 + fx1) / 2, (fy0 + fy1) / 2
        ax = geo["tower_axis"] if layer == "tower" else a0 + slope * (xm - w / 2)
        if layer == "near":
            ax = float(near_axis_at(field, np.array([[xm]]), np.array([[2 * A_NOMINAL - ym]]))[0, 0])
        ra, rb = int(refl_row(ax, fy1, yv)), int(refl_row(ax, fy0, yv))
        ra, rb = max(ra, A_NOMINAL + 40), min(rb, foot)
        d, c = axis_scan(scene, geo, pic, (fx0, fx1, ra, rb), layer, SCAN_SIGMA)
        found = abs(d) < 15.5 and c > 0.6
        feats.append({"name": name, "layer": layer, "x": [fx0, fx1], "picture_rows": [fy0, fy1],
                      "reflection_rows": [ra, rb], "model_axis": round(ax, 2), "found": bool(found),
                      "axis": round(ax + d, 2) if found else None,
                      "off_rows": round(2 * d, 1) if found else None, "correlation": round(c, 3)})
        say(f"  {name}: {'%+.1f rows' % (2 * d) if found else 'not found'} (correlation {c:.3f})")
    one_axis, one_scale, one_n = single_axis_fit(blocks)
    d_at_foot = foot - a0
    record = {
        "model": "each thing folds about its own waterline (axis), along lines through one far point: picture row "
                 "y = a - t / (1 + 2 t / (a - far_point_y)) for reflection row r = a + t, and picture column "
                 "x = far_point_x + (x_r - far_point_x) (y - far_point_y) / (r - far_point_y)",
        "far_point": [round(xv, 1), round(yv, 0)],
        "far_point_fit": {"sideways_rms_px": round(dx_rms, 3), "blocks": dx_n},
        "far_axis": {"row_at_mid_column": round(a0, 2), "rows_per_px": round(slope, 6), "rms_rows": round(far_rms, 2),
                     "blocks": far_n, "row_at_left": round(a0 - slope * w / 2, 2), "row_at_right": round(a0 + slope * w / 2, 2)},
        "horizon_note": "the far axis is where the mountain folds, not the water's horizon: a thing at infinity folds "
                        "about the horizon, the mountain is nearer, so the horizon lies at or a little above the far "
                        "axis. It was not measured.",
        "tower_axis": round(geo["tower_axis"], 2),
        "near_axis_median": field["median"],
        "near_field": field,
        "stretch_at_foot": round(float(1 + 2 * d_at_foot / (a0 - yv)), 5),
        "one_axis_one_scale": {"axis": one_axis, "scale": one_scale, "blocks": one_n,
                               "note": "what a single fit makes of far and near things together; not used"},
        "blocks": {"size": [BLOCK_W, BLOCK_H], "step": [BLOCK_DX, BLOCK_DY], "count": int(len(blocks)),
                   "correlation_median": round(float(np.median(blocks[:, 2])), 3)},
        "features": feats,
    }
    return scene, geo, record


def runout_rows(geo: dict, scene: Scene, foot: int) -> np.ndarray:
    """Per column, the reflection row at which the picture's top row is reached (by the near thing where one
    touches the top of the frame, else by the far picture)."""
    xv, yv = geo["far_point"]
    x = np.arange(scene.w, dtype=np.float64)
    a0, slope = geo["far_axis"]
    out = refl_row(a0 + slope * (x - scene.w / 2), 0.0, yv)
    top = scene.a_near[0] > 0.5
    if top.any():
        a = near_axis_at(geo["near_field"], x[None, :].astype(np.float32), np.full((1, scene.w), foot + 300.0, np.float32))[0]
        out[top] = refl_row(a[top].astype(np.float64), 0.0, yv)
    return out


def build(out_dir: Path, say=print):
    manifest = json.loads((out_dir / "manifest.json").read_text())
    band_top, frames = manifest["band_top"], manifest["frames"]
    with Image.open(out_dir / "final.avif") as im:
        pic = np.asarray(im.convert("RGB"))
    foot, w = pic.shape[0], pic.shape[1]
    if (w, foot) != (manifest["width"], manifest["height"]):
        raise SystemExit(f"final.avif is {w} x {foot}, the manifest says {manifest['width']} x {manifest['height']}")
    truth = pic.astype(np.float32)

    scene, geo, mirror = measure_mirror(pic, foot, say)
    run = runout_rows(geo, scene, foot)
    complete = int(np.ceil(run.max()))
    mirror["runout"] = {"first_column_out": round(float(run.min()), 1), "last_column_out": round(float(run.max()), 1),
                        "complete": complete}
    end = complete + TAIL_ROWS
    r_lo = A_NOMINAL - 45
    pad = int(3 * STREAK_CLAMP[1]) + 8
    raw = render(scene, geo, r_lo, end + pad)

    st = fit_streak(raw, pic, r_lo, foot)
    sig = streak_sigma(st, w)
    sigma_h, h_tries, h_real = fit_streak_h(raw, sig, pic, r_lo, foot)
    st.update({"sigma_at_left": round(float(sig[0]), 2), "sigma_at_right": round(float(sig[-1]), 2),
               "across_sigma_px": sigma_h, "across_tries": h_tries, "real_column_step": h_real,
               "drawn": "sigma per column from the plane at its middle row (clamped to %g..%g); the slope down "
                        "the rows is stored, not drawn; held below the foot" % STREAK_CLAMP})
    say(f"streak: sigma {st['sigma_mid']} rows at mid ({st['sigma_at_left']} left, {st['sigma_at_right']} right), "
        f"{st['per_row'] * 100:+.2f} rows per 100 rows down, scatter {st['rms_rows']} over {st['cells']} cells; "
        f"across {sigma_h} px")
    rows = np.arange(r_lo, end)
    rms = lambda a: round(float(np.sqrt(np.mean(a ** 2))), 2)
    mean = to_srgb(streak(raw, sig, sigma_h))[:end - r_lo]
    tables, knots = fit_colours(mean, pic, r_lo, foot)
    mean = apply_colours(tables, knots, mean, rows)
    fit_rows = slice(COLOUR_KNOTS[0], foot)
    err = mean[COLOUR_KNOTS[0] - r_lo:foot - r_lo] - truth[fit_rows]
    colour = {"tables": "%d of %d^3 nodes, trilinear, blended down the rows between the knots; held below the foot" % (len(knots), COLOUR_N),
              "knots": [int(k) for k in knots], "fitted_rows": [COLOUR_KNOTS[0], foot],
              "fitted_on": "the streaked mirror (the average), not the rippled mean that is drawn",
              "residual_rms_levels": rms(err), "residual_mean_abs_levels": round(float(np.abs(err).mean()), 2),
              "residual_rms_last_300_rows": rms(err[-300:]),
              "residual_rms_by_100_rows": [[int(COLOUR_KNOTS[0] + i), rms(err[i:i + 100])] for i in range(0, len(err) - 50, 100)],
              "residual_note": "sRGB levels of 255, over all three channels; it is mostly the 68 frames' own "
                               "unevenness (a mean of 68 rippled mirrors is not yet a smooth streak) and the mirror's "
                               "error on near things"}
    say(f"colours: residual {colour['residual_rms_levels']} levels RMS over rows {COLOUR_KNOTS[0]}..{foot}, "
        f"{colour['residual_rms_last_300_rows']} over the last 300")
    del mean

    ripple_rows, r_tries, r_real = fit_ripple(raw, sig, sigma_h, tables, knots, pic, r_lo, foot, frames)
    model = apply_colours(tables, knots, to_srgb(ripple_mean(raw, sig, sigma_h, ripple_rows, frames))[:end - r_lo], rows)
    del raw
    err = model[COLOUR_KNOTS[0] - r_lo:foot - r_lo] - truth[fit_rows]
    drawn_steps = luma_steps(model[foot - 300 - r_lo:foot - r_lo])
    real_steps = luma_steps(truth[foot - 300:foot])
    st["ripples"] = {"frames": frames, "rows": ripple_rows, "px": ripple_rows * RIPPLE_ASPECT, "aspect_assumed": RIPPLE_ASPECT,
                     "frame_smear_rows_assumed": FRAME_SMEAR, "tries": r_tries, "real_row_step": r_real, "seed": RIPPLE_SEED,
                     "drawn_steps_last_300_rows": {"column": round(drawn_steps[0], 3), "row": round(drawn_steps[1], 3)},
                     "real_steps_last_300_rows": {"column": round(real_steps[0], 3), "row": round(real_steps[1], 3)},
                     "residual_rms_levels": rms(err), "residual_rms_last_300_rows": rms(err[-300:]),
                     "note": "the drawn model: its ripples are not his, so it is further from his reflection pixel "
                             "for pixel than the average is, and like it in kind"}
    say(f"ripples: {ripple_rows} rows by {ripple_rows * RIPPLE_ASPECT} px; drawn model {st['ripples']['residual_rms_levels']} levels RMS "
        f"from the real reflection ({st['ripples']['residual_rms_last_300_rows']} over the last 300); steps drawn {drawn_steps}, real {real_steps}")

    k = JOIN_FIT_ROWS
    below, join_rec = join(truth[foot - k:foot], model[foot - k - r_lo:foot - r_lo], model[foot - r_lo:])
    cont = np.clip(np.rint(below), 0, 255).astype(np.uint8)
    img = np.concatenate([pic[band_top:], cont], 0)
    foot_i = foot - band_top
    if not np.array_equal(img[:foot_i], pic[band_top:foot]):
        raise SystemExit("the photograph's own rows were changed")

    shore = shoreline(out_dir, pic, band_top, frames)
    return {"pic": pic, "img": img, "model": model, "r_lo": r_lo, "band_top": band_top, "foot": foot,
            "complete": complete, "mirror": mirror, "streak": st, "colour": colour, "join": join_rec,
            "shore": shore, "manifest": manifest}


def save_avif(arr: np.ndarray, path: Path) -> int:
    Image.fromarray(arr).save(path, "AVIF", quality=Q_REFLECT, speed=AVIF_SPEED, subsampling="4:2:0")
    return path.stat().st_size


def write(out_dir: Path, b: dict, say=print) -> dict:
    img, band_top, foot = b["img"], b["band_top"], b["foot"]
    foot_i = foot - band_top
    size = save_avif(img, out_dir / "reflect.avif")
    with Image.open(out_dir / "reflect.avif") as im:
        dec = np.asarray(im.convert("RGB"))
    diff = np.abs(dec[:foot_i].astype(np.int16) - img[:foot_i].astype(np.int16))
    checks = {
        "photograph_rows_before_encoding": "identical to final.avif's decode (array equality)",
        "photograph_rows_after_encoding": {"quality": Q_REFLECT, "mean_abs_levels": round(float(diff.mean()), 3),
                                           "p99_levels": int(np.percentile(diff, 99)), "max_levels": int(diff.max()),
                                           "note": "AVIF is lossy: this is the second encoding's own error against final.avif's decode"},
        "foot_step_before_encoding": foot_check(img, foot_i),
        "foot_step_after_encoding": foot_check(dec, foot_i),
    }
    rec = {
        "$comment": "Written by pipeline/high_places_reflect.py; do not edit by hand.",
        "version": VERSION, "url": URL, "file": "reflect.avif", "width": int(img.shape[1]), "height": int(img.shape[0]),
        "top": band_top, "foot": foot, "foot_row_in_image": foot_i, "complete": b["complete"],
        "complete_row_in_image": b["complete"] - band_top, "tail_rows": TAIL_ROWS,
        "rows": "every row number here is a row of the 3600 x 2264 photograph unless it says 'in image'; image row = row - top",
        "mirror": b["mirror"],
        "shore": {"step": SHORE_STEP, "rows": shore_polyline(b["shore"]),
                  "note": "first row of water at columns 0, step, 2 step, ... (the lowest within half a step either "
                          "side). By eye on the overlay it keeps to the water's side: within a few rows of the quays' "
                          "and the hull's foot in most columns, up to about 20 rows into the water where a dark band "
                          "lies under a quay, and 25 to 30 rows in left of column 270, where the far water is too calm "
                          "for the frames to differ (the far shore itself meets the water near row 1331)."},
        "streak": b["streak"], "colour": b["colour"], "join": b["join"], "checks": checks,
        "bytes": {"reflect.avif": size},
    }
    (out_dir / "reflect.json").write_text(json.dumps(rec, indent=1) + "\n")
    say(f"wrote reflect.avif ({img.shape[1]} x {img.shape[0]}, {size} bytes) and reflect.json to {out_dir}")
    return rec


def print_ts(m: dict) -> None:
    mi, st = m["mirror"], m["streak"]
    print("// Printed by `pipeline/high_places_reflect.py --print-ts`; rows are rows of the 3600 x 2264 photograph.")
    print("export const REFLECT = {\n"
          f"  base: '{m['url']}',\n  v: '{m['version']}',\n  file: '{m['file']}',\n"
          f"  w: {m['width']},\n  h: {m['height']},\n"
          f"  top: {m['top']}, // the photograph's row at the image's row 0\n"
          f"  foot: {m['foot']}, // the photograph ends; the computed reflection begins (image row {m['foot_row_in_image']})\n"
          f"  complete: {m['complete']}, // the mirrored picture has run out in every column (image row {m['complete_row_in_image']})\n"
          f"  tail: {m['tail_rows']}, // rows after that: the last colours carried on\n"
          f"  farPoint: {json.dumps(mi['far_point'])}, // the fold's lines run through it\n"
          f"  farAxis: [{mi['far_axis']['row_at_mid_column']}, {mi['far_axis']['rows_per_px']}], // mountain: row at column w / 2, rows per px\n"
          f"  towerAxis: {mi['tower_axis']},\n  nearAxis: {mi['near_axis_median']}, // the village's median\n"
          f"  stretchAtFoot: {mi['stretch_at_foot']}, // at the foot: rows below the far axis over the picture's rows above it\n"
          f"  streak: [{st['sigma_mid']}, {st['per_px']}, {st['across_sigma_px']}], // sigma (rows) at column w / 2, per px across, sideways sigma (px)\n"
          f"  shoreStep: {m['shore']['step']},\n  shore: {json.dumps(m['shore']['rows'])},\n"
          "} as const;")


# --- what to look at --------------------------------------------------------------------------------------------


def evidence(folder: Path, b: dict, rec: dict, out_dir: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    with Image.open(out_dir / "reflect.avif") as im:
        dec = np.asarray(im.convert("RGB"))
    pic, model, r_lo, foot, top = b["pic"], b["model"], b["r_lo"], b["foot"], b["band_top"]
    foot_i = foot - top
    whole = dec[foot_i - 500:]
    Image.fromarray(whole).save(folder / "a-last-500-rows-and-continuation.png")
    small = (round(whole.shape[1] * 0.5556), round(whole.shape[0] * 0.5556))
    Image.fromarray(whole).resize(small, Image.Resampling.LANCZOS).save(folder / "a-last-500-rows-and-continuation-0.5556.png")
    for name, x0 in (("tower", 1325), ("hillside", 300), ("right-edge", 2400)):
        Image.fromarray(dec[foot_i - 400:foot_i + 400, x0:x0 + 1200]).save(folder / f"b-foot-{name}-1200x800.png")
    a = A_NOMINAL
    pred = np.clip(np.rint(model[a - r_lo:foot - r_lo]), 0, 255).astype(np.uint8)
    gap = np.zeros((foot - a, 12, 3), np.uint8)
    side = np.concatenate([pic[a:foot], gap, pred], 1)
    Image.fromarray(side).save(folder / "c-real-left-model-right-rows-1345-2264.png")
    Image.fromarray(side).resize((side.shape[1] // 3, side.shape[0] // 3), Image.Resampling.LANCZOS).save(
        folder / "c-real-left-model-right-third-size.png")
    for name, x0 in (("tower", 1500), ("hillside", 300), ("right-edge", 2700)):
        gap = np.zeros((foot - a, 8, 3), np.uint8)
        Image.fromarray(np.concatenate([pic[a:foot, x0:x0 + 900], gap, pred[:, x0:x0 + 900]], 1)).save(
            folder / f"c-real-left-model-right-{name}.png")
    line = pic[1296:1420].copy()
    xs = np.arange(0, pic.shape[1] + 1, rec["shore"]["step"])
    full = np.interp(np.arange(pic.shape[1]), xs, rec["shore"]["rows"])
    for x in range(pic.shape[1]):
        y = int(round(full[x])) - 1296
        if 0 <= y < line.shape[0]:
            line[y, x] = (255, 0, 255)
    Image.fromarray(line).save(folder / "d-shoreline-rows-1296-1420.png")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out", type=Path, default=OUT_DIR, help="the folder high_places_still.py wrote")
    ap.add_argument("--print-ts", action="store_true", help="print the constants for the page's module")
    ap.add_argument("--evidence", type=Path, help="also write the pictures to look at into this folder")
    ap.add_argument("--from-json", action="store_true", help="with --print-ts: print from reflect.json, compute nothing")
    args = ap.parse_args(argv)
    if args.from_json:
        print_ts(json.loads((args.out / "reflect.json").read_text()))
        return 0
    b = build(args.out)
    rec = write(args.out, b)
    print(json.dumps({"checks": rec["checks"], "runout": rec["mirror"]["runout"]}, indent=1))
    if args.evidence:
        evidence(args.evidence, b, rec, args.out)
        print(f"evidence in {args.evidence}")
    if args.print_ts:
        print_ts(rec)
    return 0


if __name__ == "__main__":
    sys.exit(main())
