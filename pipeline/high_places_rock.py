"""The rock, drawn: an engraving of Jack's Meteora photograph as pen strokes (High places room, piece 5).

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.high_places_rock pipeline/run.sh [--preview DIR]`.
Needs NumPy, Pillow and OpenCV from the pipeline's venv (nothing else). It reads one photograph from the
archive (DSC_7832, 4 May 2025) and writes two files under site/src/atmosphere/records/generated/high-places/:

- rock.json   what the page needs at once: the sheet's size, the three colours sampled from the photograph
              (ground, ink, roof red), the outline and the far ridges as SVG paths (in the page's markup, so
              the stage is never empty), the kinds of stroke with their counts, the pens, the checks.
- rock.bin    every other stroke, in drawing order (see `encode`): about 125 KB.

It touches no content file, so it needs no pipeline lock. Nothing here is invented: every stroke is placed
by the photograph's own pixels. The hand-set things are which photograph, the box the buildings stand in
(BUILT), a rough line along the near rock's edge (NEAR_EDGE), and the numbers that say how a pen behaves
(widths, spacings, lengths, the tone curve).

How the strokes are made:

1. Outline (on the sheet from the first frame, with the far ridges). The sky and the far ridges are the
   cool, light part of the frame joined to its top; the boundary of everything else is the skyline of rock,
   roofs and cypresses, traced to a fraction of a pixel (over the buildings with a finer pen, its straight
   runs made straight and its corners square). The near rock at the lower right is found by GrabCut from a
   rough line along its edge (NEAR_EDGE, by eye); its edge against the lit wall is the second outline.
   The far ridges are the two or three strongest tonal steps inside the haze, each followed as one thin line.
2. Structure. Cracks and the narrow water streaks are dark lines: the ridge of the image's second derivative
   across them, followed along its own direction from the strongest point outwards while it lasts (so each
   is one long stroke, not a chain of pixels). The edges of shaded faces are followed the same way along the
   gradient's crest. Only long, strong, calm ones are kept (a line that shivers or curls is dropped); in the
   deep shade they are looked for again with the shadows lifted. The beds are the same thing lying across
   the wall. Where lit stone meets leaves, the stone's edge is drawn too (the boulders at the foot).
3. Hatching. The grain down the wall (the streaks) is measured as a direction field: the direction of
   least change in a window, averaged over the places where the rock shows edges that run that way. The tone
   of the photograph says how much ink a place wants (`tone_of`: lit faces none, a streak on a lit face a
   little, shade more; in deep shade the tone is taken part way towards the shade's own range, so a dark mass
   keeps its form). Lines are laid along the streak field, evenly spaced at the distance that gives that ink
   (Jobard and Lefer's evenly spaced streamlines, the spacing varying over the sheet), then cut into pen
   strokes. Nothing piles up: a line stops where the next would touch it, and no two lie closer than
   PEN / INK_MAX. Beyond that spacing, deeper shade is carried by a heavier pen (up to HEAVY), not by more
   lines. (A second set along the beds can be switched on with CROSS_INK; it made a mesh, and is off.)
4. Scrub. Where the frame is green, short broken marks along the leaves' own edges, closer in shade.
5. The buildings (`buildings`): the tiles' patches outlined as straight-sided polygons in the tiles' red, with
   their hips and ridges; each lit face of stonework outlined in ink; windows as ticks; stone in shade and the
   cypresses hatched upright.

Order: from the foot of the frame upwards (a stroke's lowest point, with a slow unevenness so the front is not
a ruled line), structure a little ahead of hatching, then the buildings from left to right and the roofs last.

Checks printed and stored: counts and ink length by kind, the file sizes, the ink the hatching lays in each
band of tone (density carries tone).
"""

import argparse
import collections
import json
import math
import struct
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from . import paths

Image.MAX_IMAGE_PIXELS = None

SOURCE = "By Location/2025 Abroad/Greece - Athens and Meteora/2025-05-04/DSC_7832__0C6BB785-8D57-481E-9C9A-4F0AAC5951DE.jpg"
PHOTO_ID = "athens-meteora-20250504-007"
FRAME = "DSC_7832"
OUT_DIR = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "high-places"

W = 1104  # the working width, px: a third of the photograph's; every length below is in these px
FINE = 2  # the skyline and the buildings are read at FINE x W
UNIT = 8192  # stored coordinates: UNIT to the sheet's width

# The box the buildings and their garden stand in (working px): everything inside it that is not sky is drawn
# by `buildings`, and the rock's hatching keeps out. Corners clockwise from the top left; the top is the sky.
BUILT = [(338, 380), (912, 380), (912, 492), (742, 500), (724, 512), (716, 540), (640, 548), (540, 532), (470, 520), (392, 514), (338, 502)]

KINDS = ["outline", "structure", "bed", "hatch", "cross", "scrub", "ridge", "building", "roof"]
FIRST = ("outline", "ridge")  # on the sheet from the first frame: in the page's markup, not in rock.bin
K = {k: i for i, k in enumerate(KINDS)}

# What a pen does (working px).
PEN = 0.74  # the hatching line's width as the tone sums count it
INK_MAX = 0.34  # the most ink one set of hatching lays
CROSS_FROM = 0.30  # tone beyond this goes to the second set
CROSS_INK = 0.0  # how much of that the second set lays (0: none; the deep shade is carried by heavier lines)
HEAVY = 1.6  # the pen's width in the deepest shade, against 1 at the darkest spacing alone
FINE_OUTLINE = 0.62  # the skyline's pen over the buildings, against 1 over the rock
LSD_SCALE = 0.5  # the photograph is reduced by this before the buildings' straight lines are looked for
INK_MIN = 0.055  # less than this and the paper is left open
WHITE_PCT = 70  # the land's lightness at this percentile and above is a lit face: open paper
SHADE_LIFT = 0.6  # how far the deep shade's tone goes towards its own range (0: the photograph's, flat and dark)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# --------------------------------------------------------------------------------------------- reading


def load(archive: Path):
    src = archive / SOURCE
    im = Image.open(src).convert("RGB")
    full = np.asarray(im)
    fh, fw = full.shape[:2]
    H = round(W * fh / fw)
    a = cv2.resize(full, (W, H), interpolation=cv2.INTER_AREA)
    b = cv2.resize(full, (W * FINE, H * FINE), interpolation=cv2.INTER_AREA)
    return {"src": src, "full": full, "a": a, "b": b, "H": H, "fw": fw, "fh": fh}


def lab_of(rgb):
    return cv2.cvtColor(rgb[..., ::-1].copy(), cv2.COLOR_BGR2LAB).astype(np.float32)


def fill_small(mask: np.ndarray, max_area: int) -> np.ndarray:
    """Set to True every False island smaller than max_area."""
    n, lab, stats, _ = cv2.connectedComponentsWithStats((~mask).astype(np.uint8), connectivity=4)
    small = np.where(stats[:, cv2.CC_STAT_AREA] < max_area)[0]
    small = small[small != 0]
    out = mask.copy()
    out[np.isin(lab, small)] = True
    return out


