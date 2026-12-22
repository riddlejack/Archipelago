"""Meteora's ridges and pillars as outlines (High places room): traced from Jack's photographs of that afternoon.

Standalone, not an enrich stage and not run through pipeline/run.sh:

    pipeline/.venv/bin/python pipeline/high_places_pillars.py                 trace and write the data
    pipeline/.venv/bin/python pipeline/high_places_pillars.py --debug DIR     also save each outline drawn over its crop

Reads only the photographs' own renditions (site/public/photos/<id>/<width>.avif) and writes only
site/src/pages/lab/_high-places-pillars.json, which the page (site/src/pages/lab/_high-places-pillars.ts) draws as
flat silhouettes standing in the haze behind Meteora's photographs. Nothing here is drawn by hand: every outline is
an edge found in a frame, and the hand-set numbers below only say where in the frame to look.

Two kinds of outline:

* a ridge: a skyline that crosses the frame. A guide (a few points read off the frame) says roughly where it runs;
  the outline is the path within `band` px of the guide along which the picture darkens most from above to below
  (lightness in OKLab, blurred a little; the best path by dynamic programming, at most two px up or down a column).
  So the far skyline of DSC_7805 against the sky, the darker ridge in front of it and the long slope in front of
  both are each found where the frame itself steps from one blue to the next.
* a pillar: a rock, a tower or a monastery on its rock, standing against sky, haze or the far hills. A box says
  where it is and a rule says what is rock there: darker than a lightness, or not the haze's blue (yellower than
  it in OKLab's b, or redder in its a), which keeps sunlit stone, grass on a flat top and tiled roofs that are as
  light as the hills behind them; where the valley under the rock is as green as the grass on it, the colour part
  of the rule holds only above a line. The outline is the edge of the piece of that mask holding the seed, above
  a cut line and inside the box: the top and the two flanks. Below the cut the rock goes into trees in the
  frames and into haze on the page.

Each outline is smoothed along its length by a px or so (the renditions' own pixels are not its shape) and reduced
to the fewest points that stay within EPS px of it. Points are kept in the frame's own px, doubled and rounded
(half a px), from the left end to the right, so outlines from one frame stay in register with each other. With
each: the photograph, the frame's size, the outline's box, and the colour under its skyline (OKLCH, the mean in
linear light of a strip just under the edge): the blues the page steps toward the haze's own pale.
"""

import argparse
import json
import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PHOTOS = ROOT / "site" / "public" / "photos"
OUT = ROOT / "site" / "src" / "pages" / "lab" / "_high-places-pillars.json"
EPS = 0.7  # px: how far the kept points may stand from the smoothed edge

# The frames (the widest rendition of each).
FRAMES = {
    "DSC_7805": ("athens-meteora-20250504-006", 3200),
    "DSC_7821": ("athens-meteora-20250504-002", 4200),
    "DSC_7796": ("athens-meteora-20250504-004", 2200),
    "DSC_7783": ("athens-meteora-20250504-003", 2200),
    "DSC_7817": ("athens-meteora-20250504-001", 3200),
}

# Ridges: frame, guide (px of the frame), band (px either side of the guide).
RIDGES = {
    # DSC_7805: the far skyline against the sky, from the big summit at the left down to the long low range
    "far": ("DSC_7805", 16, [(432, 8), (510, 3), (600, 10), (700, 6), (800, 20), (900, 35), (950, 30), (1000, 45), (1050, 25), (1100, 10), (1200, 22), (1300, 15), (1400, 30), (1500, 65), (1600, 90), (1700, 128), (1830, 130), (1960, 128), (2060, 135), (2150, 125), (2280, 113), (2400, 125), (2500, 145), (2600, 130), (2700, 120), (2800, 120), (2900, 128), (3000, 150), (3100, 180), (3199, 195)]),
    # the darker ridge in front of it: the pointed peak, the saddle, the long top with the mast
    "mid": ("DSC_7805", 16, [(1640, 250), (1740, 235), (1790, 190), (1850, 140), (1890, 122), (1960, 150), (2000, 165), (2060, 180), (2100, 195), (2140, 170), (2200, 148), (2300, 155), (2400, 165), (2500, 150), (2600, 135), (2700, 118), (2760, 130), (2800, 140), (2880, 145), (2950, 140), (3000, 150), (3100, 180), (3199, 200)]),
    # the long dark slope in front of both, from the top left corner down to the valley
    "slope": ("DSC_7805", 18, [(0, 8), (100, 18), (200, 65), (300, 112), (350, 135), (500, 152), (600, 182), (700, 200), (800, 216), (900, 236), (1000, 256), (1100, 272), (1200, 296), (1400, 322), (1500, 346), (1600, 362), (1700, 395)]),
}

