"""The horse on the ridge (Wyoming room): the cut-out and its frame registered, and the cut-out drawn by a pen.

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.wyoming_horse pipeline/run.sh [register|draw|all] [--preview DIR]`.
Needs NumPy, Pillow and OpenCV from the pipeline's venv. It reads two photographs from the archive, both of
11 August 2025 on a ridge above the valley: IMG_3278 (wyoming-20250811-002, Jack's cut-out of the paint horse
against black, 4651 x 5814) and DSC_8574 (wyoming-20250811-028, the frame it was cut from: the same horse in
daylight, a wrangler saddling it, the Tetons behind, 5374 x 3583). It touches no content file, so it needs no
pipeline lock, and writes under site/src/atmosphere/records/generated/wyoming/:

- horse-registration.json  where the cut-out lies on the frame: the similarity transform (scale, rotation,
                           shift) from the cut-out's pixels to the frame's, how it was measured and its residual,
                           and the stage both are drawn on (the box round the frame and the cut-out together) with
                           each photograph's place on it in shares of the stage, for the page's CSS.
- horse-pen.json           the drawing's sheet, inks, pens, counts and checks.
- horse-pen.bin            every stroke of the drawing, in drawing order (see `encode`).

The registration (`register`): SIFT features on both photographs (the cut-out at half size, which is about the
frame's scale; both through the same contrast equalisation, since the two were edited differently), only on the
horse (the cut-out's black is masked out), matched with Lowe's ratio test, then a similarity (four degrees of
freedom: no shear, no stretch) fitted by RANSAC and refitted by least squares on its inliers. The residual is the
inliers' distance between where the transform puts a cut-out feature and where it was found in the frame. A
second, independent check: ECC (Evangelidis and Psarakis) on the two photographs' gradient images over the
head, started from the fitted transform, allowed a full affine; how far it then moves the horse's points says
whether the fit could be bettered.

The drawing (`draw`): the cut-out redrawn in pale ink on black, the way a scratchboard or a white-ink drawing
is made: ink where the photograph is light, the black left black.

1. Tone. How much ink a place wants is the photograph's lightness through a curve (`tone_of`): its black and the
   deep shade none, the white of the face and the blaze the most. Lightness is read through an edge-keeping
   blur, so the hair's own speckle is not tone.
2. Direction. The hatching is laid along the run of the coat: the direction of least change in a window (the
   hair, the wrinkles of the muzzle, the twist of the ropes), averaged over the places where that direction is
   sure, and where it is not, along the large-scale form (the isophotes: round the jaw, down the neck).
3. Hatching. Evenly spaced streamlines of that field (Jobard and Lefer, 1997), the spacing set by the tone, cut
   into pen strokes. Nothing piles up: a line stops where the next would touch it, and no two lie closer than
   PEN / INK_MAX. Beyond that spacing, the lightest places are carried by a heavier pen (up to HEAVY), not by
   more lines. The hatching stops at the dark lines of the photograph (the mouth's gap, the eye's slit, the
   straps' edges, the wrinkles' troughs), so they stay black and crisp.
4. Light lines. The thin bright lines of the photograph, followed along their own direction while they last:
   the bit's highlights, the edges of the ropes, the highlights along the wrinkles. Each is one long stroke.
5. The face, where the photograph's detail is the picture (the yell must read at a glance). Set by hand from the
   photograph: a box round the mouth (MOUTH), a point on each tooth, on the tongue, on the gums and on what is
   none of them (TEETH, TONGUE, GUM, NEITHER), and the closed eye's three lines (LID_TOP, LID_LASH, LID_LOW).
   Found in the pixels from those: the teeth and the tongue by a watershed of the photograph's colour from the
   seeds (each tooth is outlined and filled with close lines along its length; the tongue is filled more openly
   in the pale ink; the gums are hatched along their length), the bit's steel (light and without colour) as its
   outline, the lashes as short light lines inside the lid, the ropes' braid (blue-black with tan strands) as
   short ticks where it is lit, and the lit edge of the dark places (nostril, mouth). Round the eye the hatching
   runs with the lid (LID, LID_R). Inside the teeth, the bit, the lid, the tongue and the ropes there is no
   hatching.
6. The rim (`rim_lines`): where the horse meets the black and the edge is lit, the edge as a line. In practice
   it keeps almost nothing (the lit edges are carried by the hatching's own ends), and is left in as a switch.
7. Inks. Each stroke takes one of three inks by the chroma under it: the bone of the face and the blaze, the
   chestnut of the coat (both sampled from the photograph), and a step between.

Order: from the eye outwards (a stroke's distance from the eye, with a slow unevenness so the front is not a
ring), the firm lines a little ahead of the hatching; then each start is moved most of the way towards its rank
in that order (PACE), so the pen keeps an even pace over the head and the neck.

Checks printed and stored: counts and ink length by kind, the file sizes, the ink the hatching lays in each band
of tone (density carries tone).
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

DAY = "By Location/2025 Wyoming/Wyoming - Moosehead Ranch - August 2025/2025-08-11"
CUTOUT = {"id": "wyoming-20250811-002", "frame": "IMG_3278", "file": f"{DAY}/IMG_3278__E9C0B77B-7F91-48EA-85B3-7A3302586C48.JPG"}
# Jack's black and white edit of November 29, 3:2 (his 16:9 colour file, wyoming-20250811-001, until then)
FRAME = {"id": "wyoming-20250811-028", "frame": "DSC_8574", "file": "@exports/site-final-2026-11-29/DSC_8574.jpg"}
OUT_DIR = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "wyoming"


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def read_rgb(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGB"))


# ============================================================================================ registration


def _clahe_grey(rgb):
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8)).apply(g)


def _fit_similarity(p, q):
    """Least-squares similarity q ~ s R p + t (Umeyama), as a 2 x 3 matrix."""
    mp, mq = p.mean(0), q.mean(0)
    P, Q = p - mp, q - mq
    U, S, Vt = np.linalg.svd(Q.T @ P / len(p))
    D = np.eye(2)
    if np.linalg.det(U @ Vt) < 0:
        D[1, 1] = -1
    R = U @ D @ Vt
    s = float(np.trace(np.diag(S) @ D) / (P ** 2).sum(1).mean())
    t = mq - s * R @ mp
    return np.hstack([s * R, t[:, None]])


def register(archive: Path):
    src = archive / CUTOUT["file"]
    if src.exists():
        cut = read_rgb(src)
    else:  # the archive's images are gone (the November 17 cleanup): the 2200 px rendition at the file's own size
        cut = read_rgb(paths.DEFAULT_RENDITIONS_DIR / CUTOUT["id"] / "2200.webp")
        cut = cv2.resize(cut, (4651, 5814), interpolation=cv2.INTER_CUBIC)
    frm = read_rgb(paths.source_path(archive, FRAME["file"]))
    ch, cw = cut.shape[:2]
    fh, fw = frm.shape[:2]
    HALF = 0.5
    cs = cv2.resize(cut, None, fx=HALF, fy=HALF, interpolation=cv2.INTER_AREA)
    horse = cv2.GaussianBlur(cs.max(axis=2), (0, 0), 3) > 12
    horse = cv2.erode(horse.astype(np.uint8) * 255, np.ones((15, 15), np.uint8))
    sift = cv2.SIFT_create(nfeatures=20000)
    k1, d1 = sift.detectAndCompute(_clahe_grey(cs), horse)
    k2, d2 = sift.detectAndCompute(_clahe_grey(frm), None)
    pairs = cv2.BFMatcher().knnMatch(d1, d2, k=2)
    good = [a for a, b in pairs if a.distance < 0.75 * b.distance]
    p = np.float64([k1[g.queryIdx].pt for g in good]) / HALF
    q = np.float64([k2[g.trainIdx].pt for g in good])
    M0, inl = cv2.estimateAffinePartial2D(p, q, method=cv2.RANSAC, ransacReprojThreshold=3.0, maxIters=20000, confidence=0.9995)
    inl = inl.ravel().astype(bool)
    M = _fit_similarity(p[inl], q[inl])
    res = p[inl] @ M[:, :2].T + M[:, 2] - q[inl]
    err = np.hypot(res[:, 0], res[:, 1])
    s = float(math.hypot(M[0, 0], M[1, 0]))
    rot = float(math.degrees(math.atan2(M[1, 0], M[0, 0])))

    def stats(e):
        return {"n": int(len(e)), "median": round(float(np.median(e)), 2), "p90": round(float(np.percentile(e, 90)), 2), "rms": round(float(np.sqrt((e ** 2).mean())), 2), "max": round(float(e.max()), 2)}

    # where on the horse the inliers are, and how well each part fits
    pin = p[inl]
    regions = {
        "muzzle and mouth (the cut-out's left third)": pin[:, 0] < cw / 3,
        "face, eye and bridle (the middle third)": (pin[:, 0] >= cw / 3) & (pin[:, 0] < 2 * cw / 3),
        "neck (the right third)": pin[:, 0] >= 2 * cw / 3,
    }
    by_region = {k: stats(err[m]) for k, m in regions.items() if m.sum() >= 3}

    # the independent check: ECC on gradient images over the head, at the frame's scale, from the fitted transform
    warped = cv2.warpAffine(cut, M, (fw, fh), flags=cv2.INTER_AREA)
    inside = cv2.warpAffine(np.full((ch, cw), 255, np.uint8), M, (fw, fh), flags=cv2.INTER_NEAREST) > 0

    def grad(rgb):
        g = cv2.GaussianBlur(_clahe_grey(rgb).astype(np.float32), (0, 0), 1.5)
        return np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1))

    box = cv2.boundingRect((cv2.GaussianBlur(warped.max(axis=2), (0, 0), 3) > 15).astype(np.uint8))
    x0, y0, bw, bh = box
    head = (slice(y0, y0 + int(bh * 0.6)), slice(x0, x0 + bw))
    gw, gf = grad(warped)[head], grad(frm)[head]
    mask = (inside[head] & (cv2.GaussianBlur(warped.max(axis=2), (0, 0), 3)[head] > 25)).astype(np.uint8)
    E = np.eye(2, 3, dtype=np.float32)
    try:
        cc, E = cv2.findTransformECC(gf / (gf.max() + 1e-6), gw / (gw.max() + 1e-6), E, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), mask, 5)
        pts = np.float64([[0, 0], [bw, 0], [0, bh * 0.6], [bw, bh * 0.6], [bw / 2, bh * 0.3]])
        moved = pts @ E[:, :2].T.astype(np.float64) + E[:, 2] - pts
        ecc = {"correlation": round(float(cc), 4), "moves_frame_px": round(float(np.hypot(moved[:, 0], moved[:, 1]).max()), 2), "what": "ECC on the two photographs' gradient images over the head, started from the fitted similarity and allowed a full affine; the largest distance it then moves the head's corners and centre"}
    except cv2.error as e:
        ecc = {"failed": str(e).splitlines()[-1]}

    # the stage: the box round the frame and the cut-out together, in frame px
    corners = np.float64([[0, 0], [cw, 0], [0, ch], [cw, ch]]) @ M[:, :2].T + M[:, 2]
    sx0 = min(0.0, corners[:, 0].min())
    sy0 = min(0.0, corners[:, 1].min())
    sx1 = max(float(fw), corners[:, 0].max())
    sy1 = max(float(fh), corners[:, 1].max())
    SW, SH = sx1 - sx0, sy1 - sy0
    pct = lambda v, n: round(100 * v / n, 4) or 0.0
    record = {
        "$comment": "Written by pipeline/wyoming_horse.py (register); do not edit by hand.",
        "room": "wyoming",
        "piece": "horse",
        "cutout": {"id": CUTOUT["id"], "frame": CUTOUT["frame"], "px": [cw, ch]},
        "frame": {"id": FRAME["id"], "frame": FRAME["frame"], "px": [fw, fh]},
        "transform": {
            "what": "the cut-out's pixels to the frame's: [x', y'] = matrix x [x, y, 1]; a similarity (scale, rotation about the cut-out's top left corner, shift)",
            "matrix": [[round(float(v), 8) for v in row] for row in M],
            "scale": round(s, 6),
            "rotation_deg": round(rot, 4),
            "shift_px": [round(float(M[0, 2]), 2), round(float(M[1, 2]), 2)],
        },
        "stage": {
            "what": "the box round the frame and the cut-out together, in frame px; the page draws both photographs on it",
            "origin_px": [round(sx0, 2), round(sy0, 2)],
            "w": round(SW, 2),
            "h": round(SH, 2),
            "aspect": round(SW / SH, 6),
        },
        "css": {
            "what": "each photograph's box in percent of the stage; the cut-out's box is turned by rotate_deg about its own top left corner",
            "frame": {"left": pct(-sx0, SW), "top": pct(-sy0, SH), "width": pct(fw, SW), "height": pct(fh, SH)},
            "cutout": {"left": pct(M[0, 2] - sx0, SW), "top": pct(M[1, 2] - sy0, SH), "width": pct(cw * s, SW), "height": pct(ch * s, SH), "rotate_deg": round(rot, 4)},
        },
        "measured": {
            "method": "SIFT on both photographs (the cut-out at half size; both through CLAHE, clip 3, 8 x 8 tiles), the cut-out's black masked out; Lowe's ratio 0.75; a similarity by RANSAC (3 px), refitted by least squares (Umeyama) on its inliers",
            "features": [len(k1), len(k2)],
            "matches": len(good),
            "inliers": int(inl.sum()),
            "residual_frame_px": stats(err),
            "by_region": by_region,
            "ecc_check": ecc,
            "residual_note": "frame px; at the page, multiply by the stage's CSS width / stage.w",
        },
    }
    log(f"register: scale {s:.5f}, rotation {rot:.3f} deg, shift {M[0, 2]:.1f}, {M[1, 2]:.1f}; {int(inl.sum())} of {len(good)} matches; residual median {np.median(err):.2f} px, p90 {np.percentile(err, 90):.2f}, rms {np.sqrt((err ** 2).mean()):.2f}")
    log(f"register: ECC check {json.dumps(ecc)}")
    log(f"register: stage {SW:.0f} x {SH:.0f} frame px, origin {sx0:.1f}, {sy0:.1f}")
    return record, {"M": M, "cut": cut, "frm": frm, "warped": warped}


def registration_previews(reg, out: Path):
    """For looking: the frame's edges (green) under the registered cut-out's (red); a difference of the two
    photographs where both are."""
    M, cut, frm, warped = reg["M"], reg["cut"], reg["frm"], reg["warped"]

    def edges(rgb):
        g = cv2.GaussianBlur(_clahe_grey(rgb).astype(np.float32), (0, 0), 1.5)
        e = np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1))
        return np.clip(e / np.percentile(e, 99.5) * 255, 0, 255).astype(np.uint8)

    ov = np.zeros_like(frm)
    ov[..., 0] = edges(warped)
    ov[..., 1] = edges(frm)
    box = cv2.boundingRect((cv2.GaussianBlur(warped.max(axis=2), (0, 0), 3) > 15).astype(np.uint8))
    x0, y0, bw, bh = box
    crop = ov[y0 : y0 + bh, x0 : x0 + bw]
    cv2.imwrite(str(out / "registration-edges.jpg"), cv2.cvtColor(cv2.resize(crop, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
    cv2.imwrite(str(out / "registration-edges-head.jpg"), cv2.cvtColor(ov[y0 : y0 + int(bh * 0.5), x0 : x0 + int(bw * 0.75)], cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
    a = _clahe_grey(warped).astype(np.int16)
    b = _clahe_grey(frm).astype(np.int16)
    d = np.clip(np.abs(a - b) * 2, 0, 255).astype(np.uint8)
    d[cv2.GaussianBlur(warped.max(axis=2), (0, 0), 3) < 15] = 0
    cv2.imwrite(str(out / "registration-difference.jpg"), cv2.resize(d[y0 : y0 + bh, x0 : x0 + bw], None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])


# ============================================================================================ the pen's helpers
#
# Copied from pipeline/high_places_rock.py (the Meteora rock's pen) so this script stands on its own: the smoothing
# and simplifying of lines, the tracing of a mask's edge, the line follower, the structure tensor and the Hessian,
# the evenly spaced streamlines and the cutting into strokes, a line's tail.



def smooth_line(pts: np.ndarray, sigma: float, closed=False) -> np.ndarray:
    """A polyline's points moved to their Gaussian average along it (ends held)."""
    if len(pts) < 5 or sigma <= 0:
        return pts
    r = max(1, int(3 * sigma))
    if len(pts) <= 2 * r + 1:  # (added here: a line shorter than the kernel is left as it is)
        return pts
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



