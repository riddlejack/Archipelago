"""The homepage lighthouse's two derived pieces: the road's mask and the colours of the photograph's sides.

    PIPELINE_MODULE=pipeline.home_lighthouse pipeline/run.sh [--preview DIR]

1. The road leaves the photograph (Jack, November 10, 2026; the cut he approved in his eighth reply to the fresh-eyes
   lane, docs/ideation/2026-11-10-fresh-eyes-reply-8.verbatim.md; the picture is
   docs/site-fresh-eyes-2026-11-09/idea-01i-road-approved-cut.jpg). With the switch on, the photograph sits 14% of its
   height lower in its frame and the road carries on below the frame's foot, cut out of the same pixels: the lit rock
   on the left and the railing with its orange posts on the right, each side faded inward from its outermost edge, the
   dark rock letting go sooner than the lit rock, the end fading out.

   This writes the cut as an alpha mask (site/public/home/road/mask.webp: black, the cut in its alpha), covering the
   bottom band of the photograph from row Y0 of the 2200 px rendition (84.4% of its height) to its foot. The page draws
   the photograph a second time over the first, masked by it (pages/_home/Lighthouse.astro), so the road's pixels are
   the photograph's own at every rendition width and density, and it can never show before the photograph.

   The maths is docs/site-fresh-eyes-2026-11-09/sketch-scripts/road-approved-cut.py's, unchanged and on the same file
   (the 2200 px WebP rendition): the left edge found per row and smoothed, the width of the orange verge measured per
   row plus 7 px of dark rock, the right edge from the hand-placed points (automatic finding failed there: the lane
   beside the line is tinted amber and the posts are as bright as the line), the sides carried 26 px further out and
   faded inward, the dark rock fading sooner except in the first 12 rows under the frame (the corner patch), the posts
   kept whole by their own colour, and the end faded over the last 38% of the band under the frame's foot, darker
   pixels sooner. The sketch did the end fade on a 1400 px copy; here it is done on the 2200 px rows, in the same
   proportions.

2. The bars of an ultra-wide window (approved in his fourth reply): where the window is wider than 1.9 to 1, the
   photograph is held at 1.9 times the frame's height and centred, and the bars at its sides take the photograph's
   own colours at its left and right edges, height by height (the sky, then the night sea's blue below the horizon on both sides), with the photograph's side
   edges faded into them. This writes those colours, site/src/pages/_home/_lighthouse-edges.json (committed; derived
   from the photograph's pixels): STOPS readings down each edge, each the mean of the outer EDGE of the width in linear
   light, blurred down the height on each side of the horizon (which stays a line).
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from . import paths

PHOTO = "mallorca-20250406-013"
SLIDE = 0.14  # the photograph sits this much of its height lower in its frame: the frame's foot is at 1 - SLIDE
Y0 = 1236  # the band's first row in the 2200 px rendition (above the frame's foot, so the two copies overlap)

# the right edge line, placed by eye on a 7x enlargement of the 2200 px rendition (row, x), splined
PTS = [(1236, 1104), (1245, 1096), (1250, 1092), (1256, 1088), (1262, 1085), (1270, 1082), (1280, 1080), (1290, 1079.3),
       (1310, 1078.5), (1330, 1079.5), (1350, 1081), (1370, 1081), (1390, 1081), (1410, 1080.5), (1425, 1079),
       (1435, 1076), (1445, 1072), (1455, 1067), (1464, 1062)]
BORDER = 7.0  # px of dark rock beyond the orange verge on the left
RAIL = 8.5  # px of the dark rail band beyond the right edge line
EXT = 26.0  # each side carried this much further out and faded inward (version D)
CORNER = 12.0  # rows under the frame where the left side's dark rock is not faded sooner (the corner patch)
END = 0.38  # the end fades over this last share of the band under the frame's foot

STOPS = 64
EDGE = 0.012  # the outer 1.2% of the width on each side

OUT_MASK = paths.REPO_ROOT / "site" / "public" / "home" / "road" / "mask.webp"
OUT_EDGES = paths.REPO_ROOT / "site" / "src" / "pages" / "_home" / "_lighthouse-edges.json"


def sstep(v):
    v = np.clip(v, 0, 1)
    return v * v * (3 - 2 * v)


def road_alpha(im: Image.Image) -> np.ndarray:
    """The cut's alpha (0..1) for rows Y0..H of the 2200 px rendition, as road-approved-cut.py makes it."""
    import cv2
    from scipy.interpolate import PchipInterpolator
    from scipy.ndimage import maximum_filter1d, median_filter
    from scipy.signal import savgol_filter

    W, H = im.size
    assert W == 2200, f"the cut's points are in the 2200 px rendition's coordinates, not {W}"
    a = np.asarray(im).astype(np.float32)
    band = a[Y0:H]
    R, G, B = band[..., 0], band[..., 1], band[..., 2]
    L = 0.299 * R + 0.587 * G + 0.114 * B
    n = H - Y0
    # the road's middle per row (the cream light trails), then its left edge: out from the middle to the dark gutter
    cream = ((B > 110) & (L > 150)).astype(np.float32)
    cream[:, :880] = 0
    cream[:, 1180:] = 0
    cx = median_filter(np.array([np.argmax(np.convolve(cream[i], np.ones(21), "same")) for i in range(n)]), 25)
    xl = np.zeros(n)
    ve = np.zeros(n)
    warmpx = (R - B > 70) & (R > 120)
    for i in range(n):
        x = int(cx[i])
        run = 0
        e = x
        while x > 860:
            if L[i, x] < 105:
                run += 1
            else:
                run = 0
                e = x
            if run >= 3:
                break
            x -= 1
        xl[i] = e
    xl = savgol_filter(median_filter(maximum_filter1d(xl, 9), 15), 41, 3)
    for i in range(n):  # how far the orange reflection reaches out from the kerb in this row
        k = int(xl[i])
        seg = warmpx[i, k - 70:k]
        idx = np.where(seg)[0]
        ve[i] = (70 - idx.min()) if len(idx) else 0
    VW = np.clip(savgol_filter(median_filter(ve, 41), 81, 2) + BORDER, 30, 58)  # plus a border of dark rock
    xr = PchipInterpolator([q[0] for q in PTS], [q[1] for q in PTS])(np.arange(Y0, H))
    yy, xx = np.mgrid[0:n, 0:W].astype(np.float32)
    XL = xl[:, None]
    XR = xr[:, None]
    foot = round(H * (1 - SLIDE)) - Y0
    IN = 6.0
    left = sstep((xx - (XL - VW[:, None] - EXT)) / (EXT + IN))  # 0 at the outermost edge, full a little inside
    near = np.clip((14 - (yy - foot)) / 14.0, 0, 1) * 18.0  # just under the frame the railing runs off to the right
    fade = 1 - sstep((xx - (XR + RAIL - IN)) / (EXT + IN + near))
    post = np.clip((R - B - 70) / 50.0, 0, 1) * np.clip((R - 140) / 40.0, 0, 1)
    post = cv2.GaussianBlur(post, (0, 0), 0.7)
    post = np.clip(post * 1.6, 0, 1)
    post *= np.clip((XR + 26 - xx) / 3.0, 0, 1)  # the orange posts stay whole
    dark = np.clip((150 - L) / 90.0, 0, 1)  # the dark rock lets go sooner than the lit rock
    nearw = sstep((CORNER - (yy - foot)) / CORNER)
    left = np.power(left, 1 + 3.0 * dark * (1 - nearw))
    fade = np.power(fade, 1 + 3.0 * dark)
    alpha = np.where(xx < (XL + XR) / 2, left, np.maximum(fade, post))
    # the end: under the frame's foot, the last END of the band fades, darker pixels sooner
    m = n - foot
    i = np.arange(n) - foot
    r = np.clip((i - m * (1 - END)) / (m * END), 0, 1)
    r = 1 - r * r * (3 - 2 * r)
    alpha *= np.power(r[:, None], 1 + 2.5 * dark)
    return np.clip(alpha, 0, 1)