# Pillars: frame, box (px of the frame), rule, seed (px of the frame, inside the rock), cut (px of the frame: the
# outline is the mask's edge above this line). A rule: `dark`: darker than this lightness; `b`: (OKLab b over this,
# and lightness under this); `a`: the same for OKLab a; `above`: the colour parts hold only above this line of the
# frame; `top`: (lightness, line): above the line, anything darker than this (a sunlit top against pale haze).
PILLARS = {
    # DSC_7796: the Holy Trinity monastery on its pillar, and the small rock at its foot
    "trinity": ("DSC_7796", (512, 700, 1010, 1130), {"dark": 0.33, "b": (-0.012, 0.86), "above": 830}, (760, 900), 1045),
    # DSC_7796: the broad flat-topped pillar, the pointed rock behind its shoulder, down to the cleft at its right
    "table": ("DSC_7796", (1170, 660, 1643, 1250), {"dark": 0.3, "b": (-0.032, 0.68), "above": 845}, (1400, 900), 1240),
    # DSC_7783: the tall dark tower at the left of the valley
    "tower": ("DSC_7783", (0, 650, 345, 1010), {"dark": 0.3}, (160, 800), 1000),
    # DSC_7783: the fluted towers and the massif behind them, the monasteries on its top
    "flutes": ("DSC_7783", (1300, 540, 2200, 1010), {"dark": 0.33, "b": (0.025, 0.92)}, (1700, 800), 1000),
    # DSC_7817: the cliff the frame's left edge cuts: its flat top, the trees on it, its one steep flank
    "cliff": ("DSC_7817", (0, 20, 960, 1010), {"dark": 0.36, "top": (0.77, 215)}, (300, 400), 730),
    # DSC_7805: the rock dome in front of the ridges, and the figure standing on the rock beside it
    "dome": ("DSC_7805", (560, 440, 1960, 760), {"dark": 0.42, "b": (-0.02, 0.95)}, (900, 640), 750),
}


def load(frame):
    photo, width = FRAMES[frame]
    im = Image.open(PHOTOS / photo / f"{width}.avif").convert("RGB")
    return np.asarray(im).astype(np.float32) / 255.0


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def oklab(rgb):
    r, g, b = linear(rgb[..., 0]), linear(rgb[..., 1]), linear(rgb[..., 2])
    l = np.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    m = np.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    s = np.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)


def oklch_of(rgb_pixels):
    """The mean of some pixels in linear light, as OKLCH."""
    mean = linear(rgb_pixels.reshape(-1, 3)).mean(axis=0)
    srgb = np.where(mean <= 0.0031308, mean * 12.92, 1.055 * mean ** (1 / 2.4) - 0.055)
    L, a, b = (float(v.reshape(-1)[0]) for v in oklab(srgb.reshape(1, 1, 3).astype(np.float32)))
    return [round(L, 4), round(math.hypot(a, b), 4), round(math.degrees(math.atan2(b, a)) % 360, 1)]