def _tail(q, pen):
    """A line's last stretch as the pen lifts: the closed outline of a stroke `pen` wide at q[0] that thins to
    a point at q[-1]."""
    q = smooth_line(q, 1.5)
    d = np.hypot(*np.diff(q, axis=0).T)
    s = np.concatenate([[0], np.cumsum(d)])
    keep = [0]
    for i in range(1, len(q) - 1):  # a point every 2.5 px or so
        if s[i] - s[keep[-1]] >= 2.5:
            keep.append(i)
    keep.append(len(q) - 1)
    t = np.gradient(q, axis=0)
    t /= np.hypot(t[:, 0], t[:, 1])[:, None] + 1e-9
    nrm = np.stack([-t[:, 1], t[:, 0]], axis=1)
    half = 0.5 * pen * (1 - 0.93 * s / s[-1]) ** 0.6  # to a fifth of the pen, then the point (thinner is only a dotted smear on a screen)
    left = (q + nrm * half[:, None])[keep]
    right = (q - nrm * half[:, None])[keep]
    return np.vstack([left[:-1], q[-1:], right[:-1][::-1]])



# ============================================================================================ the drawing

W = 1160  # the working width, px: a quarter of the cut-out's; every length below is in these px
UNIT = 8192  # stored coordinates: UNIT to the sheet's width

