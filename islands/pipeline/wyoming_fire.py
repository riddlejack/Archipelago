"""The fire at the ranch (Wyoming room): the evening of the branding as a pen drawing in a wide, short strip, strokes
for a page that draws them and then keeps the fire alive (site/src/pages/lab/_wyoming-fire.ts).

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.wyoming_fire pipeline/run.sh [--preview PNG]`.
Needs NumPy, Pillow and OpenCV from the pipeline's venv. It reads no record and touches no content file, so it
needs no pipeline lock. It writes two files under site/src/atmosphere/records/generated/wyoming/:

- fire-pen.json  the sheet, the inks, the pens, the fire's own geometry for the page (where the flames root, the
                 bed of coals, the brand on the iron's head, the place a click stokes, the clear place for the words)
                 and the counts.
- fire-pen.bin   every stroke in drawing order. The sheet's strokes (bone ink, and the fire's ink for the lights and
                 the boots' piping) are laid once; the firelight's strokes (kind `light`, in the fire's ink, in three
                 bands by how much of the fire reaches them) are drawn again every frame by the page, as bright as the
                 fire is.

The strip. It sits in the room's photo column between the first row of the branding photographs and the second, at
the column's full width and about a third of a screen tall (SW x SH CSS px at the reference column), so the scene is
composed for that shape: the ring left of centre, the benches in a half circle round it running out to both sides,
pine trunks across the whole width standing out of the strip's top as a photograph cuts them, and the string lights
swagged from trunk to trunk. The view is a photographer's, level (a camera with its back upright: the trunks stand
parallel), from a little above standing height, so the ring is seen from just above its rim.

What is drawn. The scene is set from Jack's photographs of the branding on 10 August 2025 (DSC_8480, 8483, 8487,
8490: a wrangler heated the ranch's iron in this ring and branded a boy's boots while the guests watched from the
benches) and of the later evening (the guitars on the benches, the lights in the pines). No people: the things left
lying say what happened. The iron rests on the rim with its head in the coals, the ranch's brand on it (an M and an H
sharing a leg over a bar, as on the gate), a leather glove draped over the rim beside it, the boy's boots by the ring
(one standing, its pair on its side against the stones: small, tooled shafts, pull holes, stacked heels), a guitar
leaning on a bench, a hat on another. Everything is modelled in metres (the ring 2 m across, its wall 0.45 m high,
filled with ash to 0.2 m) and projected, so every stone is a different stone; the things left lying are drawn as
pen drawings on their own planes, set in the scene at their true size and turned as they lie.

The hand is the room's pen in the manner of an engraving: short deliberate strokes that follow form (cross-contour
lines round every stone and every trunk, the grain along every log and slab, rings in every log's end), stipple for
the flat ground, and two inks only. The ground the drawing stands on is dusk, so the ink is pale: a mark is light, and
a surface carries more marks the more light it has. The light is the evening sky behind the trees (it rims every
trunk and leaves its core dark), and the fire: what faces the fire and can see it carries strokes in the fire's ink,
and those are the strokes the page makes flicker. The ground just outside the ring is in the wall's shadow; beyond,
the fire lights the dust.

Order of drawing (the page's clock): the ring's stones, the inner wall, the bed, the logs and the iron, the benches,
the trunks from the foot up, the lights along their wire, the ground spreading out from the ring, and last the things
left lying: the glove, the hat, the guitar, the boots.
"""

import argparse
import json
import math
import struct
import sys
from pathlib import Path

import cv2
import numpy as np

from . import paths

OUT_DIR = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "wyoming"
SEED = 81025  # the evening: 10 August 2025

# --- the sheet, the eye, the inks ------------------------------------------------------------------------------
SW, SH = 1610, 392  # the strip, CSS px at the reference column (the room's photo column at a 2000 px window)
REF_COL = 1610
EYE = np.array([0.0, 1.95, -6.1])  # metres: x right, y up, z away from the eye; the ring's centre at the origin
FOCAL = 880.0  # px
CX, CY = SW * 0.43, 4.0  # where the eye's level line meets the sheet (the horizon is just under the strip's top)
UNIT = 16  # stored coordinates: UNIT to a sheet px
MASK_K = 2  # the occlusion mask's px to a sheet px

BONE = "#e6dcc6"  # warm bone, between the ring's stones (194 191 186) and the cream of a lit page
FIRE = "#f59d5c"  # the flames in DSC_8483/8487/8490: median (252 150 104), (252 161 103), (254 173 108)

# the ring (metres): outer and inner radius, the wall's height, the ash bed's height
RO, RI, HW = 1.0, 0.8, 0.45
FLOOR = 0.2
FIRE_AT = np.array([0.0, FLOOR + 0.3, 0.1])  # the middle of the flames, for the firelight

# the sky's light: from above and beyond the trees
SKY = np.array([-0.18, 0.86, 0.48])
SKY = SKY / np.linalg.norm(SKY)

# where the words go (sheet px: x0, y0, x1, y1): the dusk between two trunks at the strip's upper left
WORDS = (44.0, 10.0, 430.0, 128.0)

KINDS = ["outline", "hatch", "wall", "log", "char", "grain", "bark", "stipple", "tuft", "wire", "bulb", "iron", "light",
         "brand", "prop", "detail", "pipe"]
K = {k: i for i, k in enumerate(KINDS)}
# pen widths, CSS px at the reference column (a stroke's own weight multiplies it)
PENS = {"outline": 1.2, "hatch": 0.8, "wall": 0.8, "log": 1.1, "char": 0.8, "grain": 0.75, "bark": 0.8,
        "stipple": 1.1, "tuft": 0.75, "wire": 0.75, "bulb": 1.0, "iron": 1.15, "light": 0.85, "brand": 1.4,
        "prop": 1.15, "detail": 0.7, "pipe": 0.8}
INK_OF = {k: ("fire" if k in ("bulb", "light", "brand", "pipe") else "bone") for k in KINDS}

rng = np.random.default_rng(SEED)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


# camera frame: level and square to z (a view camera with its back upright)
FWD = np.array([0.0, 0.0, 1.0])
RIGHT = np.array([1.0, 0.0, 0.0])
UP = np.array([0.0, 1.0, 0.0])


def proj(P):
    """World points (..., 3) to sheet px (..., 2) and depth (...)."""
    P = np.asarray(P, float)
    d = P - EYE
    z = np.maximum(d[..., 2], 1e-3)
    return np.stack([CX + FOCAL * d[..., 0] / z, CY - FOCAL * d[..., 1] / z], -1), z


def px_per_m(P):
    _, z = proj(np.asarray(P, float))
    return FOCAL / z


def unproject_ground(sx, sy, h=0.0):
    """Sheet px to the point on the plane y = h (below the eye's level)."""
    dy = (np.asarray(sy, float) - CY) / FOCAL  # down per unit depth
    z = (EYE[1] - h) / np.maximum(dy, 1e-6)
    x = (np.asarray(sx, float) - CX) / FOCAL * z
    return np.stack([EYE[0] + x, np.full_like(x, h), EYE[2] + z], -1), z


# --- noise -----------------------------------------------------------------------------------------------------
class Noise:
    """A smooth value noise in 1 to 3 dimensions (sums of random sinusoids: cheap, smooth, unrepeating)."""

    def __init__(self, dims, n=6, f0=1.0, seed=None):
        r = np.random.default_rng(seed if seed is not None else rng.integers(1 << 30))
        self.k = r.normal(size=(n, dims)) * f0 * (1.6 ** np.arange(n))[:, None] / 1.6
        self.p = r.uniform(0, 2 * np.pi, n)
        self.a = 0.6 ** np.arange(n)
        self.a /= self.a.sum()

    def __call__(self, *x):
        X = np.stack(np.broadcast_arrays(*[np.asarray(v, float) for v in x]), -1)
        return np.tensordot(np.sin(X @ self.k.T + self.p), self.a, axes=([-1], [0]))


# --- strokes ---------------------------------------------------------------------------------------------------
class Stroke:
    __slots__ = ("kind", "w", "pts", "t", "band")

    def __init__(self, kind, w, pts, t=0.0, band=0):
        self.kind, self.w, self.pts, self.t, self.band = kind, float(w), np.asarray(pts, float), float(t), band


class Mask:
    """What nearer things already cover, at MASK_K px a sheet px."""

    def __init__(self):
        self.m = np.zeros((SH * MASK_K, SW * MASK_K), np.uint8)
        self.d = None
        self.dpad = None

    def add(self, polys):
        for p in polys:
            if len(p) >= 3:
                cv2.fillPoly(self.m, [np.round(np.asarray(p) * MASK_K).astype(np.int32)], 255, lineType=cv2.LINE_8)
        self.d = None

    def add_raster(self, local, x0, y0):
        h, w = local.shape
        X0, Y0 = max(0, x0), max(0, y0)
        X1, Y1 = min(self.m.shape[1], x0 + w), min(self.m.shape[0], y0 + h)
        if X1 > X0 and Y1 > Y0:
            self.m[Y0:Y1, X0:X1] |= local[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
        self.d = None

    def covered(self, pts, pad=1.4):
        """Whether each sheet point is under a nearer thing (with a pad, so a farther line stops short of it)."""
        if self.d is None or self.dpad != pad:
            r = int(round(pad * MASK_K))
            self.d = cv2.dilate(self.m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) if r > 0 else self.m
            self.dpad = pad
        q = np.round(np.asarray(pts) * MASK_K).astype(int)
        inside = (q[:, 0] >= 0) & (q[:, 1] >= 0) & (q[:, 0] < self.m.shape[1]) & (q[:, 1] < self.m.shape[0])
        out = np.zeros(len(q), bool)
        out[inside] = self.d[q[inside, 1], q[inside, 0]] > 0
        return out


def resample(pts, step=1.0):
    pts = np.asarray(pts, float)
    if len(pts) < 2:
        return pts
    seg = np.hypot(*np.diff(pts, axis=0).T)
    L = np.concatenate([[0], np.cumsum(seg)])
    if L[-1] < 1e-6:
        return pts[:1]
    n = max(2, int(math.ceil(L[-1] / step)) + 1)
    s = np.linspace(0, L[-1], n)
    return np.stack([np.interp(s, L, pts[:, 0]), np.interp(s, L, pts[:, 1])], -1)


def runs(keep):
    """(start, end) index pairs of the True runs in a boolean array (end exclusive)."""
    k = np.concatenate([[False], keep, [False]]).astype(np.int8)
    d = np.diff(k)
    return list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)))


SH_RNG = np.random.default_rng(SEED + 1)


def emit(out, mask, kind, w, pts, t, band=0, min_len=1.2, pad=1.4, step=1.0, **_):
    """Clip a polyline (sheet px) by the mask and the strip's edges and add the pieces that remain."""
    p = resample(pts, step)
    if len(p) < 2:
        return
    keep = (p[:, 0] > -1.5) & (p[:, 0] < SW + 1.5) & (p[:, 1] > -1.5) & (p[:, 1] < SH + 1.5)
    # nothing in the words' place
    keep &= ~((p[:, 0] > WORDS[0] - 4) & (p[:, 0] < WORDS[2] + 4) & (p[:, 1] > WORDS[1] - 4) & (p[:, 1] < WORDS[3] + 4))
    if mask is not None:
        keep &= ~mask.covered(p, pad)
    for a, b in runs(keep):
        q = p[a:b]
        if len(q) < 2:
            continue
        L = np.hypot(*np.diff(q, axis=0).T).sum()
        if L < min_len:
            continue
        out.append(Stroke(kind, w, q, t, band))


def dot(out, kind, w, x, y, t):
    out.append(Stroke(kind, w, [[x, y], [x + 0.3, y + 0.12]], t))


def dash(n, rng_, on=(5, 16), off=(1.5, 4), step=1.0):
    """A boolean run of dashes along n samples (step px apart): short deliberate strokes with lifts between."""
    keep = np.zeros(n, bool)
    i = int(rng_.uniform(0, off[1]) / step)
    while i < n:
        L = max(1, int(rng_.uniform(*on) / step))
        keep[i:i + L] = True
        i += L + max(1, int(rng_.uniform(*off) / step))
    return keep


def spline(pts, n=10, closed=False):
    """A Catmull-Rom curve through control points (local units), n samples a span."""
    P = np.asarray(pts, float)
    if closed:
        P = np.vstack([P[-1:], P, P[:2]])
    else:
        P = np.vstack([2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]])
    out = []
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2:-1])
    return np.vstack(out)


# --- surfaces --------------------------------------------------------------------------------------------------
def view_dir(P):
    return unit(EYE - P)


