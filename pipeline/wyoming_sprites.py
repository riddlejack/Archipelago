"""The plants of the sage bench under the Wyoming room: an atlas of sagebrush (and the rabbitbrush that stands among
it) cut from Jack's own photographs, for a ground drawn as upright billboards. Each sprite is one real plant, or a
clump of two to five standing together, from one frame; nothing is mirrored, stretched or synthesised, and none is
enlarged (a soft frame is reduced until it is sharp, never the other way). No two sprites share pixels of a frame.

Round three (7 Oct 2026) changed the aim. The bench is a dense mass of overlapping crowns, each nearer row hiding
the lower third of the row behind, so most sprites are cut for their TOPS: the top edge and upper sides are found;
the lower end is not looked for and ends in a ragged line along the plant's own fronds (`footHidden`). A few
plants that stand on bare earth are cut whole, with their real feet, for the edges of openings. Round two's 13
crowns are kept as they were, by the code that cut them (step for step below, unchanged).

A CLI: `pipeline/.venv/bin/python pipeline/wyoming_sprites.py [--out DIR] [--qa DIR] [--only ID ...] [--debug DIR]
[--config FILE]`. Needs NumPy, Pillow and OpenCV (and exiftool, for the camera's JPEG inside a NEF, as
wyoming_sage.py does). Reads no record and touches no content file (no pipeline lock). The choices are in
pipeline/config/wyoming-sprites.json. No outline of a plant is drawn anywhere: the config says where to look (a
window, patches well inside the plant or well outside it, a lower line inside the plant)
and the edge is found. Writes, under site/public/photos/_lab/wyoming/ (served at /photos/_lab/wyoming/, not in
git, like every photograph; run this again on a fresh checkout), each file to a temporary name and then renamed
over the old one (a build may read them at any time):

- sage-atlas.webp  RGBA, straight alpha, lossless (the colour under alpha 0 is kept: it is the plant's own edge
                   colour bled outward, so bilinear filtering and mipmaps do not darken the silhouette). 32 px
                   between sprites, at most 4096 x 4096.
- sage-atlas.json  { atlas, size, sprites: [{ id, kind, rect, base, heightFt, widthFt, tone, litFrom, src,
                   footHidden?, clump? }], earth: { bare, dryGrass, farFlat, shadow } }: the sprites' rectangles
                   and feet in atlas pixels, and a palette for the ground measured from the same frames (sRGB
                   0..255). `footHidden` (only where true): the sprite is a crown, cut for its top, ending along
                   its own lowest fronds; `base` is the middle of that ragged end: stand it behind a nearer row or
                   in grass and shadow. Where it is absent the plant has its real foot and `base` is where its stem
                   meets the ground. `clump` (only where true): several plants standing together.
                   heightFt and widthFt are the sprite as cut (a crown without its lower part is shorter than its
                   plant).

Three ways of cutting, by `mode` in the config.

(none) Round two's cut, for its 13 crowns:
1. Evidence. Every pixel of the window is described by its colour (Lab) and by how sharp the picture is there (the
   energy of the finest detail, pooled a little, and its ratio to the energy one octave down). A graph cut
   (GrabCut, on an image whose channels are lightness, the colour axis that tells the plant's patches from the
   others best, and sharpness) is started from the window: its middle is probably the plant, its rim is not
   (`init`: colour starts from the patches' colours alone). Where there is no evidence it shrinks to the patch.
2. The edge itself. Within a band round the coarse edge the background is estimated from what lies outside and has
   the background's colours (a local mean and spread, in Lab). A pixel is the plant where it stands clear of that
   background (by `td` of its local spread) and is not plainly the background's colour.
3. A solid body: alpha exactly 1, the photograph's own pixels. A hidden foot ends along the plant's lowest fronds
   (over 2 x `rag` px above the cut's lower boundary only what is lighter than its surroundings stays).
4. The fringe: one pixel in and one out, decontaminated.

`top` A plant cut for its top (`low`, `core`, optional `out`, `apex`, `snap`):
1. The coarse top edge (top_seam). For every column of the window, the row where what lies below is foliage like
   the plant's patches and what lies above is not: the difference between an 18 px strip below a row and one above
   it, first in how like the patches' colours and how sharp the picture is, then (twice) in the likelihood of two
   mixtures over colour and sharpness learned from the strips on either side of the edge just found; the path with
   the most evidence, moving at most 3 rows a column. It runs across the whole window, the neighbours' tops too,
   above the plant's patches and below the not-plant patches (`apex`: no frond reaches above this row).
2. The lower line (`low`): drawn in the config INSIDE the plant, from where its left shoulder ends to where its
   right one does, sagging well below its widest point. `snap` moves its two ends to where the found top edge dips
   lowest near them. It is not an outline: nothing of the sprite's edge lies on it (step 4).
3. The edge itself (refine_top), frond by frond: in a band from `rin` px under the coarse edge to `grow` px above
   it every pixel is judged by itself: the plant where its colour is likelier under a mixture learned from the
   strip just under the edge than under one learned from the strip just above it, or where it is sharp and what
   is behind is soft, and where it is attached. The sharpness matte (two scales) counts only where the foliage
   under the edge is at least 1.5 times as sharp as what lies above it. In these frames that is seldom so (the
   printed `matte` is 0 for most): at f/10 everything is sharp, and at f/1.4 focused at 7 m the row behind is
   still inside the depth of field; colour and the dark gap between rows carry the edge. A gap among the frond
   tips that has the background's colour stays open; the body below is solid.
4. The lower end (ragged_low): nothing below the lower line; over 2 x `rag` px above it only what is lighter than
   its surroundings stays (fronds, not the gaps between them), the more strictly the nearer the line.
5. The fringe (fringe_soft): two pixels deep on either side of the edge. Alpha is where each pixel stands between
   the local plant colour and the local background where those differ enough to tell, else the distance from the
   edge; the background's share is taken out of the colour. Inside it alpha is exactly 1.

`foot` A plant with its real foot on bare earth (`base`, `core`, optional `out`): every pixel of the
window is judged by itself, the plant's colours (a mixture learned from its patches, then twice from the cut)
against the ground's (from the window's rim and the not-plant patches, then from what lies clear of the cut); the
plant is what has its colours and is attached to its patches; nothing below where the stem meets the ground. A gap
that is plainly the ground's colour stays open (earth seen between branches is not the plant). The patches choose
the pieces and are not kept for their own sake. The fringe as for `top`.

The cut is then reduced to the scale the plant is sharp at (never enlarged), each sprite is given one gain (and
sage one small shift of cast) so the frames sit together, and the edge colour is bled into every transparent pixel.

What the tool measures, so that nothing is taken on trust (printed for every sprite, drawn by --debug):
`smooth`: the length of silhouette, away from the lower end, that runs straight or in an even curve (a cut that
follows a drawn line or a morphological shape does; fronds do not). `drawn`: the length of silhouette that touches
the edge of a patch drawn by eye (large where the cut shrank to a patch; small counts are fronds crossing a patch's
rim). `sharp`: the detail ratio over the body at the atlas scale (his in-focus sage reads about 0.6 and more; under
0.58 is soft and the plant is reduced or left out). `solid`: the share of the body's inside at alpha 1. For a plant
cut for its top also `found`: the share of its top's columns where the photograph itself shows an edge (a 12 px
strip under the plant's topmost pixel against one above it: colours 9 apart in Lab, or 1.6 times as sharp): under
0.6 the top stands against brush of its own colour and focus and the plant is left out (the config's `tried` lists
those); `dE`: the median colour difference across the top; `floor`: the length of top that lies on the band's
floor (`rin` under the coarse edge), over the plant's width; `RIM`: the sprite touches its window's rim (it was cut
by it). Two sprites that share pixels of one frame stop the build (one plant twice).

`--qa DIR` writes the sheets the atlas is judged by: every sprite at 1:1 on #2a2620 and on mid sage green-grey with
its id, kind and size (sheets at most 1960 px wide, so that they can be read pixel for pixel); and scatter.png, the
bench imitated: about 200 on a tan ground in parallel projection (one scale: a three-foot plant 200 px), in rows
drawn back to front, about 75% of the ground covered, a few openings, a plant with a foot only at the back of an
opening, never one sprite beside itself. Its rows are two thirds of the median crown's height apart, so that each
nearer row hides the lower third of the row behind (about 60 px: the crowns as cut are about 1.3 ft tall);
scatter-100.png is the same with rows 100 px apart.

Sizes in feet are estimates, not measurements. Round two's plants: each frame has one scale in the config
(`pxPerFt`, how many pixels a foot spans at the plants' distance, judged against a horse's leg or rump or the path
in the same frame), and a sprite's heightFt is its height in the frame over that scale. Round three's plants in the
frames taken from the saddle: the scale follows the plant's place in the frame (px_per_ft: the rows between the
plant's foot and the frame's `horizon`, over the camera's height `cameraFt`), because one scale to a frame makes a
plant half way up the frame 40% too small. Good to about a quarter. `litFrom` is measured from the sprite: the side
whose third is lighter by a tenth, else `front`.

Sources: his Lightroom exports where he has an edit; otherwise the camera's own JPEG from the NEF, unedited
(Lightroom's originals, 8 to 11 August 2025; the config's `searched` says which frames were looked at, how closely,
and what was not searched). These are material for the ground, not photographs shown as his.
"""

import argparse
import json
import os
from pathlib import Path

import cv2
import numpy as np

from wyoming_sage import EXPORTS, LR, camera_jpeg, enc, lin, read

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'site/public/photos/_lab/wyoming'
CONFIG = ROOT / 'pipeline/config/wyoming-sprites.json'
PAD = 16  # transparent, colour-bled margin round every sprite (32 px between neighbours)
BGS = {'earth': (201, 187, 166), 'sage': (124, 131, 110), 'dark': (0x2a, 0x26, 0x20)}  # QA grounds, sRGB
LUMA = np.array([0.0722, 0.7152, 0.2126], np.float32)  # BGR

_frames: dict = {}


def frame(name: str, sources: dict) -> np.ndarray:
    """A source frame, BGR float 0..1: his export, or the camera's JPEG out of the NEF."""
    if name not in _frames:
        s = sources[name]
        if 'export' in s:
            _frames[name] = read(EXPORTS / s['export'])
        else:
            nef = LR / s['nef']
            if not nef.exists():  # the originals he downloaded beside his exports
                nef = EXPORTS / 'originals' / Path(s['nef']).name
            _frames[name] = camera_jpeg(nef)
    return _frames[name]


def ell(r: int) -> np.ndarray:
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def polys(shape, plist, x0: int, y0: int) -> np.ndarray:
    """Patches from the config as a mask: a polygon (three points or more), or [x, y, r]: a disc."""
    m = np.zeros(shape, np.uint8)
    for p in plist:
        if len(p) == 3 and not isinstance(p[0], (list, tuple)):
            cv2.circle(m, (int(round(p[0] - x0)), int(round(p[1] - y0))), int(p[2]), 1, -1)
        elif len(p) == 4 and not isinstance(p[0], (list, tuple)):  # [x0, y0, x1, y1]: a rectangle
            cv2.rectangle(m, (int(p[0] - x0), int(p[1] - y0)), (int(p[2] - x0), int(p[3] - y0)), 1, -1)
        else:
            pts = np.round(np.array(p, np.float32) - [x0, y0]).astype(np.int32)
            cv2.fillPoly(m, [pts], 1)
    return m