KINDS = ["rim", "light", "hatch", "fine"]
K = {k: i for i, k in enumerate(KINDS)}

# What a pen does (working px).
PEN = 0.72  # the hatching line's width as the tone sums count it
INK_MAX = 0.44  # the most ink one set of hatching lays (its closest spacing is PEN / INK_MAX)
INK_MIN = 0.05  # less than this and the black is left black
HEAVY = 2.0  # the pen's width in the lightest places, against 1 at the closest spacing alone
TONE_TOP = 0.74  # the ink the lightest place wants (beyond INK_MAX it goes to the heavier pen)
DARK_L = 24.0  # the photograph's lightness (0..255) at and below which nothing is drawn
GAMMA = 0.65  # the tone curve: under 1 lifts the mid-tones (the coat in the sun, the muzzle), since white ink on black darkens everything it draws
BONE_C, CHESTNUT_C = 13.0, 24.0  # chroma (Lab, 8-bit units) at and below which a stroke is in bone, at and above which in chestnut
BONE_LIGHT, CHESTNUT_LIGHT = 0.88, 0.84  # each ink's brightest channel, linear light: what light the ink gives on black

# the pens' widths, CSS px, on a drawing 800 px wide (the page scales them with the drawing)
WIDTHS = {"rim": 0.56, "light": 0.56, "hatch": 0.56, "fine": 0.5}
INK_NAMES = ["bone", "pale", "chestnut"]
LIGHT_SCALES = ((1.3, 99.5, 97.0, 16), (2.4, 99.6, 97.5, 26))  # the light lines: Hessian scale (2x px), seed and hold percentiles, shortest
LIGHT_NEAR = 1.0  # in the mouth and round the eye the light lines may be looked for as if this much stronger (1: not; more made the mouth a scribble)
PACE = 0.7  # how far each stroke's start is moved from its place towards its rank in the order (an even pace)
CUT = (30, 110)  # a hatching stroke's length, working px
RIM_L = 70.0  # the horse's lightness just inside its edge at and above which the edge is drawn
FIELD_SIGMA = 8.0  # how far the hair's direction is averaged, working px
FIELD_COARSE = 0.25  # the large-scale form's share in the hatching's direction, against the hair's


def load_cutout(archive: Path):
    full = read_rgb(archive / CUTOUT["file"])
    fh, fw = full.shape[:2]
    H = round(W * fh / fw)
    a = cv2.resize(full, (W, H), interpolation=cv2.INTER_AREA)
    b = cv2.resize(full, (W * 2, H * 2), interpolation=cv2.INTER_AREA)
    return {"full": full, "a": a, "b": b, "H": H, "fw": fw, "fh": fh}


def lab_of(rgb):
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)


def body_mask(rgb, blur=2.0, thr=8):
    return cv2.GaussianBlur(rgb.max(axis=2).astype(np.float32), (0, 0), blur) > thr