def seam(edge, guide, band):
    """The path from the guide's first column to its last, within `band` px of it, along which `edge` is greatest."""
    gx = np.array([p[0] for p in guide], dtype=np.float64)
    gy = np.array([p[1] for p in guide], dtype=np.float64)
    xs = np.arange(int(gx[0]), int(gx[-1]) + 1)
    centre = np.interp(xs, gx, gy)
    H = edge.shape[0]
    ks = np.arange(-band, band + 1)
    rows = np.clip(np.round(centre)[:, None].astype(int) + ks[None, :], 0, H - 1)
    score = edge[rows, xs[:, None]]
    # (rows that would lie outside the frame are not candidates)
    outside = (np.round(centre)[:, None] + ks[None, :] < 0) | (np.round(centre)[:, None] + ks[None, :] > H - 1)
    score = np.where(outside, -1e3, score)
    n, m = score.shape
    best = score[0].copy()
    back = np.zeros((n, m), dtype=np.int16)
    step = 2
    for i in range(1, n):
        # the same row of the picture is a different offset from the guide in the next column
        shift = int(round(centre[i])) - int(round(centre[i - 1]))
        cand = np.full((2 * step + 1, m), -1e9)
        for d in range(-step, step + 1):
            src = np.arange(m) + shift + d
            ok = (src >= 0) & (src < m)
            cand[d + step, ok] = best[src[ok]] - 0.004 * abs(d)
        pick = cand.argmax(axis=0)
        best = cand[pick, np.arange(m)] + score[i]
        back[i] = pick - step + shift
    k = int(best.argmax())
    ys = np.zeros(n)
    for i in range(n - 1, -1, -1):
        ys[i] = rows[i, k]
        k = int(np.clip(k + back[i, k], 0, m - 1)) if i else k
    return xs.astype(np.float64), ys


def smooth(pts, sigma):
    """A polyline smoothed along its length (its ends kept)."""
    if len(pts) < 5:
        return pts
    r = int(math.ceil(sigma * 3))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    out = np.empty_like(pts)
    for c in range(2):
        v = np.concatenate([np.full(r, pts[0, c]), pts[:, c], np.full(r, pts[-1, c])])
        out[:, c] = np.convolve(v, k, mode="valid")
    return out


def reduce(pts, eps):
    return cv2.approxPolyDP(pts.astype(np.float32).reshape(-1, 1, 2), eps, False).reshape(-1, 2)