def nblur(img: np.ndarray, w: np.ndarray, sigma: float):
    """Normalised blur: the local mean of img over the pixels weighted by w; and the weight that reached each pixel."""
    den = cv2.GaussianBlur(w, (0, 0), sigma)
    num = cv2.GaussianBlur(img * (w[..., None] if img.ndim == 3 else w), (0, 0), sigma)
    return num / (den[..., None] if img.ndim == 3 else den).clip(1e-6), den


def local_mean(img: np.ndarray, where: np.ndarray, sigma: float) -> np.ndarray:
    """The local mean of img over the pixels of `where`, everywhere: nearest samples first, wider where none are near."""
    w = where.astype(np.float32)
    if w.sum() < 4:
        return np.broadcast_to(img.reshape(-1, img.shape[-1]).mean(0), img.shape).astype(np.float32).copy()
    acc, cov = None, None
    for s in (sigma, sigma * 3, sigma * 9, sigma * 27):
        c, d = nblur(img, w, s)
        if acc is None:
            acc, cov = c, d
        else:
            t = np.clip(cov / 0.03, 0, 1)[..., None]
            acc = acc * t + c * (1 - t)
            cov = np.maximum(cov, d)
    g = (img * w[..., None]).sum((0, 1)) / w.sum()
    t = np.clip(cov / 1e-4, 0, 1)[..., None]
    return (acc * t + g * (1 - t)).astype(np.float32)


def local_mean_w(img: np.ndarray, w: np.ndarray, sigma: float) -> np.ndarray:
    """As local_mean, with a weight per pixel."""
    w = w.astype(np.float32)
    if w.sum() < 4:
        return np.broadcast_to(img.reshape(-1, img.shape[-1]).mean(0), img.shape).astype(np.float32).copy()
    acc, cov = None, None
    for s in (sigma, sigma * 3, sigma * 9, sigma * 27):
        c, d = nblur(img, w, s)
        if acc is None:
            acc, cov = c, d
        else:
            t = np.clip(cov / 0.03, 0, 1)[..., None]
            acc = acc * t + c * (1 - t)
            cov = np.maximum(cov, d)
    g = (img * w[..., None]).sum((0, 1)) / w.sum()
    t = np.clip(cov / 1e-4, 0, 1)[..., None]
    return (acc * t + g * (1 - t)).astype(np.float32)


def detail(Y: np.ndarray, pool: float = 3.0):
    """How sharp the picture is at each pixel: the energy of its finest detail (pooled), and that energy's ratio to
    the energy one octave down (which does not depend on how contrasty the subject is)."""
    g1 = cv2.GaussianBlur(Y, (0, 0), 1.0)
    g3 = cv2.GaussianBlur(Y, (0, 0), 3.0)
    e1 = np.sqrt(cv2.GaussianBlur((Y - g1) ** 2, (0, 0), pool))
    e2 = np.sqrt(cv2.GaussianBlur((g1 - g3) ** 2, (0, 0), pool * 2))
    return e1, e1 / (e2 + 0.004)