def tone_of(L, body):
    """How much ink each place wants (0..TONE_TOP): the photograph's lightness, read through an edge-keeping
    blur, through a curve that leaves the black and the deep shade empty."""
    Lb = cv2.bilateralFilter(L, 7, 22, 3)
    Lb = cv2.GaussianBlur(Lb, (0, 0), 0.8)
    top = float(np.percentile(L[body], 99.2))
    t = np.clip((Lb - DARK_L) / (top - DARK_L), 0, 1) ** GAMMA
    return (TONE_TOP * t * body).astype(np.float32), top


def direction(L, body):
    """Along the run of the coat: the fine direction of least change (hair, wrinkles, the ropes' twist),
    averaged where it is sure; where it is not, the large-scale form's isophotes."""
    ang_f, coh_f, tr_f = tensor_angle(L, 1.2, 3.0)
    wf = coh_f * np.sqrt(tr_f)
    wf = wf / (np.percentile(wf[body], 99) + 1e-6)
    ang_c, coh_c, tr_c = tensor_angle(L, 7.0, 16.0)
    wc = coh_c * np.sqrt(tr_c)
    wc = wc / (np.percentile(wc[body], 99) + 1e-6)
    C = cv2.GaussianBlur(np.cos(2 * ang_f) * wf, (0, 0), FIELD_SIGMA) + FIELD_COARSE * cv2.GaussianBlur(np.cos(2 * ang_c) * wc, (0, 0), 10.0)
    S = cv2.GaussianBlur(np.sin(2 * ang_f) * wf, (0, 0), FIELD_SIGMA) + FIELD_COARSE * cv2.GaussianBlur(np.sin(2 * ang_c) * wc, (0, 0), 10.0)
    return (0.5 * np.arctan2(S, C)).astype(np.float32)


