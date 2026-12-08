"""The Wyoming room's fine tree line: a colour atlas cut from Jack's own photographs.

Run through `PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh trees` (pipeline/wyoming_range.py, TREES), which
writes the atlas and its record beside the lab page. Reads the photographs' full-size files (the photo archive
and the Lightroom exports) and the site's renditions, read only.

`build_atlas(log=print)` returns `(atlas, record)`: `atlas` is uint8 [256, 5024, 4], the photographs' own
colour (display sRGB), straight alpha, the trees' edge colour bled under every transparent texel; `record`
is one dict per strip. The layout is the old 2512 x 128 luminance strip's (wyoming_range.stretch_trees) at
twice the scale: the same five boxes of the same four frames, the same overlaps and shoulders, so every
tree stands where it stood.

Each strip is cut and keyed at the size of the photograph's full-size file (the file the site's renditions
were made from: same framing, same edit, registered against the rendition to a hundredth of a pixel) and
only then reduced to the atlas: nothing is enlarged anywhere. If a full-size file is missing the rendition
is used and the log says so (IMG_2375's rendition is then 5 % short of the atlas: it would be enlarged).
The two iPhone frames are read from the photo archive (PHOTO_ARCHIVE), the two Nikon frames from the
Lightroom exports (PHOTO_EXPORTS): the same files pipeline/config/selection.csv names.

The matte, per strip, at the source's size:
  1. what is surely not tree, by colour, with the chroma smoothed (JPEG chroma is half size): the sky and
     the range behind (bluer than red and green, and not dark), cloud and the pale sky (bright), and, low in
     the strip, the sage (pale, nearly grey);
  2. a trimap from it: sure tree (the key's tree, shrunk), sure background (the key's background, shrunk),
     and between them a band of unknown that also takes in every thin dark line the key missed (a black
     top-hat of the luminance: bare branches);
  3. a local background colour B (sure background, normalised blurs, the nearest first) and local tree
     colours F (sure tree: the local mean, its darker half, its brighter half); in the unknown band alpha
     is how far the pixel lies from B toward the F that explains it best, and its colour is the pixel's own
     with the background's share taken out, held near that F;
  4. the sage flat at a strip's foot is found as a region (not by colour alone) and is background too:
     trunks that stand in it are kept, nothing else;
  5. specks that belong to no tree are dropped, the photograph's colour is premultiplied, reduced by area
     and un-premultiplied.
The strips are then given one gain and one small cast each so they sit together; each end is cut along a
path that keeps near the old shoulder but runs where a cut does not show (sky, the shade between two
crowns, behind the strip in front); they are laid back to front (Z_ORDER) and the edge colour is bled
under alpha 0.

A solid strip whose box reaches into the sage in front of its stand is cut higher up its frame by that much
(LIFT_SOLID; `lifted_px` and `box_px` in the record say by how much): its last row is then the stand's foot.

Only numpy, Pillow and OpenCV. Deterministic.
"""

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

from . import paths

PHOTOS_DIR = paths.DEFAULT_RENDITIONS_DIR
ARCHIVE = paths.DEFAULT_ARCHIVE
EXPORTS = paths.DEFAULT_EXPORTS

HEIGHT = 256
OVERLAP = 88  # neighbouring strips overlap by this many texels
SHOULDER = 128  # a strip's canopy comes down to the ground over this many texels at each end
ATLAS_WIDTH = 5024
LIFT_SOLID = True  # cut a solid strip higher up its frame where its foot would reach into the sage (see build_strip)

_WY = "By Location/2025 Wyoming/Wyoming - Moosehead Ranch - August 2025"
# frame -> (photo id, the rendition the old atlas read, the full-size file the renditions were made from:
# pipeline/config/selection.csv)
FRAMES = {
    "IMG_3263": ("wyoming-20250811-009", 2200,
                 ARCHIVE / _WY / "2025-08-11" / "IMG_3263__50F5DE16-68D1-481B-BAB3-35DB4E8CFF11.JPG"),
    "DSC_8667": ("wyoming-20250811-007", 2200, EXPORTS / "wyoming" / "DSC_8667_camera.jpg"),
    "DSC_8659": ("wyoming-20250811-006", 3200, EXPORTS / "wyoming" / "DSC_8659_camera.jpg"),
    # his 24 November edit, the whole 3:2 frame (8064 x 5376); the November 6 file was its rows 154 to 4690.
    # NOT RE-CUT YET (November 27, 2026): the committed atlas is still the November 6 cut. A re-cut from this file
    # lands the same box (4193,1968 to 8064,2580) but needs IMG_2375's key retuned first: his newer greens are limer,
    # the match then casts strip 3 bluer (1.08, 0.964, 1.122) and the crowns' edges come out teal. IMG_3263's
    # full-size file is also gone from the archive (November 17), so strips 0 and 4 would fall back to its 2200 px
    # rendition.
    "IMG_2375": ("wyoming-20250808-001", 3200, EXPORTS / "site-final-2026-11-27" / "IMG_2375.jpg"),
}