def edge_colours(im: Image.Image) -> dict:
    """The photograph's left and right edge colours, STOPS readings from top to foot, as hex."""
    from scipy.ndimage import gaussian_filter1d

    a = np.asarray(im).astype(np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    H, W, _ = lin.shape
    k = max(2, round(W * EDGE))
    out = {}
    sea = None
    for side, cols in (("left", lin[:, :k]), ("right", lin[:, -k:])):
        col = cols.mean(axis=1)  # H x 3, linear light
        # the horizon: the sharpest step in brightness down the edge; each side of it is blurred on its own, so the
        # sky's streaks and the rock's texture go soft and the horizon stays a line
        # (found on the left edge, which is sky then sea; the horizon is level, so the right side uses the same row)
        lum = col @ np.array([0.2126, 0.7152, 0.0722])
        if sea is None:
            h = int(np.argmax(np.abs(np.diff(gaussian_filter1d(lum, 2)))[H // 5:H * 4 // 5])) + H // 5 + 1
        col = np.concatenate([gaussian_filter1d(col[:h], sigma=H / 100, axis=0, mode="nearest"),
                              gaussian_filter1d(col[h:], sigma=H / 100, axis=0, mode="nearest")])
        # below the horizon both bars are the night sea: the left edge is sea to the foot, the right edge turns to the
        # cape's rock, which carried out across a wide bar read as a dark slab; the rock fades into the sea instead
        if sea is None:
            sea = col.copy()
        else:
            col[h:] = sea[h:]
        ys = sorted({(s + 0.5) / STOPS for s in range(STOPS)} | {(h - 0.5) / H, (h + 0.5) / H})
        stops = []
        for y in ys:
            c = col[min(H - 1, int(y * H))]
            srgb = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
            stops.append({"at": round(y, 4), "hex": "#" + "".join(f"{round(float(v) * 255):02x}" for v in np.clip(srgb, 0, 1))})
        out[side] = stops
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--renditions", type=Path, default=paths.DEFAULT_RENDITIONS_DIR)
    ap.add_argument("--preview", type=Path, help="also write the cut over white paper here, for comparing by eye")
    args = ap.parse_args(argv)

    src = args.renditions / PHOTO / "2200.webp"
    im = Image.open(src).convert("RGB")
    W, H = im.size
    alpha = road_alpha(im)
    OUT_MASK.parent.mkdir(parents=True, exist_ok=True)
    rgba = np.zeros((alpha.shape[0], W, 4), np.uint8)
    rgba[..., 3] = np.round(alpha * 255).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(OUT_MASK, "WEBP", lossless=True, quality=100, method=6, exact=False)
    print(f"{OUT_MASK.relative_to(paths.REPO_ROOT)}: {W}x{alpha.shape[0]} (rows {Y0}..{H} of {W}x{H}), "
          f"{OUT_MASK.stat().st_size // 1024} KB")

    edges = {
        "photo": PHOTO,
        "source": f"site/public/photos/{PHOTO}/2200.webp",
        "note": "made by pipeline/home_lighthouse.py; the colours down the photograph's outer edges, top to foot",
        **edge_colours(im),
    }
    OUT_EDGES.write_text(json.dumps(edges, indent=1) + "\n")
    print(f"{OUT_EDGES.relative_to(paths.REPO_ROOT)}: {STOPS} stops a side")

    if args.preview:
        args.preview.mkdir(parents=True, exist_ok=True)
        band = np.asarray(im)[Y0:H].astype(np.float32)
        paper = np.array([253, 252, 250], np.float32)
        comp = band * alpha[..., None] + paper * (1 - alpha[..., None])
        foot = round(H * (1 - SLIDE)) - Y0
        comp[:foot] = band[:foot]
        Image.fromarray(comp.astype(np.uint8)).save(args.preview / "road-cut-2200.png")
    return 0


if __name__ == "__main__":
    sys.exit(main())