def sky_mask(rgb: np.ndarray, scale: float) -> np.ndarray:
    """The haze: sky and far ridges. Cool and light, joined to the top of the frame (or to its right edge,
    where a strip of the plain shows past the rock)."""
    lab = lab_of(cv2.GaussianBlur(rgb, (0, 0), 0.8 * scale))
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    cool = ((L > 150) & (B < 132) & (A < 131)) | ((L > 108) & (B < 126.5) & (A < 126.5))
    cool = cv2.morphologyEx(cool.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(cool.astype(np.uint8), connectivity=4)
    h, w = cool.shape
    keep = np.zeros(n, bool)
    for i in range(1, n):
        x, y, cw, ch, area = stats[i]
        top = y == 0
        right = x + cw == w and y < 0.6 * h and area > 60 * scale * scale
        keep[i] = top or right
    sky = keep[lab_i]
    # birds and specks inside the haze are haze; specks of haze inside the land are land
    sky = fill_small(sky, int(900 * scale * scale))
    land = fill_small(~sky, int(400 * scale * scale))
    # the land is what is joined to the foot of the frame
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(land.astype(np.uint8), connectivity=8)
    biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    return lab_i != biggest


# --------------------------------------------------------------------------------------------- lines


def smooth_line(pts: np.ndarray, sigma: float, closed=False) -> np.ndarray:
    """A polyline's points moved to their Gaussian average along it (ends held)."""
    if len(pts) < 5 or sigma <= 0:
        return pts
    r = max(1, int(3 * sigma))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    out = np.empty_like(pts)
    for c in range(2):
        v = pts[:, c]
        p = np.concatenate([v[-r:], v, v[:r]]) if closed else np.concatenate([2 * v[0] - v[r:0:-1], v, 2 * v[-1] - v[-2:-r - 2:-1]])
        out[:, c] = np.convolve(p, k, mode="valid")
    if not closed:
        out[0], out[-1] = pts[0], pts[-1]
    return out


def length(pts: np.ndarray) -> float:
    return float(np.hypot(*np.diff(pts, axis=0).T).sum()) if len(pts) > 1 else 0.0


def simplify(pts: np.ndarray, tol: float) -> np.ndarray:
    """Douglas-Peucker."""
    if len(pts) < 3:
        return pts
    out = cv2.approxPolyDP(pts.astype(np.float32).reshape(-1, 1, 2), tol, False).reshape(-1, 2)
    return out.astype(np.float64)


def contour_lines(mask: np.ndarray, scale: float, sigma: float, min_len: float, border: float = 1.5):
    """The boundary of a mask as smooth open lines in working px: traced at the mask's own scale, each point
    moved to where the blurred mask crosses a half, then smoothed along the line. Runs along the frame's edge
    are dropped."""
    soft = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 1.2)
    gx = cv2.Sobel(soft, cv2.CV_32F, 1, 0, ksize=3) / 8
    gy = cv2.Sobel(soft, cv2.CV_32F, 0, 1, ksize=3) / 8
    cs, _ = cv2.findContours((soft > 0.5).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    h, w = mask.shape
    out = []
    for c in cs:
        p = c.reshape(-1, 2).astype(np.float64)
        if len(p) < 8:
            continue
        xi = p[:, 0].astype(int)
        yi = p[:, 1].astype(int)
        g2 = gx[yi, xi] ** 2 + gy[yi, xi] ** 2 + 1e-6
        d = (0.5 - soft[yi, xi]) / g2
        d = np.clip(d, -1.0 / np.sqrt(g2), 1.0 / np.sqrt(g2))
        p[:, 0] += np.clip(d * gx[yi, xi], -1, 1)
        p[:, 1] += np.clip(d * gy[yi, xi], -1, 1)
        edge = (p[:, 0] < border) | (p[:, 1] < border) | (p[:, 0] > w - 1 - border) | (p[:, 1] > h - 1 - border)
        if edge.all():
            continue
        # open the closed contour at a frame-edge point, then split at the frame's edge
        if edge.any():
            k = int(np.argmax(edge))
            p = np.roll(p, -k, axis=0)
            edge = np.roll(edge, -k)
            runs, cur = [], []
            for q, e in zip(p, edge):
                if e:
                    if len(cur) > 3:
                        runs.append(np.array(cur))
                    cur = []
                else:
                    cur.append(q)
            if len(cur) > 3:
                runs.append(np.array(cur))
            closed = False
        else:
            runs, closed = [p], True
        for r in runs:
            r = smooth_line(r, sigma * scale, closed) / scale
            if closed:
                r = np.vstack([r, r[:1]])
            if length(r) >= min_len:
                out.append(r)
    return out


def square_up(p: np.ndarray, eps=0.3, long=3.0, reach=3.2) -> np.ndarray:
    """A traced line whose straight runs are made straight and whose corners between two straight runs are
    made square: each run of at least `long` px that Douglas and Peucker keep as one side is fitted to the
    traced points along it, and where two such runs meet within `reach` px the rounded corner between them is
    replaced by the point where the fitted lines cross. Everything else (trees, rock) is left as traced."""
    if len(p) < 8:
        return p
    ap = cv2.approxPolyDP(p.astype(np.float32).reshape(-1, 1, 2), eps, False).reshape(-1, 2)
    idx = []
    j = 0
    for q in ap:  # the kept points' places in p, in order
        d = np.abs(p[j:, 0] - q[0]) + np.abs(p[j:, 1] - q[1])
        j = j + int(np.argmin(d))
        idx.append(j)
    cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    runs = []  # (i0, i1, line or None)
    for a, b in zip(idx[:-1], idx[1:]):
        line = None
        if cum[b] - cum[a] >= long and b - a >= 6:
            m = max(1, int(round((b - a) * 0.12)))
            vx, vy, x0, y0 = cv2.fitLine(p[a + m : b - m + 1].astype(np.float32), cv2.DIST_L2, 0, 0.01, 0.01).ravel()
            line = (float(x0), float(y0), float(vx), float(vy))
        runs.append((a, b, line))

    def foot(line, q):
        x0, y0, vx, vy = line
        t = (q[0] - x0) * vx + (q[1] - y0) * vy
        return np.array([x0 + t * vx, y0 + t * vy])

    def cross(l1, l2):
        x1, y1, ux, uy = l1
        x2, y2, vx, vy = l2
        den = ux * vy - uy * vx
        if abs(den) < 0.3:
            return None
        t = ((x2 - x1) * vy - (y2 - y1) * vx) / den
        return np.array([x1 + t * ux, y1 + t * uy])

    out = []
    n = len(runs)
    i = 0
    while i < n:
        a, b, line = runs[i]
        if line is None:
            out.extend(p[a:b])
            i += 1
            continue
        if not out:
            out.append(foot(line, p[a]))
        # the next straight run, if the stretch between is only a rounded corner
        j = i + 1
        while j < n and runs[j][2] is None and cum[runs[j][1]] - cum[b] < reach:
            j += 1
        nxt = runs[j] if j < n and runs[j][2] is not None and cum[runs[j][0]] - cum[b] < reach else None
        c = cross(line, nxt[2]) if nxt else None
        if c is not None and math.hypot(*(c - p[(b + nxt[0]) // 2])) < 2.5:
            out.append(c)
            i = j
        else:
            out.append(foot(line, p[b]))
            i += 1
    out.append(p[-1] if runs[-1][2] is None else foot(runs[-1][2], p[-1]))
    return np.array(out)


class Field:
    """A scalar or direction image with nearest-sample lookups for the tracers."""

    def __init__(self, a):
        self.a = a
        self.h, self.w = a.shape[:2]

    def at(self, x, y):
        xi, yi = int(x), int(y)
        if xi < 0 or yi < 0 or xi >= self.w or yi >= self.h:
            return 0.0
        return self.a[yi, xi]

    def bil(self, x, y):
        if x < 0 or y < 0 or x >= self.w - 1 or y >= self.h - 1:
            return 0.0
        x0, y0 = int(x), int(y)
        fx, fy = x - x0, y - y0
        a = self.a
        return (a[y0, x0] * (1 - fx) + a[y0, x0 + 1] * fx) * (1 - fy) + (a[y0 + 1, x0] * (1 - fx) + a[y0 + 1, x0 + 1] * fx) * fy


def follow_lines(strength, tx, ty, *, hi, lo, min_len, max_len=2000, allow=None, gap=4, clear=2, turn=0.72, step=1.0, seeds_step=3):
    """Lines of a strength image followed along a direction field: from the strongest places outwards, each
    step taken along the direction and then moved onto the crest across it, on while the strength holds (short
    weak gaps are bridged). Returns [(points, mean strength)], longest and strongest first."""
    h, w = strength.shape
    S = Field(strength)
    TX, TY = Field(tx), Field(ty)
    taken = np.zeros((h, w), np.uint8)
    # seeds: local maxima above hi, strongest first
    dil = cv2.dilate(strength, np.ones((seeds_step * 2 + 1,) * 2, np.uint8))
    ys, xs = np.where((strength >= dil - 1e-9) & (strength > hi) & (allow if allow is not None else True))
    order = np.argsort(-strength[ys, xs])
    out = []

    def walk(x, y, sgn):
        dx, dy = sgn * TX.at(x, y), sgn * TY.at(x, y)
        pts, vals, weak = [], [], 0
        n = 0
        while n < max_len:
            n += 1
            nx, ny = x + step * dx, y + step * dy
            if nx < 2 or ny < 2 or nx > w - 3 or ny > h - 3:
                break
            if allow is not None and not allow[int(ny), int(nx)]:
                break
            # onto the crest: the strongest of three places across the line, by a parabola
            px, py = -dy, dx
            s0 = S.bil(nx, ny)
            sm = S.bil(nx - px, ny - py)
            sp = S.bil(nx + px, ny + py)
            den = sm - 2 * s0 + sp
            if den < -1e-9:
                o = max(-0.6, min(0.6, 0.5 * (sm - sp) / den))
                nx, ny = nx + o * px, ny + o * py
                s0 = S.bil(nx, ny)
            if taken[int(ny), int(nx)]:
                break
            c, s = TX.at(nx, ny), TY.at(nx, ny)
            dot = c * dx + s * dy
            if dot < 0:
                c, s, dot = -c, -s, -dot
            if dot < turn:
                break
            if s0 < lo:
                weak += 1
                if weak > gap:
                    break
            else:
                weak = 0
            # the pen has some inertia
            dx, dy = 0.5 * dx + 0.5 * c, 0.5 * dy + 0.5 * s
            m = math.hypot(dx, dy) or 1.0
            dx, dy = dx / m, dy / m
            x, y = nx, ny
            pts.append((x, y))
            vals.append(s0)
        if weak:
            pts, vals = pts[: len(pts) - weak], vals[: len(vals) - weak]
        return pts, vals

    for i in order:
        x, y = float(xs[i]), float(ys[i])
        if taken[int(y), int(x)]:
            continue
        f, fv = walk(x, y, 1)
        b, bv = walk(x, y, -1)
        pts = np.array(b[::-1] + [(x, y)] + f, np.float64)
        vals = bv[::-1] + [float(strength[int(y), int(x)])] + fv
        if len(pts) < 3:
            taken[int(y), int(x)] = 1
            continue
        cv2.polylines(taken, [np.round(pts).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=2 * clear + 1)
        if length(pts) >= min_len:
            out.append((pts, float(np.mean(vals))))
    out.sort(key=lambda r: -length(r[0]) * r[1])
    return out


# --------------------------------------------------------------------------------------------- fields


def tensor_angle(L, sigma_d, sigma_i):
    """The direction of least change in a window (radians, modulo pi: along the streak, the bed, the leaf's
    edge), how sure it is (0..1) and how strong (the structure tensor's trace)."""
    g = cv2.GaussianBlur(L, (0, 0), sigma_d)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    jxx = cv2.GaussianBlur(gx * gx, (0, 0), sigma_i)
    jyy = cv2.GaussianBlur(gy * gy, (0, 0), sigma_i)
    jxy = cv2.GaussianBlur(gx * gy, (0, 0), sigma_i)
    ang = 0.5 * np.arctan2(2 * jxy, jxx - jyy) + np.pi / 2  # across the mean gradient
    tr = jxx + jyy
    coh = np.sqrt((jxx - jyy) ** 2 + 4 * jxy * jxy) / (tr + 1e-6)
    return ang.astype(np.float32), coh.astype(np.float32), tr.astype(np.float32)


def hessian_lines(L, sigma):
    """Dark lines at one width: strength (the second derivative across the line, scaled) and the direction
    along it."""
    g = cv2.GaussianBlur(L, (0, 0), sigma)
    dxx = cv2.Sobel(g, cv2.CV_32F, 2, 0, ksize=3)
    dyy = cv2.Sobel(g, cv2.CV_32F, 0, 2, ksize=3)
    dxy = cv2.Sobel(g, cv2.CV_32F, 1, 1, ksize=3) / 4
    # eigenvalues of [[dxx, dxy], [dxy, dyy]]
    tr = dxx + dyy
    df = np.sqrt((dxx - dyy) ** 2 + 4 * dxy * dxy)
    l1 = 0.5 * (tr + df)  # the larger: positive across a dark line
    l2 = 0.5 * (tr - df)
    strength = np.maximum(l1, 0) * sigma * sigma
    # a line, not a blob: the other curvature is small
    strength *= np.clip(1 - np.abs(l2) / (np.abs(l1) + 1e-6), 0, 1)
    # the eigenvector of l1 is across the line; along it is perpendicular
    ax = 0.5 * np.arctan2(2 * dxy, dxx - dyy)
    return strength.astype(np.float32), (ax + np.pi / 2).astype(np.float32)


# --------------------------------------------------------------------------------------------- hatching


_DISCS = {}


def _disc(r: int) -> np.ndarray:
    d = _DISCS.get(r)
    if d is None:
        y, x = np.ogrid[-r : r + 1, -r : r + 1]
        d = _DISCS[r] = (x * x + y * y) <= r * r
    return d


def hatch(angle, sep, allow, barrier, *, sep_max, dtest=0.62, step=1.0, min_len=7.0, min_len_k=0.0, max_steps=900, grid=7, OS=2, seed=7, occ=None):
    """Evenly spaced streamlines (Jobard and Lefer, 1997) of a direction field, the spacing varying over the
    sheet: `sep` is the distance wanted between neighbouring lines at each place (more than sep_max: none).
    A line runs on along the field until it leaves `allow`, meets `barrier`, comes within dtest of the wanted
    distance to a line already down, or reaches paper that wants none. Returns the lines (float arrays, n by 2)
    and the occupancy raster (OS x the image), so a later call can keep clear of these."""
    h, w = angle.shape
    PAD = int(sep_max * OS) + 4
    if occ is None:
        occ = np.zeros((h * OS + 2 * PAD, w * OS + 2 * PAD), np.uint8)
    ca, sa = np.cos(angle), np.sin(angle)
    rng = np.random.default_rng(seed)
    lines = []

    def free(x, y, d):
        r = int(d * OS + 0.5)
        if r < 1:
            r = 1
        xi, yi = int(x * OS) + PAD, int(y * OS) + PAD
        return not (occ[yi - r : yi + r + 1, xi - r : xi + r + 1] & _disc(r)).any()

    def run(x, y, sgn, own):
        # `own`: the fine cells this line has passed, with the step at which it did (a line in a field that
        # turns in a ring would otherwise wind round itself for ever)
        xi, yi = int(x), int(y)
        dx, dy = sgn * ca[yi, xi], sgn * sa[yi, xi]
        pts = []
        for n_ in range(max_steps):
            mx, my = x + 0.5 * step * dx, y + 0.5 * step * dy
            mxi, myi = int(mx), int(my)
            if mxi < 0 or myi < 0 or mxi >= w or myi >= h:
                break
            c, s = ca[myi, mxi], sa[myi, mxi]
            if c * dx + s * dy < 0:
                c, s = -c, -s
            nx, ny = x + step * c, y + step * s
            nxi, nyi = int(nx), int(ny)
            if nxi < 1 or nyi < 1 or nxi >= w - 1 or nyi >= h - 1 or not allow[nyi, nxi]:
                break
            if barrier[int(ny * OS), int(nx * OS)]:
                break
            sp = sep[nyi, nxi]
            if sp > sep_max or not free(nx, ny, dtest * sp):
                break
            cx_, cy_ = int(nx * OS), int(ny * OS)
            back = n_ - int(2 * sp * OS / step) - 6
            hit = False
            for oy in (-1, 0, 1):
                for ox in (-1, 0, 1):
                    was = own.get((cx_ + ox, cy_ + oy))
                    if was is not None and (was[0] != sgn or was[1] < back):
                        hit = True
            if hit:
                break
            own[(cx_, cy_)] = (sgn, n_)
            x, y, dx, dy = nx, ny, c, s
            pts.append((x, y))
        return pts

    def lay(x, y):
        xi, yi = int(x), int(y)
        if xi < 1 or yi < 1 or xi >= w - 1 or yi >= h - 1 or not allow[yi, xi]:
            return None
        sp = sep[yi, xi]
        if sp > sep_max or barrier[int(y * OS), int(x * OS)] or not free(x, y, 0.93 * sp):
            return None
        own = {}
        f = run(x, y, 1, own)
        b = run(x, y, -1, own)
        pts = np.array(b[::-1] + [(x, y)] + f, np.float64)
        if len(pts) < 3 or length(pts) < max(min_len, min_len_k * sp):
            return None
        cv2.polylines(occ, [np.round(pts * OS + PAD).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
        lines.append(pts)
        return pts

    queue = collections.deque()

    def offer(pts):
        # candidates one spacing to either side, every few steps along the line
        k = 0
        while k < len(pts):
            x, y = pts[k]
            xi, yi = int(x), int(y)
            sp = float(sep[yi, xi])
            if sp <= sep_max:
                nx, ny = -sa[yi, xi], ca[yi, xi]
                queue.append((x + nx * sp, y + ny * sp))
                queue.append((x - nx * sp, y - ny * sp))
            k += max(2, int(min(sp, sep_max) * 0.75))

    # first seeds: a jittered grid, the darkest places first, each then growing its neighbours
    ys, xs = np.mgrid[grid // 2 : h : grid, grid // 2 : w : grid]
    xs = (xs + rng.uniform(-grid / 3, grid / 3, xs.shape)).ravel()
    ys = (ys + rng.uniform(-grid / 3, grid / 3, ys.shape)).ravel()
    ok = allow[np.clip(ys.astype(int), 0, h - 1), np.clip(xs.astype(int), 0, w - 1)]
    xs, ys = xs[ok], ys[ok]
    order = np.argsort(sep[np.clip(ys.astype(int), 0, h - 1), np.clip(xs.astype(int), 0, w - 1)], kind="stable")
    for i in order:
        p = lay(float(xs[i]), float(ys[i]))
        if p is not None:
            offer(p)
        while queue:
            qx, qy = queue.popleft()
            q = lay(qx, qy)
            if q is not None:
                offer(q)
    return lines, occ


def cut(lines, rng, lo, hi, gap, min_len):
    """Long streamlines cut into pen strokes of varying length, a small lift between them."""
    out = []
    for pts in lines:
        d = np.hypot(*np.diff(pts, axis=0).T)
        s = np.concatenate([[0], np.cumsum(d)])
        total = s[-1]
        a = 0.0
        while a < total - 1e-6:
            b = a + rng.uniform(lo, hi)
            if total - b < lo * 0.5:
                b = total
            i0, i1 = np.searchsorted(s, a), np.searchsorted(s, min(b, total), side="right")
            seg = pts[max(0, i0 - (1 if i0 and s[i0] > a else 0)) : i1]
            if len(seg) >= 2 and length(seg) >= min_len:
                out.append(seg)
            a = b + gap * rng.uniform(0.6, 1.4)
    return out


def family_fields(L, sigma_d=1.3, sigma_t=3.0, sigma_f=9.0):
    """The rock's two grains as direction fields: along the streaks (down the wall, up to about 50 degrees
    off the vertical) and along the beds (across it). Each is the windowed direction of least change, averaged
    over the places where that family is the one the rock shows; where it shows neither, straight down and
    straight across."""
    ang, coh, tr = tensor_angle(L, sigma_d, sigma_t)
    wgt = coh * np.sqrt(tr)
    wgt = wgt / (np.percentile(wgt, 99) + 1e-6)
    up = np.abs(np.sin(ang))  # 1: runs straight down the wall
    m_s = np.clip((up - 0.62) / 0.2, 0, 1)
    m_b = np.clip((0.78 - up) / 0.2, 0, 1)
    floor = 0.02

    def fam(m, default):
        c = cv2.GaussianBlur(np.cos(2 * ang) * wgt * m, (0, 0), sigma_f) + floor * math.cos(2 * default)
        s = cv2.GaussianBlur(np.sin(2 * ang) * wgt * m, (0, 0), sigma_f) + floor * math.sin(2 * default)
        return (0.5 * np.arctan2(s, c)).astype(np.float32)

    return fam(m_s, math.pi / 2), fam(m_b, 0.0)


def tone_of(L, land):
    """How much ink each place wants (0..about 0.55): the photograph's tone through a curve that leaves the
    lit faces open, plus a little where a place is darker than the rock around it (a streak on a lit face)."""
    Lb = cv2.bilateralFilter(L, 9, 20, 4)
    # a dark line thinner than a few px (a crack, a bed) is a line for the structure pen, not a tone to hatch
    Lb = cv2.GaussianBlur(cv2.morphologyEx(Lb, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))), (0, 0), 1.2)
    white = float(np.percentile(L[land], WHITE_PCT))
    # in deep shade a draughtsman lets his eye adjust: there the tone is taken part way towards the shade's own
    # range (contrast-limited adaptive equalisation), so a dark mass keeps its form and is not one flat black
    eq = cv2.createCLAHE(clipLimit=2.4, tileGridSize=(5, 4)).apply(np.clip(Lb, 0, 255).astype(np.uint8)).astype(np.float32)
    deep = np.clip((white * 0.75 - Lb) / (white * 0.5), 0, 1)
    Lb = Lb + SHADE_LIFT * deep * (np.minimum(eq, white) - Lb)
    t = np.clip((white - Lb) / (white - 6), 0, 1)
    wide = cv2.GaussianBlur(np.minimum(Lb, white + 20), (0, 0), 14)
    local = np.clip((wide - Lb - 4) / 24, 0, 1)
    return (0.50 * t ** 1.15 + 0.17 * local * (1 - t)).astype(np.float32), white


def render(strokes, H, px_w, colours, ss=4, kinds=None, dpr=2.0, ref_w=800.0, until=None):
    """A picture of the strokes as the page draws them, px_w device px wide (for looking, not for the page):
    drawn ss times larger with whole-pixel pens and reduced, so a pen's width is right to 1/ss of a device px."""
    sc = px_w * ss / W
    img = np.empty((round(H * sc), px_w * ss, 3), np.uint8)
    img[:] = colours["ground"][::-1]
    css = px_w / dpr / ref_w  # the page scales its pens with the drawing
    for kind, pts, weight, t0 in strokes:
        name = KINDS[kind]
        if (kinds and name not in kinds) or (until is not None and t0 > until):
            continue
        w = WIDTHS[name] * weight * css * dpr * ss
        col = colours["roof"] if name == "roof" else colours["ink"]
        if name == "ridge":
            col = tuple(round(colours["ground"][i] * (1 - RIDGE_INK) + colours["ink"][i] * RIDGE_INK) for i in range(3))
        cv2.polylines(img, [np.round(pts * sc * 16).astype(np.int32).reshape(-1, 1, 2)], False, col[::-1], max(1, round(w)), cv2.LINE_AA, shift=4)
    return cv2.resize(img, (px_w, round(H * sc / ss)), interpolation=cv2.INTER_AREA)


# the pens' widths, CSS px, on a drawing 800 px wide (the page scales them with the drawing)
WIDTHS = {"outline": 1.15, "structure": 0.8, "bed": 0.55, "hatch": 0.5, "cross": 0.45, "scrub": 0.5, "ridge": 0.6, "building": 0.5, "roof": 0.55}
RIDGE_INK = 0.45  # the far ridges are drawn in the ink thinned this far towards the ground


# --------------------------------------------------------------------------------------------- the parts

# The near rock (lower right): a rough line along its edge, by eye; the edge itself is then found in the
# photograph (GrabCut between the rock's dark stone and the lit wall behind it).
NEAR_EDGE = [(430, 1528), (470, 1400), (520, 1310), (570, 1270), (640, 1230), (690, 1200), (760, 1175), (800, 1150), (850, 1090), (900, 1040), (940, 990), (1000, 925), (1050, 890), (1104, 862)]


def near_rock(a: np.ndarray) -> np.ndarray:
    h, w = a.shape[:2]

    def poly(off):
        pts = [(x + off, y + off) for x, y in NEAR_EDGE]
        return np.array(pts + [(w + 200, NEAR_EDGE[-1][1] + off), (w + 200, h + 200), (NEAR_EDGE[0][0] + off, h + 200)], np.int32)

    m = np.full((h, w), cv2.GC_BGD, np.uint8)
    cv2.fillPoly(m, [poly(-28)], cv2.GC_PR_BGD)
    cv2.fillPoly(m, [poly(0)], cv2.GC_PR_FGD)
    cv2.fillPoly(m, [poly(30)], cv2.GC_FGD)
    y0, x0 = 780, 350
    img = cv2.GaussianBlur(a[..., ::-1].copy(), (0, 0), 1.0)
    mm = m[y0:, x0:].copy()
    cv2.setRNGSeed(5)
    cv2.grabCut(img[y0:, x0:], mm, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    near = np.zeros((h, w), bool)
    near[y0:, x0:] = (mm == cv2.GC_FGD) | (mm == cv2.GC_PR_FGD)
    near = cv2.morphologyEx(near.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)).astype(bool)
    near = fill_small(near, 3000)
    return ~fill_small(~near, 3000)


def veg_mask(a: np.ndarray, lab: np.ndarray) -> np.ndarray:
    """Leaves: the green and yellow-green of the frame (its shadows are graded teal, so a dark bush in shade
    is not told from dark rock, and is hatched as shade)."""
    A, B = lab[..., 1], lab[..., 2]
    m = ((B - 128) > 13) & ((A - 128) < 0.3 * (B - 128)) & (lab[..., 0] > 38)
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))).astype(bool)
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    small = np.where(stats[:, cv2.CC_STAT_AREA] < 30)[0]
    m[np.isin(lab_i, small[small != 0])] = False
    return m


def ridges(L, sky, count=3):
    """The far ridges: the strongest tonal steps inside the haze, each followed as one line."""
    inner = cv2.erode(sky.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    g = cv2.GaussianBlur(L, (0, 0), 2.6)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3) / 8
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3) / 8
    # a ridge is darker below: only steps that darken downwards
    gm = np.where(gy < 0, np.hypot(gx, gy), 0).astype(np.float32)
    m = np.hypot(gx, gy) + 1e-6
    v = gm[inner]
    res = follow_lines(gm, -gy / m, gx / m, hi=float(np.percentile(v, 97)), lo=float(np.percentile(v, 86)), min_len=110, allow=inner, gap=10, turn=0.6, clear=5)
    out = []
    for pts, s in res[:count]:
        p = smooth_line(pts, 3.5)
        if p[0, 0] > p[-1, 0]:
            p = p[::-1]
        out.append(p)
    return out


def structure(L, allow, veg, n_dark, n_edges, lift=1.0):
    """Cracks, narrow streaks and beds (dark lines), and the edges of shaded faces (steps), the strongest
    and longest first. `lift` below 1 raises the shadows before looking (for stone that is all in shade)."""
    ok = allow & ~cv2.dilate(veg.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    if not ok.any():
        return [], []
    if lift != 1.0:
        L = (255 * (L / 255) ** lift).astype(np.float32)
    s1, a1 = hessian_lines(L, 1.1)
    s2, a2 = hessian_lines(L, 2.2)
    use2 = s2 > s1
    st = np.where(use2, s2, s1)
    an = np.where(use2, a2, a1)
    v = st[ok]
    dark = follow_lines(st, np.cos(an), np.sin(an), hi=float(np.percentile(v, 98.5)), lo=float(np.percentile(v, 90)), min_len=26, allow=ok, gap=5)
    Lb = cv2.bilateralFilter(L, 9, 22, 5)
    g = cv2.GaussianBlur(Lb, (0, 0), 1.6)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3) / 8
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3) / 8
    gm = np.hypot(gx, gy).astype(np.float32)
    v = gm[ok]
    edges = follow_lines(gm, -gy / (gm + 1e-6), gx / (gm + 1e-6), hi=float(np.percentile(v, 98)), lo=float(np.percentile(v, 90)), min_len=55, allow=ok, gap=4)

    def calm(res, sigma, n):
        # a pen line does not shiver: drop the ones that turn back and forth
        out = []
        for pts, sc in res:
            p = smooth_line(pts, sigma)
            dv = np.diff(p[::3], axis=0)
            ang = np.unwrap(np.arctan2(dv[:, 1], dv[:, 0]))
            wig = float(np.abs(np.diff(ang)).sum()) / max(1.0, length(p)) if len(ang) > 2 else 0.0
            # nor does it curl back on itself (a ring round a boulder or a bush is not a crack)
            straight = math.hypot(*(p[-1] - p[0])) / max(1.0, length(p))
            if wig < 0.055 and straight > 0.45:
                out.append(p)
            if len(out) >= n:
                break
        return out

    return calm(dark, 2.0, n_dark), calm(edges, 2.6, n_edges)


def straight_edges(contour: np.ndarray, eps: float) -> np.ndarray:
    """A closed outline as a polygon with straight sides: the corners Douglas and Peucker keep, each side then
    fitted to all of the outline's points along it, and the corners moved to where neighbouring sides meet."""
    c = contour.reshape(-1, 2).astype(np.float64)
    ap = cv2.approxPolyDP(contour.reshape(-1, 1, 2).astype(np.int32), eps, True).reshape(-1, 2)
    if len(ap) < 3:
        return ap.astype(np.float64)
    idx = []
    for q in ap:
        idx.append(int(np.argmin(np.abs(c[:, 0] - q[0]) + np.abs(c[:, 1] - q[1]))))
    idx.sort()
    n = len(idx)
    lines = []
    for i in range(n):
        a, b = idx[i], idx[(i + 1) % n]
        pts = c[a : b + 1] if b > a else np.vstack([c[a:], c[: b + 1]])
        if len(pts) >= 6:
            pts = pts[1:-1]
            vx, vy, x0, y0 = cv2.fitLine(pts.astype(np.float32), cv2.DIST_L2, 0, 0.01, 0.01).ravel()
            lines.append((float(x0), float(y0), float(vx), float(vy)))
        else:
            d = c[b] - c[a]
            m = math.hypot(*d) or 1.0
            lines.append((float(c[a][0]), float(c[a][1]), float(d[0] / m), float(d[1] / m)))
    out = []
    for i in range(n):
        x1, y1, ux, uy = lines[i - 1]
        x2, y2, vx, vy = lines[i]
        den = ux * vy - uy * vx
        v = c[idx[i]]
        if abs(den) > 0.25:
            t = ((x2 - x1) * vy - (y2 - y1) * vx) / den
            q = np.array([x1 + t * ux, y1 + t * uy])
            if math.hypot(*(q - v)) < 3.0:
                v = q
        out.append(v)
    return np.array(out)


def buildings(d, skyB, skyline):
    """The buildings' own lines, from the photograph at its full resolution inside BUILT. The frame is read
    there as a few flat things, each by its colour: tile (red), lit stonework (light and warm), stone in shade,
    leaf, deep shade. Roofs: each patch of tile outlined as a polygon with straight sides, and the hips and
    ridges inside it (straight segments by Grompone von Gioi's detector, in OpenCV). Walls: each lit face
    outlined the same way, in ink, where it does not meet a roof, the sky or a tree (those are drawn already,
    or by the scrub). Windows and doors: each small dark opening in a lit face, a tick as tall as it is.
    Returns walls and roofs (lines in working px) and, in working px, the masks of tile and of deep shade (the
    cypresses) and the tone of the stone in shade (which `build` hatches upright)."""
    full, a = d["full"], d["a"]
    h, w = a.shape[:2]
    k = d["fw"] / W  # full px to a working px
    xs = [p[0] for p in BUILT]
    ys = [p[1] for p in BUILT]
    x0, x1, y0, y1 = int(min(xs) * k), int(max(xs) * k), int(min(ys) * k), int(max(ys) * k)
    crop = full[y0:y1, x0:x1]
    ch_, cw_ = crop.shape[:2]
    off = np.array([x0, y0], np.float64)
    lab = lab_of(cv2.GaussianBlur(crop, (0, 0), 1.2))
    L, A, B = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    zone = np.zeros((ch_, cw_), np.uint8)
    cv2.fillPoly(zone, [np.round((np.array(BUILT, np.float64) * k - off)).astype(np.int32)], 1)
    zone = zone > 0
    sky = cv2.resize(skyB.astype(np.uint8), None, fx=k / FINE, fy=k / FINE, interpolation=cv2.INTER_NEAREST)[y0:y1, x0:x1] > 0
    e5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    e9 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    skyD = cv2.dilate(sky.astype(np.uint8), e5).astype(bool)

    def tidy(m):
        return cv2.morphologyEx(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, e5), cv2.MORPH_CLOSE, e5).astype(bool)

    red = tidy((A > 15) & (B > 14) & (L > 95) & zone & ~sky)
    green = (B > 13) & (A < 0.3 * B) & (L > 38)
    lit = tidy((L > 150) & (B > 5) & ~red & ~green & ~sky & zone)
    darkleaf = cv2.morphologyEx(((L < 72) & zone & ~skyD).astype(np.uint8), cv2.MORPH_OPEN, e5).astype(bool)
    onsky = np.zeros((ch_, cw_), np.uint8)
    for sline in skyline:
        cv2.polylines(onsky, [np.round(sline * k - off).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=7)
    red_by = cv2.dilate(red.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))).astype(bool)
    red_in = cv2.erode(red.astype(np.uint8), e9).astype(bool)
    green_by = cv2.dilate(green.astype(np.uint8), e9).astype(bool)

    def share(mask, seg, n=11, t0=0.08, t1=0.92):
        t = np.linspace(t0, t1, n)
        x = np.clip(np.round(seg[0, 0] + (seg[1, 0] - seg[0, 0]) * t).astype(int), 0, cw_ - 1)
        y = np.clip(np.round(seg[0, 1] + (seg[1, 1] - seg[0, 1]) * t).astype(int), 0, ch_ - 1)
        return float(mask[y, x].mean())

    def lay(seg, over=0.0):  # in working px, from its left, or, upright, from its foot; a little past its ends
        seg = (np.asarray(seg, np.float64) + off) / k
        dx, dy = seg[1] - seg[0]
        m = math.hypot(dx, dy) or 1.0
        if over:
            u = np.array([dx, dy]) / m * over
            seg = np.array([seg[0] - u, seg[1] + u])
        if abs(dx) > abs(dy):
            return seg[::-1] if dx < 0 else seg
        return seg[::-1] if dy > 0 else seg

    def faces(mask, min_area, eps, skip):
        out = []
        cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
        for c in cs:
            if cv2.contourArea(c) < min_area:
                continue
            poly = straight_edges(c, eps)
            for i in range(len(poly)):
                seg = np.array([poly[i], poly[(i + 1) % len(poly)]])
                if length(seg) < 5 or share(onsky, seg) > 0.5 or share(zone, seg) < 0.9 or any(share(m, seg) > 0.5 for m in skip):
                    continue
                out.append(seg)
        return out

    roofs = [lay(sg) for sg in faces(red, 220, 3.2, [])]
    walls = [lay(sg, 0.3) for sg in faces(lit, 260, 4.2, [red_by, green_by]) if length(sg) >= 8]
    # hips, ridges and the chimneys' sides: straight segments inside the tile
    gray = cv2.cvtColor(crop[..., ::-1].copy(), cv2.COLOR_BGR2GRAY)
    lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD, scale=LSD_SCALE, sigma_scale=0.6, quant=2.0, ang_th=22.5, log_eps=0, density_th=0.6, n_bins=1024)
    hips = []
    for seg in lsd.detect(gray)[0].reshape(-1, 2, 2).astype(np.float64):
        if length(seg) >= 12 and share(zone, seg) > 0.99 and share(red_in, seg) > 0.75 and share(onsky, seg) < 0.5:
            hips.append(lay(seg))
    # windows and doors
    Ls = cv2.GaussianBlur(lab_of(crop)[..., 0], (0, 0), 1.0)
    e13 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))
    bh = cv2.morphologyEx(Ls, cv2.MORPH_BLACKHAT, e13)
    masonry = (cv2.morphologyEx(Ls, cv2.MORPH_CLOSE, e13) > 150) & (B > 5) & ~red & ~green & ~sky
    op = (bh > 24) & zone & masonry & ~green_by & ~red_by & ~skyD & ~darkleaf
    n, lab_i, stats, cent = cv2.connectedComponentsWithStats(op.astype(np.uint8), connectivity=8)
    ticks = []
    for i in range(1, n):
        x, y, cw, ch, area = stats[i]
        if area < 10 or area > 140 or cw > 11 or ch > 22 or ch < cw:
            continue
        cx = cent[i][0]
        ticks.append(lay([(cx, y + ch), (cx, y)]))

    def to_work(mask):
        m = np.zeros((int(math.ceil(h * k)), int(math.ceil(w * k))), np.float32)
        m[y0:y1, x0:x1] = mask
        return cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA)

    # stone in shade: how much ink it wants (none on a lit face, tile, leaf or sky)
    shade = np.where(zone & ~red & ~green & ~sky & ~lit, 0.30 * np.clip((158 - L) / 100, 0, 1), 0).astype(np.float32)
    return dedupe(walls, 0.5) + ticks, dedupe(roofs, 0.4) + dedupe(hips, 0.6), to_work(red.astype(np.float32)) > 0.4, to_work(darkleaf.astype(np.float32)) > 0.5, to_work(shade)