# The key's numbers, per frame (colours 0..1, display values).
#   blue:   background where B - (R+G)/2 exceeds e0 (soft to e1); a pixel darker than y_dark needs k more per
#           unit of darkness (dark shadow in a tree is often a little blue; the range never is that dark)
#   bright: background where the luminance exceeds y0 (soft to y1) and the saturation is under s1
#   sage:   the flat at the strip's foot, looked for below `from` (share of the box's height): pale (luminance
#           over y0), nearly grey (saturation under s1); in it only what is darker than `dark`, green or
#           red-brown and hangs from the trees above is kept (see ground())
#   thin:   black top-hat of the luminance, a disc of `k` atlas texels: lines darker than their surround by
#           more than `t` join the unknown band
#   band:   the unknown band's half width, atlas texels
#   pure:   what is taken as tree at its word (see matte_strip)
KEYS = {
    "IMG_3263": dict(blue=dict(e0=0.035, e1=0.10, y_dark=0.40, k=0.5, use_br=True),
                     bright=dict(y0=0.50, y1=0.60, s1=0.5),
                     sage={"from": 0.80, "y0": 0.33, "s1": 0.30, "dark": 0.27},
                     thin=dict(k=2.5, t=0.05), band=1.4,
                     pure=dict(y=0.30, dark_e=0.02, e=-0.05, sat=0.22, inside=1.2, hold=0.12, warm_y=0.60, mid_y=0.40, seed_e=-0.012, inside_e=0.03)),
    "DSC_8667": dict(blue=dict(e0=0.03, e1=0.075, y_dark=0.50, k=0.45),
                     bright=dict(y0=0.80, y1=0.88, s1=0.3),
                     sage={"from": 0.80, "y0": 0.42, "s1": 0.30, "dark": 0.30},
                     thin=dict(k=3.0, t=0.035), band=1.0,
                     pure=dict(y=0.30, dark_e=0.02, e=-0.05, sat=0.22, inside=1.2, hold=0.12, warm_y=0.60, mid_y=0.50, seed_e=-0.012, inside_e=0.08)),
    "DSC_8659": dict(blue=dict(e0=0.03, e1=0.075, y_dark=0.50, k=0.45),
                     bright=dict(y0=0.80, y1=0.88, s1=0.3),
                     sage={"from": 0.80, "y0": 0.42, "s1": 0.30, "dark": 0.30},
                     thin=dict(k=3.0, t=0.035), band=1.0,
                     pure=dict(y=0.30, dark_e=0.02, e=-0.05, sat=0.22, inside=1.2, hold=0.12, warm_y=0.60, mid_y=0.50, seed_e=-0.012, inside_e=0.08)),
    "IMG_2375": dict(blue=dict(e0=0.025, e1=0.07, y_dark=0.45, k=0.30),
                     bright=dict(y0=0.74, y1=0.84, s1=0.3),
                     sage=None,
                     thin=None, band=1.0,
                     pure=dict(y=0.28, dark_e=0.02, e=-0.05, sat=0.22, inside=1.2, hold=0.12, warm_y=0.60, mid_y=0.50, seed_e=-0.012, inside_e=0.08)),
}

# the tree line, left to right: frame, the box (x0, x1, y0, y1 as shares of the frame), solid below the
# canopy, width in atlas texels (twice the old strip's)
STRIPS = [
    ("IMG_3263", 0.00, 0.45, 0.02, 0.415, True, 518),
    ("DSC_8667", 0.40, 1.00, 0.36, 0.545, False, 1246),
    ("DSC_8659", 0.00, 1.00, 0.25, 0.485, False, 1636),
    ("IMG_2375", 0.52, 1.00, 0.366146, 0.480052, True, 1618),  # the 16:9 frame's 0.40 to 0.535, now of the 3:2 frame
    ("IMG_3263", 0.55, 0.86, 0.02, 0.415, True, 358),
]


def _sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _luma(c):
    return 0.299 * c[..., 0] + 0.587 * c[..., 1] + 0.114 * c[..., 2]


def _blur(a, sigma):
    return cv2.GaussianBlur(a, (0, 0), sigma, borderType=cv2.BORDER_REFLECT)


def _disc(r):
    r = max(1, int(round(r)))
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def _nblur(c, w, sigma):
    """The mean of c over the set w (a normalised blur), and the weight it rests on."""
    den = _blur(w, sigma)
    num = _blur(c * w[..., None], sigma)
    return num / np.maximum(den, 1e-6)[..., None], den