def trace_ridge(rgb, L, band, guide):
    blur = cv2.GaussianBlur(L, (0, 0), 1.6)
    # how much the picture darkens from 2 px above to 2 px below
    edge = np.zeros_like(blur)
    edge[2:-2] = blur[:-4] - blur[4:]
    xs, ys = seam(edge, guide, band)
    # to the half px: where the step is centred
    pts = smooth(np.stack([xs, ys], axis=1), 2.0)
    strip = []
    for x, y in pts[:: max(1, len(pts) // 400)]:
        y0 = int(round(y)) + 6
        strip.append(rgb[y0 : y0 + 26, int(x)])
    return reduce(pts, EPS), oklch_of(np.concatenate(strip))


def trace_pillar(rgb, lab, box, rule, seed, cut, debug=None):
    x0, y0, x1, y1 = box
    L, a, b = (c[y0:y1, x0:x1] for c in lab)
    Lb = cv2.GaussianBlur(L, (0, 0), 1.2)
    mask = np.zeros(Lb.shape, dtype=bool)
    if "dark" in rule:
        mask |= Lb < rule["dark"]
    colour = np.zeros(Lb.shape, dtype=bool)
    if "b" in rule:
        colour |= (cv2.GaussianBlur(b, (0, 0), 1.6) > rule["b"][0]) & (Lb < rule["b"][1])
    if "a" in rule:
        colour |= (cv2.GaussianBlur(a, (0, 0), 1.6) > rule["a"][0]) & (Lb < rule["a"][1])
    if "above" in rule:
        colour[max(0, rule["above"] - y0) :] = False
    if "top" in rule:
        colour[: max(0, rule["top"][1] - y0)] |= Lb[: max(0, rule["top"][1] - y0)] < rule["top"][0]
    mask = (mask | colour).astype(np.uint8)
    mask[cut - y0 :] = 0
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    n, labels = cv2.connectedComponents(mask, connectivity=8)
    at = labels[seed[1] - y0, seed[0] - x0]
    if at == 0:
        raise SystemExit(f"the seed {seed} is not in the mask")
    piece = (labels == at).astype(np.uint8)
    if debug is not None:
        Image.fromarray(np.concatenate([mask * 110 + piece * 145, (L * 255).clip(0, 255).astype(np.uint8)], axis=1)).save(debug)
    # (holes in it are not its outline)
    contours, _ = cv2.findContours(piece, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(contours, key=cv2.contourArea).reshape(-1, 2)
    h, w = piece.shape
    bottom = cut - y0 - 1
    # the outline is the part of the edge that is not the box's own sides or the cut line: its longest run
    free = ~((c[:, 1] >= bottom) | (c[:, 0] <= 0) | (c[:, 0] >= w - 1) | (c[:, 1] <= 0))
    if free.all():
        raise SystemExit("the piece does not reach the cut line")
    start = int(np.argmin(free))
    free = np.roll(free, -start)
    c = np.roll(c, -start, axis=0)
    runs, i = [], 0
    while i < len(c):
        if free[i]:
            j = i
            while j < len(c) and free[j]:
                j += 1
            runs.append((i, j))
            i = j
        else:
            i += 1
    i, j = max(runs, key=lambda r: r[1] - r[0])
    run = c[max(0, i - 1) : j + 1].astype(np.float64)
    if run[0, 0] > run[-1, 0]:
        run = run[::-1]
    pts = smooth(run, 1.3) + np.array([x0, y0], dtype=np.float64)
    # its colour: the rock just inside the outline's top
    top = pts[pts[:, 1] < pts[:, 1].min() + 0.35 * (pts[:, 1].max() - pts[:, 1].min())]
    strip = [rgb[int(y) + 5 : int(y) + 30, int(x)] for x, y in top[:: max(1, len(top) // 200)] if piece[min(h - 1, int(y) + 12 - y0), min(w - 1, max(0, int(x) - x0))]]
    return reduce(pts, EPS), oklch_of(np.concatenate(strip)) if strip else None


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--debug", metavar="DIR", help="save each outline drawn over its crop")
    args = ap.parse_args()
    debug = Path(args.debug) if args.debug else None
    if debug:
        debug.mkdir(parents=True, exist_ok=True)

    frames = {}
    shapes = {}
    for name, spec in {**RIDGES, **PILLARS}.items():
        frame = spec[0]
        if frame not in frames:
            rgb = load(frame)
            frames[frame] = (rgb, oklab(rgb))
        rgb, lab = frames[frame]
        if name in RIDGES:
            pts, colour = trace_ridge(rgb, lab[0], spec[1], spec[2])
            kind = "ridge"
        else:
            pts, colour = trace_pillar(rgb, lab, spec[1], spec[2], spec[3], spec[4], debug / f"{name}-mask.png" if debug else None)
            kind = "pillar"
        x0, y0 = float(pts[:, 0].min()), float(pts[:, 1].min())
        x1, y1 = float(pts[:, 0].max()), float(pts[:, 1].max())
        shapes[name] = {
            "frame": frame,
            "photo": FRAMES[frame][0],
            "kind": kind,
            "size": [rgb.shape[1], rgb.shape[0]],
            "box": [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)],
            "colour": colour,
            "pts": [int(round(v * 2)) for v in pts.reshape(-1)],
        }
        print(f"{name:8s} {frame} {kind:6s} {len(pts):4d} points, box {shapes[name]['box']}, colour {colour}")
        if debug:
            bx0, by0 = max(0, int(x0) - 40), max(0, int(y0) - 40)
            bx1, by1 = min(rgb.shape[1], int(x1) + 40), min(rgb.shape[0], int(y1) + 60)
            crop = (rgb[by0:by1, bx0:bx1] * 255).astype(np.uint8).copy()
            cv2.polylines(crop, [np.round((pts - [bx0, by0])).astype(np.int32)], False, (255, 40, 40), 2)
            both = np.concatenate([(rgb[by0:by1, bx0:bx1] * 255).astype(np.uint8), crop], axis=0)
            im = Image.fromarray(both)
            im.thumbnail((2000, 2000))
            im.save(debug / f"{name}.jpg", quality=88)

    out = {
        "$comment": "Written by pipeline/high_places_pillars.py from Jack's photographs of Meteora, 4 May 2025; do not edit by hand.",
        "units": "pts: x, y, x, y ... in half px of the frame (size: the frame's px), from the outline's left end to its right; box: the outline's own, px; colour: OKLCH under its skyline, the mean in linear light",
        "eps_px": EPS,
        "shapes": shapes,
    }
    OUT.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