def mix_fit(x: np.ndarray, k: int, seed: int = 5, reg: float = 2.0) -> list:
    """A small mixture of Gaussians over the rows of x: k-means, then one Gaussian per cluster."""
    x = x.astype(np.float32)
    if len(x) > 40000:
        x = x[np.random.default_rng(seed).choice(len(x), 40000, replace=False)]
    k = max(1, min(k, len(x) // 50))
    cv2.setRNGSeed(seed)
    _, lab, _ = cv2.kmeans(x, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 40, 1e-3), 3, cv2.KMEANS_PP_CENTERS)
    comps = []
    for j in range(k):
        c = x[lab.ravel() == j]
        if len(c) < 8:
            continue
        cov = np.cov(c.T) + np.eye(x.shape[1]) * reg
        comps.append((len(c) / len(x), c.mean(0), np.linalg.inv(cov), float(np.log(np.linalg.det(cov)))))
    return comps


def mix_logp(x: np.ndarray, comps: list) -> np.ndarray:
    lp = []
    for w, mu, inv, logdet in comps:
        d = x - mu
        lp.append(np.log(w) - 0.5 * (d @ inv * d).sum(1) - 0.5 * logdet)
    lp = np.stack(lp)
    m = lp.max(0)
    return m + np.log(np.exp(lp - m).sum(0))


def attached(M: np.ndarray, seed: np.ndarray, gap: int = 0) -> np.ndarray:
    """The pieces of M that touch `seed` (8-connected; with `gap`, pieces a pixel apart count as touching: a twig
    the camera broke in two)."""
    J = cv2.dilate(M.astype(np.uint8), np.ones((3, 3), np.uint8)) if gap else M.astype(np.uint8)
    n, lbl = cv2.connectedComponents(J, connectivity=8)
    if n <= 1:
        return M
    keep = np.zeros(n, bool)
    keep[np.unique(lbl[seed & M])] = True
    keep[0] = False
    return keep[lbl] & M


def window_middle(shape) -> np.ndarray:
    """The middle of a plant's window: an ellipse 0.44 of its width and height in radius."""
    m = np.zeros(shape, np.uint8)
    cv2.ellipse(m, (shape[1] // 2, shape[0] // 2), (int(shape[1] * 0.44), int(shape[0] * 0.44)), 0, 0, 360, 1, -1)
    return m > 0


def coarse(crop: np.ndarray, lab: np.ndarray, S: np.ndarray, R: np.ndarray, core: np.ndarray, out: np.ndarray, sp: dict) -> np.ndarray:
    """Step 1: the coarse edge, where colour and sharpness change between what is surely the plant and what is
    surely not. A graph cut on an image of lightness, the telling colour axis, and sharpness."""
    h, w = lab.shape[:2]
    fg0, bg0 = core > 0, out > 0
    # the colour axis (in a, b) along which the plant's patches and the not-plant patches differ most (Fisher)
    A = lab[..., 1:3]
    mf, mb = A[fg0].mean(0), A[bg0].mean(0)
    Sw = np.cov(A[fg0].T) + np.cov(A[bg0].T) + np.eye(2)
    wv = np.linalg.solve(Sw, mf - mb)
    wv = wv / max(float(np.linalg.norm(wv)), 1e-6)
    c1 = A @ wv
    c2 = A @ np.array([-wv[1], wv[0]], np.float32)
    sw = float(sp.get('sharp', 1.0))  # how much sharpness counts (0: colour alone)
    s8 = np.clip((np.log(S + 1e-4) - np.log(0.004)) / (np.log(0.06) - np.log(0.004)), 0, 1) * 255 * min(sw, 1.5)
    r8 = np.clip(R / 1.0, 0, 1) * 255 * min(sw, 1.5)
    third = (0.5 * s8 + 0.5 * r8) if sw > 0 else np.clip(c2 * 5 + 128, 0, 255)
    feat = np.dstack([np.clip(lab[..., 0] * 2.55, 0, 255), np.clip(c1 * float(sp.get('chroma', 6.0)) + 128, 0, 255), np.clip(third, 0, 255)]).astype(np.uint8)
    k = 1.0
    if max(h, w) > 700:  # the graph cut at half size; the edge itself is found at full size afterwards
        k = 0.5
    small = cv2.resize(feat, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else feat
    mask = np.full(small.shape[:2], cv2.GC_PR_BGD, np.uint8)
    rs = lambda m: cv2.resize(m.astype(np.uint8), (small.shape[1], small.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    # a first guess from the patches' own mixtures over the three channels
    x = feat.reshape(-1, 3).astype(np.float32)
    kk = int(sp.get('k', 4))
    llr = (mix_logp(x, mix_fit(x[fg0.ravel()], kk, reg=4.0)) - mix_logp(x, mix_fit(x[bg0.ravel()], kk, reg=4.0))).reshape(h, w)
    llr = cv2.GaussianBlur(llr, (0, 0), 1.5)
    # the window is drawn round the plant, as a graph cut is usually told: what lies in its middle is probably the
    # plant unless its colour and sharpness say plainly otherwise; the cut then moves wherever the evidence is
    # (`init`: colour starts instead from the patches' colours alone, for a plant that fills little of its window)
    if sp.get('init', 'middle') == 'middle':
        mask[rs(window_middle((h, w)) & (llr > float(sp.get('guess', -4.0))))] = cv2.GC_PR_FGD
    else:
        mask[rs(llr > float(sp.get('guess', 0.0)))] = cv2.GC_PR_FGD
    mask[rs(fg0)] = cv2.GC_FGD
    mask[rs(bg0)] = cv2.GC_BGD
    mask[0, :] = mask[-1, :] = cv2.GC_BGD
    mask[:, 0] = mask[:, -1] = cv2.GC_BGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.setRNGSeed(7)
    cv2.grabCut(small, mask, None, bgd, fgd, int(sp.get('iters', 4)), cv2.GC_INIT_WITH_MASK)
    M = (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)
    if k < 1:
        M = cv2.resize(M.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST) > 0
    M = (M | fg0) & ~bg0
    return attached(M, fg0)


def refine(lab: np.ndarray, M0: np.ndarray, core: np.ndarray, out: np.ndarray, sp: dict):
    """Step 2: the edge itself. In a band round the coarse edge a pixel is the plant where it stands clear of the
    local background and has the plant's colour rather than the background's; fronds are followed outward while
    attached. The local background is the mean (and spread) of what lies outside and has the not-plant colours, so
    the plant's own twigs beyond the coarse edge do not pull it. Returns the mask, the local background (Lab) and
    the colour evidence (log-likelihood ratio, plant over not-plant)."""
    h, w = M0.shape
    r_in, grow = int(sp.get('rin', 5)), int(sp.get('grow', 30))
    td, tl = float(sp.get('td', 2.2)), float(sp.get('tl', -2.0))
    sig = float(sp.get('bg_sigma', 6.0))
    fg0, bg0 = core > 0, out > 0
    M = M0.copy()
    B = llr = None
    floor = np.array([2.5, 1.5, 1.5], np.float32) * float(sp.get('noise', 1.0))
    x = lab.reshape(-1, 3)
    kk = int(sp.get('k', 4))
    for it in range(3):
        Mu = M.astype(np.uint8)
        sureF = (cv2.erode(Mu, ell(r_in)) > 0) | fg0
        band = (cv2.dilate(Mu, ell(grow if it == 0 else max(6, grow // 2))) > 0) & ~sureF & ~bg0
        outside = ~(cv2.dilate(Mu, ell(2)) > 0) | bg0
        near = outside & (cv2.dilate(Mu, ell(grow + 50)) > 0)
        llr = (mix_logp(x, mix_fit(lab[sureF], kk)) - mix_logp(x, mix_fit(lab[near] if near.sum() > 400 else lab[outside], kk))).reshape(h, w)
        wb = outside.astype(np.float32) / (1.0 + np.exp(np.clip(llr, -30, 30)))  # outside, and not the plant's colour
        wb = np.maximum(wb, bg0.astype(np.float32))
        B = local_mean_w(lab, wb, sig)
        var = local_mean_w((lab - B) ** 2, wb, sig * 1.5)
        sB = np.maximum(np.sqrt(var), floor)
        d = np.sqrt((((lab - B) / sB) ** 2).mean(2))
        e = (d > td) & (llr > tl)
        M = attached(sureF | (band & e), sureF, gap=1)
    M = cv2.morphologyEx(M.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0  # no single pixels
    M = attached(M | fg0, fg0 | (cv2.erode(M0.astype(np.uint8), ell(r_in)) > 0), gap=1)
    return M, B, llr


def ragged_foot(M: np.ndarray, Y: np.ndarray, core: np.ndarray, rag: int) -> np.ndarray:
    """A foot hidden behind grass or another plant: there is no edge to find there, so the sprite ends along its
    own lowest fronds. Over 2 x `rag` px above the cut's own lower boundary (column by column), only what is lighter
    than its surroundings stays (the fronds, not the gaps between them), the more strictly the lower: the end is
    the plant's own texture, never the line the cut happened to take."""
    h, w = M.shape
    has = M.any(0)
    yb = (h - 1 - np.argmax(M[::-1], axis=0)).astype(np.float32)
    yb[~has] = 0
    yb = cv2.medianBlur(yb[None, :].astype(np.float32), 5)[0]
    my = cv2.GaussianBlur(Y, (0, 0), 4.0)
    sd = np.sqrt(cv2.GaussianBlur((Y - my) ** 2, (0, 0), 4.0)) + 1e-3
    z = (Y - my) / sd
    yy = np.arange(h, dtype=np.float32)[:, None]
    u = np.clip((yy - (yb[None, :] - 2.0 * rag)) / (2.0 * rag), 0, 1)
    keep = z > (-1.6 + 3.0 * u)
    return M & keep


def solid(M: np.ndarray, llr: np.ndarray, sp: dict) -> np.ndarray:
    """Step 3: a bush is solid. Every hole in the mask is filled, but for a gap that is plainly the background's
    colour (and only if the plant is marked `gaps`: an open plant on bare earth)."""
    h, w = M.shape
    inv = (~M).astype(np.uint8)
    pad = cv2.copyMakeBorder(inv, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=1)
    cv2.floodFill(pad, None, (0, 0), 2)
    holes = pad[1:-1, 1:-1] == 1
    if not holes.any():
        return M
    body = M | holes
    if sp.get('gaps'):
        n, lbl, stats, _ = cv2.connectedComponentsWithStats(holes.astype(np.uint8), 8)
        gmin, glr = int(sp.get('gap_min', 40)), float(sp.get('gap_llr', -3.0))
        for i in range(1, n):
            if stats[i, cv2.CC_STAT_AREA] >= gmin:
                v = llr[lbl == i]
                if (v < glr).mean() >= float(sp.get('gap_share', 0.85)):
                    body[lbl == i] = False
    return body


def fringe(crop: np.ndarray, lab: np.ndarray, M: np.ndarray, Blab: np.ndarray, out: np.ndarray):
    """Step 4: the fringe. Alpha is exactly 1 on the body and the pixels there are the photograph's own; only the
    pixels on the edge itself (the body's outermost ring and the ring just outside it) are soft, by where each
    stands between the local plant colour and the local background, with the background's share taken out."""
    Mu = M.astype(np.uint8)
    inner = cv2.erode(Mu, np.ones((3, 3), np.uint8)) > 0
    outer = cv2.dilate(Mu, np.ones((3, 3), np.uint8)) > 0
    ring_in, ring_out = M & ~inner, outer & ~M & (out == 0)
    Bb = np.clip(cv2.cvtColor(Blab, cv2.COLOR_LAB2BGR), 0, 1)
    core_px = cv2.erode(Mu, ell(2)) > 0
    F = local_mean(crop, core_px if core_px.sum() > 20 else M, 2.0)
    alpha = M.astype(np.float32)
    rgb = crop.copy()
    soft = cv2.GaussianBlur(alpha, (0, 0), 0.8)
    for ring, lo, hi in ((ring_in, 0.5, 1.0), (ring_out, 0.0, 0.5)):
        ys, xs = np.nonzero(ring)
        if len(ys) == 0:
            continue
        C, f, b = crop[ys, xs], F[ys, xs], Bb[ys, xs]
        dv = f - b
        dd = (dv * dv).sum(1)
        a = np.clip(((C - b) * dv).sum(1) / dd.clip(1e-5), 0, 1)
        t = dd / (dd + 0.004)  # how far colour can be trusted here; else the antialiased edge
        a = np.clip(t * a + (1 - t) * soft[ys, xs], lo, hi)
        if hi == 1.0:
            a = np.where(a > 0.92, 1.0, a)
        alpha[ys, xs] = a
        aa = a[:, None]
        dec = (C - (1 - aa) * b) / aa.clip(0.25)
        dec = np.clip(dec, np.minimum(f, C) - 0.06, np.maximum(f, C) + 0.06)
        tt = np.clip((aa - 0.1) / 0.5, 0, 1)
        fixed = np.clip(dec * tt + f * (1 - tt), 0, 1)
        rgb[ys, xs] = np.where(aa >= 1.0, C, fixed)
    return alpha, rgb


def smooth_runs(mask: np.ndarray, win: int = 18, tol: float = 1.1, run: int = 44):
    """The stretches of a silhouette that run straight or in an even curve: where, over `run` px and more, the path
    along the edge is hardly longer than the chord across it. A cut along a drawn line or a rounded shape is; an edge
    of fronds is not. Returns the contours and, for each, a flag per point."""
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    res = []
    for c in cs:
        p = c[:, 0, :].astype(np.float32)
        n = len(p)
        if n < 4 * win:
            res.append((p, np.zeros(n, bool)))
            continue
        step = np.linalg.norm(np.roll(p, -1, 0) - p, axis=1)
        cum = np.concatenate([[0], np.cumsum(step)])
        idx = np.arange(n)
        a, b = (idx - win) % n, (idx + win) % n
        path = (cum[b] - cum[a]) % cum[-1]
        chord = np.linalg.norm(p[b] - p[a], axis=1)
        flat = path / np.maximum(chord, 1e-3) < tol
        # keep only long runs
        f2 = np.concatenate([flat, flat])
        keep = np.zeros(2 * n, bool)
        i = 0
        while i < 2 * n:
            if f2[i]:
                j = i
                while j < 2 * n and f2[j]:
                    j += 1
                if j - i + 2 * win >= run:
                    keep[max(0, i - win // 2):j + win // 2] = True
                i = j
            else:
                i += 1
        res.append((p, keep[:n] | keep[n:]))
    return res


# ---- a plant cut for its top (round three) --------------------------------------------------------------------


def curve(pts, X0: int, w: int):
    """A line drawn in the config (points in the frame, left to right) as a row for every column of the window,
    its corners rounded; beyond its ends it runs on at the slope it ends with (so that it crosses the plant's top
    edge there). Returns the rows and the columns of its two ends."""
    p = np.array(sorted(tuple(q) for q in pts), np.float32)
    xs = np.arange(w, dtype=np.float32) + X0
    y = np.interp(xs, p[:, 0], p[:, 1]).astype(np.float32)
    sl = (p[1, 1] - p[0, 1]) / max(float(p[1, 0] - p[0, 0]), 1.0)
    sr = (p[-1, 1] - p[-2, 1]) / max(float(p[-1, 0] - p[-2, 0]), 1.0)
    y = np.where(xs < p[0, 0], p[0, 1] + (xs - p[0, 0]) * sl, y)
    y = np.where(xs > p[-1, 0], p[-1, 1] + (xs - p[-1, 0]) * sr, y).astype(np.float32)
    span = float(p[-1, 0] - p[0, 0])
    y = cv2.GaussianBlur(y[None, :], (0, 0), max(2.0, span / 16), borderType=cv2.BORDER_REPLICATE)[0]
    return y, int(np.clip(round(p[0, 0] - X0), 0, w - 1)), int(np.clip(round(p[-1, 0] - X0), 0, w - 1))


def win_means(F: np.ndarray, h: int, g: int):
    """For every row taken as a boundary: the mean of F over the h rows above it (ending g above) and over the h
    rows below it (starting g below), column by column, then over 5 columns."""
    H = F.shape[0]
    c = np.cumsum(np.vstack([np.zeros((1, F.shape[1]), np.float64), F.astype(np.float64)]), axis=0)
    y = np.arange(H)
    a0, a1 = np.clip(y - g - h, 0, H), np.clip(y - g, 0, H)
    b0, b1 = np.clip(y + g, 0, H), np.clip(y + g + h, 0, H)
    A = (c[a1] - c[a0]) / np.maximum(a1 - a0, 1)[:, None]
    B = (c[b1] - c[b0]) / np.maximum(b1 - b0, 1)[:, None]
    return cv2.blur(A.astype(np.float32), (5, 1)), cv2.blur(B.astype(np.float32), (5, 1))


def seam(E: np.ndarray, ymin: np.ndarray, ymax: np.ndarray, soft: np.ndarray, smax: int, lam: float) -> np.ndarray:
    """The row for every column that gathers the most evidence, left to right, moving at most `smax` rows a column
    (each row moved costs `lam`). Rows outside [ymin, ymax] are not allowed; rows below `soft` cost dearly."""
    H, W = E.shape
    NEG = -1e9
    rows = np.arange(H)[:, None]
    Em = np.where((rows >= ymin[None, :]) & (rows <= ymax[None, :]), E.astype(np.float64), NEG)
    Em = Em - 40.0 * (rows > soft[None, :])
    D = np.full((H, W), NEG)
    P = np.zeros((H, W), np.int16)
    D[:, 0] = Em[:, 0]
    for x in range(1, W):
        prev = D[:, x - 1]
        best = np.full(H, NEG * 2)
        arg = np.zeros(H, np.int16)
        for dy in range(-smax, smax + 1):
            cand = np.full(H, NEG * 2)
            if dy >= 0:
                cand[dy:] = prev[:H - dy] - lam * dy
            else:
                cand[:H + dy] = prev[-dy:] + lam * dy
            m = cand > best
            best[m] = cand[m]
            arg[m] = dy
        D[:, x] = np.maximum(best + Em[:, x], NEG * 4)
        P[:, x] = arg
    y = np.zeros(W, np.int32)
    y[-1] = int(np.argmax(D[:, -1]))
    for x in range(W - 1, 0, -1):
        y[x - 1] = y[x] - int(P[y[x], x])
    return np.clip(y, 0, H - 1)


def top_seam(lab: np.ndarray, S: np.ndarray, core: np.ndarray, given: np.ndarray, sp: dict, apex: int | None = None) -> np.ndarray:
    """Step 1 for a plant cut for its top: the coarse top edge, one row for every column of the window (the plant's
    top and its neighbours'), where what lies below is foliage like the plant's and what lies above is not. The evidence is the
    difference between a strip below a row and a strip above it: first in how like the plant's patches the colour
    is and how sharp the picture is (his lens leaves what is behind soft); then, twice, in the likelihood of two
    mixtures over colour and sharpness learned from the strips on either side of the edge just found (the plant's
    patches with the lower one). The edge passes above the plant's patches and below the not-plant patches."""
    h, w = lab.shape[:2]
    k = 0.5 if w > 400 else 1.0
    rs = (lambda a, interp=cv2.INTER_AREA: cv2.resize(a, None, fx=k, fy=k, interpolation=interp)) if k < 1 else (lambda a, interp=None: a)
    labs = rs(lab)
    lS = rs(np.log(S + 1e-4))
    lS = (lS - float(np.median(lS))) / max(float(lS.std()), 1e-3)
    hs, ws = labs.shape[:2]
    hw, gap = max(4, int(round(float(sp.get('strip', 18)) * k))), max(1, int(round(2 * k)))
    # the allowed rows: above the plant's patches, below the not-plant patches; the edge is looked for across the
    # whole window (the neighbours' tops too), so that where the lower line meets it the edge is a real one
    cs, gs = rs(core.astype(np.uint8), cv2.INTER_NEAREST) > 0, rs(given.astype(np.uint8), cv2.INTER_NEAREST) > 0
    m = max(2, int(round(float(sp.get('margin', 10)) * k)))
    xl, xr = m, ws - 1 - m
    ymin = np.full(ws, m if apex is None else max(m, int(apex * k)), np.int32)  # `apex`: no frond of the plant reaches above this row
    ymax = np.full(ws, hs - 1 - m, np.int32)
    softmax = ymax.copy()
    for x in range(ws):
        cc = np.nonzero(cs[:, x])[0]
        if len(cc):
            softmax[x] = max(m, min(softmax[x], int(cc[0]) - 2))
        gg = np.nonzero(gs[:, x])[0]
        gg = gg[gg < softmax[x]]
        if len(gg):
            ymin[x] = min(int(gg[-1]) + 1, ymax[x])
    cols = slice(xl, xr + 1)
    smax, lam = int(sp.get('slope', 3)), float(sp.get('stiff', 0.12))
    sw = float(sp.get('sharp', 1.0))

    def norm(e):
        return np.clip(e / max(float(e[:, cols].std()), 1e-6), -3, 3)

    def solve(e):
        return seam(norm(e)[:, cols], ymin[cols], ymax[cols], softmax[cols], smax, lam)

    # first: how unlike the plant's patches the colour is (above, less below), and how much sharper below
    x = labs.reshape(-1, 3)
    nll = np.clip(-mix_logp(x, mix_fit(lab[core > 0], int(sp.get('k', 4)), reg=4.0)), 0, 30).reshape(hs, ws).astype(np.float32)
    A1, B1 = win_means(nll, hw, gap)
    A2, B2 = win_means(lS, hw, gap)
    y = solve(norm(A1 - B1) + sw * norm(B2 - A2))
    # then, twice: two mixtures (colour and sharpness) learned from the strips on either side of the edge found
    rows = np.arange(hs)[:, None]
    feat = np.dstack([labs, lS * 8.0 * sw]).reshape(-1, 4)
    for _ in range(int(sp.get('iters', 2))):
        yy = np.full(ws, -10 ** 6)
        yy[cols] = y
        inside = ((rows >= yy[None, :] + gap) & (rows < yy[None, :] + gap + 2 * hw) & (yy[None, :] > -10 ** 5)) | cs
        outside = (rows < yy[None, :] - gap) & (rows >= yy[None, :] - gap - 2 * hw) & (yy[None, :] > -10 ** 5)
        if inside.sum() < 200 or outside.sum() < 200:
            break
        llr = np.clip(mix_logp(feat, mix_fit(feat[inside.ravel()], 4, reg=4.0)) - mix_logp(feat, mix_fit(feat[outside.ravel()], 4, reg=4.0)), -8, 8)
        llr = cv2.GaussianBlur(llr.reshape(hs, ws).astype(np.float32), (0, 0), 1.0)
        A, B = win_means(llr, hw, gap)
        y = solve(B - A)
    # back to the window's own pixels; level beyond the ends
    return np.interp(np.arange(w), (np.arange(xl, xr + 1) + 0.5) / k, (y + 0.5) / k).astype(np.float32)


def refine_top(lab: np.ndarray, S: np.ndarray, body0: np.ndarray, core: np.ndarray, out: np.ndarray, sp: dict):
    """Step 2 for a plant cut for its top: the edge itself, frond by frond, along the top only. `body0` is
    everything below the coarse top edge (to the window's foot, so that no other edge is touched). In a band from
    `rin` px under that edge to `grow` px above it every pixel is judged by itself: it is the plant where its
    colour is likelier under a mixture learned from the strip just under the edge than under one learned from the
    strip just above it (learned twice: from the coarse edge, then from the edge found), or where it is sharp and
    what is behind is soft (the local-sharpness matte, at two scales; it counts only where the foliage under the
    edge is at least 1.5 times as sharp as what lies above it, which at his usual 7 m is seldom: the brush a row
    behind is still inside the depth of field), and where it is attached to the body. So a frond or a stalk is
    followed up as far as it stays attached, and a bay between fronds is opened as deep as `rin`. Where the two
    strips have the same colours (sage against sage in one light) nothing tells them apart and the edge comes out
    as noise about the coarse one: `found` measures that, and such a plant is left out."""
    h, w = body0.shape
    r_in, grow = int(sp.get('rin', 30)), int(sp.get('grow', 40))
    tl = float(sp.get('tl', 0.0))
    fg0, bg0 = core > 0, out > 0
    M = body0.copy()
    x = lab.reshape(-1, 3)
    kk = int(sp.get('k', 4))
    L = lab[..., 0]
    sureF = (cv2.erode(body0.astype(np.uint8), ell(r_in)) > 0) | fg0  # the band reaches `rin` px under the coarse edge, no deeper
    under = (sureF & (cv2.dilate((~body0).astype(np.uint8), ell(r_in + 70)) > 0)) | fg0
    lS = 0.5 * (np.log(S + 1e-4) + np.log(detail_fine(L / 100.0) + 1e-4))
    above = ~(cv2.dilate(body0.astype(np.uint8), ell(12)) > 0) & (cv2.dilate(body0.astype(np.uint8), ell(grow + 50)) > 0) & ~bg0
    s_in = float(np.median(lS[under])) if under.any() else 0.0
    s_out = float(np.median(lS[above])) if above.sum() > 200 else s_in
    sep = s_in - s_out  # log ratio of sharpness, plant over what is behind
    trust = float(np.clip((sep - np.log(1.5)) / (np.log(2.5) - np.log(1.5)), 0, 1)) * float(sp.get('matte', 1.0))
    sharp = 1.0 / (1.0 + np.exp(-(lS - 0.5 * (s_in + s_out)) / max(0.25 * sep, 0.05))) if trust > 0 else np.zeros((h, w), np.float32)
    strip = int(sp.get('strip', 18)) + 10
    llr = np.zeros((h, w), np.float32)
    for it in range(2):
        Mu = M.astype(np.uint8)
        fgs = ((M & (cv2.dilate(1 - Mu, ell(strip)) > 0)) | fg0) & ~bg0
        bgs = (~M & (cv2.dilate(Mu, ell(strip)) > 0)) | bg0
        if fgs.sum() < 200 or bgs.sum() < 200:
            break
        llr = (mix_logp(x, mix_fit(lab[fgs], kk)) - mix_logp(x, mix_fit(lab[bgs], kk))).reshape(h, w).astype(np.float32)
        llr = cv2.GaussianBlur(llr, (0, 0), 0.7)
        band = (cv2.dilate(body0.astype(np.uint8), ell(grow)) > 0) & ~sureF & ~bg0
        e = (llr > tl) | (trust * sharp > 0.5)
        M = attached(sureF | (band & e), sureF, gap=1)
    M = cv2.morphologyEx(M.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
    M = attached(M | fg0, sureF, gap=1)
    return M, None, llr, trust


def detail_fine(Y: np.ndarray) -> np.ndarray:
    """The energy of the finest detail pooled over 1.5 px (detail() pools over 3): the second scale of the matte."""
    g1 = cv2.GaussianBlur(Y, (0, 0), 0.8)
    return np.sqrt(cv2.GaussianBlur((Y - g1) ** 2, (0, 0), 1.5))


def ragged_low(M: np.ndarray, Y: np.ndarray, ylow: np.ndarray, rag: int) -> np.ndarray:
    """The lower end of a plant cut for its top: nothing below the lower line, and over 2 x `rag` px above it only
    what is lighter than its surroundings stays (the fronds, not the gaps between them), the more strictly the
    lower: the end is the plant's own texture, as ragged_foot() makes it, along a line that is given (the distance
    is taken from the line whichever way it runs, so a steep side is as ragged as the foot)."""
    h, w = M.shape
    my = cv2.GaussianBlur(Y, (0, 0), 4.0)
    sd = np.sqrt(cv2.GaussianBlur((Y - my) ** 2, (0, 0), 4.0)) + 1e-3
    z = (Y - my) / sd
    under = np.arange(h, dtype=np.float32)[:, None] >= ylow[None, :]
    dist = cv2.distanceTransform((~under).astype(np.uint8), cv2.DIST_L2, 3)  # from the line, whichever way it runs
    u = np.clip(1.0 - dist / (2.0 * rag), 0, 1)
    return M & (z > (-1.6 + 3.0 * u)) & ~under


def fringe_soft(crop: np.ndarray, M: np.ndarray, out: np.ndarray, width: int = 2):
    """Step 4, round three: a fringe two pixels deep on either side of the edge (four across), following the frond
    tips. Alpha is where each pixel stands between the local plant colour (the mean of the body just inside) and
    the local background (the mean of what lies just outside), where those two differ enough to tell; where they
    do not (the plant's own lower end) it is the distance from the edge. The body inside the fringe is alpha 1 and
    the photograph's own pixels; in the fringe the background's share is taken out of the colour."""
    Mu = M.astype(np.uint8)
    din = cv2.distanceTransform(Mu, cv2.DIST_L2, 3)
    dout = cv2.distanceTransform(1 - Mu, cv2.DIST_L2, 3)
    deep, far = M & (din > width + 0.5), ~M & (dout > width + 0.5)
    F = local_mean(crop, deep if deep.sum() > 20 else M, 2.5)
    Bg = local_mean(crop, far, 3.0)
    dv = F - Bg
    dd = (dv * dv).sum(2)
    a_c = np.clip(((crop - Bg) * dv).sum(2) / dd.clip(1e-5), 0, 1)
    sd = np.where(M, din - 0.5, -(dout - 0.5))
    a_g = np.clip(0.5 + sd / (2.0 * width), 0, 1)
    t = dd / (dd + 0.004)
    a = t * a_c + (1 - t) * a_g
    alpha = M.astype(np.float32)
    rgb = crop.copy()
    rings = ((M & (din <= 1.5), 0.5, 1.0), (M & (din > 1.5) & (din <= width + 0.5), 0.8, 1.0),
             (~M & (dout <= 1.5) & (out == 0), 0.0, 0.6), (~M & (dout > 1.5) & (dout <= width + 0.5) & (out == 0), 0.0, 0.3))
    for ring, lo, hi in rings:
        ys, xs = np.nonzero(ring)
        if len(ys) == 0:
            continue
        av = np.clip(a[ys, xs], lo, hi)
        if hi == 1.0:
            av = np.where(av > 0.9, 1.0, av)
        alpha[ys, xs] = av
        C, f, b = crop[ys, xs], F[ys, xs], Bg[ys, xs]
        aa = av[:, None]
        dec = (C - (1 - aa) * b) / aa.clip(0.25)
        dec = np.clip(dec, np.minimum(f, C) - 0.06, np.maximum(f, C) + 0.06)
        tt = np.clip((aa - 0.1) / 0.5, 0, 1)
        rgb[ys, xs] = np.where(aa >= 1.0, C, np.clip(dec * tt + f * (1 - tt), 0, 1))
    return alpha, rgb


def found_share(lab: np.ndarray, S: np.ndarray, M: np.ndarray, cl: int, cr: int):
    """How much of a top edge was found, measured on the photograph and not on the cut's own evidence: for every
    column, the colour (Lab) and the sharpness of a 12 px strip just under the plant's topmost pixel against a
    12 px strip just above it. A column counts as found where the colours differ by 9 and more, or the picture
    below is 1.6 times as sharp as above. Returns the share of columns found and the median colour difference."""
    h, w = M.shape
    has = M.any(0)
    yt = np.argmax(M, axis=0).astype(np.float32)
    yt = cv2.medianBlur(yt[None, :], 5)[0].astype(np.int32)
    lb = cv2.blur(lab, (7, 1))
    ls = cv2.blur(np.log(S + 1e-4), (7, 1))
    n = ok = 0
    des = []
    for x in range(cl + 4, cr - 3):
        if not has[x]:
            continue
        y = int(yt[x])
        a0, a1, b0, b1 = y - 16, y - 4, y + 4, y + 16
        if a0 < 0 or b1 > h:
            continue
        de = float(np.linalg.norm(lb[b0:b1, x].mean(0) - lb[a0:a1, x].mean(0)))
        ds = float(ls[b0:b1, x].mean() - ls[a0:a1, x].mean())
        n += 1
        ok += de >= 9.0 or ds >= np.log(1.6)
        des.append(de)
    return (ok / n if n else 0.0), (float(np.median(des)) if des else 0.0)


def no_scraps(M: np.ndarray, least: int) -> np.ndarray:
    """Scraps a pixel away from the plant go: of the pieces not joined to the largest, only those of `least` px and
    more stay (a frond the camera broke in two is followed across one pixel while the edge is found; what is left
    hanging in the air afterwards is not kept)."""
    n, lbl, st, _ = cv2.connectedComponentsWithStats(M.astype(np.uint8), 8)
    if n <= 2:
        return M
    big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    keep = np.array([False] + [i == big or st[i, cv2.CC_STAT_AREA] >= least for i in range(1, n)])
    return keep[lbl]


def cut_top(sp: dict, sources: dict, want_debug: bool = False):
    """One plant (or a clump) cut for its top: the top edge is found between the two ends of a lower line given in
    the config (`low`, drawn inside the plant from where its left shoulder ends to where its right one does, well
    under its widest point); below that line the sprite ends along its own fronds."""
    im = frame(sp['src'], sources)
    x0, y0, x1, y1 = sp['box']
    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(im.shape[1], x1), min(im.shape[0], y1)
    crop = im[Y0:Y1, X0:X1].copy()
    shape = crop.shape[:2]
    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB)
    Yl = crop @ LUMA
    S, _ = detail(Yl)
    ylow, cl, cr = curve(sp['low'], X0, shape[1])
    ylow = np.clip(ylow - Y0, 0, shape[0] - 1)
    core = polys(shape, sp['core'], X0, Y0)
    given = polys(shape, sp.get('out', []), X0, Y0)
    yy = np.arange(shape[0], dtype=np.float32)[:, None]
    core[yy >= ylow[None, :] - 4] = 0
    rag = int(sp.get('rag', 22))
    m = int(sp.get('margin', 10))
    yt = top_seam(lab, S, core, given, sp, (int(sp['apex']) - Y0) if 'apex' in sp else None)
    snap = int(sp.get('snap', 0))
    if snap:  # the lower line's two ends go to where the top edge found dips lowest near them (the plant's shoulders end there)
        pts = sorted([float(q[0]), float(q[1])] for q in sp['low'])
        for e in (0, -1):
            cx = int(round(pts[e][0] - X0))
            lo, hi = max(m + 2, cx - snap), min(shape[1] - m - 3, cx + snap)
            if hi > lo:
                xs = lo + int(np.argmax(yt[lo:hi + 1]))
                pts[e] = [float(xs + X0), float(yt[xs] - 6 + Y0)]
        pts = [pts[0]] + [q for q in pts[1:-1] if pts[0][0] + 10 < q[0] < pts[-1][0] - 10] + [pts[-1]]
        ylow, cl, cr = curve(pts, X0, shape[1])
        ylow = np.clip(ylow - Y0, 0, shape[0] - 1)
    body0 = yy >= yt[None, :]
    M0 = body0 & (yy < ylow[None, :])
    out = given.copy()
    out[:m, :] = 1
    out[:, :m] = out[:, -m:] = 1
    M1, Blab, llr, trust = refine_top(lab, S, body0, core, out, sp)
    found, contrast = found_share(lab, S, M1 & (yy < ylow[None, :]), cl, cr)
    M1 = ragged_low(M1, Yl, ylow, rag)
    M1 = cv2.morphologyEx(M1.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
    seedm = (core > 0) & M1
    M1 = attached(M1, seedm if seedm.any() else M1, gap=1)
    M = solid(M1, llr, sp)
    # the body is solid; among the frond tips (within `rin` px of the coarse edge) a gap that has the colour of
    # what is behind stays open
    n, lbl, st, _ = cv2.connectedComponentsWithStats((M & ~M1).astype(np.uint8), 8)
    tips = ~(cv2.erode(body0.astype(np.uint8), ell(int(sp.get('rin', 30)))) > 0)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= 12:
            comp = lbl == i
            if tips[comp].mean() >= 0.6 and float(llr[comp].mean()) < 0:
                M[comp] = False
    M = no_scraps(M, int(sp.get('scrap', 150)))
    alpha, rgb = fringe_soft(crop, M, given)
    # the window must hold the whole sprite: what touches its rim was cut by it (a straight edge)
    inner = np.zeros(shape, bool)
    inner[m + 2:shape[0] - 2, m + 2:shape[1] - m - 2] = True
    rim = int((M & ~inner).sum())
    # and how much of its top lies on the floor of the band the edge was looked for in (`rin` px under the coarse
    # edge): there nothing in the band was taken for the plant, and the "edge" is that line, not a found one
    floor = cv2.morphologyEx(cv2.erode(body0.astype(np.uint8), ell(int(sp.get('rin', 30)))), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    sil = cv2.morphologyEx(M.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
    upper = yy < ylow[None, :] - 2.0 * rag
    onfloor = int((sil & (cv2.dilate(floor, ell(2)) > 0) & upper).sum()) // 2
    return finish(sp, crop, core, given, out, M0, M, alpha, rgb, X0, Y0, want_debug,
                  top={'found': found, 'contrast': contrast, 'ylow': ylow, 'rim': rim, 'floor': onfloor, 'span': cr - cl, 'matte': trust})


def cut_foot(sp: dict, sources: dict, want_debug: bool = False):
    """One plant with its real foot, standing on bare earth: every pixel of its window is judged by itself, the
    plant's colours (a mixture learned from its patches, then twice from the cut itself) against the ground's
    (learned from the window's rim and the not-plant patches, then from what lies clear of the cut); the plant is
    what has its colours and is attached to its patches. Nothing below where the stem meets the ground (`base`).
    The body is solid, but a gap that is plainly the ground's colour stays open (earth seen between branches is
    not the plant). The fringe as for a plant cut for its top."""
    im = frame(sp['src'], sources)
    x0, y0, x1, y1 = sp['box']
    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(im.shape[1], x1), min(im.shape[0], y1)
    crop = im[Y0:Y1, X0:X1].copy()
    shape = crop.shape[:2]
    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB)
    core = polys(shape, sp['core'], X0, Y0)
    given = polys(shape, sp.get('out', []), X0, Y0)
    out = given.copy()
    m = int(sp.get('margin', 10))
    out[:m, :] = out[-m:, :] = 1
    out[:, :m] = out[:, -m:] = 1
    by = int(round(sp['base'][1] - Y0))
    out[max(0, by + 2):, :] = 1
    core[out > 0] = 0
    fg0, bg0 = core > 0, out > 0
    rim = np.ones(shape, bool)
    rm = int(sp.get('rim', 28))
    rim[rm:-rm, rm:-rm] = False
    rim[max(0, by + 2):, :] = True
    x = lab.reshape(-1, 3)
    kk, tl = int(sp.get('k', 4)), float(sp.get('tl', 0.0))
    M, llr = fg0.copy(), None
    for it in range(3):
        fgs = fg0 if it == 0 else (M | fg0)
        bgs = (rim & ~fg0) | bg0 if it == 0 else (~(cv2.dilate(M.astype(np.uint8), ell(int(sp.get('clear', 10)))) > 0) | bg0)
        llr = (mix_logp(x, mix_fit(lab[fgs], kk)) - mix_logp(x, mix_fit(lab[bgs], kk))).reshape(shape).astype(np.float32)
        llr = cv2.GaussianBlur(llr, (0, 0), 0.7)
        cls = (llr > tl) & ~bg0
        M = attached(cls, fg0 & cls, gap=1)  # the patches say which pieces are the plant; they are not themselves kept
    M0 = M.copy()
    M = cv2.morphologyEx(M.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
    M = attached(M, fg0 & M, gap=1)
    M = solid(M, llr, dict(sp, gaps=True, gap_min=int(sp.get('gap_min', 8)), gap_llr=float(sp.get('gap_llr', -0.5)), gap_share=float(sp.get('gap_share', 0.6))))
    M = no_scraps(M, int(sp.get('scrap', 300)))
    alpha, rgb = fringe_soft(crop, M, given)
    return finish(sp, crop, core, given, out, M0, M, alpha, rgb, X0, Y0, want_debug)


def cut(sp: dict, sources: dict, want_debug: bool = False):
    """One plant: its colour (edge-cleaned, not yet bled), its alpha and its foot, at its atlas scale."""
    if sp.get('mode') == 'top':
        return cut_top(sp, sources, want_debug)
    if sp.get('mode') == 'foot':
        return cut_foot(sp, sources, want_debug)
    im = frame(sp['src'], sources)
    x0, y0, x1, y1 = sp['box']
    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(im.shape[1], x1), min(im.shape[0], y1)
    crop = im[Y0:Y1, X0:X1].copy()
    shape = crop.shape[:2]
    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB)
    Yl = crop @ LUMA
    S, R = detail(Yl)
    if 'core' in sp:
        core = polys(shape, sp['core'], X0, Y0)
    else:  # no patch given: the middle of the window
        core = np.zeros(shape, np.uint8)
        cv2.ellipse(core, (shape[1] // 2, int(shape[0] * 0.45)), (int(shape[1] * 0.1), int(shape[0] * 0.1)), 0, 0, 360, 1, -1)
    out = polys(shape, sp.get('out', []), X0, Y0)
    given = out.copy()
    m = int(sp.get('margin', 10))  # the window's own rim is not the plant
    out[:m, :] = out[-m:, :] = 1
    out[:, :m] = out[:, -m:] = 1
    hidden = bool(sp.get('footHidden'))
    if 'base' in sp and not hidden:  # nothing below where the stem meets the ground
        out[max(0, int(round(sp['base'][1] - Y0)) + 2):, :] = 1
    if hidden and 'foot_y' in sp:
        out[min(shape[0], int(round(sp['foot_y'] - Y0)) + int(sp.get('rag', 26))):, :] = 1
    core[out > 0] = 0
    if hidden and 'foot_y' in sp:  # the plant's patches end above where its fronds are let end by themselves
        core[max(0, int(round(sp['foot_y'] - Y0)) - int(sp.get('rag', 26)) - 8):, :] = 0
    M0 = coarse(crop, lab, S, R, core, out, sp)
    M1, Blab, llr = refine(lab, M0, core, out, sp)
    if hidden:
        M1 = ragged_foot(M1, Yl, core, int(sp.get('rag', 26)))
        M1 = cv2.morphologyEx(M1.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
        M1 = attached(M1, (core > 0) & M1, gap=1)  # the patches are not kept for their own sake: no patch's edge may show
    M = solid(M1, llr, sp)
    alpha, rgb = fringe_soft(crop, M, out) if sp.get('fringe') == 'soft' else fringe(crop, lab, M, Blab, out)
    return finish(sp, crop, core, given, out, M0, M, alpha, rgb, X0, Y0, want_debug)


def finish(sp: dict, crop: np.ndarray, core: np.ndarray, given: np.ndarray, out: np.ndarray, M0: np.ndarray, M: np.ndarray,
           alpha: np.ndarray, rgb: np.ndarray, X0: int, Y0: int, want_debug: bool, top: dict | None = None) -> dict:
    """The end of a cut, either way: the measures, the reduction to the atlas scale, the foot. `top`: what the
    top-edge cut found (its lower line and its measures), for a plant cut for its top."""
    shape = crop.shape[:2]
    # a check on the tool itself: the length of silhouette that lies along the edge of a patch drawn by eye
    rim = cv2.morphologyEx((core > 0).astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) | cv2.morphologyEx(given, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    if top is None and sp.get('init', 'middle') == 'middle':
        rim |= cv2.morphologyEx(window_middle(shape).astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    rim = cv2.dilate(rim, ell(2)) > 0
    sil = cv2.morphologyEx(M.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
    hug = int((sil & rim).sum()) // 2
    k = float(sp.get('scale', 1.0))
    if k > 1:
        raise SystemExit(f"wyoming_sprites: {sp['id']} would be enlarged")
    full_alpha = alpha
    if k < 1:
        pm = cv2.resize(rgb * alpha[..., None], None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        a2 = cv2.resize(alpha, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        rgb2 = pm / a2[..., None].clip(1e-4)
        small = cv2.resize(rgb, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        rgb = np.where(a2[..., None] > 0.02, rgb2, small).astype(np.float32)
        alpha = a2
    alpha = np.where(alpha > 0.996, 1.0, alpha).astype(np.float32)
    alpha[alpha < 0.02] = 0
    ys, xs = np.nonzero(alpha > 0.02)
    if len(ys) == 0:
        raise SystemExit(f"wyoming_sprites: {sp['id']} came out empty")
    ty0, ty1, tx0, tx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    a_t = alpha[ty0:ty1, tx0:tx1]
    hh, ww = a_t.shape
    if sp.get('footHidden') or 'base' not in sp:  # the middle of the sprite's own ragged lower end
        rows = a_t[int(hh * 0.88):]
        cols = np.nonzero(rows.sum(0) > 0)[0]
        bx = float(np.average(cols, weights=rows.sum(0)[cols])) if len(cols) else ww / 2
        by = float(hh)
    else:
        bx, by = (sp['base'][0] - X0) * k - tx0, (sp['base'][1] - Y0) * k - ty0
    res = {'rgb': np.clip(rgb[ty0:ty1, tx0:tx1], 0, 1), 'alpha': a_t,
           'base': [float(np.clip(bx, 0, ww)), float(np.clip(by, 0.66 * hh, hh))]}
    # what is measured: smooth stretches of silhouette away from the foot, and sharpness over the body
    body = a_t > 0.5
    runs = smooth_runs(body)
    foot_y = hh * (1.0 - float(sp.get('foot', 0.12 if top is None else 0.34)))
    sm = sum(int((f & (p[:, 1] < foot_y)).sum()) for p, f in runs)
    tot = sum(len(p) for p, f in runs)
    Yt = res['rgb'] @ LUMA
    _, Rt = detail(Yt)
    deep = cv2.erode(body.astype(np.uint8), ell(4)) > 0
    res['smooth'], res['edge'], res['hug'] = sm, tot, hug
    res['where'] = (sp['src'], X0, Y0, M)  # the cut in its frame: no two sprites may share a plant
    Yb = np.where(body, lin(res['rgb']) @ LUMA, np.nan)
    third = max(1, ww // 3)
    lft, rgt = float(np.nanmean(Yb[:, :third])), float(np.nanmean(Yb[:, -third:]))
    res['lit'] = 'left' if lft > rgt * 1.1 else 'right' if rgt > lft * 1.1 else 'front'
    res['sharp'] = float(np.median(Rt[deep])) if deep.sum() > 50 else float('nan')
    res['solid'] = float((a_t[cv2.erode(body.astype(np.uint8), ell(3)) > 0] >= 1.0).mean()) if body.sum() > 200 else 1.0
    if top is not None:
        res['found'], res['contrast'], res['low'], res['rim'] = top['found'], top['contrast'], top['ylow'], top['rim']
        res['floor'], res['matte'] = top['floor'] / max(top['span'], 1), top['matte']
    if want_debug:
        res['debug'] = (crop, M0, M, core, out, X0, Y0, full_alpha, runs, k, (tx0, ty0))
    return res


def stats(s: dict):
    """The light and the colour of a plant's lit foliage (linear luminance at its upper quartile; Lab chroma)."""
    a = s['alpha'] > 0.9
    if a.sum() < 20:
        a = s['alpha'] > 0.3
    Y = lin(s['rgb'])[a] @ LUMA
    p75 = float(np.percentile(Y, 75))
    lab = cv2.cvtColor(s['rgb'], cv2.COLOR_BGR2LAB)[a]
    lit = lab[Y >= np.median(Y)]
    return p75, float(np.median(lit[:, 1])), float(np.median(lit[:, 2]))


def even(cuts: list, specs: list, target: dict | None = None) -> dict:
    """Even the light: one gain per sprite (the same for every pixel of it), toward the lit-foliage tone of the
    reference sage; and, for sage, one shift of cast part of the way to the common one. Each sprite keeps its own
    shading. Returns the target (kept in the config, so one plant cut alone comes out as it does in the atlas)."""
    st = [stats(c) for c in cuts]
    if target is None:
        sage = [i for i, s in enumerate(specs) if s['kind'] == 'sage']
        ref = [i for i in sage if specs[i].get('ref')] or sage or list(range(len(specs)))
        target = {'Y': float(np.median([st[i][0] for i in ref])), 'a': float(np.median([st[i][1] for i in ref])),
                  'b': float(np.median([st[i][2] for i in ref]))}
    for i, (c, s) in enumerate(zip(cuts, specs)):
        own = 1.0 if s['kind'] == 'sage' else float(s.get('keep_light', 0.5))  # flowers and straw keep some of their own light
        g = target['Y'] / max(st[i][0], 1e-4)
        gain = float(np.clip(g ** own, 0.55, 2.2)) * float(s.get('gain', 1.0))
        rgb = enc(lin(c['rgb']) * gain).astype(np.float32)
        if s['kind'] == 'sage':
            lab = cv2.cvtColor(rgb, cv2.COLOR_BGR2LAB)
            _, a0, b0 = stats({'rgb': rgb, 'alpha': c['alpha']})
            pull = float(s.get('pull', 0.5))
            lab[..., 1] += (target['a'] - a0) * pull
            lab[..., 2] += (target['b'] - b0) * pull
            rgb = np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR), 0, 1)
        c['rgb'] = rgb
        c['gain'] = gain
    return target


def bleed(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Carry the edge colours outward into the transparent pixels (all of them), nearest first."""
    out = rgb.copy()
    w = np.clip(alpha * 4, 0, 1)
    known = alpha > 0.25
    acc = out * w[..., None]
    for s in (1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 64.0):
        num = cv2.GaussianBlur(acc, (0, 0), s)
        den = cv2.GaussianBlur(w, (0, 0), s)
        m = ~known & (den > 0.02)
        out[m] = (num / den[..., None].clip(1e-6))[m]
        known |= m
    if (~known).any():
        out[~known] = (rgb * w[..., None]).sum((0, 1)) / max(w.sum(), 1e-6)
    return out


def pack(cuts: list, max_w: int):
    """Shelves, tallest first. Returns the atlas size and each tile's corner (the tile is the sprite and PAD round it)."""
    order = sorted(range(len(cuts)), key=lambda i: -cuts[i]['alpha'].shape[0])
    pos = [None] * len(cuts)
    x = y = shelf = 0
    W = 0
    for i in order:
        h, w = cuts[i]['alpha'].shape
        tw, th = w + 2 * PAD, h + 2 * PAD
        if x + tw > max_w:
            x, y, shelf = 0, y + shelf, 0
        pos[i] = (x, y)
        x += tw
        shelf = max(shelf, th)
        W = max(W, x)
    return W, y + shelf, pos


def tones(px: np.ndarray, k: int, seed: int = 3) -> list:
    """k tones of a set of pixels (BGR float), dark to light, as sRGB 0..255 triples."""
    px = px.reshape(-1, 3).astype(np.float32)
    if len(px) > 60000:
        px = px[np.random.default_rng(seed).choice(len(px), 60000, replace=False)]
    cv2.setRNGSeed(seed)
    _, _, cen = cv2.kmeans(px, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 60, 1e-4), 4, cv2.KMEANS_PP_CENTERS)
    cen = cen[np.argsort(cen @ LUMA)]
    return [[int(round(float(v) * 255)) for v in c[::-1]] for c in cen]


def palette(cfg: dict) -> dict:
    """The ground's colours, measured in the frames: rectangles chosen by eye (in the config), and for each a rule:
    `all` (every pixel, clustered), `blocks` (means of 48 px blocks, clustered: the colour where bushes merge) or
    `dark` (a band of its darks: a bush's own shadow on the earth)."""
    out = {}
    for name, spec in cfg['earth'].items():
        px = []
        for r in spec['rects']:
            im = frame(r['src'], cfg['sources'])
            x0, y0, x1, y1 = r['box']
            c = im[y0:y1, x0:x1]
            g = float(r.get('gain', 1.0))
            if g != 1.0:
                c = enc(lin(c) * g).astype(np.float32)
            if spec['rule'] == 'blocks':
                n = int(spec.get('block', 48))
                c = cv2.resize(c, (max(1, c.shape[1] // n), max(1, c.shape[0] // n)), interpolation=cv2.INTER_AREA)
            elif spec['rule'] == 'dark':  # a band of the rectangle's darks: the shaded earth, not the black wood
                Y = c @ LUMA
                lo, hi = np.percentile(Y, spec.get('pct', [0, 100]))
                c = c[(Y >= lo) & (Y <= hi)]
            elif spec['rule'] == 'all':
                c = cv2.GaussianBlur(c, (0, 0), float(spec.get('blur', 1.5)))
            px.append(c.reshape(-1, 3))
        out[name] = tones(np.concatenate(px), int(spec['k']))
    return out


def over(tile: np.ndarray, alpha: np.ndarray, bg) -> np.ndarray:
    """Straight alpha over a flat ground, in sRGB as a browser blends; BGR 8-bit out."""
    b = np.array(bg[::-1], np.float32) / 255
    return ((tile * alpha[..., None] + b * (1 - alpha[..., None])) * 255 + 0.5).astype(np.uint8)


def label(img: np.ndarray, text: str, org, col=(255, 255, 255), size: float = 0.45) -> None:
    cv2.putText(img, text, org, cv2.FONT_HERSHEY_SIMPLEX, size, (0, 0, 0), 3, cv2.LINE_AA)
    cv2.putText(img, text, org, cv2.FONT_HERSHEY_SIMPLEX, size, col, 1, cv2.LINE_AA)


def qa(cuts: list, specs: list, bled: list, qa_dir: Path, earth: dict) -> None:
    """The sheets: every sprite at 1:1 on #2a2620 and on mid sage green-grey with its id, kind and size (sheets at
    most 1960 px wide and 1400 tall, so that each can be looked at pixel for pixel); and the two scatters."""
    qa_dir.mkdir(parents=True, exist_ok=True)
    for old in qa_dir.glob('sheet-*.png'):
        old.unlink()
    order = sorted(range(len(cuts)), key=lambda i: (-cuts[i]['alpha'].shape[0], specs[i]['id']))
    panels = []
    for i in order:
        a, t = cuts[i]['alpha'], bled[i]
        h, w = a.shape
        cells = []
        for j, bg in enumerate((BGS['dark'], BGS['sage'])):
            cell = np.full((h + 2 * PAD, w + 2 * PAD, 3), bg[::-1], np.uint8)
            cell[PAD:PAD + h, PAD:PAD + w] = over(t, a, bg)
            if j == 0:  # the foot, a small tick at the cell's edge (not over the plant)
                by = int(round(cuts[i]['base'][1])) + PAD
                bx = int(round(cuts[i]['base'][0])) + PAD
                cv2.line(cell, (0, min(by, cell.shape[0] - 1)), (8, min(by, cell.shape[0] - 1)), (0, 0, 255), 1)
                cv2.line(cell, (bx, cell.shape[0] - 6), (bx, cell.shape[0]), (0, 0, 255), 1)
            cells.append(cell)
        pn = np.hstack(cells)
        s = specs[i]
        text = f"{s['id']} {s['kind']} {w}x{h} {s['heightFt']}ft lit:{s['litFrom']}{' clump' if s.get('clump') else ''}{' footHidden' if s.get('footHidden') else ' FOOT'}"
        tw = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)[0][0] + 10
        if tw > pn.shape[1]:
            pn = cv2.copyMakeBorder(pn, 0, 0, 0, tw - pn.shape[1], cv2.BORDER_CONSTANT, value=(60, 60, 60))
        strip = np.full((20, pn.shape[1], 3), 30, np.uint8)
        cv2.putText(strip, text, (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1, cv2.LINE_AA)
        panels.append(np.vstack([strip, pn]))
    sheets, sheet, y, roww, row = [], [], 0, 0, []

    def flush_row():
        nonlocal row, roww, y, sheet
        if row:
            H = max(q.shape[0] for q in row)
            if y + H > 1400 and sheet:
                sheets.append(sheet)
                sheet, y = [], 0
            row = [cv2.copyMakeBorder(q, 0, H - q.shape[0], 0, 6, cv2.BORDER_CONSTANT, value=(60, 60, 60)) for q in row]
            sheet.append(np.hstack(row))
            y += H + 6
            row, roww = [], 0

    for pn in panels:
        if roww + pn.shape[1] > 1954 and row:
            flush_row()
        row.append(pn)
        roww += pn.shape[1] + 6
    flush_row()
    if sheet:
        sheets.append(sheet)
    for n, sh in enumerate(sheets):
        W = max(r.shape[1] for r in sh)
        sh = [cv2.copyMakeBorder(r, 0, 6, 0, W - r.shape[1], cv2.BORDER_CONSTANT, value=(60, 60, 60)) for r in sh]
        cv2.imwrite(str(qa_dir / f'sheet-{n + 1:02d}.png'), np.vstack(sh))
    print(f'{len(sheets)} sheets')
    if len(cuts) >= 30:
        scatter_dense(cuts, specs, bled, qa_dir / 'scatter.png', earth)
        scatter_dense(cuts, specs, bled, qa_dir / 'scatter-100.png', earth, pitch=100)


def scatter_dense(cuts: list, specs: list, bled: list, path: Path, earth: dict, pitch: int | None = None, n: int = 200,
                  ppf: float = 200 / 3, cover: float = 0.75) -> None:
    """The bench imitated: about 200 on a tan ground in parallel projection (no shrinking with distance: one
    scale, a three-foot plant 200 px), in rows drawn back to front. The mass is continuous (the ground is made as
    wide as leaves it closed) and openings are then cut into it, two or three rows deep and three to five plants
    wide, until about `cover` of the ground is covered; a plant with a real foot only at the back of an opening (facing
    it), one to an opening; never one sprite beside itself. Every sprite stands with its lower end on its row's
    line. `pitch` is the distance between rows; left out, it is two thirds of the median crown's height at this
    scale, so that each nearer row hides the lower third of the row behind. Prints the count and the share
    covered."""
    crowns = [i for i, s in enumerate(specs) if s.get('footHidden')]
    footed = [i for i, s in enumerate(specs) if not s.get('footHidden')]
    hpx = {i: ppf * specs[i]['heightFt'] for i in range(len(specs))}
    if pitch is None:
        pitch = int(round(2 / 3 * float(np.median([hpx[i] for i in crowns]))))
    rows, per = 12, 21
    top = int(max(hpx.values())) + 30
    H = top + (rows - 1) * pitch + 40
    small = {}
    for i in range(len(specs)):
        a, tile = cuts[i]['alpha'], bled[i]
        h, w = a.shape
        k = min(1.0, hpx[i] / h)
        hh, ww = max(2, int(round(h * k))), max(2, int(round(w * k)))
        small[i] = (cv2.resize(tile * a[..., None], (ww, hh), interpolation=cv2.INTER_AREA), cv2.resize(a, (ww, hh), interpolation=cv2.INTER_AREA), k)

    # (rabbitbrush an eighth as often as sage, as the room plants it; the smallest scraps half as often)
    cost = {i: (8.0 if specs[i]['kind'] == 'rabbitbrush' else 1.0) * (2.0 if specs[i]['heightFt'] < 0.7 else 1.0) for i in range(len(specs))}
    orng = np.random.default_rng(5)
    openings = []  # a fixed list to take the first few from: none touching another (a row and two plants between)
    for _ in range(2000):
        r0, dp, wd = int(orng.integers(1, rows - 3)), int(orng.integers(2, 4)), int(orng.integers(3, 6))
        j0 = int(orng.integers(1, per - wd - 1))
        if all(r0 > q[0] + q[3] or q[0] > r0 + dp or j0 > q[1] + q[2] + 1 or q[1] > j0 + wd + 1 for q in openings):
            openings.append((r0, j0, wd, dp))

    def lay(W: int, holes: int):
        rng = np.random.default_rng(29)
        tan = np.array(earth['bare'][len(earth['bare']) // 2][::-1], np.float32) / 255
        g = rng.normal(0, 1, (H, W)).astype(np.float32)
        g = cv2.GaussianBlur(g, (0, 0), 1.2) * 0.05 + cv2.GaussianBlur(g, (0, 0), 14) * 0.25
        ground = np.clip(tan[None, None] * (1 + g[..., None]), 0, 1)
        covered = np.zeros((H, W), np.float32)
        empty, facing = set(), set()
        for r0, j0, wd, dp in openings[:holes]:
            empty |= {(r, j) for r in range(r0, r0 + dp) for j in range(j0, j0 + wd)}
            if r0 > 0:
                facing.add((r0 - 1, j0 + wd // 2))
        used = {i: 0.0 for i in range(len(specs))}
        placed_at, placed = {}, 0
        for r in range(rows):
            gy = top + r * pitch
            for j in range(per):
                if (r, j) in empty:
                    continue
                gx = (j + 0.5 + (0.25 if r % 2 else -0.25) + rng.uniform(-0.3, 0.3)) * W / per
                pool = footed if ((r, j) in facing and footed) else crowns
                near = {placed_at.get(q) for q in ((r, j - 1), (r, j - 2), (r - 1, j - 1), (r - 1, j), (r - 1, j + 1))}
                ok = [i for i in pool if i not in near] or pool
                lo = min(used[i] for i in ok)
                i = int(rng.choice([i for i in ok if used[i] <= lo + 0.5]))
                used[i] += cost[i]
                placed_at[(r, j)] = i
                pm, aa, k = small[i]
                hh, ww = aa.shape
                jy = gy + rng.uniform(-0.12, 0.12) * pitch
                X, Yp = int(round(gx - cuts[i]['base'][0] * k)), int(round(jy - cuts[i]['base'][1] * k))
                xa, ya, xb, yb = max(0, X), max(0, Yp), min(W, X + ww), min(H, Yp + hh)
                if xb > xa and yb > ya:
                    sa = aa[ya - Yp:yb - Yp, xa - X:xb - X][..., None]
                    ground[ya:yb, xa:xb] = pm[ya - Yp:yb - Yp, xa - X:xb - X] + ground[ya:yb, xa:xb] * (1 - sa)
                    covered[ya:yb, xa:xb] = np.maximum(covered[ya:yb, xa:xb], sa[..., 0])
                    placed += 1
        band = covered[top - int(0.6 * pitch):top + (rows - 1) * pitch]
        return ground, placed, float(band.mean()), len(set(placed_at.values()))

    W = per * 30
    for cand in range(per * 150, per * 30, -per * 4):  # the widest ground the mass still closes on
        if lay(cand, 0)[2] >= 0.95:
            W = cand
            break
    closed = lay(W, 0)[2]
    holes, res = 0, lay(W, 0)
    while res[2] > cover + 0.01 and holes < len(openings):
        holes += 1
        res = lay(W, holes)
    ground, placed, share, kinds = res
    print(f'{path.name}: {placed} plants ({kinds} different sprites) on {W}x{H}, {rows} rows {pitch} px apart, {W / per:.0f} px between plants in a row; '
          f'{closed:.0%} covered before the {holes} openings, {share:.0%} after')
    cv2.imwrite(str(path), (np.clip(ground, 0, 1) * 255 + 0.5).astype(np.uint8))


def debug_sheet(sp: dict, c: dict, path: Path, max_w: int = 1900) -> None:
    """For choosing the patches and judging the cut: the window with a grid in the frame's own coordinates and the
    patches (plant: green, not plant: red); the cut's edge on the photograph (yellow, and magenta where it runs
    smooth); the sprite at its atlas scale on #2a2620."""
    crop, M0, M, core, out, X0, Y0, alpha, runs, k, (tx0, ty0) = c['debug']
    v = (np.clip(crop, 0, 1) * 255).astype(np.uint8)
    v1 = v.copy()
    tint = v1.copy()
    tint[core > 0] = (0, 255, 0)
    tint[out > 0] = (0, 0, 255)
    v1 = cv2.addWeighted(v1, 0.72, tint, 0.28, 0)
    v2 = v1
    cs, _ = cv2.findContours(M0.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cv2.drawContours(v2, cs, -1, (255, 160, 0), 1)
    for p, f in runs:
        q = (p + [tx0, ty0]) / k
        for (x, y), fl in zip(q, f):
            cv2.circle(v2, (int(round(x)), int(round(y))), 0, (255, 0, 255) if fl else (0, 255, 255), -1)
    if 'base' in sp and not sp.get('footHidden'):
        cv2.drawMarker(v2, (int(sp['base'][0] - X0), int(sp['base'][1] - Y0)), (255, 0, 255), cv2.MARKER_CROSS, 16, 1)
    if 'low' in c:
        cv2.polylines(v2, [np.stack([np.arange(len(c['low'])), c['low']], 1).astype(np.int32)], False, (255, 255, 0), 1)
    g = 50 if max(v.shape[:2]) < 700 else 100
    for im in (v2,):
        for gx in range((X0 // g + 1) * g, X0 + v.shape[1], g):
            cv2.line(im, (gx - X0, 0), (gx - X0, 6), (0, 255, 255), 1)
            cv2.line(im, (gx - X0, v.shape[0] - 6), (gx - X0, v.shape[0]), (0, 255, 255), 1)
            label(im, str(gx), (gx - X0 + 2, 11), (0, 255, 255), 0.33)
        for gy in range((Y0 // g + 1) * g, Y0 + v.shape[0], g):
            cv2.line(im, (0, gy - Y0), (6, gy - Y0), (0, 255, 255), 1)
            cv2.line(im, (v.shape[1] - 6, gy - Y0), (v.shape[1], gy - Y0), (0, 255, 255), 1)
            label(im, str(gy), (8, gy - Y0 + 4), (0, 255, 255), 0.33)
    a = c['alpha']
    t = over(bleed(c['rgb'], a), a, BGS['dark'])
    cell = np.full((v.shape[0], t.shape[1] + 2 * PAD, 3), BGS['dark'][::-1], np.uint8)
    hh = min(t.shape[0], cell.shape[0] - PAD)
    cell[PAD:PAD + hh, PAD:PAD + t.shape[1]] = t[:hh]
    sheet = np.hstack([v2, cell])
    if sheet.shape[1] > max_w:
        s = max_w / sheet.shape[1]
        sheet = cv2.resize(sheet, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    label(sheet, f"{sp['id']} {a.shape[1]}x{a.shape[0]} smooth {c['smooth']}/{c['edge']} drawn {c['hug']} sharp {c['sharp']:.2f} solid {c['solid']:.3f}" + (f" found {c['found']:.2f} dE {c['contrast']:.0f}" if 'found' in c else ''), (4, sheet.shape[0] - 6), (255, 255, 255), 0.5)
    cv2.imwrite(str(path), sheet, [cv2.IMWRITE_JPEG_QUALITY, 92])


def px_per_ft(s: dict, c: dict, cfg: dict) -> float:
    """How many pixels of its frame a foot spans at a plant's distance. Round two's plants: one scale to a frame
    (`pxPerFt`). Round three's, in a frame taken from the saddle with its `horizon` row in the config: the camera
    stood `cameraFt` above level ground, so a foot at the plant spans (the row of the plant's foot - the horizon
    row) / cameraFt pixels, whatever the camera's tilt. A crown's foot is hidden: it is taken to lie three quarters
    of the crown's own height under the lowest point of its lower line."""
    src = cfg['sources'][s['src']]
    if s.get('pxPerFt'):
        return float(s['pxPerFt'])
    if s.get('mode') and 'horizon' in src:
        hpx = c['alpha'].shape[0] / float(s.get('scale', 1.0))
        yg = float(s['base'][1]) if s['mode'] == 'foot' else max(float(q[1]) for q in s['low']) + 0.75 * hpx
        return (yg - float(src['horizon'])) / float(cfg['cameraFt'])
    return float(src['pxPerFt'])


def write_atomic(path: Path, write) -> None:
    """Write to a temporary name beside the file, then rename over it: a build may read the file at any time."""
    tmp = path.with_name(f'.{path.stem}.tmp-{os.getpid()}{path.suffix}')
    write(tmp)
    os.replace(tmp, path)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=str(OUT))
    ap.add_argument('--qa', default=None, help='write the QA sheets here')
    ap.add_argument('--only', nargs='*', default=None, help='cut only these ids (no atlas written)')
    ap.add_argument('--debug', default=None, help='write each cut over its source window here')
    ap.add_argument('--all', action='store_true', help='with --only: plants marked skip too')
    ap.add_argument('--max-width', type=int, default=4096)
    ap.add_argument('--config', default=str(CONFIG), help='another config (for trying plants out)')
    args = ap.parse_args()
    cfg = json.loads(Path(args.config).read_text())
    specs = [s for s in cfg['sprites'] if not s.get('skip') or (args.only is not None and args.all)]
    ids = [s['id'] for s in cfg['sprites']]
    if len(set(ids)) != len(ids):
        raise SystemExit('wyoming_sprites: duplicate ids')
    if args.only is not None:
        specs = [s for s in specs if s['id'] in args.only or any(s['id'].startswith(o) for o in args.only)]
    cuts = []
    for s in specs:
        c = cut(s, cfg['sources'], want_debug=bool(args.debug))
        cuts.append(c)
        h, w = c['alpha'].shape
        print(f"{s['id']:9s} {s['kind']:11s} {w:4d}x{h:<4d} smooth {c['smooth']:4d}/{c['edge']:<5d} drawn {c['hug']:3d} sharp {c['sharp']:.2f} solid {c['solid']:.3f} lit {c['lit']}{' footHidden' if s.get('footHidden') else ''}" + (f" found {c['found']:.2f} dE {c['contrast']:.0f} floor {c['floor']:.2f} matte {c['matte']:.2f}{' RIM ' + str(c['rim']) if c['rim'] else ''}" if 'found' in c else ''))
    for s, c in zip(specs, cuts):  # the size from the frame's scale, the lit side from the sprite, unless the config says
        if 'heightFt' not in s:
            s['heightFt'] = round(c['alpha'].shape[0] / float(s.get('scale', 1.0)) / px_per_ft(s, c, cfg), 2)
        s.setdefault('litFrom', c['lit'])
    twice = []  # two crops of one plant: sprites from one frame must not share pixels
    for i in range(len(cuts)):
        for j in range(i):
            (sa, xa, ya, Ma), (sb, xb, yb, Mb) = cuts[i]['where'], cuts[j]['where']
            if sa != sb:
                continue
            x0, y0 = max(xa, xb), max(ya, yb)
            x1, y1 = min(xa + Ma.shape[1], xb + Mb.shape[1]), min(ya + Ma.shape[0], yb + Mb.shape[0])
            if x1 > x0 and y1 > y0:
                both = int((Ma[y0 - ya:y1 - ya, x0 - xa:x1 - xa] & Mb[y0 - yb:y1 - yb, x0 - xb:x1 - xb]).sum())
                if both > 0.02 * min(Ma.sum(), Mb.sum()):
                    twice.append(f"{specs[i]['id']} and {specs[j]['id']} share {both} px of {sa}")
    if twice:
        msg = 'wyoming_sprites: one plant twice: ' + '; '.join(twice)
        if args.only is None:
            raise SystemExit(msg)
        print(msg)  # trying plants out: say so and go on
    if args.debug:
        d = Path(args.debug)
        d.mkdir(parents=True, exist_ok=True)
        for s, c in zip(specs, cuts):
            debug_sheet(s, c, d / f"cut-{s['id']}.jpg")
    light = even(cuts, specs, cfg.get('light'))
    print('gain per sprite:', ' '.join(f"{s['id']} {c['gain']:.2f}" for s, c in zip(specs, cuts)))
    if 'light' not in cfg:
        print('light (put it in the config to fix it):', json.dumps({k: round(v, 4) for k, v in light.items()}))
    bled = [bleed(c['rgb'], c['alpha']) for c in cuts]
    earth = palette(cfg)
    if args.only is None:
        W, H, pos = pack(cuts, args.max_width)
        W, H = int(np.ceil(W / 4) * 4), int(np.ceil(H / 4) * 4)
        if W > 4096 or H > 4096:
            raise SystemExit(f'wyoming_sprites: atlas {W}x{H} is over 4096')
        atlas = np.zeros((H, W, 4), np.float32)
        filled = np.zeros((H, W), bool)
        sprites = []
        for s, c, (x, y) in zip(specs, cuts, pos):
            h, w = c['alpha'].shape
            # the tile: the sprite with PAD round it, the colour bled through all of it, alpha 0 outside the plant
            rgb = cv2.copyMakeBorder(c['rgb'], PAD, PAD, PAD, PAD, cv2.BORDER_CONSTANT, value=0)
            a = cv2.copyMakeBorder(c['alpha'], PAD, PAD, PAD, PAD, cv2.BORDER_CONSTANT, value=0)
            atlas[y:y + h + 2 * PAD, x:x + w + 2 * PAD, :3] = bleed(rgb, a)
            atlas[y:y + h + 2 * PAD, x:x + w + 2 * PAD, 3] = a
            filled[y:y + h + 2 * PAD, x:x + w + 2 * PAD] = True
            m = c['alpha'] > 0.5
            tone = (c['rgb'][m].mean(0) if m.any() else c['rgb'].reshape(-1, 3).mean(0))[::-1] * 255
            entry = {
                'id': s['id'], 'kind': s['kind'], 'rect': [x + PAD, y + PAD, w, h],
                'base': [round(x + PAD + c['base'][0], 1), round(y + PAD + c['base'][1], 1)],
                'heightFt': s['heightFt'], 'widthFt': round(s['heightFt'] * w / h, 2),
                'tone': [int(round(float(v))) for v in tone], 'litFrom': s['litFrom'], 'src': s['src'],
            }  # heightFt and litFrom were filled in above where the config leaves them out
            if s.get('footHidden'):
                entry['footHidden'] = True
            if s.get('clump'):
                entry['clump'] = True
            sprites.append(entry)
        # the gaps between tiles: the nearest sprite's colour too
        atlas[..., :3] = np.where(filled[..., None], atlas[..., :3], bleed(atlas[..., :3], filled.astype(np.float32)))
        from PIL import Image
        out = Path(args.out)
        out.mkdir(parents=True, exist_ok=True)
        rgba = (np.clip(atlas[..., [2, 1, 0, 3]], 0, 1) * 255 + 0.5).astype(np.uint8)
        write_atomic(out / 'sage-atlas.webp', lambda p: Image.fromarray(rgba, 'RGBA').save(p, 'WEBP', lossless=True, quality=100, method=6, exact=True))
        meta = {'atlas': 'sage-atlas.webp', 'size': [W, H], 'sprites': sprites, 'earth': earth}
        write_atomic(out / 'sage-atlas.json', lambda p: p.write_text(json.dumps(meta, indent=1)))
        kinds = {}
        for s in sprites:
            k = 'footed' if not s.get('footHidden') else 'clump' if s.get('clump') else 'crown'
            kinds[k] = kinds.get(k, 0) + 1
        hs = [c['alpha'].shape[0] for c in cuts]
        print(f'sage-atlas.webp {W}x{H}', (out / 'sage-atlas.webp').stat().st_size // 1024, 'KB;', len(sprites), 'sprites', kinds,
              f'; 250 px and taller: {sum(h >= 250 for h in hs)}')
    if args.qa:
        qa(cuts, specs, bled, Path(args.qa), earth)
        print('QA sheets in', args.qa)


if __name__ == '__main__':
    main()