def _cascade(c, w, sigmas, floor=0.02):
    """c's local mean over the set w, from the nearest pixels where there are any, from farther where not."""
    out = np.broadcast_to((c * w[..., None]).sum((0, 1)) / max(float(w.sum()), 1.0), c.shape).astype(np.float32)
    for s in sorted(sigmas, reverse=True):
        m, den = _nblur(c, w, s)
        t = np.clip(den / floor, 0, 1)[..., None]
        out = out * (1 - t) + m * t
    return out


def _source(frame, log):
    pid, width, full = FRAMES[frame]
    rend = PHOTOS_DIR / pid / f"{width}.webp"
    if full.exists():
        with Image.open(full) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            a = np.asarray(im)
        if rend.exists():
            with Image.open(rend) as r:
                if abs(a.shape[1] / a.shape[0] - r.size[0] / r.size[1]) > 2e-3:
                    raise RuntimeError(f"{full.name}: not the rendition's framing")
        return a, full.name
    log(f"trees: {frame}: no full-size file at {full}; reading the rendition {rend.name} instead")
    with Image.open(rend) as im:
        return np.asarray(im.convert("RGB")), rend.name


def key_background(c, spec):
    """How surely each pixel is sky, cloud or the range behind (0..1), by colour; c is float RGB 0..1.
    Returns the features too: luminance, blueness, saturation (chroma smoothed)."""
    y = _luma(c)
    # the chroma smoothed a little, the luminance left sharp
    cs = y[..., None] + _blur(c - y[..., None], 1.3)
    r, g, b = cs[..., 0], cs[..., 1], cs[..., 2]
    mx = np.maximum(cs.max(-1), 1e-3)
    sat = (mx - cs.min(-1)) / mx
    bl = spec["blue"]
    e = b - (r + g) / 2
    eb = e
    if bl.get("use_br"):
        # this frame's sky is teal and cream, not blue: bluer than it is red
        eb = np.maximum(e, (b - r) * 0.5)
    lift = bl["k"] * np.maximum(bl["y_dark"] - y, 0)
    back = _sstep(bl["e0"], bl["e1"], eb - lift)
    br = spec["bright"]
    back = np.maximum(back, _sstep(br["y0"], br["y1"], y) * (1 - _sstep(br["s1"] * 0.6, br["s1"], sat)))
    return dict(back=back, y=y, e=e, eb=eb, sat=sat, rg=r - g)


def ground(f, sg, q, rows):
    """The sage flat at the strip's foot. Returns (G, stays, top): G the ground's region (everything from
    the flat's far edge down), `stays` what stands in it and is kept (trunks, green shrubs), `top` the row
    where the ground begins in each column (the box's bottom row where there is none).

    The sage cannot be keyed by colour alone (its shadows are as dark as bark, dry grass as yellow as a
    leaf): it is found as a region. Pale, nearly grey pixels low in the strip, gathered along the rows;
    the flat's far edge in each column is where they begin, taken over a wide run of columns so that a
    trunk standing in the sage does not break it. In that region only what is dark, green or red-brown AND
    hangs from the trees above stays."""
    y, sat, e, rg = f["y"], f["sat"], f["e"], f["rg"]
    h, w = y.shape
    top0, bot = rows
    hh = bot - top0
    zone = int(top0 + sg["from"] * hh)
    pale = (y > sg["y0"]) & (sat < sg["s1"]) & (e < 0.02)
    s = pale.astype(np.float32)
    s[:zone] = 0
    R = cv2.blur(s, (int(6 * q) | 1, int(1.5 * q) | 1)) > 0.4
    depth = R[zone:bot].sum(0)
    t_raw = (bot - depth).astype(np.float32)
    half = int(12 * q)
    pad = np.pad(t_raw, half, mode="edge")
    win = np.lib.stride_tricks.sliding_window_view(pad, 2 * half + 1)
    t = np.percentile(win, 15, axis=1).astype(np.float32)
    t = cv2.blur(t[None, :], (int(2 * q) | 1, 1))[0]
    t = np.where(t > bot - 1.0 * q, bot, t)  # less than a texel of ground is none
    G = np.arange(h)[:, None] >= t[None, :]
    green = (e < -0.05) & (sat > 0.25) & (rg < -0.02)  # green, not the yellow of dry grass and rabbitbrush
    red = (rg > 0.05) & (sat > 0.28) & (y < 0.5)
    k0 = G & ((y < sg["dark"]) | green | red)
    k = cv2.morphologyEx(k0.astype(np.uint8), cv2.MORPH_CLOSE, _disc(1.0 * q)) & G.astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(k, connectivity=8)
    # hangs from the trees above: has a pixel within two rows of the ground's top
    edge = G & (np.arange(h)[:, None] < t[None, :] + 2)
    hangs = np.zeros(n, bool)
    hangs[np.unique(lab[edge])] = True
    tall = st[:, cv2.CC_STAT_HEIGHT] >= 2.5 * q
    ok = hangs & tall
    ok[0] = False
    stays = ok[lab]
    return G, stays, t