def light_lines(Lb2, body2, T2):
    """The thin bright lines (at 2x): Hessian ridges of the inverted lightness, followed along themselves."""
    inv = 255 - Lb2
    out = []
    h2 = Lb2.shape[0] // 2
    near = (zone_mask(MOUTH, h2, 2) | zone_mask(EYE_BOX, h2, 2)).astype(np.float32)
    near = cv2.GaussianBlur(near, (0, 0), 6)
    done = np.zeros(Lb2.shape, np.uint8)
    for sigma, hi_p, lo_p, mn in LIGHT_SCALES:
        st, al = hessian_lines(inv, sigma)
        st = st * body2 * (T2 > 0.02)
        vals = st[body2]
        hi, lo = float(np.percentile(vals, hi_p)), float(np.percentile(vals, lo_p))
        # in the mouth and round the eye, lines are looked for more closely (as if they were this much stronger)
        st = st * (1 + (LIGHT_NEAR - 1) * near) * (cv2.dilate(done, np.ones((5, 5), np.uint8)) == 0)
        tx, ty = np.cos(al).astype(np.float32), np.sin(al).astype(np.float32)
        for p, v in follow_lines(st, tx, ty, hi=hi, lo=lo, min_len=mn, allow=body2, gap=3, clear=2, turn=0.8):
            out.append((p / 2.0, min(2.0, v / hi)))
            cv2.polylines(done, [np.round(p).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
    return out


def dark_lines(L, body, T):
    """The thin dark lines inside light places (the troughs of the wrinkles, the mouth's gap, the eye's slit, the
    straps' edges): the hatching stops at them."""
    out = []
    for sigma in (1.0, 1.8):
        st, al = hessian_lines(L, sigma)
        light_around = cv2.GaussianBlur(T, (0, 0), 3.0) > 0.12
        st = st * body * light_around
        vals = st[body & light_around]
        if not len(vals):
            continue
        hi, lo = float(np.percentile(vals, 98)), float(np.percentile(vals, 92))
        tx, ty = np.cos(al).astype(np.float32), np.sin(al).astype(np.float32)
        for p, v in follow_lines(st, tx, ty, hi=hi, lo=lo, min_len=6, allow=body, gap=2, clear=1, turn=0.75):
            out.append(p)
    return out


def rim_lines(b, Lb2, H):
    """Where the horse meets the black: its edge as lines, kept where the edge is lit (the inside's lightness)."""
    body2 = body_mask(b, 1.5, 14)
    body2 = cv2.morphologyEx(body2.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)).astype(bool)
    lines = contour_lines(body2, 2, 1.6, 30)
    # the mean lightness of the horse within a few px (the black outside not counted)
    m = body2.astype(np.float32)
    inside = cv2.GaussianBlur(Lb2 * m, (0, 0), 3.0) / (cv2.GaussianBlur(m, (0, 0), 3.0) + 1e-3)
    out = []
    for p in lines:
        # the lightness just inside the edge, along it
        q = np.clip(np.round(p * 2).astype(int), 0, [b.shape[1] - 1, b.shape[0] - 1])
        lit = cv2.GaussianBlur(inside[q[:, 1], q[:, 0]].astype(np.float32).reshape(-1, 1), (1, 0), 4.0).ravel() if len(q) > 8 else inside[q[:, 1], q[:, 0]]
        keep = lit > RIM_L
        i = 0
        while i < len(p):
            if keep[i]:
                j = i
                while j < len(p) and keep[j]:
                    j += 1
                if length(p[i:j]) >= 18:
                    w = float(np.clip((np.mean(lit[i:j]) - RIM_L) / 110, 0, 1))
                    out.append((p[i:j], 0.75 + 0.5 * w))
                i = j
            else:
                i += 1
    return out


# The two places where the photograph's detail is the picture, set by hand (working px, boxes: left, top, right,
# foot): the open mouth with its teeth, tongue and bit; the closed eye with its lashes. Inside them the light lines
# are looked for more closely and the mouth's parts are outlined by their colour (`features`).
MOUTH = (70, 360, 480, 760)
EYE_BOX = (540, 250, 720, 380)


def zone_mask(box, H, scale=1):
    m = np.zeros((H * scale, W * scale), bool)
    x0, y0, x1, y1 = (int(v * scale) for v in box)
    m[y0:y1, x0:x1] = True
    return m


# Inside MOUTH, a point on each tooth, on the tongue, and on what is neither (the mouth's dark, the black, the gums,
# the lips, the bit), read off the photograph by eye (working px). The edges between them are the photograph's own:
# a watershed of its colour from these seeds (`features`).
TEETH = [(244, 533), (219, 541), (201, 546), (187, 548), (233, 641), (213, 658), (190, 665), (163, 668), (172, 642)]
TONGUE = [(200, 615), (230, 600), (260, 610), (215, 630), (245, 622)]
GUM = [(180, 515), (205, 512), (230, 510), (245, 510)]
NEITHER = [(280, 540), (300, 520), (265, 575), (215, 575), (310, 560), (150, 580), (140, 625), (120, 520), (200, 494), (290, 645), (280, 675), (150, 700), (290, 590), (310, 600), (240, 470), (280, 480), (320, 500), (330, 530),
           (291, 500), (175, 688), (200, 683), (160, 630), (265, 670), (285, 690), (250, 700)]
# Where a dark place inside the lit face is outlined on its lit side (the eye's lid and lashes, the nostril, the
# mouth's dark): boxes, working px.
HOLES = [EYE_BOX, (230, 350, 320, 410), (150, 490, 340, 600)]
STEEL_BOX = (90, 545, 380, 760)  # where steel is looked for: the bit, its shanks and rings (working px)
TOOTH_CLOSE = 0.9
TONGUE_OPEN = 1.6  # the tongue's fill is this much more open than the closest hatching  # a tooth's fill is this much closer than the closest hatching
LID = (623.0, 318.0, math.atan2(35, 50))  # the closed eye's middle (working px) and the lid's direction, read off the photograph
LID_R = 34.0
# The closed eye, read off the photograph at full size by eye (working px): the upper edge of the dark lid, the line
# the lashes hang from, and the lower lid they rest on. The lid between the first two is left black.
LID_TOP = [(599, 299), (612, 299), (625, 302.5), (637, 309), (645, 316), (650, 324)]
LID_LASH = [(599, 307), (607, 311), (619, 312.5), (630, 316), (640, 324), (645, 327)]
LID_LOW = [(605, 317.5), (616, 324), (627, 327.5), (639, 328)]
HOLE_L = 62.0  # (0..255) darker than this is the hole


def fill_lines(mask, angle, spacing):
    """Parallel lines at `angle`, `spacing` apart, clipped to a mask (same px as the mask): each run inside it is
    one line."""
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return []
    c, s_ = math.cos(angle), math.sin(angle)
    u = xs * c + ys * s_  # along
    v = -xs * s_ + ys * c  # across
    out = []
    for v0 in np.arange(v.min() + spacing / 2, v.max(), spacing):
        sel = np.abs(v - v0) < 0.5
        if sel.sum() < 3:
            continue
        us = np.sort(u[sel])
        # runs of the line inside the mask
        breaks = np.where(np.diff(us) > 1.5)[0]
        for a_, b_ in zip(np.r_[0, breaks + 1], np.r_[breaks, len(us) - 1]):
            if us[b_] - us[a_] < 3:
                continue
            t = np.array([us[a_], us[b_]])
            out.append(np.stack([t * c - v0 * s_, t * s_ + v0 * c], axis=1))
    return out


def features(b, lab2, body2, H):
    """The mouth's parts and the face's dark places, as firm lines (at 2x). The teeth and the tongue: a watershed
    of the photograph's colour from the seeds above; each tooth and the tongue is outlined, and the teeth are
    hatched along their own length (their angle is returned). The dark places in HOLES: the edge of the dark,
    drawn where the side away from it is lit. Returns [(points, name)] in working px, the masks at 2x, and the
    teeth's angle field (NaN elsewhere) at 1x."""
    L2 = lab2[..., 0]
    x0, y0, x1, y1 = (int(v * 2) for v in MOUTH)
    img = cv2.GaussianBlur(b[y0:y1, x0:x1], (0, 0), 0.8)
    markers = np.zeros(img.shape[:2], np.int32)
    put = lambda pts, lab_: [cv2.circle(markers, (int(x * 2 - x0), int(y * 2 - y0)), 3, int(lab_), -1) for x, y in pts]
    put(NEITHER, 1)
    for i, p in enumerate(TEETH):
        put([p], 10 + i)
    put(TONGUE, 2)
    put(GUM, 3)
    # the black round the head is seeded wherever it is black
    markers[(cv2.GaussianBlur(img.max(axis=2), (0, 0), 2) < 6) & (markers == 0)] = 1
    cv2.watershed(cv2.cvtColor(img, cv2.COLOR_RGB2BGR), markers)
    out = []
    masks = {"teeth": np.zeros(L2.shape, bool), "tongue": np.zeros(L2.shape, bool)}
    ang = np.full((H, W), np.nan, np.float32)
    masks["gum"] = np.zeros(L2.shape, bool)
    for lab_ in [2, 3] + [10 + i for i in range(len(TEETH))]:
        m = np.zeros(L2.shape, np.uint8)
        m[y0:y1, x0:x1] = markers == lab_
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        name = {2: "tongue", 3: "gum"}.get(lab_, "teeth")
        masks[name] |= m.astype(bool)
        if name != "gum":
            for p in contour_lines(m.astype(bool), 2, 0.8, 8):
                out.append((p, name))
        if name != "teeth" and m.sum() > 10:
            # the tongue and the gums are hatched along their own length
            ys, xs = np.nonzero(m)
            ev, evec = np.linalg.eigh(np.cov(np.vstack([xs, ys])))
            small = cv2.resize(m, (W, H), interpolation=cv2.INTER_NEAREST) > 0
            a_ = math.atan2(evec[1, 1], evec[0, 1])
            ang[small] = a_
            if name == "tongue":
                # the tongue is filled like a tooth, more openly, in the pale ink
                for q in fill_lines(cv2.erode(m, np.ones((3, 3), np.uint8)).astype(bool), a_, 2 * PEN / INK_MAX * TONGUE_OPEN):
                    out.append((q / 2.0, "tongue-fill"))
        if name == "teeth" and m.sum() > 10:
            ys, xs = np.nonzero(m)
            cov = np.cov(np.vstack([xs, ys]))
            ev, evec = np.linalg.eigh(cov)
            a_ = math.atan2(evec[1, 1], evec[0, 1])
            small = cv2.resize(m, (W, H), interpolation=cv2.INTER_NEAREST) > 0
            ang[small] = a_
            # a tooth is filled with close lines along its length, kept a pen's width inside its outline
            for q in fill_lines(cv2.erode(m, np.ones((3, 3), np.uint8)).astype(bool), a_, 2 * PEN / INK_MAX * TOOTH_CLOSE):
                out.append((q / 2.0, "tooth-fill"))
    # the bit and its rings: steel is light and without colour; its edges are drawn
    C2 = np.hypot(lab2[..., 1] - 128, lab2[..., 2] - 128)
    steel = np.zeros(L2.shape, bool)
    sx0, sy0, sx1, sy1 = (int(v * 2) for v in STEEL_BOX)
    steel[sy0:sy1, sx0:sx1] = True
    steel &= (C2 < 16) & (cv2.GaussianBlur(L2, (0, 0), 1.0) > 135) & body2
    steel = cv2.morphologyEx(steel.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(steel, connectivity=8)
    steel = np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] >= 150)[0][1:] if n > 1 else [])
    masks["steel"] = steel
    for p in contour_lines(steel, 2, 0.9, 12):
        out.append((p, "steel"))
    # the closed eye's lines, set by hand
    for pts, w_ in ((LID_TOP, "lid"), (LID_LASH, "lid"), (LID_LOW, "lid-low")):
        out.append((smooth_line(np.array(pts, np.float64), 0.0), w_))
    lid = np.zeros(L2.shape, np.uint8)
    cv2.fillPoly(lid, [np.round(np.array(LID_TOP + [LID_LASH[-1]] + LID_LOW[::-1] + [LID_LASH[0]]) * 2).astype(np.int32)], 1)
    masks["lid"] = lid.astype(bool)
    # the ropes (the braided noseband and the fiador): blue-black braid with tan strands; where they are lit the
    # strands are drawn as short ticks across the rope
    A2, B2 = lab2[..., 1] - 128, lab2[..., 2] - 128
    rope = ((B2 < -6) & (L2 > 25)).astype(np.uint8)
    rope = cv2.morphologyEx(rope, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, lab_i, stats, _ = cv2.connectedComponentsWithStats(rope, connectivity=8)
    rope = np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] >= 400)[0][1:] if n > 1 else []) & ~cv2.dilate(steel.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    masks["rope"] = rope
    st, al = hessian_lines(255 - cv2.GaussianBlur(L2, (0, 0), 0.6), 1.0)
    if rope.any():
        hi, lo = float(np.percentile(st[rope], 80)), float(np.percentile(st[rope], 62))
        for p, v in follow_lines(st * rope, np.cos(al).astype(np.float32), np.sin(al).astype(np.float32), hi=hi, lo=lo, min_len=4, max_len=14, gap=0, clear=1, turn=0.7, allow=rope):
            out.append((p / 2.0, "strand"))
    # the lashes: light lines looked for closely in the eye's box alone
    ex0, ey0, ex1, ey1 = (int(v * 2) for v in EYE_BOX)
    inv = 255 - cv2.GaussianBlur(L2, (0, 0), 0.6)
    st, al = hessian_lines(inv[ey0:ey1, ex0:ex1], 1.1)
    hi, lo = float(np.percentile(st, 95)), float(np.percentile(st, 86))
    in_lid = cv2.dilate(lid, np.ones((5, 5), np.uint8))[ey0:ey1, ex0:ex1] > 0
    for p, v in follow_lines(st * in_lid, np.cos(al).astype(np.float32), np.sin(al).astype(np.float32), hi=hi, lo=lo, min_len=7, gap=1, clear=1, turn=0.8, allow=in_lid):
        out.append(((p + [ex0, ey0]) / 2.0, "lash"))
    # the dark places' lit edges
    soft = cv2.GaussianBlur(L2, (0, 0), 1.2)
    lit = cv2.GaussianBlur(L2, (0, 0), 3.0)
    for box in HOLES:
        z = zone_mask(box, H, 2) & body2
        dark = (soft < HOLE_L) & z
        dark = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
        n, lab_i, stats, _ = cv2.connectedComponentsWithStats(dark.astype(np.uint8), connectivity=8)
        dark = np.isin(lab_i, np.where(stats[:, cv2.CC_STAT_AREA] >= 60)[0][1:] if n > 1 else [])
        # keep the edge where, a few px out from the dark, the face is lit
        ring = cv2.dilate(dark.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool) & ~dark
        litring = np.where(ring, lit, 0)
        litmax = cv2.dilate(litring, np.ones((9, 9), np.uint8))
        for p in contour_lines(dark, 2, 0.9, 10):
            q = np.clip(np.round(p * 2).astype(int), 0, [L2.shape[1] - 1, L2.shape[0] - 1])
            bx0, by0, bx1, by1 = (v * 2 for v in box)
            inbox = (q[:, 0] > bx0 + 3) & (q[:, 0] < bx1 - 3) & (q[:, 1] > by0 + 3) & (q[:, 1] < by1 - 3)
            keep = (litmax[q[:, 1], q[:, 0]] > 120) & inbox
            # also not along the box's own edge, nor where the teeth or tongue are already outlined
            i = 0
            while i < len(p):
                if keep[i]:
                    j = i
                    while j < len(p) and keep[j]:
                        j += 1
                    if length(p[i:j]) >= 8:
                        out.append((p[i:j], "hole"))
                    i = j
                else:
                    i += 1
    return out, masks, ang


def inks(a, lab, body):
    """The inks, sampled from the photograph: the bone of the face and the blaze (its light, low-chroma places),
    the chestnut of the coat (its most coloured places in the light), and a step between (half way in linear light)."""
    L, A, B = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    C = np.hypot(A, B)
    lin = srgb_lin(a.astype(np.float32) / 255)
    bone_m = body & (C < BONE_C) & (L > np.percentile(L[body], 93))
    bone = lin[bone_m].mean(0)
    ch_m = body & (C > CHESTNUT_C + 10) & (L > np.percentile(L[body & (C > CHESTNUT_C)], 70))
    chest = lin[ch_m].mean(0)
    # on black the inks are the light they give: the bone lifted to near white, the chestnut to the light of the
    # coat in the sun (its sampled colour scaled until its brightest channel is BONE's)
    bone = bone / bone.max() * BONE_LIGHT
    chest = chest / chest.max() * CHESTNUT_LIGHT
    pale = 0.5 * (bone + chest)
    as8 = lambda v: [int(round(x)) for x in lin_srgb(np.clip(v, 0, 1)) * 255]
    return {"bone": as8(bone), "pale": as8(pale), "chestnut": as8(chest)}, C


def srgb_lin(v):
    v = np.asarray(v, np.float32)
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def lin_srgb(v):
    v = np.asarray(v, np.float32)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.maximum(v, 0), 1 / 2.4) - 0.055)