def region(S2, vis):
    """The projected region of a gridded surface's visible quads: a local raster (mask px) and its origin."""
    q = np.round(S2 * MASK_K).astype(np.int32)
    good = vis[:-1, :-1] & vis[1:, :-1] & vis[:-1, 1:] & vis[1:, 1:]
    if not good.any():
        return None, 0, 0
    ii, jj = np.nonzero(good)
    corners = np.concatenate([q[ii, jj], q[ii + 1, jj], q[ii + 1, jj + 1], q[ii, jj + 1]])
    x0, y0 = max(corners[:, 0].min(), -40) - 3, max(corners[:, 1].min(), -40) - 3
    x1 = min(corners[:, 0].max(), SW * MASK_K + 40) + 3
    y1 = min(corners[:, 1].max(), SH * MASK_K + 40) + 3
    if x1 <= x0 or y1 <= y0:
        return None, 0, 0
    loc = np.zeros((y1 - y0 + 1, x1 - x0 + 1), np.uint8)
    quads = np.stack([q[ii, jj], q[ii + 1, jj], q[ii + 1, jj + 1], q[ii, jj + 1]], 1) - np.array([x0, y0])
    quads = np.clip(quads, -20000, 20000)
    cv2.fillPoly(loc, list(quads.astype(np.int32)), 255, lineType=cv2.LINE_8)
    loc = cv2.morphologyEx(loc, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    return loc, x0, y0


def contour_of(loc, x0, y0, min_area=6):
    cs, _ = cv2.findContours(loc, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        if cv2.contourArea(c) < min_area * MASK_K * MASK_K:
            continue
        p = (c[:, 0, :].astype(float) + np.array([x0, y0])) / MASK_K
        k = 5
        pp = np.concatenate([p[-k:], p, p[:k]])
        ker = np.ones(2 * k + 1) / (2 * k + 1)
        sm = np.stack([np.convolve(pp[:, 0], ker, "valid"), np.convolve(pp[:, 1], ker, "valid")], -1)
        out.append(np.vstack([sm, sm[:1]]))
    return out


def sub_mask(loc, x0, y0, mask):
    """loc with what nearer things cover taken out."""
    lv = loc.copy()
    H, W = mask.m.shape
    ya, yb = max(0, y0), min(H, y0 + loc.shape[0])
    xa, xb = max(0, x0), min(W, x0 + loc.shape[1])
    if yb > ya and xb > xa:
        lv[ya - y0:yb - y0, xa - x0:xb - x0] &= ~mask.m[ya:yb, xa:xb]
    # outside the sheet nothing is drawn: keep it (it hides nothing on the sheet)
    return lv


def sky_tone(N, P=None, ao=1.0):
    """How much of the evening sky a surface has, 0..1 (the pale marks follow it)."""
    s = np.clip(N @ SKY, 0, 1)
    up = np.clip(N[..., 1], 0, 1)
    return np.clip(0.2 + 0.55 * s ** 0.85 + 0.3 * up, 0, 1) * ao


def fire_light(N, P):
    """How much of the fire reaches a point, about 0..1 (cosine over distance squared, from the flames' middle)."""
    d = FIRE_AT - P
    r = np.linalg.norm(d, axis=-1)
    c = np.clip(np.sum(N * d, -1) / np.maximum(r, 1e-6), 0, 1)
    return c * 0.55 / np.maximum(r, 0.35) ** 2


def band_of(f):
    return 0 if f > 1.0 else (1 if f > 0.45 else 2)


def outline_strokes(out, mask, contours, t, w=1.0, kind="outline", lifts=(18, 60)):
    """A thing's outline: heavier where its edge is lit from above (the top), broken and thinner beneath."""
    for c in contours:
        p = resample(c, 1.0)
        if len(p) < 4:
            continue
        d = np.gradient(p, axis=0)
        n = np.stack([d[:, 1], -d[:, 0]], -1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        area = 0.5 * np.sum(p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1])
        if area < 0:
            n = -n
        up = -n[:, 1]
        keep = up > -0.55 + 0.35 * SH_RNG.random(len(p)) * (up < 0)
        keep &= dash(len(p), SH_RNG, on=lifts, off=(0.8, 2.5))
        for a, b in runs(keep):
            q = p[a:b]
            if len(q) < 3:
                continue
            ww = w * (0.75 + 0.45 * float(np.clip(up[a:b].mean(), 0, 1)))
            emit(out, mask, kind, ww, q, t, pad=0.6)


# --- an ellipsoid stone ----------------------------------------------------------------------------------------
def stone(out, light, mask, C, axes, frame, t, cut=None, seed=0, hatch_px=2.4, fire=True, detail=1.0, tilt=None, albedo=1.0):
    """A river stone: an ellipsoid with a wandering radius, set in a frame (ex, ey, ez); `cut` hides what is in
    the mortar. Outline, cross-contour hatching across its form (slices through the stone, square to an axis that
    lies near its length, so the lines wrap it as an engraver's do; pale where the sky has it, denser on a pale
    stone), and the fire's strokes between those where the fire reaches it."""
    r = np.random.default_rng(seed)
    a, b, c = axes
    ex, ey, ez = frame
    nz = Noise(3, n=4, f0=1.3, seed=seed)
    flat = r.uniform(0.0, 0.3)
    tl = r.uniform(-0.6, 0.6) if tilt is None else tilt
    yaw = r.uniform(-0.5, 0.5)
    e2 = unit(math.cos(tl) * (math.cos(yaw) * ex + math.sin(yaw) * ez) + math.sin(tl) * ey)
    e1 = unit(np.cross(e2, ez if abs(np.dot(e2, ez)) < 0.9 else ey))
    e3 = np.cross(e1, e2)

    def surf(TH, PH):
        d = (np.sin(TH) * np.cos(PH))[..., None] * e1 + np.cos(TH)[..., None] * e2 + (np.sin(TH) * np.sin(PH))[..., None] * e3
        R = 1 + 0.1 * nz(d[..., 0] * 1.0, d[..., 1], d[..., 2])
        dx, dy, dz = d @ ex, d @ ey, d @ ez
        dy = np.where(dy > 0, dy * (1 - flat * dy), dy)
        return C + R[..., None] * (a * dx[..., None] * ex + b * dy[..., None] * ey + c * dz[..., None] * ez)

    def normals(TH, PH, P):
        Nn = unit(np.cross(surf(TH, PH + 1e-3) - P, surf(TH + 1e-3, PH) - P))
        sg = np.sign(np.sum(Nn * (P - C), -1, keepdims=True))
        return Nn * np.where(sg == 0, 1, sg)

    nt, npf = 32, 72
    TH, PH = np.meshgrid(np.linspace(0.02, np.pi - 0.02, nt), np.linspace(0, 2 * np.pi, npf), indexing="ij")
    P = surf(TH, PH)
    N = normals(TH, PH, P)
    S2, _ = proj(P)
    vis = np.sum(N * view_dir(P), -1) > 0.0
    if cut is not None:
        vis &= cut(P)
    loc, x0, y0 = region(S2, vis)
    if loc is None:
        return
    lv = sub_mask(loc, x0, y0, mask)
    if lv.sum() == 0:
        return
    cons = contour_of(lv, x0, y0)
    ext = np.ptp(proj(np.array([C - e2 * max(a, b, c), C + e2 * max(a, b, c)]))[0], axis=0)
    span = max(6.0, float(np.hypot(*ext)), (S2[..., 0].max() - S2[..., 0].min()) * 0.5)
    ns = int(np.clip(span / hatch_px * detail, 6, 70))
    ths = np.linspace(0.08, np.pi - 0.08, ns)
    phs = np.linspace(0, 2 * np.pi, 240)
    out_s = []
    for i, t_ in enumerate(ths):
        for half in ((0, 1) if fire else (0,)):
            tt = t_ + half * 0.5 * (ths[1] - ths[0])
            TT = np.full_like(phs, tt)
            Pl = surf(TT, phs)
            Nl = normals(TT, phs, Pl)
            v = np.sum(Nl * view_dir(Pl), -1) > 0.03
            if cut is not None:
                v &= cut(Pl)
            S, _ = proj(Pl)
            st = float(np.hypot(*np.diff(S, axis=0).T).mean() + 1e-6)
            if half == 0:
                tone = sky_tone(Nl) * albedo
                thr = ((i * 0.6180339 + seed % 7 * 0.13) % 1.0) * 0.8 + 0.1
                keep = v & (tone > thr)
                keep &= dash(len(S), r, on=(5, 18), off=(1.0, 3.0), step=st)
                for a_, b_ in runs(keep):
                    emit(out_s, mask, "hatch", 0.85 + 0.3 * float(tone[a_:b_].mean()), S[a_:b_], t, pad=1.0)
            else:
                fl = fire_light(Nl, Pl)
                thr = ((i * 0.7548776) % 1.0) * 0.8 + 0.15
                keep = v & (fl > thr)
                keep &= dash(len(S), r, on=(3, 10), off=(2.0, 5.0), step=st)
                for a_, b_ in runs(keep):
                    m = float(fl[a_:b_].mean())
                    emit(light, mask, "light", 0.9, S[a_:b_], t, band=band_of(m), pad=1.0)
    outline_strokes(out, mask, cons, t)
    out.extend(out_s)
    mask.add_raster(lv, x0, y0)


# --- the ring --------------------------------------------------------------------------------------------------
def ring(out, light, mask, T):
    """The near half of the wall's outer face (two courses of river stones in mortar) and the rim's stones all
    round. T: (t0, t1) of the ring's part of the drawing. Returns the far stones for far_ring."""
    r = np.random.default_rng(SEED + 10)
    t0, t1 = T

    def cyl_frame(th, radius, y):
        P = np.array([radius * math.sin(th), y, -radius * math.cos(th)])
        ez = np.array([math.sin(th), 0.0, -math.cos(th)])
        ey = np.array([0.0, 1.0, 0.0])
        ex = np.cross(ey, ez)
        return P, (ex, ey, ez)

    items = []
    th = r.uniform(0, 0.2)
    th_end = th + 2 * np.pi - 0.08
    while th < th_end:
        a = float(np.clip(r.lognormal(math.log(0.13), 0.35), 0.06, 0.24))
        dth = (2 * a) / 0.9 * r.uniform(0.82, 0.95)
        if th + dth > th_end + 0.05:
            a *= (th_end + 0.05 - th) / dth
            dth = th_end + 0.05 - th
        P, fr = cyl_frame(th + dth / 2, 0.9 + r.uniform(-0.035, 0.035), HW + r.uniform(0.0, 0.03))
        axes = (a, r.uniform(0.045, 0.075), r.uniform(0.085, 0.13))
        items.append(("cap", th + dth / 2, P, axes, fr, int(r.integers(1 << 30)), r.uniform(0.6, 1.15)))
        th += dth + (r.uniform(0.01, 0.05) if r.random() < 0.3 else 0.0)
    placed = []
    U0, U1 = -(np.pi / 2 + 0.35) * RO, (np.pi / 2 + 0.35) * RO
    for k in range(5000):
        big = k < 900
        a = float(np.clip(r.lognormal(math.log(0.15 if big else 0.08), 0.3), 0.045, 0.26))
        b = float(np.clip(a * r.uniform(0.45, 0.8), 0.035, 0.12))
        u = r.uniform(U0, U1)
        v = r.uniform(b * 0.75, HW - 0.05)
        ok = True
        for (u2, v2, a2, b2) in placed:
            if ((u - u2) / (a + a2)) ** 2 + ((v - v2) / (b + b2)) ** 2 < 0.78:
                ok = False
                break
        if ok:
            placed.append((u, v, a, b))
    for (u, v, a, b) in placed:
        th_ = u / RO
        c = r.uniform(0.05, 0.09)
        P, (ex, ey, ez) = cyl_frame(th_, RO - 0.4 * c, v)
        rot = r.uniform(-0.35, 0.35)
        ex2 = math.cos(rot) * ex + math.sin(rot) * ey
        ey2 = -math.sin(rot) * ex + math.cos(rot) * ey
        items.append(("face", th_, P, (a, b, c), (ex2, ey2, ez), int(r.integers(1 << 30)), r.uniform(0.55, 1.15)))

    def depth(it):
        return proj(it[2])[1]

    items.sort(key=depth)
    cut_face = lambda P: (np.hypot(P[..., 0], P[..., 2]) > RO - 0.004) & (P[..., 1] > 0.004) & (P[..., 1] < HW + 0.01)
    cut_cap = lambda P: P[..., 1] > HW - 0.015

    def when(it):
        ang = (it[1] + np.pi) % (2 * np.pi) - np.pi
        if abs(ang) <= np.pi / 2 + 0.2:
            return t0 + (t1 - t0) * 0.62 * (ang + np.pi / 2 + 0.2) / (np.pi + 0.4)
        return t0 + (t1 - t0) * (0.62 + 0.3 * (1 - abs(abs(ang) - np.pi) / (np.pi / 2)))

    near_items = [it for it in items if depth(it) < proj(np.array([0, HW, 0.0]))[1]]
    far_items = [it for it in items if not any(it is n for n in near_items)]
    for it in near_items:
        kind, ang, P, axes, fr, sd, alb = it
        stone(out, light, mask, P, axes, fr, when(it), cut=cut_face if kind == "face" else cut_cap, seed=sd, albedo=alb)
    th = np.linspace(-np.pi / 2, np.pi / 2, 90)
    bot = proj(np.stack([RO * np.sin(th), np.zeros_like(th), -RO * np.cos(th)], -1))[0]
    top = proj(np.stack([RO * np.sin(th), np.full_like(th, HW), -RO * np.cos(th)], -1))[0]
    topi = proj(np.stack([RI * np.sin(th), np.full_like(th, HW), -RI * np.cos(th)], -1))[0]
    face = np.vstack([bot, top[::-1]])
    rim = np.vstack([top, topi[::-1]])
    xs = r.uniform(face[:, 0].min(), face[:, 0].max(), 4200)
    ys = r.uniform(face[:, 1].min(), face[:, 1].max(), 4200)
    poly = face.astype(np.float32)
    inside = np.array([cv2.pointPolygonTest(poly, (float(x), float(y)), False) > 0 for x, y in zip(xs, ys)])
    for x, y in zip(xs[inside], ys[inside]):
        if r.random() < 0.3:
            emit(out, mask, "stipple", 0.65, [[x, y], [x + 0.35, y + 0.1]], t0 + (t1 - t0) * 0.6 * r.random(), min_len=0.1, pad=0.8)
    mask.add([face, rim])
    return far_items, cut_cap, when


def far_ring(out, light, mask, far_items, cut_cap, when, T):
    """The rim's far stones and the inside of the far wall: blocks in courses, sooted, and lit by the fire."""
    for it in far_items:
        kind, ang, P, axes, fr, sd, alb = it
        cut_face = lambda P: (np.hypot(P[..., 0], P[..., 2]) > RO - 0.004) & (P[..., 1] > 0.004) & (P[..., 1] < HW + 0.01)
        stone(out, light, mask, P, axes, fr, when(it), cut=cut_face if kind == "face" else cut_cap, seed=sd, albedo=alb)
    r = np.random.default_rng(SEED + 11)
    t0, t1 = T
    soot = Noise(2, n=4, f0=2.2, seed=SEED + 12)
    courses = [FLOOR, 0.32, HW - 0.02]
    for ci in range(len(courses) - 1):
        ya, yb = courses[ci], courses[ci + 1]
        thl = np.linspace(np.pi / 2 - 0.05, 3 * np.pi / 2 + 0.05, 400)
        Pj = np.stack([RI * np.sin(thl), np.full_like(thl, yb), -RI * np.cos(thl)], -1)
        S, _ = proj(Pj)
        keep = dash(len(S), r, on=(10, 40), off=(1, 3), step=float(np.hypot(*np.diff(S, axis=0).T).mean()))
        for a, b in runs(keep):
            emit(out, mask, "wall", 0.9, S[a:b], t0 + (t1 - t0) * (0.2 + 0.5 * a / len(S)))
        th = np.pi / 2 - 0.1 + r.uniform(0, 0.25)
        while th < 3 * np.pi / 2 + 0.1:
            bl = r.uniform(0.32, 0.42) / RI
            ys = np.linspace(ya + 0.006, yb - 0.006, 12)
            Pv = np.stack([RI * np.sin(np.full_like(ys, th)), ys, -RI * np.cos(np.full_like(ys, th))], -1)
            emit(out, mask, "wall", 0.85, proj(Pv)[0], t0 + (t1 - t0) * (0.3 + 0.5 * (th - np.pi / 2) / np.pi))
            nm = int(bl * RI * 110)
            for k in range(nm):
                tk = th + r.uniform(0.04, 0.96) * bl
                yk0 = r.uniform(ya + 0.01, yb - 0.04)
                yk1 = min(yb - 0.008, yk0 + r.uniform(0.012, 0.04))
                Pk = np.array([[RI * math.sin(tk), yk0, -RI * math.cos(tk)], [RI * math.sin(tk), yk1, -RI * math.cos(tk)]])
                Nk = unit(np.array([-math.sin(tk), 0.0, math.cos(tk)]))[None, :].repeat(2, 0)
                s = soot(tk * 1.3, yk0 * 6)
                fl = float(fire_light(Nk, Pk).mean())
                if s > 0.2 and yk0 < FLOOR + 0.12:
                    continue
                tt = t0 + (t1 - t0) * (0.4 + 0.5 * (tk - np.pi / 2) / np.pi)
                if r.random() < 0.3:
                    emit(out, mask, "wall", 0.7, proj(Pk)[0], tt, min_len=0.8)
                if r.random() < min(0.7, fl * 0.55):
                    Pk2 = Pk + np.array([0.012, 0, 0])
                    emit(light, mask, "light", 1.0, proj(Pk2)[0], tt, band=0 if fl > 0.8 else (1 if fl > 0.45 else 2), min_len=0.8)
            th += bl
    th = np.linspace(np.pi / 2, 3 * np.pi / 2, 120)
    top = proj(np.stack([RI * np.sin(th), np.full_like(th, HW), -RI * np.cos(th)], -1))[0]
    bot = proj(np.stack([RI * np.sin(th), np.full_like(th, FLOOR), -RI * np.cos(th)], -1))[0]
    mask.add([np.vstack([bot, top[::-1]])])


# --- a cylinder (logs, legs, trunks) ---------------------------------------------------------------------------
def cylinder(A, B, ra, rb=None, n_s=40, n_a=72, wobble=0.0, seed=0):
    """A (possibly tapered) cylinder from A to B: the side surface on a grid (s, alpha), its normals, and its frame."""
    rb = ra if rb is None else rb
    A, B = np.asarray(A, float), np.asarray(B, float)
    ax = unit(B - A)
    tmp = np.array([0.0, 1.0, 0.0]) if abs(ax[1]) < 0.9 else np.array([0.0, 0.0, -1.0])
    u = unit(np.cross(ax, tmp))
    v = np.cross(ax, u)
    s = np.linspace(0, 1, n_s)
    al = np.linspace(0, 2 * np.pi, n_a)
    S, AL = np.meshgrid(s, al, indexing="ij")
    nz = Noise(2, n=4, f0=1.0, seed=seed)
    R = (ra + (rb - ra) * S) * (1 + wobble * nz(S * 4, np.cos(AL) * 1.5 + np.sin(AL)))
    rad = np.cos(AL)[..., None] * u + np.sin(AL)[..., None] * v
    P = A + S[..., None] * (B - A) + R[..., None] * rad
    N = unit(rad - ((rb - ra) / np.linalg.norm(B - A)) * ax)
    return P, N, (ax, u, v), S, AL, R


def end_grain(out, mask, Pc, u, v, rc, t, rr, rings=(5, 8), bark=True, w=1.0):
    """A sawn log's end: the bark's ring at the edge, growth rings round a pith a little off centre (nearly
    whole, each a few strokes), and checks out from the pith."""
    pith = Pc + rr.uniform(-0.15, 0.15) * rc * u + rr.uniform(-0.15, 0.15) * rc * v
    al = np.linspace(0, 2 * np.pi, 140)
    if bark:
        rim = Pc + rc * 0.9 * (np.cos(al)[:, None] * u + np.sin(al)[:, None] * v)
        k = dash(len(al), rr, on=(20, 70), off=(2, 5))
        for a, b in runs(k):
            emit(out, mask, "grain", 0.8 * w, proj(rim[a:b])[0], t, min_len=1.0, pad=0.3)
    n = int(rr.integers(*rings))
    for j, kr in enumerate(np.linspace(0.16, 0.8, n)):
        ph = rr.uniform(0, 6.28)
        wob = 1 + 0.05 * np.sin(al * 3 + ph) + 0.03 * np.sin(al * 7 + ph * 2)
        # each ring lies between the pith and the bark, so it is eccentric as the pith is
        cen = pith + (Pc - pith) * kr
        R = (kr * rc * 0.88) * wob
        P = cen + R[:, None] * (np.cos(al)[:, None] * u + np.sin(al)[:, None] * v)
        k = dash(len(al), rr, on=(25, 80), off=(3, 9))
        for a, b in runs(k):
            emit(out, mask, "grain", 0.65 * w, proj(P[a:b])[0], t + 0.002 * j, min_len=1.0, pad=0.3)
    for _ in range(int(rr.integers(2, 5))):
        a0 = rr.uniform(0, 2 * np.pi)
        seg = pith + np.outer(np.linspace(rr.uniform(0.05, 0.3), rr.uniform(0.55, 0.85), 8) * rc, np.cos(a0) * u + np.sin(a0) * v)
        emit(out, mask, "grain", 0.7 * w, proj(seg)[0], t + 0.01, min_len=1.0, pad=0.3)
    # the pith
    emit(out, mask, "grain", 0.8 * w, proj(np.array([pith, pith + 0.012 * rc * u]))[0], t + 0.01, min_len=0.1, pad=0.3)


def log_(out, light, mask, A, B, r_, t, burn=(0.25, 0.85), seed=0, ends=True):
    """A log: its outline, the end grain at an end that faces the eye, bark along the unburnt length, the char's
    checks along the burnt middle, and the embers in the checks (the fire's strokes, which the page makes glow)."""
    rr = np.random.default_rng(seed)
    P, N, (ax, u, v), S, AL, R = cylinder(A, B, r_, r_ * rr.uniform(0.85, 1.0), wobble=0.06, seed=seed)
    S2, _ = proj(P)
    vis = np.sum(N * view_dir(P), -1) > 0
    loc, x0, y0 = region(S2, vis)
    caps = []
    for end, Pc, nrm in ((0, np.asarray(A, float), -ax), (1, np.asarray(B, float), ax)):
        if np.dot(nrm, view_dir(Pc)) > 0.05:
            caps.append((Pc, nrm, r_ if end == 0 else r_ * 0.92))
    if loc is None:
        return
    full = loc.copy()
    for Pc, nrm, rc in caps:
        al = np.linspace(0, 2 * np.pi, 80)
        ring_ = Pc + rc * (np.cos(al)[:, None] * u + np.sin(al)[:, None] * v)
        q = np.round(proj(ring_)[0] * MASK_K).astype(np.int32) - np.array([x0, y0])
        cv2.fillPoly(full, [q], 255)
    full = sub_mask(full, x0, y0, mask)
    cons = contour_of(full, x0, y0)
    outline_strokes(out, mask, cons, t, w=1.1)
    tone = sky_tone(N)
    fl = fire_light(N, P)
    na = AL.shape[1]
    for j in range(0, na, 2):
        Sj, vj = S2[:, j], vis[:, j]
        if not vj.any():
            continue
        sj = S[:, j]
        burnt = (sj > burn[0] + rr.uniform(-0.05, 0.05)) & (sj < burn[1] + rr.uniform(-0.05, 0.05))
        tj = tone[:, j]
        Ss = resample(Sj, 1.0)
        m = len(Ss)
        idx = np.clip(np.round(np.linspace(0, len(sj) - 1, m)).astype(int), 0, len(sj) - 1)
        thr = ((j * 0.618) % 1) * 0.7 + 0.06
        k_b = vj[idx] & ~burnt[idx] & (tj[idx] > thr * 0.8)
        k_b &= dash(m, rr, on=(8, 30), off=(1, 4))
        for a, b in runs(k_b):
            emit(out, mask, "bark", 0.85, Ss[a:b], t + 0.004)
        k_c = vj[idx] & burnt[idx] & (tj[idx] > thr)
        k_c &= dash(m, rr, on=(3, 7), off=(1.5, 3))
        for a, b in runs(k_c):
            emit(out, mask, "char", 0.85, Ss[a:b], t + 0.008)
        fj = fl[:, j]
        k_e = vj[idx] & burnt[idx] & (fj[idx] > 0.25 + 0.5 * ((j * 0.414) % 1))
        k_e &= dash(m, rr, on=(2, 6), off=(2, 5))
        for a, b in runs(k_e):
            band = 0 if fj[idx[a:b]].mean() > 1.0 else 1
            emit(light, mask, "light", 0.9, Ss[a:b] + np.array([0, 0.9]), t + 0.01, band=band, min_len=0.8)
    for i in range(2, S.shape[0] - 2, 2):
        si = S[i, 0]
        if not (burn[0] < si < burn[1]):
            continue
        Si, vi = S2[i], vis[i]
        k = vi & (rr.random(len(vi)) < 0.6)
        for a, b in runs(k):
            if b - a >= 2 and rr.random() < 0.5:
                emit(out, mask, "char", 0.75, Si[a:min(b, a + 4)], t + 0.01, min_len=0.8)
    if ends:
        for Pc, nrm, rc in caps:
            end_grain(out, mask, Pc, u, v, rc, t + 0.012, rr)
    mask.add_raster(full, x0, y0)


# --- the bed: ash and coals ------------------------------------------------------------------------------------
def bed(out, light, mask, t):
    """The floor of the ring: ash (fine stipple, pale) and coals (small blocks outlined in the fire's ink)."""
    r = np.random.default_rng(SEED + 20)
    coals = []
    for _ in range(150):
        rad = 0.66 * math.sqrt(r.random())
        a = r.uniform(0, 2 * np.pi)
        C = np.array([rad * math.cos(a), FLOOR + 0.01, rad * math.sin(a)])
        sz = r.uniform(0.02, 0.05) * (1.2 - rad)
        k = int(r.integers(4, 7))
        ang = np.sort(r.uniform(0, 2 * np.pi, k))
        poly = C + np.stack([np.cos(ang) * sz * r.uniform(0.7, 1.3, k), np.zeros(k), np.sin(ang) * sz * r.uniform(0.7, 1.3, k)], -1)
        S = proj(np.vstack([poly, poly[:1]]))[0]
        heat = (0.75 - rad) / 0.75
        if heat > 0.25 and r.random() < 0.85:
            emit(light, mask, "light", 1.0, S, t + 0.01 * r.random(), band=0 if heat > 0.6 else 1, min_len=1.0, pad=0.8)
            coals.append(S.mean(0).tolist() + [heat])
        else:
            emit(out, mask, "char", 0.8, S, t + 0.01 * r.random(), min_len=1.0, pad=0.8)
    th = np.linspace(0, 2 * np.pi, 120)
    disk = proj(np.stack([RI * np.cos(th), np.full_like(th, FLOOR), RI * np.sin(th)], -1))[0]
    xs = r.uniform(disk[:, 0].min(), disk[:, 0].max(), 4000)
    ys = r.uniform(disk[:, 1].min(), disk[:, 1].max(), 4000)
    poly = disk.astype(np.float32)
    for x, y in zip(xs, ys):
        if cv2.pointPolygonTest(poly, (float(x), float(y)), False) <= 0:
            continue
        W, _ = unproject_ground(np.array([x]), np.array([y]), FLOOR)
        rad = math.hypot(W[0, 0], W[0, 2])
        p = 0.12 + 0.4 * (rad / RI)
        if r.random() < p:
            emit(out, mask, "stipple", 0.75, [[x, y], [x + 0.3, y + 0.1]], t + 0.02 * r.random(), min_len=0.1, pad=0.5)
    mask.add([disk])
    return coals


# --- props: pen drawings on their own planes, set in the scene ---------------------------------------------------
class Prop:
    """A thing drawn on its own plane (or a bent one): strokes in local metres (u, v), a map from local to the
    world, a silhouette (local) that hides what is behind it once it is drawn."""

    def __init__(self, to_world, t0, t1):
        self.to_world = to_world
        self.t0, self.t1 = t0, t1
        self.items = []  # (kind, w, local pts, share of the prop's time, band, layer)
        self.sil = []

    def add(self, kind, w, pts, at, layer="sheet", band=0, step=0.0015):
        pts = np.asarray(pts, float)
        if len(pts) < 2:
            return
        # resample in local units so the projected line is smooth
        seg = np.hypot(*np.diff(pts, axis=0).T)
        L = seg.sum()
        if L > step:
            n = int(math.ceil(L / step)) + 1
            c = np.concatenate([[0], np.cumsum(seg)])
            s = np.linspace(0, L, n)
            pts = np.stack([np.interp(s, c, pts[:, 0]), np.interp(s, c, pts[:, 1])], -1)
        self.items.append((kind, w, pts, at, band, layer))

    def sheet(self, loc):
        return proj(self.to_world(np.asarray(loc, float)))[0]

    def render(self, out, light, mask, pad=0.5):
        for kind, w, pts, at, band, layer in self.items:
            S = self.sheet(pts)
            t = self.t0 + (self.t1 - self.t0) * at
            emit(light if layer == "light" else out, mask, kind, w, S, t, band=band, min_len=0.6, pad=pad, step=0.7)
        mask.add([self.sheet(p) for p in self.sil])


def frame_map(O, U, V):
    O, U, V = (np.asarray(x, float) for x in (O, U, V))
    return lambda L: O + L[..., 0:1] * U + L[..., 1:2] * V


def boot_drawing(p, rr, lying=False, fire_side=1.0):
    """A child's western boot in profile, toe to +u, sole on v = 0 (metres): about 19 cm heel to toe and 25 cm
    tall, as the boy's in DSC_8483 and 8487. The suede foot and the tall heel counter (pale: stippled), the tooled
    shaft (dark: only its stitching shows, rows of flames up from the side seam), the piping down the side seam
    (in the fire's ink: it is red), the pull holes ringed near the top, the pull strap standing up in the scallop,
    the stacked heel, the welt along the sole, and the opening of the shaft."""
    outer = [(0.010, 0.0), (0.052, 0.0), (0.057, 0.031), (0.07, 0.028), (0.092, 0.016), (0.112, 0.006),
             (0.135, 0.002), (0.172, 0.004), (0.194, 0.012), (0.198, 0.022), (0.192, 0.033), (0.175, 0.045),
             (0.15, 0.057), (0.124, 0.07), (0.103, 0.086), (0.089, 0.108), (0.083, 0.14), (0.082, 0.18),
             (0.085, 0.218), (0.09, 0.247), (0.074, 0.241), (0.058, 0.229), (0.046, 0.226), (0.032, 0.233),
             (0.014, 0.242), (0.0, 0.249), (0.002, 0.205), (0.005, 0.16), (0.003, 0.115), (-0.002, 0.075),
             (0.0, 0.05), (0.006, 0.035)]
    O = spline(outer, n=8, closed=True)
    p.sil.append(O)
    # the outline in a few deliberate strokes: the sole and toe, the instep and front, the top, the back
    n = len(O)
    cuts = [0, int(n * 0.29), int(n * 0.55), int(n * 0.81), n]
    for i in range(4):
        seg = O[max(0, cuts[i] - 1):cuts[i + 1] + 1]
        p.add("prop", 1.05 if i != 2 else 0.95, seg, 0.02 + 0.05 * i)
    # the heel: its top line, two lifts of the stack, the breast
    p.add("detail", 0.9, [(0.006, 0.034), (0.057, 0.031)], 0.24)
    for v in (0.012, 0.023):
        p.add("detail", 0.7, [(0.009, v), (0.054, v - 0.001)], 0.26)
    # the welt along the forefoot, with its stitches
    welt = spline([(0.062, 0.03), (0.09, 0.019), (0.115, 0.011), (0.15, 0.009), (0.18, 0.012), (0.193, 0.019)], n=8)
    p.add("detail", 0.8, welt, 0.28)
    for s in np.linspace(0.1, 0.9, 9):
        i = int(s * (len(welt) - 1))
        a = welt[i]
        p.add("detail", 0.55, [a + (0, 0.001), a + (0.0, 0.0055)], 0.3)
    # the shaft's lower edge, where the dark tooled leather meets the pale suede
    seam = spline([(0.0835, 0.13), (0.072, 0.108), (0.056, 0.094), (0.044, 0.091), (0.031, 0.101), (0.018, 0.122), (0.004, 0.145)], n=8)
    p.add("prop", 0.85, seam, 0.34)
    # the piping down the side seam (two fine lines, the fire's ink)
    for off in (-0.0018, 0.0018):
        p.add("pipe", 0.85, spline([(0.046 + off, 0.226), (0.0445 + off, 0.17), (0.0445 + off, 0.12), (0.044 + off, 0.092)], n=6), 0.44)
    # the tooling: rows of stitched flames sweeping up and out from the side seam, front and back
    for side in (1, -1):
        for j in range(3):
            o = 0.006 + 0.0085 * j
            base = (0.045 + side * 0.003, 0.1 + 0.006 * j)
            pts = spline([base, (0.045 + side * (o * 0.8), 0.13), (0.045 + side * o, 0.165), (0.045 + side * (o + 0.004), 0.2), (0.045 + side * (o + 0.006), 0.218 - 0.004 * j)], n=8)
            # stitches: short dashes along the row
            L = len(pts)
            for a in range(0, L - 2, 3):
                p.add("detail", 0.6, pts[a:a + 2], 0.48 + 0.04 * j)
        # flames off the outer row
        for k in range(4):
            v0 = 0.13 + 0.022 * k
            x0 = 0.045 + side * (0.026 + 0.0015 * k)
            p.add("detail", 0.6, [(x0, v0), (x0 + side * 0.006, v0 + 0.012), (x0 + side * 0.004, v0 + 0.018)], 0.6)
    # the pull holes near the top, each ringed, and the pull strap standing up in the scallop
    for cu, cv in ((0.071, 0.213), (0.018, 0.216)):
        al = np.linspace(0, 2 * np.pi, 24)
        p.add("prop", 0.7, np.stack([cu + 0.0055 * np.cos(al), cv + 0.0065 * np.sin(al)], -1), 0.64)
        p.add("detail", 0.6, np.stack([cu + 0.0095 * np.cos(al), cv + 0.0105 * np.sin(al)], -1), 0.66)
    strap = [(0.039, 0.228), (0.04, 0.252), (0.044, 0.257), (0.05, 0.256), (0.054, 0.251), (0.055, 0.226)]
    p.add("prop", 0.8, spline(strap, n=6), 0.7)
    p.sil.append(spline(strap + [(0.047, 0.22)], n=4, closed=True))
    # the opening of the shaft: its far lip, above the near one
    lip = spline([(0.09, 0.247), (0.07, 0.257), (0.046, 0.261), (0.02, 0.258), (0.0, 0.249)], n=8)
    p.add("prop", 0.8, lip, 0.72)
    p.sil.append(np.vstack([lip, O[int(n * 0.55):int(n * 0.81)][::-1]]))
    # the toe's stitched bug
    p.add("detail", 0.65, spline([(0.188, 0.02), (0.183, 0.031), (0.168, 0.041), (0.148, 0.05)], n=6), 0.76)
    p.add("detail", 0.6, spline([(0.172, 0.026), (0.165, 0.033), (0.152, 0.038)], n=5), 0.78)
    # suede: stipple over the pale foot and counter, thicker where the light comes from above
    poly = O
    foot = np.vstack([seam, [(0.004, 0.145), (-0.001, 0.075), (0.006, 0.035), (0.057, 0.031), (0.11, 0.008), (0.19, 0.012), (0.196, 0.028), (0.15, 0.057), (0.103, 0.086), (0.0835, 0.13)]])
    pp = foot.astype(np.float32)
    for _ in range(420):
        x, y = rr.uniform(0, 0.2), rr.uniform(0.0, 0.15)
        if cv2.pointPolygonTest(pp * 1000, (x * 1000, y * 1000), True) < 2.2:
            continue
        lit = 0.25 + 0.75 * np.clip((y - 0.01) / 0.12, 0, 1)
        if rr.random() < lit * 0.6:
            p.add("stipple", 0.75, [(x, y), (x + 0.0006, y + 0.0002)], 0.8 + 0.15 * rr.random())
    # the fire's light on the side of the foot that faces it
    if fire_side > 0:
        for k in range(5):
            v = 0.04 + 0.012 * k
            p.add("light", 0.8, [(0.13 - 0.01 * k, v), (0.165 - 0.012 * k, v + 0.004)], 0.9, layer="light", band=2)


def boots(out, light, mask, t0, t1):
    """The boy's boots by the ring: one standing, its toe to the ring; its pair on its side against the stones."""
    rr = np.random.default_rng(SEED + 300)
    # the standing boot: its plane square to the ground, turned a little to the eye, the toe to the left
    O1 = np.array([0.98, 0.0, -1.42])
    yaw = math.radians(-18)
    U1 = np.array([-math.cos(yaw), 0.0, math.sin(yaw)])
    p1 = Prop(frame_map(O1, U1, [0, 1, 0]), t0 + 0.45 * (t1 - t0), t1)
    boot_drawing(p1, rr)
    # the lying boot: on its side, its sole to the eye, its shaft along the ring's foot to the left, its heel's
    # back propped on the stones so its side faces up and toward the eye
    O2 = np.array([0.5, 0.035, -1.27])
    tilt = math.radians(35)  # its side's plane from the ground: rolled back against the stones
    Vd = unit(np.array([-1.0, 0.0, 0.25]))  # the boot's up: along the ground, to the left
    side = unit(np.cross(Vd, [0, 1.0, 0]))  # horizontal, square to it (toward the ring)
    if side[2] < 0:
        side = -side
    U2 = unit(math.cos(tilt) * side + math.sin(tilt) * np.array([0, 1.0, 0]))  # the toe: away, to the stones, and up
    p2 = Prop(frame_map(O2, U2, Vd), t0, t0 + 0.55 * (t1 - t0))
    boot_drawing(p2, rr, lying=True, fire_side=0)
    p1.render(out, light, mask)
    p2.render(out, light, mask)
    return p1, p2


def glove_drawing(p, rr):
    """A leather work glove, the gauntlet's cuff at v = 0, the fingers down to v = -0.3 (metres): the flared
    cuff with its open lip, the seam at the wrist, the thumb out to the side, four fingers a little apart and
    curled, the seams between them, creases at the knuckles."""
    cuff = [(-0.07, 0.0), (-0.062, -0.06), (-0.05, -0.12), (0.05, -0.12), (0.062, -0.06), (0.072, 0.0)]
    # the hand, palm down, fingers hanging
    hand = [(-0.05, -0.12), (-0.058, -0.15), (-0.085, -0.19), (-0.094, -0.215), (-0.088, -0.226), (-0.074, -0.218),
            (-0.055, -0.195), (-0.05, -0.205), (-0.05, -0.27), (-0.044, -0.283), (-0.034, -0.278), (-0.03, -0.212),
            (-0.026, -0.288), (-0.018, -0.3), (-0.007, -0.293), (-0.005, -0.214), (-0.001, -0.292), (0.008, -0.302),
            (0.018, -0.293), (0.02, -0.212), (0.024, -0.278), (0.033, -0.286), (0.042, -0.276), (0.046, -0.2),
            (0.05, -0.15), (0.05, -0.12)]
    outline = spline(cuff[:3] + hand + cuff[4:], n=6, closed=True)
    p.sil.append(outline)
    p.add("prop", 1.0, spline(cuff[:3] + hand[:8], n=6), 0.05)
    p.add("prop", 1.0, spline(hand[7:25], n=6), 0.15)
    p.add("prop", 1.0, spline(hand[24:] + cuff[4:], n=6), 0.25)
    # the cuff's open lip (its far edge seen over the near)
    p.add("prop", 0.85, spline([(-0.07, 0.0), (-0.03, 0.016), (0.03, 0.017), (0.072, 0.0)], n=8), 0.3)
    p.sil.append(spline([(-0.07, 0.0), (-0.03, 0.016), (0.03, 0.017), (0.072, 0.0), (0.0, -0.01)], n=6, closed=True))
    # the wrist seam and its stitches
    p.add("detail", 0.8, [(-0.05, -0.118), (0.05, -0.118)], 0.38)
    for x in np.linspace(-0.045, 0.045, 8):
        p.add("detail", 0.55, [(x, -0.112), (x + 0.003, -0.108)], 0.4)
    # the seams between the fingers, up to the knuckles
    for x in (-0.03, -0.005, 0.02):
        p.add("detail", 0.7, [(x, -0.212), (x - 0.001, -0.19)], 0.45)
    # creases across the fingers and the back of the hand
    for (x0, x1, v) in ((-0.048, -0.032, -0.24), (-0.026, -0.006, -0.245), (-0.002, 0.019, -0.244), (0.022, 0.044, -0.235),
                        (-0.044, -0.03, -0.262), (-0.024, -0.008, -0.27), (0.0, 0.017, -0.268), (0.026, 0.04, -0.256)):
        p.add("detail", 0.65, spline([(x0, v), ((x0 + x1) / 2, v - 0.004), (x1, v)], n=4), 0.5)
    p.add("detail", 0.65, spline([(-0.04, -0.165), (-0.01, -0.175), (0.03, -0.17)], n=5), 0.55)
    p.add("detail", 0.65, [(-0.07, -0.19), (-0.06, -0.205)], 0.55)
    # the leather's form: strokes along the cuff, short marks down the fingers, where the light is
    for x in np.linspace(-0.055, 0.055, 9):
        a = rr.uniform(-0.1, -0.06)
        p.add("hatch", 0.7, [(x * (1 - 0.15 * (a + 0.06)), a), (x * 0.86, a - rr.uniform(0.03, 0.05))], 0.6 + 0.1 * rr.random())
    for x in (-0.042, -0.017, 0.007, 0.031):
        for k in range(3):
            v = -0.215 - 0.02 * k - rr.uniform(0, 0.006)
            p.add("hatch", 0.6, [(x - 0.003, v), (x - 0.003, v - 0.009)], 0.7)
    # firelight on the cuff, which faces the fire over the rim
    for k in range(5):
        x = -0.05 + 0.025 * k
        p.add("light", 0.8, [(x, -0.02), (x * 0.95, -0.05)], 0.85, layer="light", band=1)


def glove(out, light, mask, t0, t1, th=0.52):
    """The glove draped over the rim: the cuff on the rim's top, the hand down the wall's outer face."""
    rr = np.random.default_rng(SEED + 310)
    out_dir = np.array([math.sin(th), 0.0, -math.cos(th)])
    tang = np.array([math.cos(th), 0.0, math.sin(th)])
    top = np.array([0.0, HW + 0.085, 0.0]) + 0.83 * out_dir  # the cuff's lip, on the rim stones
    bend = 0.12  # metres along the glove at which it goes over the edge

    def to_world(L):
        u, v = L[..., 0:1], L[..., 1:2]
        s = -v  # along the glove from the cuff's lip
        flat = top + u * tang + np.minimum(s, bend) * out_dir
        # over the edge: round a short bend, then down the face (leaning out a little, as the stones do)
        over = np.maximum(s - bend, 0)
        ang = np.minimum(over / 0.05, 1.0) * (math.pi / 2 - 0.25)
        arc = 0.05 * (np.sin(ang) * out_dir - (1 - np.cos(ang)) * np.array([0, 1.0, 0]))
        rest = np.maximum(over - 0.05 * (math.pi / 2 - 0.25), 0)
        down = rest * unit(np.array([0, -1.0, 0]) + 0.25 * out_dir)
        return flat + arc + down + 0.02 * out_dir * (over > 0)

    p = Prop(to_world, t0, t1)
    glove_drawing(p, rr)
    p.render(out, light, mask)
    return p


def guitar_drawing(p, rr, fire=1.0):
    """An acoustic guitar of the dreadnought shape, the end pin at v = 0, the headstock's top at v = 1.03
    (metres): the body's outline, the side's depth along one flank, the soundhole and its rosette, the pickguard,
    the bridge and its pins, the neck with its frets, the headstock and its six tuners, and the strings."""
    half = [(0.0, 0.0), (0.09, 0.004), (0.155, 0.025), (0.192, 0.07), (0.2, 0.125), (0.188, 0.19), (0.155, 0.255),
            (0.138, 0.29), (0.142, 0.325), (0.152, 0.37), (0.15, 0.415), (0.133, 0.462), (0.095, 0.493), (0.04, 0.505), (0.0, 0.506)]
    R = spline(half, n=8)
    body = np.vstack([R[::-1][:-1] * np.array([1, 1]), (R * np.array([-1, 1]))])
    p.sil.append(body)
    p.add("prop", 1.1, R, 0.02)
    p.add("prop", 1.1, R * np.array([-1, 1]), 0.06)
    # the side's depth: the body's edge again, offset along the flank that turns from the eye
    dep = 0.09
    side = R * np.array([-1, 1]) + np.array([-dep * 0.55, -dep * 0.12])
    p.add("prop", 0.9, side[2:-3], 0.12)
    p.sil.append(np.vstack([R * np.array([-1, 1]), side[::-1]]))
    for k in range(2, len(side) - 3, 3):
        a = R[k] * np.array([-1, 1])
        p.add("hatch", 0.6, [a + np.array([-0.004, 0]), side[k] + np.array([0.004, 0])], 0.16)
    # the binding: a fine line inside the edge
    p.add("detail", 0.6, spline([(x * 0.95, 0.01 + y * 0.975) for x, y in half], n=6), 0.2)
    p.add("detail", 0.6, spline([(-x * 0.95, 0.01 + y * 0.975) for x, y in half], n=6), 0.22)
    # the soundhole and the rosette
    al = np.linspace(0, 2 * np.pi, 48)
    sh = (0.0, 0.385)
    p.add("prop", 0.95, np.stack([sh[0] + 0.05 * np.cos(al), sh[1] + 0.05 * np.sin(al)], -1), 0.3)
    for rr_ in (0.058, 0.066):
        p.add("detail", 0.6, np.stack([sh[0] + rr_ * np.cos(al), sh[1] + rr_ * np.sin(al)], -1), 0.33)
    # the pickguard: a teardrop under the soundhole on the bass side
    pg = spline([(0.03, 0.318), (0.085, 0.3), (0.118, 0.33), (0.11, 0.375), (0.07, 0.36), (0.055, 0.335)], n=6, closed=True)
    p.add("detail", 0.75, pg, 0.36)
    # the bridge and its pins, the saddle
    br = [(-0.075, 0.195), (-0.06, 0.188), (0.06, 0.188), (0.075, 0.195), (0.06, 0.222), (-0.06, 0.222), (-0.075, 0.195)]
    p.add("prop", 0.9, br, 0.4)
    p.add("detail", 0.7, [(-0.04, 0.215), (0.04, 0.217)], 0.42)
    for x in np.linspace(-0.026, 0.026, 6):
        a2 = np.linspace(0, 2 * np.pi, 8)
        p.add("detail", 0.55, np.stack([x + 0.0028 * np.cos(a2), 0.2 + 0.0028 * np.sin(a2)], -1), 0.44)
    # the neck and the fingerboard, the frets (twelve-tone spacing, fourteen clear of the body)
    nut = 0.858
    neck_l = [(-0.028, 0.5), (-0.022, nut)]
    neck_r = [(0.028, 0.5), (0.022, nut)]
    p.add("prop", 1.0, neck_l, 0.5)
    p.add("prop", 1.0, neck_r, 0.52)
    p.sil.append(np.array([neck_l[0], neck_l[1], neck_r[1], neck_r[0]]))
    p.add("detail", 0.6, [(-0.024, 0.506), (-0.019, nut)], 0.54)  # the fingerboard's edge
    for n in range(1, 15):
        v = nut - 0.645 * (1 - 2 ** (-n / 12))
        w = 0.022 + (0.028 - 0.022) * (nut - v) / (nut - 0.5)
        p.add("detail", 0.6, [(-w * 0.95, v), (w * 0.95, v)], 0.56 + 0.01 * n)
    for v, x in ((0.79, 0.0), (0.7, 0.0), (0.635, 0.0)):  # the markers at the fifth, seventh, ninth
        p.add("detail", 0.6, [(x - 0.002, v), (x + 0.002, v)], 0.6)
    # the headstock, a little wider at its top, and the tuners: three a side, knobs standing out
    hs = [(-0.022, nut), (-0.026, 0.9), (-0.04, 1.02), (-0.03, 1.033), (0.0, 1.028), (0.03, 1.033), (0.04, 1.02), (0.026, 0.9), (0.022, nut)]
    p.add("prop", 1.0, spline(hs, n=5), 0.7)
    p.sil.append(spline(hs, n=5))
    p.add("detail", 0.8, [(-0.022, nut), (0.022, nut)], 0.72)  # the nut
    for k, v in enumerate((0.9, 0.945, 0.99)):
        for sgn in (-1, 1):
            x = sgn * (0.026 + 0.012 * (v - 0.9) / 0.12)
            a2 = np.linspace(0, 2 * np.pi, 12)
            c = (x + sgn * 0.017, v)
            p.add("detail", 0.7, [(x, v), (c[0] - sgn * 0.006, v)], 0.74 + 0.01 * k)
            p.add("prop", 0.7, np.stack([c[0] + 0.0065 * np.cos(a2), c[1] + 0.0045 * np.sin(a2)], -1), 0.76 + 0.01 * k)
            p.sil.append(np.stack([c[0] + 0.0065 * np.cos(a2), c[1] + 0.0045 * np.sin(a2)], -1))
            p.add("detail", 0.55, [(sgn * 0.012, v), (sgn * 0.014, v + 0.004)], 0.78)  # the post
    # the strings: six from the bridge pins to the nut, fine
    for j, x in enumerate(np.linspace(-0.026, 0.026, 6)):
        xn = x * 0.017 / 0.026
        p.add("detail", 0.4 + 0.04 * (5 - j), [(x, 0.2), (xn, nut)], 0.82)
    # the top's grain and its shading toward the edges, where the light is (the sky from above)
    for x in np.linspace(-0.17, 0.17, 14):
        if abs(x) < 0.07:
            continue
        y0, y1 = 0.04 + 0.1 * (abs(x) / 0.2) ** 2, 0.47 - 0.06 * (abs(x) / 0.2) ** 2
        k = dash(40, rr, on=(3, 9), off=(1, 3))
        ys = np.linspace(y0, y1, 40)
        for a, b in runs(k):
            if 0.29 < ys[a] < 0.47 and abs(x) < 0.08:
                continue
            p.add("hatch", 0.55, [(x, ys[a]), (x * 0.995, ys[b - 1])], 0.86)
    # the fire's light on the top's face that turns to it
    if fire > 0:
        for x in np.linspace(0.06, 0.17, 6):
            p.add("light", 0.8, [(x, 0.08 + 0.05 * (x - 0.06) / 0.11), (x, 0.17)], 0.92, layer="light", band=2)


def guitar(out, light, mask, base, face_dir, lean_to, t0, t1, lean=0.42, turn=0.0, seed=0):
    """A guitar standing on its end pin on the ground, leaning back against a bench's seat (lean: radians from
    upright), its face turned to face_dir (horizontal, then `turn` more toward the eye)."""
    rr = np.random.default_rng(SEED + 320 + seed)
    f = unit(np.asarray(face_dir, float))
    c, s = math.cos(turn), math.sin(turn)
    f = np.array([c * f[0] - s * f[2], 0.0, s * f[0] + c * f[2]])
    across = unit(np.cross([0, 1.0, 0], f))
    up = np.array([0, math.cos(lean), 0]) - math.sin(lean) * f  # leaning back, away from its face
    p = Prop(frame_map(base, across, up), t0, t1)
    guitar_drawing(p, rr)
    p.render(out, light, mask)
    return p


def hat_drawing(p, rr):
    """A cowboy hat seen from its side and a little above, the brim's bottom at v = 0 (metres): the brim
    curled up at both sides, its top surface as a flat band in front of the crown, the crown pinched in front with
    the crease down its top, the band round its foot."""
    # the brim: its front edge dips toward the eye in the middle and both sides roll up hard (a cattleman's)
    brim_front = spline([(-0.215, 0.115), (-0.205, 0.075), (-0.17, 0.03), (-0.1, 0.004), (0.0, -0.006), (0.1, 0.004), (0.17, 0.03), (0.205, 0.075), (0.215, 0.115)], n=8)
    brim_back = spline([(-0.215, 0.115), (-0.185, 0.082), (-0.12, 0.062), (0.0, 0.058), (0.12, 0.062), (0.185, 0.082), (0.215, 0.115)], n=8)
    # the crown: taller than it is wide at the top, pinched in front (narrower at the top), a dent each side
    crown = spline([(-0.083, 0.045), (-0.085, 0.09), (-0.078, 0.135), (-0.062, 0.162), (-0.04, 0.158), (-0.022, 0.138), (0.0, 0.132), (0.022, 0.138), (0.04, 0.158), (0.062, 0.162), (0.078, 0.135), (0.085, 0.09), (0.083, 0.045)], n=8)
    p.sil.append(np.vstack([brim_front, brim_back[::-1]]))
    p.sil.append(np.vstack([crown, [(0.0, 0.03)]]))
    p.add("prop", 1.15, brim_front, 0.05)
    p.add("prop", 0.9, brim_back[:5], 0.15)
    p.add("prop", 0.9, brim_back[-5:], 0.17)
    p.add("prop", 1.15, crown, 0.25)
    # the brim's thickness under its front edge, the band and its bow
    p.add("detail", 0.75, brim_front[6:-6] + np.array([0, -0.006]), 0.35)
    p.add("detail", 0.9, spline([(-0.086, 0.052), (0.0, 0.047), (0.086, 0.052)], n=6), 0.45)
    p.add("detail", 0.9, spline([(-0.087, 0.07), (0.0, 0.065), (0.087, 0.07)], n=6), 0.47)
    p.add("detail", 0.7, [(-0.06, 0.05), (-0.068, 0.04)], 0.48)
    p.add("detail", 0.7, [(-0.055, 0.05), (-0.058, 0.038)], 0.48)
    # the crease down the crown's top, the pinch's two dents
    p.add("detail", 0.85, spline([(0.0, 0.146), (-0.003, 0.125), (-0.008, 0.1)], n=5), 0.55)
    p.add("detail", 0.75, spline([(-0.045, 0.148), (-0.036, 0.12), (-0.032, 0.09)], n=5), 0.58)
    p.add("detail", 0.75, spline([(0.045, 0.148), (0.036, 0.12), (0.032, 0.09)], n=5), 0.6)
    # the felt's form: short strokes round the crown on its shaded side (right), following its curve
    for k in range(9):
        v = 0.075 + 0.008 * k
        p.add("hatch", 0.6, spline([(0.035, v + 0.004), (0.06, v), (0.08, v - 0.006)], n=4), 0.7)
    # the brim's rolled sides: strokes following the roll
    for sg in (-1, 1):
        for k in range(5):
            x0 = sg * (0.12 + 0.015 * k)
            p.add("hatch", 0.6, spline([(x0, 0.012 + 0.006 * k), (x0 + sg * 0.02, 0.03 + 0.008 * k), (x0 + sg * 0.03, 0.06 + 0.004 * k)], n=4), 0.75)


def hat(out, light, mask, base, face_dir, t0, t1):
    rr = np.random.default_rng(SEED + 330)
    f = unit(np.asarray(face_dir, float))
    across = unit(np.cross([0, 1.0, 0], f))
    p = Prop(frame_map(base, across, [0, 1.0, 0]), t0, t1)
    hat_drawing(p, rr)
    p.render(out, light, mask)
    return p


# --- the branding iron and its brand ---------------------------------------------------------------------------
IRON_HEAD = np.array([0.38, FLOOR + 0.035, 0.25])
IRON_RIM_TH = 1.22  # where it crosses the rim (radians round from the nearest point, to the right)
IRON_LEN = 1.42


def iron_geom():
    rim = np.array([0.9 * math.sin(IRON_RIM_TH), HW + 0.085, -0.9 * math.cos(IRON_RIM_TH)])
    d = unit(rim - IRON_HEAD)
    end = IRON_HEAD + d * IRON_LEN
    return rim, d, end


def iron(out, light, mask, t, part):
    """The iron, as in DSC_8480, 8483 and 8487: a steel rod a little over a metre long, resting on the rim with
    its head in the coals, a coiled spring for a grip at its cool end and a ring at the very end. `part`: "out"
    (the rod beyond the rim, the coil and the ring: in front of the ring) or "in" (the rod inside the ring and the
    head, the ranch's brand, which the page draws glowing; the shank bends so the brand's face is to the eye, as
    the head in DSC_8487 is set at an angle to the rod)."""
    rim, d, end = iron_geom()
    ss = np.linspace(0, 1, 200)
    seg = IRON_HEAD + np.outer(ss, end - IRON_HEAD)
    S = proj(seg)[0]
    s_cut = np.linalg.norm(rim - IRON_HEAD) / IRON_LEN
    grip0 = 1 - 0.2 / IRON_LEN  # where the coil begins
    up = np.array([0.0, 1.0, 0.0])
    u = unit(np.cross(d, up))
    v = np.cross(u, d)
    rad = 0.0065  # the rod's radius
    if part == "out":
        sel = (ss >= s_cut - 0.02) & (ss <= grip0 + 0.01)
        # the rod: its top edge (lit by the sky) and its underside, a hair apart
        emit(out, mask, "iron", 1.25, proj(seg[sel])[0], t, pad=0.4)
        # the coil: a close spring round the last 0.18 m before the ring, its front turns
        sh = np.linspace(0, 1, 1400)
        a = sh * 8 * 2 * np.pi
        base = IRON_HEAD + d * (IRON_LEN - 0.2) + np.outer(sh * 0.17, d)
        rc = 0.02
        H = base + rc * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v)
        Nh = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
        front = np.sum(Nh * view_dir(H), -1) > -0.05
        Sh = proj(H)[0]
        for a_, b_ in runs(front):
            emit(out, None, "iron", 0.85, Sh[a_:b_], t + 0.01, min_len=0.6)
        # the ring at the end: a loop of rod in the plane of the rod and the vertical
        ca = np.linspace(0, 2 * np.pi, 120)
        rl = 0.032
        cen = end + d * rl
        Lp = cen + rl * (np.cos(ca)[:, None] * (-d) + np.sin(ca)[:, None] * (0.85 * u + 0.53 * v))
        emit(out, None, "iron", 1.0, proj(Lp)[0], t + 0.02, min_len=0.6)
        Lp2 = cen + (rl - 0.006) * (np.cos(ca)[:, None] * (-d) + np.sin(ca)[:, None] * (0.85 * u + 0.53 * v))
        emit(out, None, "detail", 0.55, proj(Lp2)[0][10:70], t + 0.022, min_len=0.6)
        # the rod and its handle hide what is under them
        sil = []
        top = proj(seg[sel] + (rad + 0.003) * v)[0]
        bot = proj(seg[sel] - (rad + 0.003) * v)[0]
        sil.append(np.vstack([top, bot[::-1]]))
        ctop = proj(base + rc * 1.2 * v)[0]
        cbot = proj(base - rc * 1.2 * v)[0]
        sil.append(np.vstack([ctop, cbot[::-1]]))
        sil.append(proj(Lp)[0])
        mask.add(sil)
        return None
    sel = ss <= s_cut + 0.02
    sel &= ss >= 0.05
    emit(out, mask, "iron", 1.2, proj(seg[sel])[0], t, pad=0.4)
    # the head: the shank bends down and round so the brand's face is square to the eye; the brand as on the gate,
    # an M and an H sharing a leg, a bar under both
    W, Hh = 0.155, 0.1
    to_eye = unit(np.array([EYE[0] - IRON_HEAD[0], 0.0, EYE[2] - IRON_HEAD[2]]))
    ex = unit(np.cross([0, 1.0, 0], to_eye))
    if ex[0] < 0:
        ex = -ex
    ey = np.array([0.0, 1.0, 0.0])
    c = IRON_HEAD + np.array([0.0, Hh / 2 + 0.005, 0.0]) + 0.02 * (-to_eye)
    G = [[(0.0, 0.15), (0.0, 1.0), (0.5, 0.42), (1.0, 1.0), (1.0, 0.15)],
         [(1.0, 0.58), (1.75, 0.58)],
         [(1.75, 1.0), (1.75, 0.15)],
         [(-0.08, 0.0), (1.83, 0.0)]]
    brand = []
    for g in G:
        pts = [c + ((gx / 1.75) - 0.5) * W * ex + (gy - 0.5) * Hh * ey for gx, gy in g]
        brand.append(proj(np.array(pts))[0])
    # the shank: from the rod's end, a short bend to the middle of the brand's back
    elbow = IRON_HEAD + d * 0.05
    sk = np.array([elbow, IRON_HEAD + np.array([0.0, 0.03, 0.0]), c + 0.012 * to_eye])
    emit(out, mask, "iron", 0.9, proj(sk)[0], t, pad=0.4)
    return {"brand": [b.round(2).tolist() for b in brand]}


# --- a slab bench ----------------------------------------------------------------------------------------------
def bench(out, light, mask, C, yaw, length, t, seed=0):
    """A heavy bench: a half-log slab, flat side up, its flanks squared a little and its belly round, on two log
    rounds lying crosswise (the benches round the ring in Jack's photographs, dark and heavy). Sparse grain along
    the top (the wood is dark), lines along the flank that faces the eye, the slab's end with its growth rings
    round the heart, the rounds' end grain, and the fire's light on the faces turned to it. `yaw`: the bench's
    length direction (radians from +x)."""
    r = np.random.default_rng(seed)
    C = np.asarray(C, float)
    ax = np.array([math.cos(yaw), 0.0, math.sin(yaw)])
    dp = np.array([-math.sin(yaw), 0.0, math.cos(yaw)])
    up = np.array([0.0, 1.0, 0.0])
    D, T_, Y = 0.42, 0.2, 0.5
    # the section: a superellipse's lower half (squared flanks, round belly), across x in -D/2..D/2, down from Y

    def section(ph):  # ph 0..pi: from the back edge round the belly to the front edge
        c, s_ = np.cos(ph), np.sin(ph)
        x = (D / 2) * np.sign(c) * np.abs(c) ** 0.5
        y = Y - T_ * np.abs(s_) ** 0.5
        return x, y

    nl = 70
    s = np.linspace(-0.5, 0.5, nl)
    wv = np.linspace(-0.5, 0.5, 18)
    SS, WW = np.meshgrid(s, wv, indexing="ij")
    sag = Noise(1, n=3, f0=2, seed=seed)
    top = C + (SS * length)[..., None] * ax + (WW * D)[..., None] * dp + (Y + 0.006 * sag(SS * 3))[..., None] * up
    Ntop = np.broadcast_to(up, top.shape)
    ph = np.linspace(0.0, np.pi, 40)
    SA, PH = np.meshgrid(s, ph, indexing="ij")
    sx, sy = section(PH)
    under = C + (SA * length)[..., None] * ax + sx[..., None] * dp + sy[..., None] * up
    # normals from the section's tangent
    tx, ty = np.gradient(sx, axis=1), np.gradient(sy, axis=1)
    nx, ny = ty, -tx
    flip = np.sign(nx * sx + ny * (sy - (Y - T_ * 0.4)))
    flip = np.where(flip == 0, 1, flip)
    Nund = unit((nx * flip)[..., None] * dp + (ny * flip)[..., None] * up)
    regs = []
    for P, N in ((top, Ntop), (under, Nund)):
        S2, _ = proj(P)
        vis = np.sum(N * view_dir(P), -1) > 0
        loc, x0, y0 = region(S2, vis)
        if loc is not None:
            regs.append((loc, x0, y0))
    phe = np.linspace(0, np.pi, 40)
    ex_, ey_ = section(phe)
    for e in (-0.5, 0.5):
        Ce = C + e * length * ax
        Pe = Ce + ex_[:, None] * dp + ey_[:, None] * up
        q = np.round(proj(Pe)[0] * MASK_K).astype(np.int32)
        x0, y0 = q[:, 0].min() - 2, q[:, 1].min() - 2
        loc = np.zeros((q[:, 1].max() - y0 + 3, q[:, 0].max() - x0 + 3), np.uint8)
        cv2.fillPoly(loc, [q - np.array([x0, y0])], 255)
        regs.append((loc, x0, y0))
    X0 = min(rg[1] for rg in regs)
    Y0 = min(rg[2] for rg in regs)
    X1 = max(rg[1] + rg[0].shape[1] for rg in regs)
    Y1 = max(rg[2] + rg[0].shape[0] for rg in regs)
    full = np.zeros((Y1 - Y0, X1 - X0), np.uint8)
    for loc, x0, y0 in regs:
        full[y0 - Y0:y0 - Y0 + loc.shape[0], x0 - X0:x0 - X0 + loc.shape[1]] |= loc
    full = sub_mask(full, X0, Y0, mask)
    cons = contour_of(full, X0, Y0)
    outline_strokes(out, mask, cons, t, w=1.1)
    # the top's near edge, a firm line where the flat meets the flank that faces the eye
    for sgn in (-1, 1):
        edge = C + np.outer(np.linspace(-0.5, 0.5, 200) * length, ax) + sgn * (D / 2) * dp + Y * up
        if np.dot(sgn * dp, view_dir(C + Y * up)) > 0:
            k = dash(200, r, on=(40, 120), off=(1, 3), step=max(0.2, float(np.hypot(*np.diff(proj(edge)[0], axis=0).T).mean())))
            for a, b in runs(k):
                emit(out, mask, "outline", 0.95, proj(edge[a:b])[0], t + 0.005, pad=0.4)
    gn = Noise(2, n=4, f0=1.5, seed=seed + 1)
    for i, w0 in enumerate(np.linspace(-0.44, 0.44, 12)):
        ss = np.linspace(-0.5, 0.5, 300)
        wv_ = w0 + 0.025 * gn(ss * 3, w0 * 4)
        P = C + (ss * length)[:, None] * ax + (wv_ * D)[:, None] * dp + Y * up
        S2 = proj(P)[0]
        k = dash(len(S2), r, on=(8, 40), off=(3, 12), step=max(0.2, float(np.hypot(*np.diff(S2, axis=0).T).mean())))
        for a, b in runs(k):
            emit(out, mask, "grain", 0.8, S2[a:b], t + 0.01 + 0.02 * (a / len(S2)))
        if r.random() < 0.15:
            a0 = r.integers(20, 260)
            emit(out, mask, "grain", 1.0, S2[a0:a0 + int(r.integers(8, 30))] + np.array([0, 0.6]), t + 0.02)
    fl = fire_light(Nund, under)
    tone = sky_tone(Nund)
    S2u = proj(under)[0]
    visu = np.sum(Nund * view_dir(under), -1) > 0.05
    for j in range(1, under.shape[1] - 1, 2):
        line = S2u[:, j]
        v = visu[:, j]
        st = max(0.2, float(np.hypot(*np.diff(line, axis=0).T).mean()))
        kb = v & (tone[:, j] > 0.22 + 0.25 * ((j * 0.618) % 1)) & dash(len(line), r, on=(10, 40), off=(3, 9), step=st)
        for a, b in runs(kb):
            emit(out, mask, "grain", 0.7, line[a:b], t + 0.02)
        kf = v & (fl[:, j] > 0.03 + 0.05 * ((j * 0.618) % 1)) & dash(len(line), r, on=(5, 16), off=(2, 6), step=st)
        for a, b in runs(kf):
            emit(light, mask, "light", 1.0, line[a:b] + np.array([0, 1.0]), t + 0.02, band=2 if fl[a:b, j].mean() < 0.3 else 1)
    for e in (-0.5, 0.5):
        Ce = C + e * length * ax
        nrm = ax * np.sign(e)
        if np.dot(nrm, view_dir(Ce + Y * up)) <= 0:
            continue
        heart = Ce + (Y - T_ * 0.92) * up
        for kr in np.linspace(0.25, 0.95, 5):
            phr = np.linspace(0.02, np.pi - 0.02, 50)
            exr, eyr = section(phr)
            P = heart + (kr * exr)[:, None] * dp + (kr * (eyr - (Y - T_ * 0.92)))[:, None] * up
            # only the part of the ring under the flat
            okr = (heart[1] + kr * (eyr - (Y - T_ * 0.92))) < Y - 0.008
            k = dash(len(phr), r, on=(15, 50), off=(2, 5)) & okr
            for a, b in runs(k):
                emit(out, mask, "grain", 0.7, proj(P[a:b])[0], t + 0.03, min_len=1.0, pad=0.3)
        for _ in range(3):
            a0 = r.uniform(0.4, np.pi - 0.4)
            seg = heart + np.outer(np.linspace(0.1, 0.75, 6), np.cos(a0) * D / 2 * dp + np.sin(a0) * T_ * 0.85 * up)
            emit(out, mask, "grain", 0.7, proj(seg)[0], t + 0.032, min_len=1.0, pad=0.3)
    mask.add_raster(full, X0, Y0)
    for e in (-0.32, 0.32):
        Cl = C + e * length * ax
        rl = 0.152
        A = Cl - dp * 0.2 + up * rl
        B = Cl + dp * 0.2 + up * rl
        log_(out, light, mask, A, B, rl, t + 0.04, burn=(2, 3), seed=int(r.integers(1 << 30)))


# --- trunks ----------------------------------------------------------------------------------------------------
def trunk(out, light, mask, base, r0, t0, t1, seed=0, lean=(0.0, 0.0), pen=1.0, fire=True, row_px=2.3):
    """A pine's trunk from its foot up out of the strip's top: the edges, rimmed by the sky behind it; the bark
    as an engraver cuts it, short cross-contour strokes round the trunk broken into plates by the furrows, thick in
    the lit bands at its flanks and thinning to a few in the dark core that faces the eye; a few long furrows up the
    lit bands; roots going into the ground; and the fire's light low on the side that faces it."""
    rr = np.random.default_rng(seed)
    base = np.asarray(base, float)
    d_eye = base[2] - EYE[2]
    height = EYE[1] + (CY + 40) * d_eye / FOCAL + 1.0
    top = base + np.array([lean[0], height, lean[1]])
    taper = 0.82
    n_s = int(np.clip(height * FOCAL / d_eye * 1.1, 120, 900))
    P, N, (ax, u, v), S, AL, R = cylinder(base, top, r0, r0 * taper, n_s=n_s, n_a=160, wobble=0.035, seed=seed)
    flare = 1 + 0.4 * np.exp(-S * height / 0.3)
    P = P + ((flare - 1) * R)[..., None] * (np.cos(AL)[..., None] * u + np.sin(AL)[..., None] * v)
    S2, _ = proj(P)
    V = view_dir(P)
    ndv = np.sum(N * V, -1)
    vis = ndv > 0
    loc, x0, y0 = region(S2, vis)
    if loc is None:
        return
    loc = sub_mask(loc, x0, y0, mask)
    cons = contour_of(loc, x0, y0)
    al = np.linspace(0, 2 * np.pi, 90)
    foot = proj(base + 1.4 * r0 * (np.cos(al)[:, None] * u + np.sin(al)[:, None] * v))[0]
    y_mid = float(np.median(foot[:, 1]))
    when = lambda y: t0 + (t1 - t0) * float(np.clip((y_mid - y) / max(1.0, y_mid), 0, 1))
    for c in cons:
        p = resample(c, 1.0)
        keep = (p[:, 1] > -1) & (p[:, 1] < y_mid - 1.0)
        keep &= dash(len(p), rr, on=(40, 140), off=(1, 3))
        for a, b in runs(keep):
            q = p[a:b]
            emit(out, mask, "outline", 1.1 * pen, q, when(q[:, 1].mean()), pad=0.6)
    for k in range(int(rr.integers(4, 7))):
        a0 = rr.uniform(-0.3, np.pi + 0.3) + np.pi
        d0 = np.cos(a0) * u + np.sin(a0) * v
        d0 = unit(np.array([d0[0], 0.0, d0[2]]))
        L = rr.uniform(0.25, 0.6)
        ss = np.linspace(0, 1, 30)
        P_r = base + np.outer(1.15 * r0 + ss * L, d0) + np.outer(0.14 * r0 * (1 - ss) ** 2, [0, 1.0, 0])
        emit(out, mask, "outline", 0.8 * pen, proj(P_r)[0], t0 + 0.01, pad=0.8)
        P_r2 = P_r + np.outer((1 - ss) * 0.2 * r0, [0, 1.0, 0])
        emit(out, mask, "bark", 0.7 * pen, proj(P_r2)[0][:22], t0 + 0.012, pad=0.8)
    # the bark, row by row up the trunk, sampled evenly across its width as the eye sees it: a stroke is a few
    # px of a ring round the trunk (so it curves as the trunk is seen from below or above the eye); the sky rims
    # both flanks, the face to the eye is the trunk's dark core; the plates break where their noise crosses zero
    plate_n = Noise(2, n=4, f0=1.0, seed=seed + 9)
    patch = Noise(2, n=3, f0=0.6, seed=seed + 11)
    to_eye = np.array([EYE[0] - base[0], 0.0, EYE[2] - base[2]])
    to_eye /= np.linalg.norm(to_eye)
    side = np.array([-to_eye[2], 0.0, to_eye[0]])
    to_fire = np.array([FIRE_AT[0] - base[0], 0.0, FIRE_AT[2] - base[2]])
    fire_d = float(np.linalg.norm(to_fire))
    to_fire /= max(fire_d, 1e-6)
    hs = []
    last = 1e9
    hh = np.linspace(0, height, n_s)
    yy = proj(base + np.outer(hh, top - base) / height)[0][:, 1]
    for i, y in enumerate(yy):
        if y < -3:
            break
        if last - y >= row_px * (0.85 + 0.3 * rr.random()):
            hs.append(hh[i])
            last = y
    for ri, h in enumerate(hs):
        sfrac = h / height
        Rh = (r0 + (r0 * taper - r0) * sfrac) * (1 + 0.4 * math.exp(-sfrac * height / 0.3))
        ctr = base + (top - base) * sfrac
        px_r = Rh * FOCAL / (ctr[2] - EYE[2])
        n = max(8, int(2 * px_r / 0.6))
        xn = np.linspace(-0.995, 0.995, n)
        phi = np.arcsin(xn)
        nrm = np.cos(phi)[:, None] * to_eye + np.sin(phi)[:, None] * side
        pts = ctr + Rh * nrm
        row = proj(pts)[0]
        okr = row[:, 1] > -2
        if not okr.any():
            continue
        pn = plate_n(phi * 3.0, np.full_like(phi, h * 2.4))
        pt = patch(phi * 1.5, np.full_like(phi, h * 0.8))
        cand = okr & (np.abs(pn) > 0.07)
        cand &= dash(n, rr, on=(3, 9), off=(1.2, 2.6), step=2 * px_r / n)
        rim = np.abs(xn)
        fdot = np.clip(nrm @ to_fire, 0, 1)
        fl = fdot * 0.55 / max(fire_d, 0.6) ** 2 * float(np.clip(1.7 - h / 1.1, 0, 1)) / 0.02 if fire else np.zeros(n)
        for a, b in runs(cand):
            q = row[a:b]
            if len(q) < 2:
                continue
            tm = float(rim[a:b].mean())
            pk = 0.06 + 0.94 * float(np.clip((tm - 0.16 + 0.18 * pt[a:b].mean() + 0.08 * np.sign(xn[a:b].mean()) * -1) / 0.42, 0, 1)) ** 1.2
            fm = float(np.mean(fl[a:b])) if fire else 0.0
            if fire and fm > 0.6 + 0.9 * rr.random():
                emit(light, mask, "light", 0.9, q + np.array([0, 0.9]), when(q[:, 1].mean()), band=1 if fm > 1.8 else 2, min_len=1.2)
                continue
            if rr.random() < pk:
                jit = np.array([0, rr.uniform(-0.6, 0.6)])
                emit(out, mask, "bark", (0.58 + 0.34 * tm) * pen * rr.uniform(0.85, 1.12), q + jit, when(q[:, 1].mean()), min_len=1.2)
    # branch stubs: a few dead lower branches, short and broken, as the pines in the photographs have
    for k in range(int(rr.integers(1, 4))):
        h = rr.uniform(1.6, height * 0.9)
        sfrac = h / height
        Rh = r0 + (r0 * taper - r0) * sfrac
        sg = rr.choice([-1, 1])
        dirb = unit(sg * side + rr.uniform(-0.6, 0.6) * to_eye + np.array([0, rr.uniform(-0.35, 0.1), 0]))
        root = base + (top - base) * sfrac + Rh * 0.9 * dirb
        L = rr.uniform(0.25, 0.6)
        tip = root + dirb * L
        rb = rr.uniform(0.02, 0.035)
        a2, b2 = proj(np.array([root, tip]))[0]
        if a2[1] < 0 and b2[1] < 0:
            continue
        nrm2 = np.array([-(b2 - a2)[1], (b2 - a2)[0]])
        nrm2 /= max(np.linalg.norm(nrm2), 1e-6)
        wpx = rb * FOCAL / (root[2] - EYE[2])
        tt = when(a2[1])
        emit(out, mask, "outline", 0.9 * pen, [a2 + nrm2 * wpx, b2 + nrm2 * wpx * 0.6], tt, min_len=1.0)
        emit(out, mask, "outline", 0.75 * pen, [a2 - nrm2 * wpx, b2 - nrm2 * wpx * 0.6], tt, min_len=1.0)
        emit(out, mask, "outline", 0.75 * pen, [b2 + nrm2 * wpx * 0.6, b2 - nrm2 * wpx * 0.6 + (b2 - a2) * 0.04], tt, min_len=0.5)
    fz = Noise(2, n=5, f0=1.0, seed=seed + 7)
    for k in range(int(rr.integers(8, 13))):
        a0 = rr.uniform(0, 2 * np.pi)
        ss = np.linspace(0, 1, 900)
        aa = a0 + 0.06 * fz(ss * 30, a0 * 3)
        Rk = (r0 + (r0 * taper - r0) * ss) * (1 + 0.4 * np.exp(-ss * height / 0.3))
        Pk = base + ss[:, None] * (top - base) + Rk[:, None] * (np.cos(aa)[:, None] * u + np.sin(aa)[:, None] * v)
        Nk = unit(np.cos(aa)[:, None] * u + np.sin(aa)[:, None] * v)
        vk = np.sum(Nk * view_dir(Pk), -1)
        Sk = proj(Pk)[0]
        keep = (vk > 0.03) & (vk < 0.55) & (Sk[:, 1] > -2)
        keep &= dash(len(Sk), rr, on=(12, 50), off=(3, 10), step=max(0.2, float(np.hypot(*np.diff(Sk, axis=0).T).mean())))
        for a, b in runs(keep):
            q = Sk[a:b]
            emit(out, mask, "bark", 0.75 * pen, q, when(q[:, 1].mean()))
    mask.add_raster(loc, x0, y0)


# --- the lights ------------------------------------------------------------------------------------------------
def lights(out, mask, A, B, sag, t0, t1, n_bulbs, seed=0):
    """A string of small lights swagged between two trunks: the wire (a catenary) and the bulbs hanging from it,
    each a small ring in the warm ink with a few short rays. Returns the bulbs (sheet px) for the page."""
    rr = np.random.default_rng(seed)
    A, B = np.asarray(A, float), np.asarray(B, float)
    s = np.linspace(0, 1, 300)
    P = A + s[:, None] * (B - A) - (4 * sag * s * (1 - s))[:, None] * np.array([0, 1.0, 0])
    S = proj(P)[0]
    open_ = ~mask.covered(S, 0.6)
    mid = len(S) // 2
    lo, hi = mid, mid
    while lo > 0 and open_[lo - 1]:
        lo -= 1
    while hi < len(S) - 1 and open_[hi + 1]:
        hi += 1
    s_lo, s_hi = s[lo], s[hi]
    emit(out, None, "wire", 1.0, S[lo:hi + 1], t0)
    bulbs = []
    for k in range(n_bulbs):
        sk = (k + 0.5 + rr.uniform(-0.12, 0.12)) / n_bulbs
        Pw = A + sk * (B - A) - 4 * sag * sk * (1 - sk) * np.array([0, 1.0, 0])
        Pb = Pw - np.array([0, 0.05, 0])
        Sw, Sb = proj(Pw)[0], proj(Pb)[0]
        if not (s_lo + 0.01 < sk < s_hi - 0.01) or mask.covered(np.array([Sb]), 1.5)[0] or Sb[1] < 2:
            continue
        sc = float(px_per_m(Pb))
        tt = t0 + (t1 - t0) * sk
        emit(out, None, "wire", 0.8, [Sw, Sb], tt, min_len=0.5)
        rad = max(1.3, 0.016 * sc)
        al = np.linspace(0, 2 * np.pi, 16)
        out.append(Stroke("bulb", 1.0, Sb + rad * np.stack([np.cos(al), np.sin(al)], -1), tt + 0.002))
        for j in range(int(rr.integers(5, 8))):
            a = rr.uniform(0, 2 * np.pi)
            r0, r1 = rad + 1.5, rad + rr.uniform(2.8, 5.0)
            out.append(Stroke("bulb", 0.7, [Sb + r0 * np.array([math.cos(a), math.sin(a)]), Sb + r1 * np.array([math.cos(a), math.sin(a)])], tt + 0.004))
        bulbs.append([round(float(Sb[0]), 2), round(float(Sb[1]), 2), round(rad, 2)])
    return bulbs


# --- the ground ------------------------------------------------------------------------------------------------
def ground_tone(W):
    """The dust's light at ground points (n, 3): a little of the dusk everywhere, and the fire's, which the wall
    keeps off the ground close round the ring (it reaches the ground only past about 2 m, over the wall)."""
    dist = np.hypot(W[:, 0], W[:, 2])
    over = np.clip((dist - 1.55) / 0.9, 0, 1) ** 1.5
    fire = 1.6 * over * (2.0 / np.maximum(dist, 2.0)) ** 2
    far = np.clip(1.0 - (dist - 7.0) / 5.0, 0, 1)
    return np.clip(0.1 * far + fire, 0, 1), dist


def ground(out, mask, T):
    """The ground: the pale dust as stipple (thickest where the fire reaches it, thin in the wall's shadow and
    under the trees), pebbles, and a few clumps of grass at the trunks' feet."""
    r = np.random.default_rng(SEED + 30)
    t0, t1 = T
    cell = 2.6
    xs = np.arange(0, SW, cell)
    ys = np.arange(CY + 4, SH, cell)
    X, Y = np.meshgrid(xs, ys)
    X = (X + r.uniform(0, cell, X.shape)).ravel()
    Y = (Y + r.uniform(0, cell, Y.shape)).ravel()
    W, z = unproject_ground(X, Y)
    tone, dist = ground_tone(W)
    dn = Noise(2, n=5, f0=0.7, seed=SEED + 31)
    tone = tone * (0.7 + 0.3 * dn(W[:, 0], W[:, 2]))
    # far ground is drawn finer: fewer dots a px
    sc = FOCAL / z
    p = tone * 0.42 * np.clip(sc / 160.0, 0.3, 1.0) * np.clip(0.25 + 1.5 * (0.5 + dn(W[:, 0] * 2.3, W[:, 2] * 2.3)) ** 2, 0, 1.3)
    keep = r.random(len(X)) < p
    X, Y, dist = X[keep], Y[keep], dist[keep]
    order = np.argsort(dist + r.uniform(0, 0.6, len(dist)))
    pts = np.stack([X, Y], -1)
    cov = mask.covered(pts, 1.2)
    nmax = max(1, len(order))
    inw = (X > WORDS[0] - 4) & (X < WORDS[2] + 4) & (Y > WORDS[1] - 4) & (Y < WORDS[3] + 4)
    for rank, i in enumerate(order):
        if cov[i] or inw[i]:
            continue
        tt = t0 + (t1 - t0) * rank / nmax
        out.append(Stroke("stipple", r.uniform(0.75, 1.1), [[X[i], Y[i]], [X[i] + 0.3, Y[i] + 0.12]], tt))
    # pebbles, where the light shows them
    npb = 0
    for _ in range(400):
        rad = r.uniform(RO + 0.3, 7.0)
        a = r.uniform(0, 2 * np.pi)
        C = np.array([rad * math.cos(a), 0.0, rad * math.sin(a)])
        Sx = proj(C)[0]
        tC, _ = ground_tone(C[None, :])
        if not (0 < Sx[0] < SW and CY < Sx[1] < SH) or mask.covered(np.array([Sx]), 3)[0] or r.random() > tC[0] * 1.6:
            continue
        sz = r.uniform(0.015, 0.045)
        al = np.linspace(0, 2 * np.pi, 22)
        rr_ = 1 + 0.15 * np.sin(al * 2 + r.uniform(0, 6))
        P = C + np.stack([np.cos(al) * sz * rr_, np.zeros_like(al), np.sin(al) * sz * 0.8 * rr_], -1)
        S = proj(P)[0]
        S[:, 1] -= sz * px_per_m(C) * 0.3 * np.clip(np.sin(al), 0, 1)
        tt = t0 + (t1 - t0) * min(1.0, (rad - RO) / 6)
        k = np.sin(al) > -0.1 + 0.3 * r.random()
        for a_, b_ in runs(k):
            emit(out, mask, "outline", 0.7, S[a_:b_], tt, min_len=1.2, pad=0.8)
        npb += 1
    log(f"ground: {int(keep.sum())} dots, {npb} pebbles")


def grass(out, mask, at, t, seed):
    """A clump of grass at a ground point: blades from a common root, long and leaning, a few bent over."""
    r = np.random.default_rng(seed)
    C = np.asarray(at, float)
    Sx, z = proj(C)
    if not (0 < Sx[0] < SW and 0 < Sx[1] < SH) or mask.covered(np.array([Sx]), 2.0)[0]:
        return 0
    sc = FOCAL / z
    h = r.uniform(0.18, 0.32) * sc
    nb = int(r.integers(14, 26))
    lean = r.uniform(-0.25, 0.25)
    for j in range(nb):
        ang = -np.pi / 2 + lean + r.normal(0, 0.38)
        L = h * r.uniform(0.35, 1.0) * (1 - 0.35 * abs(ang + np.pi / 2))
        bend = r.uniform(-0.2, 0.2) + 0.5 * (ang + np.pi / 2) * r.uniform(0.5, 1.5)
        ss = np.linspace(0, 1, 10)
        bx = Sx[0] + r.uniform(-0.5, 0.5) * h * 0.18
        pts = np.stack([bx + np.cos(ang + bend * ss ** 1.5) * L * ss, Sx[1] + np.sin(ang + bend * ss ** 1.5) * L * ss], -1)
        emit(out, mask, "tuft", r.uniform(0.55, 0.8), pts, t, min_len=1.5, pad=0.8)
    return 1


# --- the order of the strokes ----------------------------------------------------------------------------------
def at_screen(sx, d, y=0.0):
    """The world point on the ground at sheet x `sx`, `d` metres in front of the eye."""
    return np.array([EYE[0] + (sx - CX) * d / FOCAL, y, EYE[2] + d])


def build():
    sheet = []
    light = []
    mask = Mask()
    T_RING = (0.0, 0.26)
    # --- nearest first (what is drawn first hides what is behind it) -------------------------------------------
    # the things left lying by the ring: the boots, the glove, the iron's handle
    boot1, boot2 = boots(sheet, light, mask, 0.88, 0.985)
    glv = glove(sheet, light, mask, 0.79, 0.86, th=0.62)
    before_iron = mask.m.copy()
    iron(sheet, light, mask, 0.29, "out")
    iron_px = mask.m & ~before_iron
    far_items, cut_cap, when = ring(sheet, light, mask, T_RING)
    # the near wall's top edge: the page clips the flames there (they stand behind it); the rod is left out
    wall = mask.m & ~iron_px
    front = []
    fy = int(proj(FIRE_AT)[0][1] * MASK_K) - 160
    for x in range(int((CX - 260) * MASK_K), int((CX + 260) * MASK_K), 4):
        col = np.flatnonzero(wall[max(0, fy):, x] > 0)
        front.append([round(x / MASK_K, 1), round((col[0] + max(0, fy)) / MASK_K, 1) if len(col) else SH])
    log(f"ring front: {len(sheet)} strokes")
    brand = iron(sheet, light, mask, 0.3, "in")
    bp = np.vstack([np.array(g) for g in brand["brand"]])
    (bx0, by0), (bx1, by1) = bp.min(0) - 2.5, bp.max(0) + 2.5
    mask.add([np.array([[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]])])
    logs = [
        ((-0.58, 0.34, -0.22), (0.3, 0.44, 0.1), 0.085, (0.25, 0.85)),
        ((0.55, 0.3, -0.12), (-0.2, 0.5, 0.3), 0.09, (0.3, 0.95)),
        ((-0.3, 0.27, 0.5), (0.42, 0.29, -0.36), 0.08, (0.15, 0.85)),
        ((-0.62, 0.25, 0.18), (0.0, 0.28, 0.6), 0.07, (0.4, 1.1)),
        ((0.02, 0.24, -0.6), (0.6, 0.26, 0.24), 0.065, (0.0, 0.7)),
    ]
    logs.sort(key=lambda L: proj(np.array([(a + b) / 2 for a, b in zip(L[0], L[1])]))[1])
    for i, (A, B, r_, burn) in enumerate(logs):
        log_(sheet, light, mask, A, B, r_, 0.25 + 0.02 * i, burn=burn, seed=SEED + 50 + i)
    coals = bed(sheet, light, mask, 0.24)
    far_ring(sheet, light, mask, far_items, cut_cap, when, (0.18, 0.32))
    log(f"ring all: {len(sheet)} strokes, {len(light)} firelight")
    # the benches in a half circle round the ring, facing it (angles from the far point, to the right)
    R_B = 3.7
    benches = []
    for k, (deg, L) in enumerate(((-98, 2.3), (-52, 2.2), (-4, 2.4), (44, 2.2), (94, 2.3))):
        a = math.radians(deg)
        C = np.array([R_B * math.sin(a), 0.0, R_B * math.cos(a)])
        benches.append((proj(C)[1], k, C, a, L))
    benches.sort(key=lambda b: b[0])
    # the things on and against the benches go in just before their bench
    gtr = hatp = None
    for depth_, k, C, a, L in benches:
        yaw = -a  # the bench's length along the circle's tangent
        to_ring = -C / np.linalg.norm(C)
        tang = np.array([math.cos(yaw), 0.0, math.sin(yaw)])
        tb = 0.36 + 0.03 * k
        if k == 3:
            # the guitar: on its end pin in front of the bench, leaning back on the seat's edge, turned to the eye
            gb = C + to_ring * 0.52 + tang * 0.42
            gtr = guitar(sheet, light, mask, gb, to_ring, None, 0.84, 0.93, lean=0.43, turn=math.radians(-28))
        if k == 0:
            hb = C - tang * 0.62 + np.array([0, 0.5, 0]) + to_ring * 0.04
            hatp = hat(sheet, light, mask, hb, to_ring + np.array([0, 0, -0.6]), 0.8, 0.86)
        bench(sheet, light, mask, C, yaw, L, tb, seed=SEED + 60 + k)
    log(f"benches: {len(sheet)} strokes")
    # the trunks: a row behind the benches that carries the lights, two near ones at the strip's edges, and
    # farther ones between; none in the dusk kept for the words
    tr = np.random.default_rng(SEED + 70)
    near = [(-52, 6.0, 0.36), (1630, 6.6, 0.34)]
    row = [(470, 11.6, 0.3), (606, 12.6, 0.19), (800, 11.8, 0.33), (968, 12.4, 0.22), (1118, 11.2, 0.34), (1262, 12.1, 0.2), (1418, 11.4, 0.29), (1545, 12.0, 0.23)]
    far = [(540, 16.5, 0.24), (700, 15.2, 0.16), (884, 17.0, 0.27), (1046, 15.8, 0.18), (1190, 17.5, 0.25), (1340, 16.0, 0.15), (1490, 17.2, 0.26), (1590, 15.5, 0.17)]

    def clear_of_words(sx, d, r0):
        half = r0 * 1.5 * FOCAL / d
        return sx + half < WORDS[0] - 6 or sx - half > WORDS[2] + 6

    order = sorted([(d, sx, r0, "near") for sx, d, r0 in near] + [(d, sx, r0, "row") for sx, d, r0 in row], key=lambda x: x[0])
    ties = []
    for i, (d, sx, r0, kind) in enumerate(order):
        if not clear_of_words(sx, d, r0):
            continue
        b = at_screen(sx + tr.uniform(-6, 6), d)
        t0 = 0.46 + 0.16 * (sx / SW)
        trunk(sheet, light, mask, b, r0, t0, t0 + 0.12, seed=SEED + 71 + i, lean=(tr.uniform(-0.15, 0.15), 0.0))
        if kind == "row":
            ties.append((sx, b, r0))
    log(f"trunks: {len(sheet)} strokes")
    # the lights: swagged from trunk to trunk along the row (tied round each at a little over head height)
    ties.sort(key=lambda x: x[0])
    bulbs = []
    for j in range(len(ties) - 1):
        (sa, A, ra), (sb, B, rb) = ties[j], ties[j + 1]
        hA = A + np.array([0, 2.0 + 0.1 * tr.random(), 0])
        hB = B + np.array([0, 2.0 + 0.1 * tr.random(), 0])
        span = np.linalg.norm(hB - hA)
        bulbs += lights(sheet, mask, hA, hB, 0.32 + 0.06 * span / 3, 0.68 + 0.012 * j, 0.7 + 0.012 * j + 0.02, max(4, int(span / 0.42)), seed=SEED + 80 + j)
    for i, (sx, d, r0) in enumerate(far):
        if not clear_of_words(sx, d, r0):
            continue
        b = at_screen(sx + tr.uniform(-8, 8), d)
        trunk(sheet, light, mask, b, r0, 0.6, 0.74, seed=SEED + 90 + i, pen=0.75, fire=False, row_px=3.0)
    # grass at the trunks' feet and here and there at the clearing's edge
    ng = 0
    for i, (sx, b, r0) in enumerate(ties):
        for j in range(int(tr.integers(1, 3))):
            off = tr.uniform(-1.0, 1.0)
            ng += grass(sheet, mask, b + np.array([off * r0 * 2.2, 0, -r0 * 1.3 - tr.uniform(0, 0.4)]), 0.62 + 0.25 * tr.random(), SEED + 400 + 3 * i + j)
    for i in range(10):
        sx = tr.choice([tr.uniform(0, 170), tr.uniform(1450, SW)])
        ng += grass(sheet, mask, at_screen(sx, tr.uniform(5.5, 8)), 0.7 + 0.2 * tr.random(), SEED + 500 + i)
    log(f"grass: {ng} clumps")
    ground(sheet, mask, (0.4, 0.92))
    log(f"all: {len(sheet)} sheet strokes, {len(light)} firelight strokes")
    # where the flames root: along the logs' tops nearest the middle
    bases = []
    for A, B, r_, burn in logs:
        A, B = np.array(A), np.array(B)
        for s in np.linspace(max(0.1, burn[0]), min(0.9, burn[1]), 5):
            P = A + s * (B - A) + np.array([0, r_ * 0.9, 0])
            heat = max(0.0, 1 - np.hypot(P[0], P[2]) / 0.6)
            if heat < 0.15:
                continue
            S, z = proj(P)
            bases.append([round(float(S[0]), 2), round(float(S[1]), 2), round(float(heat), 3), round(float(FOCAL / z), 1)])
    bases.sort(key=lambda b: b[0])
    th = np.linspace(0, 2 * np.pi, 48)
    inner = proj(np.stack([RI * np.cos(th), np.full_like(th, HW), RI * np.sin(th)], -1))[0]
    fire_xy = proj(FIRE_AT)[0]
    props = {
        "boots": [np.round(boot1.sheet(boot1.sil[0]).mean(0), 1).tolist(), np.round(boot2.sheet(boot2.sil[0]).mean(0), 1).tolist()],
        "glove": np.round(glv.sheet(glv.sil[0]).mean(0), 1).tolist(),
        "guitar": np.round(gtr.sheet(gtr.sil[0]).mean(0), 1).tolist() if gtr else None,
        "hat": np.round(hatp.sheet(hatp.sil[0]).mean(0), 1).tolist() if hatp else None,
        "iron_end": np.round(proj(iron_geom()[2])[0], 1).tolist(),
    }
    return sheet, light, {
        "bases": bases,
        "coals": [[round(c[0], 2), round(c[1], 2), round(c[2], 3)] for c in coals],
        "rim": inner.round(2).tolist(),
        "fire_xy": [round(float(fire_xy[0]), 2), round(float(fire_xy[1]), 2)],
        "px_per_m": round(float(px_per_m(FIRE_AT)), 2),
        "bulbs": bulbs,
        "brand": brand,
        "front": front,
        "words": list(WORDS),
        "props": props,
    }


# --- writing ---------------------------------------------------------------------------------------------------
WQ = (0.3, 0.06)  # stored weight: WQ[0] + WQ[1] * byte


def pack(strokes):
    """fire-pen.bin: each stroke as u8 kind, u8 weight, u8 band, u8 points, u16 t (0..65535), u16 x, u16 y (UNIT to
    a px, offset by OFF px so a stroke may start a little above or left of the sheet), then (points - 1) int8 pairs
    of deltas in the same units. Long strokes are split into pieces of at most 255 points; a delta over 127 units
    puts a point between."""
    out = bytearray()
    n = 0
    pts_total = 0
    for s in strokes:
        q = np.round((s.pts + OFF) * UNIT).astype(np.int64)
        qq = [q[0]]
        for p in q[1:]:
            d = p - qq[-1]
            m = int(np.ceil(np.abs(d).max() / 127)) if np.abs(d).max() > 127 else 1
            for k in range(1, m + 1):
                qq.append(qq[-1] + (np.round(d * k / m).astype(np.int64) - np.round(d * (k - 1) / m).astype(np.int64)))
        q = np.array(qq)
        keep = np.concatenate([[True], np.any(np.diff(q, axis=0) != 0, axis=1)])
        q = q[keep]
        if len(q) < 2:
            q = np.vstack([q, q[-1:] + np.array([1, 0])])
        wq = int(np.clip(round((s.w - WQ[0]) / WQ[1]), 0, 255))
        for start in range(0, len(q) - 1, 254):
            part = q[start:start + 255]
            if len(part) < 2:
                continue
            out += struct.pack("<BBBBHHH", K[s.kind], wq, s.band, len(part), int(round(np.clip(s.t, 0, 1) * 65535)),
                               int(np.clip(part[0][0], 0, 65535)), int(np.clip(part[0][1], 0, 65535)))
            for d in np.diff(part, axis=0):
                out += struct.pack("<bb", int(d[0]), int(d[1]))
            n += 1
            pts_total += len(part)
    return bytes(out), n, pts_total


OFF = 8.0  # sheet px added to every stored coordinate (a stroke can begin just off the sheet)


def preview(sheet, light, meta, path, scale=2):
    """A still of the finished drawing on a dusk ground, with the firelight at its middle strength (for looking)."""
    from PIL import Image, ImageDraw

    ss = 3
    W_, H_ = SW * scale * ss, SH * scale * ss
    bg = np.array([49, 40, 30], np.uint8)  # about oklch(0.2 0.04 60)
    im = Image.new("RGB", (W_, H_), tuple(int(c) for c in bg))
    d = ImageDraw.Draw(im)
    hexrgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
    bone, fire = hexrgb(BONE), hexrgb(FIRE)
    k = scale * ss
    for s in sorted(sheet, key=lambda s: s.t):
        col = fire if INK_OF[s.kind] == "fire" else bone
        w = max(1, int(round(PENS[s.kind] * s.w * k)))
        pts = [tuple(p) for p in (s.pts * k)]
        if len(pts) == 2 and np.hypot(*(s.pts[1] - s.pts[0])) < 0.6:
            x, y = pts[0]
            rr = w / 2
            d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=col)
        else:
            d.line(pts, fill=col, width=w, joint="curve")
    for s in light:
        a = [0.95, 0.7, 0.45][s.band]
        col = tuple(int(b_ * (1 - a) + fc * a) for b_, fc in zip(bg, fire))
        w = max(1, int(round(PENS["light"] * s.w * k)))
        d.line([tuple(p) for p in (s.pts * k)], fill=col, width=w, joint="curve")
    for g in meta["brand"]["brand"]:
        d.line([tuple(np.array(p) * k) for p in g], fill=fire, width=int(1.6 * k), joint="curve")
    x0, y0, x1, y1 = meta["words"]
    d.rectangle([x0 * k, y0 * k, x1 * k, y1 * k], outline=(90, 80, 70), width=2)
    im = im.resize((SW * scale, SH * scale), Image.LANCZOS)
    im.save(path)
    log(f"preview: {path}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    ap.add_argument("--preview", type=Path, default=None, help="also write a PNG still of the finished drawing")
    ap.add_argument("--no-write", action="store_true")
    a = ap.parse_args(argv)
    sheet, light, meta = build()
    strokes = sorted(sheet, key=lambda s: s.t) + sorted(light, key=lambda s: s.t)
    blob, n, npts = pack(strokes)
    rec = {
        "_readme": "The fire at the ranch (Wyoming room): strokes for site/src/pages/lab/_wyoming-fire.ts. "
                   "Written by pipeline/wyoming_fire.py (how the scene is made is told there); do not edit by hand. "
                   "Drawn from Jack's photographs of the branding, 10 August 2025, about 7:31 p.m. "
                   "(DSC_8480, 8483, 8487, 8490) and of the guitars later that evening; no record of the place is "
                   "measured here.",
        "sheet": {"w": SW, "h": SH, "unit": UNIT, "off": OFF, "ref_col": REF_COL},
        "ink": {"bone": BONE, "fire": FIRE},
        "kinds": KINDS,
        "inks": [INK_OF[k] for k in KINDS],
        "pens": [PENS[k] for k in KINDS],
        "weight_q": list(WQ),
        "strokes": n,
        "points": npts,
        "sheet_strokes": len(sheet),
        "light_strokes": len(light),
        "fire": meta,
        "bin": {"file": "fire-pen.bin", "bytes": len(blob)},
    }
    log(f"bin: {n} strokes, {npts} points, {len(blob) / 1024:.0f} KB")
    if a.preview:
        preview(sheet, light, meta, a.preview)
    if not a.no_write:
        a.out.mkdir(parents=True, exist_ok=True)
        (a.out / "fire-pen.json").write_text(json.dumps(rec, separators=(",", ":")) + "\n", encoding="utf-8")
        (a.out / "fire-pen.bin").write_bytes(blob)
        log(f"wrote {a.out / 'fire-pen.json'} and fire-pen.bin")


if __name__ == "__main__":
    main()