def _alpha_pass(c, y, B, wf, q, spec):
    """Alpha and tree colour for every pixel, from the local background B and the sure tree set wf."""
    Fm = _cascade(c, wf, [0.8 * q, 3 * q, 12 * q])
    ym = _luma(Fm)
    Fd = _cascade(c, wf * (y < ym), [1.0 * q, 3 * q, 12 * q])
    best_a = best_cost = best_F = a_mean = None
    # (the brighter half is not offered: a pale pixel at a gap's rim is as well explained by a bright leaf
    # nearly whole as by a dark one half covered, and taking the first leaves a pale rim round every gap)
    for k, F in enumerate((Fm, Fd)):
        d = F - B
        dd = np.maximum((d * d).sum(-1), 1e-4)
        a = np.clip(((c - B) * d).sum(-1) / dd, 0, 1)
        res = c - (B + a[..., None] * d)
        cost = (res * res).sum(-1)
        if k == 0:
            a_mean = a
        cost = cost + 0.02 * (a - a_mean) ** 2
        if best_a is None:
            best_a, best_cost, best_F = a, cost, F.copy()
        else:
            m = cost < best_cost
            best_a = np.where(m, a, best_a)
            best_cost = np.where(m, cost, best_cost)
            best_F[m] = F[m]
    return best_a.astype(np.float32), best_F


def matte_strip(c, spec, q, rows, debug=None):
    """c: the strip at its source size (with a margin), float RGB 0..1; q: source pixels per atlas texel;
    rows: the box's first row and the row after its last, in c.
    Returns (F, alpha, ground_top): the tree's own colour and its cover, at the source's size."""
    h, w = c.shape[:2]
    f = key_background(c, spec)
    y, e, eb, sat = f["y"], f["e"], f["eb"], f["sat"]
    bg = f["back"]
    G = np.zeros((h, w), bool)
    gtop = np.full(w, rows[1], np.float32)
    if spec["sage"]:
        G, stays, gtop = ground(f, spec["sage"], q, rows)
        bg = np.where(G, np.where(stays, 0.0, 1.0), bg).astype(np.float32)
    tree = bg < 0.5
    band = spec["band"] * q  # the unknown band's half width, source px

    # sure background: the key's background, shrunk; never a thin dark line (bare branches)
    sure_b = cv2.erode((bg > 0.9).astype(np.uint8), _disc(max(1.0, band * 0.8))) > 0
    th = spec.get("thin")
    if th:
        hat = cv2.morphologyEx(y, cv2.MORPH_BLACKHAT, _disc(th["k"] * q / 2))
        thin = (hat > th["t"]) & ~G
        # only lines, not noise: a thin pixel counts when it belongs to a run of some length
        n, lab, st, _ = cv2.connectedComponentsWithStats(thin.astype(np.uint8), connectivity=8)
        big = st[:, cv2.CC_STAT_AREA] >= max(6, int(1.5 * q * q))
        big[0] = False
        thin = big[lab]
        sure_b &= ~cv2.dilate(thin.astype(np.uint8), _disc(1)).astype(bool)
    B = _cascade(c, sure_b.astype(np.float32), [1.5 * q / 2.5, 3 * q, 10 * q, 40 * q])

    # sure tree: the key's tree where its colour is a tree's own: dark and not blue; or clearly green; or
    # warm and not pale (lit bark); or anything not pale deep inside a body (grey bark in a trunk, a spruce
    # blue with haze). A pale, greyish pixel is never taken at its word, wherever it is: it is leaf and sky
    # mixed (a gap too small to key, the sky's light on a leaf), and it goes to the unknown band; so does a
    # dark pixel with the sky's cast at a body's edge.
    p = spec["pure"]
    warm = c[..., 0] - c[..., 2]
    pure = tree & (bg < 0.05) & (((y < p["y"]) & (eb < p["dark_e"]))
                                 | ((e < p["e"] - 0.15 * np.maximum(y - 0.5, 0)) & (sat > p["sat"]))
                                 | ((warm > 0.03) & (y < p["warm_y"])))
    inside = cv2.erode((tree & (y < p["mid_y"]) & (eb < p["inside_e"])).astype(np.uint8),
                       _disc(max(2.0, p["inside"] * q))) > 0
    sure_f = pure | inside
    # the tree colours the unknown band is explained by: the bodies' insides, and sure tree elsewhere only
    # where there is no blue in it at all
    seed = inside | (pure & (e < p["seed_e"]))
    alpha, Fk = _alpha_pass(c, y, B, seed.astype(np.float32), q, spec)
    # nothing fainter than a tenth: the background is never exactly its local mean
    alpha = np.clip((alpha - 0.10) / 0.86, 0, 1)
    alpha[sure_f] = 1
    alpha[sure_b] = 0

    # the pixel's own colour with the background's share taken out, held near the tree colour that explains
    # it (and held harder from above: what is left over at an edge is always paler, never darker)
    a3 = np.maximum(alpha, 0.3)[..., None]
    Fe = (c - (1 - a3) * B) / a3
    Fe = np.clip(Fe, Fk - p["hold"], Fk + p["hold"] * 0.4)
    t = _sstep(0.3, 0.8, alpha)[..., None]
    F = np.clip(Fk * (1 - t) + Fe * t, 0, 1)
    F[sure_f] = c[sure_f]

    if debug is not None:
        debug.update(back=f["back"], G=G, tree=tree, sure_f=sure_f, sure_b=sure_b,
                     unknown=~sure_f & ~sure_b, B=B, alpha0=alpha.copy())
    return F.astype(np.float32), alpha.astype(np.float32), gtop