def dedupe(segs, tol=0.8):
    """Drop a segment that lies along a longer one within tol px (the two sides of one thin line)."""
    segs = sorted(segs, key=lambda s: -length(s))
    kept = []
    for s in segs:
        a, b = s[0], s[-1]
        dup = False
        for kpt in kept:
            p, q = kpt[0], kpt[-1]
            d = q - p
            n = math.hypot(*d)
            if n < 1e-6:
                continue
            u = d / n
            nrm = np.array([-u[1], u[0]])
            if abs((a - p) @ nrm) < tol and abs((b - p) @ nrm) < tol:
                ta, tb = (a - p) @ u, (b - p) @ u
                if min(ta, tb) > -tol and max(ta, tb) < n + tol:
                    dup = True
                    break
        if not dup:
            kept.append(s)
    return kept


def srgb_lin(v):
    v = np.asarray(v, np.float64) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def lin_srgb(v):
    v = np.clip(np.asarray(v, np.float64), 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055) * 255


def colours(a, lab, sky, land, red):
    """The page's three colours, from the photograph's own pixels (means in linear light).
    Ground: the haze over the far ridges (the sky's lower half), lifted to paper: mixed with white until its
    luminance is GROUND_Y, its hue kept. Ink: the rock's shadows (the land's 8th to 22nd percentile of
    lightness). Roof: the reddest third of the tiles' darker half."""
    GROUND_Y = 0.80
    L = lab[..., 0]
    lin = srgb_lin(a)
    rows = np.where(sky.any(axis=1))[0]
    low = np.zeros_like(sky)
    low[int(rows[0] + 0.5 * (rows[-1] - rows[0])) :] = True
    haze = lin[sky & low].mean(0)
    y = float(haze @ [0.2126, 0.7152, 0.0722])
    kk = (GROUND_Y - y) / (1 - y)
    ground = haze + (1 - haze) * kk
    lo, hi = np.percentile(L[land], [8, 22])
    ink = lin[land & (L >= lo) & (L <= hi)].mean(0)
    redness = lab[..., 1] - 128
    roof = lin[red & (redness >= np.percentile(redness[red], 67)) & (L <= np.percentile(L[red], 50))].mean(0)
    to = lambda c: [int(round(float(x))) for x in lin_srgb(c)]
    return {"ground": to(ground), "ink": to(ink), "roof": to(roof), "haze_sampled": to(haze), "ground_mix_to_white": round(kk, 3)}