def build(d, verbose=True):
    a, b, H = d["a"], d["b"], d["H"]
    rng = np.random.default_rng(3278)
    lab = lab_of(a)
    L = lab[..., 0]
    body = body_mask(a)
    T, top = tone_of(L, body)
    lab2 = lab_of(b)
    L2 = lab2[..., 0]
    body2 = body_mask(b, 3.0)
    T2 = cv2.resize(T, (W * 2, H * 2), interpolation=cv2.INTER_LINEAR)

    # 1. the firm lines: the light lines and the rim
    light = light_lines(L2, body2, T2)
    rim = rim_lines(b, L2, H)
    feats, fmasks, tooth_ang = features(b, lab2, body2, H)
    # inside the closed eye only its own lines: no light line crosses the lid
    eye1 = cv2.dilate(cv2.resize(fmasks["lid"].astype(np.uint8), (W, H), interpolation=cv2.INTER_AREA), np.ones((3, 3), np.uint8)) > 0
    off = lambda p: eye1[np.clip(p[:, 1].astype(int), 0, H - 1), np.clip(p[:, 0].astype(int), 0, W - 1)].mean() < 0.2
    light = [(p, v) for p, v in light if off(p)]

    # 2. where the hatching stops: the dark lines, and the light lines themselves (they are drawn; the hatching
    # keeps its spacing clear of them)
    OS = 2
    barrier = np.zeros((H * OS, W * OS), np.uint8)
    darks = dark_lines(L, body, T)
    for p in darks + [p for p, _ in feats]:
        cv2.polylines(barrier, [np.round(p * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)

    # 3. hatching along the run of the coat, the spacing by tone
    ang = direction(L, body)
    ang = np.where(np.isnan(tooth_ang), ang, tooth_ang).astype(np.float32)
    # round the closed eye the lines run with the lid (as an engraver lays them round an eye), giving way to the
    # coat's own run over about LID_R
    yy, xx = np.mgrid[0:H, 0:W]
    wl = np.exp(-(((xx - LID[0]) ** 2 + ((yy - LID[1]) * 1.4) ** 2) / LID_R ** 2)).astype(np.float32)
    C_ = (1 - wl) * np.cos(2 * ang) + wl * math.cos(2 * LID[2])
    S_ = (1 - wl) * np.sin(2 * ang) + wl * math.sin(2 * LID[2])
    ang = (0.5 * np.arctan2(S_, C_)).astype(np.float32)
    allow = body & (T >= INK_MIN)
    # the teeth are filled, the steel outlined: no hatching there
    own = cv2.resize((fmasks["teeth"] | fmasks["steel"] | fmasks["lid"] | fmasks["tongue"] | fmasks["rope"]).astype(np.uint8), (W, H), interpolation=cv2.INTER_AREA) > 0
    allow &= ~own
    c1 = np.minimum(T, INK_MAX)
    sep = np.where(c1 >= INK_MIN, PEN / np.maximum(c1, 1e-3), 1e9).astype(np.float32)
    sep_max = PEN / INK_MIN
    pad = int(sep_max * OS) + 4
    occ = np.zeros((H * OS + 2 * pad, W * OS + 2 * pad), np.uint8)
    for p in [p for p, _ in light] + [p for p, _ in feats]:
        cv2.polylines(occ, [np.round(p * OS + pad).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
    hl, occ = hatch(ang, sep, allow, barrier, sep_max=sep_max, min_len=5, min_len_k=1.2, grid=5, seed=11, occ=occ)
    hatches = cut(hl, rng, CUT[0], CUT[1], 1.6, 4)

    # the inks: by the colour under each stroke
    ink_cols, C = inks(a, lab, body)
    Cb = cv2.GaussianBlur(C, (0, 0), 1.5)
    Cf = Field(Cb)
    Tf = Field(T)

    def ink_of(p):
        c = float(np.mean([Cf.at(x, y) for x, y in p[:: max(1, len(p) // 6)]]))
        return 0 if c <= BONE_C else 2 if c >= CHESTNUT_C else 1

    def weight(p):
        t = float(np.mean([Tf.at(x, y) for x, y in p[:: max(1, len(p) // 6)]]))
        if t <= INK_MAX:
            return 0.8 + 0.2 * max(0.0, (t - INK_MIN) / (INK_MAX - INK_MIN))
        return min(HEAVY, 1.0 + (HEAVY - 1.0) * (t - INK_MAX) / (TONE_TOP - INK_MAX))

    # ---- order: from the eye outwards
    EYE = (626.0, 318.0)
    far = math.hypot(max(EYE[0], W - EYE[0]), max(EYE[1], H - EYE[1]))
    noise = cv2.resize(rng.uniform(-1, 1, (10, 8)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)

    def when(p, lead, span=0.86):
        xc, yc = float(p[:, 0].mean()), float(p[:, 1].mean())
        u = math.hypot(xc - EYE[0], yc - EYE[1]) / far
        n = float(noise[min(H - 1, max(0, int(yc))), min(W - 1, max(0, int(xc)))])
        return span * min(1.0, max(0.0, u ** 0.8 + 0.07 * n)) + lead + float(rng.uniform(-0.006, 0.006))

    strokes = []  # (kind, pts, weight, ink, t0)
    for p, w in rim:
        strokes.append((K["rim"], p, w, ink_of(p), when(p, 0.0)))
    for p, v in light:
        w = float(np.clip(0.7 + 0.35 * (v - 1), 0.7, 1.35))
        strokes.append((K["light"], p, w, ink_of(p), when(p, 0.0)))
    for p in hatches:
        strokes.append((K["hatch"], p, weight(p), ink_of(p), when(p, 0.04)))
    FEAT = {"tongue-fill": (1, 1.2), "strand": (0, 0.9), "lid": (0, 1.25), "lid-low": (0, 0.9), "teeth": (0, 1.0), "tooth-fill": (0, 1.5), "tongue": (1, 0.9), "hole": (0, 0.9), "steel": (0, 1.1), "lash": (0, 0.85)}
    for p, name in feats:
        ink_, w_ = FEAT[name]
        strokes.append((K["fine"], p, w_, ink_, when(p, 0.0)))
    strokes.sort(key=lambda s: s[4])
    # the pen keeps an even pace: each stroke's start is drawn part way from its place in the order (from the eye
    # outwards) towards its rank, so the drawing neither rushes through the head nor idles over the neck
    n_ = len(strokes)
    t_max = max(s[4] for s in strokes) or 1.0
    strokes = [(k, p, w, i, min(0.992, max(0.0, 0.97 * (PACE * j / n_ + (1 - PACE) * t / t_max)))) for j, (k, p, w, i, t) in enumerate(strokes)]
    strokes.sort(key=lambda s: s[4])

    # how much ink the hatching lays at each tone (the check that density carries tone)
    inkr = np.zeros((H * 2, W * 2), np.float32)
    for k, p, w, i, t in strokes:
        if KINDS[k] == "hatch":
            cv2.polylines(inkr, [np.round(p * 2).astype(np.int32).reshape(-1, 1, 2)], False, float(w), thickness=1)
    cover = cv2.resize(inkr, (W, H), interpolation=cv2.INTER_AREA) * 2 * PEN
    bands = {}
    for lo, hi in ((0, INK_MIN), (INK_MIN, 0.15), (0.15, 0.3), (0.3, 0.45), (0.45, 0.6), (0.6, 0.8)):
        m = body & (T >= lo) & (T < hi)
        bands[f"{lo}-{hi}"] = {"share_of_horse": round(float(m.sum() / body.sum()), 3), "ink": round(float(cover[m].mean()), 3) if m.any() else 0}
    if verbose:
        log("tone bands (share of the horse, ink laid):", json.dumps(bands))
    info = {"top_L": round(top, 1), "tone_bands": bands, "dark_lines": len(darks)}
    return {"strokes": strokes, "inks": ink_cols, "H": H, "info": info, "eye": EYE}


def render(strokes, H, px_w, inks_, ss=3, dpr=2.0, ref_w=800.0, until=None):
    """A picture of the strokes as the page draws them, px_w device px wide, on black (for looking, not for the
    page): drawn ss times larger with whole-pixel pens and reduced."""
    sc = px_w * ss / W
    h = round(H * sc)
    img = np.zeros((h, px_w * ss, 3), np.uint8)
    css = px_w / dpr / ref_w
    cols = [tuple(int(v) for v in inks_[n][::-1]) for n in INK_NAMES]
    for kind, pts, weight, ink, t0 in strokes:
        if until is not None and t0 > until:
            continue
        w = max(1, round(WIDTHS[KINDS[kind]] * weight * css * dpr * ss))
        cv2.polylines(img, [np.round(pts * sc * 16).astype(np.int32).reshape(-1, 1, 2)], False, cols[ink], w, cv2.LINE_AA, shift=4)
    return cv2.resize(img, (px_w, round(H * sc / ss)), interpolation=cv2.INTER_AREA)


def encode(strokes):
    """horse-pen.bin: every stroke in drawing order. Each: one byte kind (high four bits) and weight (low four:
    the pen's width is its kind's times 0.7 + 0.075 x), one byte the ink, one byte the number of points n, u16
    when it starts (65535 = the end of the drawing), u16 x, u16 y of its first point (UNIT to the sheet's width),
    then n - 1 steps of two signed bytes. Little-endian."""
    out = bytearray()
    counts = collections.Counter()
    points = 0
    for kind, pts, weight, ink, t0 in strokes:
        p = simplify(pts, 0.1)
        q = np.round(p * UNIT / W).astype(np.int64)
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
        wq = int(min(15, max(0, round((weight - 0.7) / 0.075))))
        for s in range(0, len(full) - 1, 254):
            part = full[s : s + 255]
            if len(part) < 2:
                break
            out += struct.pack("<BBBHHH", (kind << 4) | wq, ink, len(part), int(round(t0 * 65535)), int(min(65535, max(0, part[0][0]))), int(min(65535, max(0, part[0][1]))))
            for i in range(1, len(part)):
                dq = part[i] - part[i - 1]
                out += struct.pack("<bb", int(dq[0]), int(dq[1]))
            counts[KINDS[kind]] += 1
            points += len(part)
    return bytes(out), counts, points


def draw(archive: Path, preview: Path | None):
    d = load_cutout(archive)
    res = build(d)
    strokes, H, ink_cols = res["strokes"], res["H"], res["inks"]
    blob, counts, points = encode(strokes)
    total = sum(counts.values())
    ink_px = {k: 0.0 for k in KINDS}
    for kind, pts, *_ in strokes:
        ink_px[KINDS[kind]] += length(pts)
    hexc = lambda c: "#%02x%02x%02x" % tuple(c)
    record = {
        "$comment": "Written by pipeline/wyoming_horse.py (draw); do not edit by hand.",
        "room": "wyoming",
        "piece": "horse-pen",
        "source": {"frame": CUTOUT["frame"], "photo": CUTOUT["id"], "taken": "2025-08-11", "px": [d["fw"], d["fh"]], "what": "drawn from this photograph alone: every stroke is placed by its pixels"},
        "sheet": {"w": W, "h": H, "unit": UNIT, "what": "the cut-out's own frame: the page lays the sheet where the cut-out stands (horse-registration.json, css.cutout)"},
        "inks": {n: hexc(ink_cols[n]) for n in INK_NAMES},
        "inks_how": f"sampled from the photograph in linear light: bone, the mean of its light places of chroma under {BONE_C} (the face, the blaze), lifted to {BONE_LIGHT:.0%} at its brightest channel (linear light); chestnut, the mean of its most coloured places in the light, to {CHESTNUT_LIGHT:.0%}; pale, half way. Each stroke takes the ink of the chroma under it",
        "ground": "#000000",
        "kinds": KINDS,
        "pens": WIDTHS,
        "pens_note": "CSS px on a drawing 800 px wide; the page scales them with the drawing; a stroke's width is its kind's times its weight",
        "counts": {k: counts.get(k, 0) for k in KINDS},
        "strokes": total,
        "points": points,
        "ink_sheet_px": {k: round(v) for k, v in ink_px.items()},
        "eye": list(res["eye"]),
        "bin": {"file": "horse-pen.bin", "bytes": len(blob), "layout": "per stroke: u8 kind<<4|weight, u8 ink, u8 n, u16 start, u16 x, u16 y, then n-1 x (i8 dx, i8 dy); little-endian; UNIT to the sheet's width; weight w: width x (0.7 + 0.075 w)"},
        "checks": res["info"],
    }
    log(f"pen: {total} strokes ({', '.join(f'{k} {counts.get(k, 0)}' for k in KINDS)}), {points} points; bin {len(blob) / 1024:.0f} KB; inks {record['inks']}")
    if preview:
        preview.mkdir(parents=True, exist_ok=True)
        img = render(strokes, H, 1600, ink_cols)
        cv2.imwrite(str(preview / "pen-2x.png"), img)
        ph = cv2.resize(cv2.cvtColor(d["a"], cv2.COLOR_RGB2BGR), (img.shape[1], img.shape[0]), interpolation=cv2.INTER_CUBIC)
        side = np.hstack([cv2.resize(ph, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), cv2.resize(img, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)])
        cv2.imwrite(str(preview / "pen-side.jpg"), side, [cv2.IMWRITE_JPEG_QUALITY, 90])
        hx0, hy0, hx1, hy1 = int(0.06 * 1600), int(0.12 * img.shape[0]), int(0.72 * 1600), int(0.58 * img.shape[0])
        cv2.imwrite(str(preview / "pen-head-2x.png"), img[hy0:hy1, hx0:hx1])
        cv2.imwrite(str(preview / "photo-head-2x.jpg"), ph[hy0:hy1, hx0:hx1], [cv2.IMWRITE_JPEG_QUALITY, 90])
        k = 1600 / W
        for name, (x0, y0, x1, y1) in (("mouth", MOUTH), ("eye", (EYE_BOX[0] - 60, EYE_BOX[1] - 40, EYE_BOX[2] + 40, EYE_BOX[3] + 40))):
            sl = (slice(int(y0 * k), int(y1 * k)), slice(int(x0 * k), int(x1 * k)))
            pair = np.hstack([ph[sl], img[sl]])
            cv2.imwrite(str(preview / f"pair-{name}-2x.png"), pair)
        for f in (0.25, 0.5, 0.75):
            cv2.imwrite(str(preview / f"pen-at-{int(f * 100)}.jpg"), cv2.resize(render(strokes, H, 1600, ink_cols, until=f), None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
        log(f"pen: previews in {preview}")
    return record, blob


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("what", nargs="?", default="all", choices=["register", "draw", "all"])
    ap.add_argument("--archive", type=Path, default=paths.DEFAULT_ARCHIVE)
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    ap.add_argument("--preview", type=Path, help="also write pictures here (for looking; not used by the page)")
    ap.add_argument("--dry", action="store_true", help="write nothing under --out")
    args = ap.parse_args(argv)
    if args.what in ("register", "all"):
        record, reg = register(args.archive)
        if args.preview:
            args.preview.mkdir(parents=True, exist_ok=True)
            registration_previews(reg, args.preview)
        if not args.dry:
            args.out.mkdir(parents=True, exist_ok=True)
            (args.out / "horse-registration.json").write_text(json.dumps(record, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            log(f"register: wrote {args.out / 'horse-registration.json'}")
    if args.what in ("draw", "all"):
        record, blob = draw(args.archive, args.preview)
        if not args.dry:
            args.out.mkdir(parents=True, exist_ok=True)
            (args.out / "horse-pen.bin").write_bytes(blob)
            (args.out / "horse-pen.json").write_text(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            log(f"pen: wrote {args.out / 'horse-pen.json'} and horse-pen.bin")
    return 0


if __name__ == "__main__":
    sys.exit(main())