def drop_specks(alpha, q):
    """Bodies stay; anything small that is not joined to a body, nor a hair's breadth from one, goes."""
    solid = (alpha > 0.5).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    area = st[:, cv2.CC_STAT_AREA]
    body = area >= int(40 * q * q)
    body[0] = False
    bodies = body[lab]
    # what may stay: within reach of a body through anything faintly there
    faint = (alpha > 0.12).astype(np.uint8)
    faint = cv2.dilate(faint, _disc(max(1, 0.5 * q)))
    n2, lab2 = cv2.connectedComponents(faint, connectivity=8)
    keep_ids = np.zeros(n2, bool)
    keep_ids[np.unique(lab2[bodies])] = True
    keep_ids[0] = False
    keep = keep_ids[lab2]
    return alpha * keep


def reduce_rgba(F, alpha, width, height):
    """Premultiplied, reduced by area, un-premultiplied. Returns float colour and alpha at the atlas's size."""
    pm = F * alpha[..., None]
    pm = cv2.resize(pm, (width, height), interpolation=cv2.INTER_AREA)
    al = cv2.resize(alpha, (width, height), interpolation=cv2.INTER_AREA)
    col = pm / np.maximum(al, 1e-4)[..., None]
    return np.clip(col, 0, 1), np.clip(al, 0, 1)


def build_strip(k, log=print, debug=None):
    frame, x0, x1, y0, y1, solid, width = STRIPS[k]
    a, name = _source(frame, log)
    H, W = a.shape[:2]
    box = [int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)]
    pad = 64
    bx = [max(0, box[0] - pad), max(0, box[1] - pad), min(W, box[2] + pad), min(H, box[3] + pad)]
    c = a[bx[1]:bx[3], bx[0]:bx[2]].astype(np.float32) / 255
    q = (box[3] - box[1]) / HEIGHT
    spec = KEYS[frame]
    rows = (box[1] - bx[1], box[3] - bx[1])
    F, alpha, gtop = matte_strip(c, spec, q, rows, debug)
    alpha = drop_specks(alpha, q)
    cols = slice(box[0] - bx[0], box[2] - bx[0])
    gtop = gtop[cols]
    # A solid stand is tree down to its foot. Where the box's foot reaches into the sage in front of the
    # stand, the strip is cut that much higher up the frame (the same columns, the same scale: the trees
    # stand that many texels lower in the atlas), so that its last row is the stand's foot and not the sage.
    lift = 0
    if solid and LIFT_SOLID and float(gtop.min()) < rows[1]:
        lift = int(np.ceil(rows[1] - float(gtop.min())))
    r0, r1 = rows[0] - lift, rows[1] - lift
    if r0 < 0:  # above the frame there is only sky
        F = np.concatenate([np.zeros((-r0,) + F.shape[1:], F.dtype), F], 0)
        alpha = np.concatenate([np.zeros((-r0,) + alpha.shape[1:], alpha.dtype), alpha], 0)
        c = np.concatenate([np.zeros((-r0,) + c.shape[1:], c.dtype), c], 0)
        r0, r1 = 0, r1 - r0
    s = (slice(r0, r1), cols)
    F, alpha = F[s], alpha[s]
    gtop = np.clip((gtop - (rows[1] - lift)) / q + HEIGHT, 0, HEIGHT)  # in atlas rows, per source column
    box = [box[0], box[1] - lift, box[2], box[3] - lift]
    if debug is not None:
        debug.update(src=c[s], F=F, alpha=alpha, crop=s, gtop=gtop)
    col, al = reduce_rgba(F, alpha, width, HEIGHT)
    # the ground's top, a number per 16 texels (256: none): below it the strip is transparent but for trunks
    gt = cv2.resize(gtop[None, :].astype(np.float32), (width, 1), interpolation=cv2.INTER_AREA)[0]
    rec = {"photo": FRAMES[frame][0], "frame": frame, "source": name, "source_px": [W, H], "box_px": box,
           "lifted_px": lift, "solid_below_canopy": solid, "reduced_by": round(q, 3),
           "ground_top": [int(round(float(v))) for v in gt[8::16]]}
    log(f"trees: {frame}: {name} {W} x {H}, box {box}, {box[3] - box[1]} px tall to {HEIGHT}: reduced {q:.2f}x")
    return col, al, rec