# --------------------------------------------------------------------------------------------- the drawing


def build(d, verbose=True):
    a, b, H = d["a"], d["b"], d["H"]
    rng = np.random.default_rng(1832)
    lab = lab_of(a)
    L = lab[..., 0]
    skyB = sky_mask(b, FINE)
    sky = cv2.resize(skyB.astype(np.uint8), (W, H), interpolation=cv2.INTER_AREA) > 0
    land = ~sky
    zone = np.zeros((H, W), np.uint8)
    cv2.fillPoly(zone, [np.array(BUILT, np.int32)], 1)
    zone = zone > 0
    bx0, bx1 = min(x for x, _ in BUILT), max(x for x, _ in BUILT)

    # 1. outline: the skyline (over the buildings with a finer pen and squarer corners), the near rock's edge
    soft = contour_lines(~skyB, FINE, 1.0, 60)
    crisp = contour_lines(~skyB, FINE, 0.45, 60)
    outline = []  # (points, weight)

    def runs(lines, inside):
        out = []
        for p in lines:
            m = (p[:, 0] >= bx0) & (p[:, 0] <= bx1)
            if not inside:
                m = ~m
            i = 0
            while i < len(p):
                if m[i]:
                    j = i
                    while j < len(p) and m[j]:
                        j += 1
                    if j - i > 4:
                        out.append(p[max(0, i - 1) : min(len(p), j + 1)] if not inside else p[i:j])
                    i = j
                else:
                    i += 1
        return out

    for p in runs(soft, False):
        outline.append((p, 1.0))
    for p in runs(crisp, True):
        outline.append((square_up(p), FINE_OUTLINE))
    skyline = soft
    near = near_rock(a)
    near_edge = sorted(contour_lines(near, 1, 2.2, 60), key=length)[-1:]
    for p in near_edge:
        outline.append((p, 1.0))
    OS = 2
    lines_r = np.zeros((H * OS, W * OS), np.uint8)
    for p in skyline + near_edge:
        cv2.polylines(lines_r, [np.round(p * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
    by_outline = cv2.resize(cv2.dilate(lines_r, np.ones((9, 9), np.uint8)), (W, H), interpolation=cv2.INTER_NEAREST) > 0

    # 2. structure: the lit rock, then the near rock and the deep shade with their shadows lifted
    veg = veg_mask(a, lab) & land
    inner = cv2.erode(land.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    base = inner & ~zone & ~by_outline
    Lw = cv2.GaussianBlur(L, (0, 0), 6)
    shade_all = near | (Lw < 0.5 * float(np.percentile(L[land], WHITE_PCT)))
    dark, edges = structure(L, base & ~shade_all, veg, 200, 80)
    dark_n, edges_n = structure(L, base & shade_all, veg, 110, 50, lift=0.55)
    cracks, beds, steps = [], [], []
    for p in dark + dark_n:
        dx, dy = abs(p[-1, 0] - p[0, 0]), abs(p[-1, 1] - p[0, 1])
        (cracks if dy > dx else beds).append(p)
    steps = edges + edges_n
    barrier = lines_r.copy()
    for p in steps:
        cv2.polylines(barrier, [np.round(p * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)

    # 3. hatching along the streaks, the spacing by tone
    T, white = tone_of(L, land)
    ang_s, ang_b = family_fields(L)
    rock = inner & ~zone & ~veg
    # a speck of stone showing through the leaves is not a face to hatch
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(rock.astype(np.uint8), connectivity=4)
    rock &= ~np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] < 90)[0])
    c1 = np.minimum(T, INK_MAX)
    sep1 = np.where(c1 >= INK_MIN, PEN / np.maximum(c1, 1e-3), 1e9).astype(np.float32)
    h1, occ = hatch(ang_s, sep1, rock, barrier, sep_max=PEN / INK_MIN, min_len=7, min_len_k=1.6)
    hatch1 = cut(h1, rng, 55, 190, 1.2, 5)
    hatch2 = []
    if CROSS_INK > 0:
        # the deepest shade: a second, sparse set along the beds, in short strokes
        c2 = np.clip(T - CROSS_FROM, 0, 0.25) * CROSS_INK
        sep2 = np.where(c2 >= 0.03, PEN / np.maximum(c2, 1e-3), 1e9).astype(np.float32)
        h2, _ = hatch(ang_b, sep2, rock, barrier, sep_max=PEN / 0.03, min_len=10, seed=11)
        hatch2 = cut(h2, rng, 9, 34, 4.0, 5)

    # 4. scrub: short broken marks round the clumps
    ang_v, _, _ = tensor_angle(L, 1.0, 2.2)
    Lb = cv2.GaussianBlur(L, (0, 0), 1.5)
    cv_ = 0.15 + 0.17 * np.clip((140 - Lb) / 95, 0, 1)
    sepv = (PEN / cv_).astype(np.float32)
    vegs = veg & inner
    hv, _ = hatch(ang_v, sepv, vegs, lines_r, sep_max=PEN / 0.14, min_len=3.5, dtest=0.7, seed=3)
    scrub = cut(hv, rng, 3.5, 10, 3.6, 3)

    # the boulders among the scrub: where lit stone meets leaves there is no hatching to give the stone its
    # edge, so that edge is drawn (the leaves' side of it is left to the scrub's marks)
    stones = []
    clump = cv2.morphologyEx(veg.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))).astype(bool)
    clump = fill_small(clump, 120) & ~fill_small(~clump, 0)
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(clump.astype(np.uint8), connectivity=8)
    # (only in the scrub slopes: a lone bush on a ledge would get a ring round it, which is a cartoon's bush)
    clump &= ~np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] < 2500)[0])
    lit_stone = cv2.GaussianBlur(((T < 0.1) & land & ~veg & ~zone).astype(np.float32), (0, 0), 2.0)
    for p in contour_lines(clump, 1, 2.2, 14):
        xi = np.clip(p[:, 0].astype(int), 0, W - 1)
        yi = np.clip(p[:, 1].astype(int), 0, H - 1)
        keep = (lit_stone[yi, xi] > 0.3) & ~by_outline[yi, xi] & ~zone[yi, xi]
        i = 0
        while i < len(p):
            if keep[i]:
                j = i
                while j < len(p) and keep[j]:
                    j += 1
                if length(p[i:j]) >= 16:
                    stones.append(p[i:j])
                i = j
            else:
                i += 1

    # 5. far ridges
    far = ridges(L, sky)

    # 6. buildings
    walls, roofs, red, darkleaf, tz = buildings(d, skyB, skyline)
    # the cypresses and the deep shade under the eaves: close upright hatching, no outline; the stone in shade:
    # open upright hatching by its tone, so the lit faces stand clear
    deep = zone & land & darkleaf & ~red
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(deep.astype(np.uint8), connectivity=8)
    deep &= np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] >= 18)[0][1:] if n > 1 else [])
    shade = zone & land & ~red & ~veg & ((tz >= 0.08) | deep)
    sepz = np.where(deep, 1.45, np.where(shade, PEN / np.maximum(tz, 0.08), 1e9)).astype(np.float32)
    hz, _ = hatch(np.full((H, W), math.pi / 2, np.float32), sepz, shade, np.zeros_like(lines_r), sep_max=PEN / 0.08, min_len=2.0, grid=2, seed=5, dtest=0.75)

    cols = colours(a, lab, sky, land, red)

    # ---- order, weight
    def up(p):  # from the foot
        return p[::-1] if p[0, 1] < p[-1, 1] else p

    def across(p):
        return p[::-1] if p[0, 0] > p[-1, 0] else p

    y_top = min(float(p[:, 1].min()) for p in skyline)
    noise = cv2.resize(rng.uniform(-1, 1, (12, 9)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
    Tf = Field(T)

    def when(p, lead, span=0.80):
        yb = float(p[:, 1].max())
        xc, yc = float(p[:, 0].mean()), float(p[:, 1].mean())
        u = (H - yb) / (H - y_top)
        n = float(noise[min(H - 1, int(yc)), min(W - 1, int(xc))])
        return span * min(1.0, max(0.0, u + 0.06 * n)) + lead + float(rng.uniform(-0.006, 0.006))

    def built_when(p, t0, span):
        return t0 + span * (float(p[:, 0].mean()) - bx0) / (bx1 - bx0) + float(rng.uniform(-0.004, 0.004))

    def weight(p):
        t = float(np.mean([Tf.at(x, y) for x, y in p[:: max(1, len(p) // 6)]]))
        if t <= INK_MAX:
            return 0.86 + 0.14 * max(0.0, (t - 0.1) / (INK_MAX - 0.1))
        return min(HEAVY, 1.0 + (HEAVY - 1.0) * (t - INK_MAX) / (0.5 - INK_MAX))

    strokes = []  # (kind, pts, weight, t0)
    for p, w in outline:
        strokes.append((K["outline"], p, w, 0.0))
    for p in steps:
        strokes.append((K["structure"], up(p), 1.0, when(p, 0.0)))
    for p in cracks:
        strokes.append((K["structure"], up(p), 0.8, when(p, 0.005)))
    for p in beds:
        strokes.append((K["bed"], across(p), 1.0, when(p, 0.012)))
    for p in stones:
        strokes.append((K["structure"], across(p), 0.72, when(p, 0.02)))
    for p in hatch1:
        strokes.append((K["hatch"], up(p), weight(p), when(p, 0.035)))
    for p in hatch2:
        strokes.append((K["cross"], across(p), 1.0, when(p, 0.075)))
    for p in scrub:
        strokes.append((K["scrub"], across(p), 0.85 + 0.5 * float(rng.random()) ** 2, when(p, 0.03)))
    for i, p in enumerate(far):
        strokes.append((K["ridge"], p, 1.0, 0.0))
    for p in walls:
        strokes.append((K["building"], p, 1.0, built_when(p, 0.835, 0.09)))
    for p in hz:
        strokes.append((K["hatch"], up(p), 1.0, built_when(p, 0.85, 0.09)))
    for p in roofs:
        strokes.append((K["roof"], p, 1.0, built_when(p, 0.935, 0.05)))
    strokes = [(k, p, w, min(0.992, max(0.0, t))) for k, p, w, t in strokes]
    strokes.sort(key=lambda s: s[3])
    # the pen never rests: where nothing would begin for more than a moment (the lit top of the rock is nearly
    # bare), what follows is brought forward, and the whole is stretched back to its length
    REST = 0.004
    out, shift, prev, first = [], 0.0, None, True
    for k, p, w, t in strokes:
        if KINDS[k] in FIRST:
            out.append((k, p, w, 0.0))
            continue
        if prev is not None and t - shift - prev > REST:
            shift = t - prev - REST
        prev = t - shift
        out.append((k, p, w, prev))
    end = max(t for k, p, w, t in out)
    strokes = [(k, p, w, t * 0.992 / end if KINDS[k] not in FIRST else 0.0) for k, p, w, t in out]

    # how much ink the hatching lays at each tone (the check that density carries tone)
    ink = np.zeros((H * 2, W * 2), np.float32)
    for k, p, w, t in strokes:
        if KINDS[k] in ("hatch", "cross"):
            cv2.polylines(ink, [np.round(p * 2).astype(np.int32).reshape(-1, 1, 2)], False, float(w), thickness=1)
    cover = cv2.resize(ink, (W, H), interpolation=cv2.INTER_AREA) * 2 * PEN  # a line one fine px wide: half a px of a line PEN wide
    bands = {}
    for lo, hi in ((0, INK_MIN), (INK_MIN, 0.15), (0.15, 0.3), (0.3, 0.6)):
        m = rock & (T >= lo) & (T < hi)
        bands[f"{lo}-{hi}"] = {"share_of_rock": round(float(m.sum() / rock.sum()), 3), "ink": round(float(cover[m].mean()), 3) if m.any() else 0}
    info = {"white_L": round(white, 1), "tone_bands": bands, "veg_share": round(float(vegs.sum() / land.sum()), 3)}
    if verbose:
        log("tone bands (share of rock, ink laid):", json.dumps(bands))
    return {"strokes": strokes, "colours": cols, "H": H, "info": info}


def encode(strokes, H):
    """rock.bin: the strokes after the outline, in drawing order. Each: one byte kind (high four bits) and
    weight (low four: the pen's width is its kind's times 0.7 + 0.065 x), one byte the number of points n,
    u16 when it starts (65535 = the end of the drawing), u16 x, u16 y of its first point (UNIT to the sheet's
    width), then n - 1 steps of two signed bytes. Little-endian. Returns the bytes and the counts."""
    out = bytearray()
    counts = collections.Counter()
    points = 0
    for kind, pts, weight, t0 in strokes:
        if KINDS[kind] in FIRST:
            continue
        p = simplify(pts, 0.1 if KINDS[kind] not in ("building", "roof") else 0.0)
        q = np.round(p * UNIT / W).astype(np.int64)
        # steps of at most 127 units
        full = [q[0]]
        for i in range(1, len(q)):
            dq = q[i] - full[-1]
            n = int(max(1, math.ceil(max(abs(int(dq[0])), abs(int(dq[1]))) / 127)))
            base = full[-1]
            for j in range(1, n + 1):
                full.append(base + np.round(dq * j / n).astype(np.int64))
        full = [f for i, f in enumerate(full) if i == 0 or (f != full[i - 1]).any()]
        if len(full) < 2:
            continue
        wq = int(min(15, max(0, round((weight - 0.7) / 0.065))))
        for s in range(0, len(full) - 1, 254):
            part = full[s : s + 255]
            if len(part) < 2:
                break
            out += struct.pack("<BBHHH", (kind << 4) | wq, len(part), int(round(t0 * 65535)), int(min(65535, max(0, part[0][0]))), int(min(65535, max(0, part[0][1]))))
            for i in range(1, len(part)):
                dq = part[i] - part[i - 1]
                out += struct.pack("<bb", int(dq[0]), int(dq[1]))
            counts[KINDS[kind]] += 1
            points += len(part)
    return bytes(out), counts, points


def svg_paths(strokes):
    """What is on the sheet from the first frame (the outline and the far ridges) as SVG paths in sheet px,
    each with its kind and its pen (a multiple of the outline's width)."""
    out = []
    for kind, pts, weight, _ in strokes:
        name = KINDS[kind]
        if name not in FIRST:
            continue
        p = simplify(pts, 0.1)
        out.append({"kind": name, "w": round(weight * WIDTHS[name] / WIDTHS["outline"], 3), "d": "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in p)})
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--archive", type=Path, default=paths.DEFAULT_ARCHIVE)
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    ap.add_argument("--preview", type=Path, help="also write pictures of the drawing here (for looking; not used by the page)")
    ap.add_argument("--dry", action="store_true", help="write nothing under --out")
    args = ap.parse_args(argv)
    d = load(args.archive)
    res = build(d)
    strokes, H, cols = res["strokes"], res["H"], res["colours"]
    blob, counts, points = encode(strokes, H)
    outline = svg_paths(strokes)
    for o in outline:
        counts[o["kind"]] += 1
    total = sum(counts.values())
    ink_px = {k: 0.0 for k in KINDS}
    for kind, pts, *_ in strokes:
        ink_px[KINDS[kind]] += length(pts)
    hexc = lambda c: "#%02x%02x%02x" % tuple(c)
    record = {
        "$comment": "Written by pipeline/high_places_rock.py; do not edit by hand.",
        "room": "high-places",
        "piece": "rock",
        "source": {"frame": FRAME, "photo": PHOTO_ID, "taken": "2025-05-04", "px": [d["fw"], d["fh"]], "what": "every stroke is placed by this photograph's own pixels"},
        "sheet": {"w": W, "h": H, "unit": UNIT},
        "colours": {
            "ground": hexc(cols["ground"]),
            "ink": hexc(cols["ink"]),
            "roof": hexc(cols["roof"]),
            "how": f"means in linear light: the haze over the far ridges (the sky's lower half, {hexc(cols['haze_sampled'])}) mixed {cols['ground_mix_to_white']} of the way to white for the ground; the land's 8th to 22nd percentile of lightness for the ink; the reddest third of the tiles' darker half for the roofs",
        },
        "kinds": KINDS,
        "pens": WIDTHS,
        "pens_note": "CSS px on a drawing 800 px wide; the page scales them with the drawing",
        "counts": {k: counts.get(k, 0) for k in KINDS},
        "strokes": total,
        "points": points,
        "ink_sheet_px": {k: round(v) for k, v in ink_px.items()},
        "ridge_ink": RIDGE_INK,
        "outline": outline,
        "bin": {"file": "rock.bin", "bytes": len(blob), "layout": "per stroke: u8 kind<<4|weight, u8 n, u16 start, u16 x, u16 y, then n-1 x (i8 dx, i8 dy); little-endian; UNIT to the sheet's width; weight w: width x (0.7 + 0.065 w)"},
        "checks": res["info"],
    }
    text = json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n"
    log(f"rock: {total} strokes ({', '.join(f'{k} {counts.get(k, 0)}' for k in KINDS)}), {points} points")
    log(f"rock: rock.bin {len(blob) / 1024:.0f} KB, rock.json {len(text.encode()) / 1024:.0f} KB; colours {record['colours']['ground']} {record['colours']['ink']} {record['colours']['roof']}")
    if not args.dry:
        args.out.mkdir(parents=True, exist_ok=True)
        (args.out / "rock.bin").write_bytes(blob)
        (args.out / "rock.json").write_text(text, encoding="utf-8")
        log(f"rock: wrote {args.out / 'rock.json'} and rock.bin")
    if args.preview:
        args.preview.mkdir(parents=True, exist_ok=True)
        col = {k: tuple(cols[k]) for k in ("ground", "ink", "roof")}
        img = render(strokes, H, 1630, col)
        cv2.imwrite(str(args.preview / "rock-2x.png"), img)
        cv2.imwrite(str(args.preview / "rock-1x.jpg"), cv2.resize(img, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 90])
        log(f"rock: previews in {args.preview}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