# --- the strips together ---------------------------------------------------------------------------------

def _srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def leaf_field(col, al, fine=2.5, coarse=9.0):
    """-1..1 at the atlas's size: where the strip's own foliage stands in clumps (lit leaves, +) and where
    it falls back (shade, gaps, -), at one scale, whatever the local contrast."""
    y = _luma(col) * al
    d = _blur(y, fine) - _blur(y, coarse)
    sd = np.sqrt(np.maximum(_blur(d * d, coarse), 1e-6))
    return np.clip(d / (1.5 * sd + 0.004), -1, 1).astype(np.float32)


def edge_field(col, al):
    """How far (texels) a cut edge is moved by the strip's own leaves: clumps at two scales."""
    return 2.5 * leaf_field(col, al, 1.2, 4.0) + 5.0 * leaf_field(col, al, 4.0, 14.0)


def _shoulder_ref(h):
    """The old shoulder, as the distance from a strip's end (texels) at which each row is cut: the canopy
    comes down to the ground over SHOULDER texels, steeply at the foot."""
    up = (h - 0.5 - np.arange(h)) / h
    d = (np.maximum(up - 0.22, 0) / 0.78) ** (1 / 0.6)
    return np.maximum(6.0, d * SHOULDER)


def end_cut(col, al, side, seen=None, limit=None):
    """Where a strip ends. Not a curve ruled through the leaves: a path from the top row to the ground that
    keeps near the old shoulder but runs where a cut does not show: through the sky, down the shade between
    two crowns, along a trunk's side. `seen` (0..1, the strip's size) is how much of this strip shows there
    at all (0 behind a strip standing in front): a path costs nothing where it is hidden. `limit`: per row,
    the farthest from the end the path may run (None: no limit in that row).
    Returns the mask (1 kept, 0 cut away), one texel soft, and the path (texels from the end, per row)."""
    h, w = al.shape
    z = min(SHOULDER + SHOULDER_REACH, w // 2 - 1)
    if side == "right":
        col, al = col[:, ::-1], al[:, ::-1]
        seen = None if seen is None else seen[:, ::-1]
    # u: texels from the end; everything nearer the end than the path is cut away
    lum = _luma(col[:, :z + 1])
    # shade is cheap to cut through, lit leaves dear: the path goes down the dark between two crowns
    cost = al[:, :z + 1] * (0.01 + (lum / 0.22) ** 3)
    # a cut shows by the texels it leaves standing beside it
    cost = np.maximum(cost, np.roll(cost, -1, axis=1))
    if seen is not None:
        cost = cost * seen[:, :z + 1]
    ref = _shoulder_ref(h)
    u = np.arange(z + 1)[None, :]
    dev = (u - ref[:, None]) / SHOULDER
    # (a pull, never a wall: a path pressed against a limit is a ruled line)
    cost = cost + SHOULDER_PULL * dev * dev
    cost = np.where(u < 3, 1e6, cost)
    if limit is not None:
        cost = np.where(u > np.maximum(limit, 3)[:, None], 1e6, cost)
    # the cheapest path, top to bottom, moving at most 3 texels a row
    acc = cost.copy()
    step = 3
    back = np.zeros((h, z + 1), np.int16)
    for r in range(1, h):
        prev = acc[r - 1]
        best = np.full(z + 1, np.inf, np.float32)
        arg = np.zeros(z + 1, np.int16)
        for dlt in range(-step, step + 1):
            sh = np.full(z + 1, np.inf, np.float32)
            if dlt >= 0:
                sh[dlt:] = prev[:z + 1 - dlt]
            else:
                sh[:dlt] = prev[-dlt:]
            sh = sh + 0.004 * abs(dlt)
            m = sh < best
            best[m] = sh[m]
            arg[m] = -dlt
        acc[r] = cost[r] + best
        back[r] = arg
    path = np.zeros(h, np.int32)
    path[-1] = int(np.argmin(acc[-1]))
    for r in range(h - 1, 0, -1):
        path[r - 1] = path[r] + back[r, path[r]]
    dist = np.arange(w)[None, :].astype(np.float32)
    # the edge itself follows the leaves a little either way: clumps stand proud of it, shade falls back
    m = np.clip(dist - path[:, None] + edge_field(col, al) + 0.5, 0, 1).astype(np.float32)
    # one edge: no islands left standing beyond it, no pockets cut out behind it
    b = (m > 0.5).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(b, connectivity=8)
    main = lab == (1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])))
    n0, lab0, st0, _ = cv2.connectedComponentsWithStats(1 - b, connectivity=8)
    away = lab0 == (1 + int(np.argmax(st0[1:, cv2.CC_STAT_AREA]))) if n0 > 1 else np.zeros_like(main)
    island = cv2.dilate(((b > 0) & ~main).astype(np.uint8), _disc(1)) > 0
    pocket = cv2.dilate(((b == 0) & ~away).astype(np.uint8), _disc(1)) > 0
    m = np.where(island & ~main, 0.0, m)
    m = np.where(pocket & ~away, 1.0, m).astype(np.float32)
    if side == "right":
        m = m[:, ::-1]
    return m, path


def top_fade(col, al, rows):
    """A tree the box cuts at the top ends in its own leaves, not on a ruled line."""
    n = leaf_field(col, al)
    r = np.arange(al.shape[0])[:, None]
    return np.clip((r - rows * (0.5 - 0.5 * n)) / 1.5, 0, 1)


SHOULDER_PULL = 0.35  # how hard a strip's end keeps to the old shoulder (against going where it does not show)
SHOULDER_REACH = 48  # how much farther from a strip's end than the old shoulder's start a path may go, texels
TOP_FADE = {2: 14}  # strip -> texels: DSC_8659's tall cottonwoods and its dead tree run off the top of the box
# Which strip stands in front where two overlap, back to front: IMG_3263's big cottonwoods before DSC_8667's
# far line; DSC_8659 before DSC_8667; IMG_2375's dense stand before the hazier lines either side of it.
Z_ORDER = (1, 4, 2, 0, 3)

# One gain (on linear light) and one cast (a multiplier per channel, linear) per strip, so the five sit
# together: the two Nikon frames are the measure (most of the line, one afternoon, one edit). Set from the
# strips' own mean tree colour: `GAIN_PULL` of the way to the Nikon frames' mean luminance, `CAST_PULL` of
# the way to their mean chromaticity.
GAIN_PULL = 0.6
CAST_PULL = 0.5
MATCH_TO = (1, 2)


def _mean_lin(col, al):
    lin = _srgb_to_lin(col)
    w = al[..., None]
    return (lin * w).sum((0, 1)) / max(float(al.sum()), 1.0)


def match_strips(tiles, log):
    means = [_mean_lin(c, a) for c, a in tiles]
    wts = [float(tiles[k][1].sum()) for k in MATCH_TO]
    target = sum(means[k] * w for k, w in zip(MATCH_TO, wts)) / sum(wts)
    lum = lambda m: float(0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2])
    out, applied = [], []
    for k, (col, al) in enumerate(tiles):
        if k in MATCH_TO:
            out.append((col, al))
            applied.append({"gain": 1.0, "cast": [1.0, 1.0, 1.0]})
            continue
        m = means[k]
        gain = (lum(target) / lum(m)) ** GAIN_PULL
        chroma = (target / lum(target)) / (m / lum(m))
        cast = chroma ** CAST_PULL
        cast = cast / float(0.2126 * cast[0] + 0.7152 * cast[1] + 0.0722 * cast[2])  # a cast, not a gain
        cast = np.clip(cast, 0.85, 1.18)
        lin = _srgb_to_lin(col) * (gain * cast)[None, None, :]
        out.append((_lin_to_srgb(lin).astype(np.float32), al))
        applied.append({"gain": round(float(gain), 3), "cast": [round(float(v), 3) for v in cast]})
        log(f"trees: strip {k}: gain {gain:.3f}, cast {[round(float(v), 3) for v in cast]}")
    return out, applied


def bleed(col, al):
    """The edge colour under every transparent texel, so that neither bilinear filtering nor a mip level
    can pull anything but tree colour in. Nearest colours first, then from farther and farther."""
    w = (al > 1 / 255).astype(np.float32)
    acc = col * w[..., None]
    out = col * w[..., None]
    have = w.copy()
    for s in (1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 64.0, 128.0, 256.0):
        num = _blur(acc, s)
        den = _blur(w, s)
        fill = (have < 0.5) & (den > 1e-3)
        out[fill] = (num / np.maximum(den, 1e-6)[..., None])[fill]
        have[fill] = 1
    rest = have < 0.5
    if rest.any():
        out[rest] = acc.sum((0, 1)) / max(float(w.sum()), 1.0)
    return np.where(w[..., None] > 0, col, out)


def build_atlas(log=print):
    threads = cv2.getNumThreads()
    cv2.setNumThreads(1)  # the same bytes on every machine
    try:
        return _build_atlas(log)
    finally:
        cv2.setNumThreads(threads)


def _build_atlas(log):
    tiles, record = [], []
    for k in range(len(STRIPS)):
        col, al, rec = build_strip(k, log)
        tiles.append((col, al))
        record.append(rec)
    tiles, applied = match_strips(tiles, log)
    width = sum(t[1].shape[1] for t in tiles) - OVERLAP * (len(tiles) - 1)
    if width != ATLAS_WIDTH:
        raise RuntimeError(f"the atlas is {width} wide, not {ATLAS_WIDTH}")
    spans, at = [], 0
    for col, al in tiles:
        spans.append((at, at + al.shape[1]))
        at += al.shape[1] - OVERLAP
    for k, (col, al) in enumerate(tiles):
        if k in TOP_FADE:
            tiles[k] = (col, al * top_fade(col, al, TOP_FADE[k]))
    # the ends: the strip in front first (its end shows), then the one behind (its end is hidden wherever
    # the one in front covers it)
    rank = {k: i for i, k in enumerate(Z_ORDER)}
    masks = [np.ones_like(al) for _, al in tiles]
    masks[0] *= end_cut(*tiles[0], "left")[0]
    masks[-1] *= end_cut(*tiles[-1], "right")[0]
    # Between two strips no slot of sky may run down to the ground: in the lower half the strip in front is
    # cut inside the overlap, and the strip behind runs on under it (by more than both edges' play). Higher
    # up either may fall back farther: a notch of sky between two crowns.
    up = (HEIGHT - 0.5 - np.arange(HEIGHT)) / HEIGHT
    none = float(SHOULDER + SHOULDER_REACH)
    front_limit = np.where(up < 0.5, OVERLAP - 24.0, none)
    for i in range(len(tiles) - 1):
        f, b = (i, i + 1) if rank[i] > rank[i + 1] else (i + 1, i)
        mf, pf = end_cut(*tiles[f], "right" if f == i else "left", limit=front_limit)
        masks[f] *= mf
        seen = np.ones_like(tiles[b][1])
        fx0, fx1 = spans[f]
        bx0, bx1 = spans[b]
        o0, o1 = max(fx0, bx0), min(fx1, bx1)
        seen[:, o0 - bx0:o1 - bx0] = 1 - (tiles[f][1] * masks[f])[:, o0 - fx0:o1 - fx0]
        back_limit = np.where(pf <= OVERLAP - 24, OVERLAP - pf - 16.0, none)
        masks[b] *= end_cut(*tiles[b], "right" if b == i else "left", seen, limit=back_limit)[0]
    pm = np.zeros((HEIGHT, width, 3), np.float32)  # premultiplied
    A = np.zeros((HEIGHT, width), np.float32)
    for k in Z_ORDER:
        col, al = tiles[k]
        al = al * masks[k]
        x0, x1 = spans[k]
        a3 = al[..., None]
        pm[:, x0:x1] = col * a3 + pm[:, x0:x1] * (1 - a3)
        A[:, x0:x1] = al + A[:, x0:x1] * (1 - al)
        record[k]["texels"] = [x0, x1]
        record[k].update(applied[k])
    for i, k in enumerate(Z_ORDER):
        record[k]["z"] = i  # back to front
    col = np.clip(pm / np.maximum(A, 1e-4)[..., None], 0, 1)
    a8 = np.round(np.clip(A, 0, 1) * 255).astype(np.uint8)
    # nothing floats in the sky: what is left of a twig or of a cut edge, a few texels on its own and more
    # than 4 texels from any tree, goes
    n, lab, st, _ = cv2.connectedComponentsWithStats((a8 > 8).astype(np.uint8), connectivity=8)
    body = st[:, cv2.CC_STAT_AREA] >= 40
    body[0] = False
    near = cv2.dilate(body[lab].astype(np.uint8), _disc(4)) > 0
    stay = body.copy()
    stay[np.unique(lab[near])] = True
    stay[0] = True
    dropped = int((~stay).sum())
    a8 = np.where(stay[lab], a8, 0).astype(np.uint8)
    if dropped:
        log(f"trees: {dropped} specks dropped from the sky")
    col = bleed(col, a8.astype(np.float32) / 255)
    atlas = np.dstack([np.round(col * 255).astype(np.uint8), a8])
    log(f"trees: {len(tiles)} strips, {width} x {HEIGHT}, colour, straight alpha")
    return atlas, record
